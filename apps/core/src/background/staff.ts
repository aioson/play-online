// The "pauta" of the Marca-passo screen (play-vivo, CAP-pv-heartbeat).
//
// `staffWindow({ minutes: 60, appSlug? })` returns the last N minutes as a
// staff: which minutes received a beat (a tick per beat, manual tests
// included), the gaps where no `system` / `operator` beat came, and one note
// per run at the minute it started (or was due), carrying the run state so the
// panel colours it. With `appSlug` only that app's runs become notes; beats
// and gaps are the installation's.

import type { PrismaClient } from '@prisma/client';

import { missingMinuteIntervals, stateBeatMinutes, type HeartbeatStore } from './heartbeat.js';
import { floorToMinute, type RunOrigin, type RunStatus } from './types.js';

export const DEFAULT_STAFF_MINUTES = 60;
export const MAX_STAFF_MINUTES = 24 * 60;

export interface StaffRun {
  id: string;
  status: RunStatus;
  origin: RunOrigin;
  name: string;
  appSlug: string | null;
  scheduledFor: Date;
  startedAt: Date | null;
}

export interface StaffStore {
  /** Runs due or started at or after `since`, optionally of one app. */
  listRunsSince(since: Date, appSlug?: string): Promise<StaffRun[]>;
}

export interface StaffBeatTick {
  minute: Date;
  sources: string[];
}

export interface StaffGap {
  from: Date;
  to: Date;
  minutes: number;
}

export interface StaffNote {
  runId: string;
  status: RunStatus;
  minute: Date;
  name: string;
  origin: RunOrigin;
  appSlug: string | null;
}

export interface StaffWindow {
  /** First minute of the window (UTC, inclusive). */
  from: Date;
  /** Minute after the current one (exclusive). */
  to: Date;
  minutes: number;
  beats: StaffBeatTick[];
  gaps: StaffGap[];
  notes: StaffNote[];
}

export interface StaffWindowInput {
  minutes?: number;
  appSlug?: string;
}

export interface StaffServiceOptions {
  beats: Pick<HeartbeatStore, 'listBeatsSince' | 'firstStateBeat'>;
  runs: StaffStore;
  now?: () => Date;
}

const MINUTE_MS = 60_000;

export class StaffService {
  private readonly beats: Pick<HeartbeatStore, 'listBeatsSince' | 'firstStateBeat'>;
  private readonly runs: StaffStore;
  private readonly now: () => Date;

  constructor(opts: StaffServiceOptions) {
    this.beats = opts.beats;
    this.runs = opts.runs;
    this.now = opts.now ?? (() => new Date());
  }

  async staffWindow(input: StaffWindowInput = {}): Promise<StaffWindow> {
    const minutes = Math.min(MAX_STAFF_MINUTES, Math.max(1, Math.floor(input.minutes ?? DEFAULT_STAFF_MINUTES)));
    const current = floorToMinute(this.now());
    const to = new Date(current.getTime() + MINUTE_MS);
    const from = new Date(to.getTime() - minutes * MINUTE_MS);

    const [beats, first, runs] = await Promise.all([
      this.beats.listBeatsSince(from),
      this.beats.firstStateBeat(),
      this.runs.listRunsSince(from, input.appSlug),
    ]);

    const byMinute = new Map<number, string[]>();
    for (const beat of beats) {
      if (!beat.ok || beat.source === 'boot') continue;
      const minute = floorToMinute(beat.receivedAt).getTime();
      if (minute >= to.getTime()) continue;
      const sources = byMinute.get(minute) ?? [];
      if (!sources.includes(beat.source)) sources.push(beat.source);
      byMinute.set(minute, sources);
    }

    // The current minute may still get its beat; before the first beat ever
    // there is nothing to miss.
    const gapFrom = first ? Math.max(from.getTime(), floorToMinute(first.receivedAt).getTime()) : current.getTime();
    const gaps = missingMinuteIntervals(stateBeatMinutes(beats), new Date(gapFrom), current);

    const notes = runs
      .map((run) => ({
        runId: run.id,
        status: run.status,
        minute: floorToMinute(run.startedAt ?? run.scheduledFor),
        name: run.name,
        origin: run.origin,
        appSlug: run.appSlug,
      }))
      .filter((note) => note.minute.getTime() >= from.getTime() && note.minute.getTime() < to.getTime())
      .sort((a, b) => a.minute.getTime() - b.minute.getTime() || Number(a.runId) - Number(b.runId));

    return {
      from,
      to,
      minutes,
      beats: [...byMinute.entries()]
        .sort(([a], [b]) => a - b)
        .map(([minute, sources]) => ({ minute: new Date(minute), sources })),
      gaps,
      notes,
    };
  }
}

export class PrismaStaffStore implements StaffStore {
  constructor(private readonly prisma: PrismaClient) {}

  async listRunsSince(since: Date, appSlug?: string): Promise<StaffRun[]> {
    const rows = await this.prisma.backgroundRun.findMany({
      where: {
        OR: [{ scheduledFor: { gte: since } }, { startedAt: { gte: since } }],
        ...(appSlug ? { appSlug } : {}),
      },
      select: { id: true, status: true, origin: true, name: true, appSlug: true, scheduledFor: true, startedAt: true },
      orderBy: [{ scheduledFor: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => ({
      id: row.id.toString(),
      status: row.status as RunStatus,
      origin: row.origin as RunOrigin,
      name: row.name,
      appSlug: row.appSlug,
      scheduledFor: row.scheduledFor,
      startedAt: row.startedAt,
    }));
  }
}
