import { describe, expect, it } from 'vitest';

import { parseManifest, ManifestError } from '../../src/lifecycle/manifest.js';

const valid = {
  slug: 'demo',
  version: '1.0.0',
  extra_field_kept: { nested: true },
};

describe('parseManifest', () => {
  it('accepts a valid manifest object and preserves the raw snapshot', () => {
    const result = parseManifest(valid);
    expect(result.parsed.slug).toBe('demo');
    expect(result.parsed.version).toBe('1.0.0');
    expect(result.schemaVersion).toBe('1.0');
    // snapshot preserves unknown fields verbatim — they round-trip into apps.manifest_snapshot
    expect(result.snapshot).toEqual(valid);
  });

  it('accepts a JSON string', () => {
    const result = parseManifest(JSON.stringify(valid));
    expect(result.parsed.slug).toBe('demo');
  });

  it('honors manifest_schema_version when set', () => {
    const result = parseManifest({ ...valid, manifest_schema_version: '2.0' });
    expect(result.schemaVersion).toBe('2.0');
  });

  it('rejects malformed JSON', () => {
    expect(() => parseManifest('{ not json')).toThrowError(ManifestError);
  });

  it('rejects manifest without slug', () => {
    expect(() => parseManifest({ version: '1.0.0' })).toThrowError(ManifestError);
  });

  it('rejects slug with uppercase or invalid chars', () => {
    expect(() => parseManifest({ slug: 'Demo', version: '1.0.0' })).toThrowError(ManifestError);
    expect(() => parseManifest({ slug: 'demo!', version: '1.0.0' })).toThrowError(ManifestError);
  });

  it('rejects manifest without version', () => {
    expect(() => parseManifest({ slug: 'demo' })).toThrowError(ManifestError);
  });
});

describe('parseManifest — background declarations (play-vivo)', () => {
  const v21 = {
    slug: 'bg-probe',
    version: '0.1.0',
    name: 'Background probe',
    manifest_schema_version: '2.1',
    targets: ['vps'],
  };

  it('AC-pv-24: returns the validated declarations of a 2.1 manifest', () => {
    const result = parseManifest({
      ...v21,
      schedules: [
        { name: 'tick', route: '/api/cron/tick', every: '1m' },
        { name: 'falha', route: '/api/cron/falha', cron: '*/5 * * * *', timezone: 'UTC' },
      ],
    });
    expect(result.schemaVersion).toBe('2.1');
    expect(result.declarations.schedules.map((s) => [s.name, s.cron, s.timezone, s.method])).toEqual([
      ['tick', '* * * * *', 'America/Sao_Paulo', 'POST'],
      ['falha', '*/5 * * * *', 'UTC', 'POST'],
    ]);
    expect(result.declarations.workers).toEqual([]);
    expect(result.declarations.queues).toEqual([]);
    // snapshot stays verbatim for apps.manifest_snapshot
    expect(result.snapshot.schedules).toEqual([
      { name: 'tick', route: '/api/cron/tick', every: '1m' },
      { name: 'falha', route: '/api/cron/falha', cron: '*/5 * * * *', timezone: 'UTC' },
    ]);
  });

  it('AC-pv-25: refuses an invalid declaration naming the field', () => {
    let caught: unknown;
    try {
      parseManifest({ ...v21, schedules: [{ name: 'tick', route: 'api/tick', every: '1m' }] });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ManifestError);
    const err = caught as ManifestError;
    expect(err.message).toContain('schedules[0].route: must start with "/"');
    expect(err.issues).toEqual(['schedules[0].route: must start with "/"']);
  });

  it('AC-pv-25: refuses an invalid expression, a repeated name and a missing consumer', () => {
    expect(() =>
      parseManifest({ ...v21, schedules: [{ name: 'tick', route: '/t', cron: 'not a cron' }] }),
    ).toThrowError(/schedules\[0\]\.cron/);
    expect(() =>
      parseManifest({
        ...v21,
        schedules: [
          { name: 'tick', route: '/a', every: '1m' },
          { name: 'tick', route: '/b', every: '1m' },
        ],
      }),
    ).toThrowError(/schedules\[1\]\.name: duplicate name "tick"/);
    expect(() =>
      parseManifest({ ...v21, queues: [{ name: 'outbox', consumer: 'worker:ghost' }] }),
    ).toThrowError(/queues\[0\]\.consumer: worker "ghost" is not declared/);
  });

  it('AC-pv-25: refuses declaration fields in a 2.0 manifest naming the field and the version', () => {
    expect(() =>
      parseManifest({
        ...valid,
        manifest_schema_version: '2.0',
        schedules: [{ name: 'tick', route: '/t', every: '1m' }],
      }),
    ).toThrowError(/schedules: requires manifest_schema_version "2.1" \(manifest declares "2.0"\)/);
  });

  it('AC-pv-24: a 2.0 manifest without declarations parses as today with empty declarations', () => {
    const result = parseManifest({ ...valid, manifest_schema_version: '2.0' });
    expect(result.schemaVersion).toBe('2.0');
    expect(result.declarations).toEqual({ schedules: [], workers: [], queues: [] });
  });

  it('AC-pv-24: the runtime.worker of a 2.0 manifest stays recognized', () => {
    const result = parseManifest({
      slug: 'atendimento',
      version: '1.4.0',
      name: 'Atendimento',
      manifest_schema_version: '2.0',
      targets: ['vps'],
      runtime: { worker: 'node worker/whatsapp.mjs' },
    });
    expect(result.declarations.workers).toEqual([
      { name: 'worker', command: 'node worker/whatsapp.mjs', memory: '256M', source: 'runtime.worker' },
    ]);
  });
});
