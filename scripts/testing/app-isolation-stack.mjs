#!/usr/bin/env node
// Disposable production-stack harness. Persistent state stays in named Docker
// volumes; no existing workstation services or tenant volumes are removed.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve, basename } from 'node:path';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
const arg = (name, fallback) => { const inline = process.argv.find((item) => item.startsWith(name + '=')); if (inline) return inline.slice(name.length + 1); const at = process.argv.indexOf(name); return at < 0 ? fallback : process.argv[at + 1]; };
const mode = arg('--mode', 'release');
const engine = arg('--engine', 'mariadb');
const image = arg('--image', 'aioson/crp-release:dev');
const imageId = JSON.parse(execFileSync('docker', ['image', 'inspect', image], { encoding: 'utf8', timeout: 15000 }))[0].Id;
const target = arg('--target', `aioson-crp-${mode}-${engine}-${imageId.slice(7, 15)}`);
const scenario = arg('--scenario', 'fresh');
const root = '/opt/aioson/play-online';
const src = '/opt/aioson/play-online-src';
assert.match(target, /^aioson-crp-[a-z0-9-]+$/);
assert.ok(['native', 'release'].includes(mode));
assert.ok(['mariadb', 'mysql', 'postgresql'].includes(engine));
assert.ok(['fresh', 'boot', 'lifecycle'].includes(scenario));
assert.ok(mode !== 'release' || engine !== 'postgresql');
const docker = (args, input) => {
  const result = spawnSync('docker', args, { input, encoding: typeof input === 'object' && Buffer.isBuffer(input) ? undefined : 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 300000 });
  if (result.error) throw new Error(`Docker step failed: ${args[0]} ${args[1] || ''} (${result.error.code || result.error.name})`, { cause: result.error });
  if (result.status !== 0) throw new Error(`Docker step failed: ${args[0]} ${args[1] || ''} (${String(result.stderr).slice(-1200)})`);
  return result.stdout;
};
const exists = (name) => spawnSync('docker', ['inspect', name], { stdio: 'ignore', timeout: 10000 }).status === 0;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const checks = [];
if (exists(target)) {
  const current = JSON.parse(docker(['inspect', target]))[0];
  assert.equal(current.Config.Labels?.['aioson.crp.image'], imageId, 'choose a new disposable target for a different build');
  assert.equal(current.Config.Labels?.['aioson.crp.engine'], engine);
}
if (!exists(target)) {
  const network = target + '-net';
  const db = target + '-db';
  const password = randomBytes(24).toString('hex');
  const admin = randomBytes(24).toString('hex');
  const url = engine === 'postgresql' ? `postgresql://aioson:${password}@${db}:5432/play` : `mysql://aioson:${password}@${db}:3306/play`;
  const temporary = await fs.mkdtemp(join(tmpdir(), 'crp-stack-env-'));
  const dbEnv = join(temporary, 'database'); const playEnv = join(temporary, 'play');
  const env = `DATABASE_URL=${url}\nINTERNAL_API_SECRET=crp-platform-sentinel\nPLAY_EDGE_TARGET=127.0.0.1\nPLAY_DOMAIN=play.localhost\nCADDY_ADMIN_URL=unix:///run/aioson/caddy/admin.sock\n${engine === 'postgresql' ? '' : `PLAY_DB_ADMIN_URL=mysql://root:${admin}@${db}:3306/mysql\n`}`;
  try {
    await fs.writeFile(dbEnv, engine === 'postgresql' ? `POSTGRES_USER=aioson\nPOSTGRES_PASSWORD=${password}\nPOSTGRES_DB=play\n` : `MYSQL_ROOT_PASSWORD=${admin}\nMYSQL_DATABASE=play\nMYSQL_USER=aioson\nMYSQL_PASSWORD=${password}\n`, { mode: 0o600 });
    await fs.writeFile(playEnv, env, { mode: 0o600 });
    docker(['network', 'create', network]);
    // Native PostgreSQL is the distro package: Ubuntu 22.04 ships server and
    // pg_dump 14 together, and the uninstall dump refuses a newer server.
    docker(['run', '-d', '--name', db, '--network', network, '--env-file', dbEnv, '--mount', `type=volume,source=${db}-data,target=${engine === 'postgresql' ? '/var/lib/postgresql/data' : '/var/lib/mysql'}`, engine === 'mariadb' ? 'mariadb:11' : engine === 'mysql' ? 'mysql:8.4' : 'postgres:14']);
    if (mode === 'release') {
      docker(['run', '-d', '--name', target, '--label', `aioson.crp.image=${imageId}`, '--label', `aioson.crp.engine=${engine}`, '--network', network, '--env-file', playEnv, '--mount', `type=volume,source=${target}-data,target=${root}`, '--mount', `type=volume,source=${target}-caddy,target=/var/lib/caddy`, '--mount', `type=volume,source=${target}-admission,target=/var/lib/aioson-app-runtime`, imageId]);
    } else {
      const source = target + '-src';
      const seed = target + '-source-seed';
      docker(['run', '--name', seed, '--entrypoint', '/bin/true', '--mount', `type=volume,source=${source},target=${src}`, imageId]);
      docker(['run', '-d', '--name', target, '--label', `aioson.crp.image=${imageId}`, '--label', `aioson.crp.engine=${engine}`, '--privileged', '--cgroupns=host', '--tmpfs', '/run', '--tmpfs', '/run/lock', '--tmpfs', '/tmp', '--network', network, '--mount', 'type=bind,source=/sys/fs/cgroup,target=/sys/fs/cgroup', '--mount', `type=volume,source=${source},target=${src}`, '--mount', `type=volume,source=${target}-data,target=${root}`, '--mount', `type=volume,source=${target}-caddy,target=/var/lib/caddy`, 'aioson/dev-vps:22.04', '/lib/systemd/systemd']);
      const binary = spawnSync('docker', ['cp', `${seed}:/usr/local/bin/caddy`, '-'], { maxBuffer: 128 * 1024 * 1024 }).stdout;
      docker(['cp', '-', `${target}:/usr/local/bin`], binary);
      docker(['cp', playEnv, `${target}:${root}/.env`]);
      docker(['exec', target, 'bash', '-c', `set -eu
getent passwd aioson >/dev/null || useradd --system --user-group --home-dir '${root}' --shell /usr/sbin/nologin aioson
getent passwd caddy >/dev/null || useradd --system --user-group --home-dir /var/lib/caddy --shell /usr/sbin/nologin caddy
command -v setfacl >/dev/null || (apt-get update -qq && apt-get install -y --no-install-recommends acl)
install -d -m 0700 -o aioson -g aioson /var/log/aioson-play-online
install -d -m 1777 /run/lock
chown -R aioson:aioson '${src}'
chmod -R o-w '${src}'
chown aioson:aioson '${root}/.env'
chmod 0600 '${root}/.env'
install -d -m 0755 /usr/local/lib/aioson/app-runtime
install -m 0644 '${src}'/scripts/app-runtime/*.cjs /usr/local/lib/aioson/app-runtime/
install -d -m 0755 -o caddy -g caddy /etc/caddy /var/lib/caddy /var/log/caddy
install -m 0644 -o caddy -g caddy '${src}/scripts/caddy.json.stub' /etc/caddy/caddy.json
install -d -m 0751 /run/aioson
install -d -m 2750 -o caddy -g aioson /run/aioson/caddy
install -m 0644 '${src}/scripts/systemd/caddy.service' '${src}/scripts/systemd/aioson-app-runtime.service' '${src}/scripts/systemd/aioson-play-online.service' /etc/systemd/system/
node /usr/local/lib/aioson/app-runtime/upgrade.cjs protect-caddy --root '${root}' --service-user aioson
`]);
      // Initialization may move the service user's home. Do that before any
      // commands run under that account during database preparation.
      docker(['exec', target, 'node', '/usr/local/lib/aioson/app-runtime/broker.cjs', '--initialize']);
      // MySQL and MariaDB initialize through a temporary socket-only server.
      // Wait for the final TCP listener before issuing a grant or migrating.
      const databaseProbe = engine === 'postgresql'
        ? ['pg_isready', '-h', '127.0.0.1', '-U', 'aioson', '-d', 'play']
        : [engine === 'mysql' ? 'mysqladmin' : 'mariadb-admin', '--protocol=tcp', '--host=127.0.0.1', '--connect-timeout=2', '--silent', 'ping'];
      const databaseDeadline = Date.now() + 300000;
      let databaseReady = false;
      while (Date.now() < databaseDeadline) {
        const probe = spawnSync('docker', ['exec', db, ...databaseProbe], { stdio: 'ignore', timeout: 10000 });
        if (!probe.error && probe.status === 0) {
          databaseReady = true;
          break;
        }
        await sleep(1000);
      }
      assert.equal(databaseReady, true, `${engine} did not start accepting TCP connections`);
      if (engine !== 'postgresql') docker(['exec', db, 'sh', '-c', `MYSQL_PWD="$MYSQL_ROOT_PASSWORD" ${engine === 'mysql' ? 'mysql' : 'mariadb'} -uroot -e "GRANT ALL PRIVILEGES ON *.* TO 'aioson'@'%' WITH GRANT OPTION"`]);
      if (engine === 'postgresql') {
        docker(['exec', '-u', 'aioson', '-w', src, '--env-file', playEnv, target, 'pnpm', '--filter', './apps/core', 'prisma:generate:postgres']);
      }
      docker(['exec', '-u', 'aioson', '-w', src, '--env-file', playEnv, target, 'pnpm', '--filter', './apps/core', engine === 'postgresql' ? 'prisma:migrate:deploy:postgres' : 'prisma:migrate:deploy:mysql']);
      docker(['exec', target, 'systemctl', 'daemon-reload']);
      docker(['exec', target, 'systemctl', 'enable', '--now', 'caddy.service', 'aioson-app-runtime.service', 'aioson-play-online.service']);
    }
  } finally {
    assert.equal(resolve(dirname(temporary)), resolve(tmpdir())); assert.ok(basename(temporary).startsWith('crp-stack-env-'));
    await fs.rm(temporary, { recursive: true, force: true });
  }
}
let ready = false;
for (let attempt = 0; attempt < 180; attempt++) {
  try {
    docker(['exec', target, 'curl', '--silent', '--fail', 'http://127.0.0.1:5181/health']);
    const status = JSON.parse(docker(['exec', '-u', 'aioson', target, 'node', `${src}/apps/core/dist/cli/index.js`, 'isolation', 'status', '--json']));
    if (status.ready) { ready = true; break; }
  } catch { /* Entry startup, SQL migrations and Caddy readiness are bounded. */ }
  await sleep(1000);
}
assert.equal(ready, true, 'normal core boot must be alive and isolation ready');
checks.push({ action: 'normal_entrypoint_health_and_isolation', ok: true });
{
  execFileSync(process.execPath, ['scripts/testing/app-isolation-smoke.mjs', '--stack-ready', `--mode=${mode}`, `--engine=${engine}`, `--target=${target}`, `--scenario=${scenario === 'boot' ? 'fresh' : scenario}`, `--output=.aioson/context/features/canal-repositorio/stack-${mode}-${engine}-${scenario}.json`], { stdio: 'inherit' });
  checks.push({ action: 'production_factory_catalog_private_boundaries_public_http', ok: true });
}
if (scenario === 'boot') {
  docker(['exec', '-u', 'aioson', target, 'node', `${src}/apps/core/dist/cli/index.js`, 'stop', 'crp-beta', '--actor', 'crp-smoke']);
  const inspect = `
const {loadCliConfig}=await import('${src}/apps/core/dist/cli/config.js');
const {buildCliServices}=await import('${src}/apps/core/dist/cli/services-factory.js');
const {services:s,shutdown}=await buildCliServices(loadCliConfig());
try {
 const status=await s.runtime.status();
 const alpha=await s.runtime.app('crp-alpha');
 const main=await s.pm2.describe('crp-alpha');
 const stopped=await s.pm2.describe('crp-beta');
 const row=await s.prisma.appPort.findFirstOrThrow({where:{app:{slug:'crp-alpha'},processName:'default'}});
 const body=await fetch('http://127.0.0.1:'+row.port).then(r=>r.text());
 const proof=JSON.parse(await s.runtime.file(alpha,'read','main.probe.json'));
 const worker=await s.prisma.backgroundWorker.findFirstOrThrow({where:{app:{slug:'crp-alpha'},name:'jobs'}});
 const workerProcess=await s.pm2.describe('crp-alpha.worker.jobs');
 console.log(JSON.stringify({ready:status.ready,online:main?.status==='online',stopped:stopped?.status!=='online',workerStopped:worker.desiredState==='stopped'&&workerProcess?.status!=='online',http:body==='ok',uid:proof.uid,pid:main?.pid,denied:proof.rootEnv&&proof.sourcePrivate&&proof.sourceWrite&&proof.control&&proof.caddy}));
} finally {await shutdown();}`;
  docker(['exec', '-u', 'aioson', target, 'node', '--input-type=module', '-e', `const {loadCliConfig}=await import('${src}/apps/core/dist/cli/config.js');const c=loadCliConfig();const r=await fetch('http://127.0.0.1:5181/trpc/appWorkers.stop',{method:'POST',headers:{'content-type':'application/json','x-internal-auth':c.internalApiSecret,'x-actor-user':'crp-smoke'},body:JSON.stringify({slug:'crp-alpha',name:'jobs'})});if(!r.ok)process.exit(1);`]);
  docker(['restart', target]);
  let restored = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    try {
      const out = docker(['exec', '-u', 'aioson', target, 'node', '--input-type=module', '-e', inspect]);
      const status = JSON.parse(out);
      if (status.ready && status.online && status.stopped && status.workerStopped && status.http && status.denied && status.uid >= 50000) { restored = true; break; }
    } catch { /* Protected boot can take a moment. */ }
    await sleep(1000);
  }
  assert.equal(restored, true);
  checks.push({ action: 'reboot_restores_running_and_keeps_stopped', ok: true });
  const beforeRepeat = JSON.parse(docker(['exec', '-u', 'aioson', target, 'node', '--input-type=module', '-e', inspect]));
  docker(['exec', '-u', 'aioson', target, 'node', `${src}/apps/core/dist/cli/index.js`, 'isolation', '--resume', '--json']);
  const afterRepeat = JSON.parse(docker(['exec', '-u', 'aioson', target, 'node', '--input-type=module', '-e', inspect]));
  assert.equal(afterRepeat.pid, beforeRepeat.pid);
  assert.equal(afterRepeat.uid, beforeRepeat.uid);
  assert.equal(afterRepeat.workerStopped, true);
  checks.push({ action: 'repeated_protected_restore_keeps_pid_identity_and_stopped_worker', ok: true });
  docker(['exec', target, 'mv', '--', '/usr/bin/setpriv', '/usr/bin/setpriv.crp-disabled']);
  try {
    docker(['restart', target]);
    let blocked = false;
    for (let attempt = 0; attempt < 90; attempt++) {
      try {
        docker(['exec', target, 'curl', '--silent', '--fail', 'http://127.0.0.1:5181/health']);
        const out = docker(['exec', '-u', 'aioson', target, 'node', '--input-type=module', '-e', `const {loadCliConfig}=await import('${src}/apps/core/dist/cli/config.js');const {buildCliServices}=await import('${src}/apps/core/dist/cli/services-factory.js');const {services:s,shutdown}=await buildCliServices(loadCliConfig());try{const status=await s.runtime.status();console.log(JSON.stringify({ready:status.ready,reasons:status.reasons}));}finally{await shutdown()}`]);
        const status = JSON.parse(out);
        const live = JSON.parse(docker(['exec', target, 'node', '-e', `const fs=require('fs');const rows=fs.readdirSync('/proc').filter(n=>/^\\d+$/.test(n)).flatMap(n=>{try{const s=fs.readFileSync('/proc/'+n+'/status','utf8');const uid=Number(s.match(/^Uid:\\s+(\\d+)/m)?.[1]);return uid>=50000&&uid<=60000&&!/^State:\\s+Z/m.test(s)?[n]:[]}catch{return[]}});console.log(JSON.stringify(rows));`]));
        if (!status.ready && status.reasons.some((reason) => ['setpriv_unavailable', 'isolation_primitives_unavailable'].includes(reason)) && live.length === 0) { blocked = true; break; }
      } catch { /* Management and the blocked broker start independently. */ }
      await sleep(1000);
    }
    assert.equal(blocked, true, 'missing setpriv must block all app UIDs while management responds');
    checks.push({ action: 'missing_primitive_blocks_before_first_app_instruction_with_management_alive', ok: true });
  } finally {
    docker(['exec', target, 'mv', '--', '/usr/bin/setpriv.crp-disabled', '/usr/bin/setpriv']);
  }
  docker(['exec', target, 'node', '/usr/local/lib/aioson/app-runtime/broker.cjs', '--initialize']);
  docker(['exec', '-u', 'aioson', target, 'node', `${src}/apps/core/dist/cli/index.js`, 'isolation', '--resume', '--json']);
  const recovered = JSON.parse(docker(['exec', '-u', 'aioson', target, 'node', '--input-type=module', '-e', inspect]));
  assert.equal(recovered.ready && recovered.online && recovered.stopped && recovered.workerStopped && recovered.denied, true);
  assert.equal(recovered.uid, beforeRepeat.uid);
  checks.push({ action: 'explicit_recovery_restores_only_intended_protected_processes', ok: true });
}
const evidence = { mode, engine, target, scenario, image: JSON.parse(docker(['inspect', target]))[0].Image, checks };
const output = arg('--output'); if (output) await fs.writeFile(output, JSON.stringify(evidence, null, 2));
console.log(JSON.stringify(evidence, null, 2));
