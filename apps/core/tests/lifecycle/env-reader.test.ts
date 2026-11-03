import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { parseEnv, readEnvFile, isSecretKey, serializeEnv } from '../../src/lifecycle/index.js';

describe('parseEnv', () => {
  it('parses KEY=value lines and preserves first-seen order', () => {
    const result = parseEnv('FOO=bar\nBAZ=qux\nFOO=overwritten\n');
    expect(result.values).toEqual({ FOO: 'overwritten', BAZ: 'qux' });
    expect(result.order).toEqual(['FOO', 'BAZ']);
  });

  it('skips comments, blank lines, and unparseable lines', () => {
    const result = parseEnv(['# header', '', 'KEY=ok', 'not a kv', 'KEY2=ok2'].join('\n'));
    expect(result.values).toEqual({ KEY: 'ok', KEY2: 'ok2' });
    expect(result.order).toEqual(['KEY', 'KEY2']);
  });

  it('handles double-quoted values with \\n / \\" escapes', () => {
    const result = parseEnv('K="line1\\nline2"\nQ="with \\"quote\\""\n');
    expect(result.values).toEqual({ K: 'line1\nline2', Q: 'with "quote"' });
  });

  it('handles single-quoted values verbatim', () => {
    const result = parseEnv(`K='no $escape \\n here'\n`);
    expect(result.values.K).toBe('no $escape \\n here');
  });

  it('strips inline # comments from unquoted values but keeps them in quoted ones', () => {
    const result = parseEnv('A=hello # tail\nB="kept # hash"\n');
    expect(result.values).toEqual({ A: 'hello', B: 'kept # hash' });
  });

  it('round-trips with serializeEnv', () => {
    const original = {
      PORT: '3300',
      DATABASE_URL: 'postgres://u:p@h/d',
      JWT_SECRET: 'with spaces & "quote"',
      EMPTY: '',
    };
    const body = serializeEnv(original);
    const parsed = parseEnv(body);
    expect(parsed.values).toEqual(original);
  });

  it('rejects keys that are not [A-Za-z_][A-Za-z0-9_]*', () => {
    const result = parseEnv('1BAD=x\nGOOD=y\nbad-key=z\n');
    expect(result.values).toEqual({ GOOD: 'y' });
    expect(result.order).toEqual(['GOOD']);
  });

  it('tolerates leading "export " prefix', () => {
    const result = parseEnv('export FOO=bar\n');
    expect(result.values).toEqual({ FOO: 'bar' });
  });
});

describe('readEnvFile', () => {
  it('returns null when the file is missing', async () => {
    const root = mkdtempSync(join(tmpdir(), 'env-reader-'));
    const parsed = await readEnvFile(join(root, 'missing.env'));
    expect(parsed).toBeNull();
  });

  it('reads + parses an existing file', async () => {
    const root = mkdtempSync(join(tmpdir(), 'env-reader-'));
    const path = join(root, '.env');
    writeFileSync(path, 'PORT=3300\nDATABASE_URL=postgres://u:p@h/d\n', 'utf8');
    const parsed = await readEnvFile(path);
    expect(parsed).not.toBeNull();
    expect(parsed!.values).toEqual({
      PORT: '3300',
      DATABASE_URL: 'postgres://u:p@h/d',
    });
  });
});

describe('isSecretKey', () => {
  it('flags common sensitive suffixes', () => {
    expect(isSecretKey('JWT_SECRET')).toBe(true);
    expect(isSecretKey('STRIPE_API_KEY')).toBe(true);
    expect(isSecretKey('DATABASE_PASSWORD')).toBe(true);
    expect(isSecretKey('GITHUB_TOKEN')).toBe(true);
    expect(isSecretKey('SESSION_COOKIE_NAME')).toBe(true);
  });

  it('does not flag structural / cosmetic keys', () => {
    expect(isSecretKey('NODE_ENV')).toBe(false);
    expect(isSecretKey('LOG_LEVEL')).toBe(false);
    expect(isSecretKey('PORT')).toBe(false);
  });

  it('AC-bda-15: a database URL carries the password, so the editor masks it', () => {
    expect(isSecretKey('DATABASE_URL')).toBe(true);
    expect(isSecretKey('SHADOW_DATABASE_URL')).toBe(true);
    expect(isSecretKey('database_url')).toBe(true);
  });

  it('is case-insensitive', () => {
    expect(isSecretKey('jwt_secret')).toBe(true);
    expect(isSecretKey('Stripe_Token')).toBe(true);
  });
});

describe('isSecretKey — the app Redis (bancos-gerenciados, AC-bgr-30)', () => {
  it('AC-bgr-30: the three Redis URLs are masked, the key prefix stays visible', async () => {
    const { isSecretKey } = await import('../../src/lifecycle/runners/env-reader.js');
    for (const key of ['REDIS_URL', 'PROJECT_CACHE_REDIS_URL', 'PROJECT_QUEUE_REDIS_URL']) expect(isSecretKey(key), key).toBe(true);
    expect(isSecretKey('PROJECT_REDIS_KEY_PREFIX')).toBe(false);
  });
});
