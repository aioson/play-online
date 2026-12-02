import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PrismaClient } from '@prisma/client';

import type { ScriptRunner } from './ports.js';
import type { AuditLogger } from '../audit/index.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import type { DockerLifecycle } from '../docker/lifecycle.js';
import { readEnvFile } from './runners/env-reader.js';
import { parseManifest, type ManifestParseResult } from './manifest.js';
import type { LifecycleBackgroundDeps } from './install.js';
import type { GitSourceProviderLike } from './runners/git-source-provider.js';
import { probeHealth } from './healthcheck.js';
import {
  artifactWorkPaths,
  type ArtifactActivation,
  type ArtifactFetcherLike,
  type ArtifactWorkPaths,
} from '../delivery/artifact-fetcher.js';

export interface DeployDeps {
  workers?: import('./restart.js').AppWorkerControl;
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  docker?: DockerLifecycle;
  background?: LifecycleBackgroundDeps;
  audit: AuditLogger;
  scripts: ScriptRunner;
  git: GitSourceProviderLike;
  /**
   * project-deploy-channel (CAP-pdc-staged-deploy) — the source used when the
   * publication comes from a pending delivery instead of a `git pull`.
   */
  artifacts?: ArtifactFetcherLike;
  /** How long the post-restart probe waits before giving up. */
  healthcheckTimeoutMs?: number;
}

/**
 * The build of a pending delivery, as the Projects channel publishes it.
 * RULE-pdc-09: this is the only source that channel uses, and it is verified by
 * checksum before anything is published; the VPS never gets repository
 * credentials, so `git pull` is not an alternative here.
 */
export interface DeliveryArtifactSource {
  deliveryId: string;
  artifactUrl: string | null;
  artifactSha256: string | null;
  commitHash: string;
  commitMsg?: string | null;
}

export interface DeployInput {
  slug: string;
  actorUserId: string;
  sshKeyPath?: string;
  accessToken?: string;
  trigger: 'manual' | 'wizard';
  /** Present only for the Projects channel; absent keeps the Git pipeline. */
  artifact?: DeliveryArtifactSource;
}

export type DeployStep =
  | 'lookup_app'
  | 'git_pull'
  | 'artifact_fetch'
  | 'artifact_verify'
  | 'artifact_activate'
  | 'npm_ci'
  | 'prisma_migrate'
  | 'npm_build'
  | 'pm2_restart'
  | 'healthcheck'
  | 'finalize';

export interface DeploySuccess {
  ok: true;
  slug: string;
  commitHash: string;
  commitMsg: string;
  durationMs: number;
  changed: boolean;
  /** Set when the publication came from a pending delivery. */
  deliveryId?: string;
}

export interface DeployFailure {
  ok: false;
  slug: string;
  failedStep: DeployStep;
  errorMessage: string;
}

export type DeployResult = DeploySuccess | DeployFailure;

export class DeployPipeline {
  constructor(private readonly deps: DeployDeps) {}

  async deploy(input: DeployInput): Promise<DeployResult> {
    const startMs = Date.now();
    let currentStep: DeployStep = 'lookup_app';
    let appId: bigint | null = null;
    let deployLogId: bigint | null = null;
    let oldCommitHash = '';
    let activation: ArtifactActivation | null = null;
    let replacement: Awaited<ReturnType<DockerLifecycle['stageReplacement']>> | undefined;
    let previousManifest: ManifestParseResult | undefined;
    let appliedManifest: ManifestParseResult | undefined;
    let workPaths: ArtifactWorkPaths | null = null;

    try {
      // Step 1 — lookup app
      currentStep = 'lookup_app';
      const app = await this.deps.prisma.app.findUnique({
        where: { slug: input.slug },
        select: {
          id: true,
          installDir: true,
          gitRepoUrl: true,
          gitBranch: true,
          gitLastCommit: true,
          installSource: true,
          ...(this.deps.docker ? { manifestSnapshot: true, version: true } : {}),
          ports: { select: { port: true }, where: { processName: 'default' } },
        },
      });
      if (!app) throw new Error(`app '${input.slug}' not found`);
      if (app.installSource !== 'github') throw new Error(`app '${input.slug}' is not a GitHub install`);
      if (!app.gitRepoUrl) throw new Error(`app '${input.slug}' has no git_repo_url`);

      appId = app.id;
      oldCommitHash = app.gitLastCommit ?? '';
      const port = app.ports[0]?.port ?? null;
      const branch = app.gitBranch ?? 'main';

      // Create deploy log entry (status=running)
      const log = await this.deps.prisma.deployLog.create({
        data: {
          appId: app.id,
          commitHash: oldCommitHash || 'pending',
          trigger: input.trigger,
          status: 'running',
        },
      });
      deployLogId = log.id;

      // Step 2 — bring in the version to publish.
      //
      // Two sources, one pipeline. The Repository channel pulls the branch; the
      // Projects channel receives a checksum-verified artifact and never runs
      // `git pull`, because the VPS holds no credential for the dev's
      // repository (RULE-pdc-09). Everything below — install, migrate, build,
      // restart, healthcheck — is the same code for both.
      let source: { commitHash: string; commitMsg: string; changed: boolean };

      if (input.artifact) {
        currentStep = 'artifact_fetch';
        const staged = await this.stageArtifact(app.installDir, input.artifact);
        workPaths = staged.workPaths;
        if (!staged.ok) {
          // AC-pdc-14: a checksum that does not match is a failure of the
          // verification, and the recorded step says so. The app is not to
          // blame, and nothing was published.
          currentStep = staged.failedStep;
          throw new Error(staged.errorMessage);
        }
        activation = staged.activation;
        source = {
          commitHash: input.artifact.commitHash,
          commitMsg: input.artifact.commitMsg ?? '',
          changed: true,
        };
      } else {
        currentStep = 'git_pull';
        source = await this.deps.git.pull({
          targetDir: app.installDir,
          branch,
          sshKeyPath: input.sshKeyPath,
          accessToken: input.accessToken,
        });
      }

      // Update deploy log with real commit
      await this.deps.prisma.deployLog.update({
        where: { id: log.id },
        data: { commitHash: source.commitHash, commitMsg: source.commitMsg },
      });

      if (!source.changed) {
        // Nothing to deploy
        const durationMs = Date.now() - startMs;
        await this.deps.prisma.deployLog.update({
          where: { id: log.id },
          data: { status: 'success', finishedAt: new Date(), durationMs },
        });
        return {
          ok: true,
          slug: input.slug,
          commitHash: source.commitHash,
          commitMsg: source.commitMsg,
          durationMs,
          changed: false,
        };
      }

      const env = this.deps.docker ? (await readEnvFile(join(app.installDir, '.env')))?.values ?? {} : {};
      let nextManifest: ManifestParseResult | undefined;
      if (this.deps.docker && this.deps.background) {
        const raw = await readFile(join(app.installDir, 'manifest.json'), 'utf8').catch((err: NodeJS.ErrnoException) => {
          if (err.code !== 'ENOENT') throw err;
          return '{}';
        });
        const snapshot = app.manifestSnapshot as Record<string, unknown> | null;
        previousManifest = parseManifest({ ...snapshot, slug: input.slug, version: app.version });
        nextManifest = parseManifest({
          ...JSON.parse(raw), slug: input.slug, version: source.commitHash.slice(0, 7), git: true,
          ...(snapshot?.['githubLogin'] ? { githubLogin: snapshot['githubLogin'] } : {}),
        });
      }
      // Step 3 — npm ci
      currentStep = 'npm_ci';
      const built = await this.deps.docker?.build({
        slug: input.slug, contextDir: app.installDir, repository: true, publicEnv: env,
        embeddedAuth: env['VITE_AIOSON_AUTH_EMBEDDED'] === 'true',
      });
      if (!built && await this.deps.scripts.hasPackageJson(app.installDir).catch(() => false)) {
        const r = await this.deps.scripts.run({
          cwd: app.installDir,
          command: 'npm',
          args: ['ci'],
        });
        if (r.exitCode !== 0) {
          throw new Error(`npm ci failed (exit=${r.exitCode}): ${r.stderr.slice(0, 1024)}`);
        }
      }

      // Step 4 — prisma migrate deploy
      currentStep = 'prisma_migrate';
      if (built && this.deps.docker) await this.deps.docker.migrate({
        slug: input.slug, built, dir: app.installDir, env, pushWithoutMigrations: true,
      });
      else if (await this.deps.scripts.hasPrismaSchema(app.installDir)) {
        const r = await this.deps.scripts.run({
          cwd: app.installDir,
          command: 'npx',
          args: ['prisma', 'migrate', 'deploy'],
        });
        if (r.exitCode !== 0) {
          throw new Error(`prisma migrate failed (exit=${r.exitCode}): ${r.stderr.slice(0, 1024)}`);
        }
      }

      // Step 5 — npm run build
      currentStep = 'npm_build';
      if (!built && await this.deps.scripts.hasNpmScript(app.installDir, 'build')) {
        const r = await this.deps.scripts.run({
          cwd: app.installDir,
          command: 'npm',
          args: ['run', 'build'],
        });
        if (r.exitCode !== 0) {
          throw new Error(`npm build failed (exit=${r.exitCode}): ${r.stderr.slice(0, 1024)}`);
        }
      }

      // Step 6 — pm2 restart
      currentStep = 'pm2_restart';
      if (built && this.deps.docker) {
        if (!port) throw new Error('repository has no allocated port');
        await this.deps.workers?.stopWorkers(input.slug);
        replacement = await this.deps.docker.stageReplacement(input.slug);
        const started = await this.deps.docker.engine.start({ slug: input.slug, image: built.image, port, env });
        if (!started.ready) throw new Error('new image did not bind the allocated port');
      } else await this.deps.pm2.restart(input.slug);
      if (!this.deps.docker) await this.deps.workers?.startWorkers(input.slug);

      // Step 7 — healthcheck
      currentStep = 'healthcheck';
      if (port) {
        const health = await probeHealth(port, {
          timeoutMs: this.deps.healthcheckTimeoutMs ?? 30_000,
        });
        // AC-pdc-07: a delivery only counts as published when the app answers
        // on its port. Silence here means the rollback below puts the previous
        // version back and the pendency survives (AC-pdc-09). The Repository
        // channel keeps the behaviour it always had.
        if (input.artifact && !health.healthy) {
          throw new Error(
            `healthcheck failed after publishing delivery '${input.artifact.deliveryId}': ` +
              (health.lastError ?? `last status ${health.lastStatus ?? 'none'}`),
          );
        }
      }

      // Step 8 — finalize
      currentStep = 'finalize';
      const durationMs = Date.now() - startMs;
      if (nextManifest && this.deps.background) {
        await this.deps.background.declarations.sync({ id: app.id.toString(), slug: input.slug }, nextManifest.declarations, { previous: previousManifest?.declarations });
        appliedManifest = nextManifest;
      }
      if (this.deps.docker) await this.deps.workers?.startWorkers(input.slug);

      await this.deps.prisma.$transaction([
        this.deps.prisma.app.update({
          where: { id: app.id },
          data: {
            gitLastCommit: source.commitHash,
            ...(nextManifest ? {
              version: nextManifest.parsed.version, manifestSnapshot: nextManifest.snapshot as object,
              manifestSchemaVersion: nextManifest.schemaVersion, status: 'running' as const,
            } : {}),
            lastStartedAt: new Date(),
          },
        }),
        this.deps.prisma.deployLog.update({
          where: { id: log.id },
          data: { status: 'success', finishedAt: new Date(), durationMs },
        }),
      ]);

      await replacement?.discard().catch(() => undefined);
      // The version that was replaced is only dropped once the pipeline has
      // reached its outcome: until here it is what a failure would restore.
      if (input.artifact) {
        await this.deps.artifacts
          ?.discard({ ...(workPaths ?? {}), previousDir: activation?.previousDir })
          .catch(() => undefined);
      }

      this.deps.audit.log({
        appId: app.id,
        appSlug: input.slug,
        action: 'deploy_success',
        actorUserId: input.actorUserId,
        result: 'success',
        metadata: {
          from_commit: oldCommitHash,
          to_commit: source.commitHash,
          commit_msg: source.commitMsg,
          duration_ms: durationMs,
          trigger: input.trigger,
          source: input.artifact ? 'artifact' : 'git',
          ...(input.artifact ? { delivery_id: input.artifact.deliveryId } : {}),
        },
      });

      return {
        ok: true,
        slug: input.slug,
        commitHash: source.commitHash,
        commitMsg: source.commitMsg,
        durationMs,
        changed: true,
        ...(input.artifact ? { deliveryId: input.artifact.deliveryId } : {}),
      };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const durationMs = Date.now() - startMs;

      if (deployLogId) {
        await this.deps.prisma.deployLog.update({
          where: { id: deployLogId },
          data: {
            status: 'failed',
            finishedAt: new Date(),
            errorStep: currentStep,
            errorMsg: errorMessage.slice(0, 65535),
            durationMs,
          },
        }).catch(() => undefined);
      }

      // Rollback. The Projects channel puts back the directory it replaced, so
      // the app keeps serving the version that was already working (AC-pdc-09);
      // the Repository channel checks the previous commit out again.
      if (activation) {
        await this.deps.artifacts?.restore(activation).catch(() => undefined);
        await this.deps.artifacts?.discard({ ...(workPaths ?? {}) }).catch(() => undefined);
        if (!this.deps.docker) await this.deps.pm2.restart(input.slug).catch(() => undefined);
      } else if (input.artifact) {
        // The delivery never reached the install directory, so there is nothing
        // to undo — and `git checkout` is not this channel's to run anyway
        // (RULE-pdc-09). Only the leftovers of the attempt go away.
        await this.deps.artifacts?.discard({ ...(workPaths ?? {}) }).catch(() => undefined);
      } else if (oldCommitHash && appId) {
        const app = await this.deps.prisma.app.findUnique({
          where: { id: appId },
          select: { installDir: true },
        });
        if (app) {
          await this.deps.scripts.run({
            cwd: app.installDir,
            command: 'git',
            args: ['checkout', oldCommitHash],
          }).catch(() => undefined);
          if (!this.deps.docker) {
            await this.deps.pm2.restart(input.slug).catch(() => undefined);
            await this.deps.workers?.startWorkers(input.slug).catch(() => undefined);
          }
        }
      }

      if (replacement && this.deps.docker) {
        await this.deps.workers?.stopWorkers(input.slug).catch(() => undefined);
        try {
          await replacement.restore();
          if (appId && previousManifest && appliedManifest && this.deps.background) {
            await this.deps.background.declarations.sync({ id: appId.toString(), slug: input.slug }, previousManifest.declarations, { previous: appliedManifest.declarations });
          }
          if (await this.deps.docker.engine.state(input.slug) === 'running') await this.deps.workers?.startWorkers(input.slug);
        } catch (rollbackError) {
          this.deps.audit.log({
            appId, appSlug: input.slug, action: 'deploy_failed', actorUserId: input.actorUserId,
            result: 'fail', errorMessage: String(rollbackError), metadata: { failed_step: 'rollback' },
          });
        }
      }

      this.deps.audit.log({
        appId,
        appSlug: input.slug,
        action: 'deploy_failed',
        actorUserId: input.actorUserId,
        result: 'fail',
        errorMessage,
        metadata: {
          failed_step: currentStep,
          old_commit: oldCommitHash,
          duration_ms: durationMs,
          trigger: input.trigger,
          source: input.artifact ? 'artifact' : 'git',
          ...(input.artifact ? { delivery_id: input.artifact.deliveryId } : {}),
        },
      });

      return {
        ok: false,
        slug: input.slug,
        failedStep: currentStep,
        errorMessage,
      };
    }
  }

  /**
   * Downloads the delivery's artifact, verifies its checksum, and swaps the
   * verified version into the install directory (CAP-pdc-staged-deploy).
   *
   * Failures are returned, not thrown, so the caller can attribute them to the
   * step that actually broke: `artifact_verify` when the checksum does not
   * match (AC-pdc-14), `artifact_fetch` when the artifact never arrived, and
   * `artifact_activate` when putting it in place failed.
   */
  private async stageArtifact(
    installDir: string,
    artifact: DeliveryArtifactSource,
  ): Promise<
    | { ok: true; activation: ArtifactActivation; workPaths: ArtifactWorkPaths }
    | { ok: false; failedStep: DeployStep; errorMessage: string; workPaths: ArtifactWorkPaths }
  > {
    const workPaths = artifactWorkPaths(installDir, artifact.deliveryId);
    const fetcher = this.deps.artifacts;
    if (!fetcher) {
      return {
        ok: false,
        failedStep: 'artifact_fetch',
        errorMessage: 'artifact fetcher not configured: the Projects channel cannot publish',
        workPaths,
      };
    }

    const fetched = await fetcher.fetch({
      deliveryId: artifact.deliveryId,
      artifactUrl: artifact.artifactUrl,
      artifactSha256: artifact.artifactSha256,
      ...workPaths,
    });
    if (!fetched.ok) {
      await fetcher.discard(workPaths).catch(() => undefined);
      return {
        ok: false,
        failedStep: fetched.reason === 'checksum_mismatch' ? 'artifact_verify' : 'artifact_fetch',
        errorMessage: `artifact ${fetched.reason}: ${fetched.errorMessage}`,
        workPaths,
      };
    }

    try {
      const activation = await fetcher.activate({
        stagingDir: workPaths.stagingDir,
        installDir,
      });
      return { ok: true, activation, workPaths };
    } catch (err) {
      await fetcher.discard(workPaths).catch(() => undefined);
      return {
        ok: false,
        failedStep: 'artifact_activate',
        errorMessage: err instanceof Error ? err.message : String(err),
        workPaths,
      };
    }
  }
}
