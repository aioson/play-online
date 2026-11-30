import { readFileSync } from 'node:fs';

// play-desktop-vps-bridge (CAP-pdvb-engine, RULE-pdvb-14) — the images an app
// is built on and the images of its database and Redis come from the lock the
// release baked into the core's image (`build-release.mjs` resolves each tag to
// its digest at release time). The same release installs the same bytes on
// every VPS; a tag that moved upstream changes nothing until the next release.
//
// Without a lock (a development core, the tests) the tags themselves are used.

export type LockedImageKind = 'node' | 'postgresql' | 'mysql' | 'redis';

/** The versions the VPS offers, newest first; the first is the default. */
export const OFFERED_VERSIONS: Record<LockedImageKind, readonly string[]> = {
  node: ['22', '20'],
  postgresql: ['17', '16', '15', '14'],
  mysql: ['8.4', '8.0'],
  redis: ['7'],
};

const TAGS: Record<LockedImageKind, (version: string) => string> = {
  node: (v) => `node:${v}-bookworm-slim`,
  postgresql: (v) => `postgres:${v}-alpine`,
  mysql: (v) => `mysql:${v}`,
  redis: (v) => `redis:${v}-alpine`,
};

export const DEFAULT_IMAGE_LOCK_PATH = '/opt/aioson/image-lock.json';

export interface ImageLockFile {
  schema: 1;
  /** `tag` → `repository@sha256:…`. */
  images: Record<string, string>;
}

/** Every tag a release resolves into the lock. */
export function lockedTags(): string[] {
  return (Object.keys(OFFERED_VERSIONS) as LockedImageKind[]).flatMap((kind) => OFFERED_VERSIONS[kind].map((v) => TAGS[kind](v)));
}

export class ImageLock {
  constructor(private readonly images: Record<string, string> = {}) {}

  static load(path = process.env['AIOSON_IMAGE_LOCK'] ?? DEFAULT_IMAGE_LOCK_PATH): ImageLock {
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<ImageLockFile>;
      if (parsed.schema !== 1 || !parsed.images || typeof parsed.images !== 'object') return new ImageLock();
      return new ImageLock(parsed.images);
    } catch {
      return new ImageLock();
    }
  }

  /**
   * The version the VPS runs for what the app asked: the exact one when
   * offered, the newest of the same major otherwise, `null` when none.
   */
  static pickVersion(kind: LockedImageKind, wanted?: string | null): string | null {
    const offered = OFFERED_VERSIONS[kind];
    if (!wanted) return offered[0] ?? null;
    const clean = wanted.trim().replace(/^[v^~>=<\s]+/, '');
    if (offered.includes(clean)) return clean;
    const major = clean.split('.')[0];
    return offered.find((v) => v.split('.')[0] === major) ?? null;
  }

  /** The image reference to run, pinned by digest when the release locked it. */
  resolve(kind: LockedImageKind, version: string): string {
    const tag = TAGS[kind](version);
    return this.images[tag] ?? tag;
  }

  isPinned(kind: LockedImageKind, version: string): boolean {
    return /@sha256:[0-9a-f]{64}$/.test(this.images[TAGS[kind](version)] ?? '');
  }
}
