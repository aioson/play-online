#!/usr/bin/env node
// RG-migrate (gateway-ia-central) — as migrations do diretório de tenants
// APLICAM num banco limpo, e o esquema que elas deixam é o que o código lê.
//
// Sobe um MariaDB descartável (a mesma imagem do `hosting-db`), roda
// `prisma migrate deploy` do zero e confere no banco: as três migrations da
// oferta de IA terminadas, a tabela `ai_used_proofs` e as colunas e o índice
// único (instalação, app) de `app_ai_credentials`. Com
// `--aioson-com=<checkout>`, faz o mesmo com as migrations do aioson.com num
// MySQL 8.4 descartável e confere `play_ai_gateway_links`.
//
// Pré-requisito: Docker. Não usa a bancada `docker/hosting`: um banco que
// alguém migrou ontem não prova que a migration aplica do zero.

import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HOSTING_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const IS_WINDOWS = process.platform === 'win32';
const PASSWORD = 'harness-migrate-pw';
const DATABASE = 'harness_migrate';
const started = [];
const temporaryFiles = [];

const aiosonComArg = process.argv.find((arg) => arg.startsWith('--aioson-com='));
const AIOSON_COM_DIR = aiosonComArg ? aiosonComArg.slice('--aioson-com='.length) : null;

const log = (message) => process.stdout.write(`harness-migrate-fresh (hosting): ${message}\n`);
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const docker = (args, options = {}) => spawnSync('docker', args, { encoding: 'utf8', ...options });

function startDatabase(kind, image) {
  const name = `aioson-harness-${kind}-${process.pid}`;
  const run = docker([
    'run', '-d', '--rm', '--name', name,
    '-e', `MARIADB_ROOT_PASSWORD=${PASSWORD}`, '-e', `MYSQL_ROOT_PASSWORD=${PASSWORD}`,
    '-e', `MARIADB_DATABASE=${DATABASE}`, '-e', `MYSQL_DATABASE=${DATABASE}`,
    '-p', '127.0.0.1::3306', image,
  ]);
  if (run.status !== 0) throw new Error(`could not start ${image}: ${run.stderr.trim()}`);
  started.push(name);
  const port = docker(['port', name, '3306/tcp']).stdout.trim().split('\n')[0]?.split(':').pop();
  if (!port) throw new Error(`no published port for ${name}`);
  return { name, port: Number(port), client: image.startsWith('mariadb') ? 'mariadb' : 'mysql' };
}

/** TCP, not the socket: the image's init server listens on the socket only and then restarts. */
function waitReady(db, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const probe = docker(['exec', db.name, db.client, '-h127.0.0.1', '-uroot', `-p${PASSWORD}`, '-e', 'select 1']);
    if (probe.status === 0) return;
    sleep(2000);
  }
  throw new Error(`${db.name} did not accept TCP connections in time`);
}

function query(db, sql) {
  const result = docker(['exec', db.name, db.client, '-h127.0.0.1', '-uroot', `-p${PASSWORD}`, '-N', '-B', '-e', sql, DATABASE]);
  if (result.status !== 0) throw new Error(`query failed: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function migrateDeploy(cwd, db) {
  const url = `mysql://root:${PASSWORD}@127.0.0.1:${db.port}/${DATABASE}`;
  log(`prisma migrate deploy in ${cwd}`);
  const result = spawnSync(IS_WINDOWS ? 'npx.cmd' : 'npx', ['prisma', 'migrate', 'deploy'], {
    cwd,
    stdio: 'inherit',
    shell: IS_WINDOWS,
    env: { ...process.env, DATABASE_URL: url },
  });
  if (result.status !== 0) throw new Error(`prisma migrate deploy failed in ${cwd}`);
}

function expectAll(label, checks) {
  const failed = checks.filter(([, ok]) => !ok).map(([name]) => name);
  if (failed.length > 0) throw new Error(`${label}: ${failed.join('; ')}`);
  log(`${label}: ${checks.map(([name]) => name).join(', ')}`);
}

const finished = (db, migration) =>
  query(db, `select count(*) from _prisma_migrations where migration_name = '${migration}' and finished_at is not null`) === '1';
const column = (db, table, name) =>
  query(db, `select count(*) from information_schema.columns where table_schema = '${DATABASE}' and table_name = '${table}' and column_name = '${name}'`) === '1';
const table = (db, name) =>
  query(db, `select count(*) from information_schema.tables where table_schema = '${DATABASE}' and table_name = '${name}'`) === '1';
const uniqueIndex = (db, tableName, indexName) =>
  query(db, `select count(distinct index_name) from information_schema.statistics where table_schema = '${DATABASE}' and table_name = '${tableName}' and index_name = '${indexName}' and non_unique = 0`) === '1';

function checkHosting() {
  const db = startDatabase('hosting-mariadb', 'mariadb:11');
  waitReady(db);
  migrateDeploy(HOSTING_DIR, db);
  expectAll('hosting', [
    ['202609090001_app_ai_service applied', finished(db, '202609090001_app_ai_service')],
    ['202609100001_ai_metering_control applied', finished(db, '202609100001_ai_metering_control')],
    ['202609100002_ai_public_claims applied', finished(db, '202609100002_ai_public_claims')],
    ['ai_used_proofs table', table(db, 'ai_used_proofs')],
    ['app_ai_credentials.installation_kind', column(db, 'app_ai_credentials', 'installation_kind')],
    ['app_ai_credentials.revoked_reason', column(db, 'app_ai_credentials', 'revoked_reason')],
    ['unique (installation, app)', uniqueIndex(db, 'app_ai_credentials', 'app_ai_credentials_installation_id_app_slug_key')],
    ['old unique (tenant, app) gone', !uniqueIndex(db, 'app_ai_credentials', 'app_ai_credentials_tenant_slug_app_slug_key')],
    ['ai_reservations.generation_bound_at', column(db, 'ai_reservations', 'generation_bound_at')],
    ['ai_account_apps.operator_suspended_at', column(db, 'ai_account_apps', 'operator_suspended_at')],
  ]);
}

/**
 * O histórico do aioson.com não aplica do zero (a `20260424000000_multi_whatsapp_instances`
 * altera uma tabela que nenhuma migration anterior cria — problema anterior a
 * esta feature). O que dá para provar sem ele: o banco no esquema de `HEAD`
 * (antes da feature, por `db push`), mais a migration desta feature aplicada
 * por SQL, fica idêntico ao `schema.prisma` atual — `migrate diff` vazio.
 */
function checkAiosonCom(dir) {
  const migration = 'prisma/migrations/20260910120000_play_ai_gateway_link/migration.sql';
  const db = startDatabase('aioson-com-mysql', 'mysql:8.4');
  waitReady(db);
  const url = `mysql://root:${PASSWORD}@127.0.0.1:${db.port}/${DATABASE}`;
  const run = (command, args, options = {}) => {
    const result = spawnSync(command, args, { cwd: dir, encoding: 'utf8', shell: IS_WINDOWS, env: { ...process.env, DATABASE_URL: url }, ...options });
    if (result.status !== 0) throw new Error(`${command} ${args.join(' ')}: ${(result.stderr || result.stdout).trim().slice(-400)}`);
    return result.stdout;
  };

  const headSchema = resolve(dir, 'node_modules/.harness-schema.head.prisma');
  const schemaText = run('git', ['show', 'HEAD:prisma/schema.prisma']);
  if (schemaText.includes('PlayAiGatewayLink')) throw new Error('HEAD already has PlayAiGatewayLink — nothing to compare');
  writeFileSync(headSchema, schemaText);
  temporaryFiles.push(headSchema);

  log('aioson-com: db push of the pre-feature schema (HEAD)');
  run(IS_WINDOWS ? 'npx.cmd' : 'npx', ['prisma', 'db', 'push', '--schema', headSchema, '--skip-generate', '--accept-data-loss']);
  log(`aioson-com: applying ${migration}`);
  const sql = readFileSync(resolve(dir, migration), 'utf8');
  const apply = spawnSync('docker', ['exec', '-i', db.name, db.client, '-h127.0.0.1', '-uroot', `-p${PASSWORD}`, DATABASE], {
    input: sql,
    encoding: 'utf8',
  });
  if (apply.status !== 0) throw new Error(`migration SQL failed: ${apply.stderr.trim()}`);

  const diff = spawnSync(
    IS_WINDOWS ? 'npx.cmd' : 'npx',
    ['prisma', 'migrate', 'diff', '--from-url', url, '--to-schema-datamodel', 'prisma/schema.prisma', '--exit-code'],
    { cwd: dir, encoding: 'utf8', shell: IS_WINDOWS },
  );
  expectAll('aioson-com', [
    ['play_ai_gateway_links table', table(db, 'play_ai_gateway_links')],
    ['database equals schema.prisma after the migration (migrate diff empty)', diff.status === 0],
  ]);
  if (diff.status !== 0) log(diff.stdout.trim().slice(0, 800));
}

function cleanup() {
  for (const name of started.splice(0)) docker(['rm', '-f', name], { stdio: 'ignore' });
  for (const file of temporaryFiles.splice(0)) rmSync(file, { force: true });
}
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});

let exitCode = 0;
try {
  if (docker(['version', '--format', '{{.Server.Version}}']).status !== 0) throw new Error('Docker is not answering');
  checkHosting();
  if (AIOSON_COM_DIR) checkAiosonCom(AIOSON_COM_DIR);
  log('OK');
} catch (error) {
  log(`FAILED — ${error instanceof Error ? error.message : String(error)}`);
  exitCode = 1;
} finally {
  cleanup();
}
process.exit(exitCode);
