import type { PrismaClient } from '@prisma/client';

import { helperOp, type DbHelper, type HelperServer, type HelperStatusLine, type HelperStep } from './helper-client.js';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-23, BR-bgr-04, BR-bgr-25,
// AC-bgr-21) — one helper operation on one server, kept in
// `database_server_jobs`:
//
// - One at a time per server: `active_key` is the server key while the job
//   runs, UNIQUE; a second request finds the running job (P2002) and follows it.
// - Followed, not waited on: the core asks the helper over its socket and
//   reads `<op>.status` every second — reloading the page or closing the
//   browser changes nothing.
// - Finished by the core: on the helper's `done`, the job's `finish` step
//   (the credential encrypted, the proof login, the version) decides success.
// - Recovered at boot: a restart of the core does not stop the helper (its
//   own systemd unit), so a job still marked running is finished when its
//   status already says `done`, followed again while the helper's instance
//   still runs, and `interrupted` when the helper died with it (a reboot), with
//   "Tentar de novo".

export type JobOperation = 'install' | 'restart' | 'remove' | 'purge';
export type JobState = 'requested' | 'apt_wait' | 'running' | 'succeeded' | 'failed' | 'interrupted';
export type JobStep = HelperStep | 'proof';

export interface JobView {
  id: string;
  serverKey: HelperServer;
  operation: JobOperation;
  state: JobState;
  step: JobStep | null;
  steps: Array<{ step: JobStep; at: string; detail: string }>;
  error: { class: string; message: string } | null;
  createdAt: string;
  finishedAt: string | null;
  /** AC-bgr-21: the version the server reported at the proof login of an install that succeeded. */
  version?: string;
}

export type FinishResult = { ok: true; detail?: string } | { ok: false; errorClass: string; message: string };

export interface ServerJobsDeps {
  prisma: Pick<PrismaClient, 'databaseServerJob'>;
  helper: DbHelper;
  /** What the core does once the helper says `done` (install: encrypt, prove, record). */
  finish: (serverKey: HelperServer, operation: JobOperation, lines: HelperStatusLine[]) => Promise<FinishResult>;
  /** When a job ends either way — the audit line. */
  onEnd?: (job: JobView, actorUserId: string) => void;
  /** Whether the helper's instance for an operation still runs; `null` = unknown (no systemd). */
  helperRunning?: (op: string) => Promise<boolean | null>;
  now?: () => Date;
  pollMs?: number;
  /** A job with no new status line for this long has failed. */
  stallMs?: number;
}

type Row = Awaited<ReturnType<PrismaClient['databaseServerJob']['findUnique']>> & object;

const FINAL: ReadonlySet<JobState> = new Set(['succeeded', 'failed', 'interrupted']);

/** Without systemd to ask, a helper that wrote within this long is taken as alive. */
const RECENT_MS = 60_000;

/** `helper_run` holds `prev:<run>` until the job's own run shows up: the run to skip. */
const PREVIOUS = 'prev:';

function knownRun(helperRun: string | null): string | null {
  return helperRun && !helperRun.startsWith(PREVIOUS) ? helperRun : null;
}

function ended(lines: HelperStatusLine[]): boolean {
  const last = lines.at(-1)?.step;
  return last === 'done' || last === 'failed';
}

function stateOf(step: HelperStep): JobState {
  if (step === 'requested') return 'requested';
  if (step === 'apt_wait') return 'apt_wait';
  return 'running';
}

export class ServerJobs {
  private readonly now: () => Date;
  private readonly pollMs: number;
  private readonly stallMs: number;
  private readonly following = new Map<string, Promise<void>>();

  constructor(private readonly deps: ServerJobsDeps) {
    this.now = deps.now ?? (() => new Date());
    this.pollMs = deps.pollMs ?? 1_000;
    this.stallMs = deps.stallMs ?? 16 * 60_000;
  }

  /** Starts the operation, or answers the one already running on that server (BR-bgr-25). */
  async start(serverKey: HelperServer, operation: JobOperation, actorUserId: string): Promise<JobView> {
    const op = helperOp(serverKey, operation);
    // The helper empties <op>.status when its run starts; until then the file
    // still holds the previous run, which must never settle this job.
    const previous = (await this.deps.helper.status(op))[0]?.run ?? null;
    let row: Row;
    try {
      row = await this.deps.prisma.databaseServerJob.create({
        data: { serverKey, operation, state: 'requested', step: 'requested', activeKey: serverKey, requestedBy: actorUserId, helperRun: previous ? `${PREVIOUS}${previous}` : null },
      });
    } catch (err) {
      if ((err as { code?: string }).code !== 'P2002') throw err;
      const running = await this.active(serverKey);
      if (running) return running;
      throw err;
    }
    const triggered = this.deps.helper.trigger(op);
    this.track(row, op, triggered, actorUserId);
    return this.view(row, []);
  }

  async get(id: string): Promise<JobView | null> {
    if (!/^\d{1,19}$/.test(id)) return null;
    const row = await this.deps.prisma.databaseServerJob.findUnique({ where: { id: BigInt(id) } });
    return row ? this.view(row, await this.linesOf(row)) : null;
  }

  async active(serverKey: HelperServer): Promise<JobView | null> {
    const row = await this.deps.prisma.databaseServerJob.findUnique({ where: { activeKey: serverKey } });
    return row ? this.view(row, await this.linesOf(row)) : null;
  }

  /** The last job of a server (the row shows a failure or an interruption until a new one). */
  async latest(serverKey: HelperServer): Promise<JobView | null> {
    const row = await this.deps.prisma.databaseServerJob.findFirst({ where: { serverKey }, orderBy: { id: 'desc' } });
    return row ? this.view(row, await this.linesOf(row)) : null;
  }

  /** At boot (RULE-bgr-23): what the restart cut off. */
  async recover(): Promise<{ resumed: number; finished: number; interrupted: number }> {
    const rows = await this.deps.prisma.databaseServerJob.findMany({ where: { activeKey: { not: null } } });
    const outcome = { resumed: 0, finished: 0, interrupted: 0 };
    for (const row of rows) {
      const op = helperOp(row.serverKey as HelperServer, row.operation as JobOperation);
      const read = async () => {
        const all = await this.deps.helper.status(op);
        const run = knownRun(row.helperRun) ?? this.runOf(all, row);
        return run ? this.ofRun(all, run) : [];
      };
      let lines = await read();
      if (!ended(lines)) {
        const running = (await this.deps.helperRunning?.(op)) ?? null;
        const last = lines.at(-1);
        const recent = Boolean(last && this.now().getTime() - Date.parse(last.at) < RECENT_MS);
        if (running === true || (running === null && recent)) {
          // The helper is still at it: follow it, without asking again.
          this.track(row, op, new Promise(() => undefined), row.requestedBy);
          outcome.resumed += 1;
          continue;
        }
        // It may have written its last line between the two reads.
        lines = await read();
      }
      if (ended(lines)) {
        await this.settle(row, lines, row.requestedBy);
        outcome.finished += 1;
      } else {
        await this.end(row, 'interrupted', { errorClass: 'interrupted', message: 'the core restarted while this operation ran' }, row.requestedBy);
        outcome.interrupted += 1;
      }
    }
    return outcome;
  }

  /** Tests: every job followed to its end. */
  async waitForIdle(): Promise<void> {
    while (this.following.size > 0) await Promise.all([...this.following.values()]);
  }

  private track(row: Row, op: string, triggered: Promise<{ ok: boolean; reason?: string; message?: string }>, actorUserId: string): void {
    const key = row.id.toString();
    const run = this.follow(row, op, triggered, actorUserId).finally(() => this.following.delete(key));
    this.following.set(key, run);
  }

  private async follow(row: Row, op: string, triggered: Promise<{ ok: boolean; reason?: string; message?: string }>, actorUserId: string): Promise<void> {
    let exited: { ok: boolean; reason?: string; message?: string } | null = null;
    void triggered.then((result) => {
      exited = result;
    });
    let run = knownRun(row.helperRun);
    let lastChange = this.now().getTime();
    let seen = 0;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, this.pollMs));
      const all = await this.deps.helper.status(op);
      run ??= this.runOf(all, row);
      const lines = run ? this.ofRun(all, run) : [];
      if (lines.length !== seen) {
        seen = lines.length;
        lastChange = this.now().getTime();
        const last = lines.at(-1)!;
        await this.deps.prisma.databaseServerJob.update({ where: { id: row.id }, data: { step: last.step, state: stateOf(last.step), detail: last.detail.slice(0, 512), helperRun: run } });
        if (last.step === 'done' || last.step === 'failed') return this.settle(row, lines, actorUserId);
      }
      const ended = exited as { ok: boolean; reason?: string; message?: string } | null;
      if (ended && !ended.ok && seen === 0) {
        const unavailable = ended.reason === 'unavailable';
        return this.end(row, 'failed', { errorClass: unavailable ? 'helper_unavailable' : 'helper_failed', message: ended.message ?? 'the helper did not answer' }, actorUserId);
      }
      if (ended && seen > 0 && this.now().getTime() - lastChange > 5 * this.pollMs) {
        return this.end(row, 'failed', { errorClass: 'helper_stopped', message: 'the helper ended without saying done' }, actorUserId);
      }
      if (this.now().getTime() - lastChange > this.stallMs) {
        return this.end(row, 'failed', { errorClass: 'timeout', message: 'no progress from the helper' }, actorUserId);
      }
    }
  }

  private async settle(row: Row, lines: HelperStatusLine[], actorUserId: string): Promise<void> {
    const last = lines.at(-1)!;
    if (last.step === 'failed') {
      const errorClass = /^([a-z_]+):/.exec(last.detail)?.[1] ?? 'helper_failed';
      return this.end(row, 'failed', { errorClass, message: last.detail }, actorUserId);
    }
    await this.deps.prisma.databaseServerJob.update({ where: { id: row.id }, data: { step: 'proof', state: 'running' } });
    const finished = await this.deps.finish(row.serverKey as HelperServer, row.operation as JobOperation, lines).catch(
      (err: unknown): FinishResult => ({ ok: false, errorClass: 'finish_failed', message: err instanceof Error ? err.message : String(err) }),
    );
    if (!finished.ok) return this.end(row, 'failed', finished, actorUserId);
    return this.end(row, 'succeeded', null, actorUserId, finished.detail);
  }

  private async end(row: Row, state: JobState, error: { errorClass: string; message: string } | null, actorUserId: string, detail?: string): Promise<void> {
    const updated = await this.deps.prisma.databaseServerJob.update({
      where: { id: row.id },
      data: {
        state,
        step: state === 'succeeded' ? 'done' : state === 'failed' ? 'failed' : row.step,
        activeKey: null,
        finishedAt: this.now(),
        ...(error ? { errorClass: error.errorClass, detail: error.message.slice(0, 512) } : detail ? { detail: detail.slice(0, 512) } : {}),
      },
    });
    this.deps.onEnd?.(this.view(updated, await this.linesOf(updated)), actorUserId);
  }

  private ofRun(lines: HelperStatusLine[], run: string): HelperStatusLine[] {
    return lines.filter((line) => line.run === run);
  }

  /**
   * This job's run: the first run in the file that is not the one it held
   * before the core asked. No clock is compared — the helper's and the
   * core's times can disagree (a clock that steps back).
   */
  private runOf(lines: HelperStatusLine[], row: Row): string | null {
    const skip = row.helperRun?.startsWith(PREVIOUS) ? row.helperRun.slice(PREVIOUS.length) : null;
    return lines.find((line) => line.step === 'requested' && line.run !== skip)?.run ?? null;
  }

  /** The helper's lines of this job's run — read from its status file, so a restart of the core loses none. */
  private async linesOf(row: Row): Promise<HelperStatusLine[]> {
    const run = knownRun(row.helperRun);
    if (!run) return [];
    const op = helperOp(row.serverKey as HelperServer, row.operation as JobOperation);
    return this.ofRun(await this.deps.helper.status(op), run);
  }

  private view(row: Row, lines: HelperStatusLine[]): JobView {
    const steps: JobView['steps'] = lines.map((line) => ({ step: line.step, at: line.at, detail: line.detail }));
    if (row.step === 'proof' || (row.state === 'succeeded' && row.operation === 'install')) steps.push({ step: 'proof', at: '', detail: '' });
    return {
      id: row.id.toString(),
      serverKey: row.serverKey as HelperServer,
      operation: row.operation as JobOperation,
      state: row.state as JobState,
      step: (row.step as JobStep | null) ?? null,
      steps,
      error: FINAL.has(row.state as JobState) && row.errorClass ? { class: row.errorClass, message: row.detail ?? '' } : null,
      createdAt: row.createdAt.toISOString(),
      finishedAt: row.finishedAt?.toISOString() ?? null,
      ...(row.state === 'succeeded' && row.operation === 'install' && row.detail ? { version: row.detail } : {}),
    };
  }
}
