'use strict';

// Trusted OS admission primitives; no application code or legacy dump is loaded.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { atomicJson, readOwnedJson, ownedDirectory, verifyIsolationPrimitives } = require('./identity-store.cjs');
const { RuntimeError } = require('./protocol.cjs');
const { CLEAN_ENV } = require('./platform-state.cjs');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function processIdentity(pid) {
  try {
    const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return { pid: Number(pid), uid: Number(status.match(/^Uid:\s+(\d+)/m)?.[1]), start: stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19], cgroup: fs.readFileSync(`/proc/${pid}/cgroup`, 'utf8').trim().split('::')[1], zombie: /^State:\s+Z/m.test(status) };
  } catch { return null; }
}

function validateReleaseTarget(target, containerId, self) {
  if (!/^[a-f0-9]{64}$/.test(containerId || '') || target?.containerId !== containerId || target.uid !== 0 || !Number.isSafeInteger(target.pid) || target.pid < 2 || !/^\d+$/.test(target.start || '')) throw new RuntimeError('unsafe_legacy_cgroup');
  const cgroup = target.cgroup;
  if (typeof cgroup !== 'string' || !cgroup.startsWith('/') || path.posix.normalize(cgroup) !== cgroup || !cgroup.split('/').some((part) => part === containerId || part === `docker-${containerId}.scope`) || !self?.cgroup || self.cgroup === cgroup || self.cgroup.startsWith(cgroup + '/')) throw new RuntimeError('unsafe_legacy_cgroup');
  return target;
}

function resolveReleaseTarget(input, persisted, identity = processIdentity, selfPid = process.pid) {
  const target = validateReleaseTarget(persisted, input.containerId, identity(selfPid));
  if (input.pid !== undefined && (!Number.isSafeInteger(input.pid) || (input.pid !== 0 && input.pid < 2))) throw new RuntimeError('unsafe_legacy_cgroup');
  const live = identity(input.pid || target.pid);
  // An unrelated recycled PID is harmless; the exact admitted cgroup remains
  // authoritative. A new legacy execution in that cgroup was never admitted.
  if (live && (live.cgroup === target.cgroup || live.cgroup?.includes(input.containerId)) && (live.pid !== target.pid || live.start !== target.start || live.cgroup !== target.cgroup || live.uid !== target.uid)) throw new RuntimeError('legacy_identity_changed');
  return target;
}

function processesOf(uid) {
  return fs.readdirSync('/proc').filter((pid) => /^\d+$/.test(pid)).map(processIdentity).filter((entry) => entry && !entry.zombie && entry.uid === uid);
}

function systemctl(args) {
  try { return execFileSync('/usr/bin/systemctl', args, { env: CLEAN_ENV, encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); }
  catch { throw new RuntimeError('systemd_unavailable'); }
}

function unitProperties(name) {
  const result = spawnSync('/usr/bin/systemctl', ['show', name, '--property=ControlGroup,MainPID,ActiveState,TriggeredBy,LoadState,User,WorkingDirectory,ExecStart'], { env: CLEAN_ENV, encoding: 'utf8', timeout: 10000 });
  const output = result.stdout || '';
  if (result.error || !output.includes('LoadState=')) throw new RuntimeError('systemd_unavailable');
  return Object.fromEntries(output.split('\n').map((line) => { const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1)]; }));
}

class NativeAdmission {
  constructor({ root, service, journal }) { this.root = root; this.service = service; this.journal = journal; this.targets = []; this.barrierUnits = journal.value?.barrierUnits || []; }
  async preflight() {
    if (!fs.existsSync('/sys/fs/cgroup/cgroup.controllers')) throw new RuntimeError('cgroup_v2_required');
    verifyIsolationPrimitives(this.service);
    if (![this.root, path.join(this.root, '.platform-home')].includes(this.service.home)) throw new RuntimeError('dedicated_service_account_required');
    for (const name of ['cron.service', 'crond.service', 'atd.service']) {
      if (unitProperties(name).ActiveState === 'active') throw new RuntimeError('scheduler_drain_required');
    }
    const units = [`pm2-${this.service.name}.service`, 'aioson-app-runtime.service', 'aioson-play-online.service', 'aioson-play-online-resurrect.service', 'aioson-panel.service', 'aioson-portal.service', 'aioson-auth.service', 'aioson-play-online-heartbeat.service'];
    for (const unit of units) {
      const properties = unitProperties(unit);
      if (properties.LoadState !== 'not-found') {
        if (unit !== 'aioson-app-runtime.service' && ![this.service.name, String(this.service.uid)].includes(properties.User)) throw new RuntimeError('service_unit_profile_mismatch');
        if (unit === 'aioson-play-online.service' && properties.WorkingDirectory !== this.root) throw new RuntimeError('service_unit_profile_mismatch');
        this.barrierUnits.push(unit);
      }
      for (const trigger of (properties.TriggeredBy ?? '').split(' ').filter(Boolean)) {
        if (unitProperties(trigger).ActiveState === 'active') throw new RuntimeError('management_trigger_drain_required');
      }
      if (!properties.ControlGroup) continue;
      const cgroup = properties.ControlGroup;
      const self = processIdentity(process.pid)?.cgroup;
      const init = processIdentity(1)?.cgroup;
      const namespace = init?.endsWith('/init.scope') ? path.posix.dirname(init) : '/';
      if (!cgroup.startsWith('/') || cgroup.includes('..') || cgroup === '/' || cgroup === self || self?.startsWith(cgroup + '/') || (namespace !== '/' && !cgroup.startsWith(namespace + '/'))) throw new RuntimeError('unsafe_legacy_cgroup');
      const directory = path.join('/sys/fs/cgroup', cgroup);
      for (const file of ['cgroup.freeze', 'cgroup.kill', 'cgroup.events']) fs.accessSync(path.join(directory, file), fs.constants.R_OK | (file === 'cgroup.events' ? 0 : fs.constants.W_OK));
      this.targets.push({ unit, cgroup, directory });
    }
    this.verifyUidScope();
    this.barrierUnits = [...new Set(this.barrierUnits)];
    await this.journal.write('preflight', { targets: this.targets.map(({ unit, cgroup }) => ({ unit, cgroup })), barrierUnits: this.barrierUnits });
  }
  verifyUidScope() {
    for (const process of processesOf(this.service.uid)) {
      if (!this.targets.some((target) => process.cgroup === target.cgroup || process.cgroup.startsWith(target.cgroup + '/'))) throw new RuntimeError('uncontrolled_legacy_process_busy');
    }
  }
  async freeze() { for (const target of this.targets) fs.writeFileSync(path.join(target.directory, 'cgroup.freeze'), '1'); }
  async verifyFrozen() {
    for (const target of this.targets) await waitFor(() => !fs.existsSync(target.directory) || /^frozen 1$/m.test(fs.readFileSync(path.join(target.directory, 'cgroup.events'), 'utf8')), 'freeze_unconfirmed');
    this.verifyUidScope();
  }
  async thaw() {
    for (const unit of this.barrierUnits) {
      const file = `/etc/systemd/system/${unit}.d/90-aioson-isolation.conf`;
      if (fs.existsSync(file) && fs.lstatSync(file).uid === 0 && !fs.lstatSync(file).isSymbolicLink() && fs.readFileSync(file, 'utf8').includes(`ConditionPathExists=!${this.journal.file}`)) {
        fs.unlinkSync(file);
        const fd = fs.openSync(path.dirname(file), 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      }
    }
    systemctl(['daemon-reload']);
    for (const target of this.targets) if (fs.existsSync(target.directory)) fs.writeFileSync(path.join(target.directory, 'cgroup.freeze'), '0');
  }
  async prepareRestartBarrier() {
    for (const unit of this.barrierUnits) {
      const directory = `/etc/systemd/system/${unit}.d`;
      ownedDirectory(directory, 0, 0, 0o755);
      const file = path.join(directory, '90-aioson-isolation.conf');
      const temporary = file + '.' + require('node:crypto').randomBytes(8).toString('hex');
      fs.writeFileSync(temporary, `# AIOSON app isolation admission\n[Unit]\nConditionPathExists=!${this.journal.file}\n[Service]\nRestart=no\n`, { mode: 0o644, flag: 'wx' });
      const fd = fs.openSync(temporary, 'r+'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(temporary, file);
      for (const location of [directory, path.dirname(directory)]) { const fd = fs.openSync(location, 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } }
    }
    systemctl(['daemon-reload']);
  }
  async preventRestart() {
    for (const { unit } of this.targets) {
      const directory = `/run/systemd/system/${unit}.d`;
      ownedDirectory(directory, 0, 0, 0o755);
      fs.writeFileSync(path.join(directory, '90-aioson-isolation.conf'), '[Service]\nRestart=no\n', { mode: 0o644 });
    }
    systemctl(['daemon-reload']);
  }
  async killFrozen() {
    await this.verifyFrozen();
    for (const target of this.targets) if (fs.existsSync(target.directory)) fs.writeFileSync(path.join(target.directory, 'cgroup.kill'), '1');
  }
  async verifyEmpty() {
    for (const target of this.targets) await waitFor(() => !fs.existsSync(target.directory) || /^populated 0$/m.test(fs.readFileSync(path.join(target.directory, 'cgroup.events'), 'utf8')), 'legacy_processes_remaining');
    if (processesOf(this.service.uid).length) throw new RuntimeError('legacy_processes_remaining');
  }
}

async function waitFor(predicate, reason, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (!predicate()) { if (Date.now() >= deadline) throw new RuntimeError(reason); await pause(25); }
}

class UpgradeJournal {
  constructor(root, directory = '/var/lib/aioson-app-runtime') {
    this.root = path.resolve(root);
    this.directory = path.join(directory, createHash('sha256').update(this.root).digest('hex').slice(0, 24));
    assertDirectoryChain(directory);
    ownedDirectory(directory, 0, 0, 0o700);
    ownedDirectory(this.directory, 0, 0, 0o700);
    this.file = path.join(this.directory, 'journal.json');
    this.reload();
  }
  reload() {
    this.value = fs.existsSync(this.file) ? readOwnedJson(this.file) : { version: 1, root: this.root, apps: {}, phase: 'discovered' };
    if (this.value.root !== this.root) throw new RuntimeError('journal_root_mismatch');
  }
  async write(phase, extra = {}) { this.value = { ...this.value, ...extra, version: 1, phase, updatedAt: new Date().toISOString() }; atomicJson(this.file, this.value); }
  confirmCommit() {
    // Read disk, never this.value: write() updates memory before atomicJson.
    // Missing/invalid evidence is unknown and must leave execution frozen.
    try {
      const value = readOwnedJson(this.file);
      if (value.root !== this.root) return null;
      if (['admission_freezing', 'admission_frozen'].includes(value.phase)) return false;
      if (['commit_admitted', 'failed_stopped', 'legacy_stopped', 'migration_pending', 'protected_ready'].includes(value.phase)) return true;
    } catch { /* Unknown persistence state. */ }
    return null;
  }
}

function assertDirectoryChain(directory) {
  let current = path.resolve(directory);
  while (current !== path.dirname(current)) {
    if (fs.existsSync(current)) {
      const stat = fs.lstatSync(current);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new RuntimeError('unsafe_directory_chain');
    }
    current = path.dirname(current);
  }
}

async function acquireNativeLock(directory) {
  if (!fs.existsSync('/usr/bin/flock')) throw new RuntimeError('flock_unavailable');
  const fd = fs.openSync(path.join(directory, 'controller.lock'), fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW, 0o600);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.uid !== 0 || stat.nlink !== 1 || (stat.mode & 0o077)) throw new RuntimeError('unsafe_control_file');
    // flock(2) belongs to the open file description shared through inherited
    // fd 3. Keeping this descriptor open in the controller retains the lock
    // after the trusted flock utility exits; process death releases it.
    execFileSync('/usr/bin/flock', ['--exclusive', '--nonblock', '3'], { env: CLEAN_ENV, cwd: '/', stdio: ['ignore', 'ignore', 'ignore', fd], timeout: 5000 });
  } catch (error) {
    fs.closeSync(fd);
    if (error instanceof RuntimeError) throw error;
    throw new RuntimeError('upgrade_busy');
  }
  return async () => { fs.closeSync(fd); };
}

module.exports = { processIdentity, validateReleaseTarget, resolveReleaseTarget, processesOf, systemctl, unitProperties, NativeAdmission, waitFor, UpgradeJournal, assertDirectoryChain, acquireNativeLock };
