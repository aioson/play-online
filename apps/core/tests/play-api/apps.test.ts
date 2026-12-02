import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { z } from 'zod';
import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import type { PlayResult } from '../../src/api/routers/play-desktop.js';
import { OperationStore } from '../../src/operations/operation-store.js';
import type { PlayCoreClient } from '../../src/play-api/core-client.js';
import { PlayCredentialVerifier } from '../../src/play-api/credential.js';
import { buildPlayApi, PLAY_API_PREFIX } from '../../src/play-api/server.js';

// CAP-pdvb-tunnel-api (AC-pdvb-22, AC-pdvb-23, AC-pdvb-25, RULE-pdvb-20) — the
// routes of contract §4 over a fake core: the arrays of GET /apps and GET
// /data as the Play reads them, the schema header on every answer, the §6
// code of a refusal as it is, the multipart publication and the operations
// read from disk.

const CREDENTIAL = 'play-credential-of-the-test';
const AUTH = { authorization: `Bearer ${CREDENTIAL}` };
const APP = { id: 'loja', name: 'Loja', state: 'running', address: null, project_key: 'draft:x', project_label: 'loja', databases: [{ kind: 'postgresql', name: 'loja' }], origin: 'play' };

class FakeCore implements PlayCoreClient {
  async downloadCopy(): Promise<never> { throw new Error('unexpected file download'); }
  readonly calls: Array<{ procedure: string; input: unknown }> = [];
  answers: Record<string, PlayResult<unknown>> = {
    apps: { ok: true, data: [APP] },
    data: { ok: true, data: [{ kind: 'postgresql', name: 'loja', app_id: 'loja' }] },
    appAction: { ok: true, data: { state: 'stopped' } },
    appLog: { ok: true, data: { lines: ['ready'] } },
    precheck: { ok: true, data: { app_id: null, first_publication: true, needs: [] } },
    publish: { ok: true, data: { operation_id: 'op-1234567890', app_id: 'loja' } },
  };
  async status(): Promise<never> {
    throw new Error('not used');
  }
  async call<T>(procedure: string, input: unknown): Promise<PlayResult<T>> {
    this.calls.push({ procedure, input });
    return this.answers[procedure] as PlayResult<T>;
  }
}

let api: FastifyInstance | null = null;
afterEach(async () => {
  await api?.close();
  api = null;
});

async function start(core = new FakeCore()) {
  const dir = mkdtempSync(join(tmpdir(), 'play-api-apps-'));
  const file = join(dir, 'credential.sha256');
  writeFileSync(file, `${createHash('sha256').update(CREDENTIAL).digest('hex')}\n`);
  const stateDir = join(dir, 'state');
  api = await buildPlayApi({ core, credential: new PlayCredentialVerifier(file), logger: false, stateDir });
  return { api, core, stateDir };
}

describe('AC-pdvb-36 PUT /apps/{id}/domain', () => {
  it('puts the host and answers host and tls, with the schema', async () => {
    const core = new FakeCore();
    core.answers['setDomain'] = { ok: true, data: { host: 'loja.exemplo.com', tls: false } };
    const { api } = await start(core);
    const response = await api.inject({ method: 'PUT', url: `${PLAY_API_PREFIX}/apps/loja/domain`, headers: AUTH, payload: { host: 'Loja.Exemplo.com' } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ schema: 1, host: 'loja.exemplo.com', tls: false });
    expect(core.calls.at(-1)).toEqual({ procedure: 'setDomain', input: { id: 'loja', host: 'Loja.Exemplo.com' } });
  });

  it('BR-pdvb-22: a host of another app answers host_in_use (409) as it is', async () => {
    const core = new FakeCore();
    core.answers['setDomain'] = { ok: false, code: 'host_in_use', detail: "hostname 'blog.exemplo.com' is already bound to another app", status: 409 };
    const { api } = await start(core);
    const response = await api.inject({ method: 'PUT', url: `${PLAY_API_PREFIX}/apps/loja/domain`, headers: AUTH, payload: { host: 'blog.exemplo.com' } });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: 'host_in_use' });
  });

  it('a host that is not a site name answers host_invalid (400)', async () => {
    const core = new FakeCore();
    core.answers['setDomain'] = { ok: false, code: 'host_invalid', detail: 'invalid hostname', status: 400 };
    const { api } = await start(core);
    const response = await api.inject({ method: 'PUT', url: `${PLAY_API_PREFIX}/apps/loja/domain`, headers: AUTH, payload: { host: 'not a host' } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ code: 'host_invalid' });
  });
});

describe('panel exposure through the Play API', () => {
  const url = `${PLAY_API_PREFIX}/panel/internet`;

  it('AC-pdvb-39 rejects unauthorized and malformed requests before changing routes', async () => {
    const { api, core } = await start();
    expect((await api.inject({ method: 'DELETE', url })).statusCode).toBe(401);
    for (const host of [15, 'a'.repeat(254)]) {
      const response = await api.inject({ method: 'POST', url, headers: AUTH, payload: { host } });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ code: 'host_invalid' });
    }
    expect(core.calls).toEqual([]);
  });

  it('AC-pdvb-39 returns the certificate refusal and the state after closing', async () => {
    const core = new FakeCore();
    core.answers.panelInternet = { ok: false, code: 'certificate_missing', detail: 'pending certificate', status: 409 };
    const { api } = await start(core);
    const pending = await api.inject({ method: 'POST', url, headers: AUTH, payload: { host: 'panel.example.com' } });
    expect(pending.statusCode).toBe(409);
    expect(pending.json()).toEqual({ schema: 1, code: 'certificate_missing', detail: 'pending certificate' });
    core.answers.panelInternet = { ok: true, data: { host: null, open: false } };
    const closed = await api.inject({ method: 'DELETE', url, headers: AUTH });
    expect(closed.statusCode).toBe(200);
    expect(closed.json()).toEqual({ schema: 1, host: null, open: false });
    expect(core.calls).toEqual([
      { procedure: 'panelInternet', input: { host: 'panel.example.com' } },
      { procedure: 'panelInternet', input: { host: null } },
    ]);
  });
});

describe('AC-pdvb-22 the apps', () => {
  it('GET /apps is the array of contract §4, with the schema in the header', async () => {
    const { api } = await start();
    const response = await api.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/apps`, headers: AUTH });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([APP]);
    expect(response.headers['x-play-contract-schema']).toBe('1');
  });

  it('the actions answer {schema, state}', async () => {
    const { api, core } = await start();
    const response = await api.inject({ method: 'POST', url: `${PLAY_API_PREFIX}/apps/loja/stop`, headers: AUTH });
    expect(response.json()).toEqual({ schema: 1, state: 'stopped' });
    expect(core.calls).toEqual([{ procedure: 'appAction', input: { id: 'loja', action: 'stop' } }]);
  });

  it('an app that does not exist is 404 app_not_found on every route', async () => {
    const core = new FakeCore();
    for (const name of ['appAction', 'appLog']) core.answers[name] = { ok: false, code: 'app_not_found', detail: 'no app nope', status: 404 };
    const { api } = await start(core);
    for (const [method, url] of [['POST', '/apps/nope/restart'], ['POST', '/apps/nope/start'], ['GET', '/apps/nope/log?lines=10']] as const) {
      const response = await api.inject({ method, url: `${PLAY_API_PREFIX}${url}`, headers: AUTH });
      expect(response.statusCode, url).toBe(404);
      expect(response.json()).toEqual({ schema: 1, code: 'app_not_found', detail: 'no app nope' });
    }
  });

  it('a path step in the id is refused before the core is asked', async () => {
    const { api, core } = await start();
    const response = await api.inject({ method: 'POST', url: `${PLAY_API_PREFIX}/apps/a%2F..%2Fb/stop`, headers: AUTH });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect(core.calls).toEqual([]);
  });

  it('AC-pdvb-23: the log and the data', async () => {
    const { api, core } = await start();
    expect((await api.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/apps/loja/log?lines=5000`, headers: AUTH })).json()).toEqual({ schema: 1, lines: ['ready'] });
    expect(core.calls.at(-1)).toEqual({ procedure: 'appLog', input: { id: 'loja', lines: 2000 } });
    expect((await api.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/data`, headers: AUTH })).json()).toEqual([{ kind: 'postgresql', name: 'loja', app_id: 'loja' }]);
  });
});

describe('AC-pdvb-30/31 precheck and publish', () => {
  it('the precheck takes the files in a POST body, and the contract GET stays', async () => {
    const { api, core } = await start();
    const body = { project_key: 'draft:x', files: { prisma_schema: 'p' }, links: [{ kind: 'postgresql', version: '16' }] };
    expect((await api.inject({ method: 'POST', url: `${PLAY_API_PREFIX}/publish/precheck`, headers: AUTH, payload: body })).json()).toEqual({ schema: 1, app_id: null, first_publication: true, needs: [] });
    expect(core.calls.at(-1)).toEqual({ procedure: 'precheck', input: body });
    await api.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/publish/precheck?project_key=draft%3Ay`, headers: AUTH });
    expect(core.calls.at(-1)).toEqual({ procedure: 'precheck', input: { project_key: 'draft:y' } });
  });

  it('POST /publish writes the artifact to the uploads, hands its path to the core and removes it', async () => {
    const { api, core, stateDir } = await start();
    const boundary = '----aioson-test';
    const meta = JSON.stringify({ project_key: 'draft:x', project_label: 'l', app_name: 'Loja', seed: false });
    const payload = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="meta"\r\n\r\n${meta}\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="artifact"; filename="runtime.zip"\r\nContent-Type: application/zip\r\n\r\n`),
      Buffer.from('PK-not-really-a-zip'),
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const response = await api.inject({ method: 'POST', url: `${PLAY_API_PREFIX}/publish`, headers: { ...AUTH, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ schema: 1, operation_id: 'op-1234567890', app_id: 'loja' });
    const input = core.calls.at(-1)?.input as { meta: unknown; artifactPath: string };
    expect(input.meta).toEqual(JSON.parse(meta));
    expect(input.artifactPath.startsWith(join(stateDir, 'uploads'))).toBe(true);
    expect(existsSync(input.artifactPath)).toBe(false);
    expect(readdirSync(join(stateDir, 'uploads'))).toEqual([]);
  });

  it('a publication refused by the core answers its code as it is', async () => {
    const core = new FakeCore();
    core.answers['publish'] = { ok: false, code: 'operation_busy', detail: 'the VPS is running another operation', status: 409 };
    const { api } = await start(core);
    const boundary = 'b';
    const payload = `--${boundary}\r\nContent-Disposition: form-data; name="meta"\r\n\r\n{}\r\n--${boundary}\r\nContent-Disposition: form-data; name="artifact"; filename="r.zip"\r\n\r\nx\r\n--${boundary}--\r\n`;
    const response = await api.inject({ method: 'POST', url: `${PLAY_API_PREFIX}/publish`, headers: { ...AUTH, 'content-type': `multipart/form-data; boundary=${boundary}` }, payload });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: 'operation_busy' });
  });

  it('without the credential nothing is written and the core is not asked', async () => {
    const { api, core, stateDir } = await start();
    const response = await api.inject({ method: 'POST', url: `${PLAY_API_PREFIX}/publish`, headers: { 'content-type': 'multipart/form-data; boundary=b' }, payload: '--b--' });
    expect(response.statusCode).toBe(401);
    expect(core.calls).toEqual([]);
    expect(existsSync(join(stateDir, 'uploads'))).toBe(false);
  });
});

describe('AC-pdvb-25 GET /operations/{id} reads the file, not the core', () => {
  it('answers the steps of a running operation, and 404 for one that does not exist', async () => {
    const { api, core, stateDir } = await start();
    const op = await new OperationStore(join(stateDir, 'operations')).begin({ kind: 'publish', steps: [{ id: 'build', name: 'Construindo o app' }] });
    const response = await api.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/operations/${op.id}`, headers: AUTH });
    expect(response.json()).toEqual({ schema: 1, state: 'running', steps: [{ id: 'build', name: 'Construindo o app', state: 'pending', reason_code: null }], result: null });
    expect(core.calls).toEqual([]);
    expect((await api.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/operations/aaaaaaaa-0000`, headers: AUTH })).statusCode).toBe(404);
  });
});

it('AC-vad-26 an old Desktop reader consumes the enriched GET /data response through the same route', async () => {
  const { api, core } = await start();
  const legacyItem = z.object({ kind: z.string(), name: z.string(), app_id: z.string().nullable() });
  const old = { kind: 'postgresql', name: 'loja', app_id: 'loja' };
  const current = { ...old, key: 'app:loja', state: 'running', engine_version: '16.2', size_bytes: null, can_open: true };
  core.answers.data = { ok: true, data: [current] };
  const result = await api.inject({ method: 'GET', url: PLAY_API_PREFIX + '/data', headers: AUTH });
  expect(result.json()).toEqual([current]);
  expect(z.array(legacyItem).parse(result.json())).toEqual([old]);
});
