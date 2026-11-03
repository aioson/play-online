// play-vivo Phase 6 (CAP-pv-hosted-heartbeat, AC-pv-07) — `play-hosting
// tenant-list` shows, per tenant, the last heartbeat the operator delivered and
// marks the active ones without a beat for more than five minutes.

import { describe, expect, it } from 'vitest';

import {
  HEARTBEAT_STALE_MS,
  isHeartbeatStale,
  renderTenantTable,
  toTenantListRow,
} from '../src/cli/commands/tenant-list.js';
import type { TenantRecord, TenantStatus } from '../src/tenant-directory.js';

const BASE = 'play.exemplo.com';
const NOW = new Date('2026-10-02T12:00:00Z');

let nextId = 1n;

function tenant(overrides: Partial<TenantRecord> & { slug: string }): TenantRecord {
  const slug = overrides.slug;
  return {
    id: nextId++,
    accountId: `acc-${slug}`,
    accountEmail: `${slug}@exemplo.com`,
    slug,
    status: 'active' as TenantStatus,
    aiosonPlayId: null,
    containerRef: null,
    dbContainerRef: null,
    dataVolume: null,
    dbVolume: null,
    probeTokenHash: null,
    lastError: null,
    lastReconciledAt: null,
    lastHeartbeatAt: null,
    createdAt: new Date('2026-09-01T00:00:00Z'),
    updatedAt: new Date('2026-09-01T00:00:00Z'),
    hosts: [{ hostname: `${slug}.${BASE}`, kind: 'subdomain' }],
    ...overrides,
  };
}

function row(record: TenantRecord) {
  return toTenantListRow(record, { baseDomain: BASE, version: 'v1.0.0', now: NOW });
}

const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe('the heartbeat column of tenant-list (AC-pv-07)', () => {
  it('AC-pv-07: an active tenant beaten a minute ago is fresh, one beaten six minutes ago is stale', () => {
    expect(row(tenant({ slug: 'fresco', lastHeartbeatAt: minutesAgo(1) })).heartbeatStale).toBe(false);
    expect(row(tenant({ slug: 'parado', lastHeartbeatAt: minutesAgo(6) })).heartbeatStale).toBe(true);
  });

  it('AC-pv-07: the line is drawn at five minutes', () => {
    const at = (ms: number) => new Date(NOW.getTime() - ms);
    const base = { status: 'active', createdAt: minutesAgo(60) };
    expect(isHeartbeatStale({ ...base, lastHeartbeatAt: at(HEARTBEAT_STALE_MS) }, NOW)).toBe(false);
    expect(isHeartbeatStale({ ...base, lastHeartbeatAt: at(HEARTBEAT_STALE_MS + 1) }, NOW)).toBe(true);
  });

  it('AC-pv-07: a suspended tenant gets no beat on purpose and is never marked', () => {
    const suspended = tenant({ slug: 'suspenso', status: 'suspended', lastHeartbeatAt: minutesAgo(90) });
    expect(row(suspended).heartbeatStale).toBe(false);
  });

  it('AC-pv-07: an active tenant that never received a beat counts from its creation', () => {
    expect(row(tenant({ slug: 'novo', createdAt: minutesAgo(2) })).heartbeatStale).toBe(false);
    expect(row(tenant({ slug: 'esquecido', createdAt: minutesAgo(30) })).heartbeatStale).toBe(true);
  });

  it('AC-pv-07: the table carries a LAST BEAT column and marks the stale tenant', () => {
    const lines = renderTenantTable([
      row(tenant({ slug: 'fresco', lastHeartbeatAt: new Date('2026-10-02T11:59:10.500Z') })),
      row(tenant({ slug: 'parado', lastHeartbeatAt: new Date('2026-10-02T11:50:00Z') })),
      row(tenant({ slug: 'suspenso', status: 'suspended' })),
    ]);

    expect(lines[0]).toMatch(/LAST BEAT$/);
    const fresh = lines.find((line) => line.startsWith('fresco'))!;
    const stale = lines.find((line) => line.startsWith('parado'))!;
    const suspended = lines.find((line) => line.startsWith('suspenso'))!;
    expect(fresh).toMatch(/2026-10-02T11:59:10Z$/);
    expect(stale).toMatch(/2026-10-02T11:50:00Z \(stale\)$/);
    expect(suspended).toMatch(/-$/);
  });

  it('AC-pv-07: --json carries lastHeartbeatAt and heartbeatStale', () => {
    const payload = JSON.parse(
      JSON.stringify(
        [
          row(tenant({ slug: 'parado', lastHeartbeatAt: new Date('2026-10-02T11:50:00Z') })),
          row(tenant({ slug: 'novo', createdAt: minutesAgo(1) })),
        ],
        (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
      ),
    ) as Record<string, unknown>[];

    expect(payload[0]).toMatchObject({
      slug: 'parado',
      lastHeartbeatAt: '2026-10-02T11:50:00.000Z',
      heartbeatStale: true,
    });
    expect(payload[1]).toMatchObject({ slug: 'novo', lastHeartbeatAt: null, heartbeatStale: false });
  });
});
