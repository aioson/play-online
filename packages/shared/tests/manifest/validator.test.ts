import { describe, expect, it } from 'vitest';

import {
  canInstallOnVps,
  detectSchemaVersion,
  validateManifest,
} from '../../src/manifest/index.js';

const VALID_V1 = { slug: 'demo-app', version: '1.0.0', name: 'Demo App' };

const VALID_V2 = {
  slug: 'demo-app',
  version: '1.0.0',
  name: 'Demo App',
  manifest_schema_version: '2.0',
  targets: ['desktop', 'vps'],
};

describe('detectSchemaVersion', () => {
  it('returns "1.0" when manifest_schema_version is absent', () => {
    expect(detectSchemaVersion(VALID_V1)).toBe('1.0');
  });

  it('returns "2.0" when explicitly set', () => {
    expect(detectSchemaVersion(VALID_V2)).toBe('2.0');
  });

  it('returns the literal value for unknown versions', () => {
    expect(detectSchemaVersion({ manifest_schema_version: '3.0' })).toBe('3.0');
  });
});

describe('validateManifest — v1.0', () => {
  it('accepts valid v1 manifest', () => {
    const result = validateManifest(VALID_V1);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.version).toBe('1.0');
    expect(result.data.slug).toBe('demo-app');
  });

  it('accepts v1 manifest as JSON string', () => {
    const result = validateManifest(JSON.stringify(VALID_V1));
    expect(result.ok).toBe(true);
  });

  it('rejects manifest with missing slug', () => {
    const result = validateManifest({ version: '1.0.0', name: 'No Slug' });
    expect(result.ok).toBe(false);
  });

  it('preserves unknown fields via passthrough', () => {
    const result = validateManifest({ ...VALID_V1, custom_field: 'preserved' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.custom_field).toBe('preserved');
  });
});

describe('validateManifest — v2.0', () => {
  it('accepts valid v2 manifest', () => {
    const result = validateManifest(VALID_V2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.version).toBe('2.0');
  });

  it('rejects unsupported version "3.0"', () => {
    const result = validateManifest({
      ...VALID_V2,
      manifest_schema_version: '3.0',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]).toContain('not supported');
  });

  it('applies defaults for optional v2 fields', () => {
    const result = validateManifest({
      slug: 'demo-app',
      version: '1.0.0',
      name: 'Demo',
      manifest_schema_version: '2.0',
      targets: ['vps'],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.vps_partial).toBe(false);
    expect(result.data.requires_auth_embedded).toBe(false);
    expect(result.data.processes).toBe(1);
  });
});

describe('AC-pdvb-35 data folder declarations', () => {
  it.each(['2.0', '2.1'])('accepts optional data_dirs on schema %s and normalizes relative paths', (version) => {
    const result = validateManifest({ ...VALID_V2, manifest_schema_version: version, data_dirs: ['./data/', 'uploads\\media'] });
    expect(result).toMatchObject({ ok: true, data: { data_dirs: ['data', 'uploads/media'] } });
    expect(validateManifest({ ...VALID_V2, manifest_schema_version: version, data_dirs: ['../outside'] })).toMatchObject({ ok: false });
  });
});

describe('cross-field validation (BR-ME-03/04/05)', () => {
  it('BR-ME-03: rejects vps + requires_services + !requires_auth_embedded', () => {
    const result = validateManifest({
      ...VALID_V2,
      targets: ['vps'],
      requires_services: ['redis'],
      requires_auth_embedded: false,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]).toContain('requires_services');
  });

  it('BR-ME-04: rejects requires_auth_embedded without vps target', () => {
    const result = validateManifest({
      ...VALID_V2,
      targets: ['desktop'],
      requires_auth_embedded: true,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]).toContain('requires_auth_embedded');
  });

  it('BR-ME-05: rejects vps_partial without vps_partial_notes', () => {
    const result = validateManifest({
      ...VALID_V2,
      targets: ['vps'],
      vps_partial: true,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]).toContain('vps_partial_notes');
  });

  it('BR-ME-05: accepts vps_partial with notes', () => {
    const result = validateManifest({
      ...VALID_V2,
      targets: ['vps'],
      vps_partial: true,
      vps_partial_notes: 'YouTube embeds do not work online due to origin policy.',
    });
    expect(result.ok).toBe(true);
  });

  it('BR-ME-03: accepts vps + requires_services + requires_auth_embedded', () => {
    const result = validateManifest({
      ...VALID_V2,
      targets: ['vps'],
      requires_services: ['redis'],
      requires_auth_embedded: true,
    });
    expect(result.ok).toBe(true);
  });
});

describe('canInstallOnVps', () => {
  it('BR-ME-02: rejects v1 manifest with clear message', () => {
    const result = canInstallOnVps(VALID_V1);
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('desktop apenas');
  });

  it('rejects v2 without vps in targets', () => {
    const result = canInstallOnVps({ ...VALID_V2, targets: ['desktop'] });
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('targets');
  });

  it('accepts v2 with vps in targets', () => {
    const result = canInstallOnVps(VALID_V2);
    expect(result.allowed).toBe(true);
  });

  it('rejects invalid manifest', () => {
    const result = canInstallOnVps({ version: '1.0.0' });
    expect(result.allowed).toBe(false);
  });
});

describe('validateManifest — v2.1 (AC-pv-24)', () => {
  const VALID_V21 = { ...VALID_V2, manifest_schema_version: '2.1', targets: ['vps'] };

  it('detects "2.1"', () => {
    expect(detectSchemaVersion(VALID_V21)).toBe('2.1');
  });

  it('accepts "2.1" with schedules, queues and workers and returns the version read', () => {
    const result = validateManifest({
      ...VALID_V21,
      schedules: [{ name: 'tick', route: '/api/tick', every: '1m' }],
      workers: [{ name: 'mailer', command: 'node mailer.mjs' }],
      queues: [{ name: 'outbox', consumer: 'worker:mailer' }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.version).toBe('2.1');
    expect(result.declarations.schedules).toHaveLength(1);
    expect(result.declarations.workers).toHaveLength(1);
    expect(result.declarations.queues).toHaveLength(1);
    expect(result.data.vps_partial).toBe(false);
  });

  it('accepts "2.1" without declarations and keeps the v2 cross-field rules', () => {
    expect(validateManifest(VALID_V21).ok).toBe(true);
    const result = validateManifest({ ...VALID_V21, vps_partial: true });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]).toContain('vps_partial_notes');
  });

  it('allows a "2.1" manifest on the VPS', () => {
    expect(canInstallOnVps(VALID_V21)).toEqual({ allowed: true });
  });

  it('refuses an invalid "2.1" declaration naming the field (AC-pv-25)', () => {
    const result = validateManifest({
      ...VALID_V21,
      schedules: [
        { name: 'tick', route: '/a', every: '1m' },
        { name: 'tick', route: '/b', every: '1m' },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(['schedules[1].name: duplicate name "tick"']);
  });
});

describe('validateManifest — "2.0" stays as today (RULE-pv-09)', () => {
  it('a 2.0 manifest without declarations validates with empty declarations', () => {
    const result = validateManifest(VALID_V2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.version).toBe('2.0');
    expect(result.declarations).toEqual({ schedules: [], workers: [], queues: [] });
  });

  it('a 2.0 runtime.worker is recognized as the worker "worker"', () => {
    const result = validateManifest({ ...VALID_V2, runtime: { worker: 'node worker.mjs' } });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.declarations.workers.map((w) => [w.name, w.command])).toEqual([
      ['worker', 'node worker.mjs'],
    ]);
  });

  it('a 2.0 manifest carrying schedules is refused naming the field and the version', () => {
    const result = validateManifest({ ...VALID_V2, schedules: [] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      'schedules: requires manifest_schema_version "2.1" (manifest declares "2.0")',
    ]);
  });
});
