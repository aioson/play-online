import { execFile } from 'node:child_process';

// bancos-gerenciados (CAP-bgr-servidores, RULE-bgr-12) — unprivileged reads of
// systemd, the same kind the Auth monitor does: `systemctl is-active` answers
// any user. Never a verb that acts; stopping or starting goes through the
// root helper. Where systemd is not there (a dev box), the state is unknown.

export type UnitState = 'active' | 'inactive' | 'failed' | 'activating' | 'unknown';

export type UnitReader = (unit: string) => Promise<UnitState>;

const UNIT = /^[A-Za-z0-9@._-]{1,96}$/;

export const systemctlIsActive: UnitReader = (unit) =>
  new Promise((resolve) => {
    if (!UNIT.test(unit)) return resolve('unknown');
    execFile('systemctl', ['is-active', unit], { timeout: 5_000 }, (err, stdout) => {
      const value = String(stdout).trim();
      if (value === 'active' || value === 'inactive' || value === 'failed' || value === 'activating') return resolve(value);
      resolve(err && (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'unknown' : value ? 'inactive' : 'unknown');
    });
  });

export type HelperRunReader = (op: string) => Promise<boolean | null>;

const OP = /^[a-z][a-z-]{1,40}$/;

/**
 * Whether an instance of the helper's template for `<op>` still runs
 * (`aioson-db-<op>@….service`, a oneshot that stays `activating` while it
 * works). `null` where systemd is not there. A read: `list-units` answers any
 * user.
 */
export const helperInstanceRunning: HelperRunReader = (op) =>
  new Promise((resolve) => {
    if (!OP.test(op)) return resolve(null);
    execFile('systemctl', ['list-units', '--no-legend', '--plain', '--state=activating,active,deactivating', `aioson-db-${op}@*.service`], { timeout: 5_000 }, (err, stdout) => {
      if (err) return resolve(null);
      resolve(String(stdout).trim().length > 0);
    });
  });
