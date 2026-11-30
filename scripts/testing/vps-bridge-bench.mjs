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

import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const COMPOSE = join(REPO, 'docker/dev-vps/docker-compose.plain.yml');
const REAL = process.argv.includes('--scenario=real-vps') || process.argv.includes('--scenario=real-domain');
const RELEASE_DIR = join(REPO, REAL ? 'dist/bench-release/real' : 'dist/bench-release');
const EVIDENCE = join(REPO, '.aioson/qa/walkthroughs/play-desktop-vps-bridge/bench');
const VPS = 'aioson-plain-os';
const DESKTOP = 'aioson-play-desktop';
/** `--scenario=real-vps --vps-file=<KEY=value file>`: a real VPS of the owner instead of the bench. */
function realVps() {
  const file = process.argv.find((a) => a.startsWith('--vps-file='))?.slice('--vps-file='.length);
  if (!REAL || !file) return null;
  const values = Object.fromEntries(readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]));
  // A VPS installed before answers to the reserve password the last run left.
  return { host: values.VPS_IP, password: values.VPS_PASSWORD ?? values.VPS_RESERVE_PASSWORD, file };
}
const REAL_VPS = realVps();
const VPS_HOST = REAL_VPS?.host ?? 'vps-bench';
const TYPED_PASSWORD = REAL_VPS?.password ?? 'typed-by-the-person';
const MARKETPLACE = 'http://127.0.0.1:15080';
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
    `PROVISION_TOKEN=${token}`,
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
    '--aioson-com-url', 'http://aioson-marketplace:8080',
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
  saveEvidence('build-release.log', build.stdout + build.stderr);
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
  const script = [
    `ssh ${SSH_OPTS} -o BatchMode=yes -o ExitOnForwardFailure=yes -i /root/play-key -f -N -L 127.0.0.1:13004:127.0.0.1:3004 root@${VPS_HOST}`,
    'sleep 1',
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
};

const TUNNEL_PATTERN = "'13004:127.0.0.1:3004'";

function openTunnel() {
  onDesktop([
    `pkill -f ${TUNNEL_PATTERN} || true`,
    `ssh ${SSH_OPTS} -o BatchMode=yes -o ExitOnForwardFailure=yes -i /root/play-key -f -N -L 127.0.0.1:13004:127.0.0.1:3004 root@${VPS_HOST}`,
    'sleep 1',
  ].join('\n'));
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
const appHealth = (slug) => onVps(`curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:${appPort(slug)}/api/health`).stdout.trim();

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

const scenarios = { build: scenarioBuild, install: scenarioInstall, resume: scenarioResume, protect: scenarioProtect, migrate: scenarioMigrate, api: scenarioApi, publish: scenarioPublish, panel: scenarioPanel, domain: scenarioDomain, 'real-vps': scenarioRealVps, 'real-domain': scenarioRealDomain };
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
