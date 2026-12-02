import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';

import { ContainerWorkbenchUsers } from '../../src/app-database/container-workbench-users.js';
import type { ContainerDatabaseRef } from '../../src/app-database/container-database.js';

const ref: ContainerDatabaseRef = { appId: 7n, slug: 'shop', engine: 'postgresql', databaseName: 'shop', username: 'shop' };

function setup() {
  vi.stubEnv('INTERNAL_API_SECRET', 'test-api-secret');
  let row: unknown = null;
  const workbenchCredential = {
    findUnique: vi.fn(async () => row),
    create: vi.fn(async ({ data }: Prisma.WorkbenchCredentialCreateArgs) => { row = data; return data; }),
  };
  const run = vi.fn().mockResolvedValue({ stdout: '', stderr: '' });
  return { workbenchCredential, run, users: new ContainerWorkbenchUsers({ workbenchCredential } as never, { run }) };
}

afterEach(() => vi.unstubAllEnvs());

describe('app container workbench credentials', () => {
  it('AC-vad-06: reserves once, provisions concurrently only once and gives the app role default table and sequence grants', async () => {
    const { users, workbenchCredential, run } = setup();
    const [first, parallel] = await Promise.all([users.credentialFor(ref, 'container-id'), users.credentialFor(ref, 'container-id')]);
    expect(parallel).toEqual(first);
    expect(await users.credentialFor(ref, 'container-id')).toEqual(first);
    expect(workbenchCredential.create).toHaveBeenCalledTimes(1);
    expect(workbenchCredential.create.mock.calls[0]?.[0].data).toMatchObject({ serverKey: 'app:7', databaseName: 'shop', username: first.user });
    expect(JSON.stringify(workbenchCredential.create.mock.calls)).not.toContain(first.password);
    expect(run).toHaveBeenCalledTimes(1);
    const [argv, options] = run.mock.calls[0]!;
    expect(argv.slice(0, 3)).toEqual(['exec', '-i', 'container-id']);
    expect(argv.join(' ')).not.toContain(first.password);
    expect(options.input).not.toContain(first.password);
    expect(options.input).toContain('LOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION');
    expect(options.input).toMatch(/SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+/);
    expect(options.input).toContain('ALTER DEFAULT PRIVILEGES FOR ROLE "shop" GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES');
    expect(options.input).toContain('ALTER DEFAULT PRIVILEGES FOR ROLE "shop" GRANT USAGE, SELECT, UPDATE ON SEQUENCES');
  });

  it('AC-vad-06: retries a failed first open using the same encrypted reservation', async () => {
    const { users, run, workbenchCredential } = setup();
    run.mockRejectedValueOnce(new Error('interrupted'));
    await expect(users.credentialFor(ref, 'container-id')).rejects.toThrow('interrupted');
    await expect(users.credentialFor(ref, 'container-id')).resolves.toMatchObject({ user: /^aioson_wb_/ });
    expect(workbenchCredential.create).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('AC-vad-07: opens legacy MySQL with the app user and refuses root', async () => {
    const { users, run, workbenchCredential } = setup();
    run.mockResolvedValueOnce({ stdout: 'shop\nshop\ntest-password\n', stderr: '' });
    await expect(users.credentialFor({ ...ref, engine: 'mysql' }, 'container-id')).resolves.toEqual({ user: 'shop', password: 'test-password' });
    expect(workbenchCredential.create).not.toHaveBeenCalled();
    run.mockResolvedValueOnce({ stdout: 'shop\nroot\ntest-admin-password\n', stderr: '' });
    await expect(users.credentialFor({ ...ref, engine: 'mysql', username: 'root' }, 'container-id')).rejects.toThrow('expected MySQL app credential');
  });
});
