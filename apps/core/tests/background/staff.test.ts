import { describe, expect, it } from 'vitest';

import type { BeatRecord } from '../../src/background/heartbeat.js';
import { StaffService, type StaffRun, type StaffStore } from '../../src/background/staff.js';

// CAP-pv-heartbeat: the staff of the Marca-passo screen — 60 minutes with a
// tick per beat, a gap per missed minute and a note per run in its state;
// filter by app.

const NOW = new Date('2026-10-01T12:59:30Z');
const minute = (m: number, s = 0) => new Date(Date.UTC(2026, 9, 1, 12, m, s));

function beat(at: Date, source = 'system', ok = true): BeatRecord {
  return {
    id: String(at.getTime()),
    source,
    ok,
    reason: ok ? null : 'core_unreachable',
    receivedAt: at,
    responseMs: 10,
    due: 0,
    recovered: 0,
    skipped: 0,
    installationState: null,
  };
}

function run(id: string, partial: Partial<StaffRun>): StaffRun {
  return {
    id,
    status: 'succeeded',
    origin: 'app',
    name: 'job',
    appSlug: 'bg-probe',
    scheduledFor: minute(0),
    startedAt: null,
    ...partial,
  };
}

function service(beats: BeatRecord[], runs: StaffRun[], firstBeatAt: Date | null = minute(0)) {
  const seen: Array<{ since: Date; appSlug?: string }> = [];
  const store: StaffStore = {
    async listRunsSince(since, appSlug) {
      seen.push({ since, appSlug });
      return runs.filter((r) => !appSlug || r.appSlug === appSlug);
    },
  };
  const svc = new StaffService({
    beats: {
      listBeatsSince: async (since) => beats.filter((b) => b.receivedAt.getTime() >= since.getTime()),
      firstStateBeat: async () => (firstBeatAt ? beat(firstBeatAt) : null),
    },
    runs: store,
    now: () => NOW,
  });
  return { svc, seen };
}

describe('staffWindow', () => {
  it('covers the last 60 minutes with a tick per beat and a gap per missed stretch', async () => {
    const beats: BeatRecord[] = [];
    for (let m = 0; m < 60; m += 1) {
      if (m >= 20 && m < 25) continue; // timer stopped for 5 minutes
      if (m === 40) continue; // one lost beat
      beats.push(beat(minute(m, 1)));
    }
    beats.push(beat(minute(22, 30), 'manual'));
    beats.push(beat(minute(40, 2), 'system', false));
    beats.push(beat(minute(23, 0), 'boot'));

    const { svc } = service(beats, []);
    const staff = await svc.staffWindow({ minutes: 60 });

    expect(staff.from).toEqual(minute(0));
    expect(staff.to).toEqual(new Date(Date.UTC(2026, 9, 1, 13, 0)));
    expect(staff.minutes).toBe(60);
    expect(staff.beats).toHaveLength(55);
    expect(staff.beats.find((b) => b.minute.getTime() === minute(22).getTime())?.sources).toEqual(['manual']);
    expect(staff.gaps).toEqual([
      { from: minute(20), to: minute(25), minutes: 5 },
      { from: minute(40), to: minute(41), minutes: 1 },
    ]);
  });

  it('places one note per run at the minute it started, in its state', async () => {
    const runs = [
      run('3', { status: 'failed', scheduledFor: minute(10), startedAt: minute(11, 5) }),
      run('1', { status: 'succeeded', scheduledFor: minute(5) }),
      run('2', { status: 'missed', scheduledFor: minute(21) }),
      run('4', { status: 'running', origin: 'system', name: 'cert_retry', appSlug: null, scheduledFor: minute(59), startedAt: minute(59, 1) }),
      run('5', { status: 'succeeded', scheduledFor: new Date(Date.UTC(2026, 9, 1, 11, 30)) }),
    ];
    const { svc } = service([], runs);
    const staff = await svc.staffWindow();

    expect(staff.notes.map((n) => ({ runId: n.runId, status: n.status, minute: n.minute }))).toEqual([
      { runId: '1', status: 'succeeded', minute: minute(5) },
      { runId: '3', status: 'failed', minute: minute(11) },
      { runId: '2', status: 'missed', minute: minute(21) },
      { runId: '4', status: 'running', minute: minute(59) },
    ]);
  });

  it('filters the notes by app', async () => {
    const runs = [
      run('1', { appSlug: 'bg-probe', scheduledFor: minute(5) }),
      run('2', { appSlug: 'other', scheduledFor: minute(6) }),
    ];
    const { svc, seen } = service([], runs);
    const staff = await svc.staffWindow({ appSlug: 'bg-probe' });
    expect(seen[0]!.appSlug).toBe('bg-probe');
    expect(staff.notes.map((n) => n.runId)).toEqual(['1']);
  });

  it('shows no gap before the first beat ever', async () => {
    const beats = [beat(minute(50, 1)), beat(minute(51, 1))];
    const { svc } = service(beats, [], minute(50, 1));
    const staff = await svc.staffWindow();
    expect(staff.gaps).toEqual([{ from: minute(52), to: minute(59), minutes: 7 }]);

    const empty = service([], [], null);
    expect((await empty.svc.staffWindow()).gaps).toEqual([]);
  });
});
