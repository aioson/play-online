import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, stat, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';

export interface DownloadResult {
  ok: true;
  tarballPath: string;
  checksum: string;
  sizeBytes: number;
}

export interface DownloadError {
  ok: false;
  reason: 'checksum_mismatch' | 'download_failed' | 'too_large';
  errorMessage: string;
}

export type MarketplaceDownloadResult = DownloadResult | DownloadError;

export interface MarketplaceClientOptions {
  baseURL?: string;
  maxBytes?: number;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
}

const DEFAULT_BASE_URL = 'https://aioson.com';
const DEFAULT_MAX_BYTES = 1024 * 1024 * 1024; // 1GB

export async function downloadTarball(
  slug: string,
  version: string,
  targetDir: string,
  opts: MarketplaceClientOptions = {},
): Promise<MarketplaceDownloadResult> {
  const baseURL = (opts.baseURL ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const doFetch = opts.fetch ?? globalThis.fetch;
  const url = `${baseURL}/api/marketplace/apps/${encodeURIComponent(slug)}/versions/${encodeURIComponent(version)}/download`;

  let res: Response;
  try {
    res = await doFetch(url, { method: 'GET' });
  } catch (err) {
    return {
      ok: false,
      reason: 'download_failed',
      errorMessage: `fetch failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!res.ok) {
    return {
      ok: false,
      reason: 'download_failed',
      errorMessage: `marketplace returned ${res.status}`,
    };
  }

  const expectedChecksum = res.headers.get('x-checksum-sha256');
  const contentLength = Number(res.headers.get('content-length') || '0');
  if (contentLength > maxBytes) {
    return {
      ok: false,
      reason: 'too_large',
      errorMessage: `tarball ${contentLength} bytes exceeds max ${maxBytes}`,
    };
  }

  const filename = `${slug}-${version}.tgz`;
  const tarballPath = join(targetDir, filename);
  await mkdir(dirname(tarballPath), { recursive: true });

  const hash = createHash('sha256');
  let sizeBytes = 0;

  const body = res.body;
  if (!body) {
    return { ok: false, reason: 'download_failed', errorMessage: 'response has no body' };
  }

  const ws = createWriteStream(tarballPath);
  try {
    const reader = (body as unknown as Readable)[Symbol.asyncIterator]
      ? (body as unknown as Readable)
      : readableFromWeb(body);

    await pipeline(
      reader,
      async function* (source: AsyncIterable<Uint8Array>) {
        for await (const chunk of source) {
          sizeBytes += chunk.length;
          if (sizeBytes > maxBytes) {
            throw new Error(`tarball exceeds max size ${maxBytes}`);
          }
          hash.update(chunk);
          yield chunk;
        }
      },
      ws,
    );
  } catch (err) {
    await safeUnlink(tarballPath);
    const reason = String(err).includes('max size') ? 'too_large' as const : 'download_failed' as const;
    return {
      ok: false,
      reason,
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }

  const actualChecksum = hash.digest('hex');

  if (expectedChecksum && actualChecksum !== expectedChecksum) {
    await safeUnlink(tarballPath);
    return {
      ok: false,
      reason: 'checksum_mismatch',
      errorMessage: `expected ${expectedChecksum}, got ${actualChecksum}`,
    };
  }

  return { ok: true, tarballPath, checksum: actualChecksum, sizeBytes };
}

async function safeUnlink(path: string): Promise<void> {
  try { await unlink(path); } catch { /* ignore */ }
}

function readableFromWeb(body: ReadableStream<Uint8Array>): AsyncIterable<Uint8Array> {
  const reader = body.getReader();
  return {
    [Symbol.asyncIterator]() {
      return {
        async next() {
          const { done, value } = await reader.read();
          if (done) return { done: true, value: undefined };
          return { done: false, value };
        },
      };
    },
  };
}

export async function fileExists(path: string): Promise<boolean> {
  try { await stat(path); return true; } catch { return false; }
}
