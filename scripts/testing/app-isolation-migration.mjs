#!/usr/bin/env node
// Run only against an explicitly named disposable systemd bench.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const arg = (name, fallback) => process.argv.find((value) => value.startsWith(name + '='))?.slice(name.length + 1) ?? fallback;
const target = arg('--target', 'aioson-crp-systemd');
if (!process.argv.includes('--inside')) {
  assert.match(target, /^aioson-crp-[a-z0-9-]+$/);
  execFileSync('docker', ['cp', fileURLToPath(import.meta.url), `${target}:/var/tmp/crp-migration.mjs`]);
  let output = execFileSync('docker', ['exec', target, 'node', '/var/tmp/crp-migration.mjs', '--inside'], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  const evidence = JSON.parse(output);
  execFileSync('docker', ['restart', target], { stdio: 'ignore' });
  const settled = spawnSync('docker', ['exec', target, 'systemctl', 'is-system-running', '--wait'], { encoding: 'utf8', timeout: 60000 });
  assert.ok(['running', 'degraded'].includes(settled.stdout.trim()), 'systemd must finish boot before checking the restart barrier');
  const proof = JSON.parse(execFileSync('docker', ['exec', target, 'node', '-e', `const fs=require('fs');console.log(JSON.stringify({unsafe:fs.existsSync(${JSON.stringify(evidence.fixtureRoot + '/logs/legacy-unsafe-ran')}),uid:fs.statSync(${JSON.stringify(evidence.fixtureRoot + '/apps/legacy/data.txt')}).uid}));`], { encoding: 'utf8' }));
  assert.equal(proof.unsafe, false);
  assert.ok(proof.uid >= 50000);
  evidence.checks.push({ action: 'persistent_admission_barrier_blocks_legacy_first_instruction_after_reboot', ok: true });
  output = JSON.stringify(evidence, null, 2);
  const file = arg('--output');
  if (file) await fs.writeFile(file, output);
  process.stdout.write(output);
  process.exit();
}
const require = createRequire(import.meta.url);
const { nativeUpgrade, processIdentity, acquireNativeLock } = require('/usr/local/lib/aioson/app-runtime/upgrade.cjs');
const checks = [];
const appId = String(Date.now());
const root = '/opt/aioson/crp-migration-' + appId;
const source = '/opt/aioson/crp-migration-source-' + appId;
await fs.mkdir(source, { mode: 0o755 });
const run = (command, args, input) => execFileSync(command, args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] });
const service = { name: 'aioson', uid: Number(run('id', ['-u', 'aioson']).trim()), gid: Number(run('id', ['-g', 'aioson']).trim()) };
const password = randomBytes(24).toString('hex');
await fs.mkdir(root + '/apps/legacy', { recursive: true });
await fs.mkdir(root + '/logs', { recursive: true });
run('usermod', ['--home', root, 'aioson']);
for (const scope of ['/run', '/etc']) await fs.unlink(`${scope}/systemd/system/aioson-play-online.service.d/90-aioson-isolation.conf`).catch((error) => { if (error.code !== 'ENOENT') throw error; });
await fs.writeFile(root + '/.env', `DATABASE_URL=mysql://crp_migrate:${password}@127.0.0.1:3306/crp_migrate\nINTERNAL_API_SECRET=${randomBytes(32).toString('hex')}\n`, { mode: 0o600 });
run('mariadb', [], `CREATE DATABASE IF NOT EXISTS crp_migrate; CREATE USER IF NOT EXISTS 'crp_migrate'@'127.0.0.1' IDENTIFIED BY '${password}'; ALTER USER 'crp_migrate'@'127.0.0.1' IDENTIFIED BY '${password}'; GRANT ALL ON crp_migrate.* TO 'crp_migrate'@'127.0.0.1'; GRANT PROCESS ON *.* TO 'crp_migrate'@'127.0.0.1'; USE crp_migrate;
CREATE TABLE IF NOT EXISTS apps (id BIGINT PRIMARY KEY, slug VARCHAR(64), status VARCHAR(32), version VARCHAR(32), install_dir VARCHAR(512));
CREATE TABLE IF NOT EXISTS background_workers (app_id BIGINT,name VARCHAR(64),desired_state VARCHAR(16),state VARCHAR(16),state_reason VARCHAR(32),declared_order INT);
CREATE TABLE IF NOT EXISTS app_ports (app_id BIGINT, port INT);
CREATE TABLE IF NOT EXISTS deploy_logs (status VARCHAR(16)); CREATE TABLE IF NOT EXISTS background_runs(status VARCHAR(16)); CREATE TABLE IF NOT EXISTS install_sessions(step VARCHAR(32));
DELETE FROM deploy_logs; DELETE FROM background_runs; DELETE FROM install_sessions;
DELETE FROM apps; INSERT INTO apps VALUES(${appId},'legacy','stopped','1.0.0','${root}/apps/legacy');`);
await fs.writeFile(root + '/apps/legacy/data.txt', 'persistent-record\n');
run('chown', ['-R', 'aioson:aioson', root]);
const journalDirectory = '/var/lib/crp-migration-' + randomBytes(6).toString('hex');
const options = { root, source, serviceUser: 'aioson', journalDirectory, caddySocket: null };
await fs.mkdir(journalDirectory, { mode: 0o700 });
const unlock = await acquireNativeLock(journalDirectory);
await assert.rejects(acquireNativeLock(journalDirectory), { code: 'upgrade_busy' });
await unlock();
await (await acquireNativeLock(journalDirectory))();
checks.push({ action: 'kernel_lock_excludes_concurrent_controller_and_releases_after_close', ok: true });

// An actual service writes while admission runs. The database marks the
// operation; a busy admission must thaw without changing its ownership.
await fs.writeFile('/etc/systemd/system/aioson-play-online.service', `[Service]\nUser=aioson\nWorkingDirectory=${root}\nExecStart=/bin/sh -c 'while true; do echo tick >> ${root}/apps/legacy/writer.log; sleep 0.03; done'\nRestart=always\n[Install]\nWantedBy=multi-user.target\n`);
await fs.unlink('/run/systemd/system/aioson-play-online.service').catch((error) => { if (error.code !== 'ENOENT') throw error; });
run('systemctl', ['daemon-reload']); run('systemctl', ['start', 'aioson-play-online.service']);
run('mariadb', ['crp_migrate'], "INSERT INTO deploy_logs VALUES('running');");
const before = (await fs.stat(root)).uid;
const busy = await nativeUpgrade(options);
assert.equal(busy.phase, 'pending_busy', JSON.stringify(busy));
assert.equal((await fs.stat(root)).uid, before);
const size = (await fs.stat(root + '/apps/legacy/writer.log')).size;
await new Promise((done) => setTimeout(done, 100));
assert.ok((await fs.stat(root + '/apps/legacy/writer.log')).size > size);
checks.push({ action: 'real_cgroup_busy_thaws_writer_without_ownership_change', ok: true });

// The writer's descriptor is short-lived. Stop the fixture operation normally
// before retrying admission, rather than cancelling it from the upgrade.
run('systemctl', ['stop', 'aioson-play-online.service']);
await fs.writeFile('/etc/systemd/system/aioson-play-online.service', `[Service]\nUser=aioson\nWorkingDirectory=${root}\nExecStart=/bin/sh -c 'echo legacy > ${root}/logs/legacy-unsafe-ran; exec sleep infinity'\nRestart=always\n[Install]\nWantedBy=multi-user.target\n`);
run('systemctl', ['daemon-reload']); run('systemctl', ['enable', '--now', 'aioson-play-online.service']);
run('mariadb', ['crp_migrate'], 'DELETE FROM deploy_logs;');
const pid = Number(run('systemctl', ['show', 'aioson-play-online.service', '--property=MainPID', '--value']).trim());
const identity = processIdentity(pid);
const result = await nativeUpgrade(options);
assert.equal(result.phase, 'protected_ready', JSON.stringify(result));
assert.equal(result.ready, false, 'file conversion must not enable application execution');
assert.equal(processIdentity(pid)?.start === identity.start, false);
assert.equal(await fs.readFile(root + '/apps/legacy/data.txt', 'utf8'), 'persistent-record\n');
const uid = (await fs.stat(root + '/apps/legacy/data.txt')).uid;
assert.ok(uid >= 50000 && uid !== service.uid);
checks.push({ action: 'idle_legacy_killed_while_frozen_then_data_copied_as_new_uid', uid, ok: true });
const repeated = await nativeUpgrade(options);
assert.equal(repeated.apps[0].uid, uid);
assert.equal(await fs.readFile(root + '/apps/legacy/data.txt', 'utf8'), 'persistent-record\n');
checks.push({ action: 'repeat_keeps_identity_and_data_without_legacy_restart', ok: true });
await fs.unlink(root + '/logs/legacy-unsafe-ran');
run('systemctl', ['start', 'aioson-play-online.service']);
assert.equal(Number(run('systemctl', ['show', 'aioson-play-online.service', '--property=MainPID', '--value']).trim()), 0);
assert.equal(await fs.stat(root + '/logs/legacy-unsafe-ran').catch(() => null), null);
checks.push({ action: 'persistent_admission_barrier_refuses_a_legacy_unit_start', ok: true });

let lastRoot = root;
for (const checkpoint of ['external_symlink', 'hardlink_refused', 'special_file_refused', 'preflight', 'admission_freezing', 'admission_frozen', 'commit_admitted', 'legacy_stopped', 'control_initialized', 'quiesced', 'identity_ready', 'files_ready', 'protected_ready']) {
  const id = String(BigInt(appId) + BigInt(checks.length));
  const currentRoot = '/opt/aioson/crp-migration-' + id;
  await fs.mkdir(currentRoot + '/apps/legacy', { recursive: true });
  await fs.mkdir(currentRoot + '/logs', { recursive: true });
  await fs.writeFile(currentRoot + '/apps/legacy/data.txt', 'persistent-record\n');
  await fs.writeFile(currentRoot + '/.env', `DATABASE_URL=mysql://crp_migrate:${password}@127.0.0.1:3306/crp_migrate\nINTERNAL_API_SECRET=${randomBytes(32).toString('hex')}\n`, { mode: 0o600 });
  run('chown', ['-R', 'aioson:aioson', currentRoot]);
  run('usermod', ['--home', currentRoot, 'aioson']);
  for (const scope of ['/run', '/etc']) await fs.unlink(`${scope}/systemd/system/aioson-play-online.service.d/90-aioson-isolation.conf`).catch((error) => { if (error.code !== 'ENOENT') throw error; });
  run('mariadb', ['crp_migrate'], `DELETE FROM apps; INSERT INTO apps VALUES(${id},'legacy','stopped','1.0.0','${currentRoot}/apps/legacy');`);
  await fs.writeFile('/etc/systemd/system/aioson-play-online.service', `[Service]\nUser=aioson\nWorkingDirectory=${currentRoot}\nExecStart=/bin/sh -c 'echo legacy > ${currentRoot}/logs/legacy-unsafe-ran; exec sleep infinity'\nRestart=always\n[Install]\nWantedBy=multi-user.target\n`);
  run('systemctl', ['daemon-reload']); run('systemctl', ['start', 'aioson-play-online.service']);
  const currentOptions = { root: currentRoot, source, serviceUser: 'aioson', journalDirectory: journalDirectory + '-' + checkpoint, caddySocket: null };
  const hostile = ['external_symlink', 'hardlink_refused', 'special_file_refused'].includes(checkpoint);
  let resumed;
  if (hostile) {
    const target = '/var/lib/crp-private-target-' + id;
    const trap = currentRoot + '/apps/legacy/trap';
    await fs.writeFile(target, 'private-target-must-stay-unchanged\n', { mode: 0o600 });
    await fs.chown(target, service.uid, service.gid);
    if (checkpoint === 'external_symlink') await fs.symlink(target, trap);
    else if (checkpoint === 'hardlink_refused') await fs.link(target, trap);
    else run('mkfifo', [trap]);
    const blocked = await nativeUpgrade(currentOptions);
    assert.equal(blocked.phase, 'migration_pending');
    assert.equal(blocked.apps[0].reason, checkpoint);
    assert.equal(await fs.readFile(target, 'utf8'), 'private-target-must-stay-unchanged\n');
    assert.equal((await fs.stat(target)).uid, service.uid);
    assert.equal(await fs.readFile(currentRoot + '/apps/legacy/data.txt', 'utf8'), 'persistent-record\n');
    // Explicit operator repair of this synthetic entry; the upgrader never
    // follows or edits its external target to manufacture a successful copy.
    await fs.unlink(trap);
    resumed = await nativeUpgrade(currentOptions);
    assert.equal(await fs.readFile(target, 'utf8'), 'private-target-must-stay-unchanged\n');
    assert.equal((await fs.stat(target)).uid, service.uid);
  } else {
  const script = `const api=require('/usr/local/lib/aioson/app-runtime/upgrade.cjs');
const original=api.UpgradeJournal.prototype.write;
api.UpgradeJournal.prototype.write=async function(phase,extra){
 await original.call(this,phase,extra);
 const progress=Object.values(this.value.apps||{})[0]?.phase;
 const selected=${JSON.stringify(checkpoint)};
 const hit=selected==='control_initialized' ? phase==='legacy_stopped'&&extra?.controlInitialized===true : ['quiesced','identity_ready','files_ready'].includes(selected) ? phase==='legacy_stopped'&&progress===selected : phase===selected;
 if(hit)process.kill(process.pid,'SIGKILL');
};
api.nativeUpgrade(${JSON.stringify(currentOptions)}).then(()=>process.exit(4)).catch(()=>process.exit(5));`;
  const interrupted = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8', timeout: 60000 });
  assert.equal(interrupted.signal, 'SIGKILL', 'must reach and interrupt checkpoint ' + checkpoint);
  resumed = await nativeUpgrade(currentOptions);
  }
  assert.equal(resumed.phase, 'protected_ready', checkpoint + ': ' + JSON.stringify(resumed));
  assert.equal(await fs.readFile(currentRoot + '/apps/legacy/data.txt', 'utf8'), 'persistent-record\n');
  const identity = (await fs.stat(currentRoot + '/apps/legacy/data.txt')).uid;
  assert.ok(identity >= 50000 && identity !== service.uid);
  const repeated = await nativeUpgrade(currentOptions);
  assert.equal(repeated.apps[0].uid, identity);
  await fs.unlink(currentRoot + '/logs/legacy-unsafe-ran');
  run('systemctl', ['start', 'aioson-play-online.service']);
  assert.equal(Number(run('systemctl', ['show', 'aioson-play-online.service', '--property=MainPID', '--value']).trim()), 0);
  assert.equal(await fs.stat(currentRoot + '/logs/legacy-unsafe-ran').catch(() => null), null);
  checks.push({ action: hostile ? 'hostile_migration_entry_refused_without_target_change_then_recovered' : 'real_controller_killed_and_resumed_at_durable_checkpoint', checkpoint, uid: identity, ok: true });
  lastRoot = currentRoot;
}
console.log(JSON.stringify({ target: 'systemd-cgroup-v2', fixtureRoot: lastRoot, initialFixtureRoot: root, engine: 'mariadb', checks }, null, 2));
