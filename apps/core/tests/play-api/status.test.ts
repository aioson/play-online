import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';

import { playStatusResponseSchema, readContractDocument } from '@aioson-play-online/shared';

import { buildPlayDesktopStatus, type PlayDesktopServices } from '../../src/api/routers/play-desktop.js';
import { HttpPlayCoreClient } from '../../src/play-api/core-client.js';
import { PlayCredentialVerifier } from '../../src/play-api/credential.js';
import { buildPlayApi, PLAY_API_PREFIX } from '../../src/play-api/server.js';
import { MetricsHistory, type HostMetrics } from '../../src/maintenance/metrics-history.js';
import { ReleaseManifestReader } from '../../src/maintenance/release-manifest.js';

// AC-pdvb-21: GET /status answers version, the newer version of the manifest
// or null, the owner, disk with change_7d_mb, memory with avg_7d_mb, the
// running and total apps, from a history kept on the VPS; AC-pdvb-41: the
// answer carries schema.

const HOST: HostMetrics = { disk: { usedMb: 4200, totalMb: 40000 }, memory: { usedMb: 900, totalMb: 1963 } };

function fakePrisma(opts: { owner: string | null; apps: { status: string }[]; version?: string }) {
  return {
    installation: {
      findFirst: async () => (opts.owner ? { ownerUserId: opts.owner, version: opts.version ?? '1.4.0' } : null),
    },
    app: {
      count: async (args?: { where?: { status?: string } }) =>
        opts.apps.filter((app) => !args?.where?.status || app.status === args.where.status).length,
    },
  } as unknown as PrismaClient;
}

function playDesktop(manifestVersion: string | null, metricsFile = join(mkdtempSync(join(tmpdir(), 'status-')), 'history.json')): PlayDesktopServices {
  return {
    stateDir: mkdtempSync(join(tmpdir(), 'status-state-')),
    docker: null,
    metrics: new MetricsHistory({ file: metricsFile }),
    host: { read: async () => HOST },
    releases: new ReleaseManifestReader({
      fetch: async () => manifestVersion === null
        ? { ok: false, status: 404, json: async () => ({}) }
        : {
            ok: true,
            status: 200,
            json: async () => ({
              schema: 1, version: manifestVersion, released_at: '2026-12-01T00:00:00Z',
              installer: { url: 'https://example.test/install.sh', sha256: 'c'.repeat(64) },
              systems: [{ id: 'ubuntu', version_id: '24.04', name: 'Ubuntu 24.04 LTS' }], architectures: ['x86_64'],
              min_memory_mb: 1900, min_disk_free_mb: 15000, base_packages: {}, hosting_agents: [], allowed_services: [],
              allowed_listen_ports: [22], allowed_users: [], allowed_cron_files: [], forbidden: {},
            }),
          },
    }),
  };
}

describe('AC-pdvb-21 GET /status', () => {
  it('right after the install: no history, change 0, mean = memory now, owner and version', async () => {
    const status = await buildPlayDesktopStatus(
      { prisma: fakePrisma({ owner: 'usr_42', apps: [] }), playDesktop: playDesktop(null) },
      { PLAY_RELEASE_VERSION: '1.5.0' },
    );
    expect(status).toEqual({
      version: '1.5.0',
      update: null,
      owner_user_id: 'usr_42',
      disk: { used_mb: 4200, total_mb: 40000, change_7d_mb: 0 },
      memory: { used_mb: 900, total_mb: 1963, avg_7d_mb: 900 },
      apps_running: 0,
      apps_total: 0,
    });
  });

  it('offers the newer version of the manifest and counts running and total apps', async () => {
    const status = await buildPlayDesktopStatus(
      { prisma: fakePrisma({ owner: 'usr_42', apps: [{ status: 'running' }, { status: 'stopped' }, { status: 'running' }] }), playDesktop: playDesktop('1.6.0') },
      { PLAY_RELEASE_VERSION: '1.5.0' },
    );
    expect(status.update).toEqual({ version: '1.6.0' });
    expect(status.apps_running).toBe(2);
    expect(status.apps_total).toBe(3);
  });

  it('uses 2 days of history when that is all there is', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'status-')), 'history.json');
    const now = Date.now();
    writeFileSync(file, JSON.stringify({ samples: [
      { at: new Date(now - 2 * 86_400_000).toISOString(), disk_used_mb: 4000, memory_used_mb: 700 },
      { at: new Date(now - 86_400_000).toISOString(), disk_used_mb: 4100, memory_used_mb: 800 },
    ] }));
    const status = await buildPlayDesktopStatus(
      { prisma: fakePrisma({ owner: 'usr_42', apps: [] }), playDesktop: playDesktop(null, file) },
      { PLAY_RELEASE_VERSION: '1.5.0' },
    );
    expect(status.disk.change_7d_mb).toBe(200);
    expect(status.memory.avg_7d_mb).toBe(800);
  });

  it('goes through the real Play API and core client with schema, behind the credential', async () => {
    const credential = 'a1b2'.repeat(16);
    const file = join(mkdtempSync(join(tmpdir(), 'cred-')), 'credential.sha256');
    writeFileSync(file, createHash('sha256').update(credential).digest('hex'));
    const services = { prisma: fakePrisma({ owner: 'usr_42', apps: [] }), playDesktop: playDesktop(null) };
    const seen: { url: string; auth: string | null }[] = [];
    const coreFetch = (async (url: string, init?: RequestInit) => {
      seen.push({ url, auth: new Headers(init?.headers).get('x-internal-auth') });
      const data = await buildPlayDesktopStatus(services, { PLAY_RELEASE_VERSION: '1.5.0' });
      return new Response(JSON.stringify({ result: { data } }), { status: 200 });
    }) as typeof fetch;
    const api = await buildPlayApi({
      core: new HttpPlayCoreClient({ baseUrl: 'http://127.0.0.1:5181', sharedSecret: 'core-secret', fetch: coreFetch }),
      credential: new PlayCredentialVerifier(file),
      logger: false,
      stateDir: mkdtempSync(join(tmpdir(), 'play-api-state-')),
    });
    try {
      const response = await api.inject({ method: 'GET', url: `${PLAY_API_PREFIX}/status`, headers: { authorization: `Bearer ${credential}` } });
      expect(response.statusCode).toBe(200);
      const read = readContractDocument(playStatusResponseSchema, response.json());
      expect(read).toMatchObject({ ok: true, value: { schema: 1, owner_user_id: 'usr_42', version: '1.5.0' } });
      expect(seen).toEqual([{ url: 'http://127.0.0.1:5181/trpc/playDesktop.status', auth: 'core-secret' }]);
    } finally {
      await api.close();
    }
  });
});
