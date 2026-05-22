#!/usr/bin/env node
// Packs tests/fixtures/demo-app/ into a gzipped tarball at the given path.
// Used by the slice 12 E2E test + CI smoke. Idempotent — overwrites the
// target on every invocation.

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as tar from 'tar';

const here = dirname(fileURLToPath(import.meta.url));
const sourceDir = resolve(here, 'demo-app');

export async function buildDemoTarball(targetPath) {
  mkdirSync(dirname(targetPath), { recursive: true });
  await tar.create(
    { gzip: true, file: targetPath, cwd: sourceDir },
    ['package.json', 'package-lock.json', 'index.js', 'manifest.json'],
  );
  return targetPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const target = process.argv[2] ?? resolve(here, 'demo-1.0.0.tgz');
  await buildDemoTarball(target);
  console.log(`built ${target}`);
}
