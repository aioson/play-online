import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { OperationStore } from '../../src/operations/operation-store.js';
import { HttpPlayCoreClient } from '../../src/play-api/core-client.js';
import { PlayCredentialVerifier } from '../../src/play-api/credential.js';
import { buildPlayApi, PLAY_API_PREFIX } from '../../src/play-api/server.js';
import { requestUpdate, UPDATE_REQUEST_FILE, UPDATE_STEPS } from '../../src/play-api/update-request.js';

// CAP-pdvb-self-update (AC-pdvb-27) — POST /update asks the host: the
// operation is the host's (a restart of the core never closes it), the VPS
// lock is taken, and the request lands whole where the path unit waits.

function setup(offered: string | null) {
  const stateDir = mkdtempSync(join(tmpdir(), 'update-'));
  const operations = new OperationStore(join(stateDir, 'operations'));
  const deps = {
    operations,
    stateDir,
    releases: { updateFor: async () => (offered ? { version: offered } : null) },
    currentVersion: () => '1.5.0',
    manifestUrl: 'https://example.test/manifest.json',
    now: () => new Date('2026-11-29T12:00:00Z'),
  };
  return { deps, operations, stateDir };
}

describe('AC-pdvb-27 POST /update', () => {
  it('opens a host operation with the update steps and writes the request', async () => {
    const { deps, operations, stateDir } = setup('1.6.0');
    const { operation_id } = await requestUpdate(deps, '1.6.0');
    const op = await operations.get(operation_id);
    expect(op).toMatchObject({ kind: 'update', owner: 'host', state: 'running' });
    expect(op?.steps.map((s) => s.id)).toEqual(UPDATE_STEPS.map((s) => s.id));
    expect(JSON.parse(readFileSync(join(stateDir, UPDATE_REQUEST_FILE), 'utf8'))).toEqual({
      schema: 1, operation_id, version: '1.6.0', from_version: '1.5.0', manifest_url: 'https://example.test/manifest.json', requested_at: '2026-11-29T12:00:00.000Z',
    });
  });

  it('a version the manifest does not offer is refused, and nothing is asked', async () => {
    const { deps, operations } = setup('1.6.0');
    await expect(requestUpdate(deps, '9.9.9')).rejects.toMatchObject({ code: 'unknown', status: 409 });
    expect(await operations.running()).toBeNull();
  });

  it('during another operation it is operation_busy', async () => {
    const { deps, operations } = setup('1.6.0');
    await operations.begin({ kind: 'publish', steps: [] });
    await expect(requestUpdate(deps, '1.6.0')).rejects.toMatchObject({ code: 'operation_busy' });
  });

  it('rejects an update request without the tunnel credential at the HTTP boundary', async () => {
    const { deps, operations } = setup('1.6.0');
    const api = await buildPlayApi({
      stateDir: deps.stateDir,
      logger: false,
      credential: new PlayCredentialVerifier(join(deps.stateDir, 'credential.sha256')),
      core: new HttpPlayCoreClient({ baseUrl: 'http://127.0.0.1:1', sharedSecret: 'test' }),
    });
    try {
      const response = await api.inject({ method: 'POST', url: PLAY_API_PREFIX + '/update', payload: { version: '1.6.0' } });
      expect(response.statusCode).toBe(401);
      expect(response.json()).toMatchObject({ code: 'credential_invalid' });
      expect(await operations.running()).toBeNull();
    } finally {
      await api.close();
    }
  });

  it('releases the VPS lock if the host request cannot be written', async () => {
    const { deps, operations } = setup('1.6.0');
    mkdirSync(join(deps.stateDir, UPDATE_REQUEST_FILE), { recursive: true });
    await expect(requestUpdate(deps, '1.6.0')).rejects.toThrow();
    expect(await operations.running()).toBeNull();
  });

  it("a restart of the core does not close the host's update", async () => {
    const { deps, stateDir } = setup('1.6.0');
    const { operation_id } = await requestUpdate(deps, '1.6.0');
    const afterRestart = new OperationStore(join(stateDir, 'operations'), { bootId: 'another-boot' });
    expect(await afterRestart.recoverOrphans()).toEqual([]);
    expect((await afterRestart.get(operation_id))?.state).toBe('running');
  });
});
