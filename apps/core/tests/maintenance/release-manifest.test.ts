import { describe, expect, it } from 'vitest';

import { compareVersions, ReleaseManifestReader, type ManifestFetch } from '../../src/maintenance/release-manifest.js';

// Contract change 10: `update.version` comes from the manifest the Play Online
// consults; a manifest with a `schema` this core does not know is refused
// (RULE-pdvb-20, AC-pdvb-41) and reads as no update.

function manifest(version: string, schema: unknown = 1) {
  return {
    schema,
    version,
    released_at: '2026-12-01T00:00:00Z',
    installer: { url: `https://example.test/v${version}/install.sh`, sha256: 'b'.repeat(64) },
    systems: [{ id: 'ubuntu', version_id: '24.04', name: 'Ubuntu 24.04 LTS' }],
    architectures: ['x86_64'],
    min_memory_mb: 1900,
    min_disk_free_mb: 15000,
    base_packages: {},
    hosting_agents: [],
    allowed_services: [],
    allowed_listen_ports: [22],
    allowed_users: [],
    allowed_cron_files: [],
    forbidden: {},
  };
}

function serving(body: unknown, status = 200): { fetch: ManifestFetch; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    fetch: async (url) => {
      calls.push(url);
      return { ok: status < 400, status, json: async () => body };
    },
  };
}

describe('the release manifest behind update', () => {
  it('offers the newer version of the manifest', async () => {
    const reader = new ReleaseManifestReader({ fetch: serving(manifest('1.6.0')).fetch });
    expect(await reader.updateFor('1.5.0')).toEqual({ version: '1.6.0' });
  });

  it('offers nothing when the running version is current or newer', async () => {
    const reader = new ReleaseManifestReader({ fetch: serving(manifest('1.5.0')).fetch });
    expect(await reader.updateFor('1.5.0')).toBeNull();
    expect(await reader.updateFor('v1.6.0')).toBeNull();
  });

  it('AC-pdvb-41 refuses a manifest with an unknown schema and says why', async () => {
    const refused: string[] = [];
    const reader = new ReleaseManifestReader({ fetch: serving(manifest('9.0.0', 2)).fetch, onRefused: (reason) => refused.push(reason) });
    expect(await reader.updateFor('1.5.0')).toBeNull();
    expect(refused[0]).toMatch(/schema 2/);
  });

  it('reads an unreachable or failing manifest as no update', async () => {
    const down = new ReleaseManifestReader({
      fetch: async () => {
        throw new Error('ENOTFOUND');
      },
    });
    expect(await down.updateFor('1.5.0')).toBeNull();
    const failing = new ReleaseManifestReader({ fetch: serving({}, 404).fetch });
    expect(await failing.updateFor('1.5.0')).toBeNull();
  });

  it('keeps the last read for an hour instead of asking GitHub on every status', async () => {
    let now = 0;
    const source = serving(manifest('1.6.0'));
    const reader = new ReleaseManifestReader({ fetch: source.fetch, now: () => now, url: 'https://example.test/m.json' });
    await reader.updateFor('1.5.0');
    now = 59 * 60 * 1000;
    await reader.updateFor('1.5.0');
    expect(source.calls).toHaveLength(1);
    now = 61 * 60 * 1000;
    await reader.updateFor('1.5.0');
    expect(source.calls).toEqual(['https://example.test/m.json', 'https://example.test/m.json']);
  });

  it('orders versions semantically and never counts a version that is not x.y.z as newer', () => {
    expect(compareVersions('1.5.0', '1.5.0-rc.2')).toBeGreaterThan(0);
    expect(compareVersions('1.5.0-rc.10', '1.5.0-rc.2')).toBeGreaterThan(0);
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('2.0.0', '0.0.0-dev')).toBeGreaterThan(0);
    expect(compareVersions('2.0.0', 'main')).toBe(0);
  });
});
