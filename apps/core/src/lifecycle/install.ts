import { randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { PrismaClient } from '@prisma/client';

import { parseManifest, ManifestError, type ParsedManifest } from './manifest.js';
import { RollbackStack } from './rollback.js';
import { probeHealth } from './healthcheck.js';
import type {
  Downloader,
  Extractor,
  EnvWriter,
  PortAllocatorLike,
  ScriptRunner,
} from './ports.js';
import type { AuditLogger } from '../audit/index.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import type { CaddyProxy } from '../caddy/proxy.js';
import type { CertJobStoreLike } from '../cert-jobs/prisma-adapter.js';

// First CertJob retry slot per BR-CP-04 (slice 18 policy[0]). Initial enqueue
// schedules the first probe 1min after bind so Caddy has a window to finish
// the ACME dance before we mark the cert pending-with-retry.
const INITIAL_CERT_RETRY_MS = 60_000;

export interface LifecycleCaddyDeps {
  proxy: CaddyProxy;
  certJobStore: CertJobStoreLike;
}

// BR-RC-14 — 12-step install lifecycle, transactional best-effort. Step
// numbers in comments map to the spec table.
//
// The orchestrator owns the ordering and rollback registration; everything
// it does on the outside world goes through a port (downloader / extractor /
// scripts / env-writer / pm2 / port-allocator) so this file stays
// unit-testable end-to-end without ever touching the network or a real PM2
// daemon.

export interface InstallDeps {
  prisma: PrismaClient;
  portAllocator: PortAllocatorLike;
  pm2: Pm2AppWrapper;
  audit: AuditLogger;
  downloader: Downloader;
  extractor: Extractor;
  scripts: ScriptRunner;
  envWriter: EnvWriter;
  /**
   * Phase 2 optional wiring. When absent OR when `input.hostname` is
   * absent, the install skips the Caddy bind step entirely (pre-Phase-2
   * compatibility). When both are present, step 11.5 runs.
   */
  caddy?: LifecycleCaddyDeps;
}

export interface InstallInput {
  /** Raw manifest JSON string OR an already-parsed object. */
  manifest: string | Record<string, unknown>;
  /** What the downloader receives: marketplace slug, URL, or local tarball path. */
  source: string;
  /** Owner user id (recorded on every audit row). */
  actorUserId: string;
  /** Env values written verbatim into the app's .env. */
  env: Record<string, string>;
  /** Filesystem root — /opt/aioson/play-online in prod. */
  installRoot: string;
  /** Optional: how long to wait for the app to answer /api/health (default 30s, AC-RC-04). */
  readyTimeoutMs?: number;
  /** Optional: PM2 entry script (relative to installDir). Default 'npm' + ['start']. */
  pm2Script?: { command: string; args: string[] };
  /**
   * Phase 2 — optional public hostname to bind via Caddy. Requires deps.caddy
   * to be wired in `buildServices`. When the bind succeeds, a CertJob is
   * enqueued so CertJobScheduler can promote `app_domains.cert_status` from
   * pending → issued as Caddy completes ACME.
   */
  hostname?: string;
  /** Opt out of HSTS for this hostname (AC-CP-06). */
  disableHsts?: boolean;
  /**
   * play-online-cloud Phase 1 (CAP-cloud-catalog-free-account, AC-cloud-04) —
   * how the catalog priced this app on the card the owner clicked. Optional
   * because an install that did not come from the catalog (repository channel,
   * local tarball, CLI) has nothing to say here, and because the listing is
   * free to answer without the field.
   *
   * Recording it is the whole of what this pipeline does with it. It is never
   * an entitlement: the right to a paid app is the aioson.com's answer, asked
   * for before the download ever reaches step 5 (RULE-cloud-01), so no step
   * below branches on this value.
   */
  catalogPricing?: 'free' | 'paid';
}

export interface InstallSuccess {
  ok: true;
  appId: bigint;
  slug: string;
  port: number;
  installDir: string;
  pm2ProcessName: string;
}

export interface InstallFailure {
  ok: false;
  failedStep: InstallStep;
  errorMessage: string;
  /** Names of rollback handlers that ran (in reverse order). */
  rolledBack: string[];
}

export type InstallResult = InstallSuccess | InstallFailure;

export type InstallStep =
  | 'validate_manifest'
  | 'create_app_row'
  | 'create_runtime_row'
  | 'allocate_port'
  | 'download'
  | 'extract'
  | 'npm_ci'
  | 'auth_embedded'
  | 'npm_build'
  | 'prisma_migrate'
  | 'write_env'
  | 'pm2_start'
  | 'caddy_bind'
  | 'healthcheck'
  | 'finalize';

export class LifecycleInstall {
  constructor(private readonly deps: InstallDeps) {}

  async install(rawInput: InstallInput): Promise<InstallResult> {
    // The pipeline adds keys to the env it writes (JWT_SECRET, the auth
    // variables); the caller's object stays as it was handed in.
    const input: InstallInput = { ...rawInput, env: { ...rawInput.env } };
    const rollback = new RollbackStack();
    let currentStep: InstallStep = 'validate_manifest';
    let appId: bigint | null = null;
    let slug = 'unknown';

    try {
      // Step 1 — validate manifest. Pre-everything; failure here doesn't
      // touch DB or filesystem so we skip rollback entirely.
      currentStep = 'validate_manifest';
      const manifest = parseManifest(input.manifest);
      slug = manifest.parsed.slug;
      const installDir = join(input.installRoot, 'apps', slug);

      // auth-servico-embarcado (AC-ase-10, RULE-ase-06): the binding the
      // wizard created travels in the env; the row is born knowing it, so the
      // detail page never depends on a second write racing the install.
      const requiresAuthEmbedded = Boolean(manifest.snapshot['requires_auth_embedded']);
      const wizardBindingId = requiresAuthEmbedded ? null : (input.env['VITE_AIOSON_AUTH_BINDING_ID'] || null);
      const authBinding = requiresAuthEmbedded
        ? { authBindingId: null, authBindingStatus: 'embedded' as const }
        : wizardBindingId
          ? { authBindingId: wizardBindingId, authBindingStatus: (input.hostname ? 'active' : 'origin_pending') as 'active' | 'origin_pending' }
          : {};

      // play-online-cloud (AC-cloud-04): the FREE/PAID marking the catalog put
      // on the card travels with the wizard session, so the row is born
      // knowing it. Absent stays absent — a row without the column never means
      // "free", it means this install had no catalog listing behind it.
      const catalogPricing = input.catalogPricing
        ? { catalogPricing: input.catalogPricing }
        : {};

      // Step 2 — create apps row (status=installing).
      currentStep = 'create_app_row';
      const app = await this.deps.prisma.app.create({
        data: {
          slug,
          version: manifest.parsed.version,
          manifestSchemaVersion: manifest.schemaVersion,
          installDir,
          manifestSnapshot: manifest.snapshot as object,
          status: 'installing',
          ...authBinding,
          ...catalogPricing,
        },
        select: { id: true },
      });
      appId = app.id;
      rollback.push('delete_app_row', async () => {
        // CASCADE removes app_ports, app_runtimes; install_audit_log keeps
        // app_id NULL with app_slug snapshot (BR-RC-04).
        await this.deps.prisma.app.delete({ where: { id: app.id } }).catch(() => undefined);
      });

      // Step 3 — create app_runtimes row (crash_state=ok).
      currentStep = 'create_runtime_row';
      await this.deps.prisma.appRuntime.create({
        data: {
          appId: app.id,
          crashState: 'ok',
          restartCount60s: 0,
        },
      });

      // Step 4 — allocate port (file-lock + bind-check + UNIQUE).
      currentStep = 'allocate_port';
      const { port } = await this.deps.portAllocator.allocate({
        pool: 'marketplace',
        appId: app.id,
      });

      // Step 5 — download tarball into tarballs/<slug>-<version>.tgz.
      currentStep = 'download';
      const tarballPath = join(
        input.installRoot,
        'tarballs',
        `${slug}-${manifest.parsed.version}.tgz`,
      );
      await this.deps.downloader.download({ source: input.source, tarballPath });
      rollback.push('delete_tarball', async () => {
        await rm(tarballPath, { force: true }).catch(() => undefined);
      });

      // Step 6 — extract tarball into install_dir.
      currentStep = 'extract';
      await this.deps.extractor.extract({ tarballPath, targetDir: installDir });
      rollback.push('rm_install_dir', async () => {
        await rm(installDir, { recursive: true, force: true }).catch(() => undefined);
      });

      // Step 7 — npm ci (gated on package.json existence, not on the `start`
      // script — apps may run via a custom pm2Script and have no `start`).
      currentStep = 'npm_ci';
      if (await this.deps.scripts.hasPackageJson(installDir).catch(() => false)) {
        const result = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npm',
          args: ['ci'],
          env: input.env,
        });
        if (result.exitCode !== 0) {
          throw new Error(`npm ci failed (exit=${result.exitCode}): ${truncate(result.stderr)}`);
        }
      }

      // Step 7.5 — auth embedded: install SDK + generate JWT_SECRET.
      // When manifest.requires_auth_embedded is true, inject auth deps and
      // env vars so the app boots with embedded auth ready (Phase 6).
      currentStep = 'auth_embedded';
      const requiresAuth = Boolean(manifest.snapshot['requires_auth_embedded']);
      if (requiresAuth && await this.deps.scripts.hasPackageJson(installDir).catch(() => false)) {
        const authResult = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npm',
          args: ['install', '@aioson/auth-sdk', 'bcryptjs'],
          env: input.env,
        });
        if (authResult.exitCode !== 0) {
          throw new Error(`npm install @aioson/auth-sdk failed (exit=${authResult.exitCode}): ${truncate(authResult.stderr)}`);
        }
        if (!input.env['JWT_SECRET']) {
          input.env['JWT_SECRET'] = randomBytes(32).toString('hex');
        }
        input.env['VITE_AIOSON_AUTH_EMBEDDED'] = 'true';
        input.env['VITE_AIOSON_AUTH_BINDING_ID'] = input.env['VITE_AIOSON_AUTH_BINDING_ID'] ?? slug;
      }

      // Step 8 — npm run build (AC-RC-13: skip silently when script missing).
      currentStep = 'npm_build';
      if (await this.deps.scripts.hasNpmScript(installDir, 'build')) {
        const result = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npm',
          args: ['run', 'build'],
          env: input.env,
        });
        if (result.exitCode !== 0) {
          throw new Error(`npm run build failed (exit=${result.exitCode}): ${truncate(result.stderr)}`);
        }
      }

      // Step 9 — prisma migrate deploy (skip when no schema).
      currentStep = 'prisma_migrate';
      if (await this.deps.scripts.hasPrismaSchema(installDir)) {
        const result = await this.deps.scripts.run({
          cwd: installDir,
          command: 'npx',
          args: ['prisma', 'migrate', 'deploy'],
          env: input.env,
        });
        if (result.exitCode !== 0) {
          throw new Error(`prisma migrate deploy failed (exit=${result.exitCode}): ${truncate(result.stderr)}`);
        }
      }

      // Step 10 — write .env.
      //
      // O endereço do aioson-auth entra como variável de ambiente, não como
      // campo de formulário: o serviço é instalado pelo mesmo install.sh que
      // instalou o Play Online e anunciado em AIOSON_AUTH_URL, então o operador
      // não tem o que decidir. O canal Repositório já entrega esta variável ao
      // app (`install-actions.ts`); sem ela aqui, um app publicado no Catálogo
      // não tem como descobrir o auth deste VPS — o build dele foi congelado
      // antes de o VPS existir. Um valor vindo do wizard vence, porque aí o
      // operador apontou para outro lugar de propósito.
      currentStep = 'write_env';
      const ambientAuthUrl = process.env['AIOSON_AUTH_URL'];
      if (ambientAuthUrl && !input.env['VITE_AIOSON_AUTH_URL']) {
        input.env['VITE_AIOSON_AUTH_URL'] = ambientAuthUrl;
      }
      await this.deps.envWriter.write({
        path: join(installDir, '.env'),
        values: input.env,
      });

      // Step 11 — pm2 start + wait for TCP ready.
      currentStep = 'pm2_start';
      const pm2Script = input.pm2Script ?? { command: 'npm', args: ['start'] };
      const startResult = await this.deps.pm2.start({
        slug,
        port,
        rootDir: input.installRoot,
        readyTimeoutMs: input.readyTimeoutMs ?? 30_000,
        ecosystem: {
          cwd: installDir,
          script: pm2Script.command,
          args: pm2Script.args,
          env: input.env,
        },
      });
      rollback.push('pm2_remove', async () => {
        await this.deps.pm2.remove(slug).catch(() => undefined);
      });
      if (!startResult.ready) {
        throw new Error('app did not bind the allocated port within readyTimeoutMs');
      }

      // Step 11.5 — Caddy bind (Phase 2). Skipped silently when either
      // deps.caddy or input.hostname is absent (pre-Phase-2 hosts; install
      // without public domain).
      //
      // Failure handling per BR-CP-03 (HTTPS fail doesn't abort install):
      //   - invalid_hostname / hostname_taken / app_not_found → fatal, full
      //     rollback (these are operator-input errors, not infra glitches).
      //   - caddy_unreachable → log + audit + continue (install ends in
      //     "degraded": app runs on internal port, no public route; operator
      //     re-runs `domain-add` once Caddy is reachable).
      if (input.hostname && this.deps.caddy) {
        currentStep = 'caddy_bind';
        const caddy = this.deps.caddy;
        const hostname = input.hostname;
        const bindResult = await caddy.proxy.bind({
          slug,
          hostname,
          port,
          ...(input.disableHsts !== undefined ? { disableHsts: input.disableHsts } : {}),
          actorUserId: input.actorUserId,
        });
        if (bindResult.ok) {
          rollback.push('caddy_unbind', async () => {
            await caddy.proxy
              .unbind({ slug, hostname, actorUserId: input.actorUserId })
              .catch(() => undefined);
          });
          // Enqueue initial CertJob so CertJobScheduler can promote cert_status
          // pending → issued/fallback as Caddy completes ACME. Failure here
          // is non-fatal — CertWatcher 6h polling eventually catches the cert.
          try {
            const nextRetryAt = new Date(Date.now() + INITIAL_CERT_RETRY_MS);
            await caddy.certJobStore.enqueue({
              appId: app.id,
              appDomainId: bindResult.appDomainId,
              hostname,
              challenge: 'http_01',
              nextRetryAt,
            });
          } catch {
            /* swallowed — CertWatcher will reconcile */
          }
        } else if (bindResult.reason === 'caddy_unreachable') {
          // Degraded install — app is running, route is missing.
          this.deps.audit.log({
            appId: app.id,
            appSlug: slug,
            action: 'domain_bind',
            actorUserId: input.actorUserId,
            result: 'fail',
            errorMessage: bindResult.errorMessage,
            metadata: {
              reason: 'caddy_unreachable',
              degraded_install: true,
              hostname,
            },
          });
        } else {
          throw new Error(
            `caddy bind failed (${bindResult.reason}): ${bindResult.errorMessage}`,
          );
        }
      }

      // Step 12 — HTTP healthcheck (/api/health). Not strictly required by
      // BR-RC-14 but the architecture explicitly lists it; if the app
      // doesn't expose /api/health a TCP-only bind already satisfied step 11.
      currentStep = 'healthcheck';
      const health = await probeHealth(port, {
        timeoutMs: Math.min(input.readyTimeoutMs ?? 30_000, 30_000),
      });
      // We log the result but only fail if the app refused connections
      // entirely (step 11 already validated TCP-bind). 4xx/5xx is the app's
      // call — could mean "endpoint not implemented", which is allowed.

      // Step 13 — finalize: mark apps.status=running, set last_started_at,
      // persist pm2_process_id, audit success.
      currentStep = 'finalize';
      const now = new Date();
      await this.deps.prisma.$transaction([
        this.deps.prisma.app.update({
          where: { id: app.id },
          data: { status: 'running', lastStartedAt: now },
        }),
        this.deps.prisma.appRuntime.update({
          where: { appId: app.id },
          data: { pm2ProcessId: startResult.pm2ProcessName, lastSeen: now },
        }),
      ]);

      this.deps.audit.log({
        appId: app.id,
        appSlug: slug,
        action: 'install',
        actorUserId: input.actorUserId,
        result: 'success',
        metadata: {
          port,
          installDir,
          version: manifest.parsed.version,
          healthcheck_status: health.lastStatus ?? null,
          healthcheck_healthy: health.healthy,
        },
      });

      rollback.commit();
      return {
        ok: true,
        appId: app.id,
        slug,
        port,
        installDir,
        pm2ProcessName: startResult.pm2ProcessName,
      };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const rb = await rollback.rollback();

      // Audit row: result=fail when nothing got created (validation),
      // result=partial otherwise per BR-RC-14.
      this.deps.audit.log({
        appId: appId,
        appSlug: slug,
        action: 'install',
        actorUserId: input.actorUserId,
        result: currentStep === 'validate_manifest' ? 'fail' : 'partial',
        errorMessage,
        metadata: {
          failed_step: currentStep,
          rolled_back: rb.ran,
          rollback_errors: rb.errors.map((e) => ({ name: e.name, error: String(e.error) })),
          manifest_error: err instanceof ManifestError ? true : undefined,
        },
      });

      return {
        ok: false,
        failedStep: currentStep,
        errorMessage,
        rolledBack: rb.ran,
      };
    }
  }
}

function truncate(s: string): string {
  if (s.length <= 4096) return s;
  return s.slice(0, 4096) + '\n…(truncated)';
}

export type { ParsedManifest };
