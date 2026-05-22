import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, stat } from 'node:fs/promises';
import { dirname } from 'node:path';

import type {
  Downloader,
  DownloadInput,
  DownloadResult,
} from '../../lifecycle/ports.js';

// Slice 9 Downloader: accepts a local tarball path. Copies into the canonical
// tarballs/<slug>-<version>.tgz location (matches what LifecycleInstall asks
// for) and computes SHA-256. HTTPS marketplace fetching extends this in Phase
// 5 (marketplace client) with checksum + HMAC signature verify.

export class LocalSourceDownloader implements Downloader {
  async download(input: DownloadInput): Promise<DownloadResult> {
    const src = input.source;
    const st = await stat(src).catch(() => null);
    if (!st || !st.isFile()) {
      throw new Error(
        `LocalSourceDownloader: source '${src}' is not a local file. ` +
          'Marketplace HTTPS download is not implemented in v1 alpha (slice 9). ' +
          'Pass --source <path-to-tarball> for now.',
      );
    }

    await mkdir(dirname(input.tarballPath), { recursive: true });
    if (src !== input.tarballPath) {
      await copyFile(src, input.tarballPath);
    }
    const sha256 = await hashFile(input.tarballPath);
    return { tarballPath: input.tarballPath, sha256, bytes: st.size };
  }
}

function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(path);
    stream.once('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.once('end', () => resolve(hash.digest('hex')));
  });
}
