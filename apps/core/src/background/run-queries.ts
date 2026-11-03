// Read side of the Runs screen (play-vivo, CAP-pv-runs-screen, IF-pv-05).
//
// The list is newest first by `id` (an autoincrement, so it follows creation
// order) and pages with an `id` cursor: the next page is "older than the last
// row I showed", which stays stable while new runs arrive on top. `countNewer`
// is the same filter above an id, so the panel can say "N execuções novas ·
// mostrar" without redrawing the list under the cursor (AC-pv-22).
//
// The text filter matches the schedule name, the app route, the failure
// reason and the output. It is refused above 200 characters — the panel caps
// the field with `maxLength`, this is the server-side half.

import type { Prisma, PrismaClient } from '@prisma/client';

import type { MissedPolicy, OverlapPolicy, RunOrigin, RunStatus, RunTrigger } from './types.js';

export const RUN_PAGE_SIZE = 20;
export const MAX_RUN_PAGE_SIZE = 100;
export const MAX_RUN_QUERY_LENGTH = 200;

export interface RunListFilters {
  status?: RunStatus;
  origin?: RunOrigin;
  appSlug?: string;
  q?: string;
}

export interface RunListItem {
  id: string;
  origin: RunOrigin;
  name: string;
  appSlug: string | null;
  status: RunStatus;
  trigger: RunTrigger;
  scheduledFor: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  durationMs: number | null;
  attempt: number;
  maxAttempts: number;
}

export interface RunPage {
  items: RunListItem[];
  total: number;
  nextCursor: string | null;
}

export interface RunDetail extends RunListItem {
  /** The route of an app schedule, or the system task key. */
  target: string | null;
  /** The schedule's display timezone (RULE-pv-03); UTC when the schedule is gone. */
  timezone: string;
  timeoutSeconds: number;
  failureReason: string | null;
  httpStatus: number | null;
  output: string | null;
  outputTruncated: boolean;
  policies: { missed: MissedPolicy; overlap: OverlapPolicy } | null;
}

export class RunQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RunQueryError';
  }
}

/** The part of Prisma the queries use (tests hand in an in-memory stand-in). */
export type RunQueriesClient = Pick<PrismaClient, 'backgroundRun'>;

/** Trims the text filter and drops empty values; a text above 200 characters is refused. */
export function normalizeRunFilters(filters: RunListFilters = {}): RunListFilters {
  const clean: RunListFilters = {};
  if (filters.status) clean.status = filters.status;
  if (filters.origin) clean.origin = filters.origin;
  if (filters.appSlug) clean.appSlug = filters.appSlug;
  const q = filters.q?.trim();
  if (q) {
    if (q.length > MAX_RUN_QUERY_LENGTH) {
      throw new RunQueryError(`search text is limited to ${MAX_RUN_QUERY_LENGTH} characters`);
    }
    clean.q = q;
  }
  return clean;
}

/** The Prisma filter of the list. Callers pass normalized filters. */
export function runWhere(filters: RunListFilters): Prisma.BackgroundRunWhereInput {
  const and: Prisma.BackgroundRunWhereInput[] = [];
  if (filters.status) and.push({ status: filters.status });
  if (filters.origin) and.push({ origin: filters.origin });
  if (filters.appSlug) and.push({ appSlug: filters.appSlug });
  if (filters.q) {
    const contains = filters.q;
    and.push({
      OR: [
        { name: { contains } },
        { schedule: { route: { contains } } },
        { failureReason: { contains } },
        { output: { contains } },
      ],
    });
  }
  return { AND: and };
}

function parseId(id: string, label: string): bigint {
  if (!/^\d{1,19}$/.test(id)) throw new RunQueryError(`invalid ${label} "${id}"`);
  return BigInt(id);
}

type ListRow = Awaited<ReturnType<PrismaClient['backgroundRun']['findFirstOrThrow']>>;

function toListItem(row: ListRow): RunListItem {
  return {
    id: row.id.toString(),
    origin: row.origin as RunOrigin,
    name: row.name,
    appSlug: row.appSlug,
    status: row.status as RunStatus,
    trigger: row.trigger as RunTrigger,
    scheduledFor: row.scheduledFor,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
    durationMs: row.durationMs,
    attempt: row.attempt,
    maxAttempts: row.maxAttempts,
  };
}

export class RunQueries {
  constructor(private readonly prisma: RunQueriesClient) {}

  async listRuns(input: { filters?: RunListFilters; cursor?: string | null; limit?: number } = {}): Promise<RunPage> {
    const filters = normalizeRunFilters(input.filters);
    const limit = Math.min(MAX_RUN_PAGE_SIZE, Math.max(1, Math.floor(input.limit ?? RUN_PAGE_SIZE)));
    const where = runWhere(filters);
    const pageWhere: Prisma.BackgroundRunWhereInput = input.cursor
      ? { AND: [where, { id: { lt: parseId(input.cursor, 'cursor') } }] }
      : where;
    const [rows, total] = await Promise.all([
      this.prisma.backgroundRun.findMany({ where: pageWhere, orderBy: { id: 'desc' }, take: limit + 1 }),
      this.prisma.backgroundRun.count({ where }),
    ]);
    const page = rows.slice(0, limit);
    return {
      items: page.map(toListItem),
      total,
      nextCursor: rows.length > limit ? page[page.length - 1]!.id.toString() : null,
    };
  }

  /** Runs matching the filters that arrived after `afterId` (the newest row the owner sees). */
  async countNewer(afterId: string, filters?: RunListFilters): Promise<number> {
    const where = runWhere(normalizeRunFilters(filters));
    return this.prisma.backgroundRun.count({
      where: { AND: [where, { id: { gt: parseId(afterId, 'run id') } }] },
    });
  }

  async getRun(id: string): Promise<RunDetail | null> {
    const row = await this.prisma.backgroundRun.findFirst({
      where: { id: parseId(id, 'run id') },
      include: {
        schedule: { select: { route: true, timezone: true, missedPolicy: true, overlapPolicy: true } },
      },
    });
    if (!row) return null;
    const schedule = row.schedule;
    return {
      ...toListItem(row),
      target: schedule?.route ?? (row.origin === 'system' ? row.name : null),
      timezone: schedule?.timezone ?? 'UTC',
      timeoutSeconds: row.timeoutSeconds,
      failureReason: row.failureReason,
      httpStatus: row.httpStatus,
      output: row.output,
      outputTruncated: row.outputTruncated,
      policies: schedule
        ? { missed: schedule.missedPolicy as MissedPolicy, overlap: schedule.overlapPolicy as OverlapPolicy }
        : null,
    };
  }
}
