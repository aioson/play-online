#!/usr/bin/env node
// RG-boot, RG-smoke e C3 — bancos-gerenciados no stack real.
//
// Roda no `docker/dev-vps` (Ubuntu 22.04 com o painel em MariaDB, ou Debian 12
// com --db postgres), com os servidores que o Play instala (PostgreSQL, Redis
// cache e Redis fila) e o queue-probe. Cada parte é um critério do contrato —
// o `harness:check` dá 300 s a cada um.
//
// `--part=boot` (RG-boot): o core responde em 127.0.0.1:5181/health de dentro
//   do container e o painel responde 200 em /login pelo Caddy em HTTPS.
//
// `--part=smoke` (RG-smoke): num Chromium de perfil novo aberto com
//   --force-prefers-reduced-motion:
//   1. o queue-probe instalado (instala pelo Catálogo se faltar), o prefixo
//      dele zerado na fila e semeado com 2 jobs falhos e 3 esperando;
//   2. redis-workbench.json — navegar, TTL, apagar com desfazer, esvaziar com
//      dump, console (AC-bgr-32 a AC-bgr-34);
//   3. a11y-360.json — 360 px, alvos de 44 px, abas, modal com Esc, os dois
//      temas e o movimento reduzido (AC-bgr-40);
//   4. por trás da tela: as ações do Redis na auditoria (AC-bgr-38), o JSONL
//      do esvaziar em dumps (0600, do usuário do serviço), 100% das escritas
//      protegidas recusadas pela API interna sem a liberação (Redis e SQL),
//      100% das remoções do Redis com dump na auditoria, o usuário ACL do app
//      negado em outro prefixo nos dois servidores (RULE-bgr-13), e nenhum
//      canário de senha (banco e Redis do app, administradores dos servidores)
//      em logs, auditoria ou processos.
//
// `--part=image` (C3): a forma de imagem (release e instância hospedada) no
//   próprio `vps`: PLAY_INSTALL_FORM=image no .env do core, o queue-probe
//   desinstalado, release-image-workbench.json (Serviços sem "Instalar", a
//   bancada lendo, recusando e escrevendo com liberação, o assistente pedindo
//   banco e Redis externos — AC-bgr-39, AC-bgr-45), e a forma `vps` de volta.
//   O empacotamento da imagem em si é o `docker/release`; esta parte prova o
//   comportamento que a forma decide.
//
// O navegador é um Chromium do Playwright (`BGR_CHROME`), ou o CDP em
// `BGR_CDP` quando dado (então sem movimento reduzido garantido).

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { request } from 'node:https';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../..');
const SLUG = 'bancos-gerenciados';
const APP = 'queue-probe';
const VPS = 'aioson-vps';
const PLAY_DB = 'aioson_play_online';
const RUNTIME = '/opt/aioson/play-online';
const CORE_ENV = `${RUNTIME}/.env`;
const APP_DIR = `${RUNTIME}/apps/${APP}`;
const CLI = '/opt/aioson/play-online-src/apps/core/dist/cli/index.js';
const ACTOR = 'harness-smoke-bancos-gerenciados';
const PLAY_DOMAIN = process.env.PLAY_DOMAIN ?? '127-0-0-1.sslip.io';
const PANEL_URL = `https://play.${PLAY_DOMAIN}`;
const MARKETPLACE_URL = process.env.MARKETPLACE_URL ?? 'http://localhost:15080';
const EXTERNAL_CDP = process.env.BGR_CDP ?? null;
const CDP_PORT = Number(process.env.BGR_CDP_PORT ?? 9334);
const IS_WINDOWS = process.platform === 'win32';
const WALKTHROUGHS = resolve(REPO_ROOT, '.aioson/qa/walkthroughs', SLUG);
const PART = (process.argv.find((arg) => arg.startsWith('--part=')) ?? '--part=smoke').slice('--part='.length);

function log(message) {
  process.stdout.write(`harness-smoke: ${message}\n`);
}

function expect(label, ok, detail = '') {
  log(`${ok ? '✓' : '✗'} ${label}${detail ? `: ${detail}` : ''}`);
  return ok;
}

function docker(args, options = {}) {
  return spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options });
}

/** A query on the panel's database inside the VPS (MariaDB or PostgreSQL); `null` when it did not answer. */
function vpsSql(statement) {
  const script = [
    `set -a; . ${CORE_ENV}; set +a`,
    'case "$DATABASE_URL" in',
    `  postgres*) runuser -u postgres -- psql -At -d ${PLAY_DB} -f - ;;`,
    `  *) mariadb -N -B ${PLAY_DB} ;;`,
    'esac',
  ].join('\n');
  const result = docker(['exec', '-i', VPS, 'bash', '-c', script], { input: statement });
  if (result.status !== 0) {
    log(`consulta falhou: ${result.stderr.trim()}`);
    return null;
  }
  return result.stdout.trim();
}

/** A shell script inside the VPS, through stdin (nothing of it becomes an argument on the host). */
function vpsBash(script) {
  return docker(['exec', '-i', VPS, 'bash', '-s'], { input: script });
}

/** A call to the core's internal API (tRPC on 127.0.0.1:5181) from inside the container, as the panel does. */
function coreCall(procedure, input, actor = ACTOR, method = 'POST') {
  const body = JSON.stringify(input ?? null);
  const url = method === 'GET' ? `http://127.0.0.1:5181/trpc/${procedure}${input === undefined ? '' : `?input=${encodeURIComponent(body)}`}` : `http://127.0.0.1:5181/trpc/${procedure}`;
  const script = [
    `set -a; . ${CORE_ENV}; set +a`,
    `curl -sS --max-time 30 -o /tmp/bgr-smoke-call.json -w '%{http_code}' -X ${method} \\`,
    `  -H 'content-type: application/json' -H "x-internal-auth: $INTERNAL_API_SECRET" -H 'x-actor-user: ${actor}' \\`,
    method === 'POST' ? `  --data-binary @- '${url}' <<'JSON'\n${body}\nJSON` : `  '${url}'`,
    'echo; cat /tmp/bgr-smoke-call.json; rm -f /tmp/bgr-smoke-call.json',
  ].join('\n');
  const result = vpsBash(script);
  const [status, ...rest] = result.stdout.split('\n');
  return { status: Number(status), body: rest.join('\n').trim() };
}

// --- pré-condições ---------------------------------------------------------

/** The core answers, without printing (for waits). */
function coreUp() {
  const probe = docker(['exec', VPS, 'curl', '-fsS', '--max-time', '5', 'http://127.0.0.1:5181/health']);
  return probe.status === 0 && /"ok"s*:s*true/.test(probe.stdout);
}

function coreHealthy() {
  const probe = docker(['exec', VPS, 'curl', '-fsS', '--max-time', '5', 'http://127.0.0.1:5181/health']);
  return expect('core 127.0.0.1:5181/health', probe.status === 0 && /"ok"\s*:\s*true/.test(probe.stdout), probe.stdout.trim());
}

function panelStatus(address, family) {
  return new Promise((done) => {
    const req = request(
      `${PANEL_URL}/login`,
      {
        method: 'GET',
        rejectUnauthorized: false,
        timeout: 10_000,
        agent: false,
        lookup: (_host, options, callback) => (options?.all ? callback(null, [{ address, family }]) : callback(null, address, family)),
      },
      (res) => {
        res.resume();
        done(res.statusCode ?? 0);
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => done(0));
    req.end();
  });
}

async function panelRoute() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    if ((await panelStatus('127.0.0.1', 4)) === 200) return 'ipv4';
    if ((await panelStatus('::1', 6)) === 200) return 'ipv6';
    await delay(3000);
  }
  return null;
}

async function marketplaceUp() {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      if ((await fetch(`${MARKETPLACE_URL}/health`)).status === 200) return true;
    } catch {
      /* tenta de novo */
    }
    await delay(2000);
  }
  return false;
}

function appStatus(slug) {
  return vpsSql(`select status from apps where slug = '${slug}'`) || null;
}

function redisServersUp() {
  const rows = vpsSql(`select server_key, state from database_servers where server_key in ('redis-cache', 'redis-queue') order by server_key`) ?? '';
  return expect('Redis cache e Redis fila instalados pelo Play', /redis-cache\s+installed/.test(rows) && /redis-queue\s+installed/.test(rows), rows.replace(/\n/g, ' ') || 'nenhum');
}

// --- navegador ----------------------------------------------------------------

let panelOverIpv6 = false;

function chromeExecutable() {
  if (process.env.BGR_CHROME) return process.env.BGR_CHROME;
  const root = IS_WINDOWS ? join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local'), 'ms-playwright') : join(homedir(), '.cache/ms-playwright');
  const builds = existsSync(root)
    ? readdirSync(root)
        .filter((name) => /^chromium-\d+$/.test(name))
        .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    : [];
  for (const build of builds) {
    const exe = IS_WINDOWS ? join(root, build, 'chrome-win64/chrome.exe') : join(root, build, 'chrome-linux/chrome');
    if (existsSync(exe)) return exe;
  }
  return null;
}

async function cdpUp(url) {
  try {
    return (await fetch(`${url}/json/version`)).ok;
  } catch {
    return false;
  }
}

/** A Chromium of a fresh profile with CDP, asking for reduced motion; `close()` ends it. */
async function openBrowser() {
  if (EXTERNAL_CDP) return { url: EXTERNAL_CDP, close: () => undefined };
  const exe = chromeExecutable();
  if (!exe) throw new Error('nenhum Chromium encontrado — defina BGR_CHROME ou BGR_CDP');
  const profile = mkdtempSync(join(tmpdir(), 'bgr-smoke-chrome-'));
  const args = [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--ignore-certificate-errors',
    '--force-prefers-reduced-motion',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    ...(panelOverIpv6 ? [`--host-resolver-rules=MAP *.${PLAY_DOMAIN} [::1]`] : []),
    'about:blank',
  ];
  const child = spawn(exe, args, { stdio: 'ignore' });
  const url = `http://127.0.0.1:${CDP_PORT}`;
  const close = () => {
    child.kill();
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    } catch {
      /* temporary */
    }
  };
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await cdpUp(url)) return { url, close };
    await delay(500);
  }
  close();
  throw new Error(`o Chromium não abriu o CDP em ${url}`);
}

async function replay(script, opts = {}) {
  log(`▶ ${script}`);
  const browser = opts.browser ?? (await openBrowser());
  const args = ['browser:run', '.', `--script=${join(WALKTHROUGHS, script)}`, `--url=${PANEL_URL}`, `--slug=${SLUG}`, `--cdp=${browser.url}`];
  const child = spawn(IS_WINDOWS ? 'aioson.cmd' : 'aioson', args, { cwd: REPO_ROOT, stdio: 'inherit', shell: IS_WINDOWS });
  const code = await new Promise((done) => {
    child.on('error', () => done(-1));
    child.on('exit', (exit) => done(exit));
  });
  if (!opts.browser) browser.close();
  return expect(`roteiro ${script}`, code === 0, code === -1 ? 'não abriu' : `exit ${code}`);
}

/**
 * AC-bgr-40 under reduced motion, in a tab opened over raw CDP: Playwright
 * forces prefers-reduced-motion: no-preference on every context it drives, so
 * the walkthrough cannot see it. The tab shares the profile the walkthrough
 * logged in with, whose seal on queue-probe: (queue) is still open: the staff
 * of the deadline and every animation stop in a visible frame.
 */
async function reducedMotionHolds(browser) {
  const created = await (await fetch(`${browser.url}/json/new?${encodeURIComponent(`${PANEL_URL}/workbench/redis?prefix=${APP}&server=queue`)}`, { method: 'PUT' })).json();
  await delay(6000);
  const ws = new WebSocket(created.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    ws.addEventListener('open', done);
    ws.addEventListener('error', fail);
  });
  const expression = `(() => { const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; const seal = document.querySelector('[data-write-seal]')?.getAttribute('data-write-seal'); const staff = document.querySelector('[data-write-countdown]')?.previousElementSibling?.lastElementChild; const transition = staff ? Math.max(...getComputedStyle(staff).transitionDuration.split(',').map((d) => parseFloat(d) * (d.trim().endsWith('ms') ? 1 : 1000))) : -1; const running = [...document.querySelectorAll('*')].filter((el) => { const st = getComputedStyle(el); return st.animationName !== 'none' && (st.animationIterationCount !== '1' || parseFloat(st.animationDuration) > 0.001); }).length; return JSON.stringify({ reduce, seal, transition, running }); })()`;
  const answer = new Promise((done) => ws.addEventListener('message', (event) => done(JSON.parse(event.data))));
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
  const result = JSON.parse((await answer).result?.result?.value ?? '{}');
  ws.close();
  return expect(
    'sob movimento reduzido, a pauta do lacre e as animações param num quadro visível',
    result.reduce === true && result.seal === 'unlocked' && result.transition >= 0 && result.transition <= 1 && result.running === 0,
    JSON.stringify(result),
  );
}

async function waitFor(check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return true;
    await delay(1500);
  }
  return false;
}

// --- o queue-probe ------------------------------------------------------------

function uninstallProbe() {
  if (!appStatus(APP)) return true;
  const result = vpsBash(`sudo -u aioson -H bash -c "cd ${RUNTIME} && set -a && . ./.env && set +a && node '${CLI}' uninstall ${APP} --actor ${ACTOR} --json" 2>&1 | tail -3`);
  return expect(`${APP} desinstalado pela CLI`, !appStatus(APP), result.stdout.trim().split('\n').pop() ?? '');
}

async function ensureProbe() {
  if (appStatus(APP) === 'running') return expect(`${APP} instalado e rodando`, true);
  if (!(await replay('support-install-queue-probe.json'))) return false;
  return expect(`${APP} instalado pelo Catálogo`, await waitFor(() => appStatus(APP) === 'running', 60_000), appStatus(APP) ?? 'ausente');
}

/** Admin redis-cli on one server, inside the VPS, with the credential the helper wrote. */
function redisAdmin(server, command) {
  const port = server === 'redis-cache' ? 6379 : 6380;
  return vpsBash(
    [`pw=$(sed -n 's/^password=//p' /run/aioson/db-helper/${server}.admin)`, `user=$(sed -n 's/^user=//p' /run/aioson/db-helper/${server}.admin)`, `redis-cli -p ${port} --user "$user" --pass "$pw" --no-auth-warning ${command}`].join('\n'),
  ).stdout.trim();
}

/** The prefix emptied on the queue, then 2 failing jobs and 3 parked ones through the app's API. */
async function seedQueue() {
  vpsBash(
    [
      `pw=$(sed -n 's/^password=//p' /run/aioson/db-helper/redis-queue.admin)`,
      `user=$(sed -n 's/^user=//p' /run/aioson/db-helper/redis-queue.admin)`,
      `redis-cli -p 6380 --user "$user" --pass "$pw" --no-auth-warning --scan --pattern '${APP}:*' | xargs -r redis-cli -p 6380 --user "$user" --pass "$pw" --no-auth-warning UNLINK >/dev/null`,
    ].join('\n'),
  );
  const app = `https://${APP}.${PLAY_DOMAIN}`;
  vpsBash(
    [
      `for t in 1 2; do curl -sk -X POST -H 'content-type: application/json' -d "{\\"text\\":\\"falhar $t\\"}" ${app}/api/jobs >/dev/null; done`,
      `for i in 1 2 3; do curl -sk -X POST ${app}/api/jobs/parked >/dev/null; done`,
    ].join('\n'),
  );
  const ok = await waitFor(() => redisAdmin('redis-queue', `ZCARD ${APP}:bull:jobs:failed`) === '2' && redisAdmin('redis-queue', `LLEN ${APP}:bull:parada:wait`) === '3', 30_000);
  return expect('fila semeada: 2 jobs falhos e 3 esperando no prefixo do app', ok);
}

// --- conferências por trás da tela ------------------------------------------

function lastAuditId() {
  return Number(vpsSql('select coalesce(max(id), 0) from install_audit_log') ?? 0);
}

function redisActions(sinceId) {
  const rows = vpsSql(`select action from install_audit_log where id > ${sinceId} and (action like 'redis%' or (action = 'db_write_unlock' and metadata like '%redis_prefix%')) order by id`);
  return rows ? rows.split('\n').filter(Boolean) : [];
}

function freshDump(startedAt) {
  const out = vpsBash(`find ${RUNTIME}/dumps -name '${APP}-queue-*.jsonl' -newermt '@${Math.floor(startedAt / 1000)}' -printf '%m %u %f\\n'`).stdout.trim();
  return expect('o esvaziar escreveu o JSONL do prefixo em dumps, 0600 do usuário do serviço', /^600 aioson \S+\.jsonl/m.test(out), out || 'nenhum');
}

/** Every protected write, asked for without the seal, is refused by the core itself. */
function protectedWritesRefused() {
  const actor = `${ACTOR}-sem-lacre`;
  const q = { server: 'queue', prefix: `${APP}:` };
  const attempts = [
    ['redisWorkbench.setTtl', { ...q, key: `${APP}:x`, ttlSeconds: 60 }, (r) => r.status === 403],
    ['redisWorkbench.deleteKey', { ...q, key: `${APP}:x` }, (r) => r.status === 403],
    ['redisWorkbench.flushPrefix', { ...q, typedName: `${APP}:` }, (r) => r.status === 403],
    ['redisWorkbench.flushServer', { ...q, typedName: 'redis-queue' }, (r) => r.status === 403],
    ['redisWorkbench.console', { ...q, command: 'SET x 1' }, (r) => r.status === 200 && /"write_locked"/.test(r.body)],
    ['sqlWorkbench.execute', { databaseKey: 'app:db-probe', tabId: 'bgr-smoke', sql: "UPDATE notes SET text = 'x'" }, (r) => r.status === 200 && /"refused"/.test(r.body)],
  ];
  const refused = attempts.filter(([procedure, input, isRefused]) => {
    const answer = coreCall(procedure, input, actor);
    const ok = isRefused(answer);
    if (!ok) log(`  ${procedure} não foi recusado: ${answer.status} ${answer.body.slice(0, 160)}`);
    return ok;
  });
  return expect('100% das escritas protegidas recusadas sem a liberação', refused.length === attempts.length, `${refused.length}/${attempts.length}`);
}

/** Every Redis removal in the audit carries its dump. */
function removalsWithDump() {
  const flushes = vpsSql(`select count(*), sum(case when metadata like '%"dump_file"%' then 1 else 0 end) from install_audit_log where action = 'redis_flush' and result = 'success'`) ?? '';
  const uninstalls = vpsSql(`select count(*), sum(case when metadata like '%"redis_dump_files"%' then 1 else 0 end) from install_audit_log where action = 'uninstall' and result = 'success' and metadata like '%"app_redis":"managed"%'`) ?? '';
  const [f, fd] = flushes.split(/\s+/).map(Number);
  const [u, ud] = uninstalls.split(/\s+/).map(Number);
  return expect('100% das remoções de Redis com dump', f === fd && u === ud && f > 0, `esvaziar ${fd}/${f}, desinstalar ${ud ?? 0}/${u ?? 0}`);
}

/** RULE-bgr-13: the app's ACL user is refused another prefix's key on both servers. */
function aclHolds() {
  const out = vpsBash(
    [
      `cache=$(sed -n 's/^PROJECT_CACHE_REDIS_URL=//p' ${APP_DIR}/.env | tr -d '"')`,
      `queue=$(sed -n 's/^PROJECT_QUEUE_REDIS_URL=//p' ${APP_DIR}/.env | tr -d '"')`,
      'for url in "$cache" "$queue"; do',
      `  pw=$(printf '%s' "$url" | sed -E 's#^redis://[^:]+:([^@]+)@.*#\\1#')`,
      `  port=$(printf '%s' "$url" | sed -E 's#.*:([0-9]+)/?$#\\1#')`,
      `  redis-cli -p "$port" --user ${APP} --pass "$pw" --no-auth-warning GET outro-app:x 2>&1 | head -1`,
      'done',
    ].join('\n'),
  ).stdout.trim();
  return expect('o usuário ACL do app é negado em outro prefixo nos dois servidores', (out.match(/NOPERM/g) ?? []).length === 2, out.replace(/\n/g, ' | '));
}

/**
 * The canaries: the app's database and Redis passwords and the servers'
 * administrator passwords never appear in the journal of the core, the panel
 * and the helper, in the audit, in the Play's logs nor in the process list.
 */
function canaries() {
  const probe = vpsBash(
    [
      'set -u',
      'secrets=$(mktemp)',
      `sed -n 's#^\\(DATABASE_URL\\|PROJECT_CACHE_REDIS_URL\\|PROJECT_QUEUE_REDIS_URL\\)=.*://[^:]*:\\([^@]*\\)@.*#\\2#p' ${APP_DIR}/.env | tr -d '"' >> "$secrets"`,
      `sed -n 's/^password=//p' /run/aioson/db-helper/*.admin 2>/dev/null >> "$secrets"`,
      `n=$(grep -c . "$secrets")`,
      '[ "$n" -ge 3 ] || { echo "poucos-segredos=$n"; exit 1; }',
      'count() { grep -cF -f "$secrets" || true; }',
      `j=$(journalctl -u aioson-play-online -u aioson-panel -u 'aioson-db-*' --no-pager -o cat 2>/dev/null | count)`,
      // The audit lives on the panel's engine; a query that does not run fails the check instead of counting 0.
      'audit=$(mktemp)',
      `engine=$(sed -n 's/^DATABASE_URL=\\([a-z]*\\):.*/\\1/p' ${CORE_ENV} | head -n1)`,
      'case "$engine" in',
      `  postgres*) runuser -u postgres -- psql -At -d ${PLAY_DB} -c "select concat_ws(' ', error_message, metadata::text) from install_audit_log" > "$audit" ;;`,
      `  *) mariadb -N -B -e "select concat_ws(' ', error_message, metadata) from ${PLAY_DB}.install_audit_log" > "$audit" ;;`,
      'esac',
      '[ $? -eq 0 ] && [ -s "$audit" ] || { echo "auditoria-ilegivel engine=$engine"; rm -f "$audit" "$secrets"; exit 1; }',
      'a=$(count < "$audit"); rm -f "$audit"',
      `g=$(cat ${RUNTIME}/logs/* ${RUNTIME}/logs/*/* 2>/dev/null | count)`,
      'p=$(ps -eo args | count)',
      'rm -f "$secrets"',
      'echo "segredos=$n journal=$j audit=$a logs=$g ps=$p"',
    ].join('\n'),
  );
  const out = probe.stdout.trim();
  return expect('nenhum canário de senha em logs, auditoria ou processos', probe.status === 0 && /journal=0 audit=0 logs=0 ps=0/.test(out), out || probe.stderr.trim());
}

// --- partes -----------------------------------------------------------------

async function smokePart() {
  if (!redisServersUp()) return false;
  if (!(await ensureProbe())) return false;
  if (!(await seedQueue())) return false;
  const since = lastAuditId();
  const startedAt = Date.now();
  if (!(await replay('redis-workbench.json'))) return false;
  const actions = redisActions(since);
  const wanted = ['db_write_unlock', 'redis_console_write', 'redis_ttl_change', 'redis_key_delete', 'redis_flush'];
  if (!expect('as ações do Redis chegaram à auditoria', wanted.every((action) => actions.includes(action)), actions.join(' '))) return false;
  if (!freshDump(startedAt)) return false;
  const browser = await openBrowser();
  try {
    if (!(await replay('a11y-360.json', { browser }))) return false;
    if (!(await reducedMotionHolds(browser))) return false;
  } finally {
    browser.close();
  }
  return protectedWritesRefused() && removalsWithDump() && aclHolds() && canaries();
}

function setImageForm(on) {
  const script = on
    ? [`grep -q '^PLAY_INSTALL_FORM=' ${CORE_ENV} && sed -i 's/^PLAY_INSTALL_FORM=.*/PLAY_INSTALL_FORM=image/' ${CORE_ENV} || echo 'PLAY_INSTALL_FORM=image' >> ${CORE_ENV}`, 'systemctl restart aioson-play-online']
    : [`sed -i '/^PLAY_INSTALL_FORM=/d' ${CORE_ENV}`, 'systemctl restart aioson-play-online'];
  vpsBash(script.join('\n'));
}

async function imagePart() {
  if (!appStatus('db-probe')) return expect('db-probe instalado', false, 'ausente');
  if (!uninstallProbe()) return false;
  // A wizard left open by an earlier run would be resumed instead of starting at the URL step.
  vpsSql(`update install_sessions set step = 'cancelled' where app_slug = '${APP}' and step not in ('done', 'cancelled', 'error')`);
  // A release image has no server the Play installed: the registry's rows are
  // marked removed while the walkthrough runs (the servers keep running) and
  // come back installed at the end.
  const hidden = (vpsSql("select server_key from database_servers where state = 'installed'") ?? '').split('\n').filter(Boolean);
  const keys = hidden.map((key) => `'${key.replace(/[^a-z-]/g, '')}'`).join(', ');
  if (keys) vpsSql(`update database_servers set state = 'removed' where server_key in (${keys})`);
  setImageForm(true);
  let ok = false;
  try {
    if (!(await waitFor(() => coreUp(), 60_000))) return false;
    const form = coreCall('redisWorkbench.servers', undefined, ACTOR, 'GET');
    if (!expect('o core está na forma de imagem', /"form":"image"/.test(form.body), form.body.slice(0, 80))) return false;
    ok = await replay('release-image-workbench.json');
  } finally {
    if (keys) vpsSql(`update database_servers set state = 'installed', removed_at = null where server_key in (${keys})`);
    expect('os servidores voltaram ao registro como instalados', (vpsSql("select count(*) from database_servers where state = 'installed'") ?? '') === String(hidden.length), hidden.join(' '));
    setImageForm(false);
    await waitFor(() => coreUp(), 60_000);
    expect('o core voltou à forma vps', /"form":"vps"/.test(coreCall('redisWorkbench.servers', undefined, ACTOR, 'GET').body));
  }
  return ok;
}

async function steps() {
  if (!coreHealthy()) throw new Error('o core do VPS não respondeu');
  const route = await panelRoute();
  if (!expect(`painel ${PANEL_URL}/login → 200`, route !== null, route ?? 'nem pelo IPv4 nem pelo [::1]')) throw new Error('o painel do VPS não respondeu');
  panelOverIpv6 = route === 'ipv6';
  if (PART === 'boot') return true;
  if (!(await marketplaceUp())) throw new Error('marketplace simulado fora do ar');
  return PART === 'image' ? imagePart() : smokePart();
}

let ok = false;
try {
  ok = await steps();
} catch (error) {
  log(String(error instanceof Error ? error.message : error));
}
log(ok ? `OK — bancos-gerenciados (${PART}) no stack real` : `FALHOU (${PART})`);
process.exit(ok ? 0 : 1);
