import { mkdir, rm } from 'node:fs/promises';
import * as tar from 'tar';

import type { Extractor, ExtractInput } from '../../lifecycle/ports.js';

// Slice 9 Extractor: uses the official `tar` npm package. Handles both
// gzipped (.tgz / .tar.gz) and plain .tar files (tar auto-detects).
//
// Strip-components: if every entry in the tarball shares a single top-level
// directory (the npm-pack convention "package/"), we strip it so install_dir
// holds the app's source directly instead of install_dir/package/...
//
// Slice 11 wires this into install.sh; subsequent slices may add tarball
// signature verification ahead of extraction (Phase 5 / marketplace).

export class TarExtractor implements Extractor {
  constructor(private readonly opts: { stripComponents?: number } = {}) {}

  async extract(input: ExtractInput): Promise<void> {
    // Make sure target is empty so partial leftovers don't trip us.
    await rm(input.targetDir, { recursive: true, force: true });
    await mkdir(input.targetDir, { recursive: true });

    const strip = this.opts.stripComponents ?? (await detectStripComponents(input.tarballPath));

    await tar.extract({
      file: input.tarballPath,
      cwd: input.targetDir,
      strip,
    });
  }
}

export async function detectStripComponents(tarballPath: string): Promise<number> {
  // Strip only when every entry sits inside a single shared top-level
  // directory. A flat tarball (single file like "fresh.txt" with no slash)
  // returns 0 — there is nothing to strip even though the "first segment"
  // is unique.
  let allHaveSlash = true;
  const segments: string[] = [];
  await tar.list({
    file: tarballPath,
    onReadEntry: (entry) => {
      const path = entry.path.replace(/^\.\//, '');
      const slash = path.indexOf('/');
      if (slash === -1) {
        allHaveSlash = false;
        return;
      }
      segments.push(path.slice(0, slash));
    },
  });
  if (allHaveSlash && segments.length > 0 && new Set(segments).size === 1) return 1;
  return 0;
}
