import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  AppSecretReader,
  BACKGROUND_API_PATH,
  backgroundApiUrl,
  backgroundEnvEntries,
  backgroundSecretSlug,
  generateBackgroundSecret,
  PLAY_BACKGROUND_SECRET,
  PLAY_BACKGROUND_URL,
  secretsEqual,
} from '../../src/background/app-secret.js';

// Background secret of an app (CAP-pv-app-schedules, RULE-pv-13, AC-pv-27,
// AC-pv-46): format, read from the app's real `.env` with the mtime cache,
// constant-time verification and isolation between apps.

describe('generateBackgroundSecret', () => {
  it('produces pbs1.<slug>.<32 bytes base64url>', () => {
    const secret = generateBackgroundSecret('bg-probe');
    expect(secret).toMatch(/^pbs1\.bg-probe\.[A-Za-z0-9_-]{43}$/);
    expect(backgroundSecretSlug(secret)).toBe('bg-probe');
  });

  it('is random per call', () => {
    expect(generateBackgroundSecret('a')).not.toBe(generateBackgroundSecret('a'));
  });

  it('refuses a slug that could break the format', () => {
    expect(() => generateBackgroundSecret('a.b')).toThrow(/invalid app slug/);
    expect(() => generateBackgroundSecret('')).toThrow(/invalid app slug/);
  });

  it('builds the env entries with the local API url', () => {
    const entries = backgroundEnvEntries('bg-probe', 5181, 'pbs1.bg-probe.x');
    expect(entries).toEqual({
      [PLAY_BACKGROUND_SECRET]: 'pbs1.bg-probe.x',
      [PLAY_BACKGROUND_URL]: `http://127.0.0.1:5181${BACKGROUND_API_PATH}`,
    });
    expect(backgroundApiUrl(5181)).toBe('http://127.0.0.1:5181/background/v1');
    expect(() => backgroundApiUrl(0)).toThrow();
  });
});

describe('backgroundSecretSlug', () => {
  it('returns null for anything that is not a well-formed secret', () => {
    expect(backgroundSecretSlug(undefined)).toBeNull();
    expect(backgroundSecretSlug('')).toBeNull();
    expect(backgroundSecretSlug('pbs1.bg-probe.short')).toBeNull();
    expect(backgroundSecretSlug(`pbs2.bg-probe.${'a'.repeat(43)}`)).toBeNull();
    expect(backgroundSecretSlug(`Bearer pbs1.bg-probe.${'a'.repeat(43)}`)).toBeNull();
  });
});

describe('secretsEqual', () => {
  it('compares exactly, including length', () => {
    expect(secretsEqual('abc', 'abc')).toBe(true);
    expect(secretsEqual('abc', 'abd')).toBe(false);
    expect(secretsEqual('abc', 'abcd')).toBe(false);
  });
});

describe('AppSecretReader', () => {
  let dir: string;
  const paths = new Map<string, string>();
  let reads = 0;

  function reader() {
    return new AppSecretReader({
      resolveEnvPath: async (slug) => paths.get(slug) ?? null,
      fs: {
        stat: (path) => import('node:fs/promises').then((fs) => fs.stat(path)),
        readFile: async (path) => {
          reads += 1;
          return (await import('node:fs/promises')).readFile(path, 'utf8');
        },
      },
    });
  }

  async function writeAppEnv(slug: string, body: string, mtime?: Date): Promise<string> {
    const path = join(dir, `${slug}.env`);
    await writeFile(path, body, 'utf8');
    if (mtime) await utimes(path, mtime, mtime);
    paths.set(slug, path);
    return path;
  }

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'app-secret-'));
    paths.clear();
    reads = 0;
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('reads the secret from the app .env', async () => {
    const secret = generateBackgroundSecret('bg-probe');
    await writeAppEnv('bg-probe', `PORT=3300\n${PLAY_BACKGROUND_SECRET}=${secret}\n`);
    expect(await reader().read('bg-probe')).toBe(secret);
  });

  it('returns null when the app, the file or the key is missing', async () => {
    const r = reader();
    expect(await r.read('nope')).toBeNull();
    paths.set('ghost', join(dir, 'ghost.env'));
    expect(await r.read('ghost')).toBeNull();
    await writeAppEnv('plain', 'PORT=3300\n');
    expect(await r.read('plain')).toBeNull();
  });

  it('ignores a value that names another slug', async () => {
    await writeAppEnv('app-a', `${PLAY_BACKGROUND_SECRET}=${generateBackgroundSecret('app-b')}\n`);
    expect(await reader().read('app-a')).toBeNull();
  });

  it('caches by mtime and re-reads when the file changes', async () => {
    const first = generateBackgroundSecret('bg-probe');
    await writeAppEnv('bg-probe', `${PLAY_BACKGROUND_SECRET}=${first}\n`, new Date('2026-10-01T10:00:00Z'));
    const r = reader();
    expect(await r.read('bg-probe')).toBe(first);
    expect(await r.read('bg-probe')).toBe(first);
    expect(reads).toBe(1);

    const second = generateBackgroundSecret('bg-probe');
    await writeAppEnv('bg-probe', `${PLAY_BACKGROUND_SECRET}=${second}\n`, new Date('2026-10-01T10:05:00Z'));
    expect(await r.read('bg-probe')).toBe(second);
    expect(reads).toBe(2);
  });

  it('verifies the current secret and names the app it opens', async () => {
    const secret = generateBackgroundSecret('bg-probe');
    await writeAppEnv('bg-probe', `${PLAY_BACKGROUND_SECRET}=${secret}\n`);
    const r = reader();
    expect(await r.verify(secret)).toBe('bg-probe');
    expect(await r.verifyFor('bg-probe', secret)).toBe(true);
    expect(await r.verify(`${secret.slice(0, -1)}${secret.endsWith('A') ? 'B' : 'A'}`)).toBeNull();
    expect(await r.verify(undefined)).toBeNull();
    expect(await r.verify('garbage')).toBeNull();
  });

  it("refuses another app's secret (AC-pv-46, RULE-pv-13)", async () => {
    const secretA = generateBackgroundSecret('app-a');
    const secretB = generateBackgroundSecret('app-b');
    await writeAppEnv('app-a', `${PLAY_BACKGROUND_SECRET}=${secretA}\n`);
    await writeAppEnv('app-b', `${PLAY_BACKGROUND_SECRET}=${secretB}\n`);
    const r = reader();
    expect(await r.verifyFor('app-a', secretB)).toBe(false);
    expect(await r.verifyFor('app-b', secretA)).toBe(false);
    // A forged token carrying app-a's slug with app-b's random part.
    const forged = `pbs1.app-a.${secretB.split('.')[2]}`;
    expect(await r.verify(forged)).toBeNull();
  });
});
