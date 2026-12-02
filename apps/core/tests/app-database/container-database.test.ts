import { describe, expect, it, vi } from 'vitest';

import { ContainerDatabase, type ContainerDatabaseRef } from '../../src/app-database/container-database.js';
import { noSuch } from '../docker/fake-docker.js';

const ref: ContainerDatabaseRef = { appId: 1n, slug: 'shop', engine: 'postgresql', databaseName: 'shop', username: 'shop' };
const inspect = (state: string, address: string, app = 'shop') => ({
  stdout: `container-id ${state} ${app} database postgresql {"aioson-app-shop":{"IPAddress":"${address}"}}\n`,
  stderr: '',
});

describe('Docker app database discovery', () => {
  it('AC-vad-04 and AC-vad-05: resolves the current private address without publishing or starting anything', async () => {
    const run = vi.fn().mockResolvedValueOnce(inspect('running', '172.18.0.2')).mockResolvedValueOnce(inspect('running', '172.18.0.3'));
    const database = new ContainerDatabase({ run });
    await expect(database.locate(ref)).resolves.toMatchObject({ state: 'running', address: '172.18.0.2', port: 5432 });
    await expect(database.locate(ref)).resolves.toMatchObject({ state: 'running', address: '172.18.0.3', port: 5432 });
    expect(run.mock.calls.map(([args]) => args.slice(0, 2))).toEqual([['container', 'inspect'], ['container', 'inspect']]);
  });

  it('AC-vad-01: reads runtime version and bytes and tolerates a timed-out size read', async () => {
    const run = vi.fn().mockResolvedValueOnce(inspect('running', '172.18.0.2'))
      .mockResolvedValueOnce({ stdout: '16.7 (Debian)|16777216\n', stderr: '' })
      .mockResolvedValueOnce(inspect('running', '172.18.0.2')).mockRejectedValueOnce(new Error('timeout'));
    const database = new ContainerDatabase({ run });
    await expect(database.metadata(ref)).resolves.toEqual({ state: 'running', version: '16.7', sizeBytes: 16777216 });
    await expect(database.metadata(ref)).resolves.toEqual({ state: 'running', version: null, sizeBytes: null });
    expect(run.mock.calls[1]?.[1]).toMatchObject({ timeoutMs: 3000 });
  });

  it('AC-vad-12: distinguishes stopped from unreachable and refuses a mismatched container', async () => {
    const run = vi.fn().mockResolvedValueOnce(inspect('exited', '')).mockRejectedValueOnce(noSuch())
      .mockResolvedValueOnce(inspect('running', '')).mockResolvedValueOnce(inspect('running', '172.18.0.2', 'other'));
    const database = new ContainerDatabase({ run });
    await expect(database.locate(ref)).resolves.toEqual({ state: 'stopped' });
    await expect(database.locate(ref)).resolves.toEqual({ state: 'stopped' });
    await expect(database.locate(ref)).resolves.toEqual({ state: 'unreachable' });
    await expect(database.locate(ref)).resolves.toEqual({ state: 'unreachable' });
  });
});
