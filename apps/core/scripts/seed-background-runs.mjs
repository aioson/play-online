#!/usr/bin/env node
// AC-pv-49 — a lista de Execuções com 90 dias de histórico de uma agenda de um
// minuto (cerca de 130 mil execuções): a primeira página e cada mudança de
// filtro em até 2 s no bench VPS.
//
// 1. Semeia, no MariaDB do `docker/dev-vps`, uma agenda pausada `seed-tick`
//    (rota `/api/seed-tick`, sem app — o motor só pega agendas não pausadas) e
//    129.600 execuções dela, uma por minuto nos últimos 90 dias: a maioria
//    `succeeded`, uma em cada 50 `failed` com saída de erro, uma em cada 200
//    `timed_out`, uma em cada 97 `skipped`. É um `INSERT … SELECT` sobre a
//    tabela de sequência do MariaDB, numa transação só; uma semente que já
//    existe é reaproveitada.
// 2. Mede, dentro do container, com o `dist` do core que o painel chama
//    (`RunQueries.listRuns`, a mesma consulta do `backgroundRuns.list`: página
//    de 20 mais o total) e o `DATABASE_URL` do próprio core, a primeira página
//    e cada filtro da tela — estado, origem, app, texto (agenda, rota, motivo
//    e saída) e a combinação —, mais a segunda página pelo cursor e o
//    `countNewer` do aviso de novas. Cada medida é a pior de três rodadas.
// 3. Apaga a semente no fim, para a bancada voltar como estava; `--keep` a
//    deixa lá (para olhar a tela com o volume) e `--clean` só apaga.
//
// Sai 0 só com todas as medidas em até 2 s.

import { spawnSync } from 'node:child_process';

const VPS = 'aioson-vps';
const PLAY_DB = 'aioson_play_online';
const CORE_DIR = '/opt/aioson/play-online-src/apps/core';
const CORE_ENV = '/opt/aioson/play-online/.env';
const SCHEDULE_KEY = 'seed:play-vivo:seed-tick';
const SEED_NAME = 'seed-tick';
const SEED_SLUG = 'seed-load';
const DAYS = 90;
const RUNS = DAYS * 24 * 60;
const BUDGET_MS = 2000;
const ROUNDS = 3;
const KEEP = process.argv.includes('--keep');
const CLEAN_ONLY = process.argv.includes('--clean');

function log(message) {
  process.stdout.write(`seed-background-runs: ${message}\n`);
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

function seededCount() {
  const count = vpsSql(`select count(*) from background_runs where app_slug = '${SEED_SLUG}' and name = '${SEED_NAME}'`);
  return count === null ? null : Number(count);
}

function clean() {
  const done = vpsSql(
    [
      `delete from background_runs where app_slug = '${SEED_SLUG}' and name = '${SEED_NAME}';`,
      `delete from background_schedules where schedule_key = '${SCHEDULE_KEY}';`,
    ].join('\n'),
  );
  if (done === null) return false;
  log('semente apagada');
  return true;
}

/**
 * Uma execução por minuto, da mais antiga para a mais nova, para os ids
 * seguirem a ordem do tempo como no motor. `seq_0_to_N` é o motor SEQUENCE
 * do MariaDB.
 */
function seed() {
  const existing = seededCount();
  if (existing === null) return false;
  if (existing >= RUNS) {
    log(`semente já presente (${existing} execuções) — reaproveitada`);
    return true;
  }
  if (existing > 0 && !clean()) return false;

  const started = Date.now();
  const done = vpsSql(`
start transaction;
insert into background_schedules
  (schedule_key, app_id, origin, name, route, method, cron, \`every\`, timezone, timeout_seconds,
   missed_policy, overlap_policy, paused, paused_reason, declared_order, updated_at)
values
  ('${SCHEDULE_KEY}', null, 'app', '${SEED_NAME}', '/api/seed-tick', 'POST', '* * * * *', '1m', 'UTC', 60,
   'catch_up_once', 'skip', true, 'owner', 0, utc_timestamp(3));
set @schedule = last_insert_id();
set @origin = timestampadd(minute, -${RUNS}, date_format(utc_timestamp(), '%Y-%m-%d %H:%i:00'));
insert into background_runs
  (schedule_id, app_id, app_slug, origin, name, triggered_by, status, scheduled_for, attempt, max_attempts,
   timeout_seconds, started_at, finished_at, duration_ms, failure_reason, http_status, output, created_at, updated_at)
select
  @schedule, null, '${SEED_SLUG}', 'app', '${SEED_NAME}', 'schedule',
  case when seq % 200 = 7 then 'timed_out' when seq % 50 = 3 then 'failed' when seq % 97 = 5 then 'skipped' else 'succeeded' end,
  timestampadd(minute, seq, @origin),
  case when seq % 50 = 3 then 4 else 1 end,
  4, 60,
  timestampadd(second, 1, timestampadd(minute, seq, @origin)),
  timestampadd(second, 2, timestampadd(minute, seq, @origin)),
  case when seq % 200 = 7 then 60000 else 180 + seq % 900 end,
  case when seq % 200 = 7 then 'timed_out' when seq % 50 = 3 then 'error' else null end,
  case when seq % 200 = 7 then null when seq % 50 = 3 then 500 else 200 end,
  case
    when seq % 200 = 7 then 'aborted after 60 s'
    when seq % 50 = 3 then concat('HTTP 500 — upstream exploded on batch ', seq)
    else concat('ok — processed ', seq % 37, ' items')
  end,
  timestampadd(minute, seq, @origin),
  timestampadd(second, 2, timestampadd(minute, seq, @origin))
from seq_0_to_${RUNS - 1};
commit;
select row_count();`);
  if (done === null) return false;
  const count = seededCount();
  log(`${count} execuções semeadas em ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return count === RUNS;
}

/**
 * Roda dentro do container, ao lado do core: importa `RunQueries` do `dist`
 * que o servidor carrega e o Prisma do core, com o `.env` do serviço.
 */
const MEASURE = `
import { PrismaClient } from '@prisma/client';
import { RunQueries } from './dist/background/run-queries.js';

const prisma = new PrismaClient();
const queries = new RunQueries(prisma);
const rounds = ${ROUNDS};
const cases = [
  ['primeira página', { filters: {} }],
  ['estado: falhou', { filters: { status: 'failed' } }],
  ['estado: estourou o tempo', { filters: { status: 'timed_out' } }],
  ['origem: agenda de app', { filters: { origin: 'app' } }],
  ['origem: tarefa do sistema', { filters: { origin: 'system' } }],
  ['app: ${SEED_SLUG}', { filters: { appSlug: '${SEED_SLUG}' } }],
  ['texto: agenda', { filters: { q: '${SEED_NAME}' } }],
  ['texto: rota', { filters: { q: '/api/seed-tick' } }],
  ['texto: saída', { filters: { q: 'exploded' } }],
  ['texto sem resultado', { filters: { q: 'nada-casa-com-isto' } }],
  ['estado + app + texto', { filters: { status: 'failed', appSlug: '${SEED_SLUG}', q: 'batch' } }],
];
const results = [];
try {
  await prisma.$connect();
  await queries.listRuns({});
  let second = null;
  for (const [label, input] of cases) {
    let worst = 0;
    let page;
    for (let i = 0; i < rounds; i += 1) {
      const t0 = performance.now();
      page = await queries.listRuns(input);
      worst = Math.max(worst, performance.now() - t0);
    }
    results.push({ label, ms: Math.round(worst), total: page.total, rows: page.items.length });
    if (label === 'primeira página') second = page;
  }
  if (second?.nextCursor) {
    let worst = 0;
    let page;
    for (let i = 0; i < rounds; i += 1) {
      const t0 = performance.now();
      page = await queries.listRuns({ cursor: second.nextCursor });
      worst = Math.max(worst, performance.now() - t0);
    }
    results.push({ label: 'carregar mais 20 (cursor)', ms: Math.round(worst), total: page.total, rows: page.items.length });
  }
  const oldest = second?.items.at(-1)?.id ?? '0';
  let worst = 0;
  let newer = 0;
  for (let i = 0; i < rounds; i += 1) {
    const t0 = performance.now();
    newer = await queries.countNewer(oldest, {});
    worst = Math.max(worst, performance.now() - t0);
  }
  results.push({ label: 'aviso de novas (countNewer)', ms: Math.round(worst), total: newer, rows: 0 });
} finally {
  await prisma.$disconnect();
}
process.stdout.write(JSON.stringify(results) + '\\n');
`;

function measure() {
  const result = docker(
    [
      'exec',
      '-i',
      '-w',
      CORE_DIR,
      VPS,
      'bash',
      '-c',
      `set -a; . ${CORE_ENV}; set +a; exec node --input-type=module`,
    ],
    { input: MEASURE },
  );
  if (result.status !== 0) {
    log(`medição falhou: ${result.stderr.trim()}`);
    return null;
  }
  const line = result.stdout.trim().split('\n').at(-1);
  try {
    return JSON.parse(line);
  } catch {
    log(`saída inesperada da medição: ${result.stdout.trim()}`);
    return null;
  }
}

function report(results) {
  let ok = true;
  for (const { label, ms, total, rows } of results) {
    const within = ms <= BUDGET_MS;
    ok &&= within;
    log(`${within ? '✓' : '✗'} ${label}: ${ms} ms (${rows} linhas, total ${total})`);
  }
  const worst = Math.max(...results.map((r) => r.ms));
  log(`pior medida ${worst} ms de ${BUDGET_MS} ms permitidos (pior de ${ROUNDS} rodadas cada)`);
  return ok;
}

function run() {
  if (docker(['inspect', '-f', '{{.State.Running}}', VPS]).stdout?.trim() !== 'true') {
    log(`${VPS} não está de pé — suba o docker/dev-vps`);
    return false;
  }
  if (CLEAN_ONLY) return clean();
  if (!seed()) return false;
  const total = vpsSql('select count(*) from background_runs');
  log(`background_runs tem ${total} linhas`);
  const results = measure();
  const ok = results !== null && report(results);
  if (!KEEP && !clean()) return false;
  return ok;
}

const ok = run();
log(ok ? `OK — AC-pv-49 dentro de ${BUDGET_MS} ms` : 'FALHOU');
process.exit(ok ? 0 : 1);
