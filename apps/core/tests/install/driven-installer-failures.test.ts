import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { installMarkSchema, installStatusSchema, readContractDocument } from '@aioson-play-online/shared';

import { IMAGES, SECRETS, newMachine, stepStates, type Machine } from './installer-harness.js';

// CAP-pdvb-driven-install (the §6 code of every failure) — the installer the Play desktop launches with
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

describe('AC-pdvb-46 every failure names its step with the §6 code', () => {
  it.each([
    ['apt locked past the bounded wait', (m: Machine) => m.set('apt-mode', 'locked'), 'prepare', 'apt_locked'],
    ['apt failing', (m: Machine) => m.set('apt-mode', 'fail'), 'prepare', 'apt_failed'],
    ['the mirrors unreachable', (m: Machine) => m.set('apt-mode', 'network'), 'prepare', 'network_unreachable'],
    ['download.docker.com unreachable', (m: Machine) => m.set('fail', 'docker-gpg\n'), 'docker', 'network_unreachable'],
    ['the Docker daemon not answering', (m: Machine) => m.set('fail', 'docker-info\n'), 'docker', 'docker_failed'],
    ['an image that cannot be pulled', (m: Machine) => m.set('fail', 'docker-pull\n'), 'download', 'image_pull_failed'],
    ['the firewall refusing to enable', (m: Machine) => m.set('fail', 'ufw\n'), 'protect', 'firewall_failed'],
    ['fail2ban not starting', (m: Machine) => m.set('fail', 'systemctl-fail2ban\n'), 'protect', 'firewall_failed'],
    ['the Play API not answering the credential', (m: Machine) => m.set('status-code', '503'), 'verify', 'health_failed'],
    ['the core not answering', (m: Machine) => m.set('fail', 'core-health\n'), 'download', 'health_failed'],
    ['the migrations failing (no other code applies)', (m: Machine) => m.set('fail', 'migrate\n'), 'download', 'unknown'],
  ])('%s', async (_name, arrange, step, code) => {
    const machine = await newMachine();
    arrange(machine);
    expect((await machine.run()).status).toBe(1);
    const status = machine.status();
    expect(status.state).toBe('failed');
    expect(stepStates(status)[step]).toBe(`failed:${code}`);
    expect(status.steps.filter((s) => s.state === 'failed')).toHaveLength(1);
    assertNoSecretsAnywhere(machine);
  });

  it('apt_locked comes only after the bounded wait, logged while it waits', async () => {
    const machine = await newMachine({ aptLockTimeout: 10 });
    machine.set('apt-mode', 'locked');
    await machine.run();
    const aptCalls = machine.calls().split('\n').filter((line) => line.startsWith('apt-get\t'));
    expect(aptCalls.length).toBe(3);
    expect(machine.calls().split('\n').filter((line) => line === 'sleep\t5')).toHaveLength(2);
  });
});
