import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { repairCommand } from '../../src/background/heartbeat.js';

// CAP-pv-heartbeat — the system side of the heartbeat: the two systemd units,
// the installer that puts them in place (AC-pv-01, AC-pv-02) and the
// uninstaller that takes them away first (AC-pv-48). The bench smoke proves
// them on a real systemd; this keeps the files from drifting away from it.

const REPO = join(import.meta.dirname, '..', '..', '..', '..');
const read = (...parts: string[]) => readFileSync(join(REPO, ...parts), 'utf8').replace(/\r\n/g, '\n');

const timer = read('scripts', 'systemd', 'aioson-play-online-heartbeat.timer');
const service = read('scripts', 'systemd', 'aioson-play-online-heartbeat.service');
const install = read('scripts', 'install.sh');
const uninstall = read('scripts', 'uninstall.sh');

/** `Key=value` directives of one `[Section]`, comments dropped. */
function directives(unit: string, section: string): Map<string, string> {
  const out = new Map<string, string>();
  let current = '';
  for (const raw of unit.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const header = /^\[(.+)\]$/.exec(line);
    if (header) {
      current = header[1]!;
      continue;
    }
    if (current !== section) continue;
    const eq = line.indexOf('=');
    if (eq > 0) out.set(line.slice(0, eq), line.slice(eq + 1));
  }
  return out;
}

/** Body of a top-level shell function, from its header to the closing `}` in column 0. */
function shellFunction(script: string, name: string): string {
  const start = script.indexOf(`\n${name}() {\n`);
  expect(start, `function ${name}`).toBeGreaterThan(-1);
  const end = script.indexOf('\n}\n', start + 1);
  return script.slice(start, end + 3);
}

/** Top-level lines after `# ---------- run ----------`. */
function runSection(script: string): string[] {
  const start = script.indexOf('# ---------- run ----------');
  expect(start, 'run section').toBeGreaterThan(-1);
  return script.slice(start).split('\n');
}

describe('heartbeat systemd units (AC-pv-01)', () => {
  it('AC-pv-01: the timer fires at second 0 of every minute, to the second, without replaying missed beats', () => {
    const t = directives(timer, 'Timer');
    expect(t.get('OnCalendar')).toBe('*-*-* *:*:00');
    expect(t.get('AccuracySec')).toBe('1s');
    expect(t.get('Persistent')).toBe('false');
    expect(t.get('Unit')).toBe('aioson-play-online-heartbeat.service');
    expect(directives(timer, 'Install').get('WantedBy')).toBe('timers.target');
  });

  it('AC-pv-01: the service is one beat — oneshot, under 50 s, `heartbeat --source system` as the Play user', () => {
    const s = directives(service, 'Service');
    expect(s.get('Type')).toBe('oneshot');
    expect(s.get('TimeoutStartSec')).toBe('50s');
    expect(s.get('ExecStart')).toBe(
      '/usr/bin/node /opt/aioson/play-online-src/apps/core/dist/cli/index.js heartbeat --source system',
    );
    expect(s.get('User')).toBe('aioson');
    expect(s.get('Group')).toBe('aioson');
    expect(s.get('EnvironmentFile')).toBe('/opt/aioson/play-online/.env');
    // Started by the timer only: an [Install] section would let `enable` wire
    // it to boot as a second caller.
    expect(service).not.toMatch(/^\[Install\]/m);
  });
});

describe('install.sh — install_heartbeat_timer (AC-pv-01, AC-pv-02)', () => {
  const fn = shellFunction(install, 'install_heartbeat_timer');

  it('AC-pv-01: copies both units, re-points paths and user, reloads, enables the timer and checks it is active', () => {
    expect(fn).toContain('install -m 0644 "$SRC/scripts/systemd/aioson-play-online-heartbeat.timer"');
    expect(fn).toContain('install -m 0644 "$SRC/scripts/systemd/aioson-play-online-heartbeat.service"');
    expect(fn).toContain('local systemd_root systemd_env systemd_exec');
    expect(fn).toContain('systemd_root="$(systemd_quote "$ROOT")"');
    expect(fn).toContain('systemd_env="$(systemd_quote "$ROOT/.env")"');
    expect(fn).toContain('systemd_exec="$(systemd_quote "$SRC/apps/core/dist/cli/index.js")"');
    expect(fn).toContain('s|^WorkingDirectory=/opt/aioson/play-online$|WorkingDirectory=$systemd_root|');
    expect(fn).toContain('s|^EnvironmentFile=/opt/aioson/play-online/\\\\.env$|EnvironmentFile=$systemd_env|');
    expect(fn).toContain('ExecStart=/usr/bin/node $systemd_exec heartbeat --source system');
    expect(fn).not.toContain('s|/opt/aioson/play-online|$ROOT|g');
    expect(fn).toContain('s|^User=aioson|User=$USER_NAME|');
    const reload = fn.indexOf('systemctl daemon-reload');
    const enable = fn.indexOf('systemctl enable --now aioson-play-online-heartbeat.timer');
    const active = fn.indexOf('systemctl is-active --quiet aioson-play-online-heartbeat.timer');
    expect(reload).toBeGreaterThan(-1);
    expect(enable).toBeGreaterThan(reload);
    expect(active).toBeGreaterThan(enable);
  });

  it('AC-pv-01: when systemd cannot schedule the timer the installer stops with the reason and the repair command', () => {
    for (const step of ['systemctl daemon-reload', 'systemctl enable --now', 'systemctl is-active --quiet']) {
      const at = fn.indexOf(step);
      const tail = fn.slice(at, fn.indexOf('\n', fn.indexOf('||', at)) + 1);
      expect(tail, step).toMatch(/\|\| fail "[^"]*\$\(heartbeat_repair_command\)"/);
    }
    const repair = shellFunction(install, 'heartbeat_repair_command');
    expect(repair).toContain('local cmd="sudo bash $install_script --repair-heartbeat"');
  });

  it('AC-pv-01: the repair command the installer prints is the one the Marca-passo screen shows', () => {
    expect(repairCommand({ rootDir: '/opt/aioson/play-online', srcDir: '/opt/aioson/play-online-src', user: 'aioson' })).toBe(
      'sudo bash /opt/aioson/play-online-src/scripts/install.sh --repair-heartbeat',
    );
    const repair = shellFunction(install, 'heartbeat_repair_command');
    // Same flags, same rule: only when they differ from the defaults.
    expect(repair).toContain("printf -v install_script '%q' \"$SRC/scripts/install.sh\"");
    expect(repair).toContain("printf -v cmd '%s --root %q' \"$cmd\" \"$ROOT\"");
    expect(repair).toContain("printf -v cmd '%s --src %q' \"$cmd\" \"$SRC\"");
    expect(repair).toContain("printf -v cmd '%s --user %q' \"$cmd\" \"$USER_NAME\"");
  });

  it('AC-pv-01: the main sequence installs the timer once the core is up', () => {
    const lines = runSection(install);
    const smoke = lines.indexOf('smoke');
    const heartbeat = lines.indexOf('install_heartbeat_timer');
    expect(lines.indexOf('enable_services')).toBeGreaterThan(-1);
    expect(heartbeat).toBe(smoke + 1);
    expect(lines.filter((l) => l === 'install_heartbeat_timer')).toHaveLength(1);
  });

  it('AC-pv-02: re-running does not duplicate the entry — units are overwritten in place, never appended', () => {
    // One fixed file name per unit under /etc/systemd/system and `enable` is
    // idempotent: a second run lands on the same two files and the same symlink.
    expect(fn).toContain('local timer="/etc/systemd/system/aioson-play-online-heartbeat.timer"');
    expect(fn).toContain('local service="/etc/systemd/system/aioson-play-online-heartbeat.service"');
    expect(fn).not.toMatch(/>>/);
    expect(fn).not.toMatch(/crontab/);
  });

  it('AC-pv-02: --repair-heartbeat runs only install_heartbeat_timer and exits before the full install', () => {
    expect(install).toMatch(/^ {4}--repair-heartbeat\) REPAIR_HEARTBEAT="1"; shift ;;$/m);
    expect(install).toMatch(/^#   --repair-heartbeat /m);
    const run = runSection(install).join('\n');
    const branch = run.indexOf('if [[ "$REPAIR_HEARTBEAT" == "1" ]]; then');
    expect(branch).toBeGreaterThan(-1);
    const body = run.slice(branch, run.indexOf('\nfi\n', branch));
    expect(body).toContain('  install_heartbeat_timer\n  exit 0');
    expect(branch).toBeLessThan(run.indexOf('\ncheck_port_conflicts\n'));
    expect(run.indexOf('need_root "$@"')).toBeLessThan(branch);
  });
});

describe('uninstall.sh — the heartbeat goes first (AC-pv-48)', () => {
  it('AC-pv-48: disables and removes the timer and the service before any other unit', () => {
    const heartbeatLoop = uninstall.indexOf(
      'for unit in aioson-play-online-heartbeat.timer aioson-play-online-heartbeat.service; do',
    );
    expect(heartbeatLoop).toBeGreaterThan(-1);
    expect(heartbeatLoop).toBeLessThan(uninstall.indexOf('# 1. Stop + disable services.'));
    const loop = uninstall.slice(heartbeatLoop, uninstall.indexOf('\ndone\n', heartbeatLoop));
    expect(loop).toContain('systemctl disable --now "$unit"');
    expect(loop).toContain('rm -f "/etc/systemd/system/$unit"');
    expect(uninstall.slice(heartbeatLoop)).toMatch(/^done\nsystemctl daemon-reload/m);
  });

  it('AC-pv-48: the confirmation text names both heartbeat units', () => {
    const confirm = uninstall.slice(uninstall.indexOf('echo "This will REMOVE:"'), uninstall.indexOf('Re-run with --yes'));
    expect(confirm).toContain('aioson-play-online-heartbeat.timer');
    expect(confirm).toContain('aioson-play-online-heartbeat.service');
  });
});
