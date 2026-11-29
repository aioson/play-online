import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
const require = createRequire(import.meta.url);
const { Broker } = require('../../../../scripts/app-runtime/broker.cjs');

function fixture() {
  const a = { appId: '1', slug: 'alpha', processes: [{ name: 'alpha.worker.jobs', privateName: 'private-alpha-jobs' }] };
  const b = { appId: '2', slug: 'beta', processes: [{ name: 'beta.worker.jobs', privateName: 'private-beta-jobs' }] };
  const store = {
    registry: () => ({ apps: { '1': a, '2': b } }),
    get: (id: string, slug: string) => { const app = id === '1' ? a : b; if (app.slug !== slug) throw new Error('scope mismatch'); return app; },
    requireReady: () => undefined,
  };
  const raw = { stop: vi.fn((_name, done) => done(null)), dump: vi.fn((_force, done) => done(null)), describe: vi.fn((_name, done) => done(null, [])), list: vi.fn((done) => done(null, [
    { name: 'private-alpha-jobs', pm_id: 1, pm2_env: { status: 'online', env: { SECRET: 'never expose' } } },
    { name: 'private-beta-jobs', pm_id: 2, pm2_env: { status: 'online' } },
    { name: 'core-api', pm_id: 3, pm2_env: { status: 'online' } },
  ])) };
  const broker = new Broker(store, raw);
  broker.leases.set('alpha', { token: 'test-lease', purpose: 'mutation', appId: '1', jobs: 0 });
  broker.processesOf = vi.fn(() => []); // This suite checks routing; Linux smoke checks actual processes.
  return { broker, raw };
}
const request = (action: string, data: object) => ({ version: 1, id: 'test', action, appId: '1', slug: 'alpha', lease: 'test-lease', data });

describe('peer control routing (AC-CRP-04, AC-CRP-05, AC-CRP-06)', () => {
  it('AC-CRP-05: cannot address the peer worker or any PM2 group selector through the app scope', async () => {
    const { broker, raw } = fixture();
    for (const name of ['beta.worker.jobs', 'all', 'default', 'core-api']) {
      await expect(broker.handle(request('stop', { name }), () => undefined)).rejects.toMatchObject({ code: 'unknown_process' });
    }
    expect(raw.stop).not.toHaveBeenCalled();
    await broker.handle(request('stop', { name: 'alpha.worker.jobs' }), () => undefined);
    expect(raw.stop.mock.calls.map((call) => call[0])).toEqual(['private-alpha-jobs']);
  });

  it('returns public process metadata without environment or platform controls', async () => {
    const { broker } = fixture();
    const result = await broker.handle({ version: 1, id: 'test', action: 'list', data: {} }, () => undefined);
    expect(result.map((row: { name: string }) => row.name)).toEqual(['alpha.worker.jobs', 'beta.worker.jobs']);
    expect(JSON.stringify(result)).not.toContain('SECRET');
    expect(JSON.stringify(result)).not.toContain('private-');
  });

  it('persists an empty supervisor list, preventing a deleted app from returning', async () => {
    const { broker, raw } = fixture();
    await broker.handle({ version: 1, id: 'test', action: 'dump', data: {} }, () => undefined);
    expect(raw.dump.mock.calls[0][0]).toBe(true);
  });

  it('AC-CRP-13 AC-CRP-17: a dead controller leaves its live job pending for recovery', () => {
    const { broker } = fixture();
    broker.leases.set('alpha', { token: 'private-token', purpose: 'mutation', jobs: 1, owner: { pid: 2147483647, uid: 999, start: 'old-process' } });
    broker.reconcileLeaseOwners();
    expect(broker.leases.get('alpha')).toMatchObject({ recovered: true, jobs: 1, token: 'private-token' });
  });

  it('AC-CRP-17: a direct mutation cannot bypass the broker lease requirement', async () => {
    const { broker, raw } = fixture(); broker.leases.clear();
    await expect(broker.handle({ ...request('stop', { name: 'alpha.worker.jobs' }), lease: undefined }, () => undefined)).rejects.toMatchObject({ code: 'lease_required' });
    expect(raw.stop).not.toHaveBeenCalled();
  });

  it('AC-CRP-13 AC-CRP-17: an abandoned release keeps its writer alive and exposes an explicit recovery path', async () => {
    const { broker, raw } = fixture();
    broker.leases.set('alpha', { token: 'private-token', purpose: 'mutation', appId: '1', jobs: 1 });
    await expect(broker.handle({ version: 1, id: 'release', action: 'release', data: { slug: 'alpha', token: 'private-token' } }, () => undefined)).rejects.toMatchObject({ code: 'app_busy' });
    expect(broker.leases.get('alpha')).toMatchObject({ recovered: true, jobs: 1 });
    await expect(broker.handle({ ...request('prepare', {}), lease: 'private-token' }, () => undefined)).rejects.toMatchObject({ code: 'operation_recovery_required' });
    expect(raw.stop).not.toHaveBeenCalled();
  });
});
