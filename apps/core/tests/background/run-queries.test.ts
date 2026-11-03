// play-vivo Phase 2 — the read side of the Runs screen (CAP-pv-runs-screen).
//
// `RunQueries` runs over an in-memory stand-in for `prisma.backgroundRun` that
// evaluates the same `where` shapes Prisma receives (AND / OR, equality,
// `contains`, `lt` / `gt` on the id and the `schedule.route` relation), so the
// filters are proved on the objects the database would get.
//
// AC-pv-22: each filter (state, origin, app, text over schedule, route, error
//   and output), "Mostrando N de M" (`total`), 20 per page with an id cursor,
//   and "N execuções novas" (`countNewer`); a text above 200 is refused.
// AC-pv-23: the detail carries target, timezone, attempt, policies, output and
//   the truncation flag.

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import {
  MAX_RUN_QUERY_LENGTH,
  RUN_PAGE_SIZE,
  RunQueries,
  RunQueryError,
  type RunQueriesClient,
} from '../../src/background/run-queries.js';

// E2E_VPS=1 runs the deployed query over the real VPS history. The default
// suite keeps the in-memory filter tests below independent of that bench.
describe.skipIf(process.env.E2E_VPS !== '1')('deployed Runs queries on the VPS', () => {
  it('AC-pv-49: lists and filters 90 days of minute runs within 2000 ms', () => {
    const script = fileURLToPath(new URL('../../scripts/seed-background-runs.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [script], {
      encoding: 'utf8',
      timeout: 180_000,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
    });
    process.stdout.write(result.stdout ?? '');
    process.stderr.write(result.stderr ?? '');
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/129600 execuções semeadas/);
    expect(result.stdout.match(/seed-background-runs: ✓ /g)).toHaveLength(13);
    const worst = result.stdout.match(/pior medida (\d+) ms de 2000 ms permitidos \(pior de 3 rodadas cada\)/);
    expect(worst).not.toBeNull();
    expect(Number(worst?.[1])).toBeLessThanOrEqual(2000);
    expect(result.stdout).toContain('semente apagada');
  }, 200_000);
});

interface ScheduleRow {
  id: bigint;
  route: string | null;
  timezone: string;
  missedPolicy: string;
  overlapPolicy: string;
}

interface RunRow {
  id: bigint;
  scheduleId: bigint | null;
  appId: bigint | null;
  appSlug: string | null;
  origin: string;
  name: string;
  trigger: string;
  status: string;
  dedupKey: string | null;
  scheduledFor: Date;
  attempt: number;
  maxAttempts: number;
  timeoutSeconds: number;
  startedAt: Date | null;
  finishedAt: Date | null;
  durationMs: number | null;
  nextAttemptAt: Date | null;
  failureReason: string | null;
  httpStatus: number | null;
  output: string | null;
  outputTruncated: boolean;
  createdAt: Date;
  updatedAt: Date;
}

type Where = Record<string, unknown>;

function matchesValue(value: unknown, condition: unknown): boolean {
  if (condition && typeof condition === 'object' && !(condition instanceof Date)) {
    const c = condition as Record<string, unknown>;
    if ('contains' in c) {
      return typeof value === 'string' && value.toLowerCase().includes(String(c.contains).toLowerCase());
    }
    if ('lt' in c) return (value as bigint) < (c.lt as bigint);
    if ('gt' in c) return (value as bigint) > (c.gt as bigint);
    throw new Error(`unsupported condition ${JSON.stringify(Object.keys(c))}`);
  }
  return value === condition;
}

class MemoryRuns {
  runs: RunRow[] = [];
  schedules = new Map<bigint, ScheduleRow>();

  private matches(row: RunRow, where: Where | undefined): boolean {
    if (!where) return true;
    return Object.entries(where).every(([key, condition]) => {
      if (key === 'AND') return (condition as Where[]).every((w) => this.matches(row, w));
      if (key === 'OR') return (condition as Where[]).some((w) => this.matches(row, w));
      if (key === 'schedule') {
        const schedule = row.scheduleId != null ? this.schedules.get(row.scheduleId) : undefined;
        if (!schedule) return false;
        return Object.entries(condition as Where).every(([field, c]) =>
          matchesValue(schedule[field as keyof ScheduleRow], c),
        );
      }
      return matchesValue(row[key as keyof RunRow], condition);
    });
  }

  client(): RunQueriesClient {
    const backgroundRun = {
      findMany: async (args: { where?: Where; take?: number }) => {
        const rows = this.runs.filter((r) => this.matches(r, args.where)).sort((a, b) => (a.id < b.id ? 1 : -1));
        return args.take ? rows.slice(0, args.take) : rows;
      },
      count: async (args: { where?: Where }) => this.runs.filter((r) => this.matches(r, args.where)).length,
      findFirst: async (args: { where?: Where }) => {
        const row = this.runs.find((r) => this.matches(r, args.where));
        if (!row) return null;
        const schedule = row.scheduleId != null ? this.schedules.get(row.scheduleId) ?? null : null;
        return { ...row, schedule };
      },
    };
    return { backgroundRun } as unknown as RunQueriesClient;
  }
}

const T0 = new Date('2026-10-01T12:00:00Z');
let nextId = 1n;

function run(overrides: Partial<RunRow> = {}): RunRow {
  const id = overrides.id ?? nextId++;
  return {
    id,
    scheduleId: 1n,
    appId: null,
    appSlug: null,
    origin: 'system',
    name: 'cert_retry',
    trigger: 'schedule',
    status: 'succeeded',
    dedupKey: `k:${id}`,
    scheduledFor: new Date(T0.getTime() + Number(id) * 60_000),
    attempt: 1,
    maxAttempts: 4,
    timeoutSeconds: 60,
    startedAt: null,
    finishedAt: null,
    durationMs: 12,
    nextAttemptAt: null,
    failureReason: null,
    httpStatus: null,
    output: null,
    outputTruncated: false,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function seed(): MemoryRuns {
  nextId = 1n;
  const db = new MemoryRuns();
  db.schedules.set(1n, { id: 1n, route: null, timezone: 'UTC', missedPolicy: 'skip', overlapPolicy: 'skip' });
  db.schedules.set(2n, {
    id: 2n,
    route: '/jobs/send-digest',
    timezone: 'America/Sao_Paulo',
    missedPolicy: 'catch_up_once',
    overlapPolicy: 'queue',
  });
  db.runs.push(
    run({ status: 'succeeded' }),
    run({ status: 'failed', failureReason: 'error', output: 'ECONNREFUSED caddy admin' }),
    run({ scheduleId: 2n, origin: 'app', appSlug: 'blog', name: 'digest', status: 'succeeded', output: 'sent 3' }),
    run({ scheduleId: 2n, origin: 'app', appSlug: 'blog', name: 'digest', status: 'failed', httpStatus: 500 }),
    run({ scheduleId: 2n, origin: 'app', appSlug: 'shop', name: 'cleanup', status: 'running' }),
  );
  return db;
}

describe('RunQueries.listRuns (AC-pv-22)', () => {
  it('lists newest first with the total', async () => {
    const queries = new RunQueries(seed().client());
    const page = await queries.listRuns();
    expect(page.items.map((r) => r.id)).toEqual(['5', '4', '3', '2', '1']);
    expect(page.total).toBe(5);
    expect(page.nextCursor).toBeNull();
    expect(page.items[0]).toMatchObject({ origin: 'app', appSlug: 'shop', status: 'running', attempt: 1 });
  });

  it('filters by state', async () => {
    const page = await new RunQueries(seed().client()).listRuns({ filters: { status: 'failed' } });
    expect(page.items.map((r) => r.id)).toEqual(['4', '2']);
    expect(page.total).toBe(2);
  });

  it('filters by origin', async () => {
    const page = await new RunQueries(seed().client()).listRuns({ filters: { origin: 'system' } });
    expect(page.items.map((r) => r.id)).toEqual(['2', '1']);
  });

  it('filters by app', async () => {
    const page = await new RunQueries(seed().client()).listRuns({ filters: { appSlug: 'blog' } });
    expect(page.items.map((r) => r.id)).toEqual(['4', '3']);
  });

  it('matches the text against schedule name, route, failure reason and output', async () => {
    const queries = new RunQueries(seed().client());
    expect((await queries.listRuns({ filters: { q: 'cleanup' } })).items.map((r) => r.id)).toEqual(['5']);
    expect((await queries.listRuns({ filters: { q: 'send-digest' } })).items.map((r) => r.id)).toEqual(['5', '4', '3']);
    expect((await queries.listRuns({ filters: { q: 'error' } })).items.map((r) => r.id)).toEqual(['2']);
    expect((await queries.listRuns({ filters: { q: 'econnrefused' } })).items.map((r) => r.id)).toEqual(['2']);
    expect((await queries.listRuns({ filters: { q: '  sent 3 ' } })).items.map((r) => r.id)).toEqual(['3']);
  });

  it('combines filters', async () => {
    const page = await new RunQueries(seed().client()).listRuns({
      filters: { status: 'failed', origin: 'app', appSlug: 'blog', q: 'digest' },
    });
    expect(page.items.map((r) => r.id)).toEqual(['4']);
    expect(page.total).toBe(1);
  });

  it('refuses a text above 200 characters', async () => {
    const queries = new RunQueries(seed().client());
    await expect(queries.listRuns({ filters: { q: 'x'.repeat(MAX_RUN_QUERY_LENGTH + 1) } })).rejects.toBeInstanceOf(
      RunQueryError,
    );
    await expect(queries.listRuns({ filters: { q: 'x'.repeat(MAX_RUN_QUERY_LENGTH) } })).resolves.toMatchObject({
      total: 0,
    });
  });

  it('pages 20 at a time with an id cursor while the total stays the filter total', async () => {
    nextId = 1n;
    const db = new MemoryRuns();
    for (let i = 0; i < 45; i += 1) db.runs.push(run());
    const queries = new RunQueries(db.client());

    const first = await queries.listRuns();
    expect(first.items).toHaveLength(RUN_PAGE_SIZE);
    expect(first.items[0]!.id).toBe('45');
    expect(first.total).toBe(45);
    expect(first.nextCursor).toBe('26');

    // A run that arrives between pages does not shift the next page.
    db.runs.push(run());
    const second = await queries.listRuns({ cursor: first.nextCursor });
    expect(second.items.map((r) => r.id)[0]).toBe('25');
    expect(second.nextCursor).toBe('6');

    const third = await queries.listRuns({ cursor: second.nextCursor });
    expect(third.items.map((r) => r.id)).toEqual(['5', '4', '3', '2', '1']);
    expect(third.nextCursor).toBeNull();
  });

  it('refuses a cursor that is not an id', async () => {
    await expect(new RunQueries(seed().client()).listRuns({ cursor: '1 OR 1=1' })).rejects.toBeInstanceOf(
      RunQueryError,
    );
  });
});

describe('RunQueries.countNewer (AC-pv-22)', () => {
  it('counts the runs above the newest one shown, under the same filters', async () => {
    const db = seed();
    const queries = new RunQueries(db.client());
    expect(await queries.countNewer('5')).toBe(0);
    db.runs.push(run({ status: 'failed' }), run({ status: 'succeeded' }), run({ status: 'failed' }));
    expect(await queries.countNewer('5')).toBe(3);
    expect(await queries.countNewer('5', { status: 'failed' })).toBe(2);
    expect(await queries.countNewer('2', { status: 'failed' })).toBe(3);
  });
});

describe('RunQueries.getRun (AC-pv-23)', () => {
  it('returns the app run with route, timezone, policies and output', async () => {
    const db = seed();
    db.runs.push(
      run({
        scheduleId: 2n,
        origin: 'app',
        appSlug: 'blog',
        name: 'digest',
        status: 'failed',
        attempt: 4,
        failureReason: 'error',
        httpStatus: 502,
        output: '…tail',
        outputTruncated: true,
      }),
    );
    const detail = await new RunQueries(db.client()).getRun('6');
    expect(detail).toMatchObject({
      id: '6',
      origin: 'app',
      target: '/jobs/send-digest',
      timezone: 'America/Sao_Paulo',
      attempt: 4,
      maxAttempts: 4,
      timeoutSeconds: 60,
      failureReason: 'error',
      httpStatus: 502,
      output: '…tail',
      outputTruncated: true,
      policies: { missed: 'catch_up_once', overlap: 'queue' },
    });
  });

  it('uses the task key as the target of a system run', async () => {
    const detail = await new RunQueries(seed().client()).getRun('2');
    expect(detail).toMatchObject({ target: 'cert_retry', timezone: 'UTC', policies: { missed: 'skip' } });
  });

  it('falls back to UTC and no policies when the schedule is gone', async () => {
    const db = seed();
    db.runs.push(run({ scheduleId: null, origin: 'app', appSlug: 'gone', name: 'old' }));
    const detail = await new RunQueries(db.client()).getRun('6');
    expect(detail).toMatchObject({ target: null, timezone: 'UTC', policies: null });
  });

  it('returns null for an unknown run and refuses a malformed id', async () => {
    const queries = new RunQueries(seed().client());
    expect(await queries.getRun('999')).toBeNull();
    await expect(queries.getRun('abc')).rejects.toBeInstanceOf(RunQueryError);
  });
});
