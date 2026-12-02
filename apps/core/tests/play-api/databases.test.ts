import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { HttpPlayCoreClient } from '../../src/play-api/core-client.js';
import { buildPlayApi, PLAY_API_PREFIX } from '../../src/play-api/server.js';
import { PlayCredentialVerifier } from '../../src/play-api/credential.js';

let api: FastifyInstance;
const upstream = vi.fn<typeof fetch>();
const token = 'b'.repeat(64);
const headers = { authorization: 'Bearer fixture' };
const access = { engine: 'mysql', host: '172.22.0.2', port: 3306, database: 'shop', user: 'wb', password: 'fixture-only', engine_version: '8.4', credential_id: 'generation' };
const rpc = (data: unknown) => Response.json({ result: { data } });

beforeEach(async () => {
  upstream.mockReset();
  const credential = new PlayCredentialVerifier('unused');
  vi.spyOn(credential, 'verify').mockImplementation(async value => value === headers.authorization);
  api = await buildPlayApi({ credential, core: new HttpPlayCoreClient({ baseUrl: 'http://core.test', sharedSecret: 'internal-only', fetch: upstream }), stateDir: '.', logger: false });
});
afterEach(async () => { await api.close(); });

it('AC-vad-27 checks the Bearer before access, disables caching and returns only the Workbench credential', async () => {
  const url = PLAY_API_PREFIX + '/databases/app%3Ashop/access';
  expect((await api.inject({ method: 'POST', url })).statusCode).toBe(401);
  expect(upstream).not.toHaveBeenCalled();
  upstream.mockResolvedValueOnce(rpc({ ok: true, data: access }));
  const result = await api.inject({ method: 'POST', url, headers, payload: { known_credential_id: 'generation' } });
  expect(result.statusCode).toBe(200);
  expect(result.headers['cache-control']).toBe('no-store');
  expect(result.json()).toEqual({ schema: 1, ...access });
  expect(JSON.parse(upstream.mock.calls[0]![1]!.body as string)).toEqual({ key: 'app:shop', known_credential_id: 'generation' });
});

it.each(['/backups/42/file','/removed-backups/shop-ABC123/files/database.sql'])('AC-vad-28 AC-vad-29 streams %s from the internal grant, preserving bytes and filename', async path => {
  upstream.mockResolvedValueOnce(rpc({ ok: true, data: { token } }));
  upstream.mockResolvedValueOnce(new Response(new Uint8Array([0,255,128,42]), { headers: { 'content-disposition': 'attachment; filename="shop.sql"' } }));
  const result = await api.inject({ method: 'GET', url: PLAY_API_PREFIX + path, headers });
  expect(result.statusCode).toBe(200);
  expect([...result.rawPayload]).toEqual([0,255,128,42]);
  expect(result.headers['cache-control']).toBe('no-store');
  expect(result.headers['content-disposition']).toContain('shop.sql');
  expect(upstream.mock.calls[1]![0]).toBe('http://core.test/copies/' + token);
  expect(new Headers(upstream.mock.calls[1]![1]!.headers).get('x-internal-auth')).toBe('internal-only');
});

it.each([['database_not_found',404],['database_stopped',409],['database_unreachable',503],['credential_rotated',409],['app_not_found',404],['operation_busy',409],['disk_low',507],['memory_low',503],['backup_not_found',404]] as const)('AC-vad-28 preserves the %s refusal', async (code, status) => {
  upstream.mockResolvedValueOnce(rpc({ ok: false, status, code, detail: 'refused' }));
  const url = code === 'backup_not_found' ? '/backups/1/file' : '/databases/app:shop/' + (['disk_low','memory_low','operation_busy'].includes(code) ? 'backups' : 'access');
  const result = await api.inject({ url: PLAY_API_PREFIX + url, method: code === 'backup_not_found' ? 'GET' : 'POST', headers });
  expect(result.statusCode).toBe(status);
  expect(result.json()).toEqual({ schema: 1, code, detail: 'refused' });
});

it('AC-vad-28 maps an expired core grant to backup_not_found and validates the supplied credential generation before contacting the core', async () => {
  upstream.mockResolvedValueOnce(rpc({ ok: true, data: { token } }));
  upstream.mockResolvedValueOnce(new Response(null, { status: 404 }));
  const expired = await api.inject({ url: PLAY_API_PREFIX + '/backups/7/file', headers });
  expect(expired.json()).toMatchObject({ code: 'backup_not_found' });
  const invalid = await api.inject({ method: 'POST', url: PLAY_API_PREFIX + '/databases/app:shop/access', headers, payload: { known_credential_id: 42 } });
  expect(invalid.statusCode).toBe(400);
  expect(upstream).toHaveBeenCalledTimes(2);
});
