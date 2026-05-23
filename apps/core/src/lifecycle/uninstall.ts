import { rm } from 'node:fs/promises';
import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';
import type { LifecycleCaddyDeps } from './install.js';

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
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  audit: AuditLogger;
  /** Phase 2 — present only when CADDY_ADMIN_URL is wired. */
  caddy?: LifecycleCaddyDeps;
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
}

export interface UninstallFailure {
  ok: false;
  slug: string;
  reason: 'app_not_found' | 'db_delete_failed';
  errorMessage?: string;
}

export type UninstallResult = UninstallSuccess | UninstallFailure;

export type UninstallStep =
  | 'mark_uninstalling'
  | 'pm2_stop'
  | 'pm2_remove'
  | 'caddy_unbind'
  | 'cert_jobs_abandoned'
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
      partialFailures.push({ step: 'pm2_stop', error: describe(err) });
    }

    // 3. pm2 remove (delete from PM2 process list)
    try {
      await this.deps.pm2.remove(slug);
      ranSteps.push('pm2_remove');
    } catch (err) {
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

    // 4. rm -rf install_dir
    try {
      await rm(app.installDir, { recursive: true, force: true });
      ranSteps.push('rm_install_dir');
    } catch (err) {
      partialFailures.push({ step: 'rm_install_dir', error: describe(err) });
    }

    // 5. Hard delete apps row. This CASCADEs app_ports + app_runtimes and
    //    nulls install_audit_log.app_id while preserving app_slug snapshot.
    //    If this fails the uninstall is genuinely incomplete — return failure.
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
      },
    });

    return { ok: true, slug, ranSteps, partialFailures };
  }
}

function describe(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
