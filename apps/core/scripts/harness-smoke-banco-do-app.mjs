#!/usr/bin/env node
// RG-smoke e C4 — banco-do-app no stack real.
//
// Replaya os roteiros da feature no `docker/dev-vps`, na ordem em que um dono
// os vive, e confere por trás da tela o que cada um promete: o banco e o
// usuário do app no servidor, a trilha, a senha fora de tudo que se lê, e as
// tabelas do Play iguais do começo ao fim (RULE-bda-01). São duas partes, cada
// uma um critério do contrato — o `harness:check` dá 300 s a cada critério.
//
// `--part=main` (default, RG-smoke):
//   1. db-probe@0.1.1 → install-migration-failure  a migration quebrada não
//                                                   deixa app, banco nem usuário
//   2. db-probe@0.1.0 → catalog-install-database   o caminho padrão: banco e
//                                                   usuário exclusivos; o usuário
//                                                   do app é recusado no banco do
//                                                   Play
//   3. sem banco      → app-page-database          "Criar banco" e "Aplicar
//                                                   migrations" no card
//   4. sem banco, 0.2.0 → update-database          a recusa sem banco, depois a
//                                                   migration nova no mesmo banco
//   5.                → uninstall-database         o modal nomeia o banco, e ele
//                                                   some com o usuário
//   6. Play próprio da imagem de release, sem PLAY_DB_ADMIN_URL
//                     → external-connection        o motivo, o teste no servidor
//                                                   e a instalação num banco externo
//
// `--part=uninstall-channels` (C4, o ciclo de correção QA-BDA-01 e QA-BDA-02):
//   a. o estado do canal Repositório (app_db_probe criado com a credencial do
//      Play, registrado só no manifest_snapshot daquela instalação)
//                     → uninstall-repository-database  o modal nomeia
//                                                   app_db_probe, a desinstalação
//                                                   o apaga (auditada) e o usuário
//                                                   do Play continua lá
//   b. com um banco em conflito criado à mão
//                     → install-retry-resumes       a instalação para no
//                                                   conflito sem criar nada; a
//                                                   bancada tira o conflito e o
//                                                   "Retry" do cartão conclui,
//                                                   com o log de volta na página
//      depois, um DATABASE_URL para app_db_probe sem aquele registro
//                     → uninstall-external-kept     o modal diz que não será
//                                                   apagado, e ele não é
//
// Pré-requisitos: o `docker/dev-vps` de pé e sincronizado (RG-boot confere), o
// marketplace simulado com `/__publish` (`staged-versions.mjs`) e a imagem de
// release com esta feature (`BDA_IMAGE`, default `play-online:v0.1.0-bda.1`). O
// passo 6 roda num Play próprio dessa imagem (`aioson-play-bda`, portas 28080 e
// 28443, com um MariaDB só dele) porque o `aioson-play-image` é a bancada de
// outra feature; ele fica de pé no fim para quem quiser repetir o roteiro.
//
// O navegador é o do CDP em `BDA_CDP` (default http://127.0.0.1:9222), um
// Chromium com `--ignore-certificate-errors`.

import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../..');
const SLUG = 'banco-do-app';
const APP = 'db-probe';
const VPS = 'aioson-vps';
const PLAY_DB = 'aioson_play_online';
const APP_DB = 'aioson_app_db_probe';
/** O banco que o canal Repositório daria ao db-probe (`install-actions.ts`). */
const REPO_DB = 'app_db_probe';
const RUNTIME = '/opt/aioson/play-online';
const PLAY_DOMAIN = process.env.PLAY_DOMAIN ?? '127-0-0-1.sslip.io';
const PANEL_URL = `https://play.${PLAY_DOMAIN}`;
const MARKETPLACE_URL = process.env.MARKETPLACE_URL ?? 'http://localhost:15080';
const CDP = process.env.BDA_CDP ?? 'http://127.0.0.1:9222';
const IMAGE = process.env.BDA_IMAGE ?? 'play-online:v0.1.0-bda.1';
const IS_WINDOWS = process.platform === 'win32';
const WALKTHROUGHS = resolve(REPO_ROOT, '.aioson/qa/walkthroughs', SLUG);
const PARTS = new Set(['main', 'uninstall-channels']);
const PART = (process.argv.find((arg) => arg.startsWith('--part=')) ?? '--part=main').slice('--part='.length);

/** O Play próprio da imagem de release, sem permissão no servidor de banco (passo 6). */
const RELEASE = {
  play: 'aioson-play-bda',
  db: 'aioson-play-bda-db',
  network: 'aioson-play-online',
  url: `https://play.${PLAY_DOMAIN}:28443`,
  volumes: ['aioson_play_bda_mysql', 'aioson_play_bda_runtime', 'aioson_play_bda_caddy'],
};

function log(message) {
  process.stdout.write(`harness-smoke: ${message}\n`);
}

function docker(args, options = {}) {
  return spawnSync('docker', args, { encoding: 'utf8', ...options });
}

/** Uma consulta no MariaDB do VPS, como root pelo socket; `null` quando não respondeu. */
function vpsSql(statement) {
  const result = docker(['exec', VPS, 'mariadb', '-N', '-B', '-e', statement]);
  if (result.status !== 0) {
    log(`consulta falhou: ${result.stderr.trim()}`);
    return null;
  }
  return result.stdout.trim();
}

/**
 * Um script de shell rodado dentro do VPS. Tudo o que toca a senha do app roda
 * lá dentro: ela nunca vira argumento de um processo do host.
 */
function vpsBash(script) {
  return docker(['exec', VPS, 'bash', '-c', script]);
}

// --- pré-condições ---------------------------------------------------------

function requireStack() {
  const probe = spawnSync(process.execPath, [join(HERE, 'harness-boot-probe.mjs')], { stdio: 'inherit' });
  return probe.status === 0;
}

async function marketplace(path) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const res = await fetch(`${MARKETPLACE_URL}${path}`);
      return { status: res.status, body: await res.json().catch(() => null) };
    } catch {
      await delay(2000);
    }
  }
  return { status: 0, body: null };
}

async function publish(version) {
  const answer = await marketplace(`/__publish/${APP}/${version}`);
  if (answer.status !== 200) {
    log(`o marketplace não publicou ${APP}@${version} (${answer.status}) — ele precisa do /__publish (reinicie o container marketplace)`);
    return false;
  }
  log(`${APP}@${version} publicado`);
  return true;
}

// --- estado do app ---------------------------------------------------------

/** O app no painel, o registro do banco e o que existe no servidor. */
function appState() {
  const row = vpsSql(`select count(*) from ${PLAY_DB}.apps where slug = '${APP}'`);
  const record = vpsSql(
    `select count(*) from ${PLAY_DB}.app_databases a join ${PLAY_DB}.apps p on p.id = a.app_id where p.slug = '${APP}'`,
  );
  const database = vpsSql(`select count(*) from information_schema.schemata where schema_name = '${APP_DB}'`);
  const users = vpsSql("select count(*) from mysql.user where user like 'aioson\\_db\\_probe\\_%'");
  if ([row, record, database, users].includes(null)) return null;
  return { app: Number(row), record: Number(record), database: Number(database), users: Number(users) };
}

function describeState(state) {
  return state ? `app=${state.app} registro=${state.record} banco=${state.database} usuários=${state.users}` : 'ilegível';
}

function expectState(label, expected) {
  const state = appState();
  const ok = state !== null && Object.entries(expected).every(([key, value]) => state[key] === value);
  log(`${ok ? '✓' : '✗'} ${label}: ${describeState(state)}`);
  return ok;
}

/** O conjunto de tabelas do banco do Play — nenhuma migration de app pode mexer nele. */
function playTables() {
  return vpsSql(
    `select group_concat(table_name order by table_name) from information_schema.tables where table_schema = '${PLAY_DB}'`,
  );
}

/** Desinstala pela CLI do core, que remove o banco que o Play criou; depois zera o que sobrar. */
function resetApp() {
  const installed = vpsSql(`select count(*) from ${PLAY_DB}.apps where slug = '${APP}'`);
  if (installed === null) return false;
  if (installed === '1') {
    log(`desinstalando ${APP} de uma rodada anterior…`);
    const uninstall = docker([
      'exec', '-u', 'aioson', VPS,
      'node', '/opt/aioson/play-online-src/apps/core/dist/cli/index.js', 'uninstall', APP, '--actor', 'harness-smoke',
    ]);
    if (uninstall.status !== 0) {
      log(`uninstall ${APP} falhou: ${uninstall.stderr.trim() || uninstall.stdout.trim()}`);
      return false;
    }
  }
  // Uma sessão de assistente viva para o slug trava o Catálogo.
  const cleared = vpsBash(
    `mariadb -D ${PLAY_DB} -e "delete from install_sessions where app_slug = '${APP}'" && ` +
      `mariadb -e "drop database if exists \\\`${APP_DB}\\\`" && ` +
      `mariadb -e "drop database if exists \\\`${REPO_DB}\\\`" && ` +
      `for account in $(mariadb -N -B -e "select concat(user, '@', host) from mysql.user where user like 'aioson\\\\_db\\\\_probe\\\\_%'"); do ` +
      `mariadb -e "drop user if exists '\${account%@*}'@'\${account#*@}'"; done`,
  );
  if (cleared.status !== 0) {
    log(`limpeza falhou: ${cleared.stderr.trim()}`);
    return false;
  }
  return expectState(`${APP} fora do Play`, { app: 0, record: 0, database: 0, users: 0 });
}

/**
 * O estado de um app instalado antes desta feature: sem registro, sem banco,
 * sem usuário e sem `DATABASE_URL` no `.env` — é o que o card "Banco do app" e
 * a atualização sem banco precisam encontrar.
 */
function stripDatabase() {
  const stripped = vpsBash(
    `set -e; user="$(mariadb -N -B -e "select a.username from ${PLAY_DB}.app_databases a join ${PLAY_DB}.apps p on p.id = a.app_id where p.slug = '${APP}'")"; ` +
      `mariadb -D ${PLAY_DB} -e "delete a from app_databases a join apps p on p.id = a.app_id where p.slug = '${APP}'"; ` +
      `mariadb -e "drop database if exists \\\`${APP_DB}\\\`"; ` +
      `if [ -n "$user" ]; then for host in $(mariadb -N -B -e "select host from mysql.user where user = '$user'"); do mariadb -e "drop user if exists '$user'@'$host'"; done; fi; ` +
      `sed -i '/^DATABASE_URL=/d' ${RUNTIME}/apps/${APP}/.env`,
  );
  if (stripped.status !== 0) {
    log(`não consegui tirar o banco do ${APP}: ${stripped.stderr.trim()}`);
    return false;
  }
  return expectState(`${APP} instalado sem banco`, { app: 1, record: 0, database: 0, users: 0 });
}

/** RULE-bda-03 — o usuário do app entra no próprio banco e é recusado no do Play. */
function appUserIsolated() {
  const probe = vpsBash(
    `node -e '
      const fs = require("node:fs");
      const cp = require("node:child_process");
      const line = fs.readFileSync("${RUNTIME}/apps/${APP}/.env", "utf8").split("\\n").find((l) => l.startsWith("DATABASE_URL="));
      const url = new URL(line.slice("DATABASE_URL=".length));
      const run = (sql) => cp.spawnSync("mariadb", ["-h", url.hostname, "-P", url.port || "3306", "-u", decodeURIComponent(url.username), "-N", "-B", "-e", sql], {
        env: { ...process.env, MYSQL_PWD: decodeURIComponent(url.password) }, encoding: "utf8" });
      const own = run("select count(*) from ${APP_DB}.notes");
      const play = run("select count(*) from ${PLAY_DB}.apps");
      process.stdout.write(JSON.stringify({ own: own.status, play: play.status, denied: /denied/i.test(play.stderr) }));
    '`,
  );
  let answer = null;
  try {
    answer = JSON.parse(probe.stdout);
  } catch {
    // saída ilegível é falha
  }
  const ok = answer !== null && answer.own === 0 && answer.play !== 0 && answer.denied;
  log(`${ok ? '✓' : '✗'} usuário do app: lê o próprio banco e é recusado no banco do Play (${probe.stdout.trim() || probe.stderr.trim()})`);
  return ok;
}

/**
 * RULE-bda-01 — o processo do app não carrega o DATABASE_URL do Play nem o
 * PLAY_DB_ADMIN_URL. O pid vem do PM2 (o `npm start`); o ambiente lido é o do
 * `node` no fim da cadeia, o processo que de fato fala com o banco.
 */
function appProcessIsolated() {
  const probe = vpsBash(
    `set -e; play="$(sed -n 's/^DATABASE_URL=//p' ${RUNTIME}/.env | head -n1 | tr -d '"')"; ` +
      `pid="$(sudo -u aioson bash -lc 'pm2 jlist' | node -e 'let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => { const app = JSON.parse(s).find((p) => p.name === "${APP}"); process.stdout.write(app && app.pid ? String(app.pid) : ""); })')"; ` +
      `[ -n "$pid" ] || { echo "no-process"; exit 1; }; ` +
      `while child="$(pgrep -P "$pid" | head -n1)" && [ -n "$child" ]; do pid="$child"; done; ` +
      `leak=$(tr '\\0' '\\n' < /proc/$pid/environ | grep -cFx -f <(printf 'DATABASE_URL=%s\\n' "$play") || true); ` +
      `admin=$(tr '\\0' '\\n' < /proc/$pid/environ | grep -c '^PLAY_DB_ADMIN_URL=.' || true); ` +
      `own=$(tr '\\0' '\\n' < /proc/$pid/environ | grep -c '^DATABASE_URL=mysql://aioson_db_probe_' || true); ` +
      `echo "play_url=$leak admin_url=$admin own_url=$own"`,
  );
  const out = probe.stdout.trim();
  const ok = probe.status === 0 && /play_url=0 admin_url=0 own_url=1/.test(out);
  log(`${ok ? '✓' : '✗'} processo do ${APP}: ${out || probe.stderr.trim()}`);
  return ok;
}

/**
 * RULE-bda-04 — a senha do banco do app, lida do `.env` dentro do VPS, não está
 * no journal do core e do painel, na auditoria, no log das instalações, nos
 * logs do app nem na lista de processos. O grep lê o padrão por um descritor,
 * nunca pela linha de comando — senão acharia a si mesmo no `ps`.
 */
function canaries() {
  const probe = vpsBash(
    `set -u; pw="$(node -e 'const l = require("node:fs").readFileSync(process.argv[1], "utf8").split("\\n").find((x) => x.startsWith("DATABASE_URL=")); process.stdout.write(l ? decodeURIComponent(new URL(l.slice(13)).password) : "")' ${RUNTIME}/apps/${APP}/.env)"; ` +
      `[ -n "$pw" ] || { echo "no-password"; exit 1; }; ` +
      `count() { grep -cF -f <(printf '%s\\n' "$pw") || true; }; ` +
      `j=$(journalctl -u aioson-play-online -u aioson-panel --no-pager -o cat 2>/dev/null | count); ` +
      `a=$(mariadb -N -B -e "select concat_ws(' ', error_message, metadata) from ${PLAY_DB}.install_audit_log" | count); ` +
      `l=$(mariadb -N -B -e "select message from ${PLAY_DB}.install_session_logs" | count); ` +
      `g=$(cat ${RUNTIME}/logs/${APP}/* 2>/dev/null | count); ` +
      `p=$(ps -eo args | count); ` +
      `echo "journal=$j audit=$a install_logs=$l app_logs=$g ps=$p"`,
  );
  const out = probe.stdout.trim();
  const ok = probe.status === 0 && /journal=0 audit=0 install_logs=0 app_logs=0 ps=0/.test(out);
  log(`${ok ? '✓' : '✗'} canários da senha do app: ${out || probe.stderr.trim()}`);
  return ok;
}

function migrationApplied(name) {
  const applied = vpsSql(`select count(*) from ${APP_DB}._prisma_migrations where migration_name = '${name}' and finished_at is not null`);
  const ok = applied === '1';
  log(`${ok ? '✓' : '✗'} ${name} aplicada no banco do app`);
  return ok;
}

// --- o banco do canal Repositório (QA-BDA-01) -------------------------------

/**
 * O db-probe instalado passa ao estado que o canal Repositório deixa
 * (`installFromGitHub` no painel): o banco dele sai, `app_db_probe` nasce no
 * servidor do Play com dados do dono, e o DATABASE_URL do app aponta para ele
 * com a credencial do próprio Play. Com `recorded`, também o registro que só
 * aquela instalação escreve — install_source github e
 * manifest_snapshot.database; sem ele, é um DATABASE_URL que o Play não criou.
 * A URL se monta dentro do VPS: a senha do Play nunca vira argumento do host.
 */
function pointAtPlayServerDatabase({ recorded }) {
  if (!stripDatabase()) return false;
  const record = recorded
    ? `mariadb -D ${PLAY_DB} -e "update apps set install_source = 'github', ` +
      `manifest_snapshot = json_object('slug', '${APP}', 'git', true, 'database', '${REPO_DB}') where slug = '${APP}'"`
    : 'true';
  const prepared = vpsBash(
    `set -e; mariadb -e "create database \\\`${REPO_DB}\\\` character set utf8mb4 collate utf8mb4_unicode_ci; ` +
      `create table \\\`${REPO_DB}\\\`.owner_marker (note varchar(64)); insert into \\\`${REPO_DB}\\\`.owner_marker values ('dados do dono')"; ` +
      `play="$(sed -n 's/^DATABASE_URL=//p' ${RUNTIME}/.env | head -n1 | tr -d '"')"; ` +
      `printf 'DATABASE_URL=%s/${REPO_DB}\\n' "\${play%/*}" >> ${RUNTIME}/apps/${APP}/.env; ` +
      record,
  );
  const ok = prepared.status === 0;
  log(`${ok ? '✓' : '✗'} ${APP} apontando para ${REPO_DB} no servidor do Play${recorded ? ', com o registro do canal Repositório' : ', sem registro'}${ok ? '' : `: ${prepared.stderr.trim()}`}`);
  return ok;
}

function repositoryDatabaseExists() {
  return vpsSql(`select count(*) from information_schema.schemata where schema_name = '${REPO_DB}'`) === '1';
}

/** O último id da trilha: o que vier depois dele é desta etapa. */
function lastAuditId() {
  return Number(vpsSql(`select coalesce(max(id), 0) from ${PLAY_DB}.install_audit_log`) ?? 0);
}

/**
 * 5b — o banco do Repositório sumiu, com a remoção na trilha, e o usuário do
 * Play com que ele foi criado continua lá.
 */
function repositoryDatabaseRemoved(sinceId) {
  const audited = vpsSql(
    `select count(*) from ${PLAY_DB}.install_audit_log where id > ${sinceId} and action = 'app_database_remove' and result = 'success' ` +
      `and app_slug = '${APP}' and json_value(metadata, '$.database') = '${REPO_DB}' and json_value(metadata, '$.channel') = 'repository'`,
  );
  const playUser = vpsBash(
    `play="$(sed -n 's/^DATABASE_URL=//p' ${RUNTIME}/.env | head -n1 | tr -d '"')"; user="\${play#*://}"; ` +
      `mariadb -N -B -e "select count(*) from mysql.user where user = '\${user%%:*}'"`,
  ).stdout.trim();
  const gone = !repositoryDatabaseExists();
  const ok = gone && audited === '1' && Number(playUser) > 0 && expectState(`${APP} desinstalado`, { app: 0 });
  log(`${ok ? '✓' : '✗'} ${REPO_DB} apagado pela desinstalação (banco=${gone ? 0 : 1} auditoria=${audited} usuário do Play=${playUser})`);
  return ok;
}

/**
 * 5c — o banco que o modal disse que não seria apagado continua lá, com os
 * dados do dono. Depois a bancada o apaga: ele é resto do roteiro, não do Play.
 */
function unrecordedDatabaseKept() {
  const marker = vpsSql(`select count(*) from \`${REPO_DB}\`.owner_marker`);
  const ok = marker === '1' && expectState(`${APP} desinstalado`, { app: 0 });
  log(`${ok ? '✓' : '✗'} ${REPO_DB} intacto depois da desinstalação (linhas do dono=${marker ?? 'banco apagado'})`);
  vpsSql(`drop database if exists \`${REPO_DB}\``);
  return ok;
}

// --- o Play da imagem de release (passo 6) -----------------------------------

/** Um Play novo a cada rodada: banco, instância e volumes da rodada anterior saem. */
async function releasePlayWithoutPrivilege() {
  docker(['rm', '-f', RELEASE.play, RELEASE.db]);
  docker(['volume', 'rm', ...RELEASE.volumes]);
  if (docker(['image', 'inspect', IMAGE]).status !== 0) {
    log(`a imagem ${IMAGE} não existe — construa com: docker build -f docker/release/Dockerfile -t ${IMAGE} .`);
    return false;
  }
  if (!(await startReleaseDatabase()) || !prepareExternalDatabase()) return false;
  const token = await issueProvisioningToken();
  return token !== null && startReleasePlay(token);
}

/**
 * O MariaDB só deste Play, com o usuário `play` limitado ao próprio banco
 * (MARIADB_USER). Até três tentativas: o init do `mariadb:11` às vezes morre no
 * primeiro boot com "TLS/SSL error: certificate is not yet valid" — o
 * certificado que o próprio servidor acabou de gerar — e um container que saiu
 * no init não volta sozinho.
 */
async function startReleaseDatabase() {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    docker(['rm', '-f', RELEASE.db]);
    docker(['volume', 'rm', RELEASE.volumes[0]]);
    const db = docker([
      'run', '-d', '--name', RELEASE.db, '--network', RELEASE.network,
      '-e', 'MARIADB_ROOT_PASSWORD=bdarootpw', '-e', 'MARIADB_DATABASE=play_online',
      '-e', 'MARIADB_USER=play', '-e', 'MARIADB_PASSWORD=playpw',
      '-v', `${RELEASE.volumes[0]}:/var/lib/mysql`, 'mariadb:11',
    ]);
    if (db.status !== 0) {
      log(`o MariaDB do Play da imagem não subiu: ${db.stderr.trim()}`);
      return false;
    }
    if (await releaseDatabaseReady()) return true;
    const last = docker(['logs', '--tail', '4', RELEASE.db]);
    const reason = `${last.stdout}${last.stderr}`.trim().split('\n').find((line) => /error/i.test(line)) ?? 'não respondeu';
    log(`o MariaDB do Play da imagem não ficou pronto (tentativa ${attempt}): ${reason}`);
  }
  return false;
}

/**
 * O servidor responde ao ping por TCP — ou saiu, e não adianta esperar. Pelo
 * socket o ping passaria no servidor temporário do init, que ainda pode morrer
 * (o mesmo cuidado de `harness-migrate-fresh.mjs`).
 */
async function releaseDatabaseReady() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const ping = docker(['exec', RELEASE.db, 'mariadb-admin', 'ping', '-h', '127.0.0.1', '-P', '3306', '-uplay', '-pplaypw', '--silent']);
    if (ping.status === 0) return true;
    if (docker(['inspect', '-f', '{{.State.Running}}', RELEASE.db]).stdout.trim() === 'false') return false;
    await delay(2000);
  }
  return false;
}

/**
 * O banco externo do roteiro, noutro servidor: o `play-image-db`, pelo root
 * dele. Vazio a cada rodada — a instalação precisa aplicar as migrations.
 */
function prepareExternalDatabase() {
  const extdb = docker([
    'exec', 'aioson-play-image-db', 'sh', '-c',
    'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -uroot -e "CREATE DATABASE IF NOT EXISTS extdb CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; ' +
      'DROP TABLE IF EXISTS extdb.notes; DROP TABLE IF EXISTS extdb._prisma_migrations; ' +
      'CREATE USER IF NOT EXISTS extuser@\\"%\\" IDENTIFIED BY \\"extpw\\"; GRANT ALL PRIVILEGES ON extdb.* TO extuser@\\"%\\""',
  ]);
  if (extdb.status !== 0) log(`não consegui preparar o extdb no play-image-db: ${extdb.stderr.trim()}`);
  return extdb.status === 0;
}

/** O Play nasce do dono da bancada, como uma entrega headless (AC-cloud-05). */
async function issueProvisioningToken() {
  const issued = await fetch(`${MARKETPLACE_URL}/api/aioson-play/provisioning-tokens`, {
    method: 'POST',
    headers: { authorization: 'Bearer harness-smoke-operator', 'content-type': 'application/json' },
    body: JSON.stringify({ customer_email: 'dono@simulacao.test' }),
  })
    .then((res) => res.json())
    .catch(() => null);
  if (!issued?.token) log('o marketplace não emitiu o token de provisionamento');
  return issued?.token ?? null;
}

/** A instância da imagem, sem PLAY_DB_ADMIN_URL, pronta quando o boot termina. */
async function startReleasePlay(token) {
  const play = docker([
    'run', '-d', '--name', RELEASE.play, '--network', RELEASE.network,
    '-p', '28080:80', '-p', '28443:443',
    '-e', `DATABASE_URL=mysql://play:playpw@${RELEASE.db}:3306/play_online`,
    '-e', 'AIOSON_COM_URL=http://marketplace:8080',
    '-e', `PLAY_DOMAIN=${PLAY_DOMAIN}`,
    '-e', 'PLAY_EDGE_TARGET=edge.simulacao.test',
    '-e', 'PLAY_PROBE_TOKEN=bda-probe-token-0123456789abcdef0123',
    '-e', `PLAY_PROVISION_TOKEN=${token}`,
    '-e', `AIOSON_AUTH_URL=https://auth.${PLAY_DOMAIN}`,
    '-e', 'AIOSON_AUTH_INTERNAL_URL=http://aioson-vps:3001',
    '-v', `${RELEASE.volumes[1]}:/opt/aioson/play-online`,
    '-v', `${RELEASE.volumes[2]}:/var/lib/caddy`,
    IMAGE,
  ]);
  if (play.status !== 0) {
    log(`o Play da imagem não subiu: ${play.stderr.trim()}`);
    return false;
  }
  for (let attempt = 0; attempt < 90; attempt += 1) {
    const logs = docker(['logs', RELEASE.play]);
    if (`${logs.stdout}${logs.stderr}`.includes('boot sequence complete')) {
      log(`Play da imagem ${IMAGE} de pé em ${RELEASE.url}, sem PLAY_DB_ADMIN_URL`);
      return true;
    }
    await delay(2000);
  }
  log('o Play da imagem não terminou o boot');
  return false;
}

// --- travessia -------------------------------------------------------------

function browserRunArgs(script, url) {
  return ['browser:run', '.', `--script=${join(WALKTHROUGHS, script)}`, `--url=${url}`, `--slug=${SLUG}`, `--cdp=${CDP}`];
}

function replay(script, url = PANEL_URL) {
  log(`▶ ${script}`);
  const run = spawnSync(IS_WINDOWS ? 'aioson.cmd' : 'aioson', browserRunArgs(script, url), {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    shell: IS_WINDOWS,
  });
  return run.status === 0;
}

/** Um roteiro que roda enquanto a bancada age no servidor; resolve com o resultado dele. */
function replayInBackground(script, url = PANEL_URL) {
  log(`▶ ${script}`);
  const child = spawn(IS_WINDOWS ? 'aioson.cmd' : 'aioson', browserRunArgs(script, url), {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    shell: IS_WINDOWS,
  });
  return new Promise((done) => {
    child.on('error', () => done(false));
    child.on('exit', (code) => done(code === 0));
  });
}

async function waitFor(check, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return true;
    await delay(2000);
  }
  return false;
}

/**
 * AC-bda-07 (QA-BDA-02) — a instalação que para num conflito de nome
 * (BR-bda-11) e o "Retry" do cartão de erro: o roteiro espera a falha, a
 * bancada confere que nada foi criado e apaga o banco em conflito nesse
 * intervalo, e o roteiro vê o log voltar a correr e a página ir para /apps.
 */
async function installAfterRetry() {
  const since = Number(vpsSql(`select coalesce(max(id), 0) from ${PLAY_DB}.install_sessions`) ?? 0);
  if (vpsSql(`create database \`${APP_DB}\``) === null) return false;
  const run = replayInBackground('install-retry-resumes.json');
  const failed = await waitFor(
    () => vpsSql(`select count(*) from ${PLAY_DB}.install_sessions where id > ${since} and app_slug = '${APP}' and step = 'error'`) === '1',
    180_000,
  );
  const untouched = failed && expectState('o conflito parou a instalação antes de criar qualquer coisa', { app: 0, record: 0, database: 1, users: 0 });
  vpsSql(`drop database if exists \`${APP_DB}\``);
  log(failed ? `banco em conflito ${APP_DB} apagado — o roteiro clica em "Retry"` : 'a instalação não parou no conflito');
  const replayed = await run;
  return failed && untouched && replayed;
}

/** Passos 1 a 5 da parte principal: do Catálogo à desinstalação, no VPS. */
async function catalogLifecycle() {
  // 1. A migration quebrada: a instalação falha e não deixa nada.
  if (!(await publish('0.1.1'))) return false;
  if (!replay('install-migration-failure.json')) return false;
  if (!expectState('0.1.1 falhou sem restos', { app: 0, record: 0, database: 0, users: 0 })) return false;

  // 2. O caminho padrão.
  if (!(await publish('0.1.0'))) return false;
  if (!replay('catalog-install-database.json')) return false;
  if (!expectState('0.1.0 instalado com banco', { app: 1, record: 1, database: 1 })) return false;
  if (!appUserIsolated() || !appProcessIsolated()) return false;

  // 3. Um app instalado antes da feature ganha banco pelo card.
  if (!stripDatabase()) return false;
  if (!replay('app-page-database.json')) return false;
  if (!expectState('banco criado pelo card', { app: 1, record: 1, database: 1 })) return false;

  // 4. A versão que precisa de banco, primeiro sem ele.
  if (!stripDatabase()) return false;
  if (!(await publish('0.2.0'))) return false;
  if (!replay('update-database.json')) return false;
  if (!migrationApplied('20260911000002_note_done')) return false;

  // 5. A senha nunca vazou, e a desinstalação leva o banco.
  if (!canaries()) return false;
  if (!replay('uninstall-database.json')) return false;
  return expectState('desinstalado sem restos', { app: 0, record: 0, database: 0, users: 0 });
}

/** A parte `uninstall-channels` (QA-BDA-01, QA-BDA-02). */
async function uninstallChannels() {
  if (!(await publish('0.1.0'))) return false;

  // a. O banco que o canal Repositório criou: o modal o nomeia e a
  //    desinstalação o apaga — só o banco; a credencial é a do Play.
  if (!replay('catalog-install-database.json')) return false;
  if (!expectState('instalado com banco', { app: 1, record: 1, database: 1 })) return false;
  if (!pointAtPlayServerDatabase({ recorded: true })) return false;
  const beforeRepository = lastAuditId();
  if (!replay('uninstall-repository-database.json')) return false;
  if (!repositoryDatabaseRemoved(beforeRepository)) return false;

  // b. A reinstalação passa pelo "Retry" do cartão de erro; depois, o mesmo
  //    DATABASE_URL sem aquele registro: o modal diz que o banco não será
  //    apagado, e ele não é.
  if (!(await installAfterRetry())) return false;
  if (!expectState('reinstalado com banco depois do Retry', { app: 1, record: 1, database: 1 })) return false;
  if (!pointAtPlayServerDatabase({ recorded: false })) return false;
  if (!replay('uninstall-external-kept.json')) return false;
  return unrecordedDatabaseKept();
}

async function steps() {
  if (!PARTS.has(PART)) throw new Error(`parte desconhecida: ${PART} (use --part=main ou --part=uninstall-channels)`);
  if (!requireStack()) throw new Error('o stack do docker/dev-vps não está de pé');
  if ((await marketplace('/health')).status !== 200) throw new Error('marketplace simulado fora do ar');
  if (!resetApp()) throw new Error(`não consegui tirar o ${APP} do Play`);
  const tablesBefore = playTables();
  if (!tablesBefore) throw new Error('não li as tabelas do Play');

  const channels = PART === 'uninstall-channels';
  if (!(channels ? await uninstallChannels() : await catalogLifecycle())) return false;

  const tablesAfter = playTables();
  const same = tablesAfter === tablesBefore;
  log(`${same ? '✓' : '✗'} tabelas do Play iguais do começo ao fim (RULE-bda-01)`);
  if (!same) return false;

  // 6. A conexão externa, num Play que não pode criar bancos.
  if (!channels) {
    if (!(await releasePlayWithoutPrivilege())) return false;
    if (!replay('external-connection.json', RELEASE.url)) return false;
  }

  // A bancada volta à versão base do Catálogo.
  return publish('0.1.0');
}

let ok = false;
try {
  ok = await steps();
} catch (error) {
  log(String(error instanceof Error ? error.message : error));
}

log(ok ? `OK — os roteiros de banco-do-app (${PART}) passaram no stack real` : 'FALHOU');
process.exit(ok ? 0 : 1);
