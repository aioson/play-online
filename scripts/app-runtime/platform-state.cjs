'use strict';

// Read-only platform environment and database admission snapshot contracts.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { RuntimeError, appIdentity } = require('./protocol.cjs');
const CLEAN_ENV = { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8' };

function safePlatformEnvironment(values) {
  const denied = new Set(['PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'BASH_ENV', 'ENV', 'CDPATH', 'IFS', 'SHELLOPTS', 'BASHOPTS', 'GCONV_PATH', 'LOCPATH', 'GLIBC_TUNABLES', 'OPENSSL_CONF', 'OPENSSL_MODULES', 'PYTHONPATH', 'PYTHONSTARTUP', 'RUBYOPT', 'RUBYLIB', 'PERL5LIB', 'PERL5OPT']);
  return Object.fromEntries(Object.entries(values).filter(([key]) => {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return false;
    const name = key.toUpperCase();
    return !denied.has(name) && !/^(?:LD_|DYLD_|GIT_|PM2_|PNPM_|NPM_CONFIG_|COREPACK_|XDG_)/.test(name) && (!name.startsWith('NODE_') || name === 'NODE_ENV');
  }));
}

function parseEnv(body) {
  const values = {};
  for (const line of body.split('\n')) {
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(line.trim());
    if (!match) continue;
    const raw = match[2].trimStart();
    let value = '';
    if (raw.startsWith('"')) {
      let closed = false;
      for (let index = 1; index < raw.length; index++) {
        const char = raw[index];
        if (char === '"') { closed = true; break; }
        if (char === '\\' && index + 1 < raw.length) {
          const next = raw[++index];
          value += ({ n: '\n', r: '\r', t: '\t' })[next] ?? next;
        } else value += char;
      }
      if (!closed) continue;
    } else if (raw.startsWith("'")) {
      const end = raw.indexOf("'", 1); if (end < 0) continue;
      value = raw.slice(1, end);
    } else {
      let at = -1;
      for (let index = 0; index < raw.length; index++) if (raw[index] === '#' && (index === 0 || raw[index - 1] !== '\\')) { at = index; break; }
      value = (at < 0 ? raw : raw.slice(0, at)).trimEnd();
    }
    values[match[1]] = value;
  }
  return values;
}

function serializeEnvironment(values) {
  const quote = (value) => value === '' ? '""' : /[\s="'#\\$`]/.test(value) ? '"' + value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"' : value;
  return Object.entries(values).map(([key, value]) => `${key}=${quote(value)}`).join('\n') + '\n';
}

function databaseClient(root) {
  const file = fs.openSync(path.join(root, '.env'), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  let url;
  try {
    const stat = fs.fstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024) throw new RuntimeError('unsafe_platform_environment');
    url = new URL(parseEnv(fs.readFileSync(file, 'utf8')).DATABASE_URL);
  }
  finally { fs.closeSync(file); }
  const postgres = ['postgres:', 'postgresql:'].includes(url.protocol);
  if (!postgres && !['mysql:', 'mysql2:'].includes(url.protocol)) throw new RuntimeError('unsupported_database');
  const env = { ...CLEAN_ENV, ...(postgres ? { PGPASSWORD: decodeURIComponent(url.password) } : { MYSQL_PWD: decodeURIComponent(url.password) }) };
  const args = postgres
    ? ['--no-psqlrc', '--no-align', '--tuples-only', '--set', 'ON_ERROR_STOP=1', '--host', url.hostname, '--port', url.port || '5432', '--username', decodeURIComponent(url.username), '--dbname', decodeURIComponent(url.pathname.slice(1))]
    : ['--protocol=TCP', '--batch', '--raw', '--skip-column-names', '--host', url.hostname, '--port', url.port || '3306', '--user', decodeURIComponent(url.username), '--database', decodeURIComponent(url.pathname.slice(1))];
  return {
    postgres,
    query(sql) {
      try { return execFileSync(postgres ? '/usr/bin/psql' : '/usr/bin/mariadb', [...args, postgres ? '--command' : '--execute', sql], { env, encoding: 'utf8', timeout: 15000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
      catch { throw new RuntimeError('database_snapshot_unavailable'); }
    },
  };
}

function assertDatabaseIdentity(root, appId, slug) {
  appIdentity(appId, slug);
  const db = databaseClient(root);
  const json = db.postgres ? 'json_build_object' : 'JSON_OBJECT';
  const id = db.postgres ? 'CAST(id AS TEXT)' : 'CAST(id AS CHAR)';
  const value = db.query(`SELECT ${json}('appId',${id},'slug',slug,'installDir',install_dir) FROM apps WHERE id=${appId};`);
  let row;
  try { row = JSON.parse(value); } catch { throw new RuntimeError('unknown_app'); }
  if (!row || typeof row !== 'object' || Array.isArray(row) || row.appId !== appId || row.slug !== slug || row.installDir !== path.join(root, 'apps', slug)) throw new RuntimeError('unknown_app');
}

function readDatabaseSnapshot(root) {
  const db = databaseClient(root);
  const json = db.postgres ? 'json_build_object' : 'JSON_OBJECT';
  const id = db.postgres ? 'CAST(a.id AS TEXT)' : 'CAST(a.id AS CHAR)';
  const apps = db.query(`SELECT ${json}('appId',${id},'slug',a.slug,'status',a.status,'version',a.version,'installDir',a.install_dir) FROM apps a ORDER BY a.id;`).split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const workers = db.query(`SELECT ${json}('appId',${db.postgres ? 'CAST(app_id AS TEXT)' : 'CAST(app_id AS CHAR)'},'name',name,'desired',desired_state,'state',state,'reason',state_reason) FROM background_workers ORDER BY app_id,declared_order;`).split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const ports = db.query(`SELECT ${json}('appId',${db.postgres ? 'CAST(app_id AS TEXT)' : 'CAST(app_id AS CHAR)'},'port',port) FROM app_ports ORDER BY app_id,port;`).split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const busy = Number(db.query("SELECT (SELECT COUNT(*) FROM apps WHERE status IN ('installing','uninstalling') OR version='pending') + (SELECT COUNT(*) FROM deploy_logs WHERE status='running') + (SELECT COUNT(*) FROM background_runs WHERE status='running') + (SELECT COUNT(*) FROM install_sessions WHERE step NOT IN ('done','cancelled','error'));"));
  let active;
  if (db.postgres) {
    const hidden = Number(db.query("SELECT COUNT(*) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND (backend_type='client backend' OR backend_type IS NULL) AND state IS NULL;"));
    if (!Number.isFinite(hidden) || hidden > 0) throw new RuntimeError('database_activity_visibility_required');
    active = Number(db.query("SELECT COUNT(*) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND backend_type='client backend' AND (state IS DISTINCT FROM 'idle' OR xact_start IS NOT NULL);"));
  }
  // MySQL keeps its event_scheduler thread (COMMAND=Daemon) listed forever;
  // MariaDB's background threads report USER='system user'. Neither is work.
  else active = Number(db.query("SELECT (SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE ID <> CONNECTION_ID() AND COMMAND NOT IN ('Sleep', 'Daemon') AND USER <> 'system user') +(SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE trx_mysql_thread_id <> CONNECTION_ID());"));
  if (!Number.isFinite(busy) || !Number.isFinite(active)) throw new RuntimeError('database_snapshot_unknown');
  return { apps: apps.map((app) => ({ ...app, workers: workers.filter((row) => row.appId === app.appId), ports: ports.filter((row) => row.appId === app.appId) })), busy: busy > 0 || active > 0, reasons: busy > 0 || active > 0 ? ['database_operation_in_progress'] : [] };
}

module.exports = { CLEAN_ENV, safePlatformEnvironment, parseEnv, serializeEnvironment, databaseClient, readDatabaseSnapshot, assertDatabaseIdentity };
