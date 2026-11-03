// The heartbeat ("Marca-passo") of the background engine (play-vivo,
// CAP-pv-heartbeat, AC-pv-03, AC-pv-04, AC-pv-05).
//
// Every minute the system scheduler (VPS timer) or the operator (hosted) calls
// `background.beat`; `beat()` ticks the engine and records the beat with what
// the tick recovered and skipped. `heartbeatStatus(now)` derives the screen:
//
// - State from the last successful `system` / `operator` beat: up to 2 min
//   "Batendo" (`beating`), up to 5 "Atrasado" (`late`), beyond that
//   "Parado há N min" (`stopped`). Manual beats ("Testar batida agora") are
//   recorded and shown but never change the state.
// - Waiting runs: overdue occurrences of active schedules plus queued runs.
// - Missed beats of the last 24 h: minutes with no state beat grouped into
//   intervals, each with the known reason — `core_restart` (the core wrote a
//   `boot` marker inside it), `core_unreachable` (the CLI recorded the core did
//   not answer) or `no_beat` (the scheduler did not call).
// - Mode `hosted` when `PLAY_HEARTBEAT_SOURCE=operator` or the last beat came
//   from the operator; only `vps` has a repair command, with `--root`, `--src`
//   and `--user` only when they differ from the installer defaults.
// - Installation state `suspended` while the last operator beat said so
//   (AC-pv-06, RULE-pv-10): the engine plans nothing until an `active` beat.

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { userInfo } from 'node:os';

import type { PrismaClient } from '@prisma/client';
import { occurrencesBetween, parseSchedule } from '@aioson-play-online/shared';

import type { TickOptions, TickResult } from './engine.js';
import type { BackgroundRunStore } from './run-store.js';
import { MISSED_HORIZON_MS, floorToMinute } from './types.js';

export const BEAT_SOURCES = ['system', 'operator', 'manual', 'boot'] as const;
export type BeatSource = (typeof BEAT_SOURCES)[number];
/** Sources whose beats drive the state (manual tests and boot markers do not). */
export const STATE_BEAT_SOURCES = ['system', 'operator'] as const satisfies readonly BeatSource[];

export const INSTALLATION_STATES = ['active', 'suspended'] as const;
export type InstallationState = (typeof INSTALLATION_STATES)[number];

export type HeartbeatState = 'beating' | 'late' | 'stopped';
export type HeartbeatMode = 'vps' | 'hosted';
export type MissedBeatReason = 'core_restart' | 'core_unreachable' | 'no_beat';

/** Beyond this without a beat the heartbeat is "Atrasado" (AC-pv-03). */
export const LATE_AFTER_MS = 2 * 60_000;
/** Beyond this it is "Parado há N min" (AC-pv-03). */
export const STOPPED_AFTER_MS = 5 * 60_000;
/** Window of the missed-beats list (AC-pv-05). */
export const MISSED_WINDOW_MS = 24 * 60 * 60_000;

export const DEFAULT_PLAY_ROOT = '/opt/aioson/play-online';
export const DEFAULT_PLAY_SRC = '/opt/aioson/play-online-src';
export const DEFAULT_PLAY_USER = 'aioson';

const MINUTE_MS = 60_000;

export interface BeatRecord {
  id: string;
  source: string;
  ok: boolean;
  reason: string | null;
  receivedAt: Date;
  responseMs: number | null;
  due: number;
  recovered: number;
  skipped: number;
  installationState: string | null;
}

export interface NewBeat {
  source: string;
  ok: boolean;
  reason?: string | null;
  receivedAt: Date;
  responseMs?: number | null;
  due?: number;
  recovered?: number;
  skipped?: number;
  installationState?: string | null;
}

export interface HeartbeatStore {
  insertBeat(beat: NewBeat): Promise<BeatRecord>;
  /** The most recent successful `system` / `operator` beat. */
  lastStateBeat(): Promise<BeatRecord | null>;
  /** The oldest successful `system` / `operator` beat still stored. */
  firstStateBeat(): Promise<BeatRecord | null>;
  /** Every beat (all sources, failed ones included) received at or after `since`, oldest first. */
  listBeatsSince(since: Date): Promise<BeatRecord[]>;
}

export interface MissedInterval {
  /** First minute without a beat (UTC). */
  from: Date;
  /** First minute after the interval (exclusive). */
  to: Date;
  minutes: number;
  reason: MissedBeatReason;
}

export interface HeartbeatStatus {
  state: HeartbeatState;
  mode: HeartbeatMode;
  now: Date;
  lastBeatAt: Date | null;
  lastBeatSource: string | null;
  /** Whole minutes since the last state beat (null before the first one). */
  minutesSinceLastBeat: number | null;
  /** Overdue occurrences of active schedules plus queued runs. */
  waiting: number;
  /** The latest beat that came back after a gap and recovered or skipped runs. */
  lastReturn: { at: Date; recovered: number; skipped: number } | null;
  missed: MissedInterval[];
  /** Null in hosted mode (no system scheduler to repair). */
  repairCommand: string | null;
  installationState: InstallationState;
}

export interface BeatInput {
  source: Exclude<BeatSource, 'boot'>;
  installationState?: InstallationState;
}

export interface BeatResult {
  beat: BeatRecord;
  receivedAt: Date;
  responseMs: number;
  tick: TickResult;
}

export interface HeartbeatServiceOptions {
  store: HeartbeatStore;
  runStore: Pick<BackgroundRunStore, 'listSchedules' | 'listByStatus'>;
  engine: { tick(opts?: TickOptions): Promise<TickResult> };
  now?: () => Date;
  /** `PLAY_HEARTBEAT_SOURCE` from the environment (`operator` = hosted). */
  heartbeatSource?: string | null;
  rootDir?: string;
  /** Source checkout; defaults to the one this `dist` lives in. */
  srcDir?: string;
  user?: string;
}

function defaultSrcDir(): string {
  // <src>/apps/core/{src,dist}/background/heartbeat.{ts,js}
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
}

function defaultUser(): string {
  try {
    return userInfo().username;
  } catch {
    return DEFAULT_PLAY_USER;
  }
}

function shellQuote(value: string): string {
  return /^[A-Za-z0-9_./:@-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
}

/** `sudo bash <src>/scripts/install.sh --repair-heartbeat` plus the flags that differ from the defaults. */
export function repairCommand(opts: { rootDir: string; srcDir: string; user: string }): string {
  const src = opts.srcDir.replace(/\\/g, '/').replace(/\/+$/, '');
  const root = opts.rootDir.replace(/\\/g, '/').replace(/\/+$/, '');
  const parts = ['sudo', 'bash', shellQuote(`${src}/scripts/install.sh`), '--repair-heartbeat'];
  if (root !== DEFAULT_PLAY_ROOT) parts.push('--root', shellQuote(root));
  if (src !== DEFAULT_PLAY_SRC) parts.push('--src', shellQuote(src));
  if (opts.user !== DEFAULT_PLAY_USER) parts.push('--user', shellQuote(opts.user));
  return parts.join(' ');
}

export function heartbeatStateFor(lastBeatAt: Date | null, now: Date): HeartbeatState {
  if (!lastBeatAt) return 'stopped';
  const age = now.getTime() - lastBeatAt.getTime();
  if (age <= LATE_AFTER_MS) return 'beating';
  if (age <= STOPPED_AFTER_MS) return 'late';
  return 'stopped';
}

/**
 * Minutes in [from, to) whose start is not in `beatMinutes`, grouped into
 * consecutive intervals. Both bounds are UTC minute starts.
 */
export function missingMinuteIntervals(
  beatMinutes: ReadonlySet<number>,
  from: Date,
  to: Date,
): Array<{ from: Date; to: Date; minutes: number }> {
  const out: Array<{ from: Date; to: Date; minutes: number }> = [];
  let start: number | null = null;
  const end = floorToMinute(to).getTime();
  for (let m = floorToMinute(from).getTime(); m < end; m += MINUTE_MS) {
    if (!beatMinutes.has(m)) {
      if (start === null) start = m;
    } else if (start !== null) {
      out.push({ from: new Date(start), to: new Date(m), minutes: (m - start) / MINUTE_MS });
      start = null;
    }
  }
  if (start !== null) out.push({ from: new Date(start), to: new Date(end), minutes: (end - start) / MINUTE_MS });
  return out;
}

export function isStateBeat(beat: Pick<BeatRecord, 'source' | 'ok'>): boolean {
  return beat.ok && (STATE_BEAT_SOURCES as readonly string[]).includes(beat.source);
}

/** Minute starts (ms) that received a successful state beat. */
export function stateBeatMinutes(beats: readonly BeatRecord[]): Set<number> {
  return new Set(beats.filter(isStateBeat).map((beat) => floorToMinute(beat.receivedAt).getTime()));
}

function reasonFor(interval: { from: Date; to: Date }, beats: readonly BeatRecord[]): MissedBeatReason {
  // A boot marker right at the edges still explains the gap: the core went
  // down inside it and wrote the marker as it came back.
  const lo = interval.from.getTime() - MINUTE_MS;
  const hi = interval.to.getTime() + MINUTE_MS;
  const inside = beats.filter((beat) => beat.receivedAt.getTime() >= lo && beat.receivedAt.getTime() < hi);
  if (inside.some((beat) => beat.source === 'boot')) return 'core_restart';
  const strict = beats.filter(
    (beat) => beat.receivedAt.getTime() >= interval.from.getTime() && beat.receivedAt.getTime() < interval.to.getTime(),
  );
  if (strict.some((beat) => !beat.ok && beat.reason === 'core_unreachable')) return 'core_unreachable';
  return 'no_beat';
}

export class HeartbeatService {
  private readonly store: HeartbeatStore;
  private readonly runStore: Pick<BackgroundRunStore, 'listSchedules' | 'listByStatus'>;
  private readonly engine: { tick(opts?: TickOptions): Promise<TickResult> };
  private readonly now: () => Date;
  private readonly heartbeatSource: string | null;
  private readonly rootDir: string;
  private readonly srcDir: string;
  private readonly user: string;

  constructor(opts: HeartbeatServiceOptions) {
    this.store = opts.store;
    this.runStore = opts.runStore;
    this.engine = opts.engine;
    this.now = opts.now ?? (() => new Date());
    this.heartbeatSource = opts.heartbeatSource ?? null;
    this.rootDir = opts.rootDir ?? DEFAULT_PLAY_ROOT;
    this.srcDir = opts.srcDir ?? defaultSrcDir();
    this.user = opts.user ?? defaultUser();
  }

  /**
   * One beat: ticks the engine (without planning while the installation is
   * suspended, RULE-pv-10) and records it with what the tick recovered and
   * skipped (AC-pv-04) and the core's response time (AC-pv-05).
  */
  async beat(input: BeatInput): Promise<BeatResult> {
    const receivedAt = this.now();
    const installationState = input.source === 'operator' ? input.installationState : undefined;
    const tick = await this.engine.tick({ suspended: installationState === 'suspended' });
    const responseMs = Math.max(0, this.now().getTime() - receivedAt.getTime());
    const beat = await this.store.insertBeat({
      source: input.source,
      ok: true,
      receivedAt,
      responseMs,
      due: tick.due,
      recovered: tick.recovered,
      skipped: tick.missed,
      installationState: installationState ?? null,
    });
    return { beat, receivedAt, responseMs, tick };
  }

  /** Written once when the core starts, so a gap around it reads "core reiniciou". */
  recordBootMarker(): Promise<BeatRecord> {
    return this.store.insertBeat({ source: 'boot', ok: true, receivedAt: this.now() });
  }

  async heartbeatStatus(now: Date = this.now()): Promise<HeartbeatStatus> {
    const last = await this.store.lastStateBeat();
    const first = await this.store.firstStateBeat();
    const state = heartbeatStateFor(last?.receivedAt ?? null, now);
    const hosted = this.heartbeatSource === 'operator' || last?.source === 'operator';
    const mode: HeartbeatMode = hosted ? 'hosted' : 'vps';

    const windowStart = new Date(now.getTime() - MISSED_WINDOW_MS);
    const beats = await this.store.listBeatsSince(new Date(windowStart.getTime() - MINUTE_MS));
    const missed = this.missedIntervals(beats, first?.receivedAt ?? null, windowStart, now);

    return {
      state,
      mode,
      now,
      lastBeatAt: last?.receivedAt ?? null,
      lastBeatSource: last?.source ?? null,
      minutesSinceLastBeat: last ? Math.floor((now.getTime() - last.receivedAt.getTime()) / MINUTE_MS) : null,
      waiting: await this.countWaiting(now),
      lastReturn: this.lastReturn(beats),
      missed,
      repairCommand: mode === 'vps' ? repairCommand({ rootDir: this.rootDir, srcDir: this.srcDir, user: this.user }) : null,
      // Only the operator suspends; a VPS timer beat never carries the state.
      installationState: last?.source === 'operator' && last.installationState === 'suspended' ? 'suspended' : 'active',
    };
  }

  private missedIntervals(
    beats: readonly BeatRecord[],
    firstBeatAt: Date | null,
    windowStart: Date,
    now: Date,
  ): MissedInterval[] {
    if (!firstBeatAt) return [];
    // Nothing is "missed" before the first beat ever (fresh install), and the
    // current minute may still receive its beat.
    const from = new Date(Math.max(floorToMinute(windowStart).getTime(), floorToMinute(firstBeatAt).getTime()));
    const to = floorToMinute(now);
    return missingMinuteIntervals(stateBeatMinutes(beats), from, to).map((interval) => ({
      ...interval,
      reason: reasonFor(interval, beats),
    }));
  }

  private lastReturn(beats: readonly BeatRecord[]): HeartbeatStatus['lastReturn'] {
    for (let i = beats.length - 1; i >= 0; i -= 1) {
      const beat = beats[i]!;
      if (isStateBeat(beat) && beat.recovered + beat.skipped > 0) {
        return { at: beat.receivedAt, recovered: beat.recovered, skipped: beat.skipped };
      }
    }
    return null;
  }

  private async countWaiting(now: Date): Promise<number> {
    const [schedules, queued] = await Promise.all([
      this.runStore.listSchedules(),
      this.runStore.listByStatus(['queued']),
    ]);
    const horizon = now.getTime() - MISSED_HORIZON_MS;
    let overdue = 0;
    for (const schedule of schedules) {
      if (schedule.paused) continue;
      const since = schedule.lastScheduledFor ?? schedule.createdAt;
      const from = new Date(Math.max(since.getTime(), horizon));
      try {
        overdue += occurrencesBetween(parseSchedule({ cron: schedule.cron, timezone: schedule.timezone }), from, now).length;
      } catch {
        // An invalid stored expression is reported by the engine, not here.
      }
    }
    return overdue + queued.length;
  }
}

// ---- Prisma store ------------------------------------------------------------------

type PrismaBeatRow = Awaited<ReturnType<PrismaClient['heartbeatBeat']['findFirstOrThrow']>>;

function toBeatRecord(row: PrismaBeatRow): BeatRecord {
  return {
    id: row.id.toString(),
    source: row.source,
    ok: row.ok,
    reason: row.reason,
    receivedAt: row.receivedAt,
    responseMs: row.responseMs,
    due: row.due,
    recovered: row.recovered,
    skipped: row.skipped,
    installationState: row.installationState,
  };
}

export class PrismaHeartbeatStore implements HeartbeatStore {
  constructor(private readonly prisma: PrismaClient) {}

  async insertBeat(beat: NewBeat): Promise<BeatRecord> {
    const row = await this.prisma.heartbeatBeat.create({
      data: {
        source: beat.source,
        ok: beat.ok,
        reason: beat.reason ?? null,
        receivedAt: beat.receivedAt,
        responseMs: beat.responseMs ?? null,
        due: beat.due ?? 0,
        recovered: beat.recovered ?? 0,
        skipped: beat.skipped ?? 0,
        installationState: beat.installationState ?? null,
      },
    });
    return toBeatRecord(row);
  }

  async lastStateBeat(): Promise<BeatRecord | null> {
    const row = await this.prisma.heartbeatBeat.findFirst({
      where: { ok: true, source: { in: [...STATE_BEAT_SOURCES] } },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
    });
    return row ? toBeatRecord(row) : null;
  }

  async firstStateBeat(): Promise<BeatRecord | null> {
    const row = await this.prisma.heartbeatBeat.findFirst({
      where: { ok: true, source: { in: [...STATE_BEAT_SOURCES] } },
      orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
    });
    return row ? toBeatRecord(row) : null;
  }

  async listBeatsSince(since: Date): Promise<BeatRecord[]> {
    const rows = await this.prisma.heartbeatBeat.findMany({
      where: { receivedAt: { gte: since } },
      orderBy: [{ receivedAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toBeatRecord);
  }
}
