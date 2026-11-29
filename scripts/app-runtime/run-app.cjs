'use strict';

// This interpreter starts only AFTER setpriv. App-controlled environment is
// applied to its child, never to a root Node process or privilege-drop tool.
const fs = require('node:fs');
const { spawn } = require('node:child_process');

function readProfile(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.uid !== 0 || (stat.mode & 0o022) || stat.nlink !== 1) throw new Error('unsafe_profile');
    const profile = JSON.parse(fs.readFileSync(fd, 'utf8'));
    if (!process.getuid || process.getuid() === 0 || process.getuid() !== profile.uid || process.getgid() !== profile.gid || process.getgroups().some((gid) => gid !== profile.gid)) throw new Error('identity_not_dropped');
    const status = fs.readFileSync('/proc/self/status', 'utf8');
    if (!/^NoNewPrivs:\s+1$/m.test(status) || !/^CapEff:\s+0+$/m.test(status) || !/^CapBnd:\s+0+$/m.test(status)) throw new Error('privileges_not_dropped');
    return profile;
  } finally { fs.closeSync(fd); }
}

async function run(file) {
  const profile = readProfile(file);
  if (profile.kind === 'files') {
    await require('./files.cjs').execute(profile);
    return;
  }
  const env = { ...profile.env, HOME: profile.home, TMPDIR: profile.tmp, TMP: profile.tmp, TEMP: profile.tmp };
  if (!env.PATH) env.PATH = '/usr/local/bin:/usr/bin:/bin';
  // PM2 metadata must not escape into a nested app-owned PM2 invocation.
  delete env.PM2_HOME;
  const child = spawn(profile.command, profile.args, { cwd: profile.cwd, env, stdio: 'inherit' });
  const forward = (signal) => {
    try { process.kill(child.pid, signal); } catch { /* Already exited. */ }
  };
  process.on('SIGTERM', () => forward('SIGTERM'));
  process.on('SIGINT', () => forward('SIGINT'));
  child.on('error', () => { process.stderr.write('app_command_failed\n'); process.exitCode = 1; });
  await new Promise((resolve) => child.once('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); resolve(); }).once('error', resolve));
}

if (require.main === module) run(process.argv[2]).catch(() => { process.stderr.write('app_runtime_launch_failed\n'); process.exitCode = 1; });
module.exports = { readProfile, run };
