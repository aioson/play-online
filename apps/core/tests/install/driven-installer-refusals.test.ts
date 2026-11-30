import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { installMarkSchema, installStatusSchema, readContractDocument } from '@aioson-play-online/shared';

import { IMAGES, SECRETS, newMachine, stepStates, type Machine } from './installer-harness.js';

// CAP-pdvb-driven-install (refusals: system, clean server, delivery code, another account) — the installer the Play desktop launches with
// `systemd-run` (contract §3), run for real against simulated system commands.
// Each expected value is the contract's: the six named steps, the §6 code of
// the step that failed, the §2 mark, and the §7 list of what never shows.

vi.setConfig({ testTimeout: 180_000 });

const ALL_DONE = { prepare: 'done', docker: 'done', download: 'done', protect: 'done', account: 'done', verify: 'done' };

function secretsIn(text: string): string[] {
  return Object.entries(SECRETS).filter(([, value]) => text.includes(value)).map(([name]) => name);
}

function assertNoSecretsAnywhere(machine: Machine) {
  const places = {
    log: existsSync(machine.paths.log) ? readFileSync(machine.paths.log, 'utf8') : '',
    status: existsSync(machine.paths.status) ? readFileSync(machine.paths.status, 'utf8') : '',
    mark: existsSync(join(machine.paths.etc, 'install.json')) ? readFileSync(join(machine.paths.etc, 'install.json'), 'utf8') : '',
    incomplete: existsSync(join(machine.paths.etc, 'install-incomplete.json')) ? readFileSync(join(machine.paths.etc, 'install-incomplete.json'), 'utf8') : '',
    argv: machine.calls(),
  };
  for (const [place, text] of Object.entries(places)) {
    expect(secretsIn(text), `a secret leaked into ${place}`).toEqual([]);
  }
}

describe('AC-pdvb-14 the system and clean-server checks', () => {
  async function refusedWith(prepare: (machine: Machine) => void) {
    const machine = await newMachine();
    prepare(machine);
    expect((await machine.run()).status).toBe(1);
    const status = machine.status();
    expect(status.state).toBe('failed');
    // Nothing installed and no secret applied.
    expect(machine.calls()).not.toMatch(/^apt-get\t/m);
    expect(machine.calls()).not.toMatch(/^docker\t/m);
    expect(machine.read('chpasswd.in')).toBe('');
    expect(existsSync(machine.paths.secrets)).toBe(false);
    return { machine, prepare: stepStates(status).prepare, log: readFileSync(machine.paths.log, 'utf8') };
  }

  it('an os-release outside the list is os_unsupported', async () => {
    const { prepare } = await refusedWith((m) => writeFileSync(join(m.dir, 'os-release'), 'ID=fedora\nVERSION_ID="41"\n'));
    expect(prepare).toBe('failed:os_unsupported');
  });

  it('a listed system in another version is os_unsupported', async () => {
    const { prepare } = await refusedWith((m) => writeFileSync(join(m.dir, 'os-release'), 'ID=ubuntu\nVERSION_ID="20.04"\nVERSION_CODENAME=focal\n'));
    expect(prepare).toBe('failed:os_unsupported');
  });

  it('an arm64 machine is arch_unsupported', async () => {
    const { prepare } = await refusedWith((m) => m.set('arch', 'aarch64\n'));
    expect(prepare).toBe('failed:arch_unsupported');
  });

  it('memory below min_memory_mb is memory_low', async () => {
    const { prepare, log } = await refusedWith((m) => writeFileSync(join(m.dir, 'meminfo'), 'MemTotal:        1000000 kB\n'));
    expect(prepare).toBe('failed:memory_low');
    expect(log).toMatch(/memory 976 MB, need 1900 MB/);
  });

  it('free disk below min_disk_free_mb is disk_low', async () => {
    const { prepare } = await refusedWith((m) => m.set('disk-free-mb', '9000'));
    expect(prepare).toBe('failed:disk_low');
  });

  it('a package, service, port, user or cron file outside the lists refuses the server', async () => {
    const { prepare, log } = await refusedWith((m) => {
      m.set('packages', `${m.read('packages')}nginx\nmariadb-server\n`);
      m.set('services', `${m.read('services')}nginx\n`);
      m.set('ports', `${m.read('ports')}tcp LISTEN 0 511 0.0.0.0:80 0.0.0.0:*\n`);
      writeFileSync(join(m.dir, 'passwd'), `${readFileSync(join(m.dir, 'passwd'), 'utf8')}deploy:x:1001:1001::/home/deploy:/bin/bash\n`);
      writeFileSync(join(m.dir, 'etc/cron.d/backup'), '0 3 * * * root /backup.sh\n');
    });
    expect(prepare).toBe('failed:unknown');
    expect(log).toContain('server not clean: packages=[mariadb-server nginx] services=[nginx] ports=[80] users=[deploy] cron=[backup]');
  });

  it('a kernel update of a base family is accepted, an unknown kernel family is not', async () => {
    // The measured base has the kernel the VPS was created with; unattended-upgrades
    // installs a newer ABI a few days later (found on the owner's Locaweb VPS).
    const accepted = await newMachine();
    accepted.set('packages', `${accepted.read('packages')}linux-image-6.8.0-151-generic\nlinux-headers-6.8.0-151\n`);
    expect((await accepted.run()).status).toBe(0);

    // `linux-headers-#-generic` and `linux-image-#-lowlatency` are families the base never had.
    const { prepare, log } = await refusedWith((m) => m.set('packages', `${m.read('packages')}linux-headers-6.8.0-151-generic\nlinux-image-6.8.0-151-lowlatency\n`));
    expect(prepare).toBe('failed:unknown');
    expect(log).toContain('server not clean: packages=[linux-headers-6.8.0-151-generic linux-image-6.8.0-151-lowlatency]');
  });

  it('loopback listeners and the hosting agents are accepted', async () => {
    const machine = await newMachine();
    machine.set('packages', `${machine.read('packages')}qemu-guest-agent\n`);
    machine.set('ports', `${machine.read('ports')}tcp LISTEN 0 4096 127.0.0.1:631 0.0.0.0:*\ntcp LISTEN 0 4096 [::1]:631 [::]:*\n`);
    expect((await machine.run()).status).toBe(0);
  });
});

describe('AC-pdvb-13 the delivery code', () => {
  it('a missing code stops at prepare with provision_token_invalid before installing anything', async () => {
    const machine = await newMachine();
    machine.writeSecrets([
      'PROVISION_TOKEN=',
      `PLAY_RESERVE_PASSWORD=${SECRETS.password}`,
      `PLAY_API_CREDENTIAL=${SECRETS.credential}`,
      `PLAY_PUBLIC_KEY=${SECRETS.key}`,
    ]);
    expect((await machine.run()).status).toBe(1);
    expect(stepStates(machine.status()).prepare).toBe('failed:provision_token_invalid');
    expect(machine.calls()).not.toMatch(/^apt-get\t/m);
  });

  it('an expired code stops at account with provision_token_expired', async () => {
    const machine = await newMachine();
    machine.set('provision-code', '410');
    machine.set('provision-body', '{"ok":false,"reason":"token_expired"}');
    expect((await machine.run()).status).toBe(1);
    expect(stepStates(machine.status())).toMatchObject({ protect: 'done', account: 'failed:provision_token_expired', verify: 'pending' });
  });

  it.each([
    ['404', 'token_invalid', 'provision_token_invalid'],
    ['410', 'token_reused', 'provision_token_invalid'],
    ['502', 'aioson_com_unavailable', 'network_unreachable'],
    ['500', 'boom', 'unknown'],
  ])('a claim answered %s %s is %s', async (code, reason, expected) => {
    const machine = await newMachine();
    machine.set('provision-code', code);
    machine.set('provision-body', `{"ok":false,"reason":"${reason}"}`);
    await machine.run();
    expect(stepStates(machine.status()).account).toBe(`failed:${expected}`);
  });

  it('the panel starts with the first run off and only on the loopback', async () => {
    const machine = await newMachine();
    expect((await machine.run()).status).toBe(0);
    expect(machine.read('panel-env')).toMatch(/^PLAY_FIRSTRUN=off$/m);
    const panelRun = machine.calls().split('\n').find((line) => line.startsWith('docker\trun') && line.includes('--name aioson-panel'));
    expect(panelRun).toContain('--network host');
    expect(panelRun).toContain('-e HOSTNAME=127.0.0.1');
    expect(panelRun).toContain('-e PORT=3003');
  });
});

describe('AC-pdvb-17 a VPS whose mark is of another account', () => {
  it('refuses with installed_for_another_account and changes nothing', async () => {
    const machine = await newMachine();
    mkdirSync(machine.paths.etc, { recursive: true });
    const mark = '{"schema":1,"installation_id":"3f1c2b9e-7d4a-4c1e-9b2f-0a1b2c3d4e5f","owner_user_id":"usr_other","version":"1.4.0","installed_at":"2026-11-01T10:00:00Z","installed_by":"play-desktop"}\n';
    writeFileSync(join(machine.paths.etc, 'install.json'), mark);
    mkdirSync(machine.paths.ssh, { recursive: true });
    writeFileSync(join(machine.paths.ssh, 'authorized_keys'), 'ssh-ed25519 AAAAother aioson-play-desktop:vps-other\n');

    expect((await machine.run()).status).toBe(1);
    expect(stepStates(machine.status()).prepare).toBe('failed:installed_for_another_account');
    expect(readFileSync(join(machine.paths.etc, 'install.json'), 'utf8')).toBe(mark);
    expect(readFileSync(join(machine.paths.ssh, 'authorized_keys'), 'utf8')).toBe('ssh-ed25519 AAAAother aioson-play-desktop:vps-other\n');
    expect(machine.read('chpasswd.in')).toBe('');
    expect(machine.calls()).not.toMatch(/^(apt-get|docker|ufw|systemctl)\t/m);
    expect(existsSync(machine.paths.progress)).toBe(false);
  });
});
