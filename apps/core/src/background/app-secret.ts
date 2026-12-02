// Background secret of an app (play-vivo, CAP-pv-app-schedules, RULE-pv-13).
//
// `PLAY_BACKGROUND_SECRET = pbs1.<slug>.<32 random bytes base64url>` is
// generated at install (and on update for an app that still lacks it) and
// written only to the app's `.env`, next to `PLAY_BACKGROUND_URL`. The `.env`
// is the source of truth: there is no column in the database, so the secret
// survives a rotation of `INTERNAL_API_SECRET`. The core re-reads it to call
// the app's routes and to verify the app's calls to the local background API;
// the read is cached per `.env` mtime so a beat does not hit the disk for
// every run. Comparison is constant-time and a secret only ever opens the app
// whose slug it carries.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { stat as fsStat, readFile as fsReadFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';

import { parseEnv } from '../lifecycle/runners/env-reader.js';

export const PLAY_BACKGROUND_SECRET = 'PLAY_BACKGROUND_SECRET';
export const PLAY_BACKGROUND_URL = 'PLAY_BACKGROUND_URL';
/** Mount point of the local background API inside the core. */
export const BACKGROUND_API_PATH = '/background/v1';
export const BACKGROUND_GATEWAY_HOST = 'host.docker.internal';
export const DOCKER_BACKGROUND_URL = `http://${BACKGROUND_GATEWAY_HOST}${BACKGROUND_API_PATH}`;

const SECRET_PREFIX = 'pbs1';
const SECRET_RANDOM_BYTES = 32;
/** `pbs1.<slug>.<43 base64url chars>`; slugs never contain a dot. */
const SECRET_RE = /^pbs1\.([a-z0-9][a-z0-9-]{0,63})\.([A-Za-z0-9_-]{43})$/;

/** A fresh secret for `slug`. */
export function generateBackgroundSecret(slug: string, random: (size: number) => Buffer = randomBytes): string {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) throw new Error(`invalid app slug for a background secret: "${slug}"`);
  return `${SECRET_PREFIX}.${slug}.${random(SECRET_RANDOM_BYTES).toString('base64url')}`;
}

/** The slug a well-formed secret names, or null for anything else. */
export function backgroundSecretSlug(token: string | null | undefined): string | null {
  if (typeof token !== 'string') return null;
  return SECRET_RE.exec(token)?.[1] ?? null;
}

/** `http://127.0.0.1:<core port>/background/v1` — what the app calls back. */
export function backgroundApiUrl(corePort: number): string {
  if (!Number.isInteger(corePort) || corePort < 1 || corePort > 65_535) throw new Error(`invalid core port: ${corePort}`);
  return `http://127.0.0.1:${corePort}${BACKGROUND_API_PATH}`;
}

/** The two entries the install injects into the app's `.env` before `write_env`. */
export function backgroundEnvEntries(slug: string, corePort: number, secret = generateBackgroundSecret(slug), url = backgroundApiUrl(corePort)) {
  return { [PLAY_BACKGROUND_SECRET]: secret, [PLAY_BACKGROUND_URL]: url };
}

/** Constant-time equality that does not leak the length either. */
export function secretsEqual(a: string, b: string): boolean {
  const da = createHash('sha256').update(a, 'utf8').digest();
  const db = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(da, db) && a.length === b.length;
}

export interface AppSecretFs {
  stat(path: string): Promise<{ mtimeMs: number; size: number }>;
  readFile(path: string): Promise<string>;
}

const nodeFs: AppSecretFs = {
  stat: (path) => fsStat(path),
  readFile: (path) => fsReadFile(path, 'utf8'),
};

export interface AppSecretReaderOptions {
  /** Absolute path of the app's `.env`, or null when the app does not exist. */
  resolveEnvPath(slug: string): Promise<string | null>;
  fs?: AppSecretFs;
}

interface CacheEntry {
  path: string;
  mtimeMs: number;
  size: number;
  secret: string | null;
}

export class AppSecretReader {
  private readonly resolveEnvPath: AppSecretReaderOptions['resolveEnvPath'];
  private readonly fs: AppSecretFs;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(opts: AppSecretReaderOptions) {
    this.resolveEnvPath = opts.resolveEnvPath;
    this.fs = opts.fs ?? nodeFs;
  }

  /**
   * The app's secret as its `.env` holds it now, or null when the app, the
   * file or the key is missing, or the value is not a secret of this slug.
   */
  async read(slug: string): Promise<string | null> {
    const path = await this.resolveEnvPath(slug);
    if (!path) {
      this.cache.delete(slug);
      return null;
    }
    let info: { mtimeMs: number; size: number };
    try {
      info = await this.fs.stat(path);
    } catch {
      this.cache.delete(slug);
      return null;
    }
    const cached = this.cache.get(slug);
    if (cached && cached.path === path && cached.mtimeMs === info.mtimeMs && cached.size === info.size) {
      return cached.secret;
    }
    let secret: string | null = null;
    try {
      const value = parseEnv(await this.fs.readFile(path)).values[PLAY_BACKGROUND_SECRET];
      secret = value && backgroundSecretSlug(value) === slug ? value : null;
    } catch {
      secret = null;
    }
    this.cache.set(slug, { path, mtimeMs: info.mtimeMs, size: info.size, secret });
    return secret;
  }

  /**
   * The slug a presented token authenticates, or null. The token's own slug
   * picks the `.env` to re-read, so a secret of app A never opens app B.
   */
  async verify(token: string | null | undefined): Promise<string | null> {
    const slug = backgroundSecretSlug(token);
    if (!slug || typeof token !== 'string') return null;
    const expected = await this.read(slug);
    if (!expected) return null;
    return secretsEqual(token, expected) ? slug : null;
  }

  /** True only when `token` is the current secret of `slug`. */
  async verifyFor(slug: string, token: string | null | undefined): Promise<boolean> {
    return (await this.verify(token)) === slug;
  }

  forget(slug: string): void {
    this.cache.delete(slug);
  }
}

/** Production resolver: `<apps.install_dir>/.env`. */
export function prismaEnvPathResolver(prisma: Pick<PrismaClient, 'app'>): (slug: string) => Promise<string | null> {
  return async (slug) => {
    const app = await prisma.app.findUnique({ where: { slug }, select: { installDir: true } });
    return app ? join(app.installDir, '.env') : null;
  };
}
