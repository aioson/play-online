import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { dumpDownloadRoutes } from '../../src/dumps/download-route.js';

// bancos-gerenciados (CAP-bgr-dump, AC-bgr-18, IF-bgr-07) — `GET /dumps/:id`:
// the internal secret, a "Baixar dump" dump inside its 15 minutes, the body
// and the name of the file.

const SECRET = 'internal-secret-0123456789abcdef';
const dir = mkdtempSync(join(tmpdir(), 'bgr-download-'));
writeFileSync(join(dir, 'aioson_app_crm-20261013-120000Z.sql.gz'), 'gz-bytes');

const DUMPS = {
  async downloadable(id: string) {
    return id === '7' ? { path: join(dir, 'aioson_app_crm-20261013-120000Z.sql.gz'), file: 'aioson_app_crm-20261013-120000Z.sql.gz' } : null;
  },
};

const servers: Array<ReturnType<typeof Fastify>> = [];
async function server() {
  const fastify = Fastify();
  await fastify.register(dumpDownloadRoutes, { dumps: DUMPS, sharedSecret: SECRET });
  servers.push(fastify);
  return fastify;
}

afterEach(async () => {
  while (servers.length) await servers.pop()!.close();
});

describe('GET /dumps/:id', () => {
  it('without the internal secret: 401, and no file', async () => {
    const fastify = await server();
    expect((await fastify.inject({ method: 'GET', url: '/dumps/7' })).statusCode).toBe(401);
    expect((await fastify.inject({ method: 'GET', url: '/dumps/7', headers: { 'x-internal-auth': 'wrong' } })).statusCode).toBe(401);
  });

  it('a dump that is not a download, is old or unknown: 404', async () => {
    const fastify = await server();
    const response = await fastify.inject({ method: 'GET', url: '/dumps/8', headers: { 'x-internal-auth': SECRET } });
    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain(dir);
  });

  it('serves the file with its name and no cache', async () => {
    const fastify = await server();
    const response = await fastify.inject({ method: 'GET', url: '/dumps/7', headers: { 'x-internal-auth': SECRET } });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe('gz-bytes');
    expect(response.headers['content-disposition']).toBe('attachment; filename="aioson_app_crm-20261013-120000Z.sql.gz"');
    expect(response.headers['content-type']).toBe('application/gzip');
    expect(response.headers['cache-control']).toBe('no-store');
  });
});
