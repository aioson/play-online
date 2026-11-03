import { describe, expect, it, vi } from 'vitest';

import type { DbHelper, HelperStatusLine, HelperStep } from '../../src/db-servers/helper-client.js';
import { ServerJobs, type FinishResult, type JobView } from '../../src/db-servers/server-jobs.js';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-23, BR-bgr-04, BR-bgr-25,
// AC-bgr-21) — one job per server, followed through the helper's status
// file, finished by the core, recovered at boot.

interface JobRow {
  id: bigint;
  serverKey: string;
  operation: string;
  state: string;
  step: string | null;
  detail: string | null;
  errorClass: string | null;
  activeKey: string | null;
  helperRun: string | null;
  requestedBy: string;
  createdAt: Date;
  updatedAt: Date;
  finishedAt: Date | null;
}

function fakePrisma() {
  const rows: JobRow[] = [];
  return {
    rows,
    databaseServerJob: {
      async create({ data }: { data: Partial<JobRow> }) {
        if (data.activeKey && rows.some((row) => row.activeKey === data.activeKey)) throw Object.assign(new Error('unique'), { code: 'P2002' });
        const row: JobRow = { id: BigInt(rows.length + 1), state: '', step: null, detail: null, errorClass: null, activeKey: null, helperRun: null, requestedBy: '', serverKey: '', operation: '', createdAt: new Date(), updatedAt: new Date(), finishedAt: null, ...data } as JobRow;
        rows.push(row);
        return { ...row };
      },
      async update({ where, data }: { where: { id: bigint }; data: Partial<JobRow> }) {
        const row = rows.find((item) => item.id === where.id)!;
        Object.assign(row, data);
        return { ...row };
      },
      async findUnique({ where }: { where: { id?: bigint; activeKey?: string } }) {
        const row = rows.find((item) => (where.id !== undefined ? item.id === where.id : item.activeKey === where.activeKey));
        return row ? { ...row } : null;
      },
      async findFirst({ where }: { where: { serverKey: string } }) {
        const row = [...rows].reverse().find((item) => item.serverKey === where.serverKey);
        return row ? { ...row } : null;
      },
      async findMany() {
        return rows.filter((row) => row.activeKey !== null).map((row) => ({ ...row }));
      },
    },
  };
}

class FakeHelper implements DbHelper {
  files = new Map<string, HelperStatusLine[]>();
  triggered: string[] = [];
  answer: { ok: true } | { ok: false; reason: 'unavailable' | 'failed'; message: string } = { ok: true };
  /** The real helper empties <op>.status a moment after the trigger; false keeps the previous run there. */
  truncateOnTrigger = true;
  private release: (() => void) | null = null;
  available() {
    return true;
  }
  trigger(op: string) {
    this.triggered.push(op);
    if (!this.answer.ok) return Promise.resolve(this.answer);
    if (this.truncateOnTrigger) this.files.set(op, []);
    return new Promise<{ ok: true }>((resolve) => {
      this.release = () => resolve({ ok: true });
    });
  }
  write(op: string, step: HelperStep, detail = '', run = 'run-1', at = new Date().toISOString()) {
    const lines = this.files.get(op) ?? [];
    lines.push({ at, run, step, detail });
    this.files.set(op, lines);
    if (step === 'done' || step === 'failed') this.release?.();
  }
  async status(op: string) {
    return [...(this.files.get(op) ?? [])];
  }
  async admin() {
    return null;
  }
  async log() {
    return '';
  }
}

function setup(finish: (lines: HelperStatusLine[]) => Promise<FinishResult> = async () => ({ ok: true }), helperRunning?: (op: string) => Promise<boolean | null>) {
  const prisma = fakePrisma();
  const helper = new FakeHelper();
  const ended: JobView[] = [];
  const jobs = new ServerJobs({
    prisma: prisma as never,
    helper,
    finish: (_server, _op, lines) => finish(lines),
    onEnd: (job) => ended.push(job),
    pollMs: 5,
    ...(helperRunning ? { helperRunning } : {}),
  });
  return { jobs, helper, prisma, ended };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 25));

describe('ServerJobs', () => {
  it('AC-bgr-21: asks the helper for the fixed operation, follows its steps and finishes through the core', async () => {
    const finish = vi.fn(async () => ({ ok: true as const, detail: 'PostgreSQL 14.13 instalado e no ar' }));
    const { jobs, helper, prisma, ended } = setup(finish);
    const job = await jobs.start('postgresql', 'install', 'usr_owner');
    expect(helper.triggered).toEqual(['postgresql-install']);
    expect(job).toMatchObject({ serverKey: 'postgresql', operation: 'install', state: 'requested' });

    helper.write('postgresql-install', 'requested');
    helper.write('postgresql-install', 'package', 'postgresql');
    await tick();
    expect(await jobs.active('postgresql')).toMatchObject({ state: 'running', step: 'package' });

    helper.write('postgresql-install', 'starting', 'postgresql@14-main');
    helper.write('postgresql-install', 'securing');
    helper.write('postgresql-install', 'done', 'postgresql 14 on 127.0.0.1:5432');
    await jobs.waitForIdle();

    expect(finish).toHaveBeenCalledTimes(1);
    expect(prisma.rows[0]).toMatchObject({ state: 'succeeded', step: 'done', activeKey: null, detail: 'PostgreSQL 14.13 instalado e no ar' });
    expect(ended[0]).toMatchObject({ state: 'succeeded' });
    expect(ended[0]!.steps.map((step) => step.step)).toEqual(['requested', 'package', 'starting', 'securing', 'done', 'proof']);
    // AC-bgr-21: the job carries what the proof login read, for the wizard and the card
    expect((await jobs.get('1'))!.version).toBe('PostgreSQL 14.13 instalado e no ar');
    expect(await jobs.active('postgresql')).toBeNull();
  });

  it('AC-bgr-21: BR-bgr-25: a second request follows the running job instead of starting another', async () => {
    const { jobs, helper } = setup();
    const first = await jobs.start('redis-queue', 'install', 'usr_owner');
    const second = await jobs.start('redis-queue', 'install', 'usr_owner');
    expect(second.id).toBe(first.id);
    expect(helper.triggered).toEqual(['redis-queue-install']);
    helper.write('redis-queue-install', 'requested');
    helper.write('redis-queue-install', 'done');
    await jobs.waitForIdle();
  });

  it('AC-bgr-21: BR-bgr-04: the step says the package manager is busy while the helper waits', async () => {
    const { jobs, helper } = setup();
    await jobs.start('postgresql', 'install', 'usr_owner');
    helper.write('postgresql-install', 'requested');
    helper.write('postgresql-install', 'apt_wait', 'another installation holds the package manager');
    await tick();
    expect(await jobs.active('postgresql')).toMatchObject({ state: 'apt_wait', step: 'apt_wait' });
    helper.write('postgresql-install', 'done');
    await jobs.waitForIdle();
  });

  it("AC-bgr-21: a helper's failure ends the job with its reason and class", async () => {
    const { jobs, helper, prisma } = setup();
    await jobs.start('mysql', 'install', 'usr_owner');
    helper.write('mysql-install', 'requested');
    helper.write('mysql-install', 'failed', "not_applicable: the panel's mariadb already holds port 3306");
    await jobs.waitForIdle();
    expect(prisma.rows[0]).toMatchObject({ state: 'failed', errorClass: 'not_applicable', activeKey: null });
    expect((await jobs.latest('mysql'))!.error).toEqual({ class: 'not_applicable', message: "not_applicable: the panel's mariadb already holds port 3306" });
  });

  it('a helper that is not installed fails at once as helper_unavailable', async () => {
    const { jobs, helper, prisma } = setup();
    helper.answer = { ok: false, reason: 'unavailable', message: 'postgresql-install: ENOENT' };
    await jobs.start('postgresql', 'install', 'usr_owner');
    await jobs.waitForIdle();
    expect(prisma.rows[0]).toMatchObject({ state: 'failed', errorClass: 'helper_unavailable' });
  });

  it("the core's own finish can fail the job (the proof login did not work)", async () => {
    const { jobs, helper, prisma } = setup(async () => ({ ok: false, errorClass: 'proof_failed', message: 'the administrator login was refused' }));
    await jobs.start('redis-cache', 'install', 'usr_owner');
    helper.write('redis-cache-install', 'requested');
    helper.write('redis-cache-install', 'done');
    await jobs.waitForIdle();
    expect(prisma.rows[0]).toMatchObject({ state: 'failed', errorClass: 'proof_failed' });
  });

  it('AC-bgr-21: RULE-bgr-23: at boot, a finished run is settled, a live one is followed, a dead one is interrupted', async () => {
    const { jobs, helper, prisma } = setup();
    const old = new Date(Date.now() - 10 * 60_000).toISOString();
    prisma.rows.push(
      { id: 1n, serverKey: 'postgresql', operation: 'install', state: 'running', step: 'securing', detail: null, errorClass: null, activeKey: 'postgresql', helperRun: 'r1', requestedBy: 'u', createdAt: new Date(), updatedAt: new Date(), finishedAt: null },
      { id: 2n, serverKey: 'redis-cache', operation: 'install', state: 'running', step: 'package', detail: null, errorClass: null, activeKey: 'redis-cache', helperRun: 'r2', requestedBy: 'u', createdAt: new Date(), updatedAt: new Date(), finishedAt: null },
      { id: 3n, serverKey: 'mysql', operation: 'install', state: 'running', step: 'package', detail: null, errorClass: null, activeKey: 'mysql', helperRun: 'r3', requestedBy: 'u', createdAt: new Date(), updatedAt: new Date(), finishedAt: null },
    );
    helper.write('postgresql-install', 'requested', '', 'r1', old);
    helper.write('postgresql-install', 'done', '', 'r1', old);
    helper.write('redis-cache-install', 'requested', '', 'r2');
    helper.write('mysql-install', 'requested', '', 'r3', old);

    expect(await jobs.recover()).toEqual({ resumed: 1, finished: 1, interrupted: 1 });
    expect(prisma.rows.find((row) => row.id === 1n)).toMatchObject({ state: 'succeeded', activeKey: null });
    expect(prisma.rows.find((row) => row.id === 3n)).toMatchObject({ state: 'interrupted', errorClass: 'interrupted', activeKey: null });
    helper.write('redis-cache-install', 'done', '', 'r2');
    await jobs.waitForIdle();
    expect(prisma.rows.find((row) => row.id === 2n)).toMatchObject({ state: 'succeeded' });
  });

  it('AC-bgr-21: RULE-bgr-23: a restart of the core does not interrupt a helper still at work, however long apt keeps it silent', async () => {
    const running = new Set(['postgresql-install']);
    const { jobs, helper, prisma } = setup(undefined, async (op) => running.has(op));
    const old = new Date(Date.now() - 5 * 60_000).toISOString();
    prisma.rows.push(
      { id: 1n, serverKey: 'postgresql', operation: 'install', state: 'running', step: 'package', detail: null, errorClass: null, activeKey: 'postgresql', helperRun: 'r1', requestedBy: 'u', createdAt: new Date(Date.now() - 5 * 60_000), updatedAt: new Date(), finishedAt: null },
      { id: 2n, serverKey: 'redis-queue', operation: 'install', state: 'running', step: 'package', detail: null, errorClass: null, activeKey: 'redis-queue', helperRun: 'r2', requestedBy: 'u', createdAt: new Date(), updatedAt: new Date(), finishedAt: null },
    );
    helper.write('postgresql-install', 'requested', '', 'r1', old);
    helper.write('postgresql-install', 'package', 'postgresql', 'r1', old);
    // a recent line, but systemd says the helper is gone: it died with the core (a reboot)
    helper.write('redis-queue-install', 'requested', '', 'r2');

    expect(await jobs.recover()).toEqual({ resumed: 1, finished: 0, interrupted: 1 });
    expect(prisma.rows.find((row) => row.id === 2n)).toMatchObject({ state: 'interrupted', activeKey: null });
    helper.write('postgresql-install', 'done', '', 'r1');
    await jobs.waitForIdle();
    expect(prisma.rows.find((row) => row.id === 1n)).toMatchObject({ state: 'succeeded', activeKey: null });
  });

  it("the previous run's lines still in the status file never settle a new job", async () => {
    const finish = vi.fn(async (_lines: HelperStatusLine[]) => ({ ok: true as const }));
    const { jobs, helper, prisma } = setup(finish);
    // a failed attempt a moment ago; "Tentar de novo" starts before the helper empties the file
    helper.write('postgresql-install', 'requested', '', 'r-old');
    helper.write('postgresql-install', 'failed', 'apt-get install failed', 'r-old');
    helper.truncateOnTrigger = false;
    await jobs.start('postgresql', 'install', 'usr_owner');
    await tick();
    expect(prisma.rows[0]).toMatchObject({ state: 'requested', activeKey: 'postgresql', helperRun: 'prev:r-old' });
    expect(finish).not.toHaveBeenCalled();
    helper.files.set('postgresql-install', []);
    helper.write('postgresql-install', 'requested', '', 'r-new');
    helper.write('postgresql-install', 'done', '', 'r-new');
    await jobs.waitForIdle();
    expect(prisma.rows[0]).toMatchObject({ state: 'succeeded', helperRun: 'r-new' });
    expect(finish.mock.calls[0]![0].map((line) => line.run)).toEqual(['r-new', 'r-new']);
  });

  it("a clock that steps back does not hold a job: the run is told apart without comparing times", async () => {
    const { jobs, helper, prisma } = setup();
    await jobs.start('mysql', 'install', 'usr_owner');
    // the Debian bench's WSL clock stepped back ~3 s: the helper's lines read older than the job
    const earlier = new Date(Date.now() - 3_000).toISOString();
    helper.write('mysql-install', 'requested', 'mysql-install', 'r-now', earlier);
    helper.write('mysql-install', 'done', 'mariadb-server on 127.0.0.1:3306', 'r-now', earlier);
    await jobs.waitForIdle();
    expect(prisma.rows[0]).toMatchObject({ state: 'succeeded', helperRun: 'r-now', activeKey: null });
  });

  it('AC-bgr-21: "Tentar de novo" after an interruption starts a new job', async () => {
    const { jobs, helper, prisma } = setup();
    prisma.rows.push({ id: 1n, serverKey: 'mysql', operation: 'install', state: 'interrupted', step: 'package', detail: null, errorClass: 'interrupted', activeKey: null, helperRun: 'r1', requestedBy: 'u', createdAt: new Date(), updatedAt: new Date(), finishedAt: new Date() });
    const again = await jobs.start('mysql', 'install', 'usr_owner');
    expect(again.id).toBe('2');
    helper.write('mysql-install', 'requested', '', 'r9');
    helper.write('mysql-install', 'done', '', 'r9');
    await jobs.waitForIdle();
    expect((await jobs.latest('mysql'))!.state).toBe('succeeded');
  });
});
