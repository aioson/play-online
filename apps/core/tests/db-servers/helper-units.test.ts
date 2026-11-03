import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { HELPER_OPS } from '../../src/db-servers/helper-client.js';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-12, AC-bgr-23, AC-bgr-24)
// — the units install.sh generates for the root helper: one socket per
// operation, private to the service user, one connection at a time; one
// oneshot root instance whose command is fixed in the unit; the script copied
// out of the service user's tree as root:root 0755; re-running the installer
// rewrites them and touches no installed server. uninstall.sh removes them
// and keeps the servers and their data.

const REPO = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const install = readFileSync(join(REPO, 'scripts', 'install.sh'), 'utf8');
const uninstall = readFileSync(join(REPO, 'scripts', 'uninstall.sh'), 'utf8');

function unit(kind: 'socket' | 'service', op: string): string {
  const fn = `db_helper_unit_${kind}`;
  const body = install.slice(install.indexOf(`${fn}() {`), install.indexOf('\n}\n', install.indexOf(`${fn}() {`)) + 2);
  const run = spawnSync('bash', ['-c', `${body}\nSRC=/opt/aioson/play-online-src USER_NAME=aioson DB_HELPER=/usr/local/lib/aioson/aioson-db-helper; ${fn} "$1"`, 'unit', op], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr);
  return run.stdout;
}

describe('the helper units', () => {
  it.each(['postgresql-install', 'redis-queue-purge', 'mariadb-logs'])('%s: a socket private to the service user, one connection at a time', (op) => {
    const socket = unit('socket', op);
    expect(socket).toMatch(new RegExp(`^ListenStream=/run/aioson/db-helper/${op}\\.sock$`, 'm'));
    expect(socket).toMatch(/^SocketUser=aioson$/m);
    expect(socket).toMatch(/^SocketGroup=aioson$/m);
    expect(socket).toMatch(/^SocketMode=0600$/m);
    expect(socket).toMatch(/^Accept=yes$/m);
    expect(socket).toMatch(/^MaxConnections=1$/m);
    // AC-bgr-23: a stopped socket leaves no file, so the panel asks for install.sh instead of offering "Instalar"
    expect(socket).toMatch(/^RemoveOnStop=yes$/m);
    expect(socket).toMatch(/^WantedBy=sockets\.target$/m);
  });

  it.each(['postgresql-install', 'mysql-remove', 'redis-cache-restart'])('%s: the root instance runs one fixed command, nothing from the caller', (op) => {
    const service = unit('service', op);
    expect(service.match(/^ExecStart=.*$/gm)).toEqual([`ExecStart=/usr/local/lib/aioson/aioson-db-helper ${op}`]);
    expect(service).toMatch(/^Type=oneshot$/m);
    expect(service).toMatch(/^StandardInput=socket$/m);
    expect(service).toMatch(/^TimeoutStartSec=15min$/m);
    expect(service).not.toMatch(/%[iI]/);
    expect(service).not.toMatch(/^User=/m);
  });

  it('the installer copies the script as root:root 0755 out of the source tree and generates the 21 units from its own list', () => {
    const fn = install.slice(install.indexOf('install_db_helper() {'), install.indexOf('\n}\n', install.indexOf('install_db_helper() {')));
    expect(fn).toContain('install -m 0755 -o root -g root "$SRC/scripts/db-helper/aioson-db-helper.sh" "$DB_HELPER"');
    expect(install).toMatch(/^readonly DB_HELPER=\/usr\/local\/lib\/aioson\/aioson-db-helper$/m);
    expect(fn).toContain('done < <("$DB_HELPER" --list)');
    expect(fn).toContain("printf 'PANEL_ENGINE=%s\\nSERVICE_USER=%s\\n'");
    expect(fn).toContain('chown root:root /etc/aioson/play-online.conf');
    expect(fn).toContain("d /run/aioson/db-helper 0750 root %s -");
    expect(HELPER_OPS).toHaveLength(21);
  });

  it('AC-bgr-24: re-running the installer restarts the sockets and removes nothing', () => {
    const fn = install.slice(install.indexOf('install_db_helper() {'), install.indexOf('\n}\n', install.indexOf('install_db_helper() {')));
    expect(fn).toContain('systemctl restart "aioson-db-${op}.socket"');
    expect(fn).not.toMatch(/apt-get|rm -rf|DROP|purge/);
    expect(install).toMatch(/^install_auth_restart_units\ninstall_db_helper$/m);
  });

  it('the uninstaller removes the sockets, units, script and configuration, and keeps the servers and their data', () => {
    expect(uninstall).toContain('for socket in /etc/systemd/system/aioson-db-*.socket; do');
    expect(uninstall).toContain('rm -f "$socket" "/etc/systemd/system/${unit%.socket}@.service"');
    expect(uninstall).toContain('rm -f /usr/local/lib/aioson/aioson-db-helper /etc/aioson/play-online.conf /etc/tmpfiles.d/aioson-db-helper.conf');
    expect(uninstall).toContain('kept: database servers installed from the panel and their data');
    const block = uninstall.slice(uninstall.indexOf('bancos-gerenciados (CAP-bgr-servidores)'), uninstall.indexOf('kept: database servers'));
    expect(block).not.toMatch(/apt-get|postgresql|redis-server|\/var\/lib/);
  });
});
