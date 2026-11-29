import { createRequire } from 'node:module';
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
const require = createRequire(import.meta.url);
const { upgradeRelease, findUpgradeContainer } = require('../../../../scripts/app-runtime/release-upgrade.cjs');

// Drive the shipped controller across interruptions at Docker's commit
// boundaries. Kernel freeze and real image boot have separate stack probes.
function fixture() {
  const oldId = 'a'.repeat(64); const newId = 'b'.repeat(64);
  const immutable = 'sha256:' + 'c'.repeat(64); const oldImage = 'sha256:' + 'd'.repeat(64);
  const container = 'crp-release-recovery';
  const old: any = {
    Id: oldId, Name: '/' + container, Image: oldImage,
    Config: { Env: ['DATABASE_URL=mysql://same:secret@db/play', 'INTERNAL_API_SECRET=unchanged-secret'], Labels: { tenant: 'same-tenant' } },
    State: { Running: true, Paused: false, Pid: 999 },
    HostConfig: { RestartPolicy: { Name: 'on-failure', MaximumRetryCount: 7 }, PortBindings: { '80/tcp': [{ HostIp: '127.0.0.1', HostPort: '18080' }] } },
    Mounts: [{ Type: 'volume', Name: 'crp-runtime', Destination: '/opt/aioson/play-online' }, { Type: 'volume', Name: 'crp-caddy', Destination: '/var/lib/caddy' }],
    NetworkSettings: { Networks: { 'crp-primary': {}, 'crp-secondary': {} } },
  };
  const containers = new Map<string, any>([[oldId, old]]);
  const calls: string[][] = []; const envFiles: string[] = [];
  const journal: any = { phase: 'discovered' };
  const failure = { create: false, connect: false, preflight: false, convert: false, commitBefore: false, commitAfter: false, statusAfterCommit: false, restore: false };
  let busy = false;
  const find = (name: string) => containers.get(name) || [...containers.values()].find((entry) => entry.Name === '/' + name);
  const runDocker = (args: string[], input?: string) => {
    calls.push([...args]);
    if (args[0] === 'image') return JSON.stringify([{ Id: args[2] === oldImage ? oldImage : immutable, Config: { Labels: args[2] === oldImage ? {} : { 'org.aioson.runtime-isolation.protocol': '1' } } }]);
    if (args[0] === 'inspect') { const entry = find(args[1]); if (!entry) throw new Error('missing container'); return JSON.stringify([entry]); }
    if (args[0] === 'ps') return [...containers.values()].filter((entry) => args.some((arg) => arg.startsWith('volume=')) ? entry.State?.Running && entry.Mounts?.some((mount) => mount.Name === 'crp-runtime') : entry.Name.startsWith('/' + container + '-legacy-')).map((entry) => entry.Id).join('\n');
    if (args[0] === 'volume') return args[2];
    if (args[0] === 'rm') { containers.delete(args.at(-1)!); return ''; }
    if (args[0] === 'run' && args.includes('/bin/sleep')) {
      const id = 'e'.repeat(64); containers.set(id, { Id: id, Name: '/' + args[args.indexOf('--name') + 1], Config: { Labels: {} } }); return id;
    }
    if (args[0] === 'run') {
      const operation = args.at(-1); const data = JSON.parse(input || '{}');
      if (operation === 'release-status') { if (failure.statusAfterCommit && journal.phase === 'commit_admitted') throw new Error('journal unavailable'); return JSON.stringify(journal); }
      if (operation === 'release-completion') return '{"protected":true}';
      if (operation === 'release-preflight') { if (failure.preflight) throw new Error('unsupported kernel'); return JSON.stringify({ supported: true, stopped: !old.State.Running, target: { containerId: oldId, pid: 999, start: '1234', uid: 0, cgroup: '/docker/' + oldId } }); }
      if (operation === 'release-processes') return '[]';
      if (operation === 'release-inspect') return JSON.stringify({ busy, reasons: busy ? ['database_operation_in_progress'] : [], apps: [] });
      if (operation === 'release-journal') {
        if (data.phase === 'commit_admitted' && failure.commitBefore) throw new Error('commit not written');
        if (data.phase === 'commit_admitted') expect(old.HostConfig.RestartPolicy.Name).toBe('no');
        Object.assign(journal, data, data.containerId ? { admittedContainerId: data.containerId } : {});
        if (data.phase === 'commit_admitted' && failure.commitAfter) throw new Error('commit response lost');
        return '{}';
      }
      if (operation === 'release-kill') { old.State = { Running: false, Paused: false, Pid: 0 }; journal.phase = 'legacy_stopped'; return '{}'; }
      if (operation === 'release-convert') { if (failure.convert) throw new Error('copy interrupted'); journal.phase = 'protected_ready'; return '{"controlReady":true,"apps":[]}'; }
      throw new Error('unexpected helper ' + operation);
    }
    if (args[0] === 'pause') { old.State.Paused = true; return ''; }
    if (args[0] === 'unpause') { old.State.Paused = false; return ''; }
    if (args[0] === 'update') {
      const policy = args[1].slice('--restart='.length).split(':');
      if (policy[0] !== 'no' && failure.restore) throw new Error('policy restoration failed');
      old.HostConfig.RestartPolicy = { Name: policy[0], MaximumRetryCount: Number(policy[1] || 0) }; return '';
    }
    if (args[0] === 'rename') { old.Name = '/' + args[2]; return ''; }
    if (args[0] === 'create') {
      const envFile = args[args.indexOf('--env-file') + 1]; envFiles.push(envFile);
      expect(fs.readFileSync(envFile, 'utf8')).toContain('INTERNAL_API_SECRET=unchanged-secret');
      if (failure.create) throw new Error('create interrupted');
      const labels: Record<string, string> = {};
      args.forEach((arg, index) => { if (arg === '--label') { const entry = args[index + 1]; const at = entry.indexOf('='); labels[entry.slice(0, at)] = entry.slice(at + 1); } });
      const mounts = args.flatMap((arg, index) => arg === '--mount' ? [Object.fromEntries(args[index + 1].split(',').map((field) => field.split('=')))] : []);
      containers.set(newId, {
        ...structuredClone(old), Id: newId, Name: '/' + container, Image: immutable,
        Config: { ...old.Config, Labels: labels }, State: { Running: false, Paused: false, Pid: 0 },
        Mounts: mounts.map((mount) => ({ Type: 'volume', Name: mount.source, Destination: mount.target })),
        NetworkSettings: { Networks: { 'crp-primary': {} } },
      });
      return newId;
    }
    if (args[0] === 'network') { if (failure.connect) throw new Error('connect interrupted'); find(args[3]).NetworkSettings.Networks[args[2]] = {}; return ''; }
    if (args[0] === 'start') { find(args[1]).State.Running = true; return ''; }
    throw new Error('unexpected docker call ' + args.join(' '));
  };
  const run = () => upgradeRelease({ container, image: immutable }, { runDocker });
  return { run, runDocker, calls, old, journal, failure, envFiles, container, oldId, newId, containers, setBusy: (value = true) => { busy = value; } };
}

describe('release upgrade recovery (AC-CRP-11 AC-CRP-13 AC-CRP-14 AC-CRP-17)', () => {
  it('resumes a rename/create interruption with the original policy, volumes, port, labels and environment', async () => {
    const f = fixture(); f.failure.create = true;
    await expect(f.run()).rejects.toThrow('create interrupted');
    expect(f.old.Name).toBe('/' + f.container + '-legacy-' + f.oldId.slice(0, 12));
    expect(f.old.State.Running).toBe(false);
    expect(f.envFiles.every((file) => !fs.existsSync(file))).toBe(true);
    f.failure.create = false; f.calls.splice(0);
    const result = await f.run();
    expect(result.phase).toBe('protected_boot_pending');
    const create = f.calls.find((args) => args[0] === 'create')!;
    expect(create).toContain('on-failure:7');
    expect(create).toContain('127.0.0.1:18080:80/tcp');
    expect(create).toContain('tenant=same-tenant');
    expect(create).toContain('type=volume,source=crp-runtime,target=/opt/aioson/play-online');
    expect(create.join(' ')).not.toContain('unchanged-secret');
    expect(f.calls.some((args) => args[0] === 'unpause')).toBe(false);
    expect(f.calls.some((args) => args[0] === 'start' && args[1] === f.oldId)).toBe(false);
    expect(f.containers.get(f.newId).State.Running).toBe(true);
    expect(f.envFiles.every((file) => !fs.existsSync(file))).toBe(true);
  });

  it('finishes network/start after create without another freeze, conversion or legacy launch', async () => {
    const f = fixture(); f.failure.connect = true;
    await expect(f.run()).rejects.toThrow('connect interrupted');
    f.failure.connect = false; f.calls.splice(0);
    await f.run();
    expect(f.calls.some((args) => args[0] === 'network' && args[2] === 'crp-secondary')).toBe(true);
    expect(f.calls.some((args) => args[0] === 'start' && args[1] === f.newId)).toBe(true);
    expect(f.calls.some((args) => ['pause', 'unpause', 'create'].includes(args[0]) || args.at(-1) === 'release-convert')).toBe(false);
  });

  it('thaws a busy admission without changing policy, files or supervisor', async () => {
    const f = fixture(); f.setBusy();
    expect(await f.run()).toMatchObject({ ready: false, phase: 'pending_busy' });
    expect(f.calls.some((args) => args[0] === 'unpause')).toBe(true);
    expect(f.calls.some((args) => ['update', 'rename', 'create'].includes(args[0]) || args.at(-1) === 'release-convert')).toBe(false);
    expect(f.old.HostConfig.RestartPolicy).toEqual({ Name: 'on-failure', MaximumRetryCount: 7 });
  });

  it('does not replace or restart an already converted container on a repeated command', async () => {
    const f = fixture(); await f.run(); f.calls.splice(0);
    expect((await f.run()).phase).toBe('protected_boot_pending');
    expect(f.calls.some((args) => ['pause', 'unpause', 'create', 'rename', 'start'].includes(args[0]))).toBe(false);
    expect(f.containers.get(f.newId).State.Running).toBe(true);
  });

  it('refuses unsupported primitives before pausing the running tenant', async () => {
    const f = fixture(); f.failure.preflight = true;
    await expect(f.run()).rejects.toThrow('unsupported kernel');
    expect(f.calls.some((args) => ['pause', 'unpause', 'update'].includes(args[0]))).toBe(false);
  });

  it('preserves a pause that was not acquired by this admission', async () => {
    const f = fixture(); f.old.State.Paused = true;
    await expect(f.run()).rejects.toThrow('untracked_paused_container');
    expect(f.calls.some((args) => args[0] === 'unpause')).toBe(false);
  });

  it('AC-CRP-11: refuses privileged/shared-PID profiles before exposing a trusted helper or pausing', async () => {
    for (const profile of [{ Privileged: true }, { PidMode: 'host' }, { PidMode: 'container:another' }, { ReadonlyRootfs: true }]) {
      const f = fixture(); Object.assign(f.old.HostConfig, profile);
      await expect(f.run()).rejects.toThrow('unsupported_container_profile');
      expect(f.calls.some((args) => ['pause', 'run', 'update', 'create'].includes(args[0]))).toBe(false);
    }
  });

  it('keeps a committed failure stopped and never thaws legacy execution', async () => {
    const f = fixture(); f.failure.convert = true;
    await expect(f.run()).rejects.toThrow('copy interrupted');
    expect(f.old.State.Running).toBe(false);
    expect(f.calls.some((args) => ['unpause', 'create', 'start'].includes(args[0]))).toBe(false);
  });

  it('AC-CRP-13: restores the original restart policy before thawing a confirmed precommit failure', async () => {
    const f = fixture(); f.failure.commitBefore = true;
    await expect(f.run()).rejects.toThrow('commit not written');
    expect(f.old.State.Paused).toBe(false);
    expect(f.old.HostConfig.RestartPolicy).toEqual({ Name: 'on-failure', MaximumRetryCount: 7 });
    expect(f.calls.findIndex((args) => args[1] === '--restart=on-failure:7')).toBeLessThan(f.calls.findIndex((args) => args[0] === 'unpause'));
    expect(f.calls.some((args) => args.at(-1) === 'release-kill')).toBe(false);
  });

  it('AC-CRP-13: keeps a persisted commit frozen when its acknowledgement is lost, then resumes forward', async () => {
    const f = fixture(); f.failure.commitAfter = true;
    await expect(f.run()).rejects.toThrow('commit response lost');
    expect(f.old.State.Paused).toBe(true);
    expect(f.old.HostConfig.RestartPolicy.Name).toBe('no');
    expect(f.journal.target).toMatchObject({ containerId: f.oldId, pid: 999, start: '1234' });
    expect(f.calls.some((args) => args[0] === 'unpause')).toBe(false);
    // The host may have rebooted before recovery; old PID 0 must still allow
    // verification of the exact persisted cgroup before conversion.
    f.old.State = { Running: false, Paused: false, Pid: 0 };
    f.failure.commitAfter = false; f.calls.splice(0);
    expect((await f.run()).phase).toBe('protected_boot_pending');
    expect(f.calls.some((args) => args.at(-1) === 'release-kill')).toBe(true);
    expect(f.calls.find((args) => args[0] === 'create')).toContain('on-failure:7');
  });

  it('AC-CRP-13: leaves the legacy frozen if commit confirmation or policy restoration is unavailable', async () => {
    for (const unknown of [false, true]) {
      const f = fixture();
      if (unknown) { f.failure.commitAfter = true; f.failure.statusAfterCommit = true; }
      else { f.failure.commitBefore = true; f.failure.restore = true; }
      await expect(f.run()).rejects.toThrow();
      expect(f.old.State.Paused).toBe(true);
      expect(f.old.HostConfig.RestartPolicy.Name).toBe('no');
      expect(f.calls.some((args) => args[0] === 'unpause')).toBe(false);
    }
  });

  it('AC-CRP-17: preserves the original policy after a crash between restart suppression and commit', async () => {
    const f = fixture(); f.old.State.Paused = true;
    f.old.HostConfig.RestartPolicy = { Name: 'no', MaximumRetryCount: 0 };
    Object.assign(f.journal, { phase: 'admission_freezing', processes: [], admittedContainerId: f.oldId, replacement: { name: f.container, restart: 'on-failure:7' } });
    await f.run();
    expect(f.calls.find((args) => args[0] === 'create')).toContain('on-failure:7');
  });

  it('AC-CRP-13: resumes a precommit host reboot without starting the legacy container, even across a busy retry', async () => {
    const f = fixture();
    f.old.State = { Running: false, Paused: false, Pid: 0 };
    f.old.HostConfig.RestartPolicy = { Name: 'no', MaximumRetryCount: 0 };
    Object.assign(f.journal, { phase: 'admission_freezing', processes: [], admittedContainerId: f.oldId, target: { containerId: f.oldId, pid: 999, uid: 0, start: '1234', cgroup: '/docker/' + f.oldId }, replacement: { name: f.container, restart: 'on-failure:7' } });
    f.setBusy();
    expect((await f.run()).phase).toBe('pending_busy');
    expect(f.old.State.Running).toBe(false);
    expect(f.old.HostConfig.RestartPolicy.Name).toBe('no');
    f.setBusy(false); f.calls.splice(0);
    expect((await f.run()).phase).toBe('protected_boot_pending');
    expect(f.calls.some((args) => ['pause', 'unpause'].includes(args[0]) || args[0] === 'start' && args[1] === f.oldId)).toBe(false);
    expect(f.calls.find((args) => args[0] === 'create')).toContain('on-failure:7');
  });

  it('AC-CRP-17: an in-flight helper or another volume writer prevents concurrent conversion', async () => {
    const f = fixture(); const id = 'f'.repeat(64);
    f.containers.set(id, { Id: id, Name: '/another-runtime-user', State: { Running: true }, Mounts: [{ Name: 'crp-runtime' }] });
    await expect(f.run()).rejects.toThrow('other_runtime_volume_user_busy');
    expect(f.calls.some((args) => args[0] === 'pause' || args.at(-1) === 'release-convert')).toBe(false);
    expect(f.old.State.Running).toBe(true);
  });

  it('refuses to guess between several renamed generations', () => {
    const f = fixture(); f.old.Name += '-legacy-' + f.oldId.slice(0, 12);
    const id = 'f'.repeat(64);
    f.containers.set(id, { ...f.old, Id: id, Name: '/' + f.container + '-legacy-' + id.slice(0, 12) });
    expect(() => findUpgradeContainer(f.container, f.runDocker)).toThrow('ambiguous_upgrade_backup');
    expect(findUpgradeContainer(f.container, f.runDocker, f.oldId).Id).toBe(f.oldId);
    expect(() => findUpgradeContainer('another-tenant', f.runDocker, f.oldId)).toThrow('unsafe_upgrade_backup');
  });
});
