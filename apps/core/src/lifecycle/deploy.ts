import type { PrismaClient } from '@prisma/client';

import type { ScriptRunner } from './ports.js';
import type { AuditLogger } from '../audit/index.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import type { GitSourceProviderLike } from './runners/git-source-provider.js';
import { probeHealth } from './healthcheck.js';

export interface DeployDeps {
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  audit: AuditLogger;
  scripts: ScriptRunner;
  git: GitSourceProviderLike;
}

export interface DeployInput {
  slug: string;
  actorUserId: string;
  sshKeyPath?: string;
  accessToken?: string;
  trigger: 'manual' | 'wizard';
}

export type DeployStep =
  | 'lookup_app'
  | 'git_pull'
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

      // Step 2 — git pull (HTTPS token or SSH key)
      currentStep = 'git_pull';
      const gitResult = await this.deps.git.pull({
        targetDir: app.installDir,
        branch,
        sshKeyPath: input.sshKeyPath,
        accessToken: input.accessToken,
      });

      // Update deploy log with real commit
      await this.deps.prisma.deployLog.update({
        where: { id: log.id },
        data: { commitHash: gitResult.commitHash, commitMsg: gitResult.commitMsg },
      });

      if (!gitResult.changed) {
        // Nothing to deploy
        const durationMs = Date.now() - startMs;
        await this.deps.prisma.deployLog.update({
          where: { id: log.id },
          data: { status: 'success', finishedAt: new Date(), durationMs },
        });
        return {
          ok: true,
          slug: input.slug,
          commitHash: gitResult.commitHash,
          commitMsg: gitResult.commitMsg,
          durationMs,
          changed: false,
        };
      }

      // Step 3 — npm ci
      currentStep = 'npm_ci';
      if (await this.deps.scripts.hasPackageJson(app.installDir).catch(() => false)) {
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
      if (await this.deps.scripts.hasPrismaSchema(app.installDir)) {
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
      if (await this.deps.scripts.hasNpmScript(app.installDir, 'build')) {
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
      await this.deps.pm2.restart(input.slug);

      // Step 7 — healthcheck
      currentStep = 'healthcheck';
      if (port) {
        await probeHealth(port, { timeoutMs: 30_000 });
      }

      // Step 8 — finalize
      currentStep = 'finalize';
      const durationMs = Date.now() - startMs;

      await this.deps.prisma.$transaction([
        this.deps.prisma.app.update({
          where: { id: app.id },
          data: {
            gitLastCommit: gitResult.commitHash,
            lastStartedAt: new Date(),
          },
        }),
        this.deps.prisma.deployLog.update({
          where: { id: log.id },
          data: { status: 'success', finishedAt: new Date(), durationMs },
        }),
      ]);

      this.deps.audit.log({
        appId: app.id,
        appSlug: input.slug,
        action: 'deploy_success',
        actorUserId: input.actorUserId,
        result: 'success',
        metadata: {
          from_commit: oldCommitHash,
          to_commit: gitResult.commitHash,
          commit_msg: gitResult.commitMsg,
          duration_ms: durationMs,
          trigger: input.trigger,
        },
      });

      return {
        ok: true,
        slug: input.slug,
        commitHash: gitResult.commitHash,
        commitMsg: gitResult.commitMsg,
        durationMs,
        changed: true,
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

      // Rollback: checkout old commit + restart PM2
      if (oldCommitHash && appId) {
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
          await this.deps.pm2.restart(input.slug).catch(() => undefined);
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
}
