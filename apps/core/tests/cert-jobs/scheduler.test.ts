import { describe, expect, it } from 'vitest';
import type { AuditEvent } from '../../src/audit/types.js';
import type {
  AppDomainRecord,
  AppDomainStoreLike,
  CreateAppDomainInput,
  ListBySlugOptions,
  UpdateCertStatusPatch,
} from '../../src/caddy/prisma-adapter.js';
import type {
  CertJobRecord,
  CertJobStoreLike,
  EnqueueInput,
  MarkAbandonedInput,
  MarkFailedRetryInput,
} from '../../src/cert-jobs/prisma-adapter.js';
import {
  CertJobScheduler,
  type CertIssueOutcome,
  type SchedulerLike,
  type TickInfo,
} from '../../src/cert-jobs/scheduler.js';
import { RETRY_SCHEDULE_MS } from '../../src/cert-jobs/policy.js';

// --- Fakes ----------------------------------------------------------------

class FakeScheduler implements SchedulerLike {
  timeouts: Array<{ ref: { id: number }; handler: () => void; ms: number }> = [];
  intervals: Array<{ ref: { id: number }; handler: () => void; ms: number }> = [];
  private nextId = 1;

  setTimeout(handler: () => void, ms: number) {
    const ref = { id: this.nextId++ };
    this.timeouts.push({ ref, handler, ms });
    return { ref };
  }
  setInterval(handler: () => void, ms: number) {
    const ref = { id: this.nextId++ };
    this.intervals.push({ ref, handler, ms });
    return { ref };
  }
  clearTimeout(token: { ref: unknown }) {
    this.timeouts = this.timeouts.filter((t) => t.ref !== token.ref);
  }
  clearInterval(token: { ref: unknown }) {
    this.intervals = this.intervals.filter((t) => t.ref !== token.ref);
  }
  /** Fire the first scheduled timeout. */
  async fireTimeout(): Promise<void> {
    const t = this.timeouts.shift();
    if (!t) throw new Error('no timeout to fire');
    t.handler();
    // Allow void fire() promise inside the handler to settle.
    await Promise.resolve();
    await Promise.resolve();
  }
  async fireInterval(): Promise<void> {
    const t = this.intervals[0];
    if (!t) throw new Error('no interval to fire');
    t.handler();
    await Promise.resolve();
    await Promise.resolve();
  }
}

class InMemoryCertJobStore implements CertJobStoreLike {
  private rows = new Map<bigint, CertJobRecord>();
  private nextId = 1n;

  async enqueue(input: EnqueueInput): Promise<CertJobRecord> {
    const id = this.nextId++;
    const now = new Date();
    const row: CertJobRecord = {
      id,
      appId: input.appId,
      appDomainId: input.appDomainId,
      hostname: input.hostname.toLowerCase(),
      status: 'pending',
      challenge: input.challenge,
      attempts: 0,
      maxAttempts: 6,
      lastAttemptAt: null,
      nextRetryAt: input.nextRetryAt,
      lastError: null,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(id, row);
    return row;
  }
  async claimNextPending(now: Date): Promise<CertJobRecord | null> {
    let candidate: CertJobRecord | null = null;
    for (const row of this.rows.values()) {
      if (
        row.status === 'pending' &&
        row.nextRetryAt !== null &&
        row.nextRetryAt.getTime() <= now.getTime()
      ) {
        if (
          !candidate ||
          (candidate.nextRetryAt &&
            row.nextRetryAt.getTime() < candidate.nextRetryAt.getTime())
        ) {
          candidate = row;
        }
      }
    }
    if (!candidate) return null;
    candidate.status = 'running';
    candidate.updatedAt = new Date();
    return candidate;
  }
  async markIssued(id: bigint, completedAt: Date): Promise<void> {
    const row = this.rows.get(id)!;
    row.status = 'issued';
    row.lastAttemptAt = completedAt;
    row.lastError = null;
    row.updatedAt = new Date();
  }
  async markFailedRetry(input: MarkFailedRetryInput): Promise<void> {
    const row = this.rows.get(input.id)!;
    row.status = 'pending';
    row.attempts = input.attempts;
    row.nextRetryAt = input.nextRetryAt;
    row.lastError = input.lastError;
    row.lastAttemptAt = input.lastAttemptAt;
    row.updatedAt = new Date();
  }
  async markAbandoned(input: MarkAbandonedInput): Promise<void> {
    const row = this.rows.get(input.id)!;
    row.status = 'abandoned';
    row.attempts = input.attempts;
    row.lastError = input.lastError;
    row.lastAttemptAt = input.lastAttemptAt;
    row.updatedAt = new Date();
  }
  async abandonByDomain(
    appDomainId: bigint,
    reason: string,
    at: Date,
  ): Promise<number> {
    let count = 0;
    for (const row of this.rows.values()) {
      if (
        row.appDomainId === appDomainId &&
        (row.status === 'pending' || row.status === 'running')
      ) {
        row.status = 'abandoned';
        row.lastError = reason;
        row.lastAttemptAt = at;
        count++;
      }
    }
    return count;
  }
  async findById(id: bigint): Promise<CertJobRecord | null> {
    return this.rows.get(id) ?? null;
  }
}

class InMemoryDomainStore implements AppDomainStoreLike {
  rows = new Map<bigint, AppDomainRecord>();
  async createActive(input: CreateAppDomainInput): Promise<AppDomainRecord> {
    const id = BigInt(this.rows.size + 1);
    const row: AppDomainRecord = {
      id,
      appId: input.appId,
      hostname: input.hostname,
      scheme: input.scheme,
      caddyRouteId: input.caddyRouteId,
      certStatus: 'pending',
      certIssuer: null,
      certChallenge: null,
      lastRenewAt: null,
      expiresAt: null,
      boundAt: new Date(),
      removedAt: null,
      updatedAt: new Date(),
    };
    this.rows.set(id, row);
    return row;
  }
  async findActiveByHostname(): Promise<AppDomainRecord | null> {
    return null;
  }
  async findActiveBySlugAndHostname(): Promise<AppDomainRecord | null> {
    return null;
  }
  async listBySlug(
    _slug: string,
    _opts?: ListBySlugOptions,
  ): Promise<AppDomainRecord[]> {
    return [];
  }
  async softRemove(): Promise<void> {}
  async updateCertStatus(id: bigint, patch: UpdateCertStatusPatch): Promise<void> {
    const row = this.rows.get(id);
    if (!row) throw new Error(`AppDomain ${id} not found`);
    if (patch.certStatus !== undefined) row.certStatus = patch.certStatus;
    if (patch.certIssuer !== undefined) row.certIssuer = patch.certIssuer;
    if (patch.certChallenge !== undefined) row.certChallenge = patch.certChallenge;
    if (patch.lastRenewAt !== undefined) row.lastRenewAt = patch.lastRenewAt;
    if (patch.expiresAt !== undefined) row.expiresAt = patch.expiresAt;
  }
}

class CapturingAudit {
  events: AuditEvent[] = [];
  log(event: AuditEvent) {
    this.events.push(event);
  }
}

// --- Harness --------------------------------------------------------------

interface Harness {
  scheduler: CertJobScheduler;
  fake: FakeScheduler;
  jobs: InMemoryCertJobStore;
  domains: InMemoryDomainStore;
  audit: CapturingAudit;
  setNow: (d: Date) => void;
  setExecutor: (fn: (job: CertJobRecord) => Promise<CertIssueOutcome>) => void;
  ticks: TickInfo[];
}

function makeHarness(initialNow = new Date('2026-05-23T09:00:00Z')): Harness {
  let nowRef = initialNow;
  let executorRef: (job: CertJobRecord) => Promise<CertIssueOutcome> = async () => ({
    kind: 'failed',
    lastError: 'default executor',
  });
  const fake = new FakeScheduler();
  const jobs = new InMemoryCertJobStore();
  const domains = new InMemoryDomainStore();
  const audit = new CapturingAudit();
  const ticks: TickInfo[] = [];

  const scheduler = new CertJobScheduler({
    store: jobs,
    appDomainStore: domains,
    executor: (job) => executorRef(job),
    audit,
    intervalMs: 30_000,
    now: () => nowRef,
    scheduler: fake,
    slugForApp: async (appId) => (appId === 10n ? 'demo' : null),
    onTick: (info) => ticks.push(info),
  });

  return {
    scheduler,
    fake,
    jobs,
    domains,
    audit,
    setNow: (d) => {
      nowRef = d;
    },
    setExecutor: (fn) => {
      executorRef = fn;
    },
    ticks,
  };
}

async function seedDomain(h: Harness): Promise<bigint> {
  const row = await h.domains.createActive({
    appId: 10n,
    hostname: 'demo.example.com',
    scheme: 'https',
    caddyRouteId: 'play-online-demo-abc',
  });
  return row.id;
}

// --- Tests ----------------------------------------------------------------

describe('CertJobScheduler — start/stop', () => {
  it('start schedules a startup setTimeout(intervalMs) then switches to setInterval', async () => {
    const h = makeHarness();
    h.scheduler.start();
    expect(h.fake.timeouts).toHaveLength(1);
    expect(h.fake.timeouts[0].ms).toBe(30_000);
    expect(h.fake.intervals).toHaveLength(0);

    await h.fake.fireTimeout();
    expect(h.fake.intervals).toHaveLength(1);
    expect(h.fake.intervals[0].ms).toBe(30_000);

    h.scheduler.stop();
    expect(h.fake.intervals).toHaveLength(0);
  });

  it('start throws if called twice without stop in between', () => {
    const h = makeHarness();
    h.scheduler.start();
    expect(() => h.scheduler.start()).toThrow(/already started/);
    h.scheduler.stop();
  });

  it('runNow ticks without scheduling timers', async () => {
    const h = makeHarness();
    const info = await h.scheduler.runNow();
    expect(info).toEqual({ outcome: 'idle', jobId: null });
    expect(h.fake.timeouts).toHaveLength(0);
    expect(h.fake.intervals).toHaveLength(0);
  });
});

describe('CertJobScheduler — tick outcomes', () => {
  it('idle: queue empty → outcome="idle", no audit, no DB write', async () => {
    const h = makeHarness();
    const info = await h.scheduler.runNow();
    expect(info.outcome).toBe('idle');
    expect(h.audit.events).toHaveLength(0);
  });

  it('issued: executor → issued promotes job + AppDomain + audit cert_issued', async () => {
    const h = makeHarness();
    const domainId = await seedDomain(h);
    const job = await h.jobs.enqueue({
      appId: 10n,
      appDomainId: domainId,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T08:59:00Z'),
    });

    h.setExecutor(async () => ({
      kind: 'issued',
      certIssuer: 'lets-encrypt',
      expiresAt: new Date('2026-08-23T09:00:00Z'),
      challenge: 'http_01',
    }));

    const info = await h.scheduler.runNow();
    expect(info).toEqual({ outcome: 'issued', jobId: job.id });

    const after = await h.jobs.findById(job.id);
    expect(after?.status).toBe('issued');

    const domain = h.domains.rows.get(domainId)!;
    expect(domain.certStatus).toBe('issued');
    expect(domain.certIssuer).toBe('lets-encrypt');
    expect(domain.expiresAt?.toISOString()).toBe('2026-08-23T09:00:00.000Z');
    expect(domain.lastRenewAt).not.toBeNull();
    expect(domain.certChallenge).toBe('http_01');

    const audit = h.audit.events.at(-1)!;
    expect(audit).toMatchObject({
      action: 'cert_issued',
      actorUserId: 'system',
      appSlug: 'demo',
      result: 'success',
    });
  });

  it('retry: executor → failed under threshold reschedules with policy delay + audit cert_failed', async () => {
    const h = makeHarness(new Date('2026-05-23T09:00:00Z'));
    const domainId = await seedDomain(h);
    const job = await h.jobs.enqueue({
      appId: 10n,
      appDomainId: domainId,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T08:59:00Z'),
    });

    h.setExecutor(async () => ({
      kind: 'failed',
      lastError: 'DNS not propagated',
    }));

    const info = await h.scheduler.runNow();
    expect(info).toEqual({ outcome: 'retry', jobId: job.id });

    const after = await h.jobs.findById(job.id);
    expect(after?.status).toBe('pending');
    expect(after?.attempts).toBe(1);
    // First retry delay = 1 min after the second failure (attempts now =1
    // means policy.nextDelay(1) which is 5min). Actually attempts becomes 1
    // *after* this fail, so the scheduler called policy.nextDelay(1) = 5min.
    const expectedDelta = RETRY_SCHEDULE_MS[1];
    expect(after?.nextRetryAt?.getTime()).toBe(
      new Date('2026-05-23T09:00:00Z').getTime() + expectedDelta,
    );
    expect(after?.lastError).toBe('DNS not propagated');

    // AppDomain status is left alone on retry — only abandon/issue mutate it.
    const domain = h.domains.rows.get(domainId)!;
    expect(domain.certStatus).toBe('pending');

    expect(h.audit.events.at(-1)).toMatchObject({
      action: 'cert_failed',
      result: 'fail',
      errorMessage: 'DNS not propagated',
      metadata: expect.objectContaining({
        attempts: 1,
        delay_ms: expectedDelta,
      }),
    });
  });

  it('abandoned: failed at attempts threshold marks job abandoned + AppDomain cert_status=failed + audit cert_abandoned', async () => {
    const h = makeHarness(new Date('2026-05-23T09:00:00Z'));
    const domainId = await seedDomain(h);
    const job = await h.jobs.enqueue({
      appId: 10n,
      appDomainId: domainId,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T08:59:00Z'),
    });
    // Pretend the job has already failed 5 times — the next fail will
    // exhaust the schedule (attempts becomes 6 → abandon).
    await h.jobs.markFailedRetry({
      id: job.id,
      attempts: 5,
      nextRetryAt: new Date('2026-05-23T08:59:00Z'),
      lastError: 'previous error',
      lastAttemptAt: new Date('2026-05-23T08:58:00Z'),
    });

    h.setExecutor(async () => ({
      kind: 'failed',
      lastError: 'rate limited',
    }));

    const info = await h.scheduler.runNow();
    expect(info).toEqual({ outcome: 'abandoned', jobId: job.id });

    const after = await h.jobs.findById(job.id);
    expect(after?.status).toBe('abandoned');
    expect(after?.attempts).toBe(6);

    const domain = h.domains.rows.get(domainId)!;
    expect(domain.certStatus).toBe('failed');

    expect(h.audit.events.at(-1)).toMatchObject({
      action: 'cert_abandoned',
      result: 'fail',
      errorMessage: 'rate limited',
      metadata: expect.objectContaining({ attempts: 6 }),
    });
  });

  it('executor throw is captured as "failed" outcome with the error message', async () => {
    const h = makeHarness();
    const domainId = await seedDomain(h);
    const job = await h.jobs.enqueue({
      appId: 10n,
      appDomainId: domainId,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T08:59:00Z'),
    });

    h.setExecutor(async () => {
      throw new Error('caddy reload timeout');
    });

    const info = await h.scheduler.runNow();
    expect(info.outcome).toBe('retry');
    const after = await h.jobs.findById(job.id);
    expect(after?.lastError).toBe('caddy reload timeout');
  });

  it('skips jobs whose next_retry_at is in the future', async () => {
    const h = makeHarness(new Date('2026-05-23T09:00:00Z'));
    const domainId = await seedDomain(h);
    await h.jobs.enqueue({
      appId: 10n,
      appDomainId: domainId,
      hostname: 'demo.example.com',
      challenge: 'http_01',
      nextRetryAt: new Date('2026-05-23T20:00:00Z'),
    });
    const info = await h.scheduler.runNow();
    expect(info).toEqual({ outcome: 'idle', jobId: null });
    expect(h.audit.events).toHaveLength(0);
  });

  it('fires onTick observer with the final info object', async () => {
    const h = makeHarness();
    await h.scheduler.runNow();
    expect(h.ticks.at(-1)).toEqual({ outcome: 'idle', jobId: null });
  });
});
