import { describe, expect, it } from 'vitest';

import { DISK_FULL_PERCENT, REDIS_NEAR_CAP_PERCENT, serverSignals } from '../../src/db-servers/server-signals.js';
import type { ServerRowView } from '../../src/db-servers/server-status.js';

// bancos-gerenciados (CAP-bgr-sinais, BR-bgr-16, AC-bgr-25) — what makes
// Serviços open with "Pede atenção", at its limits: a server that is down
// (with the apps left without their database), a Redis at 90 % of its cap or
// more (the queue's keys only for the queue), a data disk at 85 % or more; and
// nothing else. `server-status.test.ts` reaches the same signals through the
// rows the reader builds.

const MB = 1024 * 1024;

function row(overrides: Partial<ServerRowView>): ServerRowView {
  return { key: 'postgresql', engine: 'postgresql', packageEngine: null, state: 'running', version: '14.13', usage: null, reason: null, apps: [], job: null, actions: [], ...overrides };
}

const redis = (key: 'redis-cache' | 'redis-queue', usedMb: number, state: ServerRowView['state'] = 'running') =>
  row({ key, engine: 'redis', state, usage: { memoryUsedBytes: usedMb * MB, maxmemoryBytes: 256 * MB } });

describe('serverSignals — BR-bgr-16, AC-bgr-25', () => {
  it('the thresholds are the rule\'s: Redis at 90 %, the disk at 85 %', () => {
    expect(REDIS_NEAR_CAP_PERCENT).toBe(90);
    expect(DISK_FULL_PERCENT).toBe(85);
  });

  it('AC-bgr-25: a server down names the apps without their database, with "Reiniciar" and "Ver log"', () => {
    expect(serverSignals([row({ state: 'stopped', apps: ['agenda-clinica', 'loja'] })])).toEqual([
      { kind: 'server_down', target: 'postgresql', apps: ['agenda-clinica', 'loja'], actions: ['restart', 'logs'] },
    ]);
  });

  it('AC-bgr-25: a Redis from 90 % of its cap — the queue offers its keys, the cache only its detail; 89 % says nothing', () => {
    expect(serverSignals([redis('redis-queue', 230)])).toEqual([{ kind: 'redis_near_cap', target: 'redis-queue', percent: 90, actions: ['queue_keys', 'detail'] }]);
    expect(serverSignals([redis('redis-cache', 250)])).toEqual([{ kind: 'redis_near_cap', target: 'redis-cache', percent: 98, actions: ['detail'] }]);
    expect(serverSignals([redis('redis-queue', 228)])).toEqual([]);
  });

  it('a stopped Redis is down, not near its cap; a Redis without a cap is never near it', () => {
    expect(serverSignals([redis('redis-queue', 250, 'stopped')]).map((signal) => signal.kind)).toEqual(['server_down']);
    expect(serverSignals([row({ key: 'redis-cache', engine: 'redis', usage: { memoryUsedBytes: 900 * MB, maxmemoryBytes: 0 } })])).toEqual([]);
  });

  it('AC-bgr-25: a data disk from 85 %, for any server — the panel\'s too; 84 % says nothing', () => {
    expect(serverSignals([row({ key: 'panel', engine: 'mariadb', state: 'panel', usage: { diskPercent: 85 } })])).toEqual([{ kind: 'disk_full', target: 'panel', percent: 85, actions: ['detail'] }]);
    expect(serverSignals([row({ usage: { diskPercent: 84 } })])).toEqual([]);
  });

  it('AC-bgr-25: several at once, in the order of the rows; nothing to say, no block', () => {
    const signals = serverSignals([row({ state: 'stopped', apps: ['a'] }), redis('redis-queue', 240), row({ key: 'panel', engine: 'mariadb', state: 'panel', usage: { diskPercent: 92 } })]);
    expect(signals.map((signal) => `${signal.kind}:${signal.target}`)).toEqual(['server_down:postgresql', 'redis_near_cap:redis-queue', 'disk_full:panel']);
    expect(serverSignals([row({}), redis('redis-cache', 10), row({ key: 'mysql', engine: 'mysql', state: 'not_applicable' })])).toEqual([]);
  });
});
