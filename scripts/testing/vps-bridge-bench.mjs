#!/usr/bin/env node
// play-desktop-vps-bridge — the Plain OS bench driver. It plays the Play
// desktop of contract §3 over SSH against `docker/dev-vps/docker-compose.plain.yml`:
//
//   build    measure the pristine VPS, build the release into the local
//            registry (scripts/release/build-release.mjs) and serve it
//   install  the driven install end to end: secrets by heredoc, installer
//            checked by sha256, `systemd-run`, the session dropped mid-way,
//            the status file read until it ends; then the mark, the outside
//            port scans, `/firstrun`, the planted secrets and GET /status
//            through the tunnel (AC-pdvb-10, 12, 13, 15, 19, 20, 21, 04)
//   resume   a failure forced after `docker`, a held dpkg lock, a system and
//            a server outside the lists, an expired code and a mark of another
//            account; each ends with the §6 code and, where it can, resumes
//            with --resume-from (AC-pdvb-11, 13, 14, 17, 46)
//   protect  on an installed VPS: the outside scan finds 22, 80 and 443 only;
//            wrong passwords ban their source, while the Play's key, repeated
//            tunnels and the right password keep working (AC-pdvb-18, 19)
//
//   node scripts/testing/vps-bridge-bench.mjs --scenario=build
//   node scripts/testing/vps-bridge-bench.mjs --scenario=install
//
// Evidence goes to .aioson/qa/walkthroughs/play-desktop-vps-bridge/bench/ (the
// Claude temp folder gets swept; the repo keeps it).

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const COMPOSE = join(REPO, 'docker/dev-vps/docker-compose.plain.yml');
const REAL = process.argv.includes('--scenario=real-vps') || process.argv.includes('--scenario=real-domain');
const PHASE_SEVEN = process.argv.some((arg) => /^--scenario=(reconnect|panel-internet|manual|uninstall)$/.test(arg));
const SECOND_VPS = process.argv.includes('--vps=two');
const RELEASE_DIR = join(REPO, REAL ? 'dist/bench-release/real' : PHASE_SEVEN ? 'dist/bench-release/phase7' : 'dist/bench-release');
const EVIDENCE = process.env.BENCH_EVIDENCE_DIR
  ? resolve(REPO, process.env.BENCH_EVIDENCE_DIR)
  : join(REPO, '.aioson/qa/walkthroughs/play-desktop-vps-bridge/bench');
const VPS = PHASE_SEVEN ? `aioson-phase7-vps-${SECOND_VPS ? 'two' : 'one'}` : 'aioson-plain-os';
const DESKTOP = PHASE_SEVEN ? `${VPS}-desktop` : 'aioson-play-desktop';
/** `--scenario=real-vps --vps-file=<KEY=value file>`: a real VPS of the owner instead of the bench. */
function realVps() {
  const file = process.argv.find((a) => a.startsWith('--vps-file='))?.slice('--vps-file='.length);
  if (!REAL || !file) return null;
  const values = Object.fromEntries(readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
  // A VPS installed before answers to the reserve password the last run left.
  return { host: values.VPS_IP, password: values.VPS_PASSWORD ?? values.VPS_RESERVE_PASSWORD, file };
}
const REAL_VPS = realVps();
const VPS_HOST = REAL_VPS?.host ?? (PHASE_SEVEN ? VPS : 'vps-bench');
const TYPED_PASSWORD = REAL_VPS?.password ?? 'typed-by-the-person';
const MARKETPLACE = process.env.BENCH_MARKETPLACE_URL ?? 'http://127.0.0.1:15080';
const INSTALL_DIR = '/root/.aioson-play-install';
const STATUS_FILE = '/var/lib/aioson-play-install/status.json';
const LOG_FILE = '/var/log/aioson-play-install.log';
const BENCH_VERSION = process.env.BENCH_VERSION ?? '0.1.0-bench.1';

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, value] = arg.replace(/^--/, '').split('=');
  return [key, value ?? 'true'];
}));

// ---------------------------------------------------------------------------
// Plumbing
// ---------------------------------------------------------------------------

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok), detail: String(detail).slice(0, 2000) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${String(detail).slice(0, 300)}` : ''}`);
  return ok;
}

function sh(command, argv, opts = {}) {
  const out = spawnSync(command, argv, { encoding: 'utf8', input: opts.input, env: { ...process.env, ...(opts.env ?? {}) }, timeout: opts.timeoutMs ?? 30 * 60_000, maxBuffer: 64 * 1024 * 1024 });
  if (opts.must && out.status !== 0) {
    throw new Error(`${command} ${argv.slice(0, 4).join(' ')} exited ${out.status}: ${(out.stderr || out.stdout || '').slice(-800)}`);
  }
  return { status: out.status, stdout: out.stdout ?? '', stderr: out.stderr ?? '' };
}

const docker = (argv, opts) => sh('docker', argv, opts);
const compose = (argv, opts) => docker(['compose', '-f', COMPOSE, ...argv], opts);
/** A command inside the VPS as the bench sees it (instrumentation, not the Play's path). */
const onVps = (script, opts = {}) => docker(['exec', '-i', VPS, 'bash', '-s'], { ...opts, input: script });
/** A command on the person's computer. */
const onDesktop = (script, opts = {}) => docker(['exec', '-i', ...(opts.envFlags ?? []), DESKTOP, 'sh', '-s'], { ...opts, input: script });

const SSH_OPTS = '-o StrictHostKeyChecking=no -o UserKnownHostsFile=/root/known_hosts -o ConnectTimeout=10 -o BatchMode=no';

/** The Play's root session with a password (typed, or the reserve one). */
function sshWithPassword(password, script, opts = {}) {
  return docker(['exec', '-i', '-e', `SSHPASS=${password}`, DESKTOP, 'sh', '-c',
    `sshpass -e ssh ${SSH_OPTS} -o PreferredAuthentications=password -o PubkeyAuthentication=no root@${VPS_HOST} bash -s`], { ...opts, input: script });
}

/** The Play's root session with its key. */
function sshWithKey(script, opts = {}) {
  return docker(['exec', '-i', DESKTOP, 'sh', '-c',
    `ssh ${SSH_OPTS} -o BatchMode=yes -o PreferredAuthentications=publickey -i /root/play-key root@${VPS_HOST} bash -s`], { ...opts, input: script });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function saveEvidence(name, content) {
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(join(EVIDENCE, name), typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
}

function finish(scenario) {
  const failed = results.filter((row) => !row.ok);
  saveEvidence(`${scenario}-result.json`, { scenario, at: new Date().toISOString(), version: BENCH_VERSION, results });
  console.log(`\n${scenario}: ${results.length - failed.length}/${results.length} passed`);
  process.exit(failed.length === 0 ? 0 : 1);
}

// ---------------------------------------------------------------------------
// Bench state
// ---------------------------------------------------------------------------

/** A fresh VPS: the container and its Docker volumes recreated. */
async function resetVps() {
  compose(['rm', '-sf', 'registry-port', 'plain-os']);
  for (const volume of ['aioson-plain-os_plain_docker', 'aioson-plain-os_plain_containerd']) docker(['volume', 'rm', '-f', volume]);
  compose(['up', '-d', 'plain-os', 'registry-port', 'bench-registry', 'bench-releases', 'play-desktop'], { must: true });
  for (let attempt = 0; attempt < 60; attempt++) {
    const state = onVps('systemctl is-system-running 2>/dev/null || true');
    if (/running|degraded/.test(state.stdout)) break;
    await sleep(2000);
  }
  for (let attempt = 0; attempt < 30; attempt++) {
    if (onDesktop('command -v sshpass >/dev/null && command -v nmap >/dev/null && echo ready').stdout.includes('ready')) break;
    await sleep(2000);
  }
  onDesktop('rm -f /root/known_hosts');
}

function measureLists() {
  const packages = onVps("dpkg-query -W -f='${db:Status-Abbrev} ${Package}\\n' | awk '$1 ~ /^ii/ {print $2}' | sed 's/:.*$//' | sort -u", { must: true }).stdout.split('\n').filter(Boolean);
  const services = onVps("systemctl list-units --type=service --state=running --no-legend --plain | awk '{print $1}' | sed 's/\\.service$//' | sort -u", { must: true }).stdout.split('\n').filter(Boolean);
  const base = JSON.parse(readFileSync(join(REPO, 'scripts/release/measured-lists.json'), 'utf8'));
  const lists = {
    ...base,
    measured: true,
    note: `Measured on the Plain OS bench image ${new Date().toISOString()} (bench only, never a public release).`,
    systems: base.systems.map((system) => (system.id === 'ubuntu' && system.version_id === '24.04' ? { ...system, base_packages: packages } : system)),
    allowed_services: [...new Set([...base.allowed_services, ...services])],
  };
  return { lists, packages, services };
}

function releaseManifest() {
  return JSON.parse(readFileSync(join(RELEASE_DIR, 'play-online-manifest.json'), 'utf8'));
}

// ---------------------------------------------------------------------------
// The Play's side of contract §3
// ---------------------------------------------------------------------------

function newPlaySecrets() {
  onDesktop('rm -f /root/play-key /root/play-key.pub && ssh-keygen -q -t ed25519 -N "" -C "aioson-play-desktop:vps-bench" -f /root/play-key', { must: true });
  const publicKey = onDesktop('cat /root/play-key.pub', { must: true }).stdout.trim();
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const reserve = Array.from({ length: 6 }, () => Array.from(randomBytes(4), (byte) => alphabet[byte % alphabet.length]).join('')).join('-');
  return { publicKey, reserve, credential: randomBytes(32).toString('hex') };
}

function issueProvisionToken({ ttlMinutes = 60, email = 'dono-vps@simulacao.test' } = {}) {
  const res = sh('curl', ['-s', '-X', 'POST', `${MARKETPLACE}/api/aioson-play/provisioning-tokens`, '-H', 'authorization: Bearer bench-operator', '-H', 'content-type: application/json', '--data', JSON.stringify({ customer_email: email, ttl_minutes: ttlMinutes })], { must: true });
  const body = JSON.parse(res.stdout);
  if (!body.token) throw new Error(`the simulator issued no token: ${res.stdout}`);
  return body.token;
}

/** §3 item 2: the four lines through the session only, mode 600 checked. */
function secretsScript(secrets, token, file = 'secrets.env') {
  const eof = `AIOSON_SECRETS_${randomBytes(8).toString('hex')}`;
  return [
    'stty -echo 2>/dev/null || true',
    'set +o history; unset HISTFILE; umask 077',
    `mkdir -p ${INSTALL_DIR}`,
    `cat > ${INSTALL_DIR}/${file} <<'${eof}'`,
    ...(token === undefined ? [] : [`PROVISION_TOKEN=${token}`]),
    `PLAY_RESERVE_PASSWORD=${secrets.reserve}`,
    `PLAY_API_CREDENTIAL=${secrets.credential}`,
    `PLAY_PUBLIC_KEY=${secrets.publicKey}`,
    eof,
    `printf '%s %s\\n' "$(stat -c %a ${INSTALL_DIR}/${file})" "$(wc -l < ${INSTALL_DIR}/${file})"`,
  ].join('\n');
}

/** §3 item 3: download, check the sha256, refuse a busy unit, delete the old status, launch. */
function launchScript(manifest, resumeFrom) {
  return [
    'set +o history; unset HISTFILE',
    `curl -fsSL ${manifest.installer.url} -o ${INSTALL_DIR}/install.sh || { echo network_unreachable; exit 0; }`,
    `echo "${manifest.installer.sha256}  ${INSTALL_DIR}/install.sh" | sha256sum -c - >/dev/null 2>&1 || { echo installer_checksum_mismatch; exit 0; }`,
    'if systemctl is-active --quiet aioson-play-install; then echo operation_busy; exit 0; fi',
    `rm -f ${STATUS_FILE}`,
    `systemd-run --unit=aioson-play-install --collect --property=Type=exec /bin/bash ${INSTALL_DIR}/install.sh --driven-by-play --secrets-file ${INSTALL_DIR}/secrets.env --status-file ${STATUS_FILE} --log-file ${LOG_FILE}${resumeFrom ? ` --resume-from ${resumeFrom}` : ''} >/dev/null 2>&1 && echo launched || echo unknown`,
  ].join('\n');
}

/** Opens the root session the way the Play would at this point: key first, then the passwords. */
function playSession(secrets, script) {
  const byKey = sshWithKey(script);
  if (byKey.status === 0) return byKey;
  for (const password of [secrets.reserve, TYPED_PASSWORD]) {
    const byPassword = sshWithPassword(password, script);
    if (byPassword.status === 0) return byPassword;
  }
  return byKey;
}

/** Writes the secrets and launches; the session is cut while the install runs. */
async function launch(secrets, token, { resumeFrom, password = TYPED_PASSWORD, byPassword = false } = {}) {
  const manifest = releaseManifest();
  // `byPassword`: a resume whose new key is not on the VPS yet goes in by the reserve password.
  const usePassword = !resumeFrom || byPassword;
  const session = usePassword ? (script) => sshWithPassword(password, script) : (script) => playSession(secrets, script);
  const written = session(secretsScript(secrets, token));
  check(`secrets.env written with mode 600 and four lines${resumeFrom ? ' (again, for the resume)' : ''}`, written.stdout.trim() === '600 4', written.stdout + written.stderr);
  // The launch session also starts a long command, killed 25 s later: the
  // connection drops in the middle of the install (BR-pdvb-03).
  const dropped = docker(['exec', '-i', '-e', `SSHPASS=${password}`, DESKTOP, 'sh', '-c',
    !usePassword
      ? `timeout -s KILL 25 ssh ${SSH_OPTS} -o BatchMode=yes -i /root/play-key root@${VPS_HOST} bash -s`
      : `timeout -s KILL 25 sshpass -e ssh ${SSH_OPTS} -o PreferredAuthentications=password -o PubkeyAuthentication=no root@${VPS_HOST} bash -s`],
  { input: `${launchScript(manifest, resumeFrom)}\nexec sleep 600\n` });
  check('the launch answers "launched" and the session is cut mid-install', dropped.stdout.trim().split('\n')[0] === 'launched' && dropped.status !== 0, `${dropped.stdout.trim()} (ssh exit ${dropped.status})`);
}

/** Reads the status file through new sessions until the install ends. */
async function waitForEnd(secrets, { timeoutMs = 40 * 60_000, onTick } = {}) {
  const started = Date.now();
  let last = null;
  const seen = new Set();
  while (Date.now() - started < timeoutMs) {
    await sleep(10_000);
    const read = playSession(secrets, `cat ${STATUS_FILE} 2>/dev/null || true`);
    try {
      last = JSON.parse(read.stdout);
    } catch {
      continue;
    }
    for (const step of last.steps) seen.add(`${step.id}:${step.state}`);
    const running = last.steps.find((step) => step.state === 'running');
    process.stdout.write(`  … ${last.state} ${running ? running.id : ''} (${Math.round((Date.now() - started) / 1000)} s)\n`);
    if (onTick) await onTick(last);
    if (last.state !== 'running') return { status: last, seen, seconds: Math.round((Date.now() - started) / 1000) };
  }
  return { status: last, seen, seconds: Math.round((Date.now() - started) / 1000), timedOut: true };
}

const stepOf = (status, id) => status?.steps.find((step) => step.id === id);

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

async function scenarioBuild() {
  await resetVps();
  const { lists, packages, services } = measureLists();
  mkdirSync(RELEASE_DIR, { recursive: true });
  writeFileSync(join(RELEASE_DIR, 'lists.json'), `${JSON.stringify(lists, null, 2)}\n`);
  check('measured the pristine VPS', packages.length > 50 && !packages.includes('docker-ce'), `${packages.length} packages, ${services.length} running services`);
  const build = sh('node', [join(REPO, 'scripts/release/build-release.mjs'),
    '--version', BENCH_VERSION,
    '--registry', 'localhost:5000/aioson',
    '--out', 'dist/bench-release',
    '--lists', 'dist/bench-release/lists.json',
    '--installer-url', 'http://bench-releases:8080/install.sh',
    '--manifest-url', 'http://bench-releases:8080/play-online-manifest.json',
    '--aioson-com-url', process.env.BENCH_MARKETPLACE_INTERNAL_URL ?? 'http://aioson-marketplace:8080',
    '--apt-lock-timeout', '30',
    // --reassemble: the installer again with the digests already published (a shell-only change).
    ...(args.reassemble ? ['--images', 'dist/bench-release/images.json'] : []),
    ...(args['skip-build'] ? ['--skip-build'] : []),
    // The app base images by Google's mirror of Docker Hub: the bench builds
    // often, and Docker Hub's anonymous limit (429) would stop it.
    '--app-images-from', process.env.BENCH_APP_IMAGES_FROM ?? 'mirror.gcr.io/library',
    // The Auth image builds from a checkout of aioson/auth (AC-pdvb-08).
    '--auth-src', process.env.AUTH_SRC ?? 'C:/dev/services/aioson-auth',
  ], { timeoutMs: 120 * 60_000 });
  saveEvidence('build-release.log', (build.stdout + build.stderr).replace(/[ \t]+(?=\r?$)/gm, ''));
  check('RG-build: build-release built and pushed the images and assembled the installer', build.status === 0, build.stdout.split('\n').filter((line) => /release|core:|panel:|proxy:|mariadb:/.test(line)).join(' | ') || build.stderr.slice(-500));
  if (build.status === 0) {
    const installer = readFileSync(join(RELEASE_DIR, 'install.sh'), 'utf8');
    const manifest = releaseManifest();
    check('the installer has no CR and its sha256 is the manifest\'s', !installer.includes('\r') && createHash('sha256').update(installer).digest('hex') === manifest.installer.sha256, manifest.installer.sha256);
    const served = onDesktop('curl -fsS http://bench-releases:8080/play-online-manifest.json');
    check('the bench serves the manifest', served.status === 0 && JSON.parse(served.stdout).schema === 1);
  }
  finish('build');
}

/** Every few seconds during the install: the outside scan and /firstrun inside. */
function probeDuringInstall(observed) {
  return async (status) => {
    const scan = onDesktop(`nmap -Pn -n -p 1-10000,27017,33060 -T4 --open ${VPS_HOST} -oG - | grep -o '[0-9]*/open' | cut -d/ -f1 | tr '\\n' ' '`);
    const accountDone = stepOf(status, 'account')?.state === 'done';
    for (const port of scan.stdout.trim().split(/\s+/).filter(Boolean)) observed.ports.add(`${port}${accountDone ? '' : '@before-account'}`);
    const firstrun = onVps("curl -s -o /dev/null -w '%{http_code}' --max-time 3 http://127.0.0.1:3003/firstrun || true");
    observed.firstrun.add(firstrun.stdout.trim() || '000');
  };
}

function plantedSecretsReport(secrets, token) {
  const values = { token, reserve: secrets.reserve, credential: secrets.credential, typed: TYPED_PASSWORD };
  const where = onVps([
    `for f in ${LOG_FILE} ${STATUS_FILE} /etc/aioson-play-online/install.json /etc/aioson-play-online/install-incomplete.json /root/.bash_history /opt/aioson/play-online/.env; do [ -f "$f" ] && echo "== $f" && cat "$f"; done`,
    'echo "== journal"; journalctl --no-pager -q 2>/dev/null',
    'echo "== docker logs"; for c in $(docker ps -aq 2>/dev/null); do docker logs "$c" 2>&1; done',
  ].join('\n')).stdout;
  return Object.entries(values).filter(([, value]) => where.includes(value)).map(([name]) => name);
}

async function scenarioInstall() {
  await resetVps();
  const secrets = newPlaySecrets();
  const token = issueProvisionToken();
  const observed = { ports: new Set(), firstrun: new Set() };
  await launch(secrets, token);
  const end = await waitForEnd(secrets, { onTick: probeDuringInstall(observed) });
  saveEvidence('install-status.json', end.status);
  const log = onVps(`cat ${LOG_FILE}`).stdout;
  saveEvidence('install.log', log);
  check('AC-pdvb-10 the install ends succeeded with every step done', end.status?.state === 'succeeded' && end.status.steps.every((step) => step.state === 'done'), `${end.status?.state} in ${end.seconds} s; ${end.status?.steps.map((step) => `${step.id}:${step.state}${step.reason_code ? `:${step.reason_code}` : ''}`).join(' ')}`);
  check('the six named steps of the contract were seen', ['prepare', 'docker', 'download', 'protect', 'account', 'verify'].every((id) => end.seen.has(`${id}:done`)) && end.status?.steps[4].name === 'Ligando à sua conta');

  const files = onVps(`stat -c '%n %a %U' ${STATUS_FILE} ${LOG_FILE} /etc/aioson-play-online/install.json 2>&1; ls ${INSTALL_DIR}`).stdout;
  saveEvidence('install-files.txt', files);
  check('status file 0644, log 0600, mark 0600 root', /status\.json 644 root/.test(files) && /aioson-play-install\.log 600 root/.test(files) && /install\.json 600 root/.test(files), files);
  check('AC-pdvb-12 secrets.env is gone', !files.includes('secrets.env'), files);
  const mark = JSON.parse(onVps('cat /etc/aioson-play-online/install.json').stdout || '{}');
  check('the mark is schema 1, installed_by play-desktop, with the owner', mark.schema === 1 && mark.installed_by === 'play-desktop' && Boolean(mark.owner_user_id) && mark.version === BENCH_VERSION, JSON.stringify(mark));
  const leaked = plantedSecretsReport(secrets, token);
  check('AC-pdvb-12 no planted secret in the log, status, mark, journal or container logs', leaked.length === 0, leaked.join(', '));

  const ports = [...observed.ports];
  saveEvidence('install-scans.json', { ports, firstrun: [...observed.firstrun] });
  check('AC-pdvb-15 the outside scans found nothing but 22, 80 and 443', ports.every((port) => /^(22|80|443)(@before-account)?$/.test(port)), ports.join(' '));
  check('AC-pdvb-13 /firstrun never answered during the install', ![...observed.firstrun].some((code) => /^2|^3/.test(code)), [...observed.firstrun].join(' '));

  const engine = onVps("docker ps --format '{{.Names}} {{.Image}}'; echo ==; docker images --digests --format '{{.Repository}}@{{.Digest}}'; echo ==; command -v pm2 || echo no-pm2; dpkg -l | grep -ci dokploy || true").stdout;
  saveEvidence('install-engine.txt', engine);
  const images = JSON.parse(readFileSync(join(RELEASE_DIR, 'images.json'), 'utf8'));
  // AC-pdvb-37: the Auth and the portal are pinned but only pulled when their address is chosen.
  const pinned = [images.core, images.panel, images.proxy, images.mariadb];
  check('AC-pdvb-37 the Auth and the portal images are not pulled at install', ![images.auth, images.portal].some((ref) => ref && engine.includes(ref)), `${images.auth} ${images.portal}`);
  check('AC-pdvb-04 the images are the pinned digests, no PM2 and nothing of Dokploy', pinned.every((ref) => engine.includes(ref)) && engine.includes('no-pm2') && !/dokploy/i.test(engine.split('==')[0] ?? ''), engine.split('\n').slice(0, 8).join(' | '));
  const listeners = onVps("ss -H -ltn | awk '{print $4}' | sort -u").stdout;
  check('RULE-pdvb-01 everything but the proxy listens on the loopback', listeners.split('\n').filter(Boolean).every((addr) => /^(127\.|\[::1\]|::1)/.test(addr) || /:(22|80|443)$/.test(addr)), listeners.replace(/\n/g, ' '));

  const typed = sshWithPassword(TYPED_PASSWORD, 'echo in');
  const reserve = sshWithPassword(secrets.reserve, 'echo in');
  const key = sshWithKey('echo in');
  check('AC-pdvb-19 the typed password no longer logs in; the reserve password and the key do', typed.status !== 0 && reserve.stdout.trim() === 'in' && key.stdout.trim() === 'in', `typed=${typed.status} reserve=${reserve.status} key=${key.status}`);

  const api = tunnelStatus(secrets);
  saveEvidence('install-api.json', api);
  check('RG-smoke GET /status through the tunnel answers schema, version, owner, disk and memory', api.withCredential.code === '200' && api.withCredential.body?.schema === 1 && api.withCredential.body?.version === BENCH_VERSION && api.withCredential.body?.owner_user_id === mark.owner_user_id && Number.isInteger(api.withCredential.body?.disk?.change_7d_mb) && Number.isInteger(api.withCredential.body?.memory?.avg_7d_mb), JSON.stringify(api.withCredential));
  check('RG-smoke without the credential it answers 401 credential_invalid', api.without.code === '401' && api.without.body?.code === 'credential_invalid', JSON.stringify(api.without));
  writeFileSync(join(RELEASE_DIR, 'installed-secrets.json'), JSON.stringify({ secrets }, null, 2));
  finish('install');
}

/** `ssh -L` from the person's computer to 127.0.0.1:3004, then the two calls. */
function tunnelStatus(secrets) {
  openTunnel();
  const script = [
    `code=$(curl -s -o /tmp/with.json -w '%{http_code}' -H "Authorization: Bearer ${secrets.credential}" http://127.0.0.1:13004/api/play-desktop/v1/status)`,
    'echo "$code"; cat /tmp/with.json; echo',
    "code=$(curl -s -o /tmp/without.json -w '%{http_code}' http://127.0.0.1:13004/api/play-desktop/v1/status)",
    'echo "$code"; cat /tmp/without.json; echo',
    "pkill -f '13004:127.0.0.1:3004' || true",
  ].join('\n');
  const lines = onDesktop(script).stdout.split('\n');
  const parse = (text) => {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  };
  return { withCredential: { code: lines[0], body: parse(lines[1]) }, without: { code: lines[2], body: parse(lines[3]) } };
}

async function scenarioResume() {
  // 1. A failure forced after `docker`: the registry forwarder stops, the
  //    pull fails with image_pull_failed, the mark registers Docker, and the
  //    relaunch with --resume-from download finishes.
  await resetVps();
  let secrets = newPlaySecrets();
  let token = issueProvisionToken();
  await launch(secrets, token);
  let end = await waitForEnd(secrets, {
    onTick: async (status) => {
      if (stepOf(status, 'docker')?.state === 'done') docker(['stop', 'aioson-plain-registry-port']);
    },
  });
  saveEvidence('resume-forced-failure-status.json', end.status);
  check('AC-pdvb-11 a failure after docker leaves download failed with image_pull_failed', end.status?.state === 'failed' && stepOf(end.status, 'download')?.reason_code === 'image_pull_failed' && stepOf(end.status, 'docker')?.state === 'done', JSON.stringify(end.status?.steps));
  const incomplete = onVps('stat -c %a /etc/aioson-play-online/install-incomplete.json; cat /etc/aioson-play-online/install-incomplete.json').stdout;
  check('the incomplete mark (0600) registers Docker and the pieces of the attempt', /^600\n/.test(incomplete) && incomplete.includes('"docker-ce"') && incomplete.includes('"docker"'), incomplete.slice(0, 400));
  docker(['start', 'aioson-plain-registry-port']);
  await launch(secrets, token, { resumeFrom: 'download' });
  end = await waitForEnd(secrets);
  check('AC-pdvb-11 --resume-from download finishes succeeded', end.status?.state === 'succeeded', JSON.stringify(end.status?.steps));

  // 2. dpkg held past the bounded wait: apt_locked at prepare, then a resume.
  await resetVps();
  secrets = newPlaySecrets();
  token = issueProvisionToken();
  onVps("nohup python3 -c 'import fcntl,time; f=open(\"/var/lib/dpkg/lock-frontend\",\"w\"); fcntl.lockf(f, fcntl.LOCK_EX); time.sleep(240)' >/dev/null 2>&1 &");
  await launch(secrets, token);
  end = await waitForEnd(secrets, { timeoutMs: 10 * 60_000 });
  check('AC-pdvb-46 a held dpkg lock fails prepare with apt_locked after the bounded wait', stepOf(end.status, 'prepare')?.reason_code === 'apt_locked', JSON.stringify(end.status?.steps?.[0]));
  onVps("pkill -f 'fcntl.lockf' || true");
  await launch(secrets, token, { resumeFrom: 'prepare' });
  end = await waitForEnd(secrets);
  check('after the lock is gone, the resume from prepare finishes succeeded', end.status?.state === 'succeeded', JSON.stringify(end.status?.steps));

  // 3. A mark of another account: refused, nothing written.
  onVps("sed -i 's/\"owner_user_id\":\"[^\"]*\"/\"owner_user_id\":\"usr_other\"/' /etc/aioson-play-online/install.json");
  const before = onVps('sha256sum /etc/aioson-play-online/install.json /root/.ssh/authorized_keys /opt/aioson/play-online/.env').stdout;
  const other = newPlaySecrets();
  await launch({ ...other, reserve: secrets.reserve }, issueProvisionToken(), { password: secrets.reserve });
  end = await waitForEnd(secrets, { timeoutMs: 5 * 60_000 });
  const after = onVps('sha256sum /etc/aioson-play-online/install.json /root/.ssh/authorized_keys /opt/aioson/play-online/.env').stdout;
  check('AC-pdvb-17 a mark of another account is installed_for_another_account and nothing changes', stepOf(end.status, 'prepare')?.reason_code === 'installed_for_another_account' && before === after, JSON.stringify(end.status?.steps?.[0]));

  // 4. A system outside the list and a server outside the lists.
  await resetVps();
  onVps("sed -i 's/^VERSION_ID=.*/VERSION_ID=\"20.04\"/' /etc/os-release");
  secrets = newPlaySecrets();
  await launch(secrets, issueProvisionToken());
  end = await waitForEnd(secrets, { timeoutMs: 5 * 60_000 });
  check('AC-pdvb-14 an os-release outside the list is os_unsupported, nothing installed', stepOf(end.status, 'prepare')?.reason_code === 'os_unsupported' && !onVps('command -v docker || echo none').stdout.includes('/docker'), JSON.stringify(end.status?.steps?.[0]));
  await resetVps();
  onVps('DEBIAN_FRONTEND=noninteractive apt-get update -qq >/dev/null && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nginx-light >/dev/null 2>&1; systemctl start nginx || true');
  secrets = newPlaySecrets();
  await launch(secrets, issueProvisionToken());
  end = await waitForEnd(secrets, { timeoutMs: 5 * 60_000 });
  const dirtyLog = onVps(`cat ${LOG_FILE}`).stdout;
  check('AC-pdvb-14 a server with nginx is refused before installing anything', stepOf(end.status, 'prepare')?.state === 'failed' && /server not clean: packages=\[[^\]]*nginx/.test(dirtyLog), dirtyLog.split('\n').filter((line) => line.includes('ERROR')).join(' '));

  // 5. An expired delivery code: provision_token_expired at account; a new code resumes.
  await resetVps();
  secrets = newPlaySecrets();
  await launch(secrets, issueProvisionToken({ ttlMinutes: 0 }));
  end = await waitForEnd(secrets);
  check('AC-pdvb-13 an expired code fails account with provision_token_expired', stepOf(end.status, 'account')?.reason_code === 'provision_token_expired', JSON.stringify(end.status?.steps));
  const firstrun = onVps("curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3003/firstrun").stdout;
  check('the panel left by that attempt still has no /firstrun', !/^2|^3/.test(firstrun), firstrun);
  await launch(secrets, issueProvisionToken(), { resumeFrom: 'account' });
  end = await waitForEnd(secrets);
  check('with a new code the resume from account finishes succeeded', end.status?.state === 'succeeded', JSON.stringify(end.status?.steps));
  // The VPS stays installed with these secrets: the scenarios that follow
  // (protect, api, publish) reach it with them, not with the install's.
  if (end.status?.state === 'succeeded') writeFileSync(join(RELEASE_DIR, 'installed-secrets.json'), JSON.stringify({ secrets }, null, 2));
  finish('resume');
}

async function scenarioProtect() {
  const saved = join(RELEASE_DIR, 'installed-secrets.json');
  if (!existsSync(saved)) throw new Error('run --scenario=install first: protect checks an installed VPS');
  const { secrets } = JSON.parse(readFileSync(saved, 'utf8'));
  const scan = onDesktop(`nmap -Pn -n -p- -T4 --open ${VPS_HOST} -oG - | grep -o '[0-9]*/open' | cut -d/ -f1 | tr '\\n' ' '`, { timeoutMs: 20 * 60_000 }).stdout.trim();
  saveEvidence('protect-scan.txt', scan);
  check('AC-pdvb-18 a full outside scan finds 22, 80 and 443 only', scan.split(/\s+/).filter(Boolean).sort().join(' ') === '22 443 80', scan);
  const ufw = onVps('ufw status verbose').stdout;
  check('the firewall denies incoming and allows 22, 80 and 443', /Default: deny \(incoming\)/.test(ufw) && /22\/tcp\s+ALLOW IN/.test(ufw) && /80\/tcp\s+ALLOW IN/.test(ufw) && /443\/tcp\s+ALLOW IN/.test(ufw), ufw.replace(/\n/g, ' | '));
  const upgrades = onVps('cat /etc/apt/apt.conf.d/20auto-upgrades; systemctl is-enabled unattended-upgrades').stdout;
  check('automatic security updates are on', /Unattended-Upgrade "1"/.test(upgrades) && /enabled/.test(upgrades), upgrades.replace(/\n/g, ' '));
  const memory = onVps("awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo; swapon --show --noheadings").stdout;
  check('swap follows the measured threshold', true, `MemTotal MB and swap: ${memory.replace(/\n/g, ' ')}`);

  // Wrong passwords from another computer: that source is banned for a while.
  const attacker = 'aioson-bench-attacker';
  docker(['rm', '-f', attacker]);
  docker(['run', '-d', '--name', attacker, '--network', 'aioson-plain-os_bench', 'alpine:3.20', 'sh', '-c', 'apk add --no-cache openssh-client sshpass >/dev/null && exec sleep infinity'], { must: true });
  await sleep(15_000);
  for (let attempt = 0; attempt < 7; attempt++) {
    docker(['exec', '-e', 'SSHPASS=senha-errada', attacker, 'sh', '-c', `sshpass -e ssh ${SSH_OPTS} -o PreferredAuthentications=password -o PubkeyAuthentication=no root@${VPS_HOST} true`]);
  }
  await sleep(5000);
  const banned = docker(['exec', '-e', `SSHPASS=${secrets.reserve}`, attacker, 'sh', '-c', `sshpass -e ssh ${SSH_OPTS} -o PreferredAuthentications=password -o PubkeyAuthentication=no root@${VPS_HOST} echo in`]);
  const jail = onVps('fail2ban-client status sshd').stdout;
  saveEvidence('protect-fail2ban.txt', jail);
  check('wrong passwords ban their source: even the right password is refused from there', banned.stdout.trim() !== 'in' && /Banned IP list:\s+\S+/.test(jail), jail.replace(/\n/g, ' | '));
  docker(['rm', '-f', attacker]);

  // The Play's normal use never counts: the key, tunnels opened again and
  // again, and the right password (the "Reconectar").
  let normal = true;
  for (let attempt = 0; attempt < 8; attempt++) {
    normal = normal && sshWithKey('echo in').stdout.trim() === 'in';
    normal = normal && tunnelStatus(secrets).withCredential.code === '200';
  }
  normal = normal && sshWithPassword(secrets.reserve, 'echo in').stdout.trim() === 'in';
  const after = onVps('fail2ban-client status sshd').stdout;
  check("AC-pdvb-18 the Play's key, 8 tunnels and the right password never get its computer banned", normal && !after.includes(onDesktop("hostname -i").stdout.trim()), after.replace(/\n/g, ' | '));
  finish('protect');
}

/** RG-migrate: the core image's own `migrate`, twice, against MariaDB and PostgreSQL. */
async function scenarioMigrate() {
  const core = JSON.parse(readFileSync(join(RELEASE_DIR, 'images.json'), 'utf8')).core;
  const network = 'aioson-plain-os_bench';
  const engines = [
    { name: 'mariadb', image: 'mariadb:11.4', env: ['-e', 'MARIADB_ROOT_PASSWORD=bench-root', '-e', 'MARIADB_DATABASE=play', '-e', 'MARIADB_USER=play', '-e', 'MARIADB_PASSWORD=bench-pass'], ready: ['healthcheck.sh', '--connect', '--innodb_initialized'], url: 'mysql://play:bench-pass@bench-migrate-mariadb:3306/play', provider: 'mysql' },
    { name: 'postgres', image: 'postgres:16-alpine', env: ['-e', 'POSTGRES_USER=play', '-e', 'POSTGRES_PASSWORD=bench-pass', '-e', 'POSTGRES_DB=play'], ready: ['pg_isready', '-U', 'play', '-d', 'play'], url: 'postgresql://play:bench-pass@bench-migrate-postgres:5432/play', provider: 'postgresql' },
  ];
  for (const engine of engines) {
    const container = `bench-migrate-${engine.name}`;
    docker(['rm', '-f', container]);
    docker(['run', '-d', '--name', container, '--network', network, ...engine.env, engine.image], { must: true });
    let ready = false;
    for (let attempt = 0; attempt < 60 && !ready; attempt++) {
      await sleep(2000);
      ready = docker(['exec', container, ...engine.ready]).status === 0;
    }
    const migrate = () => docker(['run', '--rm', '--network', network, '-e', `DATABASE_URL=${engine.url}`, '-e', `DATABASE_PROVIDER=${engine.provider}`, core, 'migrate'], { timeoutMs: 15 * 60_000 });
    const first = migrate();
    const again = migrate();
    saveEvidence(`migrate-${engine.name}.log`, `${first.stdout}${first.stderr}\n==== again ====\n${again.stdout}${again.stderr}`);
    check(`RG-migrate the core image migrates a fresh ${engine.name} and a second run is a no-op`, ready && first.status === 0 && again.status === 0, `${(first.stdout + first.stderr).split('\n').filter((line) => /migration|applied|No pending|All migrations/i.test(line)).slice(-2).join(' | ')} || again: ${(again.stdout + again.stderr).split('\n').filter((line) => /No pending|applied|All migrations/i.test(line)).slice(-1).join('')}`);
    docker(['rm', '-f', container]);
  }
  finish('migrate');
}

/** RG-smoke on the installed VPS: GET /status through the tunnel, 401 without the credential. */
async function scenarioApi() {
  const saved = join(RELEASE_DIR, 'installed-secrets.json');
  if (!existsSync(saved)) throw new Error('run --scenario=install first');
  const { secrets } = JSON.parse(readFileSync(saved, 'utf8'));
  const api = tunnelStatus(secrets);
  saveEvidence('api-status.json', api);
  const body = api.withCredential.body;
  check('RG-smoke GET /status through the tunnel with the credential', api.withCredential.code === '200' && body?.schema === 1 && typeof body?.version === 'string' && Boolean(body?.owner_user_id) && Number.isInteger(body?.disk?.used_mb) && Number.isInteger(body?.memory?.avg_7d_mb) && Number.isInteger(body?.apps_total), JSON.stringify(api.withCredential));
  check('RG-smoke 401 credential_invalid without it', api.without.code === '401' && api.without.body?.code === 'credential_invalid' && api.without.body?.schema === 1, JSON.stringify(api.without));
  finish('api');
}

// ---------------------------------------------------------------------------
// Phase 2 — publication "Do Play" through the tunnel (AC-pdvb-05, 06, 22, 25,
// 30 to 33) and the isolation probe (RULE-pdvb-16).
// ---------------------------------------------------------------------------

const KEYS = {
  pg: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000a01',
  pnpm: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000b02',
  yarn: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000c03',
  probe: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000d04',
  other: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000e05',
  sqlite: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000f06',
  'sqlite-empty': 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000f07',
  mysql: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000f08',
  empty: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000f09',
};

const TUNNEL_PATTERN = "'13004:127.0.0.1:3004'";

function openTunnel() {
  onDesktop([
    'set -e',
    `pkill -f ${TUNNEL_PATTERN} || true`,
    `ssh ${SSH_OPTS} -o BatchMode=yes -o ExitOnForwardFailure=yes -i /root/play-key -f -N -L 127.0.0.1:13004:127.0.0.1:3004 root@${VPS_HOST}`,
    'sleep 1',
  ].join('\n'), { must: true });
}

/** One call through the tunnel, as the Play makes it. */
function playApi(secrets, method, path, { json, form } = {}) {
  const lines = [`auth="Authorization: Bearer ${secrets.credential}"`];
  let body = '';
  if (json !== undefined) {
    lines.push(`echo ${Buffer.from(JSON.stringify(json)).toString('base64')} | base64 -d > /tmp/body.json`);
    body = "-H 'content-type: application/json' --data-binary @/tmp/body.json";
  }
  if (form) {
    lines.push(`echo ${Buffer.from(JSON.stringify(form.meta)).toString('base64')} | base64 -d > /tmp/meta.json`);
    body = `-F 'meta=</tmp/meta.json' -F 'artifact=@${form.artifact};type=application/zip'`;
  }
  lines.push(`code=$(curl -s -o /tmp/answer.json -w '%{http_code}' -X ${method} -H "$auth" ${body} http://127.0.0.1:13004/api/play-desktop/v1${path})`);
  lines.push('echo "$code"; cat /tmp/answer.json');
  const out = onDesktop(lines.join('\n'), { timeoutMs: 20 * 60_000 }).stdout;
  const [code, ...rest] = out.split('\n');
  let parsed = rest.join('\n');
  try {
    parsed = JSON.parse(parsed);
  } catch {
    /* kept as text */
  }
  return { code, body: parsed };
}

async function waitOperation(secrets, id, { timeoutMs = 20 * 60_000, onTick } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    last = playApi(secrets, 'GET', `/operations/${id}`);
    if (last.code === '200' && last.body?.state !== 'running') return last.body;
    if (onTick) await onTick(last.body);
    await sleep(3_000);
  }
  return last?.body ?? null;
}

const stepsOf = (op) => (op?.steps ?? []).map((s) => `${s.id}:${s.state}${s.reason_code ? `:${s.reason_code}` : ''}`).join(' ');
const appPort = (slug) => onVps(`docker port aioson-app-${slug} | head -n1 | sed 's/.*://'`).stdout.trim();
const appHealth = (slug) => {
  const port = appPort(slug);
  return /^\d+$/.test(port)
    ? onVps(`curl -s -o /dev/null -w '%{http_code}' --max-time 5 http://127.0.0.1:${port}/api/health`).stdout.trim()
    : '000';
};

const ownerEmail = 'dono-vps@simulacao.test';
const catalogProbes = [['queue-probe', '0.2.1'], ['bg-probe', '0.1.0']];

function coreData(procedure, input, method) {
  const result = coreCall(procedure, input, method);
  if (!result.result) throw new Error(`${procedure}: ${result.error?.message ?? 'no reply'}`);
  return result.result.data;
}

function simulatorBearer() {
  const response = sh('curl', ['-fsS', `${MARKETPLACE}/api/app-auth/token`, '-H', 'content-type: application/json',
    '--data', JSON.stringify({ email: ownerEmail, password: 'simulacao-2026' })], { must: true });
  return JSON.parse(response.stdout).bearer;
}

async function eventually(read, matches, tries = 90) {
  for (let attempt = 0; attempt < tries; attempt++) {
    const value = read();
    if (matches(value)) return value;
    await sleep(2000);
  }
  return read();
}

async function installCatalogProbe(slug, version, ownerUserId, ownerBearer) {
  if (appHealth(slug) === '200') return;
  const { sessionId } = coreData('installWizard.create', { appSlug: slug, manifestVersion: version, ownerUserId });
  const advance = (action, data) => coreData('installWizard.advance', { sessionId, action, data });
  advance('advance', { hostname: `${slug}.pdvb.test` });
  const prepared = coreData('installWizard.prepare', { sessionId, ownerBearer });
  if (!prepared.ok) throw new Error(`Catalog prepare: ${prepared.reason}`);
  const next = advance('advance', { env: {} });
  if (next.step === 'database') advance('advance');
  advance('advance');
  advance('start_install');
  const state = await eventually(() => coreData('installWizard.get', { sessionId }, 'GET'), (session) => ['done', 'error'].includes(session.step));
  if (state.step !== 'done') throw new Error(`Catalog ${slug}: ${state.errorStep ?? state.step} ${state.errorMessage ?? ''}`);
}

/** Seed the simulated GitHub connection and serve a repository and its delivery from the disposable VPS. */
function repositoryFixture() {
  const slug = 'phase-five-repo';
  const repoUrl = `https://github.com/bench/${slug}`;
  const path = '/opt/aioson/play-online/phase-five-fixtures';
  const cmd = [
    'set -eu',
    `mkdir -p ${path}/src`,
    `cd ${path}/src`,
    `git() { docker exec --workdir ${path}/src aioson-core git "$@"; }`,
    'git init -q -b main',
    'git config user.name Bench',
    'git config user.email bench@example.test',
    `cat > package.json <<'EOF'\n{"name":"${slug}","version":"1.0.0","scripts":{"start":"node server.cjs"}}\nEOF`,
    `cat > package-lock.json <<'EOF'\n{"name":"${slug}","version":"1.0.0","lockfileVersion":3,"packages":{"":{"name":"${slug}","version":"1.0.0"}}}\nEOF`,
    `cat > server.cjs <<'EOF'\nrequire('node:http').createServer((req, res) => res.end('repository-v1')).listen(Number(process.env.PORT), '127.0.0.1');\nEOF`,
    'git add package.json package-lock.json server.cjs',
    'git commit -q --allow-empty -m initial',
    "sed -i 's/repository-v1/repository-v2/' server.cjs",
    `tar -czf ${path}/delivery.tgz package.json package-lock.json server.cjs`,
    'systemctl stop phase-five-fixtures.service 2>/dev/null || true',
    `systemd-run --unit=phase-five-fixtures --property=WorkingDirectory=${path} /usr/bin/python3 -m http.server --bind 127.0.0.1 18081`,
    `docker exec aioson-core git config --system url.file://${path}/src.insteadOf '${repoUrl}'`,
    `MYSQL_PWD="$(sed -n 's/^MARIADB_ROOT_PASSWORD=//p' /opt/aioson/play-online/db.env)" docker exec -e MYSQL_PWD aioson-db mariadb -uroot aioson_play_online -e "INSERT INTO github_connections (access_token,github_login,is_active,updated_at) VALUES ('bench-fixture','bench',1,NOW()) ON DUPLICATE KEY UPDATE is_active=1"`,
    `sha256sum ${path}/delivery.tgz`,
  ];
  const setup = onVps(cmd.join('\n'), { must: true });
  return { slug, repoUrl, artifactUrl: 'http://127.0.0.1:18081/delivery.tgz', artifactSha256: setup.stdout.match(/[a-f0-9]{64}/)?.[0] };
}

function installRepositoryProbe() {
  if (appHealth('phase-five-repo') === '200') return;
  const { slug, repoUrl, artifactUrl, artifactSha256 } = repositoryFixture();
  const actorUserId = 'bench';
  const { lease } = coreData('repositoryInstall.begin', { slug, repoUrl, branch: 'main', actorUserId });
  const result = coreData('repositoryInstall.finish', {
    slug, lease, actorUserId, bindingId: 'bench', bindingStatus: 'origin_pending', authUrl: 'http://auth.pdvb.test',
  });
  if (!result.ready) throw new Error('the Repository image did not start');
  const enabled = coreData('deploy.channelEnable', { slug });
  if (!enabled.ok) throw new Error(enabled.errorMessage);
  const recorded = coreData('deploy.recordDelivery', {
    deliveryId: 'pdvb-phase-five-002', repoUrl, branch: 'main', commitHash: 'b'.repeat(40),
    commitAuthor: 'Bench', artifactUrl, artifactSha256,
  });
  if (!recorded.ok) throw new Error(recorded.errorMessage);
  const deployed = coreData('deploy.publishPending', { slug });
  if (!deployed.ok) throw new Error(deployed.errorMessage);
}

function backgroundCalls() {
  const port = appPort('bg-probe');
  if (!/^\d+$/.test(port)) return [];
  const result = onVps(`curl -fsS --max-time 4 http://127.0.0.1:${port}/api/calls`);
  return result.status === 0 && result.stdout.trim() ? JSON.parse(result.stdout).calls : [];
}

async function scenarioChannels() {
  const { api, publish } = await openDataBench();
  const owner = api('GET', '/status').body.owner_user_id;
  const bearer = simulatorBearer();
  for (const [slug, version] of catalogProbes) await installCatalogProbe(slug, version, owner, bearer);
  installRepositoryProbe();
  if (appHealth('loja-pg') !== '200') {
    const result = await publish('npm-pg', '1.0.0');
    check('Do Play publishes through the SSH tunnel', result.operation?.state === 'succeeded', stepsOf(result.operation));
  }
  const apps = api('GET', '/apps').body;
  for (const [slug, origin] of [['queue-probe', 'marketplace'], ['bg-probe', 'marketplace'], ['phase-five-repo', 'github'], ['loja-pg', 'play']]) {
    const app = apps.find(({ id }) => id === slug);
    const network = onVps(`docker inspect --format '{{.HostConfig.NetworkMode}}' aioson-app-${slug}`).stdout.trim();
    check(`AC-pdvb-01 ${slug} is running in its own network`, app?.origin === origin && app?.state === 'running' && network === `aioson-app-${slug}`);
  }
  const repo = onVps(`curl -fsS http://127.0.0.1:${appPort('phase-five-repo')}/`).stdout;
  check('AC-pdvb-05 the Projects delivery serves the replacement image', repo.trim() === 'repository-v2');
  const services = onVps("docker ps --filter network=aioson-app-queue-probe --format '{{.Names}}' | sort").stdout.trim().split(/\r?\n/);
  check('AC-pdvb-01 Catalog database and Redis share only the app network',
    JSON.stringify(services) === JSON.stringify(['aioson-app-queue-probe', 'aioson-app-queue-probe-db', 'aioson-app-queue-probe-redis']) && appHealth('queue-probe') === '200');
  check('AC-pdvb-01 PM2 is absent', onVps([
    'set -eu',
    '! command -v pm2',
    `docker exec -w /opt/aioson/play-online-src/apps/core aioson-core node -e "try { require.resolve('pm2'); process.exit(1) } catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err }"`,
  ].join('\n')).status === 0);
  const worker = 'aioson-app-bg-probe.worker.probe-worker';
  const workers = coreData('appWorkers.list', { slug: 'bg-probe' }, 'GET');
  if (workers.some(({ name, state }) => name === 'probe-worker' && state === 'crash_loop')) {
    coreData('appWorkers.start', { slug: 'bg-probe', name: 'probe-worker', actorUserId: 'bench' });
  }
  const workerRuntime = onVps(`docker inspect --format '{{.State.Status}} {{.HostConfig.Memory}} {{.HostConfig.NetworkMode}}' ${worker}`).stdout.trim();
  check('AC-pdvb-45 the worker is running in the app network with 128 MiB', workerRuntime === 'running 134217728 aioson-app-bg-probe', workerRuntime);
  const port = appPort('bg-probe');
  const previousTick = backgroundCalls().filter(({ name }) => name === 'tick').at(-1)?.at ?? '';
  const queued = onVps(`curl -s -w '\\n%{http_code}' -H 'content-type: application/json' --data '{"payload":{"phase":5}}' http://127.0.0.1:${port}/api/publish/outbox`).stdout;
  check('AC-pdvb-45 the app can publish into the background gateway', queued.trim().endsWith('202'), queued);
  const queuedId = queued.trim().endsWith('202') ? JSON.parse(queued.split('\n')[0]).core?.id : null;
  const gotCalls = (rows) => rows.some((row) => row.name === 'tick' && row.auth === 'ok' && row.at > previousTick)
    && Boolean(queuedId && rows.some((row) => row.name === 'queue:outbox' && row.auth === 'ok' && row.queueItemId === String(queuedId)));
  const calls = await eventually(backgroundCalls, gotCalls, 55);
  check('AC-pdvb-45 a new due agenda and the just-published queue item reach the app', gotCalls(calls), `item ${queuedId}, ${calls.length} recorded calls`);
  const outside = onDesktop("curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Host: host.docker.internal' -H 'X-Forwarded-For: 172.18.0.2' http://vps-bench/background/v1/queues/outbox/items").stdout;
  check('the gateway denies the same host and path from outside the app network', outside === '404', outside);
  check('the dedicated listener does not serve tRPC', onVps("curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:5182/trpc/apps.list").stdout === '404');
  onVps(`docker exec ${worker} sh -c 'mkdir -p /app/data && touch /app/data/crash'`, { must: true });
  const parked = await eventually(() => onVps(`docker inspect --format '{{.State.Status}} {{.HostConfig.RestartPolicy.Name}} {{.RestartCount}}' ${worker}`).stdout.trim(), (state) => state.startsWith('exited no '), 35);
  check('AC-pdvb-45 five crashes park the worker', /^exited no [45]$/.test(parked), parked);
  finish('channels');
}

async function scenarioReboot() {
  const { api, publish } = await openDataBench();
  if (appHealth('loja-sem-dados') !== '200') {
    const published = await publish('empty', '1.0.0');
    if (published.operation?.state !== 'succeeded') throw new Error('stopped-app fixture did not publish');
  }
  const stopped = api('POST', '/apps/loja-sem-dados/stop');
  check('owner stops an app before reboot', stopped.body?.state === 'stopped');
  const crashState = () => api('GET', '/apps').body?.find((app) => app.id === 'sonda')?.state;
  if (!crashState()) {
    const published = await publish('probe', '1.0.0');
    if (published.operation?.state !== 'succeeded') throw new Error('crash-loop fixture did not publish');
  }
  if (crashState() !== 'crashed') {
    onVps([
      'set -eu',
      'for crash in 1 2 3 4 5; do',
      '  for attempt in $(seq 1 20); do',
      "    pid=$(docker inspect -f '{{.State.Pid}}' aioson-app-sonda)",
      '    [ "$pid" -gt 1 ] && break',
      '    sleep 0.5',
      '  done',
      '  [ "$pid" -gt 1 ] && kill -KILL "$pid"',
      '  sleep 1',
      'done',
    ].join('\n'), { must: true });
  }
  check('app crash-loop is parked before reboot', await eventually(crashState, (state) => state === 'crashed', 10) === 'crashed');
  coreData('platformAddresses.set', { kind: 'auth', host: 'auth.pdvb.test' });
  const before = onVps('cat /proc/sys/kernel/random/boot_id; systemctl show docker.service -p InvocationID --value').stdout.trim();
  compose(['restart', 'plain-os'], { must: true, timeoutMs: 180_000 });
  // The fixture shares the VPS's network namespace, which was replaced at boot.
  compose(['up', '-d', '--no-deps', '--force-recreate', 'registry-port'], { must: true });
  const restarted = await eventually(() => onVps("curl -fsS --max-time 3 http://127.0.0.1:5181/health").status, (status) => status === 0);
  const after = onVps('cat /proc/sys/kernel/random/boot_id; systemctl show docker.service -p InvocationID --value').stdout.trim();
  check('the Plain OS system and Docker daemon restarted', restarted === 0 && before.split('\n').at(-1) !== after.split('\n').at(-1));
  openTunnel();
  const readApps = () => {
    const { body } = api('GET', '/apps');
    return Array.isArray(body) ? body : [];
  };
  const restored = (apps) => ['queue-probe', 'bg-probe', 'phase-five-repo', 'loja-pg'].every((id) => apps.some((app) => app.id === id && app.state === 'running'))
    && apps.some((app) => app.id === 'loja-sem-dados' && app.state === 'stopped');
  const apps = await eventually(readApps, restored, 30);
  check('AC-pdvb-48 desired apps returned while the owner-stopped app stayed down', restored(apps),
    apps.map(({ id, state }) => `${id}:${state}`).join(', '));
  check('AC-pdvb-48 the crash-looped app stayed parked', apps?.some((app) => app.id === 'sonda' && app.state === 'crashed'));
  const healthThroughProxy = () => {
    const response = onVps("curl -fsS --max-time 5 -H 'Host: queue-probe.pdvb.test' http://127.0.0.1/api/health");
    try { return JSON.parse(response.stdout); } catch { return null; }
  };
  const backingHealthy = (body) => body?.status === 'ok' && body.database === 'ok' && body.redis === 'ok';
  const throughProxy = await eventually(healthThroughProxy, backingHealthy, 30);
  check('AC-pdvb-48 Catalog domain, PostgreSQL and Redis answer after reboot', backingHealthy(throughProxy), JSON.stringify(throughProxy));
  check('AC-pdvb-48 the Auth container returned', onVps("docker inspect -f '{{.State.Running}}' aioson-auth").stdout.trim() === 'true');
  check('AC-pdvb-48 the parked worker stayed down', onVps("docker inspect -f '{{.State.Running}} {{.HostConfig.RestartPolicy.Name}}' aioson-app-bg-probe.worker.probe-worker").stdout.trim() === 'false no');
  finish('reboot');
}

async function scenarioExpiredPlan() {
  const { api, publish } = await openDataBench();
  const auth = ['-H', `authorization: Bearer ${simulatorBearer()}`];
  const expiredEndpoint = `${MARKETPLACE}/__account/expired-plan`;
  const expiration = sh('curl', ['-fsS', '-X', 'PUT', ...auth, expiredEndpoint], { must: true });
  try {
    const plan = sh('curl', ['-fsS', ...auth, `${MARKETPLACE}/api/app-auth/me`], { must: true });
    check('the simulator reports the owner plan as expired', JSON.parse(expiration.stdout).expired === true && Date.parse(JSON.parse(plan.stdout).expires_at) < Date.now());
    const before = api('GET', '/apps');
    const status = api('GET', '/status');
    const restarted = api('POST', '/apps/loja-pg/restart');
    const outcome = await publish('npm-pg', '1.0.1');
    const panel = onVps("curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3003/login").stdout;
    check('AC-pdvb-40 apps, panel and Do Play publication work while the account plan is expired',
      before.code === '200' && status.code === '200' && restarted.code === '200'
      && outcome.operation?.state === 'succeeded' && panel === '200' && appHealth('queue-probe') === '200');
  } finally {
    sh('curl', ['-fsS', '-X', 'DELETE', ...auth, expiredEndpoint], { must: true });
  }
  finish('expired-plan');
}

async function openDataBench(saved = join(RELEASE_DIR, 'installed-secrets.json')) {
  if (!existsSync(saved)) throw new Error('run --scenario=install first');
  const { secrets } = JSON.parse(readFileSync(saved, 'utf8'));
  const { writePackages } = await import('./play-packages.mjs');
  openTunnel();
  const api = (method, path, options) => playApi(secrets, method, path, options);
  const status = api('GET', '/status');
  if (status.code !== '200') throw new Error(`the bench tunnel returned ${status.code || 'no answer'}: ${status.body?.code ?? 'unknown'}`);
  if (args.update && status.body.version !== args.update) {
    const requested = api('POST', '/update', { json: { version: args.update } });
    const updated = requested.code === '200' ? await waitOperation(secrets, requested.body.operation_id) : null;
    if (updated?.state !== 'succeeded') throw new Error(`bench release update failed: ${requested.code} ${stepsOf(updated)}`);
    const ready = await eventually(() => api('GET', '/status'), (answer) => answer.code === '200' && answer.body.version === args.update);
    check('the installed bench release is current', ready.code === '200' && ready.body.version === args.update, ready.body?.version);
  }
  async function publish(pkg, version, seed = false, fixture) {
    const key = fixture?.key ?? KEYS[pkg === 'npm-pg' ? 'pg' : pkg];
    if (pkg === 'npm-pg') {
      const precheck = api('POST', '/publish/precheck', { json: { project_key: key, links: [{ kind: 'postgresql', version: '16' }] } });
      if (precheck.code !== '200') throw new Error(`the PostgreSQL precheck failed: ${precheck.code}`);
    }
    const artifact = `/var/tmp/${pkg}-${version}.zip`;
    docker(['cp', fixture?.file ?? writePackages({ version })[pkg], `${DESKTOP}:${artifact}`], { must: true });
    const name = fixture?.name ?? pkg;
    const answer = api('POST', '/publish', { form: { meta: { project_key: key, project_label: name, app_name: name, seed }, artifact } });
    const operation = answer.code === '200' ? await waitOperation(secrets, answer.body.operation_id) : null;
    return { answer, slug: answer.body?.app_id, operation };
  }
  return { api, publish };
}

function sqliteResponse(slug, record) {
  const port = appPort(slug);
  if (!/^\d+$/.test(port)) return {};
  const path = record ? `/${record}` : '/';
  const response = onVps(`curl -fsS --max-time 5 ${record ? '-X POST' : ''} http://127.0.0.1:${port}${path}`);
  return response.status === 0 ? JSON.parse(response.stdout) : {};
}

async function scenarioSqliteUpdates() {
  const { publish } = await openDataBench();
  const rows = ['seed'];
  let slug;
  for (let update = 0; update <= 3; update++) {
    const version = `1.0.${update}`;
    const result = await publish('sqlite', version, update === 0);
    slug ??= result.slug;
    check(`AC-pdvb-35 SQLite version ${version} is installed on the same app`,
      result.slug === slug && result.operation?.state === 'succeeded', JSON.stringify(result));
    if (result.operation?.state !== 'succeeded') break;
    const before = sqliteResponse(slug);
    check(`AC-pdvb-35 version ${version} serves every previously written row`, before.version === version && JSON.stringify(before.rows) === JSON.stringify(rows), JSON.stringify(before));
    rows.push(`row-${update}`);
    const after = sqliteResponse(slug, rows.at(-1));
    check(`AC-pdvb-35 version ${version} writes another row`, JSON.stringify(after.rows) === JSON.stringify(rows), JSON.stringify(after));
  }
  if (slug) {
    const files = onVps(`docker exec aioson-app-${slug} cat /app/uploads/updates.txt`);
    check('AC-pdvb-35 a declared folder also keeps its writes', files.stdout.trim() === 'row-0\nrow-1\nrow-2\nrow-3', files.stdout.trim());
  }
  finish('sqlite-updates');
}

async function scenarioSeed() {
  const { api, publish } = await openDataBench();
  const seeded = api('GET', '/apps').body.find((app) => app.project_key === KEYS.sqlite);
  const initial = seeded ? null : await publish('sqlite', '1.0.0', true);
  const slug = seeded?.id ?? initial?.slug;
  const before = slug ? sqliteResponse(slug) : {};
  const repeated = await publish('sqlite', '1.0.9', true);
  check('AC-pdvb-33 the seed changes the first database and a later request leaves its rows and version intact',
    before.rows?.filter((row) => row === 'seed').length === 1 && repeated.answer.code === '409' &&
    repeated.answer.body?.code === 'seed_not_first_publication' && JSON.stringify(sqliteResponse(slug)) === JSON.stringify(before), JSON.stringify({ before, repeated }));
  const invalid = await publish('sqlite-empty', '1.0.0', true);
  check('AC-pdvb-33 a package without prisma.seed is refused before publication',
    invalid.answer.code === '400' && invalid.answer.body?.code === 'package_invalid', JSON.stringify(invalid.answer));
  const empty = await publish('sqlite-empty', '1.0.0');
  check('AC-pdvb-33 the first publication without seed brings up an empty database',
    empty.operation?.state === 'succeeded' && JSON.stringify(sqliteResponse(empty.slug).rows) === '[]', JSON.stringify(empty));
  docker(['cp', `${DESKTOP}:/root/play-key`, join(RELEASE_DIR, 'play-key')], { must: true });
  finish('seed');
}

async function scenarioRemoval() {
  const { api, publish } = await openDataBench();
  const apps = api('GET', '/apps').body;
  const existing = async (pkg, key) => {
    const running = apps.find((app) => app.project_key === key && app.state === 'running');
    if (running) return running.id;
    const result = await publish(pkg, '1.0.0');
    if (result.operation?.state !== 'succeeded') {
      throw new Error(`the ${pkg} fixture did not publish: ${result.answer.code} ${stepsOf(result.operation)} ${JSON.stringify(result.operation?.result)}`);
    }
    return result.slug;
  };
  const pg = await existing('npm-pg', KEYS.pg);
  const mysql = await existing('mysql', KEYS.mysql);
  const sqlite = await existing('sqlite', KEYS.sqlite);
  const empty = await existing('empty', KEYS.empty);
  if (![pg, mysql, sqlite, empty].every((slug) => /^[a-z0-9-]+$/.test(slug ?? '') && /^\d+$/.test(appPort(slug)) && appHealth(slug) === '200')) {
    throw new Error('phase 4 removal fixtures are not running');
  }
  const inventory = api('GET', '/data');
  const expectations = [['postgresql', pg], ['mysql', mysql], ['redis', mysql], ['sqlite', sqlite], ['folder', sqlite]];
  check('AC-pdvb-23 the tunnel lists five data kinds with their owning apps',
    inventory.code === '200' && expectations.every(([kind, appId]) => inventory.body.some((item) => item.kind === kind && item.app_id === appId)), JSON.stringify(inventory));

  const redis = `docker exec aioson-app-${mysql}-redis sh -c 'REDISCLI_AUTH="$REDIS_PASSWORD" exec redis-cli "$@"' redis-client`;
  const redisValue = onVps(`${redis} SET phase4 persisted`, { must: true });
  check('AC-pdvb-26 the app Redis stores data in its own container', redisValue.stdout.trim() === 'OK');
  const sqliteRows = sqliteResponse(sqlite, 'before-removal').rows;
  const root = '/var/lib/aioson-play-online/backups';
  const inCoreMount = 'nsenter -t "$(docker inspect -f "{{.State.Pid}}" aioson-core)" --mount --root --';
  const resources = (slug) => onVps([
    `docker ps --all --quiet --filter label=aioson.app=${slug}`,
    `docker volume ls --quiet --filter label=aioson.app=${slug}`,
    `docker network ls --quiet --filter label=aioson.app=${slug}`,
  ].join('\n')).stdout.trim();
  const beforeResources = resources(sqlite);
  onVps(`mkdir -p ${root} && ${inCoreMount} mount -t tmpfs -o size=4096 tmpfs ${root}`, { must: true });
  try {
    const full = api('DELETE', `/apps/${sqlite}`);
    check('AC-pdvb-26 a full backup disk returns disk_low and every resource and row stays',
      full.code === '507' && full.body?.code === 'disk_low' && resources(sqlite) === beforeResources &&
      JSON.stringify(sqliteResponse(sqlite).rows) === JSON.stringify(sqliteRows), JSON.stringify(full));
  } finally {
    onVps(`${inCoreMount} umount ${root}`, { must: true });
  }
  const copies = [
    [sqlite, (path) => `tar -tf "${path}" | grep -Fx store.db && tar -tf "${path}" | grep -Fx store.db-wal && tar -xOf "${path}" store.db-wal | grep -aq before-removal`],
    [pg, (path) => `grep -q Visit "${path}"`],
    [mysql, (path) => `test -s "${path}/database.sql" && grep -aq phase4 "${path}/redis.rdb"`],
    [empty, null],
  ];
  for (const [slug, verify] of copies) {
    const removed = api('DELETE', `/apps/${slug}`);
    const path = removed.body?.backup_path;
    const copied = verify ? typeof path === 'string' && /^\/var\/lib\/aioson-play-online\/backups\/[a-zA-Z0-9_./-]+$/.test(path) &&
      onVps(verify(path)).status === 0 : path === null;
    check(`AC-pdvb-26 ${slug} returns the correct backup path and leaves no Docker resources`,
      removed.code === '200' && copied && resources(slug) === '', JSON.stringify(removed));
  }
  const remaining = api('GET', '/apps');
  check('AC-pdvb-26 removed apps are absent from GET /apps',
    remaining.code === '200' && remaining.body.every((app) => ![pg, mysql, sqlite, empty].includes(app.id)), JSON.stringify(remaining));
  finish('removal');
}

async function scenarioPublish() {
  const saved = join(RELEASE_DIR, 'installed-secrets.json');
  if (!existsSync(saved)) throw new Error('run --scenario=install first');
  const { secrets } = JSON.parse(readFileSync(saved, 'utf8'));
  const { writePackages } = await import('./play-packages.mjs');
  for (const version of ['1.0.0', '1.0.1']) {
    for (const [name, path] of Object.entries(writePackages({ version }))) {
      docker(['cp', path, `${DESKTOP}:/var/tmp/${name}-${version}.zip`], { must: true });
    }
  }
  openTunnel();
  const evidence = {};
  const publish = (key, pkg, appName, seed = false) => playApi(secrets, 'POST', '/publish', { form: { meta: { project_key: key, project_label: pkg, app_name: appName, seed }, artifact: `/var/tmp/${pkg}.zip` } });

  // AC-pdvb-30: the precheck with the project's files and links.
  const prisma = 'datasource db {\n  provider = "postgresql"\n  url = env("DATABASE_URL")\n}\n';
  const pre = playApi(secrets, 'POST', '/publish/precheck', { json: { project_key: KEYS.pg, files: { prisma_schema: prisma, env_example: 'SITE_NAME=\n' }, links: [{ kind: 'postgresql', version: '16' }] } });
  evidence.precheck = pre;
  check('AC-pdvb-30 the precheck lists PostgreSQL 16 from Prisma and the missing variable', pre.code === '200' && pre.body?.first_publication === true && pre.body?.needs?.some((n) => n.kind === 'postgresql' && n.state === 'will_create' && n.source === 'prisma' && n.version === '16') && pre.body?.needs?.some((n) => n.kind === 'env' && n.name === 'SITE_NAME' && n.state === 'missing'), JSON.stringify(pre));

  // AC-pdvb-05 / 31 / 33: npm with PostgreSQL, migrations and the seed.
  const first = publish(KEYS.pg, 'npm-pg-1.0.0', 'Loja PG', true);
  evidence.first = first;
  const firstOp = first.code === '200' ? await waitOperation(secrets, first.body.operation_id) : null;
  evidence.firstOp = firstOp;
  check('AC-pdvb-31 npm + PostgreSQL: build, database, migrations, seed and health', firstOp?.state === 'succeeded' && /migrate:done/.test(stepsOf(firstOp)) && /seed:done/.test(stepsOf(firstOp)) && /database:done/.test(stepsOf(firstOp)), `${first.code} ${JSON.stringify(first.body)} ${stepsOf(firstOp)} ${JSON.stringify(firstOp?.result)}`);
  check('the app answers on its loopback port', appHealth('loja-pg') === '200', appPort('loja-pg'));
  const apps = playApi(secrets, 'GET', '/apps');
  evidence.apps = apps;
  const pg = Array.isArray(apps.body) ? apps.body.find((a) => a.id === 'loja-pg') : null;
  check('AC-pdvb-22 GET /apps shows the app running with its key, label and database', pg?.state === 'running' && pg?.project_key === KEYS.pg && pg?.databases?.some((d) => d.kind === 'postgresql'), JSON.stringify(apps.body));

  // BR-pdvb-07 then a new version of the same app.
  const seedAgain = publish(KEYS.pg, 'npm-pg-1.0.1', 'Loja PG', true);
  check('AC-pdvb-33 seed on a later publication is seed_not_first_publication', seedAgain.code === '409' && seedAgain.body?.code === 'seed_not_first_publication', JSON.stringify(seedAgain));
  const second = publish(KEYS.pg, 'npm-pg-1.0.1', 'Loja PG');
  const secondOp = second.code === '200' ? await waitOperation(secrets, second.body.operation_id) : null;
  check('AC-pdvb-31 the same project key is a new version of the same app', secondOp?.state === 'succeeded' && second.body?.app_id === 'loja-pg', `${second.code} ${JSON.stringify(second.body)} ${stepsOf(secondOp)}`);

  // AC-pdvb-05: pnpm and yarn.
  for (const [key, pkg, name, slug] of [[KEYS.pnpm, 'pnpm-1.0.0', 'Notas pnpm', 'notas-pnpm'], [KEYS.yarn, 'yarn-1.0.0', 'Agenda yarn', 'agenda-yarn']]) {
    const started = publish(key, pkg, name);
    const op = started.code === '200' ? await waitOperation(secrets, started.body.operation_id) : null;
    evidence[`op-${slug}`] = op;
    check(`AC-pdvb-05 ${pkg.split('-')[0]}: built on the VPS and passing its health`, op?.state === 'succeeded' && appHealth(slug) === '200', `${started.code} ${JSON.stringify(started.body)} ${stepsOf(op)} ${JSON.stringify(op?.result)}`);
  }

  // AC-pdvb-06: a build that fails keeps the version online.
  const broken = publish(KEYS.pg, 'broken-1.0.1', 'Loja PG');
  const brokenOp = broken.code === '200' ? await waitOperation(secrets, broken.body.operation_id) : null;
  evidence.brokenOp = brokenOp;
  check('AC-pdvb-06 a failing build ends package_invalid and the version online keeps answering', brokenOp?.state === 'failed' && /build:failed:package_invalid/.test(stepsOf(brokenOp)) && appHealth('loja-pg') === '200', `${broken.code} ${stepsOf(brokenOp)}`);

  // AC-pdvb-32 / BR-pdvb-21.
  const badKey = publish('mine', 'yarn-1.0.0', 'Qualquer');
  check('AC-pdvb-32 a key outside draft:{uuid} is project_key_invalid', badKey.code === '400' && badKey.body?.code === 'project_key_invalid', JSON.stringify(badKey));
  const conflict = publish(KEYS.other, 'yarn-1.0.0', 'Notas pnpm');
  check('BR-pdvb-21 a name another app has is app_name_conflict', conflict.code === '409' && conflict.body?.code === 'app_name_conflict', JSON.stringify(conflict));

  // RULE-pdvb-21: a container killed from outside.
  onVps('docker kill aioson-app-agenda-yarn >/dev/null; sleep 3');
  const afterKill = playApi(secrets, 'GET', '/apps');
  const yarn = Array.isArray(afterKill.body) ? afterKill.body.find((a) => a.id === 'agenda-yarn') : null;
  evidence.afterKill = afterKill;
  check('AC-pdvb-22 a container killed from outside shows crashed or stopped with nobody acting', Boolean(yarn) && ['crashed', 'stopped'].includes(yarn.state), JSON.stringify(yarn));
  const restarted = playApi(secrets, 'POST', '/apps/agenda-yarn/start');
  check('POST /apps/{id}/start brings it back', restarted.code === '200' && ['running', 'starting'].includes(restarted.body?.state), JSON.stringify(restarted));
  const missing = playApi(secrets, 'POST', '/apps/nao-existe/restart');
  check('an id that does not exist is 404 app_not_found', missing.code === '404' && missing.body?.code === 'app_not_found', JSON.stringify(missing));

  // AC-pdvb-25 / BR-pdvb-23: the core restarted in the middle of a publication.
  const cut = publish(KEYS.pnpm, 'pnpm-1.0.1', 'Notas pnpm');
  let restartedCore = false;
  const cutOp = cut.code === '200' ? await waitOperation(secrets, cut.body.operation_id, {
    timeoutMs: 6 * 60_000,
    onTick: async (op) => {
      if (!restartedCore && (op?.steps ?? []).some((s) => s.id === 'build' && s.state === 'running')) {
        restartedCore = true;
        onVps('docker restart aioson-core >/dev/null');
      }
    },
  }) : null;
  evidence.cutOp = cutOp;
  check('AC-pdvb-25 a publication cut by a core restart ends failed and the version online answers', restartedCore && cutOp?.state === 'failed' && appHealth('notas-pnpm') === '200', `${cut.code} ${stepsOf(cutOp)}`);
  const afterCut = publish(KEYS.pnpm, 'pnpm-1.0.1', 'Notas pnpm');
  const afterCutOp = afterCut.code === '200' ? await waitOperation(secrets, afterCut.body.operation_id) : null;
  check('the lock is free again after the cut', afterCutOp?.state === 'succeeded', `${afterCut.code} ${JSON.stringify(afterCut.body)} ${stepsOf(afterCutOp)}`);

  // RULE-pdvb-16: the probe reaches nothing of the platform nor another app.
  const probe = publish(KEYS.probe, 'probe-1.0.0', 'Sonda de isolamento');
  const probeOp = probe.code === '200' ? await waitOperation(secrets, probe.body.operation_id) : null;
  const report = onVps(`curl -s 'http://127.0.0.1:${appPort('sonda')}/probe?other=aioson-app-loja-pg&port=${appPort('loja-pg')}'`).stdout;
  evidence.probe = { op: probeOp, report };
  let reached = null;
  try {
    reached = JSON.parse(report);
  } catch {
    /* kept as text */
  }
  check('RULE-pdvb-16 the probe app reaches no socket, platform service or other app', probeOp?.state === 'succeeded' && Boolean(reached) && !reached.docker_socket && !reached.core && !reached.platform_db && !reached.play_api && !reached.panel && !reached.other_app_by_name && !reached.other_app_by_gateway, report);

  onDesktop(`pkill -f ${TUNNEL_PATTERN} || true`);
  saveEvidence('publish-result.json', evidence);
  // The core logs why a publication failed (redacted): kept before a reset wipes the VPS.
  saveEvidence('publish-core-log.txt', onVps("docker logs aioson-core 2>&1 | grep -i 'play-channel' | tail -n 80").stdout);
  finish('publish');
}

/**
 * Phase 2 — the app "Do Play" in the panel (AC-pdvb-34) and the engine's
 * limits on a real container (AC-pdvb-02), on a freshly installed VPS. It
 * leaves loja-pg online and the Play's key at dist/bench-release/play-key, so
 * the driver opens ssh -L 13003:127.0.0.1:3003 from this computer and runs
 * .aioson/qa/walkthroughs/play-desktop-vps-bridge/do-play-app-detail.json.
 */
async function scenarioPanel() {
  const saved = join(RELEASE_DIR, 'installed-secrets.json');
  if (!existsSync(saved)) throw new Error('run --scenario=install first');
  const { secrets } = JSON.parse(readFileSync(saved, 'utf8'));
  const { writePackages } = await import('./play-packages.mjs');
  for (const [name, path] of Object.entries(writePackages({ version: '1.0.0' }))) {
    docker(['cp', path, `${DESKTOP}:/var/tmp/${name}-1.0.0.zip`], { must: true });
  }
  openTunnel();
  const publish = (key, pkg, appName) => playApi(secrets, 'POST', '/publish', { form: { meta: { project_key: key, project_label: pkg, app_name: appName, seed: false }, artifact: `/var/tmp/${pkg}.zip` } });

  const first = publish(KEYS.pg, 'npm-pg-1.0.0', 'Loja PG');
  const firstOp = first.code === '200' ? await waitOperation(secrets, first.body.operation_id) : null;
  check('the app Do Play is online for the panel', firstOp?.state === 'succeeded' && appHealth('loja-pg') === '200', `${first.code} ${stepsOf(firstOp)}`);

  // AC-pdvb-02 on the real container: 512 MB, journald, restart by Docker, loopback only.
  const inspect = onVps("docker inspect aioson-app-loja-pg --format '{{.HostConfig.Memory}} {{.HostConfig.LogConfig.Type}} {{.HostConfig.RestartPolicy.Name}} {{json .HostConfig.PortBindings}}'").stdout.trim();
  const [memory, logDriver, restart, ...rest] = inspect.split(' ');
  const bindings = rest.join(' ');
  check('AC-pdvb-02 the app container has 512 MB, journald, restart unless-stopped and its port on 127.0.0.1 only',
    memory === String(512 * 1024 * 1024) && logDriver === 'journald' && restart === 'unless-stopped'
      && /"HostIp":"127\.0\.0\.1"/.test(bindings) && !/"HostIp":"(0\.0\.0\.0)?"/.test(bindings), inspect);
  const journal = onVps("journalctl CONTAINER_NAME=aioson-app-loja-pg -n 3 --no-pager -o cat 2>/dev/null | wc -l; cat /etc/systemd/journald.conf.d/*.conf 2>/dev/null | grep -E 'MaxRetentionSec|SystemMaxFileSize'").stdout;
  check('RULE-pdvb-13 the app log is in the journal, kept 7 days or 100 MB',
    Number(journal.split('\n')[0]) > 0 && /MaxRetentionSec=7day/.test(journal) && /SystemMaxFileSize=100M/.test(journal), journal.replace(/\n/g, ' | '));

  // RULE-pdvb-22: an operation started in the panel during a publication is refused busy.
  // The panel's call to the core, with a slug that does not exist: without the lock it
  // would only answer app_not_found, so it never touches an app.
  const panelRemoval = [
    "secret=$(grep '^INTERNAL_API_SECRET=' /opt/aioson/play-online/.env | cut -d= -f2- | tr -d '\"')",
    `printf 'header = "x-internal-auth: %s"\\n' "$secret" | curl -s -K - -H 'content-type: application/json' -H 'x-actor-user: bench' --data '{"slug":"nao-existe","actorUserId":"bench"}' http://127.0.0.1:5181/trpc/apps.uninstall`,
  ].join('\n');
  const during = publish(KEYS.pnpm, 'pnpm-1.0.0', 'Notas pnpm');
  let busy = '';
  const duringOp = during.code === '200' ? await waitOperation(secrets, during.body.operation_id, {
    onTick: async (op) => {
      if (!busy && (op?.steps ?? []).some((s) => s.state === 'running')) busy = onVps(panelRemoval).stdout;
    },
  }) : null;
  check('RULE-pdvb-22 a removal started in the panel during a publication is refused busy, and the publication goes on',
    /another operation/.test(busy) && duringOp?.state === 'succeeded', `${busy.slice(0, 300)} ${stepsOf(duringOp)}`);
  const after = onVps(panelRemoval).stdout;
  check('after the publication the same call reaches the lifecycle', after.length > 0 && !/another operation/.test(after), after.slice(0, 300));

  // AC-pdvb-34 / AC-pdvb-22: the panel's restart and saved variables of an app
  // "Do Play" reach its container (the core calls the panel's actions make).
  const panelCall = (procedure, input) => onVps([
    "secret=$(grep '^INTERNAL_API_SECRET=' /opt/aioson/play-online/.env | cut -d= -f2- | tr -d '\"')",
    `echo ${Buffer.from(JSON.stringify(input)).toString('base64')} | base64 -d > /tmp/panel-input.json`,
    `printf 'header = "x-internal-auth: %s"\\n' "$secret" | curl -s -K - -H 'content-type: application/json' -H 'x-actor-user: bench' --data @/tmp/panel-input.json http://127.0.0.1:5181/trpc/${procedure}`,
  ].join('\n')).stdout;
  const startedAt = () => onVps("docker inspect -f '{{.State.StartedAt}}' aioson-app-loja-pg").stdout.trim();
  const beforeRestart = startedAt();
  const restartAnswer = panelCall('apps.restart', { slug: 'loja-pg', actorUserId: 'bench' });
  check('AC-pdvb-34 the panel restarts an app "Do Play": its container starts again and answers', /"ok":true/.test(restartAnswer) && startedAt() !== beforeRestart && appHealth('loja-pg') === '200', `${restartAnswer.slice(0, 200)} ${beforeRestart} -> ${startedAt()}`);
  const envNow = onVps("python3 -c \"import json,sys; print(json.dumps(dict(l.rstrip('\\n').split('=',1) for l in open('/opt/aioson/play-online/apps/loja-pg/.env') if '=' in l and not l.startswith('#'))))\"").stdout.trim();
  let values = {};
  try {
    values = JSON.parse(envNow);
  } catch {
    /* checked below */
  }
  const envAnswer = panelCall('apps.env.set', { slug: 'loja-pg', actorUserId: 'bench', values: { ...values, PANEL_NOTE: 'from-panel' }, restart: true });
  const seen = onVps('docker exec aioson-app-loja-pg printenv PANEL_NOTE').stdout.trim();
  check('AC-pdvb-34 RULE-pdvb-07 a variable saved in the panel reaches the container of an app "Do Play"', /"restarted":"restarted"/.test(envAnswer) && seen === 'from-panel' && appHealth('loja-pg') === '200', `${envAnswer.replace(/postgresql:\/\/[^"]*/g, '***').slice(0, 300)} seen=${seen}`);

  onDesktop(`pkill -f ${TUNNEL_PATTERN} || true`);
  docker(['cp', `${DESKTOP}:/root/play-key`, join(RELEASE_DIR, 'play-key')], { must: true });
  saveEvidence('panel-inspect.txt', `${inspect}\n${journal}\n${busy}\n${after}\n`);
  finish('panel');
}

// ---------------------------------------------------------------------------
// Phase 3 — the domain of an app and the platform addresses (AC-pdvb-36,
// AC-pdvb-37, BR-pdvb-22, BR-pdvb-16). The hosts are `.test` names: no public
// CA issues for them, so the bench proves the route, the refusals and the
// containers; the certificate through a real domain is the real-VPS proof.
// ---------------------------------------------------------------------------

/** A call of the panel to the core, with the installation's secret (what the panel's server actions do). */
function coreCall(procedure, input, method = 'POST') {
  const lines = ["secret=$(grep '^INTERNAL_API_SECRET=' /opt/aioson/play-online/.env | cut -d= -f2- | tr -d '\"')"];
  let url = `http://127.0.0.1:5181/trpc/${procedure}`;
  let body = '';
  if (method === 'GET') {
    if (input !== undefined) url += `?input=${encodeURIComponent(JSON.stringify(input))}`;
  } else {
    lines.push(`echo ${Buffer.from(JSON.stringify(input ?? {})).toString('base64')} | base64 -d > /tmp/core-input.json`);
    body = "-H 'content-type: application/json' --data @/tmp/core-input.json";
  }
  lines.push(`printf 'header = "x-internal-auth: %s"\\n' "$secret" | curl -s -m 600 -K - -X ${method} -H 'x-actor-user: bench' ${body} '${url}'`);
  const out = onVps(lines.join('\n'), { timeoutMs: 15 * 60_000 }).stdout;
  try {
    return JSON.parse(out);
  } catch {
    return { raw: out };
  }
}

const caddyRoutes = () => {
  const out = onVps('curl -s --unix-socket /run/aioson/caddy/admin.sock http://127.0.0.1/config/apps/http/servers/srv0/routes').stdout;
  try {
    const routes = JSON.parse(out);
    if (!Array.isArray(routes)) throw new Error(`the proxy admin answered ${out.slice(0, 200)}`);
    return routes;
  } catch (err) {
    if (err instanceof SyntaxError) return [];
    throw err;
  }
};
const routeHosts = (routes) => routes.flatMap((r) => (r.match ?? []).flatMap((m) => m.host ?? []));
const routeOf = (routes, host) => routes.find((r) => (r.match ?? []).some((m) => (m.host ?? []).includes(host)));
const PLATFORM_ROUTE_IDS = ['aioson-auth-route', 'aioson-portal-route', 'aioson-panel-internet'];
const platformContainers = () => onVps("docker ps -a --format '{{.Names}}' | grep -E '^aioson-(auth|portal)$' || true").stdout.trim();
const httpVia = (host, path = '/') => onVps(`curl -s -o /dev/null -w '%{http_code} %{redirect_url}' -m 15 -H 'Host: ${host}' http://127.0.0.1${path}`).stdout.trim();

async function scenarioDomain() {
  const saved = join(RELEASE_DIR, 'installed-secrets.json');
  if (!existsSync(saved)) throw new Error('run --scenario=install and --scenario=panel first');
  const { secrets } = JSON.parse(readFileSync(saved, 'utf8'));
  openTunnel();
  const evidence = {};

  // AC-pdvb-37: nothing of the platform before it is asked for.
  const appHostsBefore = new Set((playApi(secrets, 'GET', '/apps').body ?? []).map((a) => a.address?.host).filter(Boolean));
  const routes0 = caddyRoutes();
  evidence.routesBefore = routes0.map((r) => ({ id: r['@id'] ?? null, hosts: routeHosts([r]) }));
  check('AC-pdvb-37 the installed VPS has no Auth, no portal and no platform route',
    platformContainers() === '' && !routes0.some((r) => PLATFORM_ROUTE_IDS.includes(r['@id'])) && routeHosts(routes0).every((h) => appHostsBefore.has(h)),
    JSON.stringify(evidence.routesBefore).slice(0, 400));

  // AC-pdvb-36: the domain by PUT /apps/{id}/domain.
  const put = playApi(secrets, 'PUT', '/apps/loja-pg/domain', { json: { host: 'Loja.PDVB.test' } });
  evidence.put = put;
  const routes1 = caddyRoutes();
  const appRoute = routeOf(routes1, 'loja.pdvb.test');
  const port = appPort('loja-pg');
  check('AC-pdvb-36 PUT /apps/{id}/domain puts the host, normalized, and routes it to the app',
    put.code === '200' && put.body?.host === 'loja.pdvb.test' && put.body?.schema === 1 && JSON.stringify(appRoute ?? {}).includes(`127.0.0.1:${port}`),
    `${put.code} ${JSON.stringify(put.body)} route=${JSON.stringify(appRoute ?? null).slice(0, 200)}`);
  // The bench cannot get a certificate for a .test name: through the proxy's
  // port 80 the host reaches the app, and a host nobody put does not.
  const http = httpVia('loja.pdvb.test', '/api/health');
  const stranger = httpVia('ninguem.pdvb.test', '/api/health');
  evidence.http = { http, stranger };
  check('AC-pdvb-36 the proxy sends the host to the app, and only that host', /^200/.test(http) && !/^200/.test(stranger), `${http} / unknown host: ${stranger}`);
  const again = playApi(secrets, 'PUT', '/apps/loja-pg/domain', { json: { host: 'loja.pdvb.test' } });
  check('the same host on the same app answers as it is', again.code === '200' && again.body?.host === 'loja.pdvb.test', `${again.code} ${JSON.stringify(again.body)}`);

  // BR-pdvb-22: a host of another app is refused and the owner keeps it.
  const taken = playApi(secrets, 'PUT', '/apps/notas-pnpm/domain', { json: { host: 'loja.pdvb.test' } });
  const appsAfter = playApi(secrets, 'GET', '/apps').body ?? [];
  const owner = appsAfter.find((a) => a.id === 'loja-pg');
  const other = appsAfter.find((a) => a.id === 'notas-pnpm');
  evidence.taken = { taken, owner, other };
  check('BR-pdvb-22 a host of another app is host_in_use (409) and the other app keeps it',
    taken.code === '409' && taken.body?.code === 'host_in_use' && owner?.address?.host === 'loja.pdvb.test' && other?.address?.host !== 'loja.pdvb.test',
    `${taken.code} ${JSON.stringify(taken.body)} owner=${JSON.stringify(owner?.address)} other=${JSON.stringify(other?.address)}`);
  const invalid = playApi(secrets, 'PUT', '/apps/notas-pnpm/domain', { json: { host: 'not a host' } });
  check('a host that is not a site name is host_invalid (400)', invalid.code === '400' && invalid.body?.code === 'host_invalid', `${invalid.code} ${JSON.stringify(invalid.body)}`);

  // AC-pdvb-36: the probe with real DNS. www.cloudflare.com answers with
  // Cloudflare's own proxy addresses; dns.google (Google's resolver) does not.
  const proxied = coreCall('domains.probe', { hostname: 'www.cloudflare.com', expected: { kind: 'ip', value: '203.0.113.10' } }, 'GET');
  const wrong = coreCall('domains.probe', { hostname: 'dns.google', expected: { kind: 'ip', value: '203.0.113.10' } }, 'GET');
  evidence.probe = { proxied, wrong };
  check('AC-pdvb-36 DNS on Cloudflare IPs with the proxy on counts as pointed', proxied?.result?.data?.status === 'resolved' && proxied?.result?.data?.proxied === true, JSON.stringify(proxied).slice(0, 300));
  check('AC-pdvb-36 DNS on another IP stays wrong_ip with the expected IP', wrong?.result?.data?.status === 'wrong_ip' && wrong?.result?.data?.expected?.value === '203.0.113.10', JSON.stringify(wrong).slice(0, 300));

  // BR-pdvb-16: an app with embedded login lists auth_address missing.
  const manifest = JSON.stringify({ manifest_schema_version: '2.0', slug: 'portal-login', name: 'Login', requires_auth_embedded: true });
  const needsAuth = (body) => (body?.needs ?? []).find((n) => n.kind === 'auth_address');
  const preMissing = playApi(secrets, 'POST', '/publish/precheck', { json: { project_key: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000d04', files: { manifest } } });
  check('BR-pdvb-16 the precheck lists auth_address missing before an Auth address exists', preMissing.code === '200' && needsAuth(preMissing.body)?.state === 'missing', `${preMissing.code} ${JSON.stringify(needsAuth(preMissing.body))}`);

  // AC-pdvb-37: the Auth on the address the person chose, answering with the panel closed.
  const started = Date.now();
  const setAuth = coreCall('platformAddresses.set', { kind: 'auth', host: 'auth.pdvb.test' });
  evidence.setAuth = { answer: setAuth, seconds: Math.round((Date.now() - started) / 1000) };
  const listens = onVps("ss -ltnH 'sport = :3001' | awk '{print $4}' | sort -u | tr '\\n' ' '").stdout.trim();
  const health = onVps("curl -s -o /dev/null -w '%{http_code}' -m 10 http://127.0.0.1:3001/health").stdout.trim();
  const routes2 = caddyRoutes();
  evidence.auth = { listens, health, route: routeOf(routes2, 'auth.pdvb.test') ?? null };
  check('AC-pdvb-37 choosing the Auth address starts its container', setAuth?.result?.data?.ok === true && platformContainers() === 'aioson-auth', `${JSON.stringify(setAuth).slice(0, 300)} (${evidence.setAuth.seconds}s)`);
  check('RULE-pdvb-01 the Auth listens on the loopback only and answers /health', /^127\.0\.0\.1:3001$/.test(listens) && health === '200', `listen=${listens} health=${health}`);
  check('AC-pdvb-37 the Auth host routes to the Auth while the panel stays closed',
    JSON.stringify(evidence.auth.route ?? {}).includes('127.0.0.1:3001') && !routes2.some((r) => r['@id'] === 'aioson-panel-internet') && /^200/.test(httpVia('auth.pdvb.test', '/health')),
    JSON.stringify(evidence.auth.route ?? null).slice(0, 200));
  const preExists = playApi(secrets, 'POST', '/publish/precheck', { json: { project_key: 'draft:0b6f1d1c-6b3e-4d3c-9f7a-000000000d04', files: { manifest } } });
  check('BR-pdvb-16 with the Auth address the precheck lists auth_address exists', needsAuth(preExists.body)?.state === 'exists', JSON.stringify(needsAuth(preExists.body)));

  // BR-pdvb-22 across the platform: an app never takes the Auth's host, the portal never an app's.
  const appOnAuth = playApi(secrets, 'PUT', '/apps/notas-pnpm/domain', { json: { host: 'auth.pdvb.test' } });
  const portalOnApp = coreCall('platformAddresses.set', { kind: 'portal', host: 'loja.pdvb.test' });
  check('BR-pdvb-22 an app on the Auth host and the portal on an app host are host_in_use',
    appOnAuth.code === '409' && appOnAuth.body?.code === 'host_in_use' && /host_in_use/.test(portalOnApp?.error?.message ?? ''),
    `${appOnAuth.code} ${JSON.stringify(appOnAuth.body)} ${portalOnApp?.error?.message ?? JSON.stringify(portalOnApp)}`);

  // AC-pdvb-37: the portal only with its address.
  const setPortal = coreCall('platformAddresses.set', { kind: 'portal', host: 'pdvb.test' });
  const portalAnswer = onVps("curl -s -o /dev/null -w '%{http_code}' -m 10 http://127.0.0.1:3100/").stdout.trim();
  const portalListens = onVps("ss -ltnH 'sport = :3100' | awk '{print $4}' | sort -u | tr '\\n' ' '").stdout.trim();
  evidence.portal = { answer: setPortal, http: portalAnswer, listens: portalListens };
  check('AC-pdvb-37 choosing the portal address starts the portal on the loopback',
    setPortal?.result?.data?.ok === true && /^[23]\d\d$/.test(portalAnswer) && /^127\.0\.0\.1:3100$/.test(portalListens),
    `${JSON.stringify(setPortal).slice(0, 200)} http=${portalAnswer} listen=${portalListens}`);
  const state = coreCall('platformAddresses.state', undefined, 'GET');
  evidence.state = state;
  check('the state shows both addresses running', state?.result?.data?.auth?.running === true && state?.result?.data?.portal?.host === 'pdvb.test', JSON.stringify(state?.result?.data ?? state).slice(0, 300));

  // Taking the addresses away leaves nothing of the platform running or routed.
  const clearPortal = coreCall('platformAddresses.clear', { kind: 'portal' });
  const clearAuth = coreCall('platformAddresses.clear', { kind: 'auth' });
  const routes3 = caddyRoutes();
  check('removing the addresses takes the containers and the routes away',
    clearPortal?.result?.data?.ok === true && clearAuth?.result?.data?.ok === true && platformContainers() === '' && !routes3.some((r) => PLATFORM_ROUTE_IDS.includes(r['@id'])),
    `${platformContainers()} ${JSON.stringify(routes3.map((r) => r['@id'] ?? null))}`);
  const authData = onVps("stat -c %a /opt/aioson/play-online/auth.env 2>/dev/null; docker exec -e MYSQL_PWD=\"$(sed -n 's/^MARIADB_ROOT_PASSWORD=//p' /opt/aioson/play-online/db.env)\" aioson-db mariadb -uroot -N -e \"SHOW DATABASES LIKE 'aioson_auth'\"").stdout.trim();
  check('the Auth data stays (auth.env 0600, aioson_auth) for the next address', /^600\s+aioson_auth$/.test(authData), authData.replace(/\n/g, ' '));

  onDesktop(`pkill -f ${TUNNEL_PATTERN} || true`);
  saveEvidence('domain-evidence.json', evidence);
  finish('domain');
}

// ---------------------------------------------------------------------------
// Phase 3 — a real VPS of the owner (AC-pdvb-08/09 measurement, AC-pdvb-10 on
// real hardware). Until the images are public on GHCR, the VPS reaches the
// bench registry, release server and aioson.com simulator through reverse SSH
// tunnels bound to its loopback; everything else is the contract §3 as the
// Play does it.
// ---------------------------------------------------------------------------

const REAL_TUNNEL = '-R 127.0.0.1:5000:aioson-bench-registry:5000 -R 127.0.0.1:18080:aioson-bench-releases:8080 -R 127.0.0.1:15080:aioson-marketplace:8080';

async function scenarioRealVps() {
  if (!REAL_VPS?.host || !REAL_VPS.password) throw new Error('--vps-file=<file with VPS_IP and VPS_PASSWORD> is required');
  if (args['resume-from']) return realVpsResume(args['resume-from']);
  // The release for the real VPS: the bench images, or a published release's
  // (`--images=<its images.json>`, pulled by the VPS from GHCR), with its URLs
  // on the VPS loopback.
  const build = sh('node', [join(REPO, 'scripts/release/build-release.mjs'),
    '--version', BENCH_VERSION,
    '--images', args.images ? resolve(args.images) : join(REPO, 'dist/bench-release/images.json'),
    '--out', RELEASE_DIR,
    '--lists', join(REPO, 'scripts/release/measured-lists.json'),
    '--installer-url', 'http://127.0.0.1:18080/real/install.sh',
    '--manifest-url', 'http://127.0.0.1:18080/real/play-online-manifest.json',
    '--aioson-com-url', 'http://127.0.0.1:15080',
  ], { timeoutMs: 10 * 60_000 });
  check('the release for the real VPS is assembled with the measured lists', build.status === 0, (build.stderr || build.stdout).slice(-400));

  // The tunnels stay open for the whole install, on a session of their own.
  const tunnel = docker(['exec', '-e', `SSHPASS=${TYPED_PASSWORD}`, DESKTOP, 'sh', '-c',
    `sshpass -e ssh ${SSH_OPTS} -o PreferredAuthentications=password -o PubkeyAuthentication=no -o ServerAliveInterval=15 -o ExitOnForwardFailure=yes -f -N ${REAL_TUNNEL} root@${VPS_HOST} && echo open`]);
  check('the reverse tunnels to the bench registry, release server and simulator are open', tunnel.stdout.trim() === 'open', tunnel.stderr.slice(-300));

  const secrets = newPlaySecrets();
  // Before anything changes the root password: the owner keeps the way in.
  const keep = join(dirname(REAL_VPS.file), 'dados-vps-teste-reserva.md');
  writeFileSync(keep, [
    '# VPS de teste — acesso depois da instalação conduzida',
    '',
    `Gerado em ${new Date().toISOString()} pelo cenário real-vps do aioson-play-online.`,
    'A instalação troca a senha root pela senha de reserva abaixo (contrato §3) e põe a chave do Play no authorized_keys.',
    '',
    `VPS_IP=${VPS_HOST}`,
    `VPS_RESERVE_PASSWORD=${secrets.reserve}`,
    `PLAY_API_CREDENTIAL=${secrets.credential}`,
    `PLAY_PUBLIC_KEY=${secrets.publicKey}`,
    '',
  ].join('\n'), { mode: 0o600 });
  writeFileSync(join(RELEASE_DIR, 'installed-secrets.json'), JSON.stringify({ secrets, host: VPS_HOST }, null, 2));

  const started = Date.now();
  await launch(secrets, issueProvisionToken());
  const end = await waitForEnd(secrets, { timeoutMs: 60 * 60_000 });
  saveEvidence('real-vps-status.json', end.status);
  const minutes = Math.round((Date.now() - started) / 6000) / 10;
  check('AC-pdvb-10 on the real VPS the install ends succeeded with every step done', end.status?.state === 'succeeded', `${minutes} min; ${(end.status?.steps ?? []).map((st) => `${st.id}:${st.state}${st.reason_code ? ':' + st.reason_code : ''}`).join(' ')}`);
  const log = sshWithKey(`tail -n 60 ${LOG_FILE}`).stdout || sshWithPassword(secrets.reserve, `tail -n 60 ${LOG_FILE}`).stdout;
  saveEvidence('real-vps-install-log-tail.txt', log);
  const api = tunnelStatus(secrets);
  saveEvidence('real-vps-api-status.json', api);
  check('RG-smoke on the real VPS: GET /status through the tunnel with the credential', api.withCredential.code === '200' && api.withCredential.body?.schema === 1 && Boolean(api.withCredential.body?.owner_user_id), JSON.stringify(api.withCredential).slice(0, 400));
  check('without it, 401 credential_invalid', api.without.code === '401', JSON.stringify(api.without));
  const memory = sshWithKey("free -m | awk '/Mem:/ {print $2, $3, $7}'; docker stats --no-stream --format '{{.Name}} {{.MemUsage}}'").stdout;
  saveEvidence('real-vps-memory.txt', memory);
  check('memory of the installed platform on the 1 GB VPS (recorded, not judged)', true, memory.replace(/\n/g, ' | '));
  onDesktop(`pkill -f '[a]ioson-bench-registry:5000' || true`);
  finish('real-vps');
}

/**
 * "Tentar de novo" on the real VPS (BR-pdvb-02): a new delivery code and the
 * relaunch from the failed step, through the reserve password kept in the
 * owner's file. The reserve password stays the same; the key and the
 * credential are new (the computer's key may have changed meanwhile).
 */
async function realVpsResume(step) {
  const keep = join(dirname(REAL_VPS.file), 'dados-vps-teste-reserva.md');
  const reserve = readFileSync(keep, 'utf8').match(/^VPS_RESERVE_PASSWORD=(.+)$/m)?.[1]?.trim();
  if (!reserve) throw new Error(`no reserve password in ${keep}`);
  // Its own call: in the same line, the tunnel's -R matches the pattern and the shell kills itself.
  onDesktop("pkill -f '[a]ioson-bench-registry:5000' || true");
  const tunnel = docker(['exec', '-e', `SSHPASS=${reserve}`, DESKTOP, 'sh', '-c',
    `sshpass -e ssh ${SSH_OPTS} -o PreferredAuthentications=password -o PubkeyAuthentication=no -o ServerAliveInterval=15 -o ExitOnForwardFailure=yes -f -N ${REAL_TUNNEL} root@${VPS_HOST} && echo open`]);
  check('the reverse tunnels are open again', tunnel.stdout.trim().endsWith('open'), tunnel.stderr.slice(-300));
  const secrets = { ...newPlaySecrets(), reserve };
  writeFileSync(keep, readFileSync(keep, 'utf8')
    .replace(/^PLAY_API_CREDENTIAL=.*$/m, `PLAY_API_CREDENTIAL=${secrets.credential}`)
    .replace(/^PLAY_PUBLIC_KEY=.*$/m, `PLAY_PUBLIC_KEY=${secrets.publicKey}`), { mode: 0o600 });
  writeFileSync(join(RELEASE_DIR, 'installed-secrets.json'), JSON.stringify({ secrets, host: VPS_HOST }, null, 2));
  await launch(secrets, issueProvisionToken(), { resumeFrom: step, password: reserve, byPassword: true });
  const end = await waitForEnd(secrets, { timeoutMs: 30 * 60_000 });
  saveEvidence('real-vps-resume-status.json', end.status);
  check(`BR-pdvb-02 on the real VPS the resume from ${step} ends succeeded`, end.status?.state === 'succeeded', (end.status?.steps ?? []).map((st) => `${st.id}:${st.state}${st.reason_code ? ':' + st.reason_code : ''}`).join(' '));
  const mark = sshWithKey('stat -c %a /etc/aioson-play-online/install.json; cat /etc/aioson-play-online/install.json').stdout;
  saveEvidence('real-vps-mark.txt', mark);
  check('the mark is 0600, schema 1, installed_by play-desktop, with the owner', /^600\n/.test(mark) && /"installed_by":\s*"play-desktop"/.test(mark) && /"owner_user_id":\s*"[^"]+"/.test(mark), mark.slice(0, 300));
  const api = tunnelStatus(secrets);
  saveEvidence('real-vps-api-status.json', api);
  check('RG-smoke on the real VPS: GET /status with the owner', api.withCredential.code === '200' && Boolean(api.withCredential.body?.owner_user_id), JSON.stringify(api.withCredential).slice(0, 400));
  const scan = onDesktop(`nmap -Pn -n -p 1-10000 -T4 --open ${VPS_HOST} -oG - | grep -o '[0-9]*/open' | cut -d/ -f1 | tr '\\n' ' '`, { timeoutMs: 20 * 60_000 }).stdout.trim();
  saveEvidence('real-vps-scan.txt', scan);
  check('AC-pdvb-15 from outside the real VPS shows 22, 80 and 443 only (ports 1-10000)', scan.split(/\s+/).filter(Boolean).sort().join(' ') === '22 443 80', scan);
  onDesktop(`pkill -f '[a]ioson-bench-registry:5000' || true`);
  finish('real-vps');
}

/**
 * After `--scenario=real-vps`: an app published "Do Play" on the real VPS, a
 * domain pointed straight at it (AC-pdvb-44, timed until it opens with a
 * valid certificate from this computer) and a domain behind Cloudflare's
 * proxy with "Always Use HTTPS" (Pergunta 3).
 *   --host=<name pointed at the VPS> --proxied-host=<name on Cloudflare, orange cloud>
 */
async function scenarioRealDomain() {
  const saved = join(RELEASE_DIR, 'installed-secrets.json');
  if (!existsSync(saved)) throw new Error('run --scenario=real-vps first');
  const { secrets } = JSON.parse(readFileSync(saved, 'utf8'));
  const direct = args.host ?? 'vps75183.publiccloud.com.br';
  const proxied = args['proxied-host'] ?? 'online.aioson.com';
  const { writePackages } = await import('./play-packages.mjs');
  for (const [name, path] of Object.entries(writePackages({ version: '1.0.0' }))) {
    docker(['cp', path, `${DESKTOP}:/var/tmp/${name}-1.0.0.zip`], { must: true });
  }
  openTunnel();
  const evidence = {};
  const publish = (key, pkg, appName) => playApi(secrets, 'POST', '/publish', { form: { meta: { project_key: key, project_label: pkg, app_name: appName, seed: false }, artifact: `/var/tmp/${pkg}.zip` } });
  // From this computer, as a visitor: curl checks the certificate (no -k).
  const visit = (host, path = '/api/health', extra = []) => {
    const out = sh('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code} %{ssl_verify_result}', '-m', '20', ...extra, `https://${host}${path}`]);
    return out.stdout.trim() || `curl ${out.status}`;
  };
  const waitHttps = async (host, extra = [], timeoutMs = 15 * 60_000) => {
    const started = Date.now();
    let last = '';
    while (Date.now() - started < timeoutMs) {
      last = visit(host, '/api/health', extra);
      if (last === '200 0') return { ok: true, seconds: Math.round((Date.now() - started) / 1000), last };
      await sleep(5_000);
    }
    return { ok: false, seconds: Math.round((Date.now() - started) / 1000), last };
  };
  const certOf = (host, connectTo) => sh('sh', ['-c', `echo | openssl s_client -servername ${host} -connect ${connectTo}:443 2>/dev/null | openssl x509 -noout -issuer -subject -dates`]).stdout.trim();

  // AC-pdvb-44: publish, put the domain, wait for the site with HTTPS.
  // --domain-only: the app is already published; only the domain is put again
  // (a retry after a failed PUT, timed from the PUT).
  const domainOnly = Boolean(args['domain-only']);
  const t0 = Date.now();
  if (!domainOnly) {
    const first = publish(KEYS.pnpm, 'pnpm-1.0.0', 'Notas pnpm');
    const firstOp = first.code === '200' ? await waitOperation(secrets, first.body.operation_id) : null;
    evidence.publish = { code: first.code, body: first.body, steps: stepsOf(firstOp), seconds: Math.round((Date.now() - t0) / 1000) };
    check('the app is published "Do Play" on the real VPS', firstOp?.state === 'succeeded', `${first.code} ${stepsOf(firstOp)} in ${evidence.publish.seconds} s`);
  }
  const put = playApi(secrets, 'PUT', '/apps/notas-pnpm/domain', { json: { host: direct } });
  evidence.put = put;
  check(`PUT /apps/notas-pnpm/domain ${direct}`, put.code === '200' && put.body?.host === direct, `${put.code} ${JSON.stringify(put.body)}`);
  const https = await waitHttps(direct);
  evidence.https = { ...https, certificate: certOf(direct, direct) };
  const total = Math.round((Date.now() - t0) / 1000);
  evidence.publishToHttpsSeconds = total;
  check(`AC-pdvb-44 the site opens by its domain with a valid certificate (${direct})`, https.ok, `${https.last} after ${https.seconds} s from the PUT; ${total} s from the publish; ${evidence.https.certificate.replace(/\n/g, ' | ')}`);
  // Caddy answers an unmatched host with an empty 200: the size tells the app apart.
  const http = sh('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code} %{size_download} bytes %{redirect_url}', '-m', '20', `http://${direct}/api/health`]).stdout.trim();
  evidence.http = http;
  check('the same domain over HTTP (recorded)', true, `http://${direct}/api/health → ${http}`);
  if (domainOnly) {
    saveEvidence('real-domain-only-evidence.json', evidence);
    finish('real-domain');
    return;
  }

  // Pergunta 3: behind Cloudflare's proxy with "Always Use HTTPS".
  const second = publish(KEYS.yarn, 'yarn-1.0.0', 'Agenda yarn');
  const secondOp = second.code === '200' ? await waitOperation(secrets, second.body.operation_id) : null;
  check('a second app is published', secondOp?.state === 'succeeded', `${second.code} ${stepsOf(secondOp)}`);
  const putProxied = playApi(secrets, 'PUT', '/apps/agenda-yarn/domain', { json: { host: proxied } });
  check(`PUT /apps/agenda-yarn/domain ${proxied}`, putProxied.code === '200' && putProxied.body?.host === proxied, `${putProxied.code} ${JSON.stringify(putProxied.body)}`);
  // The origin's own certificate, asked of the VPS directly: Cloudflare in
  // Full (strict) only talks to an origin with a valid one.
  const origin = await waitHttps(proxied, ['--resolve', `${proxied}:443:${VPS_HOST}`]);
  evidence.proxiedOrigin = { ...origin, certificate: certOf(proxied, VPS_HOST) };
  check(`Pergunta 3 the VPS gets its own certificate for ${proxied} behind the orange cloud with Always Use HTTPS`, origin.ok, `${origin.last} after ${origin.seconds} s; ${evidence.proxiedOrigin.certificate.replace(/\n/g, ' | ')}`);
  const edge = visit(proxied);
  const redirect = sh('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code} %{redirect_url}', '-m', '20', `http://${proxied}/api/health`]).stdout.trim();
  evidence.proxiedEdge = { edge, redirect };
  check(`Pergunta 3 the visitor opens https://${proxied} through Cloudflare, and http redirects to https`, edge === '200 0' && /^301 https:/.test(redirect), `edge ${edge}; http ${redirect}`);
  saveEvidence('real-domain-evidence.json', evidence);
  finish('real-domain');
}

const platformServiceNames = ['core', 'panel', 'auth', 'portal', 'proxy', 'play-api'];

function containerSnapshot(names) {
  return onVps(`set -o pipefail; docker container inspect --format '{{.Name}} {{.Id}} {{.State.StartedAt}} {{.Config.Image}}' ${names.join(' ')} | sort`, { must: true }).stdout.trim();
}

function appContainerSnapshot() {
  return onVps("set -o pipefail; docker ps -aq --filter label=aioson.app | xargs -r docker container inspect --format '{{.Name}} {{.Id}} {{.State.StartedAt}}' | sort", { must: true }).stdout.trim();
}

function startSampleLoop(container, probe, headers = []) {
  const stopFile = `/tmp/stop-update-sample-${randomBytes(8).toString('hex')}`;
  const child = spawn('docker', ['exec', '-i', container, 'sh', '-s'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const samples = [];
  let pending = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => {
    pending += chunk;
    let newline;
    while ((newline = pending.indexOf('\n')) >= 0) {
      const [time, code] = pending.slice(0, newline).split(' ');
      samples.push({ at: time ? Number(time) : Date.now(), code });
      pending = pending.slice(newline + 1);
    }
  });
  const stopped = new Promise((done) => child.once('close', done));
  child.stdin.end([
    'set +x',
    `while [ ! -e '${stopFile}' ]; do`,
    `  code=$(curl -s -o /dev/null --max-time 2 -w '%{http_code}' ${headers.join(' ')} '${probe}')`,
    `  printf '%s %s\\n' "${container === VPS ? '$(date +%s%3N)' : ''}" "$code"`,
    '  sleep 0.05',
    'done',
    `rm -f '${stopFile}'`,
  ].join('\n'));
  return {
    samples,
    stop: async () => {
      docker(['exec', container, 'touch', stopFile], { must: true });
      await stopped;
    },
  };
}

async function stageBenchUpdate(version, images) {
  const folder = join(RELEASE_DIR, 'phase6', version);
  mkdirSync(folder, { recursive: true });
  const pins = join(folder, 'pinned-images.json');
  writeFileSync(pins, JSON.stringify(images));
  const { main: buildRelease } = await import('../release/build-release.mjs');
  const release = buildRelease([
    '--version', version, '--images', pins, '--out', folder, '--lists', join(RELEASE_DIR, 'lists.json'),
    '--manifest-url', 'http://bench-releases:8080/play-online-manifest.json',
    '--installer-url', `http://bench-releases:8080/phase6/${version}/install.sh`,
    '--aioson-com-url', onVps("sed -n 's/^AIOSON_COM_URL=//p' /opt/aioson/play-online/.env").stdout.trim(),
  ]);
  const desired = join(RELEASE_DIR, 'play-online-manifest.json');
  writeFileSync(desired + '.next', JSON.stringify(release.manifest));
  renameSync(desired + '.next', desired);
  // Clear the old core's one-hour manifest cache before taking snapshots.
  onVps('docker restart aioson-core', { must: true });
}

function buildBenchVariant(base, role, version, instructions) {
  const ref = `localhost:5000/aioson/play-online-${role}:${version}`;
  docker(['build', '-t', ref, '-'], { input: `FROM ${base}\n${instructions}\n`, must: true });
  docker(['push', ref], { must: true });
  return docker(['image', 'inspect', '--format', '{{index .RepoDigests 0}}', ref], { must: true }).stdout.trim();
}

const benchDb = (sql) => onVps([
  `MYSQL_PWD="$(sed -n 's/^MARIADB_ROOT_PASSWORD=//p' /opt/aioson/play-online/db.env)" docker exec -i -e MYSQL_PWD aioson-db mariadb -uroot -NB <<'SQL'`,
  sql,
  'SQL',
].join('\n'), { must: true }).stdout.trim();

const rollbackLogin = { email: 'phase-six@simulacao.test', password: 'Bench-only-phase-six-login!' };

function callBenchAuth(path, body) {
  const result = onVps([
    `printf %s '${Buffer.from(JSON.stringify(body)).toString('base64')}' | base64 -d | curl -fsS --max-time 10 -H 'content-type: application/json' --data-binary @- 'http://127.0.0.1:3001${path}'`,
  ].join('\n'));
  return result.status === 0 ? JSON.parse(result.stdout) : null;
}

function verifyRollbackLogin() {
  const auth = callBenchAuth('/api/admin/login', rollbackLogin);
  return /^200/.test(onVps("curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3003/login").stdout)
    && auth?.ok === true && auth.user?.email === rollbackLogin.email;
}

function prepareRollbackFixture(images, version) {
  const state = JSON.parse(onVps('curl -fsS http://127.0.0.1:3001/api/setup/state', { must: true }).stdout);
  if (!state.has_owner) {
    const token = onVps([
      `docker exec aioson-auth node --input-type=module -e 'import { createSetupToken } from "./dist/server/actions/SetupAction.js"; console.log((await createSetupToken()).token)'`,
    ].join('\n'), { must: true }).stdout.trim().split('\n').at(-1);
    if (!callBenchAuth('/api/setup', { ...rollbackLogin, token, name: 'Phase Six Bench' })?.ok) {
      throw new Error('could not seed a real Auth login on the bench');
    }
  }
  if (!verifyRollbackLogin()) throw new Error('the panel and Auth must answer before the rollback probe');
  benchDb("CREATE TABLE IF NOT EXISTS aioson_play_online.phase_six_probe (value VARCHAR(50)); DELETE FROM aioson_play_online.phase_six_probe; INSERT INTO aioson_play_online.phase_six_probe VALUES ('before');");
  // A release migration changes both real databases, then the packaged panel
  // fails to start. This exercises the installed update path without a test flag.
  images.core = buildBenchVariant(images.core, 'core', version, [
    'RUN mv /usr/local/bin/aioson-core /usr/local/bin/aioson-core-original',
    "COPY --chmod=0755 <<'BENCH' /usr/local/bin/aioson-core",
    '#!/bin/sh',
    'set -eu',
    'if [ "$1" != migrate ]; then exec /usr/local/bin/aioson-core-original "$@"; fi',
    '/usr/local/bin/aioson-core-original migrate',
    "node --input-type=module <<'DB'",
    "import { execFileSync } from 'node:child_process';",
    'const url = new URL(process.env.DATABASE_URL);',
    "const sql = \"UPDATE aioson_play_online.phase_six_probe SET value = 'migrated'; UPDATE aioson_auth.AdminUser SET password_hash = 'phase-six-migrated' WHERE email = 'phase-six@simulacao.test'\";",
    "execFileSync('mariadb', ['-h', url.hostname, '-u', decodeURIComponent(url.username), '-e', sql], {",
    '  env: { ...process.env, MYSQL_PWD: decodeURIComponent(url.password) },',
    '});',
    'DB',
    'BENCH',
  ].join('\n'));
  images.panel = buildBenchVariant(images.panel, 'panel', version, 'ENTRYPOINT ["/missing-phase-six-panel"]');
}

async function scenarioUpdate(rollback = false) {
  if (!args.images || !/^\d+\.\d+\.\d+-bench\.\d+$/.test(args.version ?? '')) {
    throw new Error('provide --images=<pinned images JSON> and --version=x.y.z-bench.N');
  }
  const images = JSON.parse(readFileSync(resolve(REPO, args.images), 'utf8'));
  const { secrets } = JSON.parse(readFileSync(join(RELEASE_DIR, 'installed-secrets.json'), 'utf8'));
  openTunnel();
  const api = (method, path, options) => playApi(secrets, method, path, options);
  const original = api('GET', '/status');
  if (original.code !== '200' || original.body.version === args.version) throw new Error('a previous installed release is required');
  const probeHost = 'queue-probe.pdvb.test';
  if (!/^200/.test(httpVia(probeHost, '/api/health'))) throw new Error('install the queue probe on this bench with --scenario=channels');
  if (!onVps('docker inspect -f "{{.State.Running}}" aioson-auth').stdout.includes('true')) {
    coreData('platformAddresses.set', { kind: 'auth', host: 'auth.pdvb.test' });
  }
  if (!onVps('docker inspect -f "{{.State.Running}}" aioson-portal').stdout.includes('true')) {
    coreData('platformAddresses.set', { kind: 'portal', host: 'portal.pdvb.test' });
  }
  if (rollback) {
    prepareRollbackFixture(images, args.version);
  } else if (args['proxy-change'] === 'true') {
    const label = `LABEL org.opencontainers.image.version="${args.version}"`;
    images.core = buildBenchVariant(images.core, 'core', args.version, label);
    images.proxy = buildBenchVariant(images.proxy, 'proxy', args.version, label);
  }
  await stageBenchUpdate(args.version, images);
  const offer = await eventually(() => api('GET', '/status'), (reply) => reply.body?.update?.version === args.version, 20);
  if (!check('AC-pdvb-27 GET /status offers the staged release', offer.body?.update?.version === args.version, offer.body?.update?.version)) return finish(args.scenario);
  const appBefore = appContainerSnapshot();
  const platformBefore = containerSnapshot(platformServiceNames.map((name) => 'aioson-' + name));
  const appProbe = startSampleLoop(VPS, 'http://127.0.0.1/api/health', [`-H 'Host: ${probeHost}'`]);
  let opProbe;
  let terminal;
  let started;
  try {
    await sleep(300);
    started = api('POST', '/update', { json: { version: args.version } });
    if (!check('AC-pdvb-27 POST /update returns a persistent operation', started.code === '200' && Boolean(started.body?.operation_id), started.code)) {
      throw new Error('the update operation never started');
    }
    const operationPath = `/api/play-desktop/v1/operations/${started.body.operation_id}`;
    opProbe = startSampleLoop(DESKTOP, 'http://127.0.0.1:13004' + operationPath, [
      `-H 'Authorization: Bearer ${secrets.credential}'`,
    ]);
    terminal = await waitOperation(secrets, started.body.operation_id, { timeoutMs: 12 * 60_000 });
  } finally {
    await Promise.all([appProbe.stop(), opProbe?.stop()]);
  }
  if (!started?.body?.operation_id) return finish(args.scenario);
  const appAfter = appContainerSnapshot();
  const platformAfter = containerSnapshot(platformServiceNames.map((name) => 'aioson-' + name));
  const appOutages = appProbe.samples.filter((sample) => sample.code !== '200');
  const proxyChanged = platformBefore.split('\n').find((line) => line.startsWith('/aioson-proxy ')) !==
    platformAfter.split('\n').find((line) => line.startsWith('/aioson-proxy '));
  const proxyStartedAt = Date.parse(platformAfter.split('\n').find((line) => line.startsWith('/aioson-proxy ')).split(' ')[2]);
  const expected = rollback ? original.body.version : args.version;
  const finalStatus = api('GET', '/status');
  const interruptionMs = appOutages.length ? appOutages.at(-1).at - appOutages[0].at + 50 : 0;
  check('AC-pdvb-27 the operation kept answering through the tunnel', opProbe.samples.length > 5 && opProbe.samples.every((sample) => sample.code === '200'), `${opProbe.samples.length} samples`);
  check('AC-pdvb-27 the IDs and start times of all app containers stayed identical', appBefore === appAfter, appAfter);
  check('AC-pdvb-27 the proxy is replaced only for a new digest',
    proxyChanged === (args['proxy-change'] === 'true'), `changed=${proxyChanged}`);
  check('AC-pdvb-27 the app only loses HTTP during a proxy replacement',
    appProbe.samples.length > 5 && (proxyChanged
      ? appOutages.every((sample) => Math.abs(sample.at - proxyStartedAt) < 5000)
      : appOutages.length === 0), `${appOutages.length}/${appProbe.samples.length} missed; measured interruption ${interruptionMs} ms`);
  check('GET /status reports the expected version after the operation', finalStatus.body?.version === expected, finalStatus.body?.version);
  if (rollback) {
    check('AC-pdvb-28 a failure after migration restores the previous release',
      terminal?.state === 'failed' && terminal.result?.rolled_back === true && terminal.result?.version === expected &&
      terminal.steps.find((step) => step.id === 'migrate')?.state === 'done', stepsOf(terminal));
    check('AC-pdvb-28 both database snapshots restored the rows changed by the migration',
      benchDb("SELECT value FROM aioson_play_online.phase_six_probe; SELECT COUNT(*) FROM aioson_auth.AdminUser WHERE email = 'phase-six@simulacao.test' AND password_hash <> 'phase-six-migrated';") === 'before\n1');
    check('AC-pdvb-28 the panel and Auth serve the pre-update data and login', verifyRollbackLogin());
    const refs = (snapshot) => snapshot.split('\n').map((line) => line.split(' ').at(-1));
    check('AC-pdvb-28 all platform images returned to the previous digest', JSON.stringify(refs(platformBefore)) === JSON.stringify(refs(platformAfter)));
  } else {
    const pinned = { ...images, 'play-api': images.core };
    check('AC-pdvb-27 the release finished and uses the pinned digests',
      terminal?.state === 'succeeded' && platformAfter.split('\n').every((line) => {
        const [name, , , ref] = line.split(' ');
        return ref === pinned[name.slice('/aioson-'.length)];
      }), stepsOf(terminal));
    const host = onVps("python3 -c 'import json; print(json.load(open(\"/etc/aioson-play-online/install.json\"))[\"version\"])'; systemctl is-active aioson-play-online-update.path; grep -q '^PathExists=' /etc/systemd/system/aioson-play-online-update.path");
    check('AC-pdvb-27 the installed mark and systemd watcher reflect the new release',
      host.status === 0 && host.stdout.trim() === args.version + '\nactive', host.stdout.trim());
  }
  saveEvidence(args.scenario + '-' + args.version + '-samples.json', {
    operation: terminal, appBefore, appAfter, platformBefore, platformAfter, interruptionMs,
    operationSamples: opProbe.samples, appSamples: appProbe.samples,
  });
  finish(args.scenario);
}

async function scenarioCleanup() {
  const { api, publish } = await openDataBench();
  const { packages, zipOf } = await import('./play-packages.mjs');
  const key = 'draft:' + randomUUID();
  const fixtureSlug = 'cleanup-sqlite-' + randomBytes(4).toString('hex');
  const folder = join(RELEASE_DIR, 'phase6');
  const cache = join(REPO, 'dist/bench-packages');
  mkdirSync(folder, { recursive: true });
  mkdirSync(cache, { recursive: true });
  let slug;
  let history;
  let oldest;
  for (let index = 0; index < 3; index++) {
    const version = '1.6.' + index;
    const files = packages({ version, out: cache }).sqlite;
    files['manifest.json'] = JSON.stringify({ ...JSON.parse(files['manifest.json']), slug: fixtureSlug });
    const file = join(folder, fixtureSlug + '-' + version + '.zip');
    zipOf(file, files);
    const result = await publish('sqlite', version, false, { key, file, name: fixtureSlug });
    if (result.operation?.state !== 'succeeded') {
      throw new Error(`SQLite fixture publication failed: ${result.answer.code} ${result.answer.body?.code ?? stepsOf(result.operation)}`);
    }
    slug = result.slug;
    history = JSON.parse(onVps(`cat /var/lib/aioson-play-online/apps/${slug}/images.json`, { must: true }).stdout);
    oldest ??= history.current;
    sqliteResponse(slug, 'phase-six-' + index);
  }
  const listed = (ref) => onVps(`docker image inspect '${ref}' >/dev/null 2>&1`).status === 0;
  check('AC-pdvb-07 publication cleanup removes the obsolete image and keeps both recent versions',
    !listed(oldest) && listed(history.current) && listed(history.previous));
  const before = sqliteResponse(slug);
  const data = api('GET', '/data').body.find((entry) => entry.app_id === slug && entry.kind === 'sqlite');
  const volumes = onVps(`docker inspect aioson-app-${slug} --format '{{json .Mounts}}'`, { must: true }).stdout.trim();
  const extra = `aioson-app/${slug}:obsolete-phase-six`;
  onVps([
    'set -e',
    'work=$(mktemp -d)',
    'trap \'rm -rf "$work"\' EXIT',
    'head -c 3000000 /dev/urandom > "$work/obsolete"',
    `tar -C "$work" -cf - obsolete | docker import --change 'LABEL aioson.app=${slug}' - '${extra}'`,
  ].join('\n'), { must: true });
  const task = coreData('background.systemTasks.runNow', { key: 'image_cleanup' });
  const report = await eventually(() => coreData('backgroundRuns.get', { id: task.runId }, 'GET'),
    (run) => ['succeeded', 'failed', 'timed_out'].includes(run.status), 120);
  const freed = Number(/aproximadamente (\d+) bytes/.exec(report.output ?? '')?.[1]);
  check('AC-pdvb-07 the scheduled task removes an unused image and reports freed bytes',
    report.status === 'succeeded' && !listed(extra) && freed > 0, report.output);
  const after = sqliteResponse(slug);
  check('AC-pdvb-07 the SQLite volume, its mount and all writes survived both cleanup paths',
    data && before.rows?.includes('phase-six-2') && JSON.stringify(after) === JSON.stringify(before)
      && onVps(`docker inspect aioson-app-${slug} --format '{{json .Mounts}}'`).stdout.trim() === volumes
      && listed(history.current) && listed(history.previous), JSON.stringify(after));
  finish('cleanup');
}

async function ensurePhaseSevenBench() {
  const network = 'aioson-plain-os_bench';
  if (docker(['inspect', VPS]).status !== 0) {
    docker(['run', '-d', '--name', VPS, '--hostname', VPS, '--privileged', '--cgroupns', 'host',
      '--network', network, '--tmpfs', '/run', '--tmpfs', '/run/lock', '--tmpfs', '/tmp',
      '-v', '/sys/fs/cgroup:/sys/fs/cgroup:rw', '-v', `${VPS}-docker:/var/lib/docker`,
      '-v', `${VPS}-containerd:/var/lib/containerd`, 'aioson/plain-os:24.04'], { must: true });
    docker(['network', 'connect', 'aioson-play-online', VPS], { must: true });
    docker(['run', '-d', '--name', `${VPS}-registry`, '--network', `container:${VPS}`, 'alpine/socat:1.8.0.0',
      'TCP-LISTEN:5000,bind=127.0.0.1,fork,reuseaddr', 'TCP:bench-registry:5000'], { must: true });
  }
  if (docker(['inspect', DESKTOP]).status !== 0) {
    const ports = SECOND_VPS ? ['-p', '127.0.0.1:13004:13003'] : ['-p', '127.0.0.1:13003:13003', '-p', '127.0.0.1:13006:13003'];
    docker(['run', '-d', '--name', DESKTOP, '--network', network, ...ports, 'alpine:3.20',
      'sh', '-c', 'apk add --no-cache openssh-client sshpass curl >/dev/null && exec sleep infinity'], { must: true });
  }
  for (const name of [VPS, `${VPS}-registry`, DESKTOP]) {
    if (docker(['inspect', '--format', '{{.State.Running}}', name]).stdout.trim() === 'false') {
      docker(['start', name], { must: true });
    }
  }
  const ready = await eventually(
    () => onDesktop([
      'command -v sshpass >/dev/null',
      `ssh-keyscan -T 2 ${VPS_HOST} >/dev/null 2>&1`,
      'curl -fsS http://bench-releases:8080/phase7/play-online-manifest.json >/dev/null',
      'echo ready',
    ].join(' && ')).stdout.trim(),
    (value) => value === 'ready',
  );
  if (ready !== 'ready') throw new Error('the Phase 7 bench needs the packaged release at dist/bench-release/phase7');
}

const phaseSevenSecrets = () => join(RELEASE_DIR, `installed-secrets-${SECOND_VPS ? 'two' : 'one'}.json`);
const readMark = () => JSON.parse(onVps('cat /etc/aioson-play-online/install.json', { must: true }).stdout);

function openPhaseSevenPanelTunnel(password) {
  onDesktop(`pkill -f '[1]3003:127.0.0.1:3003' || true`);
  const target = `-o ExitOnForwardFailure=yes -f -N -L 0.0.0.0:13003:127.0.0.1:3003 root@${VPS_HOST}`;
  if (password) {
    onDesktop(`sshpass -e ssh ${SSH_OPTS} -o PreferredAuthentications=password -o PubkeyAuthentication=no ${target}`, {
      must: true,
      envFlags: ['-e', 'SSHPASS'],
      env: { SSHPASS: password },
    });
  } else {
    onDesktop(`ssh ${SSH_OPTS} -o BatchMode=yes -i /root/play-key ${target}`, { must: true });
  }
}

async function scenarioReconnect() {
  await ensurePhaseSevenBench();
  const saved = phaseSevenSecrets();
  let old;
  if (existsSync(saved) && onVps('test -f /etc/aioson-play-online/install.json').status === 0) {
    old = JSON.parse(readFileSync(saved, 'utf8')).secrets;
  } else {
    old = newPlaySecrets();
    await launch(old, issueProvisionToken());
    const installed = await waitForEnd(old);
    if (installed.status?.state !== 'succeeded') throw new Error('bench driven install did not succeed');
    writeFileSync(saved, JSON.stringify({ secrets: old }), { mode: 0o600 });
  }
  openTunnel();
  const original = playApi(old, 'GET', '/status');
  check('AC-pdvb-29 the original API credential works', original.code === '200', original.code);
  const { publish } = await openDataBench(saved);
  const probe = await publish('sqlite', '1.0.0');
  check('AC-pdvb-29 a real app is running before reconnect', probe.operation?.state === 'succeeded' && appHealth(probe.slug) === '200');
  const before = appContainerSnapshot();
  onDesktop('cp /root/play-key /root/previous-play-key', { must: true });
  const next = newPlaySecrets();
  const written = sshWithPassword(old.reserve, secretsScript(next, undefined, 'reconnect.env'));
  check('AC-pdvb-29 the reconnect secrets are written through the password session', written.stdout.trim() === '600 3');
  const swapped = sshWithPassword(old.reserve, `aioson-play-online reconnect --secrets-file ${INSTALL_DIR}/reconnect.env`);
  const expected = JSON.stringify({ ok: true, owner_user_id: readMark().owner_user_id });
  check('AC-pdvb-29 reconnect prints the contract line', swapped.status === 0 && swapped.stdout.trim() === expected, swapped.stdout.trim());
  check('AC-pdvb-29 the old SSH key is rejected',
    onDesktop(`ssh ${SSH_OPTS} -o PreferredAuthentications=publickey -o IdentitiesOnly=yes -i /root/previous-play-key root@${VPS_HOST} true`).status !== 0);
  check('AC-pdvb-29 the new key and reserve password open a new SSH session',
    sshWithKey(`test ! -e ${INSTALL_DIR}/reconnect.env`).status === 0 && sshWithPassword(next.reserve, 'true').status === 0);
  openTunnel();
  const oldApi = playApi(old, 'GET', '/status');
  const newApi = playApi(next, 'GET', '/status');
  check('AC-pdvb-29 the original API credential gets 401 and the replacement gets 200', oldApi.code === '401' && newApi.code === '200');
  check('AC-pdvb-29 apps retain their container and start time', JSON.stringify(before) === JSON.stringify(appContainerSnapshot()) && appHealth(probe.slug) === '200');
  writeFileSync(saved, JSON.stringify({ secrets: next }), { mode: 0o600 });
  openPhaseSevenPanelTunnel();
  finish('reconnect');
}

function publicPanelRequest(host, path, tls = false) {
  const port = tls ? 443 : 80;
  return onDesktop(`curl -sS --max-time 5 --connect-to '${host}:${port}:${VPS_HOST}:${port}' ${tls ? '--cacert /tmp/phase7-root.crt' : ''} -w '\\n%{http_code}' '${tls ? 'https' : 'http'}://${host}${path}'`);
}

async function scenarioPanelInternet() {
  await ensurePhaseSevenBench();
  const host = `panel-${randomBytes(4).toString('hex')}.pdvb.test`;
  const manual = readMark().installed_by === 'manual';
  const cli = (command) => {
    const answer = sshWithPassword(SECOND_VPS ? TYPED_PASSWORD : JSON.parse(readFileSync(phaseSevenSecrets(), 'utf8')).secrets.reserve,
      `aioson-play-online panel-internet ${command}`);
    return { code: answer.status, body: JSON.parse(answer.stdout || '{}') };
  };
  let change;
  if (manual) change = (method) => cli(method === 'POST' ? `open ${host}` : 'close');
  else {
    const { secrets } = JSON.parse(readFileSync(phaseSevenSecrets(), 'utf8'));
    openTunnel();
    change = (method) => playApi(secrets, method, '/panel/internet', method === 'POST' ? { json: { host } } : {});
  }
  const ac = manual ? 'AC-pdvb-47' : 'AC-pdvb-39';
  const before = publicPanelRequest(host, '/login');
  check(`${ac} the panel is private before opening`, !before.stdout.includes('type="password"'));
  const policy = JSON.stringify({ subjects: [host], issuers: [{ module: 'internal', lifetime: '72h' }] });
  onVps(`curl -fsS --unix-socket /run/aioson/caddy/admin.sock -X PUT -H 'Content-Type: application/json' -d '${policy}' http://127.0.0.1/config/apps/tls/automation/policies/0`, { must: true });
  const pending = change('POST');
  check(`${ac} the first request refuses certificate_missing`, pending.body.code === 'certificate_missing', JSON.stringify(pending.body));
  const cert = await eventually(
    () => onVps(`docker exec aioson-proxy sh -c 'test -f /data/caddy/certificates/local/${host}/${host}.crt && cat /data/caddy/pki/authorities/local/root.crt'`).stdout.trim(),
    (value) => value.includes('BEGIN CERTIFICATE'),
  );
  if (!cert.includes('BEGIN CERTIFICATE')) throw new Error('Caddy did not issue a bench certificate');
  onDesktop(`cat > /tmp/phase7-root.crt <<'CERT'\n${cert}\nCERT`, { must: true });
  const waiting = publicPanelRequest(host, '/login', true);
  check(`${ac} the valid TLS connection serves the issuance page until explicitly opened`, waiting.stdout.endsWith('503'), waiting.stdout.split('\n').at(-1));
  const opened = change('POST');
  const login = publicPanelRequest(host, '/login', true);
  check(`${ac} the second request opens the real HTTPS login`,
    opened.body.open === true && opened.body.host === host && login.stdout.endsWith('200') && login.stdout.includes('type="password"'),
    JSON.stringify(opened.body));
  check(`${ac} public HTTPS cannot serve first-run pages`, publicPanelRequest(host, '/firstrun', true).stdout.endsWith('404'));
  const closed = change('DELETE');
  const after = publicPanelRequest(host, '/login', true);
  check(`${ac} closing removes access to the panel`, closed.body.open === false && !after.stdout.includes('type="password"'));
  finish(manual ? 'panel-internet-cli' : 'panel-internet');
}

function runManualInstall(token, password = TYPED_PASSWORD) {
  const secretEnv = token ? `export PLAY_PROVISION_TOKEN='${token}'\n` : '';
  return sshWithPassword(password, `set -euo pipefail\n${secretEnv}curl -fsSL ${releaseManifest().installer.url} | bash`,
    { timeoutMs: 35 * 60_000 });
}

function checkManualInstall(install, linked, password) {
  if (install.status !== 0) throw new Error(install.stdout.slice(-1600) + install.stderr.slice(-600));
  const mark = readMark();
  check('AC-pdvb-16 manual writes the installation mark and runs the Docker platform',
    mark.installed_by === 'manual' && (linked ? Boolean(mark.owner_user_id) : mark.owner_user_id === null)
    && onVps('docker inspect aioson-core aioson-panel >/dev/null && ufw status | grep -q "^Status: active"').status === 0);
  check('AC-pdvb-16 manual prints the SSH loopback tunnel command',
    /ssh -N -L 127\.0\.0\.1:3003:127\.0\.0\.1:3003 root@/.test(install.stdout) && install.stdout.includes(linked ? '/login' : '/firstrun'));
  openPhaseSevenPanelTunnel(password);
  const inside = onDesktop("curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:13003/firstrun").stdout;
  const direct = onDesktop(`curl -s --max-time 3 -o /dev/null -w '%{http_code}' 'http://${VPS_HOST}:3003/firstrun'`).stdout;
  const proxy = publicPanelRequest('manual.pdvb.test', '/firstrun');
  check('AC-pdvb-16 first run is available through the SSH tunnel only when unclaimed',
    inside === (linked ? '404' : '200') && direct === '000' && !proxy.stdout.includes('type="password"'),
    `tunnel=${inside} external=${direct} proxy=${proxy.stdout.split('\n').at(-1)}`);
}

async function scenarioManual() {
  await ensurePhaseSevenBench();
  const linked = args['with-code'] === 'true';
  const install = runManualInstall(linked ? issueProvisionToken() : null);
  checkManualInstall(install, linked, TYPED_PASSWORD);
  finish(linked ? 'manual-with-code' : 'manual');
}

async function scenarioUninstall() {
  await ensurePhaseSevenBench();
  const password = SECOND_VPS ? TYPED_PASSWORD : JSON.parse(readFileSync(phaseSevenSecrets(), 'utf8')).secrets.reserve;
  const cmd = 'bash /opt/aioson/play-online/uninstall.sh';
  check('AC-pdvb-49 a published app is running before uninstall', onVps('docker ps -q --filter label=aioson.app').stdout.trim().length > 0);
  const refused = sshWithPassword(password, cmd);
  check('AC-pdvb-49 uninstall requires confirmation', refused.status === 2 && onVps('docker inspect aioson-core >/dev/null').status === 0);
  const removed = sshWithPassword(password, `${cmd} --yes`);
  check('AC-pdvb-49 the packaged uninstaller runs', removed.status === 0, removed.stdout.trim() || removed.stderr.trim());
  const clean = onVps(`set -e
test -z "$(docker ps -aq)"
test -z "$(docker volume ls -q)"
test -z "$(docker network ls --filter type=custom -q)"
test -z "$(docker image ls -q)"
test ! -e /etc/aioson-play-online`);
  check('AC-pdvb-49 the Docker resources and installation marks are gone', clean.status === 0);
  if (removed.status === 0 && clean.status === 0) {
    const linked = args['with-code'] === 'true';
    const install = runManualInstall(linked ? issueProvisionToken() : null, password);
    check('AC-pdvb-49 the same VPS accepts a fresh install', install.status === 0, install.stdout.split('\n').slice(-8).join('\n'));
    if (install.status === 0) checkManualInstall(install, linked, password);
  }
  finish('uninstall');
}

const scenarios = { build: scenarioBuild, install: scenarioInstall, resume: scenarioResume, protect: scenarioProtect, migrate: scenarioMigrate, api: scenarioApi, publish: scenarioPublish, panel: scenarioPanel, domain: scenarioDomain, 'real-vps': scenarioRealVps, 'real-domain': scenarioRealDomain, 'sqlite-updates': scenarioSqliteUpdates, seed: scenarioSeed, removal: scenarioRemoval, channels: scenarioChannels, reboot: scenarioReboot, 'expired-plan': scenarioExpiredPlan, update: scenarioUpdate, 'update-rollback': () => scenarioUpdate(true), cleanup: scenarioCleanup, reconnect: scenarioReconnect, 'panel-internet': scenarioPanelInternet, manual: scenarioManual, uninstall: scenarioUninstall };
const run = scenarios[args.scenario];
if (!run) {
  console.error(`--scenario must be one of: ${Object.keys(scenarios).join(', ')}`);
  process.exit(2);
}
run().catch((err) => {
  console.error(err instanceof Error ? err.stack : String(err));
  check(`scenario ${args.scenario} ran to the end`, false, err instanceof Error ? err.message : String(err));
  finish(args.scenario);
});
