import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
const require = createRequire(import.meta.url);
const { admitFrozenUpgrade, classifyLegacyApp, safePlatformEnvironment, resolveReleaseTarget } = require('../../../../scripts/app-runtime/upgrade.cjs');

function fixture(busy = false, killFails = false) {
  const calls: string[] = [];
  const control = Object.fromEntries(['preflight', 'freeze', 'verifyFrozen', 'thaw', 'preventRestart', 'killFrozen', 'verifyEmpty'].map((name) => [name, async () => { calls.push(name); if (name === 'killFrozen' && killFails) throw new Error('kill failed'); }]));
  return { calls, input: { control, inspect: async () => { calls.push('inspect'); return { busy, apps: [] }; }, journal: { write: async (phase: string) => { calls.push(`journal:${phase}`); } }, convert: async () => { calls.push('convert'); return { phase: 'protected_ready', ready: false }; } } };
}

describe('first upgrade admission (AC-CRP-11, AC-CRP-13, AC-CRP-14, AC-CRP-17)', () => {
  it('thaws a busy snapshot without changing restart policy, ownership or execution', async () => {
    const { calls, input } = fixture(true);
    const result = await admitFrozenUpgrade(input);
    expect(result.phase).toBe('pending_busy');
    expect(calls.indexOf('freeze')).toBeLessThan(calls.indexOf('inspect'));
    expect(calls).toContain('verifyFrozen');
    expect(calls).toContain('thaw');
    expect(calls).not.toContain('preventRestart');
    expect(calls).not.toContain('killFrozen');
    expect(calls).not.toContain('convert');
  });
  it('confirms frozen state and kills the cgroup before conversion, with no thaw or legacy stop job', async () => {
    const { calls, input } = fixture();
    await admitFrozenUpgrade(input);
    expect(calls.indexOf('verifyFrozen')).toBeLessThan(calls.indexOf('killFrozen'));
    expect(calls.indexOf('preventRestart')).toBeLessThan(calls.indexOf('killFrozen'));
    expect(calls.indexOf('verifyEmpty')).toBeLessThan(calls.indexOf('convert'));
    expect(calls).not.toContain('thaw');
  });
  it('does not resume legacy execution when a committed transition fails', async () => {
    const { calls, input } = fixture(false, true);
    const result = await admitFrozenUpgrade(input);
    expect(result.phase).toBe('failed_stopped');
    expect(calls).not.toContain('thaw');
    expect(calls).not.toContain('convert');
  });
  it.each([true, false, null])('AC-CRP-13: only thaws a failed commit write when persistence confirms no commit (%s)', async (confirmed) => {
    const { calls, input } = fixture();
    const write = input.journal.write;
    input.journal.write = async (phase) => { await write(phase); if (phase === 'commit_admitted') throw new Error('commit acknowledgement lost'); };
    Object.assign(input.journal, { confirmCommit: async () => confirmed });
    const result = await admitFrozenUpgrade(input);
    expect(calls.includes('thaw')).toBe(confirmed === false);
    expect(result.phase).toBe(confirmed === false ? 'preflight_failed' : 'failed_stopped');
    expect(calls).not.toContain('convert');
  });
});

describe('legacy intention (AC-CRP-12, AC-CRP-16)', () => {
  it('keeps a deliberately stopped app stopped, and refuses a contradictory running process', () => {
    expect(classifyLegacyApp({ status: 'stopped' }, { status: 'stopped' })).toMatchObject({ desired: 'stopped', pending: false });
    expect(classifyLegacyApp({ status: 'stopped' }, { status: 'online' })).toMatchObject({ desired: 'stopped', pending: true, reason: 'intent_conflict' });
    expect(classifyLegacyApp({ status: 'running' }, null)).toMatchObject({ desired: 'stopped', pending: true });
  });
  it('cannot convert an installing or uninstalling app to get past an in-flight mutation', () => {
    expect(classifyLegacyApp({ status: 'installing' }, null)).toMatchObject({ busy: true });
    expect(classifyLegacyApp({ status: 'uninstalling' }, null)).toMatchObject({ busy: true });
  });
});

it('AC-CRP-01 AC-CRP-14 AC-CRP-16: old loader and supervisor overrides never enter a new platform launch', () => {
  const env = safePlatformEnvironment({ NODE_OPTIONS: '--require=/apps/old/preload.cjs', LD_PRELOAD: '/apps/old/preload.so', HOME: '/apps/old', PATH: '/apps/old/bin', BASH_ENV: '/apps/old/profile', PM2_HOME: '/apps/old/pm2', npm_config_script_shell: '/apps/old/shell', OPENSSL_MODULES: '/apps/old/modules', INTERNAL_API_SECRET: 'same-secret', DATABASE_URL: 'mysql://same:credential@db/play', GITHUB_CLIENT_SECRET: 'same-oauth-secret', NODE_ENV: 'production' });
  expect(env).toEqual({ INTERNAL_API_SECRET: 'same-secret', DATABASE_URL: 'mysql://same:credential@db/play', GITHUB_CLIENT_SECRET: 'same-oauth-secret', NODE_ENV: 'production' });
});

describe('release persisted kernel identity (AC-CRP-11 AC-CRP-13 AC-CRP-17)', () => {
  const containerId = 'a'.repeat(64);
  const target = { containerId, pid: 999, uid: 0, start: '1234', cgroup: '/docker/' + containerId };
  const self = { pid: 1000, uid: 0, start: '1235', cgroup: '/docker/' + 'b'.repeat(64) };
  const identity = (live: any) => (pid: number) => pid === process.pid ? self : live;
  it('keeps the admitted cgroup when its original PID is absent or has been reused after a reboot', () => {
    expect(resolveReleaseTarget({ containerId }, target, identity(null))).toEqual(target);
    expect(resolveReleaseTarget({ containerId, pid: 0 }, target, identity({ ...target, start: '9999', cgroup: '/unrelated' }))).toEqual(target);
    expect(resolveReleaseTarget({ containerId, pid: 999 }, target, identity(target))).toEqual(target);
  });
  it('refuses a restarted legacy process rather than treating its new identity as admitted', () => {
    expect(() => resolveReleaseTarget({ containerId, pid: 999 }, target, identity({ ...target, start: '9999' }))).toThrow('legacy_identity_changed');
  });
  it('refuses unbound, traversing and ancestor targets before writing a kernel control', () => {
    for (const unsafe of [null, { ...target, containerId: 'c'.repeat(64) }, { ...target, uid: 1000 }, { ...target, cgroup: '/' }, { ...target, cgroup: '/docker/../' + containerId }, { ...target, cgroup: self.cgroup }]) {
      expect(() => resolveReleaseTarget({ containerId }, unsafe, identity(null))).toThrow('unsafe_legacy_cgroup');
    }
    expect(() => resolveReleaseTarget({ containerId }, target, (pid: number) => pid === self.pid ? { ...self, cgroup: target.cgroup + '/child' } : null, self.pid)).toThrow('unsafe_legacy_cgroup');
  });
});
