import { readContractDocument, releaseManifestSchema, type ReleaseManifest } from '@aioson-play-online/shared';

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api, AC-pdvb-21, contract change 10)
// — `update.version` of `GET /status` comes from the manifest the Play Online
// itself consults: the latest release of `aioson/play-online-releases` (§1).
//
// The answer is a hint, never a gate. A manifest that does not answer, has a
// `schema` this core does not know or is not newer than what runs reads as "no
// update" (`null`), and the last good read is kept for an hour so a `GET
// /status` every few seconds does not turn into a request to GitHub each time.

export const DEFAULT_RELEASE_MANIFEST_URL =
  'https://github.com/aioson/play-online-releases/releases/latest/download/play-online-manifest.json';

const CACHE_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

export type ManifestFetch = (url: string, init: { signal: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export class ReleaseManifestReader {
  private cached: { at: number; manifest: ReleaseManifest | null } | null = null;
  private readonly now: () => number;

  constructor(
    private readonly opts: {
      url?: string;
      fetch?: ManifestFetch;
      now?: () => number;
      onRefused?: (reason: string) => void;
    } = {},
  ) {
    this.now = opts.now ?? Date.now;
  }

  /** The latest release, or null when it could not be read as schema 1. */
  async latest(): Promise<ReleaseManifest | null> {
    if (this.cached && this.now() - this.cached.at < CACHE_MS) return this.cached.manifest;
    const manifest = await this.fetchManifest();
    this.cached = { at: this.now(), manifest };
    return manifest;
  }

  /** The version to offer as `update`, or null when the running one is current. */
  async updateFor(runningVersion: string): Promise<{ version: string } | null> {
    const manifest = await this.latest();
    if (!manifest) return null;
    return compareVersions(manifest.version, runningVersion) > 0 ? { version: manifest.version } : null;
  }

  private async fetchManifest(): Promise<ReleaseManifest | null> {
    const fetcher = this.opts.fetch ?? (globalThis.fetch as unknown as ManifestFetch);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    timer.unref?.();
    try {
      const response = await fetcher(this.opts.url ?? DEFAULT_RELEASE_MANIFEST_URL, { signal: controller.signal });
      if (!response.ok) {
        this.opts.onRefused?.(`release manifest answered ${response.status}`);
        return null;
      }
      const read = readContractDocument(releaseManifestSchema, await response.json());
      if (!read.ok) {
        this.opts.onRefused?.(read.reason === 'schema_unsupported'
          ? `release manifest has schema ${String(read.schema)}, this core reads 1`
          : `release manifest is invalid: ${read.issues.slice(0, 3).join('; ')}`);
        return null;
      }
      return read.value;
    } catch (err) {
      this.opts.onRefused?.(`release manifest unreachable: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Semantic-version order, with a leading `v` tolerated: `1.5.0` > `1.5.0-rc.2`
 * > `1.5.0-rc.1` > `1.4.9`. A version that is not `x.y.z[-pre]` (a branch name)
 * never compares, so nothing is offered over it or as it.
 */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  for (let index = 0; index < 3; index++) {
    const diff = left.core[index]! - right.core[index]!;
    if (diff !== 0) return diff;
  }
  if (left.pre === right.pre) return 0;
  if (left.pre === null) return 1;
  if (right.pre === null) return -1;
  return comparePrerelease(left.pre, right.pre);
}

function parseVersion(value: string): { core: [number, number, number]; pre: string | null } | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(value.trim());
  if (!match) return null;
  return { core: [Number(match[1]), Number(match[2]), Number(match[3])], pre: match[4] ?? null };
}

function comparePrerelease(a: string, b: string): number {
  const left = a.split('.');
  const right = b.split('.');
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const x = left[index];
    const y = right[index];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const numeric = /^\d+$/.test(x) && /^\d+$/.test(y);
    const diff = numeric ? Number(x) - Number(y) : x.localeCompare(y);
    if (diff !== 0) return diff;
  }
  return 0;
}
