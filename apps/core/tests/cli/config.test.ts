import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { loadCliConfig } from '../../src/cli/config.js';

const ORIG_ENV = { ...process.env };

describe('loadCliConfig', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'cfg-'));
    // Wipe variables the loader looks at so process.env doesn't bleed in.
    delete process.env.INTERNAL_API_SECRET;
    delete process.env.DATABASE_URL;
    delete process.env.DATABASE_PROVIDER;
    delete process.env.AIOSON_PLAY_ONLINE_ROOT;
  });

  afterEach(() => {
    process.env = { ...ORIG_ENV };
  });

  it('reads INTERNAL_API_SECRET + DATABASE_URL from the .env file', () => {
    writeFileSync(
      join(root, '.env'),
      [
        'INTERNAL_API_SECRET=secret-32-bytes',
        'DATABASE_URL=mysql://u:p@127.0.0.1:3306/db',
      ].join('\n'),
    );

    const cfg = loadCliConfig({ root });
    expect(cfg.installRoot).toBe(root);
    expect(cfg.internalApiSecret).toBe('secret-32-bytes');
    expect(cfg.databaseUrl).toBe('mysql://u:p@127.0.0.1:3306/db');
    expect(cfg.databaseProvider).toBe('mysql');
  });

  it('infers postgresql provider from URL scheme', () => {
    writeFileSync(
      join(root, '.env'),
      [
        'INTERNAL_API_SECRET=x',
        'DATABASE_URL=postgresql://u:p@h/db',
      ].join('\n'),
    );
    expect(loadCliConfig({ root }).databaseProvider).toBe('postgresql');
  });

  it('honors explicit DATABASE_PROVIDER override', () => {
    writeFileSync(
      join(root, '.env'),
      [
        'INTERNAL_API_SECRET=x',
        'DATABASE_URL=mysql://x',
        'DATABASE_PROVIDER=postgresql',
      ].join('\n'),
    );
    expect(loadCliConfig({ root }).databaseProvider).toBe('postgresql');
  });

  it('throws when INTERNAL_API_SECRET is missing', () => {
    writeFileSync(join(root, '.env'), 'DATABASE_URL=mysql://x\n');
    expect(() => loadCliConfig({ root })).toThrow(/INTERNAL_API_SECRET/);
  });

  it('process.env overrides .env file values', () => {
    writeFileSync(
      join(root, '.env'),
      'INTERNAL_API_SECRET=file-secret\nDATABASE_URL=mysql://file\n',
    );
    process.env.INTERNAL_API_SECRET = 'env-secret';
    const cfg = loadCliConfig({ root });
    expect(cfg.internalApiSecret).toBe('env-secret');
  });

  it('strips matching outer quotes', () => {
    writeFileSync(
      join(root, '.env'),
      [
        'INTERNAL_API_SECRET="quoted secret"',
        'DATABASE_URL=mysql://x',
      ].join('\n'),
    );
    expect(loadCliConfig({ root }).internalApiSecret).toBe('quoted secret');
  });
});
