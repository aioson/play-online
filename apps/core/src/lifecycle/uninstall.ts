import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { PrismaClient } from '@prisma/client';

import type { AiCredentialRevoker } from '../ai-platform/revocation.js';
import { DatabaseDumpFailedError, type AppDatabaseService, type UninstallDatabaseOutcome } from '../app-database/app-database-service.js';
import { AppRedisDumpFailedError, type AppRedisRemoval, type AppRedisService } from '../app-redis/app-redis-service.js';
import type { DumpCause } from '../dumps/sql-dump.js';
import type { AuditLogger } from '../audit/index.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import type { LifecycleCaddyDeps } from './install.js';
import { readEnvFile } from './runners/env-reader.js';

// AC-RC-09 — uninstall is destructive: PM2 stop+remove, install_dir wipe,
// hard delete the apps row. BR-RC-04 keeps install_audit_log entries via
// ON DELETE SET NULL with app_slug snapshot preserved for forensics.
//
// Best-effort: a failure on pm2 (e.g., already gone) or fs.rm (e.g., dir
// disappeared) does not abort the rest of the cleanup. We collect partial
// failures and emit a single audit row that reflects what actually happened.
//
// Phase 2: when `deps.caddy` is wired we also unbind every active domain
// (soft-remove via proxy.unbind) and abandon any pending cert jobs. Same
// best-effort posture — Caddy failures don't abort the DB delete.

export interface UninstallDeps {
  runtime?: import('../app-runtime/client.js').AppRuntimeClient;
  envWriter?: import('./ports.js').EnvWriter;
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  audit: AuditLogger;
  /** Phase 2 — present only when CADDY_ADMIN_URL is wired. */
  caddy?: LifecycleCaddyDeps;
  /**
   * gateway-ia-central (RULE-gic-09) — revokes the app's platform AI
   * credential before its `.env` is wiped. Absent in tests that predate it.
   */
  aiRevoker?: Pick<AiCredentialRevoker, 'revokeOrEnqueue'>;
  /**
   * banco-do-app (RULE-bda-07, AC-bda-12) — removes the database the Play
   * created for the app. Absent in tests that predate it.
   */
  appDatabases?: Pick<AppDatabaseService, 'removeForUninstall'>;
  /**
   * bancos-gerenciados (CAP-bgr-redis-app, AC-bgr-31) — the app's Redis: the
   * prefix dumped, its keys and the user removed on both servers.
   */
  appRedis?: Pick<AppRedisService, 'removeForUninstall'>;
}

export interface UninstallInput {
  slug: string;
  actorUserId: string;
}

export interface UninstallSuccess {
  ok: true;
  slug: string;
  /** Steps that ran cleanly. Always includes 'apps_row_deleted' on success. */
  ranSteps: UninstallStep[];
  /** Steps that errored but did not abort the uninstall (best-effort). */
  partialFailures: Array<{ step: UninstallStep; error: string }>;
  /** bancos-gerenciados (RULE-bgr-08, AC-bgr-17): the dumps written before the app's database was removed. */
  dumpFiles?: string[];
  backup_path?: string | null;
}

export interface UninstallFailure {
  ok: false;
  slug: string;
  reason: 'app_not_found' | 'db_delete_failed' | 'database_remove_failed' | 'database_dump_failed' | 'redis_remove_failed' | 'redis_dump_failed' | 'runtime_failed' | 'docker_remove_failed';
  errorMessage?: string;
  /** bancos-gerenciados (BR-bgr-27): why the dump before the removal failed — disk full, server unreachable, … */
  dumpCause?: DumpCause;
}

export type UninstallResult = UninstallSuccess | UninstallFailure;

export type UninstallStep =
  | 'mark_uninstalling'
  | 'pm2_stop'
  | 'app_database_removed'
  | 'app_redis_removed'
  | 'pm2_remove'
  | 'caddy_unbind'
  | 'cert_jobs_abandoned'
  | 'ai_credential_revoked'
  | 'rm_install_dir'
  | 'apps_row_deleted';

export class LifecycleUninstall {
  constructor(private readonly deps: UninstallDeps) {}

  async uninstall(input: UninstallInput): Promise<UninstallResult> {
    const slug = input.slug;
    const app = await this.deps.prisma.app.findUnique({
      where: { slug },
      select: { id: true, installDir: true },
    });

    if (!app) {
      // App may have been removed externally. Audit the attempt anyway so
      // operators see why nothing changed.
      this.deps.audit.log({
        appId: null,
        appSlug: slug,
        action: 'uninstall',
        actorUserId: input.actorUserId,
        result: 'fail',
        errorMessage: 'app not found',
      });
      return { ok: false, slug, reason: 'app_not_found' };
    }

    const ranSteps: UninstallStep[] = [];
    const partialFailures: Array<{ step: UninstallStep; error: string }> = [];

    // 1. mark uninstalling (best-effort — if this fails, keep going; the
    //    row is about to be deleted regardless).
    try {
      await this.deps.prisma.app.update({
        where: { id: app.id },
        data: { status: 'uninstalling' },
      });
      ranSteps.push('mark_uninstalling');
    } catch (err) {
      partialFailures.push({ step: 'mark_uninstalling', error: describe(err) });
    }

    // 2. pm2 stop
    try {
      await this.deps.pm2.stop(slug);
      ranSteps.push('pm2_stop');
    } catch (err) {
      if (this.deps.runtime) return { ok: false, slug, reason: 'runtime_failed', errorMessage: describe(err) };
      partialFailures.push({ step: 'pm2_stop', error: describe(err) });
    }

    // 2.5 banco-do-app (RULE-bda-07, AC-bda-12): the database the Play
    //     created for the app goes first, with the process already stopped so
    //     no open transaction of the app holds the drop. Not best-effort — see
    //     `removeAppDatabase`.
    const database = await this.removeAppDatabase(app.id, slug, input.actorUserId, ranSteps, partialFailures);
    if (!database.ok) return database.failure;

    // 2.6 bancos-gerenciados (AC-bgr-31, RULE-bgr-08): the app's Redis — the
    //     prefix dumped on each server, then its keys and its user. A dump
    //     that fails stops here like the database's, with nothing removed.
    const redis = await this.removeAppRedis(app.id, slug, input.actorUserId, ranSteps, partialFailures);
    if (!redis.ok) return redis.failure;

    // 3. pm2 remove (delete from PM2 process list)
    try {
      await this.deps.pm2.remove(slug);
      ranSteps.push('pm2_remove');
    } catch (err) {
      if (this.deps.runtime) return { ok: false, slug, reason: 'runtime_failed', errorMessage: describe(err) };
      partialFailures.push({ step: 'pm2_remove', error: describe(err) });
    }

    // 3.5 Caddy cleanup (Phase 2). Skipped when deps.caddy is absent.
    //
    // BR-CP-05: unbind soft-deletes the row (preserves audit history) and
    // abandons any pending CertJobs for the domain. Both are best-effort —
    // Caddy admin unreachable doesn't block the DB delete.
    if (this.deps.caddy) {
      const caddy = this.deps.caddy;
      let domains: Awaited<ReturnType<typeof caddy.proxy.status>> = [];
      try {
        domains = await caddy.proxy.status(slug);
      } catch (err) {
        partialFailures.push({ step: 'caddy_unbind', error: describe(err) });
      }

      const unbindErrors: string[] = [];
      let unboundCount = 0;
      for (const domain of domains) {
        const result = await caddy.proxy.unbind({
          slug,
          hostname: domain.hostname,
          actorUserId: input.actorUserId,
        });
        if (result.ok) unboundCount++;
        else unbindErrors.push(`${domain.hostname}: ${result.errorMessage}`);
      }
      if (unbindErrors.length > 0) {
        partialFailures.push({
          step: 'caddy_unbind',
          error: unbindErrors.join('; '),
        });
      } else if (unboundCount > 0 || domains.length === 0) {
        ranSteps.push('caddy_unbind');
      }

      // Abandon any cert jobs still pending/running for these domains. Slice
      // 18 abandonByDomain returns the count; we accumulate.
      try {
        const at = new Date();
        let abandonedTotal = 0;
        for (const domain of domains) {
          abandonedTotal += await caddy.certJobStore.abandonByDomain(
            domain.id,
            'app uninstalled',
            at,
          );
        }
        ranSteps.push('cert_jobs_abandoned');
        if (abandonedTotal > 0) {
          // Note in metadata; not a failure. Could surface via audit later.
        }
      } catch (err) {
        partialFailures.push({
          step: 'cert_jobs_abandoned',
          error: describe(err),
        });
      }
    }

    // 3.9 gateway-ia-central (RULE-gic-09, AC-gic-16): the platform AI
    //     credential lives only in the app's `.env`, which the next step
    //     deletes — so it is revoked here, by the credential itself. A
    //     gateway that does not answer turns into a queued revocation and a
    //     partial failure, never into an uninstall that hangs or aborts.
    await this.revokeAiCredential(app.installDir, slug, input.actorUserId, ranSteps, partialFailures);

    // 4. rm -rf install_dir
    try {
      if (this.deps.runtime) await this.deps.runtime.request('purge', {}, await this.deps.runtime.app(slug), { timeoutMs: 60000 });
      else await rm(app.installDir, { recursive: true, force: true });
      ranSteps.push('rm_install_dir');
    } catch (err) {
      if (this.deps.runtime) return { ok: false, slug, reason: 'runtime_failed', errorMessage: describe(err) };
      partialFailures.push({ step: 'rm_install_dir', error: describe(err) });
    }

    // 5. Hard delete apps row. This CASCADEs app_ports + app_runtimes and
    //    nulls install_audit_log.app_id while preserving app_slug snapshot.
    //    play-vivo (AC-pv-26, RULE-pv-06): it also CASCADEs the app's
    //    background_schedules and nulls background_runs.app_id, so the runs
    //    stay in the history with the app unlinked. The app's process, the
    //    only one it runs, already went with `pm2_remove`.
    //    If this fails the uninstall is genuinely incomplete — return failure.
    const backgroundSchedules = await this.countBackgroundSchedules(app.id);
    try {
      await this.deps.prisma.app.delete({ where: { id: app.id } });
      ranSteps.push('apps_row_deleted');
    } catch (err) {
      this.deps.audit.log({
        appId: app.id,
        appSlug: slug,
        action: 'uninstall',
        actorUserId: input.actorUserId,
        result: 'fail',
        errorMessage: describe(err),
        metadata: {
          ran_steps: ranSteps,
          partial_failures: partialFailures,
        },
      });
      return { ok: false, slug, reason: 'db_delete_failed', errorMessage: describe(err) };
    }

    this.deps.audit.log({
      // appId is null at audit time — the row just went away; keeping appId
      // here would dangle. The snapshot's appSlug carries the identity.
      appId: null,
      appSlug: slug,
      action: 'uninstall',
      actorUserId: input.actorUserId,
      result: partialFailures.length > 0 ? 'partial' : 'success',
      metadata: {
        ran_steps: ranSteps,
        partial_failures: partialFailures,
        app_database: database.outcome.kind,
        ...(database.outcome.kind !== 'none' ? { app_database_name: database.outcome.name } : {}),
        ...(database.outcome.removed && database.outcome.dumpFiles.length > 0 ? { dump_files: database.outcome.dumpFiles } : {}),
        ...(redis.outcome.kind !== 'none' ? { app_redis: redis.outcome.kind, app_redis_prefix: redis.outcome.prefix } : {}),
        ...(redis.outcome.dumpFiles.length > 0 ? { redis_dump_files: redis.outcome.dumpFiles } : {}),
        ...(backgroundSchedules !== null ? { background_schedules_removed: backgroundSchedules } : {}),
      },
    });

    const dumpFiles = [...(database.outcome.removed ? database.outcome.dumpFiles : []), ...redis.outcome.dumpFiles];
    return { ok: true, slug, ranSteps, partialFailures, ...(dumpFiles.length > 0 ? { dumpFiles } : {}) };
  }

  /** The app's declared schedules the row delete takes with it; null when unknown. */
  private async countBackgroundSchedules(appId: bigint): Promise<number | null> {
    const schedules = (this.deps.prisma as Partial<Pick<PrismaClient, 'backgroundSchedule'>>).backgroundSchedule;
    if (!schedules) return null;
    return schedules.count({ where: { appId, origin: 'app' } }).catch(() => null);
  }

  /**
   * A database that is still there must keep its record — and the record lives
   * as long as the app row — or it would be orphaned with nothing left to name
   * it. So a failed removal stops the uninstall here, with the app stopped, and
   * uninstalling again retries.
   */
  private async removeAppDatabase(
    appId: bigint,
    slug: string,
    actorUserId: string,
    ranSteps: UninstallStep[],
    partialFailures: Array<{ step: UninstallStep; error: string }>,
  ): Promise<{ ok: true; outcome: UninstallDatabaseOutcome } | { ok: false; failure: UninstallFailure }> {
    if (!this.deps.appDatabases) return { ok: true, outcome: { kind: 'none', removed: false } };
    try {
      const outcome = await this.deps.appDatabases.removeForUninstall({ appId, slug, actorUserId });
      if (outcome.removed) ranSteps.push('app_database_removed');
      return { ok: true, outcome };
    } catch (err) {
      await this.deps.prisma.app.update({ where: { id: appId }, data: { status: 'stopped' } }).catch(() => undefined);
      // BR-bgr-27: the dump before the removal failed — nothing was removed.
      const dumpFailed = err instanceof DatabaseDumpFailedError;
      const errorMessage = dumpFailed ? err.message : `could not remove the app database: ${describe(err)}`;
      this.deps.audit.log({
        appId,
        appSlug: slug,
        action: 'uninstall',
        actorUserId,
        result: 'fail',
        errorMessage,
        metadata: { failed_step: 'app_database_removed', ran_steps: ranSteps, partial_failures: partialFailures, ...(dumpFailed ? { dump_cause: err.dumpCause } : {}) },
      });
      return {
        ok: false,
        failure: dumpFailed
          ? { ok: false, slug, reason: 'database_dump_failed', errorMessage, dumpCause: err.dumpCause }
          : { ok: false, slug, reason: 'database_remove_failed', errorMessage },
      };
    }
  }

  /** The app's Redis, like the database: a failure stops the uninstall with the app stopped, and uninstalling again retries. */
  private async removeAppRedis(
    appId: bigint,
    slug: string,
    actorUserId: string,
    ranSteps: UninstallStep[],
    partialFailures: Array<{ step: UninstallStep; error: string }>,
  ): Promise<{ ok: true; outcome: AppRedisRemoval } | { ok: false; failure: UninstallFailure }> {
    if (!this.deps.appRedis) return { ok: true, outcome: { kind: 'none', dumpFiles: [] } };
    try {
      const outcome = await this.deps.appRedis.removeForUninstall({ appId, slug, actorUserId });
      if (outcome.kind === 'managed') ranSteps.push('app_redis_removed');
      return { ok: true, outcome };
    } catch (err) {
      await this.deps.prisma.app.update({ where: { id: appId }, data: { status: 'stopped' } }).catch(() => undefined);
      const dumpFailed = err instanceof AppRedisDumpFailedError;
      const errorMessage = dumpFailed ? err.message : `could not remove the app Redis: ${describe(err)}`;
      this.deps.audit.log({
        appId,
        appSlug: slug,
        action: 'uninstall',
        actorUserId,
        result: 'fail',
        errorMessage,
        metadata: { failed_step: 'app_redis_removed', ran_steps: ranSteps, partial_failures: partialFailures, ...(dumpFailed ? { dump_cause: err.dumpCause } : {}) },
      });
      return {
        ok: false,
        failure: dumpFailed
          ? { ok: false, slug, reason: 'redis_dump_failed', errorMessage, dumpCause: err.dumpCause }
          : { ok: false, slug, reason: 'redis_remove_failed', errorMessage },
      };
    }
  }

  private async revokeAiCredential(
    installDir: string,
    slug: string,
    actorUserId: string,
    ranSteps: UninstallStep[],
    partialFailures: Array<{ step: UninstallStep; error: string }>,
  ): Promise<void> {
    if (!this.deps.aiRevoker) return;
    try {
      const env = await readEnvFile(join(installDir, '.env'), this.deps.envWriter);
      const credential = env?.values.PLAY_AI_CREDENTIAL;
      const gatewayUrl = env?.values.PLAY_AI_GATEWAY_URL;
      // An app that never received platform AI has nothing to revoke; the
      // step is simply not part of its uninstall.
      if (!credential || !gatewayUrl) return;

      const result = await this.deps.aiRevoker.revokeOrEnqueue({
        appSlug: slug,
        gatewayUrl,
        credential,
        reason: 'uninstall',
        actorUserId,
      });
      if (result.outcome === 'revoked') ranSteps.push('ai_credential_revoked');
      else partialFailures.push({ step: 'ai_credential_revoked', error: `queued for retry: ${result.error}` });
    } catch (err) {
      partialFailures.push({ step: 'ai_credential_revoked', error: describe(err) });
    }
  }
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
