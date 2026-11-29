import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import { mkdtemp, mkdir, writeFile, readFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
const require = createRequire(import.meta.url);
const { execute } = require('../../../../scripts/app-runtime/files.cjs');
const { secureLogDirectory } = require('../../../../scripts/app-runtime/broker.cjs');
const directories: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const directory of directories.splice(0)) {
    expect(resolve(dirname(directory))).toBe(resolve(tmpdir()));
    expect(basename(directory)).toMatch(/^crp-integrity-/);
    await rm(directory, { recursive: true, force: true });
  }
});
it('AC-CRP-13: an interrupted environment write preserves the committed file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'crp-integrity-')); directories.push(root);
  await writeFile(join(root, '.env'), 'OWN_DATA=committed\n');
  const original = fs.open.bind(fs);
  vi.spyOn(fs, 'open').mockImplementation(async (...args) => {
    const handle = await original(...args);
    if (String(args[0]).includes('.runtime-write-')) vi.spyOn(handle, 'writeFile').mockRejectedValue(new Error('simulated interrupted write'));
    return handle;
  });
  await expect(execute({ cwd: root, operation: { op: 'write', path: '.env', content: 'OWN_DATA=new\n' } })).rejects.toThrow('simulated interrupted write');
  expect(await readFile(join(root, '.env'), 'utf8')).toBe('OWN_DATA=committed\n');
});
it('AC-CRP-02 AC-CRP-13: legacy log links cannot turn root supervisor output into a platform write', async () => {
  const root = await mkdtemp(join(tmpdir(), 'crp-integrity-')); directories.push(root);
  const logs = join(root, 'logs', 'legacy'); await mkdir(logs, { recursive: true });
  await writeFile(join(root, '.env'), 'PLATFORM=unchanged\n');
  await symlink(join(root, '.env'), join(logs, 'stdout.log'));
  const uid = process.getuid?.() ?? 0; const gid = process.getgid?.() ?? 0;
  expect(() => secureLogDirectory({ root, config: () => ({ serviceUid: uid, serviceGid: gid }) }, logs)).toThrow('unsafe_log_file');
  expect(await readFile(join(root, '.env'), 'utf8')).toBe('PLATFORM=unchanged\n');
});
