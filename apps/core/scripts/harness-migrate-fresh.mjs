#!/usr/bin/env node
// RG-migrate — as migrations APLICAM num banco limpo, nos dois providers.
//
// O critério anterior lia os três `migration.sql` do disco e casava regex, e a
// própria descrição admitia que a aplicação ao vivo tinha sido feita à mão e
// ficava fora do comando: um contrato que não conseguia falhar naquilo que
// dizia checar. Este script sobe um MariaDB e um Postgres descartáveis, roda
// `prisma migrate deploy` do zero até 0024 nos dois, confere no
// `_prisma_migrations` que a 0024 terminou, e só então sai 0.
//
// A forma da DDL continua sendo do portão estático `SG-migration-triplet`, que
// custa milissegundos. Este aqui prova a outra metade: que ela roda.
//
// Pré-requisito: Docker. Não usa o `docker/dev-vps`: bancos descartáveis não
// podem depender do estado de um ambiente que alguém pode ter provisionado
// ontem, e o MariaDB do VPS simulado nem porta publicada tem.

import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const IS_WINDOWS = process.platform === 'win32';

/** A migration que esta feature acrescentou. É por ela que o critério existe. */
const EXPECTED_MIGRATION = '0024_installation_workspace_link';

/**
 * As migrations de features seguintes que um contrato pede conferidas além da
 * 0024, por `--expect=<nome>` (banco-do-app: `--expect=0026_app_databases`).
 * Sem a flag, o script é o de antes — os contratos que já o chamam não mudam.
 */
const EXTRA_MIGRATIONS = process.argv
  .filter((arg) => arg.startsWith('--expect='))
  .map((arg) => arg.slice('--expect='.length))
  .filter((name) => /^[0-9A-Za-z_]+$/.test(name));

const PASSWORD = 'harness-migrate-pw';
const DATABASE = 'play_online_harness';
const started = [];

function log(message) {
  process.stdout.write(`harness-migrate-fresh: ${message}\n`);
}

/** Pausa síncrona — o resto do script é `spawnSync` e não há loop de eventos. */
function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function docker(args, options = {}) {
  return spawnSync('docker', args, { encoding: 'utf8', ...options });
}

function requireDocker() {
  const probe = docker(['version', '--format', '{{.Server.Version}}']);
  if (probe.status !== 0) {
    log('Docker não respondeu. Este critério aplica migrations em bancos de verdade;');
    log('suba o Docker Desktop e rode de novo.');
    process.exit(1);
  }
  log(`Docker ${probe.stdout.trim()}`);
}

/** Sobe um container descartável e devolve o nome e a porta que o host alcança. */
function startDatabase({ kind, image, env, containerPort }) {
  const name = `aioson-harness-${kind}-${process.pid}`;
  const args = ['run', '-d', '--rm', '--name', name];
  for (const [key, value] of Object.entries(env)) args.push('-e', `${key}=${value}`);
  args.push('-p', `127.0.0.1::${containerPort}`, image);

  log(`subindo ${image} como ${name}…`);
  const run = docker(args);
  if (run.status !== 0) {
    log(`falhou ao subir ${image}: ${run.stderr.trim()}`);
    return null;
  }
  started.push(name);

  const port = docker(['port', name, `${containerPort}/tcp`]);
  const mapped = port.stdout.trim().split('\n')[0]?.split(':').pop();
  if (!mapped) {
    log(`não consegui descobrir a porta publicada de ${name}`);
    return null;
  }
  return { name, port: Number(mapped) };
}

/**
 * Espera o servidor aceitar conexão **por TCP**. Devolve false no prazo.
 *
 * A sonda tem de ser TCP, não socket unix: as duas imagens sobem um servidor
 * temporário durante o `initdb`/init do MariaDB — sem rede, só socket — e o
 * derrubam depois para subir o de verdade. `pg_isready` e `mariadb-admin ping`
 * pelo socket passam nesse servidor efêmero, o script segue, e o
 * `prisma migrate deploy` do host bate numa porta que ainda não existe. Foi
 * assim que este critério ficou intermitente: verde na primeira rodada,
 * vermelho na segunda, sem nada ter mudado.
 */
function waitReady(container, probeArgs, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const probe = docker(['exec', container.name, ...probeArgs]);
    if (probe.status === 0) return true;
    sleep(2000);
  }
  return false;
}

/** Roda um script do pacote `core` com o DATABASE_URL apontado para o descartável. */
function deploy(script, databaseUrl) {
  log(`${script} → ${databaseUrl.replace(PASSWORD, '***')}`);
  const result = spawnSync(
    IS_WINDOWS ? 'pnpm.cmd' : 'pnpm',
    ['--filter', '@aioson-play-online/core', 'run', script],
    {
      cwd: REPO_ROOT,
      stdio: 'inherit',
      shell: IS_WINDOWS,
      env: { ...process.env, DATABASE_URL: databaseUrl },
    },
  );
  return result.status === 0;
}

/** Uma consulta escalar dentro do container, para não depender de client no host. */
function scalar(container, args) {
  const result = docker(['exec', container.name, ...args]);
  if (result.status !== 0) {
    log(`consulta falhou: ${result.stderr.trim()}`);
    return null;
  }
  return result.stdout.trim();
}

function checkMysql(container) {
  const query = (sql) =>
    scalar(container, [
      'mariadb',
      '-uroot',
      `-p${PASSWORD}`,
      '-N',
      '-B',
      '-e',
      sql,
      DATABASE,
    ]);

  const applied = query(
    `select count(*) from _prisma_migrations where migration_name = '${EXPECTED_MIGRATION}' and finished_at is not null`,
  );
  const projectId = query(
    `select count(*) from information_schema.columns where table_schema = '${DATABASE}' and table_name = 'installations' and column_name = 'project_id'`,
  );
  // RULE-lpw-07 — vincular o workspace não apaga a identificação da máquina.
  const hostname = query(
    `select count(*) from information_schema.columns where table_schema = '${DATABASE}' and table_name = 'installations' and column_name = 'vps_hostname'`,
  );
  const extra = EXTRA_MIGRATIONS.map((name) => ({
    name,
    applied: query(`select count(*) from _prisma_migrations where migration_name = '${name}' and finished_at is not null`),
  }));
  return { applied, projectId, hostname, extra };
}

function checkPostgres(container) {
  const query = (sql) =>
    scalar(container, ['psql', '-U', 'play', '-d', DATABASE, '-tAc', sql]);

  const applied = query(
    `select count(*) from _prisma_migrations where migration_name = '${EXPECTED_MIGRATION}' and finished_at is not null`,
  );
  const projectId = query(
    `select count(*) from information_schema.columns where table_name = 'installations' and column_name = 'project_id'`,
  );
  const hostname = query(
    `select count(*) from information_schema.columns where table_name = 'installations' and column_name = 'vps_hostname'`,
  );
  const extra = EXTRA_MIGRATIONS.map((name) => ({
    name,
    applied: query(`select count(*) from _prisma_migrations where migration_name = '${name}' and finished_at is not null`),
  }));
  return { applied, projectId, hostname, extra };
}

function report(provider, checks) {
  const problems = [];
  if (checks.applied !== '1') problems.push(`${EXPECTED_MIGRATION} não consta aplicada`);
  if (checks.projectId !== '1') problems.push('installations.project_id ausente');
  if (checks.hostname !== '1') problems.push('installations.vps_hostname sumiu (RULE-lpw-07)');
  for (const extra of checks.extra) {
    if (extra.applied !== '1') problems.push(`${extra.name} não consta aplicada`);
  }

  if (problems.length > 0) {
    log(`${provider}: ${problems.join('; ')}`);
    return false;
  }
  const extras = checks.extra.map((extra) => `, ${extra.name} aplicada`).join('');
  log(`${provider}: 0024 aplicada, project_id presente, vps_hostname intacto${extras}`);
  return true;
}

function cleanup() {
  for (const name of started.splice(0)) {
    docker(['rm', '-f', name], { stdio: 'ignore' });
  }
}

process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});

requireDocker();

let ok = false;
try {
  const mysql = startDatabase({
    kind: 'migrate-mysql',
    image: 'mariadb:11',
    containerPort: 3306,
    env: { MARIADB_ROOT_PASSWORD: PASSWORD, MARIADB_DATABASE: DATABASE },
  });
  const postgres = startDatabase({
    kind: 'migrate-postgres',
    image: 'postgres:16',
    containerPort: 5432,
    env: { POSTGRES_PASSWORD: PASSWORD, POSTGRES_USER: 'play', POSTGRES_DB: DATABASE },
  });
  if (!mysql || !postgres) throw new Error('containers descartáveis não subiram');

  if (
    !waitReady(mysql, [
      'mariadb-admin',
      'ping',
      '-h',
      '127.0.0.1',
      '-P',
      '3306',
      '-uroot',
      `-p${PASSWORD}`,
      '--silent',
    ])
  ) {
    throw new Error('MariaDB não ficou pronto');
  }
  if (
    !waitReady(postgres, ['pg_isready', '-h', '127.0.0.1', '-p', '5432', '-U', 'play', '-d', DATABASE])
  ) {
    throw new Error('Postgres não ficou pronto');
  }
  log('os dois bancos responderam por TCP; aplicando as migrations do zero');

  const mysqlApplied = deploy(
    'prisma:migrate:deploy:mysql',
    `mysql://root:${PASSWORD}@127.0.0.1:${mysql.port}/${DATABASE}`,
  );
  log(`mysql deploy: ${mysqlApplied ? 'ok' : 'falhou'}`);
  const postgresApplied = deploy(
    'prisma:migrate:deploy:postgres',
    `postgresql://play:${PASSWORD}@127.0.0.1:${postgres.port}/${DATABASE}?schema=public`,
  );
  log(`postgres deploy: ${postgresApplied ? 'ok' : 'falhou'}`);

  // Sair 0 exige as duas: um provider verde e o outro vermelho é o caso que o
  // contrato anterior deixava passar.
  ok =
    mysqlApplied &&
    postgresApplied &&
    report('mysql', checkMysql(mysql)) &&
    report('postgres', checkPostgres(postgres));
} catch (error) {
  log(String(error instanceof Error ? error.message : error));
} finally {
  cleanup();
}

log(ok ? 'OK — migrations aplicam nos dois providers' : 'FALHOU');
process.exit(ok ? 0 : 1);
