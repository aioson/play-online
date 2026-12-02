import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import type { ChildProcess } from 'node:child_process';

import { describe, expect, it } from 'vitest';

import { DockerStateReconciler } from '../../src/docker/state-reconciler.js';
import { CrashPolicy } from '../../src/pm2-wrapper/crash-policy.js';
import { FakeDocker } from './fake-docker.js';

// CAP-pdvb-engine (AC-pdvb-02, RULE-pdvb-21) — Docker restarts a fallen app by
// itself; the reconciler counts every fall through the crash policy of the PM2
// engine and parks the app at the fifth in 60 s.

function reconciler(now: { t: number }, openEvents?: () => ChildProcess) {
  const docker = new FakeDocker();
  const updates: Array<{ data: Record<string, unknown> }> = [];
  const audit: unknown[] = [];
  const prisma = {
    app: { findUnique: async () => ({ id: 7n, runtime: { crashState: 'ok' } }) },
    appRuntime: { updateMany: async (q: { data: Record<string, unknown> }) => { updates.push(q); return { count: 1 }; } },
  };
  const r = new DockerStateReconciler({
    docker,
    prisma: prisma as never,
    policy: new CrashPolicy({ now: () => now.t }),
    audit: { log: (entry: unknown) => audit.push(entry) } as never,
    openEvents,
    log: () => undefined,
  });
  return { r, docker, updates, audit };
}
const die = (exitCode: number, slug = 'loja') => ({ Action: 'die', Actor: { Attributes: { 'aioson.app': slug, exitCode: String(exitCode) } } });

describe('AC-pdvb-02 five falls in 60 s park the app', () => {
  it('AC-pdvb-02 counts four, parks at the fifth: restart off, stopped, crash_loop, audited', async () => {
    const now = { t: 0 };
    const { r, docker, updates, audit } = reconciler(now);
    for (let i = 0; i < 4; i++) {
      now.t += 5_000;
      expect(await r.handle(die(1))).toBe('counted');
    }
    now.t += 5_000;
    expect(await r.handle(die(1))).toBe('parked');
    expect(docker.argv()).toEqual([['update', '--restart', 'no', 'aioson-app-loja'], ['stop', '--time', '5', 'aioson-app-loja']]);
    expect(updates.at(-1)).toMatchObject({ data: { crashState: 'crash_loop' } });
    expect(audit).toEqual([expect.objectContaining({ action: 'crash_loop_triggered', appSlug: 'loja', metadata: expect.objectContaining({ restart_count_60s: 5 }) })]);
    expect(await r.isCrashed('loja')).toBe(true);
  });

  it('an out-of-memory kill (137) is a fall', async () => {
    const { r } = reconciler({ t: 0 });
    expect(await r.handle(die(137))).toBe('counted');
  });

  it('AC-pdvb-48 ignores exit 137 for the container the core asked Docker to stop', async () => {
    const { r, updates } = reconciler({ t: 0 });
    r.expectStop('old-container');
    const event = die(137);
    expect(await r.handle({ ...event, Actor: { ...event.Actor, ID: 'old-container' } })).toBe('ignored');
    expect(updates).toEqual([]);
    expect(await r.handle({ ...event, Actor: { ...event.Actor, ID: 'new-container' } })).toBe('counted');
  });

  it('a stop the person asked for and a clean exit are not falls', async () => {
    const { r } = reconciler({ t: 0 });
    expect(await r.handle(die(143))).toBe('ignored');
    expect(await r.handle(die(0))).toBe('ignored');
  });

  it('an event of a container that is not an app is ignored', async () => {
    const { r } = reconciler({ t: 0 });
    expect(await r.handle({ Action: 'die', Actor: { Attributes: { exitCode: '1' } } })).toBe('ignored');
    expect(await r.handle({ Action: 'start', Actor: { Attributes: { 'aioson.app': 'loja' } } })).toBe('ignored');
  });

  it('AC-pdvb-02 five falls spread over more than 60 s never park', async () => {
    const now = { t: 0 };
    const { r } = reconciler(now);
    for (let i = 0; i < 10; i++) {
      now.t += 20_000;
      expect(await r.handle(die(1))).toBe('counted');
    }
  });

  it('a start asked for by the person clears the mark and the count', async () => {
    const now = { t: 0 };
    const { r, updates } = reconciler(now);
    for (let i = 0; i < 5; i++) {
      now.t += 1_000;
      await r.handle(die(1));
    }
    await r.clear('loja');
    expect(updates.at(-1)).toMatchObject({ data: { crashState: 'ok', restartCount60s: 0, lastCrashError: null } });
    now.t += 1_000;
    expect(await r.handle(die(1))).toBe('counted');
  });
});

describe('RULE-pdvb-21 the reconciler follows the daemon events', () => {
  it('reads one JSON event per line of the stream and ignores a broken line', async () => {
    const stdout = new PassThrough();
    const child = Object.assign(new EventEmitter(), { stdout, kill: () => true }) as unknown as ChildProcess;
    const { r, updates } = reconciler({ t: 0 }, () => child);
    r.watch();
    stdout.write('not json\n');
    stdout.write(`${JSON.stringify(die(1))}\n`);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(updates).toEqual([expect.objectContaining({ data: expect.objectContaining({ restartCount60s: 1 }) })]);
    r.close();
  });
});
