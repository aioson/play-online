import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { newMachine } from './installer-harness.js';

// CAP-pdvb-hardening (AC-pdvb-18) — the step "Protegendo o servidor", called
// one function at a time from the assembled installer: the firewall lets in
// 22, 80 and 443 only; failed passwords ban the source for a limited time and
// nothing else counts; security updates are on; a VPS below the threshold gets
// swap; and a protection that does not come up fails with firewall_failed.

vi.setConfig({ testTimeout: 180_000 });

function ufwCalls(calls: string): string[] {
  return calls.split('\n').filter((line) => line.startsWith('ufw\t')).map((line) => line.slice(4));
}

describe('AC-pdvb-18 the protect step', () => {
  it('opens 22, 80 and 443 only, after denying every other incoming', async () => {
    const machine = await newMachine();
    const run = await machine.call('dk_step_protect');
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(ufwCalls(machine.calls())).toEqual([
      '--force reset',
      'default deny incoming',
      'default allow outgoing',
      'allow 22/tcp',
      'allow 80/tcp',
      'allow 443/tcp',
      '--force enable',
    ]);
    expect(machine.calls()).toMatch(/apt-get\t-y -q -o DPkg::Lock::Timeout=0 install --no-install-recommends ufw fail2ban python3-systemd unattended-upgrades/);
  });

  it('bans failed passwords for a limited time and counts nothing but failures', async () => {
    const machine = await newMachine();
    expect((await machine.call('dk_step_protect')).status).toBe(0);
    const jail = readFileSync(join(machine.paths.sysroot, 'etc/fail2ban/jail.d/aioson-play-online.conf'), 'utf8');
    expect(jail).toBe('[sshd]\nenabled = true\nbackend = systemd\nmode = normal\nmaxretry = 5\nfindtime = 10m\nbantime = 15m\n');
    // `bantime` is finite (no -1) and there is no recidive jail: the ban lifts.
    expect(jail).not.toMatch(/bantime = -1|recidive|aggressive/);
    expect(machine.calls()).toMatch(/systemctl\trestart fail2ban/);
  });

  it('turns automatic security updates on', async () => {
    const machine = await newMachine();
    expect((await machine.call('dk_step_protect')).status).toBe(0);
    expect(readFileSync(join(machine.paths.sysroot, 'etc/apt/apt.conf.d/20auto-upgrades'), 'utf8'))
      .toBe('APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n');
  });

  it('gives a VPS below the swap threshold a 2 GB swap file kept across reboots', async () => {
    const machine = await newMachine();
    writeFileSync(join(machine.dir, 'meminfo'), 'MemTotal:        1990000 kB\n');
    expect((await machine.call('dk_ensure_swap')).status).toBe(0);
    const calls = machine.calls();
    expect(calls).toMatch(/fallocate\t-l 2G .*\/sysroot\/swapfile/);
    expect(calls).toMatch(/mkswap\t.*\/sysroot\/swapfile/);
    expect(calls).toMatch(/swapon\t.*\/sysroot\/swapfile/);
    expect(readFileSync(join(machine.paths.sysroot, 'etc/fstab'), 'utf8')).toMatch(/\/sysroot\/swapfile none swap sw 0 0\n$/);
    expect(machine.modeOf(join(machine.paths.sysroot, 'swapfile'))).toBe('600');
  });

  it('leaves a VPS above the threshold, or one that already has swap, alone', async () => {
    const above = await newMachine();
    expect((await above.call('dk_ensure_swap')).status).toBe(0);
    expect(above.calls()).not.toMatch(/fallocate|mkswap/);

    const withSwap = await newMachine();
    writeFileSync(join(withSwap.dir, 'meminfo'), 'MemTotal:        1990000 kB\n');
    withSwap.set('swap', '/swap.img file 1G 0B -2\n');
    expect((await withSwap.call('dk_ensure_swap')).status).toBe(0);
    expect(withSwap.calls()).not.toMatch(/fallocate|mkswap/);
    expect(existsSync(join(withSwap.paths.sysroot, 'etc/fstab'))).toBe(false);
  });

  it('a firewall that does not enable fails the step with firewall_failed', async () => {
    const machine = await newMachine();
    machine.set('fail', 'ufw\n');
    const run = await machine.call('DK_STATUS_FILE=' + JSON.stringify(machine.paths.status.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_m, d: string) => `/${d.toLowerCase()}`)) + '; DK_RUN_ID=r; DK_STARTED_AT=t; DK_CURRENT=3; dk_step_protect');
    expect(run.status).toBe(1);
    const status = JSON.parse(readFileSync(machine.paths.status, 'utf8'));
    expect(status.steps[3]).toMatchObject({ id: 'protect', state: 'failed', reason_code: 'firewall_failed' });
  });
});
