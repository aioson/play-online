import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as tar from 'tar';

import { TarExtractor } from '../../src/cli/runners/tar-extractor.js';

describe('TarExtractor', () => {
  let workspace: string;

  beforeEach(() => {
    workspace = mkdtempSync(join(tmpdir(), 'tarx-'));
  });

  afterEach(() => {
    // tmpdir cleanup is OS-managed; skip explicit rm.
  });

  it('extracts a flat tarball into targetDir', async () => {
    // Build a tarball: workspace/raw/index.js + package.json
    const raw = join(workspace, 'raw');
    mkdirSync(raw, { recursive: true });
    writeFileSync(join(raw, 'index.js'), 'console.log("hi")');
    writeFileSync(join(raw, 'package.json'), '{"name":"demo"}');

    const tarball = join(workspace, 'demo.tgz');
    await tar.create({ gzip: true, file: tarball, cwd: raw }, ['index.js', 'package.json']);

    const target = join(workspace, 'install');
    await new TarExtractor().extract({ tarballPath: tarball, targetDir: target });

    expect(readFileSync(join(target, 'index.js'), 'utf8')).toBe('console.log("hi")');
    expect(readFileSync(join(target, 'package.json'), 'utf8')).toBe('{"name":"demo"}');
  });

  it('strips a single shared top-level dir (npm pack convention "package/")', async () => {
    const pkg = join(workspace, 'package');
    mkdirSync(pkg, { recursive: true });
    writeFileSync(join(pkg, 'index.js'), 'export default 1;');
    writeFileSync(join(pkg, 'package.json'), '{"name":"demo"}');

    const tarball = join(workspace, 'pkg.tgz');
    await tar.create({ gzip: true, file: tarball, cwd: workspace }, ['package']);

    const target = join(workspace, 'install');
    await new TarExtractor().extract({ tarballPath: tarball, targetDir: target });

    // Without strip we'd see target/package/index.js — verify the strip ran.
    expect(existsSync(join(target, 'index.js'))).toBe(true);
    expect(existsSync(join(target, 'package', 'index.js'))).toBe(false);
  });

  it('wipes targetDir before extraction so stale files do not bleed across reinstalls', async () => {
    const target = join(workspace, 'install');
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, 'stale.txt'), 'old');

    const raw = join(workspace, 'raw');
    mkdirSync(raw, { recursive: true });
    writeFileSync(join(raw, 'fresh.txt'), 'new');
    const tarball = join(workspace, 'fresh.tgz');
    await tar.create({ gzip: true, file: tarball, cwd: raw }, ['fresh.txt']);

    await new TarExtractor().extract({ tarballPath: tarball, targetDir: target });

    expect(existsSync(join(target, 'stale.txt'))).toBe(false);
    expect(readFileSync(join(target, 'fresh.txt'), 'utf8')).toBe('new');
  });
});
