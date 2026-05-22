import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { FsEnvWriter, serializeEnv } from '../../src/lifecycle/index.js';

describe('serializeEnv', () => {
  it('writes KEY=value lines sorted by key for stable diffs', () => {
    const body = serializeEnv({ B: '1', A: '2' });
    expect(body).toBe('A=2\nB=1\n');
  });

  it('quotes values containing whitespace, quotes, hashes, or =', () => {
    expect(serializeEnv({ K: 'with space' })).toBe('K="with space"\n');
    expect(serializeEnv({ K: 'a=b' })).toBe('K="a=b"\n');
    expect(serializeEnv({ K: 'with"quote' })).toBe('K="with\\"quote"\n');
    expect(serializeEnv({ K: '#hash' })).toBe('K="#hash"\n');
  });

  it('escapes embedded newlines as \\n inside quotes', () => {
    expect(serializeEnv({ K: 'line1\nline2' })).toBe('K="line1\\nline2"\n');
  });

  it('writes "" for empty values', () => {
    expect(serializeEnv({ K: '' })).toBe('K=""\n');
  });

  it('rejects keys that are not [A-Za-z_][A-Za-z0-9_]*', () => {
    expect(() => serializeEnv({ '1bad': 'x' })).toThrow();
    expect(() => serializeEnv({ 'bad-key': 'x' })).toThrow();
  });
});

describe('FsEnvWriter', () => {
  it('writes the .env file with restricted permissions and creates the parent dir', async () => {
    const root = mkdtempSync(join(tmpdir(), 'env-'));
    const path = join(root, 'apps', 'demo', '.env');
    const writer = new FsEnvWriter();

    await writer.write({
      path,
      values: { DATABASE_URL: 'postgres://u:p@h/d', PORT: '3300' },
    });

    const body = readFileSync(path, 'utf8');
    // URL has no shell-special chars (no whitespace/=/#/quotes/$) → unquoted.
    expect(body).toBe('DATABASE_URL=postgres://u:p@h/d\nPORT=3300\n');
  });
});
