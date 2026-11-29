'use strict';

const fs = require('node:fs/promises');
const constants = require('node:fs').constants;
const path = require('node:path');
const { spawn } = require('node:child_process');
const { safeRelativePath, MAX_OUTPUT } = require('./protocol.cjs');

async function target(root, relative, allowMissing = false) {
  safeRelativePath(relative, true);
  const full = path.join(root, relative);
  // Each component is inspected under the app UID. Even a race cannot turn
  // this operation into access with the platform's identity.
  let current = root;
  for (const part of relative.split('/').filter((part) => part !== '.')) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch((error) => { if (allowMissing && error.code === 'ENOENT') return null; throw error; });
    if (!stat) break;
    if (stat.isSymbolicLink()) throw new Error('symlink_refused');
  }
  return full;
}

async function execute(profile) {
  const input = profile.operation;
  const full = await target(profile.cwd, input.path ?? '.', ['write', 'mkdir', 'exists', 'extract', 'snapshot'].includes(input.op));
  let result;
  switch (input.op) {
    case 'read': {
      const file = await fs.open(full, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const stat = await file.stat();
        if (!stat.isFile() || stat.size > MAX_OUTPUT / 2) throw new Error('file_too_large');
        result = await file.readFile('utf8');
      } finally { await file.close(); }
      break;
    }
    case 'write': {
      await fs.mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
      await target(profile.cwd, input.path, true);
      const temporary = path.join(path.dirname(full), `.runtime-write-${require('node:crypto').randomUUID()}`);
      try {
        const file = await fs.open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
        try { await file.writeFile(input.content, 'utf8'); await file.sync(); } finally { await file.close(); }
        await target(profile.cwd, input.path, true);
        await fs.rename(temporary, full);
        const directory = await fs.open(path.dirname(full), constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
        try { await directory.sync(); } finally { await directory.close(); }
      } finally { await fs.unlink(temporary).catch(() => undefined); }
      result = true;
      break;
    }
    case 'exists': result = Boolean(await fs.lstat(full).catch((error) => { if (error.code === 'ENOENT') return null; throw error; })); break;
    case 'list': result = await fs.readdir(full); break;
    case 'stat': { const value = await fs.stat(full); result = { mtimeMs: value.mtimeMs, size: value.size }; break; }
    case 'clear':
      for (const name of await fs.readdir(full)) {
        await fs.rm(path.join(full, name), { recursive: true, force: true });
      }
      result = true;
      break;
    case 'mkdir': await fs.mkdir(full, { recursive: true, mode: 0o700 }); result = true; break;
    case 'remove': await fs.rm(full, { recursive: true, force: true }); result = true; break;
    case 'rename': await fs.rename(full, await target(profile.cwd, input.destination, true)); result = true; break;
    case 'copy': await fs.cp(full, await target(profile.cwd, input.destination, true), { recursive: true, dereference: false, errorOnExist: true }); result = true; break;
    case 'snapshot': await snapshot(profile.cwd, full); result = true; break;
    case 'restore': await restore(profile.cwd, full); result = true; break;
    case 'activate': {
      const backup = await target(profile.cwd, input.destination, true);
      await snapshot(profile.cwd, backup);
      try { await moveContents(full, profile.cwd); }
      catch (error) { await restore(profile.cwd, backup); throw error; }
      result = true;
      break;
    }
    case 'extract': {
      // Only the read-only descriptor of this app's uploaded archive is passed.
      await fs.mkdir(full, { recursive: true, mode: 0o700 });
      // Uploaded files need tar's seekable-file compression detection. The
      // migration stream is raw tar over an inherited socket, read as stdin.
      const seekable = require('node:fs').fstatSync(3).isFile();
      const child = spawn('/usr/bin/tar', ['--extract', seekable ? '--file=/proc/self/fd/3' : '--file=-', '--no-same-owner', '--no-same-permissions', `--strip-components=${input.strip}`, '--directory', full], { env: { PATH: '/usr/bin:/bin', HOME: profile.home, TMPDIR: profile.tmp }, stdio: seekable ? ['ignore', 'inherit', 'inherit', 3] : [3, 'inherit', 'inherit'] });
      const code = await new Promise((resolve, reject) => child.once('error', reject).once('exit', resolve));
      if (code !== 0) throw new Error('extract_failed');
      result = true;
      break;
    }
    default: throw new Error('invalid_file_operation');
  }
  process.stdout.write(JSON.stringify({ result }) + '\n');
}

const INTERNAL = new Set(['.runtime-work', '.home', '.tmp']);
async function moveContents(from, to, live = false) {
  for (const name of await fs.readdir(from)) {
    if (live && INTERNAL.has(name)) continue;
    if (!live && INTERNAL.has(name)) throw new Error('reserved_runtime_path');
    await fs.rename(path.join(from, name), path.join(to, name));
  }
}
async function snapshot(root, backup) {
  if (!backup.startsWith(path.join(root, '.runtime-work') + path.sep)) throw new Error('invalid_backup');
  await fs.mkdir(backup, { recursive: true, mode: 0o700 });
  if ((await fs.readdir(backup)).length) throw new Error('backup_already_exists');
  await moveContents(root, backup, true);
}
async function restore(root, backup) {
  if (!backup.startsWith(path.join(root, '.runtime-work') + path.sep)) throw new Error('invalid_backup');
  for (const name of await fs.readdir(root)) if (!INTERNAL.has(name)) await fs.rm(path.join(root, name), { recursive: true, force: true });
  await moveContents(backup, root);
}

module.exports = { execute, target };
