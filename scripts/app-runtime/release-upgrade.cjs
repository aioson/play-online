'use strict';

// External Docker controller. Never copy this into, or execute it from, an old
// tenant's writable tree. The new image supplies every privileged helper.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { RuntimeError } = require('./protocol.cjs');
const { safePlatformEnvironment } = require('./upgrade.cjs');

function docker(args, input) {
  const result = spawnSync('docker', args, { encoding: 'utf8', input, maxBuffer: 16 * 1024 * 1024, timeout: 180000 });
  if (result.status !== 0) {
    for (const line of (result.stderr || '').trim().split('\n').reverse()) {
      try { const error = JSON.parse(line); if (/^[a-z][a-z0-9_]{0,79}$/.test(error.reason)) throw new RuntimeError(error.reason); }
      catch (error) { if (error instanceof RuntimeError) throw error; }
    }
    throw new RuntimeError('docker_upgrade_step_failed');
  }
  return result.stdout.trim();
}

function acquireControllerLock(name, image, docker) {
  let previous;
  try { previous = JSON.parse(docker(['inspect', name]))[0]; } catch { /* First controller. */ }
  if (previous) {
    const labels = previous.Config.Labels || {};
    const pid = Number(labels['aioson.upgrade-owner-pid']);
    if (labels['aioson.upgrade-owner-host'] !== os.hostname() || !Number.isSafeInteger(pid) || pid < 2) throw new RuntimeError('upgrade_busy');
    let alive = true;
    try { process.kill(pid, 0); } catch (error) { if (error.code === 'ESRCH') alive = false; }
    if (alive) throw new RuntimeError('upgrade_busy');
    // Bind cleanup to the stale immutable id, never to a name another
    // controller could have acquired in the meantime.
    docker(['rm', '-f', previous.Id]);
  }
  try { return docker(['run', '-d', '--name', name, '--network=none', '--cap-drop=ALL', '--label', `aioson.upgrade-owner-host=${os.hostname()}`, '--label', `aioson.upgrade-owner-pid=${process.pid}`, '--entrypoint', '/bin/sleep', image, 'infinity']); }
  catch { throw new RuntimeError('upgrade_busy'); }
}

function findUpgradeContainer(container, docker, legacyContainerId) {
  if (legacyContainerId !== undefined) {
    if (!/^[a-f0-9]{64}$/.test(legacyContainerId)) throw new RuntimeError('invalid_container_id');
    const selected = JSON.parse(docker(['inspect', legacyContainerId]))[0];
    if (![ `/${container}`, `/${container}-legacy-${selected.Id.slice(0, 12)}` ].includes(selected.Name)) throw new RuntimeError('unsafe_upgrade_backup');
    let current;
    try { current = JSON.parse(docker(['inspect', container]))[0]; } catch { /* Interrupted rename. */ }
    if (current && current.Id !== selected.Id) throw new RuntimeError('upgrade_target_conflict');
    return selected;
  }
  try { return JSON.parse(docker(['inspect', container]))[0]; }
  catch {
    // A committed upgrade may have renamed the old container immediately
    // before the controller died. Its immutable id and exact backup name
    // identify the only candidate; never guess among several generations.
    const escaped = container.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const ids = docker(['ps', '-a', '--filter', `name=^/${escaped}-legacy-`, '--format', '{{.ID}}']).split('\n').filter(Boolean);
    const matches = ids.map((id) => JSON.parse(docker(['inspect', id]))[0]).filter((entry) => entry.Name === `/${container}-legacy-${entry.Id.slice(0, 12)}`);
    if (matches.length !== 1) throw new RuntimeError(matches.length ? 'ambiguous_upgrade_backup' : 'upgrade_container_not_found');
    return matches[0];
  }
}

function restartPolicy(policy) {
  const name = policy?.Name || 'unless-stopped';
  if (!['no', 'always', 'unless-stopped', 'on-failure'].includes(name)) throw new RuntimeError('unsupported_restart_policy');
  const count = policy.MaximumRetryCount || 0;
  if (!Number.isSafeInteger(count) || count < 0 || count > 2147483647) throw new RuntimeError('unsupported_restart_policy');
  return name === 'on-failure' && count ? `${name}:${count}` : name;
}

function connectAndStart(id, networks, docker) {
  const state = JSON.parse(docker(['inspect', id]))[0];
  for (const network of networks) if (!state.NetworkSettings.Networks[network]) docker(['network', 'connect', network, id]);
  if (!state.State.Running) docker(['start', id]);
}

async function upgradeRelease({ container, image, keepStopped = [], legacyContainerId }, { runDocker = docker } = {}) {
  const docker = runDocker;
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(container)) throw new RuntimeError('invalid_container');
  let legacy = findUpgradeContainer(container, docker, legacyContainerId);
  const immutable = JSON.parse(docker(['image', 'inspect', image]))[0].Id;
  if (!/^sha256:[a-f0-9]{64}$/.test(immutable)) throw new RuntimeError('immutable_image_required');
  const replaces = legacy.Config.Labels?.['aioson.upgrade-replaces'];
  const oldImage = JSON.parse(docker(['image', 'inspect', legacy.Image]))[0];
  if (legacy.HostConfig.Privileged || legacy.HostConfig.PidMode || legacy.HostConfig.ReadonlyRootfs) throw new RuntimeError('unsupported_container_profile');
  const isolatedImage = oldImage.Config.Labels?.['org.aioson.runtime-isolation.protocol'] === '1';
  const defaultEntrypoint = JSON.stringify(legacy.Config.Entrypoint || null) === JSON.stringify(oldImage.Config.Entrypoint || null) && (legacy.Config.User || '') === (oldImage.Config.User || '');
  const protectedImage = isolatedImage && defaultEntrypoint;
  const platformEnvironment = safePlatformEnvironment(Object.fromEntries(legacy.Config.Env.map((entry) => { const at = entry.indexOf('='); return [entry.slice(0, at), entry.slice(at + 1)]; })));
  if (Object.values(platformEnvironment).some((value) => /[\r\n]/.test(value))) throw new RuntimeError('multiline_environment_profile_unsupported');
  const data = legacy.Mounts.find((mount) => mount.Destination === '/opt/aioson/play-online');
  const caddy = legacy.Mounts.find((mount) => mount.Destination === '/var/lib/caddy');
  if (!data || data.Type !== 'volume' || data.RW === false || !caddy || caddy.Type !== 'volume' || caddy.RW === false || legacy.Mounts.some((mount) => !['/opt/aioson/play-online', '/var/lib/caddy', '/var/lib/aioson-app-runtime'].includes(mount.Destination))) throw new RuntimeError('named_runtime_and_caddy_volumes_required');
  const networks = Object.keys(legacy.NetworkSettings.Networks);
  if (!networks.length) throw new RuntimeError('tenant_network_required');
  const existingJournal = legacy.Mounts.find((mount) => mount.Destination === '/var/lib/aioson-app-runtime');
  if (existingJournal && existingJournal.Type !== 'volume') throw new RuntimeError('named_admission_volume_required');
  if (isolatedImage && existingJournal && !defaultEntrypoint) throw new RuntimeError('unsupported_container_entrypoint');
  const derivedJournal = 'aioson-isolation-' + createHash('sha256').update(data.Name).digest('hex').slice(0, 24);
  const journal = protectedImage && existingJournal ? existingJournal.Name : existingJournal?.Name === derivedJournal ? derivedJournal + '-admitted-v1' : derivedJournal;
  docker(['volume', 'create', journal]);
  const helper = (operation, input = {}, { write = false, host = false, oldPid = false } = {}) => {
    const args = ['run', '--rm', '--network', legacy.State.Running && !write && !host ? `container:${legacy.Id}` : networks[0], '--mount', `type=volume,source=${data.Name},target=/opt/aioson/play-online${write ? '' : ',readonly'}`, '--mount', `type=volume,source=${journal},target=/var/lib/aioson-app-runtime`];
    if (host) args.push('--privileged', '--pid=host', '--cgroupns=host', '--mount', 'type=bind,source=/sys/fs/cgroup,target=/sys/fs/cgroup');
    else args.push('--cap-drop=ALL', '--cap-add=DAC_READ_SEARCH', '--cap-add=SYS_PTRACE', '--security-opt=no-new-privileges');
    if (oldPid) args.push('--pid', `container:${legacy.Id}`);
    args.push('-i', '--entrypoint', 'node', immutable, '/usr/local/lib/aioson/app-runtime/upgrade.cjs', operation);
    return JSON.parse(docker(args, JSON.stringify(input)));
  };
  const lock = acquireControllerLock(derivedJournal + '-lock', immutable, docker);
  let paused = legacy.State.Paused;
  let committed = false;
  let commitAttempted = false;
  let admissionKnown = false;
  let policy;
  let restartSuppressed = false;
  const restoreAndThaw = () => {
    // Never expose the old runtime until its exact original policy is back.
    if (restartSuppressed) docker(['update', `--restart=${policy}`, legacy.Id]);
    docker(['unpause', legacy.Id]); paused = false;
  };
  try {
    legacy = JSON.parse(docker(['inspect', legacy.Id]))[0];
    paused = legacy.State.Paused;
    if (![ `/${container}`, `/${container}-legacy-${legacy.Id.slice(0, 12)}` ].includes(legacy.Name)) throw new RuntimeError('upgrade_target_changed');
    const volumeUsers = docker(['ps', '--no-trunc', '--quiet', '--filter', `volume=${data.Name}`]).split('\n').filter(Boolean);
    if (volumeUsers.some((id) => id !== legacy.Id)) throw new RuntimeError('other_runtime_volume_user_busy');
    const previous = helper('release-status');
    admissionKnown = true;
    policy = previous.admittedContainerId === legacy.Id && previous.replacement?.name === container ? previous.replacement.restart : restartPolicy(legacy.HostConfig.RestartPolicy);
    restartSuppressed = restartPolicy(legacy.HostConfig.RestartPolicy) !== policy;
    if (legacy.State.Running && legacy.Image === immutable && previous.phase === 'protected_ready' && previous.admittedContainerId === replaces && legacy.Config.Labels?.['aioson.upgrade-target'] === container && helper('release-completion').protected) {
      return { ready: false, phase: 'protected_boot_pending', historicalExposure: 'possible_prior_exposure_secrets_not_rotated' };
    }
    // Complete create/network/start interruptions under the same volume lock.
    // The immutable replacement enforces the journal on every normal boot.
    if (!legacy.State.Running && legacy.Image === immutable && /^[a-f0-9]{64}$/.test(replaces || '') && legacy.Config.Labels['aioson.upgrade-target'] === container) {
      const old = JSON.parse(docker(['inspect', replaces]))[0];
      if (old.Name !== `/${container}-legacy-${replaces.slice(0, 12)}` || old.State.Running || previous.admittedContainerId !== replaces || !['legacy_stopped', 'migration_pending', 'protected_ready'].includes(previous.phase)) throw new RuntimeError('unsafe_upgrade_backup');
      if (!old.Mounts.some((mount) => mount.Destination === data.Destination && mount.Name === data.Name)) throw new RuntimeError('unsafe_upgrade_backup');
      connectAndStart(legacy.Id, Object.keys(old.NetworkSettings.Networks), docker);
      return { ready: false, phase: 'protected_boot_pending', legacyContainer: old.Name.slice(1), historicalExposure: 'possible_prior_exposure_secrets_not_rotated' };
    }
    const committedPhase = ['commit_admitted', 'legacy_stopped', 'migration_pending', 'protected_ready'].includes(previous.phase);
    committed = committedPhase && (previous.admittedContainerId === legacy.Id || previous.target?.containerId === legacy.Id);
    if (committedPhase && !committed && legacy.State.Paused) { admissionKnown = false; throw new RuntimeError('admission_identity_unknown'); }
    if (paused && !committed && (previous.phase !== 'admission_freezing' || previous.admittedContainerId !== legacy.Id)) { admissionKnown = false; throw new RuntimeError('untracked_paused_container'); }
    if (!committed) {
      const stoppedRecovery = !legacy.State.Running && ['admission_freezing', 'pending_busy'].includes(previous.phase) && previous.admittedContainerId === legacy.Id && previous.target?.containerId === legacy.Id && previous.replacement?.name === container && restartPolicy(legacy.HostConfig.RestartPolicy) === 'no';
      if (!legacy.State.Running && !stoppedRecovery) throw new RuntimeError('running_legacy_required');
      const preflight = helper('release-preflight', { containerId: legacy.Id, pid: legacy.State.Pid || 0 }, { host: true });
      if (stoppedRecovery && preflight.stopped !== true) throw new RuntimeError('legacy_processes_remaining');
      // Never expose the trusted helper's /proc/<pid>/root to the old root
      // app before freeze. The Unix RPC socket needs no shared PID namespace.
      const processes = paused || stoppedRecovery ? previous.processes : helper('release-processes', { protectedImage });
      if (!Array.isArray(processes)) throw new RuntimeError('legacy_supervisor_unavailable');
      helper('release-journal', { phase: 'admission_freezing', processes, containerId: legacy.Id, target: preflight.target, replacement: { name: container, restart: policy } });
      if (legacy.State.Running && !paused) { docker(['pause', legacy.Id]); paused = true; }
      const snapshot = helper('release-inspect', { processes, protectedImage, keepStopped }, { oldPid: legacy.State.Running });
      if (snapshot.busy) {
        if (paused) restoreAndThaw();
        helper('release-journal', { phase: 'pending_busy', snapshot });
        return { ready: false, phase: 'pending_busy', reasons: snapshot.reasons, journal };
      }
      // This order survives a host reboot between durable admission and kill:
      // the old root image must already be ineligible for automatic restart.
      restartSuppressed = true;
      docker(['update', '--restart=no', legacy.Id]);
      commitAttempted = true;
      helper('release-journal', { phase: 'commit_admitted', snapshot, containerId: legacy.Id }); committed = true;
    }
    if (committed && legacy.Name !== `/${container}` && previous.replacement?.name !== container) throw new RuntimeError('upgrade_replacement_plan_missing');
    docker(['update', '--restart=no', legacy.Id]);
    if (!['legacy_stopped', 'migration_pending', 'protected_ready'].includes(previous.phase) || previous.admittedContainerId !== legacy.Id) helper('release-kill', { containerId: legacy.Id, pid: legacy.State.Pid || undefined }, { host: true });
    let state;
    for (let attempt = 0; attempt < 50; attempt++) {
      state = JSON.parse(docker(['inspect', legacy.Id]))[0].State;
      if (!state.Running) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (state.Running) throw new RuntimeError('legacy_processes_remaining');
    const conversion = helper('release-convert', { keepStopped }, { write: true, host: true });
    const backup = `${container}-legacy-${legacy.Id.slice(0, 12)}`;
    if (legacy.Name !== `/${backup}`) docker(['rename', legacy.Id, backup]);
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'aioson-release-env-'));
    const envFile = path.join(temporary, 'environment');
    try {
      fs.writeFileSync(envFile, Object.entries(platformEnvironment).map(([key, value]) => `${key}=${value}`).join('\n') + '\n', { mode: 0o600, flag: 'wx' });
      const args = ['create', '--name', container, '--restart', policy, '--network', networks[0], '--env-file', envFile, '--mount', `type=volume,source=${data.Name},target=/opt/aioson/play-online`, '--mount', `type=volume,source=${caddy.Name},target=/var/lib/caddy`, '--mount', `type=volume,source=${journal},target=/var/lib/aioson-app-runtime`];
      for (const [key, value] of Object.entries(legacy.Config.Labels || {})) if (!key.startsWith('aioson.upgrade-')) args.push('--label', `${key}=${value}`);
      args.push('--label', `aioson.upgrade-replaces=${legacy.Id}`, '--label', `aioson.upgrade-target=${container}`);
      for (const [port, bindings] of Object.entries(legacy.HostConfig.PortBindings || {})) for (const binding of bindings || []) args.push('--publish', `${binding.HostIp || '0.0.0.0'}:${binding.HostPort}:${port}`);
      args.push(immutable);
      const replacementId = docker(args);
      connectAndStart(replacementId, networks, docker);
    } finally {
      if (fs.existsSync(envFile)) fs.unlinkSync(envFile);
      fs.rmdirSync(temporary);
    }
    return { ready: false, phase: conversion.controlReady ? 'protected_boot_pending' : 'migration_pending', apps: conversion.apps, journal, legacyContainer: backup, historicalExposure: 'possible_prior_exposure_secrets_not_rotated' };
  } catch (error) {
    if (commitAttempted && !committed) {
      try {
        const persisted = helper('release-status');
        committed = !(persisted.phase === 'admission_freezing' && persisted.admittedContainerId === legacy.Id && persisted.target?.containerId === legacy.Id);
      } catch { committed = true; }
    }
    if (paused && !committed && admissionKnown) restoreAndThaw();
    throw error;
  } finally { docker(['rm', '-f', lock]); }
}

if (require.main === module) {
  const value = (name) => { const inline = process.argv.find((arg) => arg.startsWith(name + '=')); if (inline) return inline.slice(name.length + 1); const at = process.argv.indexOf(name); return at < 0 ? undefined : process.argv[at + 1]; };
  upgradeRelease({ container: value('--container'), image: value('--image'), legacyContainerId: value('--legacy-container-id'), keepStopped: (value('--keep-stopped') || '').split(',').filter(Boolean) }).then((result) => console.log(JSON.stringify(result))).catch((error) => { console.error(JSON.stringify({ ready: false, reason: error instanceof RuntimeError ? error.code : 'upgrade_failed' })); process.exitCode = 1; });
}
module.exports = { upgradeRelease, findUpgradeContainer, restartPolicy };
