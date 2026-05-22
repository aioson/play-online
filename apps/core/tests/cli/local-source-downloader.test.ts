import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { LocalSourceDownloader } from '../../src/cli/runners/local-source-downloader.js';

describe('LocalSourceDownloader', () => {
  it('copies a local tarball to the canonical path and reports SHA-256 + size', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dl-'));
    const src = join(root, 'src.tgz');
    const content = Buffer.from('hello world tarball content');
    writeFileSync(src, content);
    const expectedSha = createHash('sha256').update(content).digest('hex');

    const target = join(root, 'tarballs', 'demo-1.0.0.tgz');
    const result = await new LocalSourceDownloader().download({
      source: src,
      tarballPath: target,
    });

    expect(result.tarballPath).toBe(target);
    expect(result.sha256).toBe(expectedSha);
    expect(result.bytes).toBe(content.length);
    expect(readFileSync(target)).toEqual(content);
  });

  it('treats source == target as a no-op copy', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dl-'));
    const tarballPath = join(root, 'pre-existing.tgz');
    const content = Buffer.from('abc');
    writeFileSync(tarballPath, content);

    const result = await new LocalSourceDownloader().download({
      source: tarballPath,
      tarballPath,
    });

    expect(result.bytes).toBe(content.length);
    // File still exists, unchanged.
    expect(statSync(tarballPath).size).toBe(content.length);
  });

  it('throws when source does not exist (HTTPS marketplace lands in slice 11)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dl-'));
    await expect(
      new LocalSourceDownloader().download({
        source: 'https://marketplace.example/demo.tgz',
        tarballPath: join(root, 'x.tgz'),
      }),
    ).rejects.toThrow(/is not a local file/);
  });
});
