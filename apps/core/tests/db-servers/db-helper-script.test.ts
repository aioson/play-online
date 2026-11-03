import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { HELPER_OPS } from '../../src/db-servers/helper-client.js';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-09, RULE-bgr-10,
// RULE-bgr-12, BR-bgr-04, AC-bgr-23) — the root helper's contract, read from
// the script itself: the fixed operations (the same list as the core's), the
// refusals of the panel's engine, 127.0.0.1 only, `user default off`, the apt
// lock of 300 s with its waiting step, and nothing read from the connection.

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const SCRIPT = join(REPO, 'scripts', 'db-helper', 'aioson-db-helper.sh');
const source = readFileSync(SCRIPT, 'utf8');

function fn(name: string): string {
  const start = source.indexOf(`${name}() {`);
  if (start < 0) throw new Error(`no function ${name}`);
  return source.slice(start, source.indexOf('\n}\n', start) + 2);
}

describe('the helper script', () => {
  it('lists the same 21 operations as the core', () => {
    const listed = spawnSync('bash', [SCRIPT, '--list'], { encoding: 'utf8' });
    expect(listed.status).toBe(0);
    expect(listed.stdout.trim().split('\n')).toEqual([...HELPER_OPS]);
    expect(HELPER_OPS).toHaveLength(21);
  });

  it('refuses any other operation before touching anything', () => {
    const run = spawnSync('bash', [SCRIPT, 'postgresql-install; rm -rf /'], { encoding: 'utf8' });
    expect(run.status).toBe(2);
    expect(run.stderr).toContain('unknown operation');
  });

  it('never reads the connection: the operation is its only input', () => {
    expect(source).not.toMatch(/\bread\s+-r?\s*\w+\s*$/m);
    expect(source).not.toMatch(/<&0|\/dev\/stdin|\bcat\s*$/m);
  });

  it('RULE-bgr-10: the panel engine is never stopped, removed or purged', () => {
    for (const name of ['postgresql_install', 'postgresql_restart', 'postgresql_stop_and_remove', 'postgresql_purge']) {
      expect(fn(name), name).toContain('refuse_panel_engine postgresql');
    }
    for (const name of ['mysql_install', 'mysql_restart', 'mysql_stop_and_remove']) {
      expect(fn(name), name).toContain('refuse_mysql_beside_panel');
    }
    expect(fn('refuse_mysql_beside_panel')).toMatch(/PANEL_ENGINE" == "mariadb" \|\| "\$PANEL_ENGINE" == "mysql"/);
    expect(source).not.toMatch(/mariadb-(install|restart|remove|purge)/);
  });

  it('BR-bgr-04: apt waits up to 300 s for its lock, says so, and resumes an interrupted dpkg first', () => {
    expect(source).toMatch(/^readonly APT_LOCK_TIMEOUT=300$/m);
    expect(fn('apt_run')).toContain('DPkg::Lock::Timeout=${APT_LOCK_TIMEOUT}');
    expect(fn('apt_run')).toContain("emit apt_wait");
    expect(fn('apt_run')).toMatch(/Waiting for cache lock/);
    expect(fn('apt_install')).toMatch(/dpkg --configure -a/);
  });

  it('RULE-bgr-09: Redis listens on 127.0.0.1 with the default user off, cache without persistence, queue with AOF', () => {
    const config = fn('redis_write_config');
    expect(config).toContain("printf 'bind 127.0.0.1\\nprotected-mode yes\\nport %s\\n'");
    expect(config).toContain("databases 1\\nmaxmemory 256mb");
    expect(config).toContain("maxmemory-policy allkeys-lru\\nsave \"\"\\nappendonly no");
    expect(config).toContain("maxmemory-policy noeviction\\nsave \"\"\\nappendonly yes\\nappendfsync everysec");
    expect(config).toContain("printf 'user default off\\n'");
    expect(config).toContain('aclfile');
    // `&*` only from Redis 6.2 (Ubuntu 22.04 ships 6.0).
    expect(fn('redis_acl_rule')).toMatch(/6\.2/);
  });

  it('the admin credential and the status are written only under /run/aioson/db-helper, readable by the service group', () => {
    expect(source).toMatch(/^readonly STATE_DIR=\/run\/aioson\/db-helper$/m);
    expect(fn('write_admin')).toContain('chmod 0640');
    expect(fn('prepare_state')).toContain('install -d -m 0750 -o root -g "$SERVICE_USER" "$STATE_DIR"');
    expect(source).toMatch(/^umask 027$/m);
  });

  it('PostgreSQL gets an admin role with CREATEDB CREATEROLE; MySQL an admin on localhost and 127.0.0.1', () => {
    expect(fn('postgresql_install')).toMatch(/CREATE ROLE aioson_admin LOGIN CREATEDB CREATEROLE/);
    // AC-bgr-23: the package listens on localhost (127.0.0.1 and ::1); the Play's server on 127.0.0.1 alone
    expect(fn('postgresql_install')).toMatch(/listen_addresses = '127\.0\.0\.1'.*conf\.d\/aioson\.conf/s);
    expect(fn('mysql_install')).toMatch(/for host in localhost 127\.0\.0\.1/);
    expect(fn('mysql_package')).toMatch(/debian.*mariadb-server.*mysql-server/s);
  });

  it('removing keeps the data; only purge deletes it', () => {
    expect(fn('postgresql_stop_and_remove')).toContain('apt_run remove -y');
    for (const remove of ['postgresql_stop_and_remove', 'mysql_stop_and_remove', 'redis_stop_and_remove']) {
      expect(fn(remove)).not.toMatch(/rm -r|purge_dir/);
    }
    expect(fn('postgresql_purge')).toContain('purge_dir "/var/lib/postgresql/${version}"');
    expect(fn('mysql_purge')).toContain('purge_dir /var/lib/mysql');
    expect(fn('redis_purge')).toContain('purge_dir "/var/lib/redis/${inst}"');
  });

  it('purge empties a data folder that is a mount point instead of failing on it (the bench mounts /var/lib/mysql)', () => {
    expect(fn('purge_dir')).toContain('find "$dir" -mindepth 1 -delete');
    expect(fn('purge_dir')).toMatch(/rmdir "\$dir" 2>\/dev\/null \|\| true/);
  });
});
