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
