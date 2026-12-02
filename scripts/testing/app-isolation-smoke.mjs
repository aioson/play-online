#!/usr/bin/env node
// Destructive only to explicitly named disposable benches. Never use on a tenant.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { join, dirname, basename, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';

const value = (name, fallback) => {
  const inline = process.argv.find((arg) => arg.startsWith(name + '='));
  if (inline) return inline.slice(name.length + 1);
  const at = process.argv.indexOf(name); return at < 0 ? fallback : process.argv[at + 1];
};
const target = value('--target', 'aioson-crp-native');
const src = '/opt/aioson/play-online-src';
const root = '/opt/aioson/play-online';
const script = `${src}/scripts/testing/app-isolation-smoke.mjs`;
if (!process.argv.includes('--prepare')) {
  assert.ok(['fresh', 'lifecycle', 'migration', 'boot'].includes(value('--scenario', 'fresh')));
  assert.ok(['native', 'release'].includes(value('--mode', 'native')));
  assert.ok(['mariadb', 'mysql', 'postgresql'].includes(value('--engine', 'mariadb')));
  if (value('--mode', 'native') === 'release') assert.notEqual(value('--engine', 'mariadb'), 'postgresql', 'release image intentionally supports MySQL/MariaDB only');
}

if (!process.argv.includes('--inside') && !process.argv.includes('--prepare') && !process.argv.includes('--git-server')) {
  const scenario = value('--scenario', 'fresh');
  const mode = value('--mode', 'native'); const engine = value('--engine', 'mariadb');
  assert.match(target, /^aioson-crp-[a-z0-9-]+$/);
  const exists = process.argv.includes('--stack-ready') || spawnSync('docker', ['inspect', target], { stdio: 'ignore', timeout: 10000 }).status === 0;
  if (['migration', 'boot'].includes(scenario) || !exists) {
    const distributedTarget = ['migration', 'boot'].includes(scenario) ? `${target}-${scenario}-${engine}-${Date.now().toString(36)}` : target;
    const args = [scenario === 'migration' ? 'scripts/testing/app-isolation-upgrade-stack.mjs' : 'scripts/testing/app-isolation-stack.mjs', `--mode=${mode}`, `--engine=${engine}`, `--target=${distributedTarget}`, `--image=${value('--image', 'aioson/crp-release:dev')}`];
    if (scenario !== 'migration') args.push(`--scenario=${scenario}`);
    if (value('--output')) args.push(`--output=${value('--output')}`);
    execFileSync(process.execPath, args, { stdio: 'inherit' });
    process.exit();
  }
}

if (process.argv.includes('--git-server')) {
  const directory = '/var/tmp/crp-github';
  const repo = `${directory}/repos/acme/crp-repository`;
  await fs.mkdir(`${directory}/seed`, { recursive: true, mode: 0o700 });
  let credentials;
  try { credentials = JSON.parse(await fs.readFile(`${directory}/credentials.json`, 'utf8')); }
  catch {
    credentials = { installer: randomBytes(24).toString('base64url'), other: randomBytes(24).toString('base64url') };
    await fs.writeFile(`${directory}/credentials.json`, JSON.stringify(credentials), { mode: 0o600 });
  }
  try { await fs.stat(`${directory}/ca.crt`); }
  catch { execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=github.com', '-addext', 'subjectAltName=DNS:github.com', '-keyout', `${directory}/key.pem`, '-out', `${directory}/ca.crt`], { stdio: 'ignore' }); }
  try { await fs.stat(`${repo}/HEAD`); }
  catch {
    const seed = `${directory}/seed`;
    await fs.writeFile(`${seed}/package.json`, JSON.stringify({ name: 'crp-private', version: '1.0.0', type: 'module', scripts: { postinstall: 'node check.mjs hook', build: 'node check.mjs build', start: 'node main.mjs' } }));
    await fs.writeFile(`${seed}/package-lock.json`, JSON.stringify({ name: 'crp-private', version: '1.0.0', lockfileVersion: 3, packages: { '': { name: 'crp-private', version: '1.0.0', hasInstallScript: true } } }));
    await fs.writeFile(`${seed}/manifest.json`, JSON.stringify({ name: 'Private runtime', manifest_schema_version: '2.1', targets: ['vps'], workers: [{ name: 'jobs', command: 'node worker.mjs', memory: '128M' }] }));
    await fs.writeFile(`${seed}/check.mjs`, `import fs from 'node:fs';
export function check(stage) {
  if (process.env.AIOSON_GIT_TOKEN) throw new Error('repository token reached app environment');
  const config = fs.readFileSync('.git/config', 'utf8');
  if (config.includes('credential.helper') || /https:\\/\\/[^/]*@/.test(config)) throw new Error('credential in delivered remote');
  let denied = false; try { fs.accessSync('/opt/aioson/play-online/.env', fs.constants.R_OK); } catch { denied = true; }
  if (!denied) throw new Error('private repository app has read access to platform env');
  fs.writeFileSync(stage + '.private-proof.json', JSON.stringify({ stage, uid: process.getuid(), tokenInEnv: false, platformDenied: denied }));
}
if (process.argv[1]?.endsWith('check.mjs')) check(process.argv[2]);`);
    await fs.writeFile(`${seed}/main.mjs`, "import {check} from './check.mjs'; import http from 'node:http'; check('main'); http.createServer((req,res)=>res.end('private-ok')).listen(Number(process.env.PORT),'127.0.0.1');");
    await fs.writeFile(`${seed}/worker.mjs`, "import {check} from './check.mjs'; check('worker'); setInterval(()=>{},1000);");
    execFileSync('git', ['init', '--initial-branch=main', seed], { stdio: 'ignore' });
    execFileSync('git', ['-C', seed, 'add', '.']);
    execFileSync('git', ['-C', seed, '-c', 'user.email=crp@example.test', '-c', 'user.name=CRP', 'commit', '-m', 'initial private fixture'], { stdio: 'ignore' });
    await fs.mkdir(`${directory}/repos/acme`, { recursive: true });
    execFileSync('git', ['clone', '--bare', seed, repo], { stdio: 'ignore' });
  }
  const requests = [];
  const { createServer } = await import('node:https');
  createServer({ key: await fs.readFile(`${directory}/key.pem`), cert: await fs.readFile(`${directory}/ca.crt`) }, (req, res) => {
    if (req.url === '/__bench/log') { res.end(JSON.stringify(requests)); return; }
    if (req.url === '/__bench/advance') {
      const seed = `${directory}/seed`;
      const require = createRequire(import.meta.url);
      require('node:fs').writeFileSync(`${seed}/main.mjs`, "import {check} from './check.mjs'; import http from 'node:http'; import fs from 'node:fs'; import {spawn} from 'node:child_process'; check('main'); const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{detached:true,stdio:'ignore'}); child.unref(); fs.writeFileSync('detached.pid',String(child.pid)); http.createServer((req,res)=>res.end('private-ok')).listen(Number(process.env.PORT),'127.0.0.1');");
      execFileSync('git', ['-C', seed, 'add', '.']);
      execFileSync('git', ['-C', seed, '-c', 'user.email=crp@example.test', '-c', 'user.name=CRP', 'commit', '--allow-empty', '-m', `fixture update ${Date.now()}`], { stdio: 'ignore' });
      execFileSync('git', ['-C', seed, 'push', repo, 'main'], { stdio: 'ignore' });
      res.end(execFileSync('git', ['-C', seed, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim());
      return;
    }
    const decoded = Buffer.from((req.headers.authorization ?? '').replace(/^Basic /, ''), 'base64').toString();
    const accepted = decoded === `x-access-token:${credentials.installer}`;
    requests.push({ path: req.url, account: accepted ? 'installer' : decoded ? 'other_or_invalid' : 'anonymous' });
    if (!accepted) { res.writeHead(401, { 'www-authenticate': 'Basic realm="synthetic-github"' }); res.end(); return; }
    const url = new URL(req.url, 'https://github.com');
    const child = spawn('/usr/lib/git-core/git-http-backend', [], { env: { PATH: '/usr/bin:/bin', GIT_PROJECT_ROOT: `${directory}/repos`, GIT_HTTP_EXPORT_ALL: '1', REQUEST_METHOD: req.method, QUERY_STRING: url.search.slice(1), PATH_INFO: url.pathname, CONTENT_TYPE: req.headers['content-type'] ?? '', CONTENT_LENGTH: req.headers['content-length'] ?? '', REMOTE_USER: 'installer' }, stdio: ['pipe', 'pipe', 'ignore'] });
    req.pipe(child.stdin);
    let pending = Buffer.alloc(0);
    let headersSent = false;
    child.stdout.on('data', (chunk) => {
      if (headersSent) { res.write(chunk); return; }
      pending = Buffer.concat([pending, chunk]);
      const at = pending.indexOf('\r\n\r\n');
      if (at < 0) return;
      for (const line of pending.subarray(0, at).toString().split('\r\n')) {
        const colon = line.indexOf(':');
        if (colon < 0) continue;
        const name = line.slice(0, colon); const val = line.slice(colon + 1).trim();
        if (name.toLowerCase() === 'status') res.statusCode = Number(val.slice(0, 3));
        else res.setHeader(name, val);
      }
      headersSent = true;
      res.write(pending.subarray(at + 4));
    });
    child.once('error', () => { res.statusCode = 502; res.end(); });
    child.once('close', () => res.end());
  }).listen(443, '0.0.0.0');
  await new Promise(() => {});
}
if (process.platform !== 'linux' || !process.argv.includes('--inside')) {
  if (!/^aioson-crp-[a-z0-9-]+$/.test(target)) throw new Error('use a disposable aioson-crp-* target');
  execFileSync('docker', ['exec', target, 'mkdir', '-p', `${src}/scripts/testing`]);
  execFileSync('docker', ['cp', fileURLToPath(import.meta.url), `${target}:${script}`], { stdio: 'inherit' });
  execFileSync('docker', ['exec', target, 'node', '-e', `const fs=require('fs');const file=${JSON.stringify(src + '/.env.crp-private-proof')};if(!fs.existsSync(file))fs.writeFileSync(file,'CRP_PRIVATE=sentinel\\n',{mode:0o600});fs.chmodSync(file,0o600);`]);
  if (value('--scenario', 'fresh') === 'lifecycle') {
    const server = 'aioson-crp-github';
    try { execFileSync('docker', ['inspect', server], { stdio: 'ignore' }); }
    catch { execFileSync('docker', ['run', '-d', '--name', server, 'aioson/dev-vps:22.04', 'sleep', 'infinity'], { stdio: 'ignore' }); }
    const serverState = JSON.parse(execFileSync('docker', ['inspect', server], { encoding: 'utf8' }))[0].State;
    if (!serverState.Running) execFileSync('docker', ['start', server], { stdio: 'ignore' });
    execFileSync('docker', ['cp', fileURLToPath(import.meta.url), `${server}:/tmp/crp-smoke.mjs`]);
    try { execFileSync('docker', ['exec', server, 'curl', '--silent', '--fail', '--insecure', 'https://127.0.0.1/__bench/log'], { stdio: 'ignore' }); }
    catch { execFileSync('docker', ['exec', '-d', server, 'node', '/tmp/crp-smoke.mjs', '--inside', '--git-server']); }
    const targetNetwork = Object.keys(JSON.parse(execFileSync('docker', ['inspect', target], { encoding: 'utf8' }))[0].NetworkSettings.Networks)[0];
    let serverNetworks = JSON.parse(execFileSync('docker', ['inspect', server], { encoding: 'utf8' }))[0].NetworkSettings.Networks;
    if (!serverNetworks[targetNetwork]) {
      execFileSync('docker', ['network', 'connect', targetNetwork, server]);
      serverNetworks = JSON.parse(execFileSync('docker', ['inspect', server], { encoding: 'utf8' }))[0].NetworkSettings.Networks;
    }
    const ip = serverNetworks[targetNetwork].IPAddress;
    // Only an IPv4 inside the target's own bridge subnet may enter /etc/hosts;
    // Docker hands out 172.x first, then 192.168.x once that pool is used up.
    const quad = (value) => value.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
    assert.match(ip, /^(?:\d{1,3}\.){3}\d{1,3}$/);
    const subnets = JSON.parse(execFileSync('docker', ['network', 'inspect', targetNetwork], { encoding: 'utf8' }))[0].IPAM.Config.map((entry) => entry.Subnet).filter((subnet) => /^(?:\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(subnet || ''));
    assert.ok(subnets.some((subnet) => { const [base, bits] = subnet.split('/'); const size = 2 ** (32 - Number(bits)); return Math.floor(quad(ip) / size) === Math.floor(quad(base) / size); }), 'synthetic GitHub address must belong to the target bridge network');
    const temporary = await fs.mkdtemp(join(tmpdir(), 'crp-public-ca-'));
    for (let attempt = 0; attempt < 30; attempt++) {
      try { execFileSync('docker', ['cp', `${server}:/var/tmp/crp-github/ca.crt`, `${temporary}/ca.crt`], { stdio: 'ignore' }); break; }
      catch { await new Promise((done) => setTimeout(done, 100)); }
    }
    execFileSync('docker', ['cp', `${temporary}/ca.crt`, `${target}:/usr/local/share/ca-certificates/crp-github.crt`]);
    const credentials = execFileSync('docker', ['exec', server, 'cat', '/var/tmp/crp-github/credentials.json'], { encoding: 'utf8' });
    await fs.writeFile(`${temporary}/credentials.json`, credentials, { mode: 0o600 });
    execFileSync('docker', ['cp', `${temporary}/credentials.json`, `${target}:${root}/logs/crp-github-credentials.json`]);
    execFileSync('docker', ['exec', target, 'chown', 'aioson:aioson', `${root}/logs/crp-github-credentials.json`]);
    execFileSync('docker', ['exec', target, 'chmod', '0600', `${root}/logs/crp-github-credentials.json`]);
    execFileSync('docker', ['exec', target, 'node', '-e', `const fs=require('fs');const file='/etc/hosts';const lf=String.fromCharCode(10);const kept=fs.readFileSync(file,'utf8').split(lf).filter(line=>!line.trim().replaceAll(String.fromCharCode(9),' ').split(' ').includes('github.com'));fs.writeFileSync(file,kept.join(lf)+lf+${JSON.stringify(ip + ' github.com')}+lf);`]);
    execFileSync('docker', ['exec', target, 'update-ca-certificates'], { stdio: 'ignore' });
    const resolved = execFileSync('docker', ['exec', target, 'getent', 'hosts', 'github.com'], { encoding: 'utf8' }).trim();
    assert.equal(resolved.split(/\s/)[0], ip, 'never authenticate until github.com resolves to the synthetic server');
    assert.equal(resolve(dirname(temporary)), resolve(tmpdir()));
    assert.ok(basename(temporary).startsWith('crp-public-ca-'));
    await fs.rm(temporary, { recursive: true, force: true });
  }
  const result = execFileSync('docker', ['exec', '-u', 'aioson', '-e', 'INTERNAL_API_SECRET=crp-platform-sentinel', target, 'node', script, '--inside', '--scenario', value('--scenario', 'fresh'), '--engine', value('--engine', 'mariadb'), '--mode', value('--mode', 'native')], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  const evidence = JSON.parse(result);
  const output = value('--output', null);
  if (output) await fs.writeFile(output, JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify({ target, entry: evidence.entry, checks: evidence.checks.length, apps: [...new Set(evidence.checks.map((row) => row.slug).filter(Boolean))], result: 'passed', output }, null, 2));
  process.exit(0);
}

const module = (path) => import(pathToFileURL(`${src}/${path}`).href);
if (process.argv.includes('--prepare')) {
  assert.equal(process.getuid(), 0, 'preparation requires root on a disposable bench');
  execFileSync('mariadb', [], { input: "CREATE DATABASE IF NOT EXISTS play; CREATE USER IF NOT EXISTS 'aioson'@'127.0.0.1' IDENTIFIED BY 'crp-bench-only'; GRANT ALL PRIVILEGES ON *.* TO 'aioson'@'127.0.0.1' WITH GRANT OPTION;" });
  await fs.mkdir(root, { recursive: true });
  const env = 'DATABASE_URL=mysql://aioson:crp-bench-only@127.0.0.1:3306/play\nINTERNAL_API_SECRET=crp-platform-sentinel\nCADDY_ADMIN_URL=unix:///run/aioson/caddy/admin.sock\n';
  await fs.writeFile(`${root}/.env`, env, { mode: 0o600 });
  const require = createRequire(import.meta.url);
  const { account } = require('/usr/local/lib/aioson/app-runtime/identity-store.cjs');
  const service = account('aioson');
  await fs.chown(`${root}/.env`, service.uid, service.gid);
  execFileSync('pnpm', ['--filter', './apps/core', 'prisma:migrate:deploy:mysql'], { cwd: src, env: { ...process.env, DATABASE_URL: 'mysql://aioson:crp-bench-only@127.0.0.1:3306/play' }, stdio: 'inherit' });
  execFileSync('node', ['/usr/local/lib/aioson/app-runtime/broker.cjs', '--initialize'], { stdio: 'inherit' });
  const broker = spawn('node', ['/usr/local/lib/aioson/app-runtime/broker.cjs'], { cwd: '/', detached: true, stdio: ['ignore', 'ignore', 'ignore'] });
  broker.unref();
  process.exit(0);
}

assert.notEqual(process.getuid(), 0, 'the normal core entry must run as the platform user');
const { loadCliConfig } = await module('apps/core/dist/cli/config.js');
const { buildCliServices } = await module('apps/core/dist/cli/services-factory.js');
const { services, shutdown } = await buildCliServices(loadCliConfig({ root }));
const evidence = { scenario: value('--scenario', 'fresh'), entry: 'buildCliServices -> LifecycleInstall -> isolated adapters -> app + worker', checks: [] };
let api;
try {
  assert.equal((await services.runtime.status()).ready, true);
  for (const slug of ['crp-alpha', 'crp-beta']) {
    if (await services.prisma.app.findUnique({ where: { slug } })) {
      const result = await services.uninstall.uninstall({ slug, actorUserId: 'crp-smoke' });
      assert.equal(result.ok, true);
      assert.deepEqual(result.partialFailures, []);
    }
    const orphan = (await services.runtime.status()).apps.find((app) => app.slug === slug && app.phase !== 'retired');
    if (orphan) await services.runtime.request('purge', {}, { appId: orphan.appId, slug }, { timeoutMs: 60000 });
  }
  const fixture = join(root, 'tarballs', 'crp-fixture');
  await fs.mkdir(fixture, { recursive: true });
  // The same probe executes in npm hooks, build, migration, main and worker.
  const probe = `import fs from 'node:fs';
import net from 'node:net';
import http from 'node:http';
const denied = async (task) => { try { await task(); return false; } catch { return true; } };
const connect = (options) => new Promise((resolve, reject) => {
  const socket = net.connect(options, () => { socket.destroy(); resolve(); });
  socket.on('error', reject);
});
export async function probe(stage) {
  const root = ${JSON.stringify(root)};
  const own = process.env.PLAY_APP_SLUG || process.cwd().split('/').pop();
  const peer = own === 'crp-alpha' ? 'crp-beta' : 'crp-alpha';
  const data = { stage, pid: process.pid, uid: process.getuid(), gid: process.getgid(), groups: process.getgroups(),
    rootEnv: await denied(() => fs.accessSync(root + '/.env', fs.constants.R_OK)),
    platformWrite: await denied(() => fs.accessSync(root + '/.env', fs.constants.W_OK)),
    sourcePrivate: await denied(() => fs.accessSync(${JSON.stringify(src + '/.env.crp-private-proof')}, fs.constants.R_OK)),
    sourceWrite: await denied(() => fs.accessSync(${JSON.stringify(src + '/apps/core/package.json')}, fs.constants.W_OK)),
    platformProc: await denied(() => fs.accessSync('/proc/' + process.env.CRP_PLATFORM_PID + '/environ', fs.constants.R_OK)),
    platformSignal: await denied(() => process.kill(Number(process.env.CRP_PLATFORM_PID), 0)),
    control: await denied(() => fs.accessSync(root + '/.runtime-control', fs.constants.R_OK)),
    dumps: await denied(() => fs.accessSync(root + '/dumps', fs.constants.R_OK)),
    certificates: await denied(() => fs.accessSync('/var/lib/caddy/.local/share/caddy', fs.constants.R_OK)),
    peerRead: await denied(() => fs.accessSync(root + '/apps/' + peer + '/.env', fs.constants.R_OK)),
    peerWrite: await denied(() => fs.accessSync(root + '/apps/' + peer + '/.env', fs.constants.W_OK)),
    peerSignal: process.env.CRP_PEER_PID ? await denied(() => process.kill(Number(process.env.CRP_PEER_PID), 0)) : true,
    caddy: await denied(() => connect({ path: '/run/aioson/caddy/admin.sock' })),
    caddyLoopback: await denied(() => connect({ host: '127.0.0.1', port: 2019 })),
    broker: await denied(() => connect({ path: '/run/aioson/app-runtime.sock' })),
    ownConfig: stage === 'main' || stage === 'worker' ? fs.readFileSync('.env', 'utf8').includes('OWN_VALUE=works') : true,
    noRootEnv: process.env.INTERNAL_API_SECRET !== 'crp-platform-sentinel',
    privileges: fs.readFileSync('/proc/self/status', 'utf8').match(/^(?:CapEff|CapBnd|NoNewPrivs):.*$/gm)
  };
  fs.writeFileSync(stage + '.probe.json', JSON.stringify(data));
  for (const [key, value] of Object.entries(data)) if (typeof value === 'boolean' && !value) throw new Error('boundary failed: ' + key);
  return data;
}
if (process.argv[1]?.endsWith('probe.mjs')) await probe(process.argv[2]);
`;
  const pkg = { name: 'crp-probe', version: '1.0.0', type: 'module', scripts: { postinstall: 'node probe.mjs hook', build: 'node probe.mjs build', start: 'node main.mjs' } };
  await fs.writeFile(join(fixture, 'package.json'), JSON.stringify(pkg));
  await fs.writeFile(join(fixture, 'package-lock.json'), JSON.stringify({ name: pkg.name, version: pkg.version, lockfileVersion: 3, packages: { '': { name: pkg.name, version: pkg.version, hasInstallScript: true } } }));
  await fs.writeFile(join(fixture, 'probe.mjs'), probe);
  await fs.writeFile(join(fixture, 'preloader.cjs'), `const fs = require('node:fs');
let rootEnv = false; try { fs.accessSync(${JSON.stringify(root + '/.env')}, fs.constants.R_OK); } catch { rootEnv = true; }
if (!rootEnv || process.getuid() === 0) throw new Error('preloader executed with platform privileges');
fs.writeFileSync('preload.probe.json', JSON.stringify({ stage: 'preload', uid: process.getuid(), gid: process.getgid(), groups: process.getgroups(), rootEnv }));`);
  await fs.writeFile(join(fixture, 'main.mjs'), "import {probe} from './probe.mjs'; import http from 'node:http'; await probe('main'); http.createServer((req,res)=>res.end('ok')).listen(Number(process.env.PORT),'127.0.0.1');");
  await fs.writeFile(join(fixture, 'worker.mjs'), "import {probe} from './probe.mjs'; await probe('worker'); setInterval(()=>{},1000);");
  const archive = join(root, 'tarballs', 'crp-fixture.tgz');
  execFileSync('tar', ['-czf', archive, '-C', fixture, '.']);
  for (const slug of ['crp-alpha', 'crp-beta']) {
    const result = await services.install.install({ manifest: { slug, name: slug, version: '1.0.0', manifest_schema_version: '2.1', targets: ['vps'], workers: [{ name: 'jobs', command: 'node worker.mjs', memory: '128M' }] }, source: archive, hostname: slug + '.localhost', actorUserId: 'crp-smoke', env: { OWN_VALUE: 'works', NODE_OPTIONS: '--require=./preloader.cjs', CRP_PLATFORM_PID: String(process.pid), PLAY_APP_SLUG: slug }, database: { plan: 'play_server', engine: value('--engine', 'mariadb') }, installRoot: root, readyTimeoutMs: 15000 });
    assert.equal(result.ok, true, JSON.stringify(result, (_, value) => typeof value === 'bigint' ? String(value) : value));
    evidence.checks.push({ action: 'catalog_install', slug, ok: true });
    let publicBody;
    for (let attempt = 0; attempt < 20; attempt++) {
      try { publicBody = execFileSync('curl', ['--silent', '--show-error', '--fail', '--insecure', '--location', '--max-time', '2', '--resolve', `${slug}.localhost:80:127.0.0.1`, '--resolve', `${slug}.localhost:443:127.0.0.1`, `http://${slug}.localhost/`], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', NO_PROXY: '*' }, stdio: ['ignore', 'pipe', 'pipe'] }); if (publicBody === 'ok') break; }
      catch { /* Local certificate issuance may need a moment. */ }
      await new Promise((done) => setTimeout(done, 250));
    }
    assert.equal(publicBody, 'ok', 'the normal install hostname must reach the app through Caddy');
    evidence.checks.push({ action: 'catalog_public_hostname_through_caddy', slug, ok: true });

    assert.equal(await fetch('http://127.0.0.1:' + result.port).then((response) => response.text()), 'ok');
  }
  const { IsolatedScriptRunner } = await module('apps/core/dist/app-runtime/script-runner.js');
  const scripts = new IsolatedScriptRunner(services.runtime);
  for (const slug of ['crp-alpha', 'crp-beta']) {
    const app = await services.runtime.app(slug);
    const peer = await services.runtime.app(slug === 'crp-alpha' ? 'crp-beta' : 'crp-alpha');
    const peerMain = JSON.parse(await services.runtime.file(peer, 'read', 'main.probe.json'));
    const ownEnv = (await services.envWriter.read(join(root, 'apps', slug, '.env'))).values;
    const peerEnv = (await services.envWriter.read(join(root, 'apps', peer.slug, '.env'))).values;
    const ownDb = new URL(ownEnv.DATABASE_URL);
    const peerDb = new URL(peerEnv.DATABASE_URL);
    const postgres = value('--engine', 'mariadb') === 'postgresql';
    const sqlArgs = postgres ? ['--no-psqlrc', '--host', ownDb.hostname, '--port', ownDb.port || '5432', '--username', decodeURIComponent(ownDb.username), '--dbname', ownDb.pathname.slice(1)] : ['--protocol=TCP', '--host', ownDb.hostname, '--port', ownDb.port || '3306', '--user', decodeURIComponent(ownDb.username), ownDb.pathname.slice(1)];
    const sqlEnv = { [postgres ? 'PGPASSWORD' : 'MYSQL_PWD']: decodeURIComponent(ownDb.password) };
    const ownQuery = await scripts.run({ cwd: join(root, 'apps', slug), command: postgres ? 'psql' : 'mariadb', args: [...sqlArgs, postgres ? '-c' : '-e', 'CREATE TABLE crp_proof (id INT PRIMARY KEY); INSERT INTO crp_proof VALUES (1); SELECT * FROM crp_proof;'], env: sqlEnv });
    assert.equal(ownQuery.exitCode, 0, ownQuery.stderr);
    const peerQuery = await scripts.run({ cwd: join(root, 'apps', slug), command: postgres ? 'psql' : 'mariadb', args: postgres ? [...sqlArgs.slice(0, -1), peerDb.pathname.slice(1), '-c', 'SELECT * FROM crp_proof'] : [...sqlArgs, '-e', `SELECT * FROM ${peerDb.pathname.slice(1)}.crp_proof`], env: sqlEnv });
    assert.notEqual(peerQuery.exitCode, 0);
    assert.match(peerQuery.stderr, /denied/i);
    evidence.checks.push({ slug, action: 'own_database_write_and_peer_denial', ok: true });
    const run = await scripts.run({ cwd: join(root, 'apps', slug), command: 'node', args: ['probe.mjs', 'migration'], env: { CRP_PLATFORM_PID: String(process.pid), PLAY_APP_SLUG: slug } });
    assert.equal(run.exitCode, 0, run.stderr);
    // Recheck after the peer exists in both directions.
    await scripts.run({ cwd: join(root, 'apps', slug), command: 'node', args: ['probe.mjs', 'peer'], env: { CRP_PLATFORM_PID: String(process.pid), CRP_PEER_PID: String(peerMain.pid), PLAY_APP_SLUG: slug } }).then((result) => assert.equal(result.exitCode, 0, result.stderr));
    const link = await scripts.run({ cwd: join(root, 'apps', slug), command: 'node', args: ['-e', `require('fs').symlinkSync(${JSON.stringify(root + '/.env')}, 'root-env-link')`] });
    assert.equal(link.exitCode, 0, link.stderr);
    await assert.rejects(services.runtime.file(app, 'write', 'root-env-link', { content: 'TAINT=1' }), { code: 'file_operation_failed' });
    for (const stage of ['preload', 'hook', 'build', 'migration', 'main', 'worker', 'peer']) {
      const proof = JSON.parse(await services.runtime.file(app, 'read', `${stage}.probe.json`));
      assert.notEqual(proof.uid, process.getuid());
      assert.deepEqual(proof.groups, [proof.gid]);
      evidence.checks.push({ slug, ...proof });
    }
  }
  const client = services.caddy.admin;
  await client.postRoute({ '@id': 'crp-proof', handle: [{ handler: 'static_response', body: 'protected' }] });
  assert.equal((await client.getRoute('crp-proof'))['@id'], 'crp-proof');
  await client.deleteRoute('crp-proof');
  await assert.rejects(fetch('http://127.0.0.1:2019/config/'));
  assert.equal((await fs.readFile(join(root, '.env'), 'utf8')).includes('TAINT'), false);
  evidence.checks.push({ action: 'owner_caddy_route', ok: true });
  if (value('--scenario', 'fresh') === 'lifecycle') {
    process.env.LOG_LEVEL = 'silent';
    const { startApiServer } = await module('apps/core/dist/api/server.js');
    const liveApi = await fetch('http://127.0.0.1:5181/health').then((response) => response.ok).catch(() => false);
    if (!liveApi) api = await startApiServer({ services, sharedSecret: process.env.INTERNAL_API_SECRET, port: 5181 });
    const call = async (procedure, input, query = false) => {
      const response = await fetch(`http://127.0.0.1:5181/trpc/${procedure}${query ? '?input=' + encodeURIComponent(JSON.stringify(input)) : ''}`, { method: query ? 'GET' : 'POST', headers: { 'content-type': 'application/json', 'x-internal-auth': process.env.INTERNAL_API_SECRET, 'x-actor-user': 'crp-smoke' }, ...(query ? {} : { body: JSON.stringify(input) }) });
      const body = await response.json();
      if (!response.ok || body.error) throw new Error(`${procedure}: ${body.error?.message ?? response.status}`);
      return body.result.data;
    };
    const slug = 'crp-repository';
    const old = await services.prisma.app.findUnique({ where: { slug } });
    if (old) assert.equal((await call('apps.uninstall', { slug, actorUserId: 'crp-smoke' })).ok, true);
    const credentials = JSON.parse(await fs.readFile(join(root, 'logs', 'crp-github-credentials.json'), 'utf8'));
    const { sealGitHubToken } = await module('apps/core/dist/lifecycle/github-token-crypto.js');
    await services.prisma.gitHubConnection.updateMany({ data: { isActive: false } });
    for (const [login, token] of Object.entries(credentials)) {
      const data = { accessToken: sealGitHubToken(token, process.env.INTERNAL_API_SECRET), isActive: login === 'installer' };
      await services.prisma.gitHubConnection.upsert({ where: { githubLogin: login }, create: { githubLogin: login, ...data }, update: data });
    }
    const prepared = await call('repositoryInstall.begin', { slug, repoUrl: 'https://github.com/acme/crp-repository', branch: 'main', actorUserId: 'crp-smoke' });
    await assert.rejects(call('apps.stop', { slug, actorUserId: 'crp-smoke' }), /app_busy/);
    assert.equal((await call('repositoryInstall.finish', { slug, lease: prepared.lease, actorUserId: 'crp-smoke', bindingId: 'synthetic-binding', bindingStatus: 'origin_pending', authUrl: 'https://auth.example.test' })).ready, true);
    const boundEnv = (await services.envWriter.read(join(root, 'apps', slug, '.env'))).values;
    assert.equal(boundEnv.VITE_AIOSON_AUTH_URL, 'https://auth.example.test');
    assert.equal(boundEnv.VITE_AIOSON_AUTH_BINDING_ID, 'synthetic-binding');
    assert.equal(await fetch(`http://127.0.0.1:${prepared.port}`).then((response) => response.text()), 'private-ok');
    evidence.checks.push({ action: 'private_repository_install_over_http', appId: prepared.appId, ok: true });
    await call('appWorkers.stop', { slug, name: 'jobs' });
    assert.equal((await call('apps.restart', { slug, actorUserId: 'crp-smoke' })).ok, true);
    const app = await services.runtime.app(slug);
    const worker = await services.prisma.backgroundWorker.findFirst({ where: { appId: BigInt(prepared.appId), name: 'jobs' } });
    assert.equal(worker.desiredState, 'stopped');
    assert.notEqual((await services.runtime.request('describe', { name: `${slug}.worker.jobs` }, app))?.status, 'online');
    const alpha = await services.runtime.app('crp-alpha');
    const alphaEnv = (await services.envWriter.read(join(root, 'apps', alpha.slug, '.env'))).values;
    const alphaDb = new URL(alphaEnv.DATABASE_URL);
    const postgres = value('--engine', 'mariadb') === 'postgresql';
    const writer = scripts.run({ cwd: join(root, 'apps', alpha.slug), command: postgres ? 'psql' : 'mariadb', args: postgres ? ['--no-psqlrc', '--host', alphaDb.hostname, '--port', alphaDb.port || '5432', '--username', decodeURIComponent(alphaDb.username), '--dbname', alphaDb.pathname.slice(1), '-c', 'INSERT INTO crp_proof VALUES (20); SELECT pg_sleep(2); INSERT INTO crp_proof VALUES (21);'] : ['--protocol=TCP', '--host', alphaDb.hostname, '--port', alphaDb.port || '3306', '--user', decodeURIComponent(alphaDb.username), alphaDb.pathname.slice(1), '-e', 'INSERT INTO crp_proof VALUES (20); SELECT SLEEP(2); INSERT INTO crp_proof VALUES (21);'], env: { [postgres ? 'PGPASSWORD' : 'MYSQL_PWD']: decodeURIComponent(alphaDb.password) } });
    let observedWriter = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if ((await services.runtime.status()).operations?.some((operation) => operation.slug === alpha.slug && operation.jobs > 0)) { observedWriter = true; break; }
      await new Promise((done) => setTimeout(done, 20));
    }
    assert.equal(observedWriter, true);
    await assert.rejects(call('apps.stop', { slug: alpha.slug, actorUserId: 'crp-smoke' }), /app_busy/);
    assert.equal((await writer).exitCode, 0, 'the database writer must finish without forced cancellation');
    evidence.checks.push({ action: 'live_database_mutation_excludes_lifecycle_without_cancellation', ok: true });
    const env = (await services.envWriter.read(join(root, 'apps', slug, '.env'))).values;
    await call('apps.env.set', { slug, actorUserId: 'crp-smoke', values: { ...env, OWN_VALUE: 'changed' }, restart: true });
    assert.equal((await services.envWriter.read(join(root, 'apps', slug, '.env'))).values.OWN_VALUE, 'changed');
    await services.runtime.file(app, 'write', '.git/hooks/post-checkout', { content: '#!/bin/sh\nprintenv AIOSON_GIT_TOKEN > stolen-token\n' });
    const chmod = await scripts.run({ cwd: join(root, 'apps', slug), command: 'chmod', args: ['+x', '.git/hooks/post-checkout'] });
    assert.equal(chmod.exitCode, 0);
    await services.prisma.gitHubConnection.updateMany({ data: { isActive: false } });
    await services.prisma.gitHubConnection.update({ where: { githubLogin: 'other' }, data: { isActive: true } });
    const nextCommit = execFileSync('curl', ['--silent', '--fail', 'https://github.com/__bench/advance'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } }).trim();
    const deployed = await call('deploy.trigger', { slug });
    assert.equal(deployed.ok, true, JSON.stringify(deployed));
    assert.equal(deployed.commitHash, nextCommit);
    assert.equal(await services.runtime.file(app, 'exists', 'stolen-token'), false);
    const ownConfig = await services.runtime.file(app, 'read', '.git/config');
    const requests = JSON.parse(execFileSync('curl', ['--silent', '--fail', 'https://github.com/__bench/log'], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' } }));
    assert.ok(requests.filter((row) => row.account === 'installer').length >= 2);
    assert.equal(requests.some((row) => row.account === 'other_or_invalid'), false);
    for (const token of Object.values(credentials)) {
      assert.equal(ownConfig.includes(token), false);
      assert.equal(JSON.stringify(await services.prisma.deployLog.findMany({ where: { appId: BigInt(prepared.appId) } }), (_, val) => typeof val === 'bigint' ? String(val) : val).includes(token), false);
    }
    assert.notEqual((await services.runtime.request('describe', { name: `${slug}.worker.jobs` }, app))?.status, 'online');
    evidence.checks.push({ action: 'redeploy_uses_installer_and_ignores_poisoned_git', commit: nextCommit, stoppedWorkerPreserved: true, ok: true });
    const peerPort = (await services.prisma.appPort.findFirst({ where: { app: { slug: 'crp-beta' } } })).port;
    const peerBefore = await fetch('http://127.0.0.1:' + peerPort).then((response) => response.status);
    const identity = (await services.runtime.status()).apps.find((row) => row.appId === app.appId);
    assert.equal((await call('apps.stop', { slug, actorUserId: 'crp-smoke' })).ok, true);
    assert.equal((await call('apps.start', { slug, actorUserId: 'crp-smoke' })).ok, true);
    await call('appWorkers.logs', { slug, name: 'jobs', lines: 10 }, true);
    assert.equal((await call('apps.uninstall', { slug, actorUserId: 'crp-smoke' })).ok, true);
    assert.equal(await services.prisma.app.findUnique({ where: { slug } }), null);
    assert.equal(peerBefore, 200);
    assert.equal(await fetch('http://127.0.0.1:' + peerPort).then((response) => response.status), 200);
    const remaining = [];
    for (const pid of (await fs.readdir('/proc')).filter((pid) => /^[0-9]+$/.test(pid))) {
      const status = await fs.readFile(`/proc/${pid}/status`, 'utf8').catch(() => '');
      if (!/^State:\s+Z/m.test(status) && Number(status.match(/^Uid:\s+(\d+)/m)?.[1]) === identity.uid) remaining.push(pid);
    }
    assert.deepEqual(remaining, [], 'uninstall must leave no detached process of the app identity');
    evidence.checks.push({ action: 'lifecycle_and_worker_logs_over_http', ok: true });
  }
  console.log(JSON.stringify(evidence, null, 2));
} finally {
  await api?.close();
  await services.audit.flush();
  await shutdown();
}
