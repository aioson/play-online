import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { EngineAppState } from '../../src/lifecycle/ports.js';
import { AppsView } from '../../src/play-channel/apps-view.js';

// CAP-pdvb-tunnel-api (AC-pdvb-24, RULE-pdvb-03) — an app that prints its own
// secrets: the database URL, the Redis password, an API key of its `.env`.
// None of them leaves through GET /apps/{id}/log.

const DB = 'postgresql://loja:db-pass-AAAA@aioson-app-loja-db:5432/loja';
const REDIS = 'redis-pass-BBBB';
const KEY = 'sk_live_CCCCCCCC';

function view(state: EngineAppState = 'running') {
  const root = mkdtempSync(join(tmpdir(), 'redact-'));
  mkdirSync(join(root, 'apps', 'loja'), { recursive: true });
  writeFileSync(join(root, 'apps', 'loja', '.env'), `DATABASE_URL=${DB}\nREDIS_PASSWORD=${REDIS}\nSTRIPE_SECRET_KEY=${KEY}\nSITE_NAME=Loja\n`);
  const app = { id: 1n, slug: 'loja', status: 'running', installSource: 'play', projectKey: 'draft:x', projectLabel: 'loja', manifestSnapshot: { name: 'Loja' }, domains: [], appDatabase: null, appRedis: null };
  const prisma = { app: { findUnique: async () => app, findMany: async () => [app] } };
  const engine = {
    state: async () => state,
    logs: async () => [`connecting to ${DB}`, `redis auth ${REDIS}`, `stripe ${KEY}`, 'Loja ready'],
  };
  return new AppsView({ prisma: prisma as never, engine: engine as never, installRoot: root, stateDir: join(root, 'state') });
}

describe('AC-pdvb-24 the app log through the API', () => {
  it('AC-pdvb-24 carries no password, URL with password or secret key of the app', async () => {
    const lines = await view().log('loja', 200);
    const text = lines.join('\n');
    for (const secret of ['db-pass-AAAA', REDIS, KEY]) expect(text).not.toContain(secret);
    expect(lines.at(-1)).toBe('Loja ready');
  });

  it('GET /apps of a "Do Play" app carries its key and label, from the engine state', async () => {
    expect(await view('crashed').list()).toEqual([
      { id: 'loja', name: 'Loja', state: 'crashed', address: null, project_key: 'draft:x', project_label: 'loja', databases: [], origin: 'play' },
    ]);
  });
});
