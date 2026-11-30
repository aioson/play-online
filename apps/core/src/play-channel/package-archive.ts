import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

import yauzl from 'yauzl';

// play-desktop-vps-bridge (CAP-pdvb-do-play-channel, contract change 1) — the
// `artifact` of `POST /publish` is the Catálogo's package: a zip with the
// code, the lockfile and `manifest.json`, built and checked on the person's
// computer. It is opened here into a fresh folder, and nothing in it may land
// outside that folder: no absolute path, no `..`, no link, and a ceiling on
// the files and the bytes so a small zip cannot fill the disk.

export const MAX_PACKAGE_FILES = 20_000;
export const MAX_PACKAGE_BYTES = 1024 * 1024 * 1024;

export class ArchiveInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArchiveInvalidError';
  }
}

/** A path inside the archive as a relative path of the target, or `null` when it would escape. */
export function safeEntryPath(name: string): string | null {
  if (!name || name.includes('\0') || name.includes('\\')) return null;
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) return null;
  const parts = name.split('/').filter((part) => part !== '' && part !== '.');
  if (parts.length === 0 || parts.some((part) => part === '..')) return null;
  return parts.join(sep);
}

export async function extractPackageZip(zipPath: string, targetDir: string): Promise<{ files: number; bytes: number }> {
  await mkdir(targetDir, { recursive: true });
  const root = normalize(targetDir + sep);
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, autoClose: true, strictFileNames: false, validateEntrySizes: true }, (err, file) => {
      if (err || !file) reject(new ArchiveInvalidError(`the package is not a zip that opens: ${err?.message ?? 'empty'}`));
      else resolve(file);
    });
  });

  let files = 0;
  let bytes = 0;
  return new Promise((resolve, reject) => {
    const fail = (err: unknown) => {
      zip.close();
      reject(err instanceof ArchiveInvalidError ? err : new ArchiveInvalidError(err instanceof Error ? err.message : String(err)));
    };
    zip.on('error', fail);
    zip.on('end', () => resolve({ files, bytes }));
    zip.on('entry', (entry: yauzl.Entry) => {
      const relative = safeEntryPath(entry.fileName);
      if (!relative) return fail(new ArchiveInvalidError(`the package has a path that leaves its folder: ${entry.fileName.slice(0, 200)}`));
      // The high bits of the external attributes carry the Unix mode: a link is refused.
      const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
      if (mode === 0o120000) return fail(new ArchiveInvalidError(`the package has a link: ${entry.fileName.slice(0, 200)}`));
      const destination = join(targetDir, relative);
      if (!normalize(destination).startsWith(root)) return fail(new ArchiveInvalidError('the package has a path that leaves its folder'));
      if (entry.fileName.endsWith('/')) {
        mkdir(destination, { recursive: true }).then(() => zip.readEntry(), fail);
        return;
      }
      files += 1;
      bytes += entry.uncompressedSize;
      if (files > MAX_PACKAGE_FILES) return fail(new ArchiveInvalidError(`the package has more than ${MAX_PACKAGE_FILES} files`));
      if (bytes > MAX_PACKAGE_BYTES) return fail(new ArchiveInvalidError('the package opens to more than 1 GB'));
      mkdir(dirname(destination), { recursive: true })
        .then(() => new Promise<NodeJS.ReadableStream>((ok, ko) => zip.openReadStream(entry, (err, stream) => (err || !stream ? ko(err) : ok(stream)))))
        .then((stream) => pipeline(stream, createWriteStream(destination, { mode: 0o644 })))
        .then(() => zip.readEntry(), fail);
    });
    zip.readEntry();
  });
}
