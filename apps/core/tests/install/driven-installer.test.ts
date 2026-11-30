import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { installMarkSchema, installStatusSchema, readContractDocument } from '@aioson-play-online/shared';

import { IMAGES, SECRETS, newMachine, stepStates, type Machine } from './installer-harness.js';

// CAP-pdvb-driven-install — the installer the Play desktop launches with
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

describe('AC-pdvb-10 a driven install to succeeded', () => {
  it('passes the six named steps, writes the 0600 mark without secret and keeps the status file 0644', async () => {
    const machine = await newMachine();
    const run = await machine.run();
    expect(run.status, readFileSync(machine.paths.log, 'utf8')).toBe(0);

    const status = machine.status();
    expect(readContractDocument(installStatusSchema, status)).toMatchObject({ ok: true });
    expect(status.state).toBe('succeeded');
    expect(stepStates(status)).toEqual(ALL_DONE);
    expect(status.version).toBe('1.5.0');
    expect(machine.modeOf(machine.paths.status)).toBe('644');
    expect(machine.modeOf(machine.paths.log)).toBe('600');

    const markFile = join(machine.paths.etc, 'install.json');
    const mark = JSON.parse(readFileSync(markFile, 'utf8'));
    expect(readContractDocument(installMarkSchema, mark)).toMatchObject({ ok: true });
    expect(mark).toMatchObject({ schema: 1, owner_user_id: 'usr_42', version: '1.5.0', installed_by: 'play-desktop' });
    expect(machine.modeOf(markFile)).toBe('600');
    expect(existsSync(join(machine.paths.etc, 'install-incomplete.json'))).toBe(false);
    expect(existsSync(machine.paths.progress)).toBe(false);
    assertNoSecretsAnywhere(machine);
  });

  it('rewrites the status file through a renamed temporary, never in place', () => {
    const block = readFileSync(join(__dirname, '../../../../scripts/vps/install-docker-engine.sh'), 'utf8');
    const writer = block.slice(block.indexOf('dk_status_write() {'), block.indexOf('\n}\n', block.indexOf('dk_status_write() {')));
    expect(writer).toContain('tmp="$(mktemp "${DK_STATUS_FILE}.XXXXXX")"');
    expect(writer).toContain('mv -f "$tmp" "$DK_STATUS_FILE"');
    expect(writer).not.toMatch(/>\s*"\$DK_STATUS_FILE"/);
  });
});

describe('AC-pdvb-12 the secrets of §3 are applied and the file deleted', () => {
  it('reserve password for root, marked key replacing the old one, only the sha256 of the credential', async () => {
    const machine = await newMachine();
    mkdirSync(machine.paths.ssh, { recursive: true });
    writeFileSync(join(machine.paths.ssh, 'authorized_keys'), 'ssh-ed25519 AAAAold aioson-play-desktop:vps-old\nssh-rsa AAAAadmin admin@laptop\n');
    expect((await machine.run()).status).toBe(0);

    expect(machine.read('chpasswd.in')).toBe(`root:${SECRETS.password}\n`);
    const keys = readFileSync(join(machine.paths.ssh, 'authorized_keys'), 'utf8');
    expect(keys).toBe(`ssh-rsa AAAAadmin admin@laptop\n${SECRETS.key}\n`);
    const hashFile = join(machine.paths.etc, 'play-api/credential.sha256');
    expect(readFileSync(hashFile, 'utf8').trim()).toBe(createHash('sha256').update(SECRETS.credential).digest('hex'));
    expect(machine.modeOf(hashFile)).toBe('600');
    expect(existsSync(machine.paths.secrets)).toBe(false);
    assertNoSecretsAnywhere(machine);
  });

  it('the credential reaches curl only through stdin config, never argv', async () => {
    const machine = await newMachine();
    expect((await machine.run()).status).toBe(0);
    expect(machine.read('curl-config.log')).toContain(`Authorization: Bearer ${SECRETS.credential}`);
    expect(machine.calls()).not.toContain(SECRETS.credential);
  });
});

describe('AC-pdvb-11 a failure after docker, then --resume-from', () => {
  it('fails with the step code, leaves the incomplete mark, and resumes from that step', async () => {
    const machine = await newMachine();
    machine.set('fail', 'docker-pull\n');
    expect((await machine.run()).status).toBe(1);
    const failed = machine.status();
    expect(failed.state).toBe('failed');
    expect(stepStates(failed)).toEqual({ prepare: 'done', docker: 'done', download: 'failed:image_pull_failed', protect: 'pending', account: 'pending', verify: 'pending' });

    const incomplete = JSON.parse(readFileSync(join(machine.paths.etc, 'install-incomplete.json'), 'utf8'));
    expect(incomplete.schema).toBe(1);
    expect(incomplete.added.packages).toEqual(expect.arrayContaining(['ca-certificates', 'curl', 'gnupg', 'docker-ce', 'docker-ce-cli', 'containerd.io']));
    expect(incomplete.added.services).toEqual(expect.arrayContaining(['docker', 'containerd']));
    expect(machine.modeOf(join(machine.paths.etc, 'install-incomplete.json'))).toBe('600');
    expect(existsSync(machine.paths.secrets)).toBe(false);

    // The Play deletes the status file, writes the secrets again and relaunches.
    writeFileSync(machine.paths.status, '');
    machine.writeSecrets();
    machine.set('fail', '');
    machine.set('calls.log', '');
    expect((await machine.run(machine.launchArgs(['--resume-from', 'download']))).status).toBe(0);
    const resumed = machine.status();
    expect(resumed.state).toBe('succeeded');
    expect(stepStates(resumed)).toEqual(ALL_DONE);
    // Resumed from download: nothing of prepare or docker ran again.
    expect(machine.calls()).not.toMatch(/apt-cache\tmadison/);
    expect(machine.read('chpasswd.in')).toBe(`root:${SECRETS.password}\n`);
    expect(existsSync(machine.paths.secrets)).toBe(false);
    assertNoSecretsAnywhere(machine);
  });

  it('a resume from prepare accepts what the mark registered and still refuses anything else', async () => {
    const machine = await newMachine();
    machine.set('fail', 'docker-pull\n');
    await machine.run();
    machine.writeSecrets();
    machine.set('fail', '');
    machine.set('packages', `${machine.read('packages')}nginx\n`);
    expect((await machine.run(machine.launchArgs(['--resume-from', 'prepare']))).status).toBe(1);
    expect(stepStates(machine.status()).prepare).toBe('failed:unknown');
    const log = readFileSync(machine.paths.log, 'utf8');
    expect(log).toMatch(/server not clean: packages=\[nginx\]/);
    expect(log).not.toMatch(/packages=\[[^\]]*docker-ce/);
  });

  it('a step before --resume-from that never finished becomes the starting point', async () => {
    const machine = await newMachine();
    machine.set('fail', 'docker-info\n');
    await machine.run();
    expect(stepStates(machine.status()).docker).toBe('failed:docker_failed');
    machine.writeSecrets();
    machine.set('fail', '');
    machine.set('calls.log', '');
    expect((await machine.run(machine.launchArgs(['--resume-from', 'protect']))).status).toBe(0);
    expect(machine.calls()).toMatch(/apt-cache\tmadison docker-ce/);
  });
});

describe('AC-pdvb-04 the platform runs only the pinned images, nothing of Dokploy', () => {
  it('pulls and runs exactly the four pinned digests and mounts the Docker socket only in the core', async () => {
    const machine = await newMachine();
    expect((await machine.run()).status).toBe(0);
    const calls = machine.calls().split('\n');
    const pulled = calls.filter((line) => line.startsWith('docker\tpull')).map((line) => line.split(' ').at(-1));
    // AC-pdvb-37: the Auth and the portal are pinned but never pulled here;
    // the core pulls each one when its address is chosen.
    const platform = [IMAGES.core, IMAGES.panel, IMAGES.proxy, IMAGES.mariadb];
    expect(pulled.sort()).toEqual([...platform].sort());
    expect(calls.join('\n')).not.toContain(IMAGES.auth);
    expect(calls.join('\n')).not.toContain(IMAGES.portal);
    const runs = calls.filter((line) => line.startsWith('docker\trun'));
    for (const line of runs) {
      expect(platform.some((ref) => line.includes(ref)), line).toBe(true);
      expect(line).toContain('--network host');
    }
    const withSocket = runs.filter((line) => line.includes('/var/run/docker.sock'));
    expect(withSocket).toHaveLength(1);
    expect(withSocket[0]).toContain('--name aioson-core');
    const installer = readFileSync(machine.installer, 'utf8');
    expect(installer.toLowerCase()).not.toContain('dokploy/');
    expect(calls.join('\n')).not.toMatch(/dokploy|traefik|swarm/i);
  });

  it('every platform container logs to journald and restarts unless stopped', async () => {
    const machine = await newMachine();
    await machine.run();
    const detached = machine.calls().split('\n').filter((line) => line.startsWith('docker\trun -d'));
    expect(detached.length).toBe(5);
    for (const line of detached) {
      expect(line).toContain('--restart unless-stopped');
      expect(line).toContain('--log-driver journald');
    }
    expect(readFileSync(join(machine.paths.sysroot, 'etc/docker/daemon.json'), 'utf8')).toContain('"log-driver": "journald"');
    expect(readFileSync(join(machine.paths.sysroot, 'etc/systemd/journald.conf.d/aioson-play-online.conf'), 'utf8'))
      .toBe('[Journal]\nMaxRetentionSec=7day\nSystemMaxFileSize=100M\n');
  });
});

describe('the incomplete mark of a VPS whose new ports sort apart', () => {
  // On the bench, `ss` lists 22, 80 and 443 in numeric order; `comm` reads
  // byte order, and an unsorted side failed the download step with `unknown`.
  it('records 80 and 443 as added even though ss lists them numerically', async () => {
    const machine = await newMachine();
    mkdirSync(machine.paths.progress, { recursive: true });
    expect((await machine.call('dk_snapshot_baseline')).status).toBe(0);
    machine.set('ports', 'tcp LISTEN 0 128 0.0.0.0:22 0.0.0.0:*\ntcp LISTEN 0 4096 *:80 *:*\ntcp LISTEN 0 4096 *:443 *:*\n');
    const run = await machine.call('dk_record_added');
    expect(run.status, run.stdout + run.stderr).toBe(0);
    expect(run.stderr).not.toMatch(/not in sorted order/);
    const added = readFileSync(join(machine.paths.progress, 'added-ports'), 'utf8').split('\n').filter(Boolean);
    expect(added.sort()).toEqual(['443', '80']);
  });
});

describe('the incomplete mark lists the packages the installer holds', () => {
  // The Docker packages are held on the pinned major (`hi`); counting only
  // `ii` left docker-ce out of the incomplete mark on the bench.
  it('docker-ce held on its major is an installed package', async () => {
    const machine = await newMachine();
    machine.set('packages', `${machine.read('packages')}hi  docker-ce\nhi  docker-ce-cli\n`);
    const run = await machine.call('dk_current_packages');
    expect(run.status, run.stderr).toBe(0);
    expect(run.stdout.split('\n')).toEqual(expect.arrayContaining(['docker-ce', 'docker-ce-cli']));
  });
});
