// "Precisa de você" (play-vivo, CAP-pv-attention, AC-pv-21).
//
// Nothing here is stored: every item is derived from the current state, so it
// disappears on its own when its cause does.
//
// - `run_failed`: per schedule, the latest run that reached an outcome
//   (succeeded, failed or timed out). When that outcome is a final failure the
//   schedule needs the owner; the next run that ends well clears it, and a new
//   failure after that reopens one item, never a second one.
// - `domain_http_only`: a bound domain whose certificate fell back to HTTP;
//   it leaves when the certificate is issued or the domain is removed.
// - `worker_crash_loop` belongs to the app workers (Phase 4); the kind is part
//   of the vocabulary so the panel and the core agree on it already.

import type { PrismaClient } from '@prisma/client';

import type { RunOrigin } from './types.js';

export const ATTENTION_KINDS = ['run_failed', 'worker_crash_loop', 'domain_http_only'] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

export const ATTENTION_ACTIONS = ['retry', 'view_output', 'view_task', 'restart', 'keep_stopped', 'view_logs'] as const;
export type AttentionAction = (typeof ATTENTION_ACTIONS)[number];

/** The actions each kind offers, in the panel's order. */
export const ATTENTION_KIND_ACTIONS: Record<AttentionKind, readonly AttentionAction[]> = {
  run_failed: ['retry', 'view_output'],
  worker_crash_loop: ['restart', 'keep_stopped', 'view_logs'],
  domain_http_only: ['view_task'],
};

/** Outcomes that settle whether a schedule needs the owner. */
const OUTCOME_STATUSES = ['succeeded', 'failed', 'timed_out'] as const;
const FINAL_FAILURE_STATUSES = new Set<string>(['failed', 'timed_out']);

export interface AttentionItem {
  kind: AttentionKind;
  /** The schedule name of a run, the hostname of a domain. */
  target: string;
  actions: AttentionAction[];
  runId?: string;
  appSlug?: string;
  origin?: RunOrigin;
  status?: string;
  /** When the cause started (the run ended, the domain was last touched). */
  since: Date;
}

/** The part of Prisma the attention list reads (tests hand in an in-memory stand-in). */
export type AttentionClient = Pick<PrismaClient, 'backgroundRun' | 'appDomain'>;

export class AttentionService {
  constructor(private readonly prisma: AttentionClient) {}

  async items(): Promise<AttentionItem[]> {
    const [runs, domains] = await Promise.all([this.failedSchedules(), this.httpOnlyDomains()]);
    return [...runs, ...domains];
  }

  /** One item per schedule whose latest outcome is a final failure, newest first. */
  async failedSchedules(): Promise<AttentionItem[]> {
    const latest = await this.prisma.backgroundRun.groupBy({
      by: ['scheduleId'],
      where: { scheduleId: { not: null }, status: { in: [...OUTCOME_STATUSES] } },
      _max: { id: true },
    });
    const ids = latest.flatMap((group) => (group._max.id != null ? [group._max.id] : []));
    if (ids.length === 0) return [];
    const rows = await this.prisma.backgroundRun.findMany({
      where: { id: { in: ids }, status: { in: [...FINAL_FAILURE_STATUSES] } },
      orderBy: { id: 'desc' },
    });
    return rows.map((row) => ({
      kind: 'run_failed' as const,
      target: row.name,
      actions: [...ATTENTION_KIND_ACTIONS.run_failed],
      runId: row.id.toString(),
      ...(row.appSlug ? { appSlug: row.appSlug } : {}),
      origin: row.origin as RunOrigin,
      status: row.status,
      since: row.finishedAt ?? row.scheduledFor,
    }));
  }

  async httpOnlyDomains(): Promise<AttentionItem[]> {
    const rows = await this.prisma.appDomain.findMany({
      where: { certStatus: 'http_only_fallback', removedAt: null },
      include: { app: { select: { slug: true } } },
      orderBy: { id: 'asc' },
    });
    return rows.map((row) => ({
      kind: 'domain_http_only' as const,
      target: row.hostname,
      actions: [...ATTENTION_KIND_ACTIONS.domain_http_only],
      appSlug: row.app.slug,
      since: row.updatedAt,
    }));
  }
}
