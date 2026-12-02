#!/usr/bin/env node
// Upgrade only disposable crp benches. The legacy app is a fixture; the new
// broker, SQL schema, core boot, image entrypoint and controller are shipped code.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
const arg = (name, fallback) => { const inline = process.argv.find((item) => item.startsWith(name + '=')); if (inline) return inline.slice(name.length + 1); const at = process.argv.indexOf(name); return at < 0 ? fallback : process.argv[at + 1]; };
const root = '/opt/aioson/play-online'; const src = root + '-src';
const mode = arg('--mode', 'native'); const engine = arg('--engine', 'mariadb');
assert.ok(['native', 'release'].includes(mode));
assert.ok(['mariadb', 'mysql', 'postgresql'].includes(engine));
assert.ok(mode !== 'release' || engine !== 'postgresql');
const inside = arg('--inside', '');
const require = createRequire(import.meta.url);

if (inside) {
  if (inside === 'legacy') {
    assert.equal(process.getuid(), 0);
    const { account, parseEnv } = { ...require('/usr/local/lib/aioson/app-runtime/identity-store.cjs'), ...require('/usr/local/lib/aioson/app-runtime/upgrade.cjs') };
    const owner = mode === 'release' ? { uid: 0, gid: 0 } : account('aioson');
    for (const name of ['.runtime-control', '.runtime-profiles', '.runtime-inbox']) {
      await fs.rename(root + '/' + name, root + '/.fixture-' + name.slice(1));
    }
    const chownTree = async (file) => {
      const stat = await fs.lstat(file);
      if (stat.isSymbolicLink()) throw new Error('unexpected fixture link');
      await fs.chown(file, owner.uid, owner.gid);
      await fs.chmod(file, stat.isDirectory() ? 0o755 : 0o600);
      if (stat.isDirectory()) for (const name of await fs.readdir(file)) await chownTree(file + '/' + name);
    };
    const expected = JSON.parse(await fs.readFile(root + '/logs/crp-migration-expected.json', 'utf8'));
    const processes = [];
    for (const app of expected.apps) {
      const cwd = root + '/apps/' + app.slug;
      const env = parseEnv(await fs.readFile(cwd + '/.env', 'utf8'));
      delete env.NODE_OPTIONS;
      env.INTERNAL_API_SECRET = 'crp-platform-sentinel';
      env.PORT = String(app.port);
      await fs.writeFile(cwd + '/.env', Object.entries(env).map(([key, value]) => key + '=' + JSON.stringify(value)).join('\n') + '\n');
      await fs.writeFile(cwd + '/migration-data.txt', 'preserved-' + app.slug + '\n');
      await fs.writeFile(cwd + '/legacy-main.cjs', `const fs=require('fs'),http=require('http'),net=require('net');
const denied=(fn)=>{try{fn();return false}catch{return true}};
const proof={uid:process.getuid(),rootEnv:denied(()=>fs.accessSync('${root}/.env',fs.constants.R_OK)),peer:denied(()=>fs.accessSync('${root}/apps/crp-beta/.env',fs.constants.R_OK)),platformSecret:process.env.INTERNAL_API_SECRET==='crp-platform-sentinel',status:fs.readFileSync('/proc/self/status','utf8').match(/^(?:CapEff|CapBnd|NoNewPrivs):.*$/gm)};
fs.writeFileSync('migration-first.json',JSON.stringify(proof));
http.createServer((req,res)=>res.end('ok')).listen(Number(process.env.PORT),'127.0.0.1');`);
      await chownTree(cwd);
      const entry = { name: app.slug, script: process.execPath, interpreter: 'none', args: ['legacy-main.cjs'], cwd, env, autorestart: true };
      await fs.writeFile(root + '/ecosystem/' + app.slug + '.config.js', 'module.exports = ' + JSON.stringify({ apps: [entry] }) + ';\n');
      if (app.slug !== 'crp-beta') processes.push(entry);
    }
    await fs.chown(root, owner.uid, owner.gid); await fs.chmod(root, 0o755);
    await fs.chown(root + '/apps', owner.uid, owner.gid); await fs.chmod(root + '/apps', 0o755);
    await fs.chown(root + '/.env', owner.uid, owner.gid); await fs.chmod(root + '/.env', 0o600);
    for (const name of ['logs', 'ecosystem', 'tarballs', 'locks', 'dumps']) await chownTree(root + '/' + name);
    await fs.writeFile(root + '/ecosystem.config.cjs', 'module.exports = ' + JSON.stringify({ apps: processes }) + ';\n');
    try { await fs.stat('/etc/caddy/caddy.json'); } catch (error) { if (error.code !== 'ENOENT') throw error; await fs.copyFile(src + '/scripts/caddy.json.stub', '/etc/caddy/caddy.json'); }
    execFileSync('node', ['/usr/local/lib/aioson/app-runtime/upgrade.cjs', 'protect-caddy']);
    for (const file of ['/etc/caddy/caddy.json', '/var/lib/caddy/.config/caddy/autosave.json']) {
      try {
        const config = JSON.parse(await fs.readFile(file, 'utf8')); config.admin = { listen: '127.0.0.1:2019' };
        await fs.writeFile(file, JSON.stringify(config));
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    if (mode === 'release') {
      processes.push({ name: 'caddy', uid: 'caddy', gid: 'aioson', script: '/usr/local/bin/caddy', interpreter: 'none', args: ['run', '--config', '/etc/caddy/caddy.json', '--resume'], cwd: '/var/lib/caddy', env: { HOME: '/var/lib/caddy' } });
      await fs.writeFile(root + '/ecosystem.config.cjs', 'module.exports = ' + JSON.stringify({ apps: processes }) + ';\n');
    }
    await fs.chown(root + '/ecosystem.config.cjs', owner.uid, owner.gid);
    if (mode === 'native') execFileSync('usermod', ['--home', root, 'aioson']);
    console.log(JSON.stringify({ prepared: true, apps: expected.apps.length }));
    process.exit();
  }
  const { loadCliConfig } = await import(src + '/apps/core/dist/cli/config.js');
  const { buildCliServices } = await import(src + '/apps/core/dist/cli/services-factory.js');
  const { IsolatedScriptRunner } = await import(src + '/apps/core/dist/app-runtime/script-runner.js');
  const config = loadCliConfig();
  const { services: s, shutdown } = await buildCliServices(config);
  const scripts = new IsolatedScriptRunner(s.runtime);
  const call = async (procedure, input) => {
    const r = await fetch('http://127.0.0.1:5181/trpc/' + procedure, { method: 'POST', headers: { 'content-type': 'application/json', 'x-internal-auth': config.internalApiSecret, 'x-actor-user': 'crp-smoke' }, body: JSON.stringify(input) });
    assert.equal(r.ok, true, procedure); return r.json();
  };
  try {
    if (inside === 'seed') {
      const slug = 'crp-conflict';
      const installed = await s.install.install({ manifest: { slug, name: slug, version: '1.0.0', manifest_schema_version: '2.1', targets: ['vps'], workers: [{ name: 'jobs', command: 'node worker.mjs', memory: '128M' }] }, source: root + '/tarballs/crp-fixture.tgz', hostname: slug + '.localhost', actorUserId: 'crp-smoke', env: { OWN_VALUE: 'works', CRP_PLATFORM_PID: String(process.pid), PLAY_APP_SLUG: slug }, database: { plan: 'play_server', engine }, installRoot: root, readyTimeoutMs: 15000 });
      assert.equal(installed.ok, true);
      await call('appWorkers.stop', { slug: 'crp-alpha', name: 'jobs' });
      for (const stopped of ['crp-beta', 'crp-conflict']) await call('apps.stop', { slug: stopped, actorUserId: 'crp-smoke' });
      for (const app of await s.prisma.app.findMany({ where: { slug: { in: ['crp-alpha', 'crp-beta'] } } })) {
        const result = await scripts.run({ cwd: app.installDir, command: 'node', args: ['-e', "const fs=require('fs');if(fs.existsSync('root-env-link'))fs.unlinkSync('root-env-link')"] });
        assert.equal(result.exitCode, 0);
      }
      const apps = await s.prisma.app.findMany({ where: { slug: { in: ['crp-alpha', 'crp-beta', 'crp-conflict'] } }, include: { ports: true, domains: { where: { removedAt: null } } }, orderBy: { id: 'asc' } });
      const expected = { apps: apps.map((app) => ({ id: String(app.id), slug: app.slug, port: app.ports.find((row) => row.processName === 'default').port, domains: app.domains.map((row) => row.hostname).sort() })) };
      await fs.writeFile(root + '/logs/crp-migration-expected.json', JSON.stringify(expected), { mode: 0o600 });
      console.log(JSON.stringify({ seeded: true, apps: expected.apps.length }));
    } else if (inside === 'verify') {
      const status = await s.runtime.status();
      assert.equal(status.ready, true);
      const expected = JSON.parse(await fs.readFile(root + '/logs/crp-migration-expected.json', 'utf8'));
      const identities = [];
      for (const app of expected.apps) {
        const row = await s.prisma.app.findUniqueOrThrow({ where: { slug: app.slug }, include: { ports: true, domains: { where: { removedAt: null } } } });
        assert.equal(String(row.id), app.id); assert.equal(row.ports.find((row) => row.processName === 'default').port, app.port);
        assert.deepEqual(row.domains.map((row) => row.hostname).sort(), app.domains);
        const identity = status.apps.find((row) => row.appId === app.id);
        assert.ok(identity.uid >= 50000);
        assert.equal(await s.runtime.file(identity, 'read', 'migration-data.txt'), 'preserved-' + app.slug + '\n');
        const env = (await s.envWriter.read(row.installDir + '/.env')).values;
        assert.equal(env.OWN_VALUE, 'works'); assert.equal(env.INTERNAL_API_SECRET, undefined);
        if (app.slug !== 'crp-conflict') {
          const db = new URL(env.DATABASE_URL); const postgres = engine === 'postgresql';
          const query = await scripts.run({ cwd: row.installDir, command: postgres ? 'psql' : 'mariadb', args: postgres ? ['--no-psqlrc', '--tuples-only', '--no-align', '--host', db.hostname, '--port', db.port || '5432', '--username', decodeURIComponent(db.username), '--dbname', db.pathname.slice(1), '-c', 'SELECT COUNT(*) FROM crp_proof WHERE id=1'] : ['--batch', '--skip-column-names', '--host', db.hostname, '--port', db.port || '3306', '--user', decodeURIComponent(db.username), db.pathname.slice(1), '-e', 'SELECT COUNT(*) FROM crp_proof WHERE id=1'], env: { [postgres ? 'PGPASSWORD' : 'MYSQL_PWD']: decodeURIComponent(db.password) } });
          assert.equal(query.exitCode, 0); assert.equal(query.stdout.trim(), '1');
        }
        if (app.slug === 'crp-alpha') {
          const proof = JSON.parse(await s.runtime.file(identity, 'read', 'migration-first.json'));
          assert.equal(proof.uid, identity.uid); assert.equal(proof.rootEnv && proof.peer, true); assert.equal(proof.platformSecret, false);
          assert.ok(proof.status.includes('NoNewPrivs:\t1'));
          assert.ok(proof.status.every((line) => !line.startsWith('Cap') || /:\s+0+$/.test(line)));
          const body = execFileSync('curl', ['--silent', '--fail', '--insecure', '--location', '--max-time', '5', '--resolve', app.slug + '.localhost:80:127.0.0.1', '--resolve', app.slug + '.localhost:443:127.0.0.1', 'http://' + app.slug + '.localhost/'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', NO_PROXY: '*' } });
          assert.equal(body, 'ok');
        } else assert.notEqual((await s.pm2.describe(app.slug))?.status, 'online');
        identities.push({ appId: app.id, slug: app.slug, uid: identity.uid });
      }
      const worker = await s.prisma.backgroundWorker.findFirstOrThrow({ where: { app: { slug: 'crp-alpha' }, name: 'jobs' } });
      assert.equal(worker.desiredState, 'stopped'); assert.notEqual((await s.pm2.describe('crp-alpha.worker.jobs'))?.status, 'online');
      assert.equal(new Set(identities.map((row) => row.uid)).size, expected.apps.length);
      console.log(JSON.stringify({ ready: true, identities, mainPid: (await s.pm2.describe('crp-alpha'))?.pid, historicalExposure: status.historicalExposure }));
    } else throw new Error('unknown inside stage');
  } finally { await s.audit.flush(); await shutdown(); }
  process.exit();
}

const docker = (args, input) => {
  const r = spawnSync('docker', args, { input, encoding: Buffer.isBuffer(input) ? undefined : 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 180000 });
  if (r.error) throw new Error('Docker upgrade probe failed: ' + args[0] + ' ' + (args[1] || '') + ' (' + (r.error.code || r.error.name) + ')', { cause: r.error });
  if (r.status !== 0) throw new Error('Docker upgrade probe failed: ' + args[0] + ' ' + (args[1] || '') + ' (exit ' + r.status + '): ' + String(r.stderr).slice(-1000) + ' | stdout: ' + String(r.stdout).slice(-1000));
  return r.stdout;
};
const image = JSON.parse(docker(['image', 'inspect', arg('--image', 'aioson/crp-release:dev')]))[0].Id;
const target = arg('--target', `aioson-crp-upgrade-${mode}-${engine}-${Date.now().toString(36)}`);
assert.match(target, /^aioson-crp-[a-z0-9-]+$/);
const baseline = target + '-seed'; const network = baseline + '-net';
const checks = [];
execFileSync(process.execPath, ['scripts/testing/app-isolation-stack.mjs', `--mode=${mode}`, `--engine=${engine}`, `--image=${image}`, `--target=${baseline}`, '--scenario=fresh'], { stdio: 'inherit' });
docker(['cp', fileURLToPath(import.meta.url), baseline + ':/var/tmp/crp-upgrade.mjs']);
docker(['exec', '-u', 'aioson', baseline, 'node', '/var/tmp/crp-upgrade.mjs', '--inside=seed', `--mode=${mode}`, `--engine=${engine}`]);
docker(['stop', baseline]);
for (const name of ['data', 'caddy']) {
  const source = baseline + '-' + name;
  docker(['volume', 'create', target + '-' + name]);
  docker(['run', '--rm', '--mount', `type=volume,source=${source},target=/from,readonly`, '--mount', `type=volume,source=${target}-${name},target=/to`, '--entrypoint', '/bin/cp', image, '-a', '/from/.', '/to/']);
}
const mounts = ['--mount', `type=volume,source=${target}-data,target=${root}`, '--mount', `type=volume,source=${target}-caddy,target=/var/lib/caddy`];
if (mode === 'native') {
  docker(['run', '-d', '--name', target, '--network', network, '--privileged', '--cgroupns=host', '--tmpfs', '/run', '--tmpfs', '/run/lock', '--tmpfs', '/tmp', '--mount', 'type=bind,source=/sys/fs/cgroup,target=/sys/fs/cgroup', '--mount', `type=volume,source=${baseline}-src,target=${src}`, ...mounts, 'aioson/dev-vps:22.04', '/lib/systemd/systemd']);
  const binary = spawnSync('docker', ['cp', `${baseline}:/usr/local/bin/caddy`, '-'], { maxBuffer: 128 * 1024 * 1024 }).stdout;
  docker(['cp', '-', `${target}:/usr/local/bin`], binary);
  docker(['exec', target, 'bash', '-c', `set -eu
getent passwd aioson >/dev/null || useradd --system --user-group --home-dir '${root}' --shell /usr/sbin/nologin aioson
getent passwd caddy >/dev/null || useradd --system --user-group --home-dir /var/lib/caddy --shell /usr/sbin/nologin caddy
command -v setfacl >/dev/null || (apt-get update -qq && apt-get install -y --no-install-recommends acl)
install -d -m 0700 -o aioson -g aioson /var/log/aioson-play-online
install -d -m 1777 /run/lock
install -d -m 0755 /usr/local/lib/aioson/app-runtime
install -m 0644 '${src}'/scripts/app-runtime/*.cjs /usr/local/lib/aioson/app-runtime/
chown -R root:root '${src}'
chmod -R go-w '${src}'
install -d -m 0755 /etc/caddy
install -m 0644 '${src}/scripts/caddy.json.stub' /etc/caddy/caddy.json
install -m 0644 '${src}/scripts/systemd/caddy.service' /etc/systemd/system/
`]);
} else {
  const temporary = await fs.mkdtemp(join(tmpdir(), 'crp-upgrade-env-'));
  try {
    const config = JSON.parse(docker(['inspect', baseline]))[0].Config;
    await fs.writeFile(join(temporary, 'environment'), config.Env.join('\n') + '\n', { mode: 0o600 });
    docker(['run', '-d', '--name', target, '--network', network, '--env-file', join(temporary, 'environment'), ...mounts, '--entrypoint', '/bin/sleep', image, 'infinity']);
  } finally {
    assert.equal(resolve(dirname(temporary)), resolve(tmpdir())); assert.ok(basename(temporary).startsWith('crp-upgrade-env-'));
    await fs.rm(temporary, { recursive: true, force: true });
  }
}
docker(['cp', fileURLToPath(import.meta.url), target + ':/var/tmp/crp-upgrade.mjs']);
docker(['exec', target, 'node', '/var/tmp/crp-upgrade.mjs', '--inside=legacy', `--mode=${mode}`, `--engine=${engine}`]);
if (mode === 'release') {
  docker(['exec', '-d', '-e', `PM2_HOME=${root}/.pm2`, '-e', `HOME=${root}`, target, 'pm2-runtime', 'start', root + '/ecosystem.config.cjs']);
} else {
  const pm2Runtime = docker(['exec', target, 'which', 'pm2-runtime']).trim();
  assert.match(pm2Runtime, /^\/usr\/(?:local\/)?bin\/pm2-runtime$/);
  docker(['exec', target, 'bash', '-c', `set -eu
cat > /etc/systemd/system/pm2-aioson.service <<'UNIT'
[Service]
User=aioson
WorkingDirectory=${root}
Environment=PM2_HOME=${root}/.pm2 HOME=${root}
ExecStart=${pm2Runtime} start ${root}/ecosystem.config.cjs
Restart=always
[Install]
WantedBy=multi-user.target
UNIT
cat > /etc/systemd/system/aioson-play-online.service <<'UNIT'
[Service]
User=aioson
WorkingDirectory=${root}
ExecStart=/bin/sleep infinity
Restart=always
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now pm2-aioson.service aioson-play-online.service caddy.service
`]);
}
const alphaPort = docker(['exec', target, 'node', '-e', `const fs=require('fs');console.log(JSON.parse(fs.readFileSync('${root}/logs/crp-migration-expected.json','utf8')).apps.find(a=>a.slug==='crp-alpha').port);`]).trim();
assert.match(alphaPort, /^\d{4,5}$/);
let legacyOnline = false;
for (let attempt = 0; attempt < 60; attempt++) {
  try { assert.equal(docker(['exec', target, 'curl', '--silent', '--fail', 'http://127.0.0.1:' + alphaPort + '/']), 'ok'); legacyOnline = true; break; } catch { await new Promise((done) => setTimeout(done, 250)); }
}
assert.equal(legacyOnline, true, 'the legacy fixture must actually be online before admission');
const runAdmission = (keepStopped = false, selectedImage = image, legacyContainerId) => {
  if (mode === 'native') return JSON.parse(docker(['exec', target, 'node', '/usr/local/lib/aioson/app-runtime/upgrade.cjs', 'native', '--root', root, '--source', src, ...(keepStopped ? ['--keep-stopped=crp-conflict'] : [])]));
  return JSON.parse(execFileSync(process.execPath, ['scripts/app-runtime/release-upgrade.cjs', '--container', target, '--image', selectedImage, ...(legacyContainerId ? ['--legacy-container-id', legacyContainerId] : []), ...(keepStopped ? ['--keep-stopped=crp-conflict'] : [])], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }));
};
const nativeBootstrap = () => {
  docker(['exec', target, 'systemctl', 'stop', 'caddy.service']);
  docker(['exec', target, 'node', '/usr/local/lib/aioson/app-runtime/upgrade.cjs', 'protect-caddy']);
  docker(['exec', target, 'bash', '-c', `set -eu
systemctl stop caddy.service 2>/dev/null || true
install -m 0644 '${src}/scripts/systemd/aioson-app-runtime.service' '${src}/scripts/systemd/aioson-play-online.service' /etc/systemd/system/
for unit in aioson-app-runtime aioson-play-online; do
  rm -f -- "/etc/systemd/system/$unit.service.d/90-aioson-isolation.conf" "/run/systemd/system/$unit.service.d/90-aioson-isolation.conf"
done
systemctl daemon-reload
systemctl enable --now caddy.service aioson-app-runtime.service aioson-play-online.service
`]);
};
const health = async (ready) => {
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      docker(['exec', target, 'curl', '--silent', '--fail', 'http://127.0.0.1:5181/health']);
      const out = docker(['exec', '-u', 'aioson', target, 'node', '--input-type=module', '-e', `const {loadCliConfig}=await import('${src}/apps/core/dist/cli/config.js');const {buildCliServices}=await import('${src}/apps/core/dist/cli/services-factory.js');const {services:s,shutdown}=await buildCliServices(loadCliConfig());try{console.log(JSON.stringify(await s.runtime.status()))}finally{await shutdown()}`]);
      const status = JSON.parse(out); if (status.ready === ready) return status;
    } catch { /* Management is independent from pending app conversion. */ }
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error('normal management boot did not reach the expected isolation state');
};
const first = runAdmission();
assert.equal(first.phase, 'migration_pending');
if (mode === 'native') nativeBootstrap();
const pending = await health(false);
assert.ok(pending.apps.some((app) => app.slug === 'crp-conflict' && app.reason === 'intent_conflict'));
checks.push({ action: 'contradictory_intent_stays_pending_with_management_alive', ok: true });
runAdmission(true);
if (mode === 'native') nativeBootstrap();
await health(true);
const verify = () => {
  docker(['cp', fileURLToPath(import.meta.url), target + ':/var/tmp/crp-upgrade.mjs']);
  return JSON.parse(docker(['exec', '-u', 'aioson', target, 'node', '/var/tmp/crp-upgrade.mjs', '--inside=verify', `--mode=${mode}`, `--engine=${engine}`]));
};
const converted = verify();
checks.push({ action: 'upgrade_preserves_data_ids_ports_domains_and_stopped_intentions', ok: true });
docker(['restart', target]);
await health(true);
const rebooted = verify();
assert.deepEqual(rebooted.identities, converted.identities);
checks.push({ action: 'normal_reboot_first_instruction_is_protected_and_uid_map_is_stable', ok: true });
if (mode === 'release' && engine === 'mariadb') {
  const extraNetwork = target + '-extra';
  docker(['network', 'create', extraNetwork]); docker(['network', 'connect', extraNetwork, target]);
  const baseLayers = JSON.parse(docker(['image', 'inspect', image]))[0].RootFS.Layers;
  const temporary = await fs.mkdtemp(join(tmpdir(), 'crp-release-checkpoints-'));
  let selectedImage = image;
  // BuildKit reads `FROM sha256:<id>` as a registry name and tries to pull it;
  // a local tag on the same immutable ID resolves from the image store.
  const baseTag = `aioson/crp-checkpoint-base:${Date.now().toString(36)}`;
  docker(['tag', image, baseTag]);
  try {
    for (const checkpoint of ['paused', 'restart_suppressed', 'commit', 'legacy_stopped', 'converted', 'renamed', 'created', 'network_connected', 'started']) {
      // Change metadata only to exercise a new immutable release ID. Exact
      // RootFS layers prove that every product binary/entrypoint is unchanged.
      const tag = `aioson/crp-checkpoint-${checkpoint.replaceAll('_', '-')}:${Date.now().toString(36)}`;
      docker(['build', '--file', '-', '--tag', tag, temporary], `FROM ${baseTag}\nLABEL aioson.crp.checkpoint="${checkpoint}"\n`);
      const next = JSON.parse(docker(['image', 'inspect', tag]))[0];
      assert.deepEqual(next.RootFS.Layers, baseLayers);
      selectedImage = next.Id;
      const oldId = JSON.parse(docker(['inspect', target]))[0].Id;
      const marker = join(temporary, checkpoint + '.json');
      const driver = fileURLToPath(new URL('../app-runtime/release-upgrade.cjs', import.meta.url));
      const wrapper = `const fs=require('fs'),cp=require('child_process');
const wanted=${JSON.stringify(checkpoint)};
const runDocker=(args,input)=>{
 const r=cp.spawnSync('docker',args,{input,encoding:'utf8',maxBuffer:16*1024*1024,timeout:180000});
 if(r.status!==0)throw new Error('actual Docker checkpoint operation failed');
 let data={};if(input)data=JSON.parse(input);
 const op=args.at(-1);
 const hit=wanted==='paused'?args[0]==='pause':wanted==='restart_suppressed'?args[0]==='update'&&args[1]==='--restart=no':wanted==='commit'?op==='release-journal'&&data.phase==='commit_admitted':wanted==='legacy_stopped'?op==='release-kill':wanted==='converted'?op==='release-convert':wanted==='renamed'?args[0]==='rename':wanted==='created'?args[0]==='create':wanted==='network_connected'?args[0]==='network'&&args[1]==='connect':args[0]==='start';
 if(hit){fs.writeFileSync(${JSON.stringify(marker)},JSON.stringify({checkpoint:wanted,oldId:${JSON.stringify(oldId)}}),{mode:0o600});process.kill(process.pid,'SIGKILL')}
 return r.stdout.trim();
};
require(${JSON.stringify(driver)}).upgradeRelease({container:${JSON.stringify(target)},image:${JSON.stringify(selectedImage)}},{runDocker}).then(result=>process.exit(result.phase==='pending_busy'?6:4)).catch(()=>process.exit(5));`;
      let interrupted;
      for (let attempt = 0; attempt < 60; attempt++) {
        interrupted = spawnSync(process.execPath, ['-e', wrapper], { encoding: 'utf8', timeout: 180000 });
        if (interrupted.status !== 6) break;
        await new Promise((done) => setTimeout(done, 2500));
      }
      assert.notEqual(interrupted.status, 0);
      assert.deepEqual(JSON.parse(await fs.readFile(marker, 'utf8')), { checkpoint, oldId }, 'the real controller must reach its checkpoint');
      const named = spawnSync('docker', ['inspect', target], { encoding: 'utf8', timeout: 15000 });
      // After rename several retained generations exist: bind recovery to the
      // exact admitted ID rather than guessing by a backup's name suffix.
      let admission;
      for (let attempt = 0; attempt < 60; attempt++) {
        admission = runAdmission(false, selectedImage, named.status === 0 ? undefined : oldId);
        if (admission.phase !== 'pending_busy') break;
        await new Promise((done) => setTimeout(done, 2500));
      }
      assert.notEqual(admission.phase, 'pending_busy', 'busy operations must settle before resuming, without forced cancellation');
      await health(true);
      const recovered = verify();
      assert.deepEqual(recovered.identities, converted.identities);
      assert.equal(JSON.parse(docker(['inspect', target]))[0].Image, selectedImage);
      checks.push({ action: 'real_release_controller_killed_and_resumed_at_checkpoint', checkpoint, identicalProductLayers: true, ok: true });
    }
    const before = verify(); const id = JSON.parse(docker(['inspect', target]))[0].Id;
    runAdmission(false, selectedImage);
    assert.equal(JSON.parse(docker(['inspect', target]))[0].Id, id);
    assert.equal(verify().mainPid, before.mainPid);
    checks.push({ action: 'repeat_same_release_keeps_container_main_pid_and_identities', ok: true });
  } finally {
    assert.equal(resolve(dirname(temporary)), resolve(tmpdir())); assert.ok(basename(temporary).startsWith('crp-release-checkpoints-'));
    await fs.rm(temporary, { recursive: true, force: true });
  }
}
const evidence = { mode, engine, target, image, checks, identities: rebooted.identities, historicalExposure: rebooted.historicalExposure };
const output = arg('--output'); if (output) await fs.writeFile(output, JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence, null, 2));
