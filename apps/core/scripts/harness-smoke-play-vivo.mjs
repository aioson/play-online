#!/usr/bin/env node
// RG-smoke — play-vivo no stack real.
//
// Prepara a bancada `docker/dev-vps` e replaya os roteiros da feature pelo CDP,
// conferindo por trás da tela o que cada um promete. Cada parte cabe nos 300 s
// que o `harness:check` dá a um critério; as que dependem de relógio longo
// (falhas definitivas de fila depois de 1 + 5 + 30 min, o marca-passo parado
// há 6 min) têm uma parte de preparo separada e ficam fora do contrato.
//
// `--part=boot` (RG-boot):
//   só as pré-condições abaixo — o container, o core por dentro dele e o
//   painel pelo Caddy em HTTPS (IPv4 ou `[::1]`). É o que o
//   `harness-boot-probe.mjs` confere, mas sem tomar o Apache local do :443
//   pelo painel.
// `--part=runs` (default, RG-smoke):
//   runs-screen.json e runs-screen-360.json — a pauta, os quatro blocos, os
//   filtros, o detalhe com "Retentar agora", os estados e a 360 px. A bancada
//   confere que a retentativa chegou à auditoria como `background_owner_action`
//   (AC-pv-45) e que o canário do segredo do bg-probe não aparece em logs,
//   auditoria, saídas guardadas nem na lista de processos.
// `--part=schedules`:
//   app-schedules.json — as agendas do bg-probe 0.1.0 e o flow-deck 2.0 vazio;
//   no fim nenhuma agenda do bg-probe fica pausada.
// `--part=workers`:
//   app-workers.json — com o probe-worker rodando e sem o arquivo `crash`; a
//   bancada cria o `crash` assim que o roteiro reinicia o worker (o passo
//   "FORA DO ROTEIRO") e, no fim, o apaga e religa o worker.
// `--part=queues-prepare` e, 36 min ou mais depois, `--part=queues`:
//   publica itens que falham na outbox; app-queues.json precisa de ao menos
//   duas falhas definitivas. A bancada publica os três itens na outbox pausada
//   quando o roteiro a pausa de novo.
// `--part=heartbeat`:
//   para o timer do marca-passo, espera 6,5 min, replaya heartbeat.json e
//   religa o timer.
//
// O hosted-heartbeat.json roda contra um tenant da bancada `docker/hosting` e
// fica fora deste script.
//
// Pré-requisitos: o `docker/dev-vps` de pé e sincronizado e o bg-probe 0.1.0
// instalado pelo Catálogo e rodando. A bancada confere o core por dentro do
// container e o painel pelo Caddy em HTTPS — pelo IPv4 e, quando ali responde
// outro servidor (um Apache local no :443 do Windows), pelo `[::1]`, que é o
// relay do WSL até o container.
//
// O navegador: cada roteiro roda num Chromium próprio, de perfil novo (os
// roteiros começam pelo login), aberto pela bancada com CDP em `PV_CDP_PORT`
// (default 9333), `--ignore-certificate-errors` e, quando o painel só responde
// no `[::1]`, `--host-resolver-rules` para ele; o processo fecha com o
// roteiro. O executável vem de `PV_CHROME` ou do Chromium do Playwright mais
// novo. `PV_CDP=<url>` usa um navegador já aberto em vez disso.
// As ações de preparo vão pela API interna do core, de dentro do container:
// o `INTERNAL_API_SECRET` e o segredo do app nunca saem do VPS.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { request } from 'node:https';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../..');
const SLUG = 'play-vivo';
const APP = 'bg-probe';
const WORKER = 'probe-worker';
const VPS = 'aioson-vps';
const PLAY_DB = 'aioson_play_online';
const RUNTIME = '/opt/aioson/play-online';
const CORE_ENV = `${RUNTIME}/.env`;
const APP_DIR = `${RUNTIME}/apps/${APP}`;
const ACTOR = 'harness-smoke-play-vivo';
const PLAY_DOMAIN = process.env.PLAY_DOMAIN ?? '127-0-0-1.sslip.io';
const PANEL_URL = `https://play.${PLAY_DOMAIN}`;
const MARKETPLACE_URL = process.env.MARKETPLACE_URL ?? 'http://localhost:15080';
const EXTERNAL_CDP = process.env.PV_CDP ?? null;
const CDP_PORT = Number(process.env.PV_CDP_PORT ?? 9333);
const IS_WINDOWS = process.platform === 'win32';
const WALKTHROUGHS = resolve(REPO_ROOT, '.aioson/qa/walkthroughs', SLUG);
const PARTS = new Set(['boot', 'runs', 'schedules', 'workers', 'queues-prepare', 'queues', 'heartbeat']);
const PART = (process.argv.find((arg) => arg.startsWith('--part=')) ?? '--part=runs').slice('--part='.length);

function log(message) {
  process.stdout.write(`harness-smoke: ${message}\n`);
}

function docker(args, options = {}) {
  return spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, ...options });
}

/** Uma consulta no MariaDB do VPS, como root pelo socket; `null` quando não respondeu. */
function vpsSql(statement) {
  const result = docker(['exec', '-i', VPS, 'mariadb', '-N', '-B', PLAY_DB], { input: statement });
  if (result.status !== 0) {
    log(`consulta falhou: ${result.stderr.trim()}`);
    return null;
  }
  return result.stdout.trim();
}

/** Um script de shell dentro do VPS, pelo stdin (nada dele vira argumento no host). */
function vpsBash(script) {
  return docker(['exec', '-i', VPS, 'bash', '-s'], { input: script });
}

/**
 * Uma chamada à API interna do core (tRPC em 127.0.0.1:5181), de dentro do
 * container e com o segredo do `.env` do serviço — o mesmo caminho do painel.
 */
function coreCall(procedure, input, method = 'POST') {
  const body = JSON.stringify(input);
  const url =
    method === 'GET'
      ? `http://127.0.0.1:5181/trpc/${procedure}?input=${encodeURIComponent(body)}`
      : `http://127.0.0.1:5181/trpc/${procedure}`;
  const script = [
    'set -a; . ' + CORE_ENV + '; set +a',
    `curl -sS --max-time 30 -o /tmp/pv-smoke-call.json -w '%{http_code}' -X ${method} \\`,
    `  -H 'content-type: application/json' -H "x-internal-auth: $INTERNAL_API_SECRET" -H 'x-actor-user: ${ACTOR}' \\`,
    method === 'POST' ? `  --data-binary @- '${url}' <<'JSON'\n${body}\nJSON` : `  '${url}'`,
    'echo; cat /tmp/pv-smoke-call.json; rm -f /tmp/pv-smoke-call.json',
  ].join('\n');
  const result = vpsBash(script);
  const [status, ...rest] = result.stdout.split('\n');
  return { status: Number(status), body: rest.join('\n').trim() };
}

// --- pré-condições ---------------------------------------------------------

/** O core responde por dentro do container (ele só liga em 127.0.0.1). */
function coreHealthy() {
  const probe = docker(['exec', VPS, 'curl', '-fsS', '--max-time', '5', 'http://127.0.0.1:5181/health']);
  return expect('core 127.0.0.1:5181/health', probe.status === 0 && /"ok"\s*:\s*true/.test(probe.stdout), probe.stdout.trim());
}

/** O status de `/login` no painel, com o nome resolvido para `address`. */
function panelStatus(address, family) {
  return new Promise((done) => {
    const req = request(
      `${PANEL_URL}/login`,
      {
        method: 'GET',
        rejectUnauthorized: false,
        timeout: 10_000,
        // Sem agente: o socket do IPv4 não pode ser reaproveitado no [::1].
        agent: false,
        lookup: (_host, options, callback) =>
          options?.all ? callback(null, [{ address, family }]) : callback(null, address, family),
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

/**
 * Por onde o painel responde 200: `ipv4`, `ipv6` (o relay do WSL quando um
 * servidor local ocupa o :443 do IPv4) ou `null`.
 */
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
      const res = await fetch(`${MARKETPLACE_URL}/health`);
      if (res.status === 200) return true;
    } catch {
      /* tenta de novo */
    }
    await delay(2000);
  }
  return false;
}

function expect(label, ok, detail = '') {
  log(`${ok ? '✓' : '✗'} ${label}${detail ? `: ${detail}` : ''}`);
  return ok;
}

/** O bg-probe instalado e rodando, com as agendas da versão base. */
function probeInstalled() {
  const row = vpsSql(`select concat_ws(' ', version, status) from apps where slug = '${APP}'`);
  const schedules = vpsSql(
    `select group_concat(s.name order by s.name) from background_schedules s join apps a on a.id = s.app_id where a.slug = '${APP}'`,
  );
  return expect(
    `${APP} instalado e rodando com as agendas declaradas`,
    /running$/.test(row ?? '') && schedules === 'falha,lenta,redireciona,tick',
    `app=${row || 'ausente'} agendas=${schedules || 'nenhuma'}`,
  );
}

function lastAuditId() {
  return Number(vpsSql('select coalesce(max(id), 0) from install_audit_log') ?? 0);
}

/** As ações do dono registradas depois de `sinceId`, como `objeto:ação`. */
function ownerActions(sinceId) {
  const rows = vpsSql(
    `select concat(json_unquote(json_extract(metadata, '$.object')), ':', json_unquote(json_extract(metadata, '$.action'))) ` +
      `from install_audit_log where id > ${sinceId} and action = 'background_owner_action' order by id`,
  );
  return rows ? rows.split('\n').filter(Boolean) : [];
}

/**
 * O canário: o `PLAY_BACKGROUND_SECRET` do bg-probe não pode aparecer em logs
 * do core e do painel, na auditoria, nas saídas guardadas das execuções, nos
 * logs do app nem na lista de processos. Tudo roda dentro do VPS.
 */
function canaries() {
  const probe = vpsBash(
    [
      'set -u',
      `secret="$(sed -n 's/^PLAY_BACKGROUND_SECRET=//p' ${APP_DIR}/.env | tr -d '"' | head -n1)"`,
      '[ -n "$secret" ] || { echo "no-secret"; exit 1; }',
      `count() { grep -cF -f <(printf '%s\\n' "$secret") || true; }`,
      'j=$(journalctl -u aioson-play-online -u aioson-panel --no-pager -o cat 2>/dev/null | count)',
      `a=$(mariadb -N -B -e "select concat_ws(' ', error_message, metadata) from ${PLAY_DB}.install_audit_log" | count)`,
      `o=$(mariadb -N -B -e "select output from ${PLAY_DB}.background_runs where output is not null" | count)`,
      `g=$(cat ${RUNTIME}/logs/* ${RUNTIME}/logs/*/* 2>/dev/null | count)`,
      'p=$(ps -eo args | count)',
      'echo "journal=$j audit=$a outputs=$o logs=$g ps=$p"',
    ].join('\n'),
  );
  const out = probe.stdout.trim();
  return expect(
    'canário do segredo do app fora de logs, auditoria, saídas e processos',
    probe.status === 0 && /journal=0 audit=0 outputs=0 logs=0 ps=0/.test(out),
    out || probe.stderr.trim(),
  );
}

// --- roteiros ---------------------------------------------------------------

/** Preenchido em `steps()`: o painel só responde pelo `[::1]`. */
let panelOverIpv6 = false;

/** `PV_CHROME`, ou o Chromium do Playwright mais novo; `null` quando não há. */
function chromeExecutable() {
  if (process.env.PV_CHROME) return process.env.PV_CHROME;
  const root = IS_WINDOWS
    ? join(process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local'), 'ms-playwright')
    : join(homedir(), '.cache/ms-playwright');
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

/** Um Chromium de perfil novo com CDP; `close()` o encerra e apaga o perfil. */
async function openBrowser() {
  if (EXTERNAL_CDP) return { url: EXTERNAL_CDP, close: () => undefined };
  const exe = chromeExecutable();
  if (!exe) throw new Error('nenhum Chromium encontrado — defina PV_CHROME ou PV_CDP');
  const profile = mkdtempSync(join(tmpdir(), 'pv-smoke-chrome-'));
  const args = [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--ignore-certificate-errors',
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
      /* o Windows pode segurar o perfil por um instante; é um diretório temporário */
    }
  };
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (await cdpUp(url)) return { url, close };
    await delay(500);
  }
  close();
  throw new Error(`o Chromium não abriu o CDP em ${url}`);
}

/**
 * Replaya um roteiro num navegador só dele. Resolve com o resultado, então a
 * bancada pode agir no servidor enquanto ele roda.
 */
async function replay(script) {
  log(`▶ ${script}`);
  const browser = await openBrowser();
  const args = ['browser:run', '.', `--script=${join(WALKTHROUGHS, script)}`, `--url=${PANEL_URL}`, `--slug=${SLUG}`, `--cdp=${browser.url}`];
  const child = spawn(IS_WINDOWS ? 'aioson.cmd' : 'aioson', args, { cwd: REPO_ROOT, stdio: 'inherit', shell: IS_WINDOWS });
  const code = await new Promise((done) => {
    child.on('error', () => done(-1));
    child.on('exit', (exit) => done(exit));
  });
  browser.close();
  return expect(`roteiro ${script}`, code === 0, code === -1 ? 'não abriu' : `exit ${code}`);
}

async function waitFor(check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return true;
    await delay(2000);
  }
  return false;
}

// --- partes -----------------------------------------------------------------

/** RG-smoke: a tela Execuções em desktop e a 360 px, a auditoria e o canário. */
async function runsPart() {
  if (!probeInstalled()) return false;
  const failed = Number(vpsSql("select count(*) from background_runs where status = 'failed'") ?? 0);
  if (!expect('há execução que falhou para o filtro e o "Retentar agora"', failed > 0, `${failed} falhas`)) return false;

  const since = lastAuditId();
  if (!(await replay('runs-screen.json'))) return false;
  const retried = ownerActions(since).filter((entry) => entry.endsWith(':retry'));
  if (!expect('a retentativa chegou à auditoria como background_owner_action', retried.length >= 1, retried.join(' '))) {
    return false;
  }
  if (!(await replay('runs-screen-360.json'))) return false;
  return canaries();
}

function pausedProbeSchedules() {
  return Number(
    vpsSql(
      `select count(*) from background_schedules s join apps a on a.id = s.app_id where a.slug = '${APP}' and s.paused`,
    ) ?? -1,
  );
}

async function schedulesPart() {
  if (!probeInstalled()) return false;
  const flowDeck = vpsSql("select status from apps where slug = 'flow-deck'");
  if (!expect('flow-deck (2.0, sem agendas) instalado para o estado vazio', flowDeck === 'running', flowDeck || 'ausente')) {
    return false;
  }
  const since = lastAuditId();
  const ok = await replay('app-schedules.json');
  const actions = ownerActions(since);
  log(`ações do dono auditadas: ${actions.join(' ') || 'nenhuma'}`);
  const paused = pausedProbeSchedules();
  return ok && expect('nenhuma agenda do bg-probe ficou pausada', paused === 0, `${paused} pausadas`);
}

function workerRow() {
  return vpsSql(
    `select concat_ws(' ', w.state, coalesce(w.state_reason, '-')) from background_workers w join apps a on a.id = w.app_id ` +
      `where a.slug = '${APP}' and w.name = '${WORKER}'`,
  );
}

function setCrashFile(present) {
  const result = vpsBash(
    `set -e; dir="$(sed -n 's/^BG_PROBE_DATA_DIR=//p' ${APP_DIR}/.env | head -n1)"; dir="\${dir:-${APP_DIR}/data}"; ` +
      `mkdir -p "$dir"; ${present ? 'touch "$dir/crash"; chown aioson:aioson "$dir/crash"' : 'rm -f "$dir/crash"'}`,
  );
  return result.status === 0;
}

async function startWorker() {
  const started = coreCall('appWorkers.start', { slug: APP, name: WORKER, actorUserId: ACTOR });
  if (started.status !== 200) log(`appWorkers.start → ${started.status} ${started.body.slice(0, 200)}`);
  return waitFor(() => (workerRow() ?? '').startsWith('running'), 30_000);
}

async function workersPart() {
  if (!probeInstalled()) return false;
  if (!setCrashFile(false)) return expect('arquivo crash apagado', false);
  if (!(workerRow() ?? '').startsWith('running') && !(await startWorker())) {
    return expect(`${WORKER} rodando antes do roteiro`, false, workerRow() ?? 'ausente');
  }
  const since = lastAuditId();
  const run = replay('app-workers.json');
  // O roteiro reinicia o worker e espera 55 s: é a deixa para o `crash`.
  const restarted = await waitFor(() => ownerActions(since).includes('worker:restart'), 180_000);
  expect('o roteiro reiniciou o worker; arquivo crash criado', restarted && setCrashFile(true));
  const ok = await run;

  const actions = ownerActions(since);
  const crashLoop = vpsSql(`select count(*) from install_audit_log where id > ${since} and metadata like '%crash_loop%'`);
  const audited =
    expect('ações do dono na auditoria', ['worker:restart', 'worker:start', 'worker:keep_stopped'].every((a) => actions.includes(a)), actions.join(' ')) &&
    expect('a parada por crash-loop foi registrada', Number(crashLoop ?? 0) >= 1, `${crashLoop} registros`);

  // A bancada volta como estava: sem o `crash` e com o worker rodando.
  const restored = setCrashFile(false) && (await startWorker());
  expect(`${WORKER} religado no fim`, restored, workerRow() ?? 'ausente');
  return ok && audited && restored;
}

function deadOutboxItems() {
  return Number(
    vpsSql(
      `select count(*) from background_queue_items i join background_queues q on q.id = i.queue_id join apps a on a.id = q.app_id ` +
        `where a.slug = '${APP}' and q.name = 'outbox' and i.status = 'dead'`,
    ) ?? 0,
  );
}

/** Publica pela rota do próprio bg-probe, que usa o segredo dele: nada sai do VPS. */
function publishOutbox(payload) {
  const port = vpsSql(`select p.port from app_ports p join apps a on a.id = p.app_id where a.slug = '${APP}' limit 1`);
  const result = vpsBash(
    `curl -sS --max-time 15 -o /dev/null -w '%{http_code}' -X POST -H 'content-type: application/json' ` +
      `--data '${JSON.stringify({ payload })}' http://127.0.0.1:${port}/api/publish/outbox`,
  );
  return result.stdout.trim();
}

async function queuesPreparePart() {
  if (!probeInstalled()) return false;
  const codes = [1, 2, 3].map((n) => publishOutbox({ fail: true, n, by: ACTOR }));
  log(`itens que falham publicados na outbox: ${codes.join(' ')}`);
  log('as falhas ficam definitivas depois de 1 + 5 + 30 min; rode --part=queues em 37 min ou mais');
  return expect('a outbox aceitou os itens', codes.every((code) => code === '202'), codes.join(' '));
}

function outboxPaused() {
  return (
    vpsSql(
      `select q.paused from background_queues q join apps a on a.id = q.app_id where a.slug = '${APP}' and q.name = 'outbox'`,
    ) === '1'
  );
}

async function queuesPart() {
  if (!probeInstalled()) return false;
  const dead = deadOutboxItems();
  if (!expect('ao menos duas falhas definitivas na outbox', dead >= 2, `${dead} falhas — rode --part=queues-prepare e espere 37 min`)) {
    return false;
  }
  const since = lastAuditId();
  const run = replay('app-queues.json');
  // Depois de "Reprocessar falhas" o roteiro pausa a outbox de novo: é a deixa
  // para publicar os três itens que ele vai esvaziar.
  const reprocessed = await waitFor(() => ownerActions(since).includes('queue:reprocess_dead'), 200_000);
  const pausedAgain = reprocessed && (await waitFor(() => outboxPaused(), 60_000));
  const codes = pausedAgain ? [1, 2, 3].map((n) => publishOutbox({ n, by: ACTOR })) : [];
  expect('outbox pausada de novo; três itens publicados', codes.length === 3 && codes.every((c) => c === '202'), codes.join(' '));
  const ok = await run;
  const purge = vpsSql(
    `select json_extract(metadata, '$.count') from install_audit_log where id > ${since} and action = 'background_owner_action' ` +
      `and json_unquote(json_extract(metadata, '$.action')) = 'purge' order by id desc limit 1`,
  );
  const purged = expect('esvaziar registrou quantos itens saíram (AC-pv-45)', purge !== null && purge !== '' && purge !== 'NULL', purge || 'sem registro');
  if (outboxPaused()) coreCall('appQueues.resume', { slug: APP, name: 'outbox', actorUserId: ACTOR });
  return ok && purged;
}

async function heartbeatPart() {
  const stop = vpsBash('systemctl stop aioson-play-online-heartbeat.timer');
  if (!expect('timer do marca-passo parado', stop.status === 0)) return false;
  try {
    log('esperando 6,5 min sem batidas');
    await delay(390_000);
    return await replay('heartbeat.json');
  } finally {
    const start = vpsBash('systemctl start aioson-play-online-heartbeat.timer');
    expect('timer do marca-passo religado', start.status === 0);
  }
}

async function steps() {
  if (!PARTS.has(PART)) throw new Error(`parte desconhecida: ${PART} (use ${[...PARTS].join(', ')})`);
  if (docker(['inspect', '-f', '{{.State.Running}}', VPS]).stdout?.trim() !== 'true') {
    throw new Error(`${VPS} não está de pé — suba o docker/dev-vps`);
  }
  if (!coreHealthy()) throw new Error('o core do VPS não respondeu');
  const route = await panelRoute();
  if (!expect(`painel ${PANEL_URL}/login → 200`, route !== null, route ?? 'nem pelo IPv4 nem pelo [::1]')) {
    throw new Error('o painel do VPS não respondeu');
  }
  panelOverIpv6 = route === 'ipv6';
  if (PART === 'boot') return true;
  if (!(await marketplaceUp())) throw new Error('marketplace simulado fora do ar');
  switch (PART) {
    case 'schedules':
      return schedulesPart();
    case 'workers':
      return workersPart();
    case 'queues-prepare':
      return queuesPreparePart();
    case 'queues':
      return queuesPart();
    case 'heartbeat':
      return heartbeatPart();
    default:
      return runsPart();
  }
}

let ok = false;
try {
  ok = await steps();
} catch (error) {
  log(String(error instanceof Error ? error.message : error));
}

const success = PART === 'boot' ? 'OK — core e painel do VPS respondem' : `OK — os roteiros de play-vivo (${PART}) passaram no stack real`;
log(ok ? success : `FALHOU (${PART})`);
process.exit(ok ? 0 : 1);
