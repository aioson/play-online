import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';

import { playApiErrorSchema, readContractDocument } from '@aioson-play-online/shared';

import { CoreUnavailableError, type PlayCoreClient } from '../../src/play-api/core-client.js';
import { PlayCredentialVerifier } from '../../src/play-api/credential.js';
import { redact } from '../../src/play-api/errors.js';
import { buildPlayApi, PLAY_API_HOST, PLAY_API_PORT, PLAY_API_PREFIX } from '../../src/play-api/server.js';

// AC-pdvb-20 (RULE-pdvb-17, RULE-pdvb-01): the Play API answers only on
// 127.0.0.1:3004 under /api/play-desktop/v1; without the Bearer or with a wrong
// one it answers 401 credential_invalid and runs nothing; every error is
// {schema, code, detail}.

const CREDENTIAL = 'c0ffee'.repeat(10) + 'abcd';

function credentialFile(credential = CREDENTIAL): string {
  const file = join(mkdtempSync(join(tmpdir(), 'play-cred-')), 'credential.sha256');
  writeFileSync(file, `${createHash('sha256').update(credential).digest('hex')}\n`);
  return file;
}

class CountingCore implements PlayCoreClient {
  async downloadCopy(): Promise<never> { throw new Error('unexpected file download'); }
  calls = 0;
  constructor(private readonly fail = false) {}
  async call(): Promise<never> {
    this.calls++;
    throw new CoreUnavailableError('not used here');
  }

  async status() {
    this.calls++;
    if (this.fail) throw new CoreUnavailableError('core unreachable: connect ECONNREFUSED 127.0.0.1:5181 secret=topsecretvalue');
    return {
      version: '1.5.0',
      update: null,
      owner_user_id: 'usr_42',
      disk: { used_mb: 4200, total_mb: 40000, change_7d_mb: 0 },
      memory: { used_mb: 900, total_mb: 1963, avg_7d_mb: 900 },
      apps_running: 0,
      apps_total: 0,
    };
  }
}

let api: FastifyInstance | null = null;
afterEach(async () => {
  await api?.close();
  api = null;
});

async function start(core: PlayCoreClient, file = credentialFile()) {
  api = await buildPlayApi({ core, credential: new PlayCredentialVerifier(file), secrets: ['shared-secret-of-core'], logger: false, stateDir: mkdtempSync(join(tmpdir(), 'play-api-state-')) });
  return api;
}

describe('AC-pdvb-20 the Play API', () => {
  it('listens on the loopback, port 3004, under the contract prefix', () => {
    expect(PLAY_API_HOST).toBe('127.0.0.1');
    expect(PLAY_API_PORT).toBe(3004);
    expect(PLAY_API_PREFIX).toBe('/api/play-desktop/v1');
    const boot = readFileSync(new URL('../../src/play-api/server-boot.ts', import.meta.url), 'utf8');
    expect(boot).toContain('host: PLAY_API_HOST');
    expect(boot).not.toMatch(/0\.0\.0\.0/);
  });

  it.each([
    ['no Authorization', undefined],
    ['a wrong credential', `Bearer ${'0'.repeat(64)}`],
    ['the credential without Bearer', CREDENTIAL],
    ['a Basic header', `Basic ${Buffer.from(`x:${CREDENTIAL}`).toString('base64')}`],
  ])('answers 401 credential_invalid with %s and runs nothing', async (_name, authorization) => {
    const core = new CountingCore();
    const server = await start(core);
    const response = await server.inject({
      method: 'GET',
      url: `${PLAY_API_PREFIX}/status`,
      headers: authorization ? { authorization } : {},
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ schema: 1, code: 'credential_invalid', detail: 'missing or wrong credential' });
    expect(core.calls).toBe(0);
  });

  it('refuses before routing: an unknown path without credential is 401, not 404', async () => {
    const server = await start(new CountingCore());
    const response = await server.inject({ method: 'GET', url: '/trpc/apps.list' });
    expect(response.statusCode).toBe(401);
    const authed = await server.inject({ method: 'GET', url: '/trpc/apps.list', headers: { authorization: `Bearer ${CREDENTIAL}` } });
    expect(authed.statusCode).toBe(404);
    expect(readContractDocument(playApiErrorSchema, authed.json())).toMatchObject({ ok: true, value: { code: 'unknown' } });
  });

  it('refuses every call when the credential file is missing', async () => {
    const server = await start(new CountingCore(), join(tmpdir(), 'no-such-dir', 'credential.sha256'));
    const response = await server.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/status`, headers: { authorization: `Bearer ${CREDENTIAL}` } });
    expect(response.statusCode).toBe(401);
  });

  it('takes a new credential as soon as the hash file changes (the swap of Reconectar)', async () => {
    const file = credentialFile();
    const server = await start(new CountingCore(), file);
    const call = (credential: string) =>
      server.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/status`, headers: { authorization: `Bearer ${credential}` } });
    expect((await call(CREDENTIAL)).statusCode).toBe(200);
    const next = 'beef'.repeat(16);
    writeFileSync(file, createHash('sha256').update(next).digest('hex'));
    const later = new Date(Date.now() + 5000);
    utimesSync(file, later, later);
    expect((await call(CREDENTIAL)).statusCode).toBe(401);
    expect((await call(next)).statusCode).toBe(200);
  });

  it('a core that does not answer becomes {schema, code, detail} without the secrets', async () => {
    const server = await start(new CountingCore(true));
    const response = await server.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/status`, headers: { authorization: `Bearer ${CREDENTIAL}` } });
    expect(response.statusCode).toBe(503);
    const body = response.json();
    expect(readContractDocument(playApiErrorSchema, body)).toMatchObject({ ok: true });
    expect(body.code).toBe('unknown');
    expect(body.detail).not.toContain('topsecretvalue');
    expect(body.detail).toContain('ECONNREFUSED');
  });
});

describe('RULE-pdvb-03 the details the API returns', () => {
  it('cut known secrets, URL passwords, Bearer values and NAME=value secrets', () => {
    const text = 'mysql://owner:hunter22@db/play Bearer abcdef0123 PLAY_API_CREDENTIAL=ffff0000 shared-secret-of-core';
    const out = redact(text, ['shared-secret-of-core']);
    expect(out).not.toMatch(/hunter22|abcdef0123|ffff0000|shared-secret-of-core/);
    expect(out).toContain('mysql://[redacted]@db/play');
  });
});
