import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';

import { startApiServer } from '../../src/api/server.js';
import type { AppServices } from '../../src/api/services.js';
import { HttpPlayCoreClient } from '../../src/play-api/core-client.js';
import { PlayCredentialVerifier } from '../../src/play-api/credential.js';
import { buildPlayApi, PLAY_API_PREFIX } from '../../src/play-api/server.js';

it('AC-pdvb-40 publishes, operates and lists apps when the account plan endpoint is unavailable', async () => {
  const root = await mkdtemp(join(tmpdir(), 'play-no-plan-'));
  const credential = 'ab'.repeat(32);
  const hashPath = join(root, 'credential.sha256');
  await writeFile(hashPath, createHash('sha256').update(credential).digest('hex'));
  const publish = vi.fn().mockResolvedValue({ app_id: 'catalogue', operation_id: 'operation-1', done: Promise.resolve() });
  const action = vi.fn().mockResolvedValue('running');
  const list = vi.fn().mockResolvedValue([{ id: 'catalogue', state: 'running' }]);
  const core = await startApiServer({
    port: 0, sharedSecret: 'internal-secret',
    services: {
      dumps: {},
      prisma: { installation: { findFirst: vi.fn().mockResolvedValue(null) } },
      playDesktop: { stateDir: root, docker: { channel: { publish }, apps: { action, list }, reconciler: { clear: vi.fn() } } },
    } as unknown as AppServices,
  });
  const origin = `http://127.0.0.1:${core.addresses()[0]?.port}`;
  const realFetch = globalThis.fetch;
  const remote = vi.fn(() => new Response('plan expired', { status: 403 }));
  vi.stubGlobal('fetch', (url: string | URL, options?: RequestInit) => String(url).startsWith(origin + '/')
    ? realFetch(url, options)
    : Promise.resolve(remote()));
  const api = await buildPlayApi({
    core: new HttpPlayCoreClient({ baseUrl: origin, sharedSecret: 'internal-secret' }),
    credential: new PlayCredentialVerifier(hashPath), stateDir: root, logger: false,
  });
  try {
    const headers = { authorization: `Bearer ${credential}` };
    const meta = { project_key: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-1c2b3d4e5f60', project_label: 'catalogue', app_name: 'catalogue', seed: false };
    const form = ['--test', 'Content-Disposition: form-data; name="meta"', '', JSON.stringify(meta),
      '--test', 'Content-Disposition: form-data; name="artifact"; filename="app.zip"', 'Content-Type: application/zip', '',
      'artifact-bytes', '--test--', ''].join('\r\n');
    const sent = await api.inject({ method: 'POST', url: `${PLAY_API_PREFIX}/publish`, headers: { ...headers, 'content-type': 'multipart/form-data; boundary=test' }, payload: form });
    expect(sent.statusCode, sent.body).toBe(200);
    expect(sent.json()).toMatchObject({ app_id: 'catalogue' });
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ meta }));
    const started = await api.inject({ method: 'POST', url: `${PLAY_API_PREFIX}/apps/catalogue/start`, headers });
    expect(started.statusCode).toBe(200);
    expect(action).toHaveBeenCalledWith('catalogue', 'start', expect.any(Function));
    const apps = await api.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/apps`, headers });
    expect(apps.statusCode).toBe(200);
    expect(apps.json()).toEqual([{ id: 'catalogue', state: 'running' }]);
    expect(remote).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    await api.close();
    await core.close();
    await rm(root, { recursive: true, force: true });
  }
});
