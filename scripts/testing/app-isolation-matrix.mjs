#!/usr/bin/env node
// Serial distribution gates. Each runtime case owns its new crp containers;
// volumes and failed fixtures remain available for diagnosis.
import fs from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const arg = (name, fallback) => process.argv.find((value) => value.startsWith(name + '='))?.slice(name.length + 1) ?? fallback;
const phase = arg('--phase', 'smoke');
assert.ok(['build', 'migrate', 'boot', 'smoke'].includes(phase));
const image = arg('--image', 'aioson/crp-release:dev');
const directory = '.aioson/context/features/canal-repositorio';
const buildReport = join(directory, 'dev-distribution-build.json');
await fs.mkdir(directory, { recursive: true });
const docker = (args, input, timeout = 30000, binary = false) => {
  const result = spawnSync('docker', args, { encoding: binary || Buffer.isBuffer(input) ? undefined : 'utf8', input, maxBuffer: 128 * 1024 * 1024, timeout });
  if (result.status !== 0) throw new Error('Docker gate step failed: ' + args[0] + ': ' + (result.error?.code || String(result.stderr).slice(-800)));
  return result.stdout;
};
const run = (command, args) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { stdio: 'inherit' });
  child.once('error', reject);
  child.once('close', (code, signal) => code === 0 ? resolve() : reject(new Error('Gate command failed: ' + (signal || code))));
});
async function sourceDigest() {
  const paths = [];
  const walk = async (file) => {
    const stat = await fs.lstat(file);
    if (stat.isSymbolicLink()) { paths.push(file); return; }
    if (stat.isDirectory()) {
      for (const name of (await fs.readdir(file)).sort()) if (!['node_modules', '.next', 'dist', '.git', 'tests', 'coverage', '.postgres-deploy'].includes(name) && !name.startsWith('.env')) await walk(file + '/' + name);
    } else if (stat.isFile() && !file.endsWith('.tsbuildinfo') && !file.endsWith('.log')) paths.push(file);
  };
  // Include framework configs, middleware, public assets and every workspace:
  // the release Dockerfile copies these roots, not just their src directories.
  for (const file of ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'tsconfig.base.json', 'LICENSE', 'packages', 'apps', 'docker/release', 'scripts']) await walk(file);
  const hash = createHash('sha256');
  for (const file of paths.sort()) {
    const linked = (await fs.lstat(file)).isSymbolicLink();
    hash.update(file); hash.update(linked ? '\0L\0' : '\0F\0');
    hash.update(linked ? await fs.readlink(file) : await fs.readFile(file)); hash.update('\0');
  }
  return hash.digest('hex');
}
const digest = await sourceDigest();
// Fail promptly while the engine is unavailable; never infer success from an
// older JSON report or replace a runtime criterion with a source inspection.
docker(['info', '--format', '{{.ServerVersion}}'], undefined, 10000);
if (phase === 'build') {
  await run('docker', ['build', '--progress=plain', '--file', 'docker/release/Dockerfile', '--tag', image, '.']);
  assert.equal(await sourceDigest(), digest, 'source changed during the image build');
  const current = JSON.parse(docker(['image', 'inspect', image]))[0];
  assert.equal(current.Config.Labels['org.aioson.runtime-isolation.protocol'], '1');
  await fs.writeFile(buildReport, JSON.stringify({ image: current.Id, sourceDigest: digest, builtAt: new Date().toISOString() }, null, 2));
  console.log(JSON.stringify({ phase, image: current.Id, ok: true }));
  process.exit();
}
let current; let built;
try { current = JSON.parse(docker(['image', 'inspect', image]))[0]; built = JSON.parse(await fs.readFile(buildReport, 'utf8')); } catch { /* A clean checkout builds its own immutable artifact. */ }
if (!current || built?.image !== current.Id || built?.sourceDigest !== digest) {
  assert.ok(!image.startsWith('sha256:'), 'build the current source under a tag before selecting an immutable image');
  await run(process.execPath, [fileURLToPath(import.meta.url), '--phase=build', `--image=${image}`]);
  current = JSON.parse(docker(['image', 'inspect', image]))[0]; built = JSON.parse(await fs.readFile(buildReport, 'utf8'));
}
assert.equal(built.image, current.Id, 'run the build gate for the selected image');
assert.equal(built.sourceDigest, digest, 'rebuild the image after product changes');
const matrix = [['native', 'mariadb'], ['native', 'mysql'], ['native', 'postgresql'], ['release', 'mariadb'], ['release', 'mysql']];
const results = [];
const stopOwned = (name) => {
  assert.match(name, /^aioson-crp-gate-[a-z0-9-]+$/);
  const inspected = spawnSync('docker', ['inspect', name], { encoding: 'utf8', timeout: 5000 });
  if (inspected.status !== 0 && /No such (?:object|container)/i.test(inspected.stderr || '')) return;
  assert.equal(inspected.status, 0, 'cannot inspect owned fixture for cleanup');
  const state = JSON.parse(inspected.stdout)[0];
  assert.equal(state.Name, '/' + name);
  if (state.State.Paused) throw new Error('preserved frozen failed fixture; never use docker stop to thaw it: ' + name);
  if (state.State.Running) docker(['stop', '--time', '10', state.Id], undefined, 20000);
};
for (const [mode, engine] of matrix) {
  const target = `aioson-crp-gate-${phase}-${mode}-${engine}-${Date.now().toString(36)}`;
  const output = join(directory, `dev-${phase}-${mode}-${engine}.json`);
  const script = phase === 'migrate' ? 'scripts/testing/app-isolation-upgrade-stack.mjs' : 'scripts/testing/app-isolation-stack.mjs';
  console.log(`[${phase}] ${mode}/${engine} — ${target}`);
  try {
    await run(process.execPath, [script, `--mode=${mode}`, `--engine=${engine}`, `--target=${target}`, `--image=${current.Id}`, `--output=${output}`, ...(phase === 'migrate' ? [] : [`--scenario=${phase === 'smoke' ? 'lifecycle' : 'boot'}`])]);
    const report = JSON.parse(await fs.readFile(output, 'utf8'));
    assert.equal(report.mode, mode); assert.equal(report.engine, engine);
    assert.ok(report.checks.length >= (phase === 'boot' ? 5 : phase === 'migrate' ? 3 : 2));
    assert.ok(report.checks.every((check) => check.ok === true));
    if (phase === 'migrate' && mode === 'release' && engine === 'mariadb') assert.equal(report.checks.filter((check) => check.action === 'real_release_controller_killed_and_resumed_at_checkpoint').length, 9);
    results.push({ mode, engine, target, evidence: output, ok: true });
  } finally {
    for (const name of [target, target + '-db', target + '-seed', target + '-seed-db']) stopOwned(name);
  }
}
if (phase === 'migrate') {
  const target = 'aioson-crp-gate-admission-' + Date.now().toString(36);
  const exporter = target + '-export';
  try {
    docker(['create', '--name', exporter, '--entrypoint', '/bin/true', current.Id]);
    docker(['run', '-d', '--name', target, '--privileged', '--cgroupns=host', '--tmpfs', '/run', '--tmpfs', '/run/lock', '--tmpfs', '/tmp', '--mount', 'type=bind,source=/sys/fs/cgroup,target=/sys/fs/cgroup', 'aioson/dev-vps:22.04', '/lib/systemd/systemd']);
    docker(['exec', target, 'bash', '-c', `set -eu
command -v setfacl >/dev/null || (apt-get update -qq && apt-get install -y --no-install-recommends acl)
install -d -m 0755 /opt/aioson
getent passwd aioson >/dev/null || useradd --system --user-group --home-dir /opt/aioson/play-online --shell /usr/sbin/nologin aioson
install -d -m 0755 /usr/local/lib/aioson
systemctl start mariadb
`], undefined, 180000);
    const archive = docker(['cp', `${exporter}:/usr/local/lib/aioson/app-runtime`, '-'], undefined, 30000, true);
    docker(['cp', '-', `${target}:/usr/local/lib/aioson`], archive);
    const output = join(directory, 'dev-native-admission-checkpoints.json');
    await run(process.execPath, ['scripts/testing/app-isolation-migration.mjs', `--target=${target}`, `--output=${output}`]);
    const report = JSON.parse(await fs.readFile(output, 'utf8'));
    assert.equal(report.checks.filter((check) => check.action === 'real_controller_killed_and_resumed_at_durable_checkpoint').length, 10);
    assert.equal(report.checks.filter((check) => check.action === 'hostile_migration_entry_refused_without_target_change_then_recovered').length, 3);
    assert.ok(report.checks.every((check) => check.ok === true));
    results.push({ mode: 'native', engine: 'mariadb', target, evidence: output, ok: true });
  } finally { stopOwned(target); stopOwned(exporter); }
}
if (phase === 'smoke') {
  const refusal = spawnSync('docker', ['run', '--rm', '--env', 'DATABASE_URL=postgresql://fixture:fixture@db/play', '--env', 'DATABASE_PROVIDER=postgresql', current.Id], { encoding: 'utf8', timeout: 30000 });
  assert.notEqual(refusal.status, 0);
  assert.match(String(refusal.stderr), /postgresql is not supported by this image yet/);
  results.push({ mode: 'release', engine: 'postgresql', action: 'explicit_unsupported_provider_refusal', ok: true });
}
const report = { phase, image: current.Id, sourceDigest: digest, checkedAt: new Date().toISOString(), results };
await fs.writeFile(join(directory, `dev-distribution-${phase}.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ phase, cases: results.length, ok: true }));
