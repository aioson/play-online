import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import { AppIsolationService } from '../../src/app-runtime/migration-service.js';
const directories: string[] = [];
afterEach(async () => {
  for (const directory of directories.splice(0)) {
    expect(resolve(dirname(directory))).toBe(resolve(tmpdir()));
    expect(basename(directory)).toMatch(/^crp-service-/);
    await rm(directory, { recursive: true, force: true });
  }
});
describe('migration control preparation', () => {
  it('AC-CRP-16: unavailable control reports a bounded recovery state without secret exception text', async () => {
    const services = { runtime: { status: vi.fn().mockRejectedValue(new Error('secret=mysql://private:password@db')) } };
    const result = await new AppIsolationService(services as never).status();
    expect(result.ready).toBe(false);
    expect(result.reasons).toEqual(['runtime_unavailable']);
    expect(JSON.stringify(result)).not.toContain('password');
  });
  it('AC-CRP-11 AC-CRP-13: a pending conversion never starts, repairs or activates app code', async () => {
    const request = vi.fn(); const adopt = vi.fn();
    const services = { runtime: { status: vi.fn().mockResolvedValue({ ready: false, controlReady: false, phase: 'migration_pending', apps: [] }), request }, appDatabases: { adoptRepositoryDatabase: adopt } };
    expect((await new AppIsolationService(services as never).resume()).phase).toBe('migration_pending');
    expect(request).not.toHaveBeenCalled(); expect(adopt).not.toHaveBeenCalled();
  });
  it('AC-CRP-11: refuses activation when a legacy database still uses the platform credential', async () => {
    const root = await mkdtemp(join(tmpdir(), 'crp-service-')); directories.push(root);
    await writeFile(join(root, '.env'), 'DATABASE_URL=mysql://platform:private@db/play\n');
    const request = vi.fn();
    const runtime = {
      root, status: vi.fn().mockResolvedValue({ ready: false, controlReady: true, apps: [{ appId: '1', slug: 'legacy', phase: 'files_ready' }] }),
      operations: { forMigration: (fn: () => unknown) => fn(), run: (_slug: string, fn: () => unknown) => fn() },
      scope: vi.fn().mockResolvedValue({ app: { appId: '1', slug: 'legacy' }, path: '.env' }),
      file: vi.fn(async (_app, op) => op === 'exists' ? true : 'DATABASE_URL=mysql://platform:private@db/app_legacy\n'), request,
    };
    const adopt = vi.fn().mockResolvedValue({ adopted: false });
    const services = { runtime, installRoot: root, prisma: {}, appDatabases: { adoptRepositoryDatabase: adopt } };
    expect((await new AppIsolationService(services as never).resume()).ready).toBe(false);
    expect(request).toHaveBeenCalledWith('migration', { op: 'fail', appId: '1', slug: 'legacy', reason: 'database_owner_recovery_required' });
    expect(request.mock.calls.some((call) => call[1]?.op === 'activate')).toBe(false);
    expect(runtime.file.mock.calls.some((call) => call[1] === 'write')).toBe(false);
  });
});
