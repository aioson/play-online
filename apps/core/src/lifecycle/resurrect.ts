import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/index.js';
import type { Pm2AppWrapper } from '../pm2-wrapper/index.js';

// AC-RC-15 + edge case "VPS reboot during install":
//   1. Run `pm2 resurrect` to replay the saved process list.
//   2. Walk every apps row whose status was 'installing' or 'running' at the
//      moment of the crash. If PM2 doesn't know about it now, transition to
//      'error'. Apps with status 'stopped' / 'error' / 'uninstalling' stay
//      put — the operator already saw whatever happened.
//   3. Emit one audit row per status transition with metadata
//      `boot_reconciliation: true`.
//
// PM2's resurrect functionality is not exposed by the npm IPC API — we shell
// out to the pm2 binary instead. The runner is injectable for tests.

export type ResurrectRunner = () => Promise<{ exitCode: number; stderr: string }>;

export interface ResurrectDeps {
  prisma: PrismaClient;
  pm2: Pm2AppWrapper;
  audit: AuditLogger;
  /** Defaults to invoking `pm2 resurrect` via execFile. */
  runResurrect?: ResurrectRunner;
}

export interface ResurrectInput {
  actorUserId: string;
}

export interface ResurrectResult {
  ok: boolean;
  resurrectedCount: number;
  /** Apps whose status moved to 'error' because PM2 forgot them. */
  reconciledToError: string[];
  /** PM2 process names that came back online. */
  online: string[];
  errorMessage?: string;
}

export class LifecycleResurrect {
  private readonly runResurrect: ResurrectRunner;

  constructor(private readonly deps: ResurrectDeps) {
    this.runResurrect = deps.runResurrect ?? defaultResurrectRunner;
  }

  async resurrect(input: ResurrectInput): Promise<ResurrectResult> {
    // 1. Replay PM2's saved process list.
    let resurrectError: string | undefined;
    try {
      const out = await this.runResurrect();
      if (out.exitCode !== 0) {
        resurrectError = `pm2 resurrect exited ${out.exitCode}: ${truncate(out.stderr)}`;
      }
    } catch (err) {
      resurrectError = err instanceof Error ? err.message : String(err);
    }

    // 2. Snapshot PM2's view + DB's view.
    const [pm2Processes, candidates] = await Promise.all([
      this.deps.pm2.describe('all').catch(() => null), // some clients accept 'all'; fall back below
      this.deps.prisma.app.findMany({
        where: { status: { in: ['installing', 'running'] } },
        select: { id: true, slug: true, status: true },
      }),
    ]);

    const online = new Set<string>();
    if (pm2Processes) {
      online.add(pm2Processes.name);
    } else {
      // describe('all') wasn't supported by the client — fall back to list().
      const list = await this.deps.pm2['client' as keyof typeof this.deps.pm2 as never] as never;
      // Defensive: if there's no usable client, skip enrichment; reconciler
      // below still flips installing→error which is the worst-case correct
      // outcome.
      void list;
    }

    // Walk via the wrapper's describe(slug) once per row when we couldn't
    // enumerate them in one shot.
    if (pm2Processes === null) {
      for (const row of candidates) {
        const desc = await this.deps.pm2.describe(row.slug).catch(() => null);
        if (desc && desc.status === 'online') online.add(row.slug);
      }
    }

    const reconciledToError: string[] = [];
    for (const row of candidates) {
      if (online.has(row.slug)) continue;
      try {
        await this.deps.prisma.app.update({
          where: { id: row.id },
          data: { status: 'error' },
        });
        reconciledToError.push(row.slug);
        this.deps.audit.log({
          appId: row.id,
          appSlug: row.slug,
          action: 'status_change',
          actorUserId: input.actorUserId,
          result: 'partial',
          metadata: {
            boot_reconciliation: true,
            previous_status: row.status,
            new_status: 'error',
          },
        });
      } catch (err) {
        // Best-effort — log to stderr and keep going. We don't want one bad
        // row to block the rest of the recovery.
        process.stderr.write(
          `[resurrect] failed to reconcile slug=${row.slug}: ${err instanceof Error ? err.message : String(err)}\n`,
        );
      }
    }

    return {
      ok: !resurrectError,
      resurrectedCount: online.size,
      reconciledToError,
      online: [...online],
      errorMessage: resurrectError,
    };
  }
}

async function defaultResurrectRunner(): Promise<{ exitCode: number; stderr: string }> {
  const { execFile } = await import('node:child_process');
  return new Promise((resolve) => {
    execFile('pm2', ['resurrect'], (err, _stdout, stderr) => {
      resolve({
        exitCode: err && 'code' in err && typeof err.code === 'number' ? err.code : err ? 1 : 0,
        stderr: String(stderr ?? ''),
      });
    });
  });
}

function truncate(s: string): string {
  if (s.length <= 4096) return s;
  return s.slice(0, 4096) + '\n…(truncated)';
}
