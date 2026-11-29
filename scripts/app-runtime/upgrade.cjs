'use strict';

// This file is installed from the NEW trusted release, outside legacy groups.
// It never evaluates a legacy ecosystem, starts a legacy daemon, or thaws a
// committed transition. Database passwords stay in the trusted client's env.
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { IdentityStore, atomicJson, readOwnedJson, ownedDirectory, account, verifyIsolationPrimitives } = require('./identity-store.cjs');
const { RuntimeError, appIdentity, buildLaunch } = require('./protocol.cjs');

const { CLEAN_ENV, safePlatformEnvironment, parseEnv, serializeEnvironment, databaseClient, readDatabaseSnapshot } = require('./platform-state.cjs');
const { processIdentity, validateReleaseTarget, resolveReleaseTarget, processesOf, systemctl, unitProperties, NativeAdmission, waitFor, UpgradeJournal, assertDirectoryChain, acquireNativeLock } = require('./upgrade-admission.cjs');

const { sealPlatformSource, quarantineLegacyControl, protectLegacyArtifacts, sealLegacyArtifactTree, protectCaddy } = require('./platform-files.cjs');

function classifyLegacyApp(app, process) {
  if (['installing', 'uninstalling'].includes(app.status) || app.version === 'pending') return { busy: true, desired: 'stopped', pending: true, reason: 'operation_in_progress' };
  if (app.status === 'running' && process?.status === 'online') return { busy: false, desired: 'running', pending: false };
  if (app.status !== 'running' && (!process || ['stopped', 'errored'].includes(process.status))) return { busy: false, desired: 'stopped', pending: false };
  return { busy: false, desired: 'stopped', pending: true, reason: 'intent_conflict' };
}

function validateMigrationSelection(snapshot, selected = []) {
  for (const slug of selected) {
    appIdentity('1', slug);
    if (!snapshot.apps.some((app) => app.slug === slug)) throw new RuntimeError('unknown_migration_app');
  }
}

async function admitFrozenUpgrade({ control, inspect, journal, convert }) {
  let frozen = false;
  let committed = false;
  let commitAttempted = false;
  try {
    await control.preflight();
    await journal.write('admission_freezing');
    frozen = true; // A partial freeze must also be unwound on an admission failure.
    await control.freeze();
    await control.verifyFrozen();
    await journal.write('admission_frozen');
    const snapshot = await inspect();
    if (snapshot.busy) {
      await control.thaw();
      frozen = false;
      await journal.write('pending_busy', { snapshot });
      return { ready: false, phase: 'pending_busy', reasons: snapshot.reasons ?? ['operation_in_progress'] };
    }
    await control.prepareRestartBarrier?.();
    commitAttempted = true;
    await journal.write('commit_admitted', { snapshot });
    committed = true;
    await control.preventRestart();
    await control.verifyFrozen();
    await control.killFrozen();
    await control.verifyEmpty();
    await journal.write('legacy_stopped', { snapshot });
    return await convert(snapshot);
  } catch (error) {
    const reason = error instanceof RuntimeError ? error.code : 'upgrade_failed';
    // atomic rename may succeed before fsync (or its acknowledgement) fails.
    // Only a verified precommit journal permits removing restart barriers.
    if (commitAttempted && !committed) {
      try { committed = await journal.confirmCommit?.() !== false; }
      catch { committed = true; }
    }
    if (frozen && !committed) {
      try { await control.thaw(); }
      catch { await journal.write('admission_frozen', { reasons: ['thaw_failed'] }); return { ready: false, phase: 'admission_frozen', reasons: ['thaw_failed'] }; }
    }
    const phase = committed ? 'failed_stopped' : reason.includes('busy') ? 'pending_busy' : 'preflight_failed';
    await journal.write(phase, { reasons: [reason] });
    return { ready: false, phase, reasons: [reason] };
  }
}

/** Metadata only: no privileged dereference or recursive chown of app data. */
function inspectDataTree(directory) {
  const base = path.resolve(directory);
  const result = { bytes: 0, entries: 0 };
  const visit = (current) => {
    const stat = fs.lstatSync(current);
    result.entries++;
    if (stat.isSymbolicLink()) {
      const resolved = path.resolve(path.dirname(current), fs.readlinkSync(current));
      if (resolved !== base && !resolved.startsWith(base + path.sep)) throw new RuntimeError('external_symlink');
      return;
    }
    if (stat.isFile()) {
      if (stat.nlink !== 1) throw new RuntimeError('hardlink_refused');
      result.bytes += stat.size;
      return;
    }
    if (!stat.isDirectory()) throw new RuntimeError('special_file_refused');
    for (const name of fs.readdirSync(current)) visit(path.join(current, name));
  };
  visit(base);
  return result;
}

function launchAppHelper(store, record, operation, descriptor) {
  const key = require('node:crypto').randomBytes(12).toString('hex');
  const profile = store.profile(record, key, { kind: 'files', operation });
  const launch = buildLaunch(record, process.execPath, path.join(__dirname, 'run-app.cjs'), profile);
  const child = spawn(launch.command, launch.args, { env: launch.env, cwd: '/', stdio: ['ignore', 'pipe', 'pipe', ...(descriptor === undefined ? [] : [descriptor])] });
  const finish = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', async (code) => { await fsp.unlink(profile).catch(() => undefined); code === 0 ? resolve() : reject(new RuntimeError('app_data_operation_failed')); });
  });
  child.stdout.resume();
  child.stderr.resume();
  return { child, finish };
}

async function copyLegacyData(store, record, backup, legacy) {
  inspectDataTree(backup);
  const descriptor = fs.openSync(backup, fs.constants.O_RDONLY | fs.constants.O_DIRECTORY | fs.constants.O_NOFOLLOW);
  // The old release ran as UID 0. Only the trusted OS tar reader may retain
  // that UID; no capabilities, groups, loaders, hooks or legacy JS enter it.
  const launch = legacy.uid === 0 ? { command: '/usr/bin/setpriv', args: ['--reuid=0', '--regid=0', '--clear-groups', '--bounding-set=-all', '--inh-caps=-all', '--ambient-caps=-all', '--no-new-privs', '--'], env: CLEAN_ENV } : buildLaunch(legacy, '/usr/bin/tar', '', '');
  const args = [...launch.args.slice(0, launch.args.indexOf('--') + 1), '/usr/bin/tar', '--create', '--file=-', '--directory=/proc/self/fd/3', '--no-xattrs', '--no-acls', '.'];
  const reader = spawn(launch.command, args, { env: launch.env, cwd: '/', stdio: ['ignore', 'pipe', 'pipe', descriptor] });
  const code = (child) => new Promise((resolve, reject) => child.once('error', reject).once('close', resolve));
  const readerCode = code(reader);
  fs.closeSync(descriptor);
  const key = require('node:crypto').randomBytes(12).toString('hex');
  const profile = store.profile(record, key, { kind: 'files', operation: { op: 'extract', path: '.', strip: 0 } });
  const target = buildLaunch(record, process.execPath, path.join(__dirname, 'run-app.cjs'), profile);
  const extractor = spawn(target.command, target.args, { env: target.env, cwd: '/', stdio: ['ignore', 'pipe', 'pipe', 'pipe'] });
  const extractorCode = code(extractor);
  reader.stdout.pipe(extractor.stdio[3]);
  reader.stderr.resume(); extractor.stdout.resume(); extractor.stderr.resume();
  reader.stdout.on('error', () => extractor.stdio[3].destroy());
  extractor.stdio[3].on('error', () => undefined);
  try { if ((await Promise.all([readerCode, extractorCode])).some((value) => value !== 0)) throw new RuntimeError('data_copy_failed'); }
  finally { await fsp.unlink(profile).catch(() => undefined); }
}

async function convertSnapshot(options, snapshot, journal) {
  validateMigrationSelection(snapshot, options.keepStopped);
  const { root, source, service } = options;
  const store = new IdentityStore(root);
  assertDirectoryChain(root);
  assertDirectoryChain(path.join(root, 'apps'));
  quarantineLegacyControl(store, journal);
  store.initialize(service.name, options.caddySocket === undefined ? '/run/aioson/caddy/admin.sock' : options.caddySocket, source);
  const environment = fs.openSync(path.join(root, '.env'), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(environment);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024) throw new RuntimeError('unsafe_platform_environment');
    const body = fs.readFileSync(environment, 'utf8');
    const original = path.join(store.control, 'legacy-platform.env');
    if (!fs.existsSync(original)) {
      fs.writeFileSync(original, body, { mode: 0o600, flag: 'wx' });
      const backup = fs.openSync(original, 'r+'); try { fs.fsyncSync(backup); } finally { fs.closeSync(backup); }
    }
    const values = safePlatformEnvironment(parseEnv(body));
    const temporary = path.join(root, '.platform-env-' + require('node:crypto').randomBytes(12).toString('hex'));
    fs.writeFileSync(temporary, serializeEnvironment(values), { mode: 0o600, flag: 'wx' });
    fs.chownSync(temporary, service.uid, service.gid);
    const saved = fs.openSync(temporary, 'r+'); try { fs.fsyncSync(saved); } finally { fs.closeSync(saved); }
    fs.renameSync(temporary, path.join(root, '.env'));
    const directory = fs.openSync(root, 'r'); try { fs.fsyncSync(directory); } finally { fs.closeSync(directory); }
  } finally { fs.closeSync(environment); }
  if (!journal.value.controlInitialized) {
    const home = path.join(root, '.platform-home');
    const previous = fs.lstatSync(home, { throwIfNoEntry: false });
    if (previous) fs.renameSync(home, path.join(store.control, 'legacy-platform-home'));
  }
  ownedDirectory(path.join(root, '.platform-home'), service.uid, service.gid, 0o700);
  for (const name of ['logs', 'tarballs', 'ecosystem', 'locks', 'dumps']) sealLegacyArtifactTree(path.join(root, name), store, journal);
  sealLegacyArtifactTree(store.profiles, store, journal, true);
  sealLegacyArtifactTree(store.inbox, store, journal);
  const knownEntries = new Set(['apps', '.env', '.runtime-control', '.runtime-profiles', '.runtime-inbox', '.platform-home', '.pm2', 'ecosystem.config.cjs', 'logs', 'tarballs', 'ecosystem', 'locks', 'dumps']);
  for (const name of fs.readdirSync(root)) {
    if (knownEntries.has(name)) continue;
    const location = path.join(root, name); const stat = fs.lstatSync(location);
    if (name.startsWith('.untrusted-runtime-') && stat.isDirectory() && stat.uid === 0 && !(stat.mode & 0o077)) continue;
    if (stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1))) {
      fs.renameSync(location, path.join(store.control, 'legacy-artifacts', require('node:crypto').randomBytes(16).toString('hex')));
      journal.value.quarantinedArtifacts = (journal.value.quarantinedArtifacts || 0) + 1;
    } else {
      const fd = fs.openSync(location, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | (stat.isDirectory() ? fs.constants.O_DIRECTORY : 0));
      try { fs.fchownSync(fd, service.uid, service.gid); fs.fchmodSync(fd, stat.isDirectory() ? 0o700 : 0o600); } finally { fs.closeSync(fd); }
    }
  }
  await journal.write('legacy_stopped', { controlInitialized: true });
  store.writeState({ version: 1, ready: false, controlReady: false, phase: 'legacy_stopped', apps: journal.value.apps, snapshot });
  protectLegacyArtifacts(store);
  ownedDirectory(path.join(store.control, 'legacy'), 0, 0, 0o700);
  for (const app of snapshot.apps) {
    await convertApp(store, app, options.legacyIdentity || service, journal, options);
  }
  const known = new Set(snapshot.apps.map((app) => app.slug));
  const orphans = path.join(store.control, 'legacy-orphans');
  ownedDirectory(orphans, 0, 0, 0o700);
  for (const name of fs.readdirSync(path.join(root, 'apps'))) {
    if (known.has(name)) continue;
    const key = require('node:crypto').randomBytes(16).toString('hex');
    fs.renameSync(path.join(root, 'apps', name), path.join(orphans, key));
    journal.value.orphans ||= [];
    journal.value.orphans.push({ source: name, backup: key });
    await journal.write('legacy_stopped');
  }
  if (!options.immutableSource) sealPlatformSource(source, service);
  const apps = journal.value.apps;
  const pending = Object.values(apps).some((app) => app.phase !== 'files_ready' && app.phase !== 'protected' && app.phase !== 'restored');
  const state = { version: 1, ready: false, controlReady: !pending, phase: pending ? 'migration_pending' : 'protected_ready', apps, snapshot, admissionJournal: journal.file, quarantinedArtifacts: journal.value.quarantinedArtifacts || 0, quarantinedWorkspaces: journal.value.orphans?.length || 0 };
  store.writeState(state);
  atomicJson(path.join(store.control, 'upgrade.json'), journal.value);
  await journal.write(state.phase);
  const status = store.status();
  return { ...status, controlReady: state.controlReady, apps: Object.values(apps).map(({ appId, slug, phase, reason, desired }) => ({ ...status.apps.find((row) => row.appId === appId), appId, slug, phase, reason, desired })) };
}

async function convertApp(store, app, legacy, journal, options) {
  appIdentity(app.appId, app.slug);
  const workspace = path.join(store.root, 'apps', app.slug);
  if (path.resolve(app.installDir) !== workspace) throw new RuntimeError('legacy_workspace_mismatch');
  const backup = path.join(store.control, 'legacy', app.appId);
  const progress = journal.value.apps[app.appId] ?? { appId: app.appId, slug: app.slug, desired: app.desired, workers: app.workers, phase: 'discovered' };
  journal.value.apps[app.appId] = progress;
  if (['files_ready', 'protected', 'restored'].includes(progress.phase)) return;
  if (app.pending && !options.keepStopped?.includes(app.slug)) {
    progress.phase = 'failed'; progress.reason = app.reason || 'intent_conflict';
    await journal.write('legacy_stopped');
    return;
  }
  try {
    if (!fs.existsSync(backup)) {
      inspectDataTree(workspace);
      fs.renameSync(workspace, backup);
      progress.phase = 'quiesced';
      await journal.write('legacy_stopped');
    }
    const record = store.prepare(app.appId, app.slug, { migration: true });
    progress.phase = 'identity_ready';
    await journal.write('legacy_stopped');
    await launchAppHelper(store, record, { op: 'clear', path: '.' }).finish;
    ownedDirectory(path.join(record.workspace, '.home'), record.uid, record.gid, 0o700);
    ownedDirectory(path.join(record.workspace, '.tmp'), record.uid, record.gid, 0o700);
    await copyLegacyData(store, record, backup, legacy);
    ownedDirectory(record.workspace, record.uid, record.gid, 0o700);
    try { execFileSync('/usr/bin/sync', ['--file-system', '--', record.workspace], { env: CLEAN_ENV, stdio: 'ignore', timeout: 60000 }); }
    catch { throw new RuntimeError('data_sync_failed'); }
    record.phase = 'files_ready'; store.update(record);
    progress.phase = 'files_ready'; delete progress.reason;
    if (app.pending) progress.desired = 'stopped';
    await journal.write('legacy_stopped');
  } catch (error) {
    progress.phase = 'failed'; progress.reason = error instanceof RuntimeError ? error.code : 'data_conversion_failed';
    await journal.write('legacy_stopped');
  }
}

/** Read-only legacy RPC, under legacy UID; this never auto-spawns PM2. */
async function readLegacyPm2(root) {
  if (!fs.existsSync(path.join(root, '.pm2', 'rpc.sock'))) return [];
  const module = ['/usr/lib/node_modules/pm2', '/usr/local/lib/node_modules/pm2'].find((candidate) => fs.existsSync(candidate));
  if (!module) throw new RuntimeError('pm2_unavailable');
  const socket = require(path.join(module, 'node_modules/pm2-axon')).socket('req');
  const client = new (require(path.join(module, 'node_modules/pm2-axon-rpc')).Client)(socket);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(new RuntimeError('legacy_supervisor_unavailable')); }, 5000);
    socket.connect(path.join(root, '.pm2', 'rpc.sock'));
    client.call('getMonitorData', {}, (error, rows) => {
      clearTimeout(timer); socket.close();
      if (error || !Array.isArray(rows) || rows.length > 4096) { reject(new RuntimeError('legacy_supervisor_unavailable')); return; }
      resolve(rows.map((row) => ({ name: row.name, pid: row.pid, status: row.pm2_env?.status })));
    });
  });
}

function legacySupervisor(root, service) {
  if (service.uid === 0) throw new RuntimeError('external_release_admission_required');
  const launch = buildLaunch(service, process.execPath, __filename, '--read-legacy-pm2');
  try {
    const rows = JSON.parse(execFileSync(launch.command, [...launch.args, root], { env: CLEAN_ENV, encoding: 'utf8', timeout: 7000, maxBuffer: 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }));
    return rows.map((row) => ({ ...row, identity: row.pid > 1 ? processIdentity(row.pid) : null }));
  } catch { throw new RuntimeError('legacy_supervisor_unavailable'); }
}

function inspectAdmission(root, service, processes) {
  const snapshot = readDatabaseSnapshot(root);
  const reasons = [...snapshot.reasons];
  if (managementConnections(root, snapshot.apps.flatMap((app) => app.ports.map((entry) => entry.port)))) reasons.push('request_in_progress');
  for (const row of processes.filter((row) => row.pid > 1)) {
    const now = processIdentity(row.pid);
    if (!now || now.uid !== service.uid || now.start !== row.identity?.start || now.cgroup !== row.identity?.cgroup) reasons.push('legacy_process_changed_busy');
  }
  const apps = snapshot.apps.map((app) => ({ ...app, ...classifyLegacyApp(app, processes.find((row) => row.name === app.slug)) }));
  const platformNames = new Set(['core-api', 'panel', 'portal', 'caddy', 'app-runtime', 'aioson-auth']);
  for (const row of processes) if (row.status === 'online' && !platformNames.has(row.name) && !apps.some((app) => row.name === app.slug || row.name.startsWith(app.slug + '.worker.'))) reasons.push('unknown_legacy_process_busy');
  for (const app of apps) if (app.busy) reasons.push(`${app.slug}:operation_in_progress`);
  for (const entry of processesOf(service.uid)) {
    for (const fd of fs.readdirSync(`/proc/${entry.pid}/fd`)) {
      try {
        const target = fs.readlinkSync(`/proc/${entry.pid}/fd/${fd}`);
        const flags = parseInt(fs.readFileSync(`/proc/${entry.pid}/fdinfo/${fd}`, 'utf8').match(/^flags:\s+(\d+)/m)?.[1] || '0', 8);
        if ((flags & 3) && target.startsWith(path.join(root, 'apps') + '/')) reasons.push('open_app_writer_busy');
      } catch (error) { if (!['ENOENT', 'ESRCH'].includes(error.code)) reasons.push('writer_state_unknown'); }
    }
  }
  return { ...snapshot, apps, busy: reasons.length > 0, reasons: [...new Set(reasons)] };
}

function managementConnections(root, appPorts = []) {
  const env = parseEnv(fs.readFileSync(path.join(root, '.env'), 'utf8'));
  const ports = new Set([env.INTERNAL_API_PORT || '5181', env.PANEL_PORT || '3003', env.PORTAL_PORT || '3100', env.AUTH_PORT || '4000', ...appPorts].map(Number));
  for (const name of ['tcp', 'tcp6']) {
    const entries = fs.readFileSync(`/proc/net/${name}`, 'utf8').trim().split('\n').slice(1);
    for (const entry of entries) {
      const fields = entry.trim().split(/\s+/);
      if (fields[3] === '01' && ports.has(parseInt(fields[1].split(':')[1], 16))) return true;
    }
  }
  return false;
}

async function nativeUpgrade(options) {
  if (process.getuid?.() !== 0 || process.platform !== 'linux') throw new RuntimeError('root_linux_required');
  assertDirectoryChain(options.root);
  assertDirectoryChain(options.source);
  const service = account(options.serviceUser || 'aioson');
  if (!service || service.uid === 0) throw new RuntimeError('invalid_service_user');
  const journal = new UpgradeJournal(options.root, options.journalDirectory);
  const releaseLock = await acquireNativeLock(journal.directory);
  const lock = path.join(journal.directory, 'lock.json');
  let pidLockOwned = false;
  try {
    journal.reload();
    if (fs.existsSync(lock)) {
      const previous = readOwnedJson(lock);
      const live = processIdentity(previous.pid);
      if (live && live.start === previous.start) throw new RuntimeError('upgrade_busy');
      fs.unlinkSync(lock);
    }
    atomicJson(lock, processIdentity(process.pid)); pidLockOwned = true;
    const existing = new IdentityStore(options.root);
    let protectedUpgrade = journal.value.protectedUpgrade === true;
    let resuming = false;
    if (fs.existsSync(existing.statePath) && fs.lstatSync(existing.statePath).uid === 0) {
      const state = existing.state();
      resuming = state.ready === false && journal.value.controlInitialized === true;
      if (state.ready) {
        protectedUpgrade = true;
        if (!['commit_admitted', 'failed_stopped', 'legacy_stopped'].includes(journal.value.phase)) await journal.write('discovered', { protectedUpgrade: true, apps: {} });
      }
      const leases = path.join(existing.control, 'leases.json');
      if (fs.existsSync(leases) && readOwnedJson(leases).length) throw new RuntimeError('operation_recovery_required');
    }
    const finish = async (snapshot) => {
      if (!protectedUpgrade) return convertSnapshot({ ...options, service }, snapshot, journal);
      sealPlatformSource(options.source, service);
      await journal.write('upgrade_stopped');
      return { ready: true, phase: 'upgrade_stopped', reasons: [], apps: [] };
    };
    if (resuming) {
      for (const record of Object.values(existing.registry().apps).filter((record) => record.phase !== 'retired')) if (processesOf(record.uid).length) throw new RuntimeError('app_busy');
    }
    const stoppedPhase = ['legacy_stopped', 'protected_ready', 'migration_pending'].includes(journal.value.phase) || (resuming && journal.value.phase === 'pending_busy');
    if (stoppedPhase && processesOf(service.uid).length === 0) return finish(journal.value.snapshot);
    const control = new NativeAdmission({ root: options.root, service, journal });
    if (['admission_freezing', 'admission_frozen'].includes(journal.value.phase)) {
      control.targets = (journal.value.targets || []).map((target) => ({ ...target, directory: path.join('/sys/fs/cgroup', target.cgroup) }));
      await control.thaw();
      await journal.write('preflight');
    }
    if (['commit_admitted', 'failed_stopped'].includes(journal.value.phase)) {
      // A committed transition can only move forward. Never thaw on recovery.
      control.targets = (journal.value.targets || []).map((target) => ({ ...target, directory: path.join('/sys/fs/cgroup', target.cgroup) }));
      await control.verifyFrozen(); await control.preventRestart(); await control.killFrozen(); await control.verifyEmpty();
      await journal.write('legacy_stopped');
      return finish(journal.value.snapshot);
    }
    const rows = protectedUpgrade || resuming ? [] : legacySupervisor(options.root, service);
    return await admitFrozenUpgrade({ control, journal, inspect: () => {
      const current = protectedUpgrade || resuming ? readDatabaseSnapshot(options.root) : inspectAdmission(options.root, service, rows);
      const snapshot = resuming ? { ...journal.value.snapshot, busy: current.busy, reasons: current.reasons } : current;
      validateMigrationSelection(snapshot, options.keepStopped);
      if (managementConnections(options.root, snapshot.apps.flatMap((app) => (app.ports || []).map((entry) => entry.port)))) { snapshot.busy = true; snapshot.reasons.push('request_in_progress'); }
      if (protectedUpgrade || resuming) {
        const leases = path.join(existing.control, 'leases.json');
        if (fs.existsSync(leases) && readOwnedJson(leases).length) { snapshot.busy = true; snapshot.reasons.push('operation_in_progress'); }
        for (const record of Object.values(existing.registry().apps)) {
          for (const child of processesOf(record.uid)) if (!control.targets.some((target) => child.cgroup === target.cgroup || child.cgroup.startsWith(target.cgroup + '/'))) throw new RuntimeError('uncontrolled_app_process_busy');
        }
      }
      return snapshot;
    }, convert: async (snapshot) => {
      // Disable old PM2 autostart only after its frozen cgroup is empty.
      if (unitProperties(`pm2-${service.name}.service`).LoadState !== 'not-found') systemctl(['disable', `pm2-${service.name}.service`]);
      return finish(snapshot);
    } });
  } finally {
    try { if (pidLockOwned) fs.unlinkSync(lock); }
    finally { await releaseLock(); }
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === 'copy-platform-env') {
    if (process.getuid?.() !== 0) throw new RuntimeError('root_required');
    const service = account(args[3] || 'aioson');
    const source = fs.openSync(args[1], fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    let values;
    try {
      const stat = fs.fstatSync(source);
      if (!service || !stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024 || ![0, service.uid].includes(stat.uid)) throw new RuntimeError('unsafe_platform_environment');
      values = safePlatformEnvironment(parseEnv(fs.readFileSync(source, 'utf8')));
    } finally { fs.closeSync(source); }
    const temporary = args[2] + '.' + require('node:crypto').randomBytes(12).toString('hex');
    fs.writeFileSync(temporary, serializeEnvironment(values), { mode: 0o600, flag: 'wx' });
    fs.chownSync(temporary, service.uid, service.gid); fs.renameSync(temporary, args[2]);
    return;
  }
  if (args[0] === 'platform-env') {
    const fd = fs.openSync(args[1], fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    let values;
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1024 * 1024) throw new RuntimeError('unsafe_platform_environment');
      values = safePlatformEnvironment(parseEnv(fs.readFileSync(fd, 'utf8')));
    } finally { fs.closeSync(fd); }
    for (const [key, value] of Object.entries(values)) process.stdout.write(`${key}=${value}\0`);
    return;
  }
  if (args[0] === '--read-legacy-pm2') { console.log(JSON.stringify(await readLegacyPm2(args[1]))); return; }
  if (args[0]?.startsWith('release-')) { await releaseHelper(args[0]); return; }
  const value = (name, fallback) => { const inline = args.find((arg) => arg.startsWith(name + '=')); if (inline) return inline.slice(name.length + 1); const index = args.indexOf(name); return index < 0 ? fallback : args[index + 1]; };
  const options = { root: value('--root', '/opt/aioson/play-online'), source: value('--source', '/opt/aioson/play-online-src'), serviceUser: value('--service-user', 'aioson'), keepStopped: value('--keep-stopped', '').split(',').filter(Boolean) };
  if (args[0] === 'protect-caddy') { console.log(JSON.stringify(protectCaddy(options.root, options.serviceUser))); return; }
  if (args[0] === 'seal-source') {
    if (process.getuid?.() !== 0) throw new RuntimeError('root_required');
    const service = account(options.serviceUser);
    if (!service || service.uid === 0) throw new RuntimeError('invalid_service_user');
    sealPlatformSource(options.source, service); return;
  }
  if (!['native', 'status'].includes(args[0])) throw new RuntimeError('invalid_migration');
  const result = args[0] === 'status' ? new UpgradeJournal(options.root).value : await nativeUpgrade(options);
  // Never print snapshots, credentials, command lines or environment values.
  console.log(JSON.stringify({ ready: result.ready === true, phase: result.phase, reasons: result.reasons || [], apps: Array.isArray(result.apps) ? result.apps : Object.values(result.apps || {}).map(({ appId, slug, phase, reason, desired }) => ({ appId, slug, phase, reason, desired })), historicalExposure: 'possible_prior_exposure_secrets_not_rotated' }));
  if (!result.ready && !['protected_ready', 'migration_pending'].includes(result.phase)) process.exitCode = 1;
}

/** Invoked only by the external controller, in a NEW immutable image. */
async function releaseHelper(operation) {
  if (process.getuid?.() !== 0) throw new RuntimeError('root_required');
  const root = '/opt/aioson/play-online';
  const input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
  const journal = new UpgradeJournal(root);
  let result;
  if (operation === 'release-preflight') {
    verifyIsolationPrimitives(account('aioson'));
    if (!fs.existsSync('/sys/fs/cgroup/cgroup.controllers') || !/^[a-f0-9]{64}$/.test(input.containerId) || !Number.isSafeInteger(input.pid) || (input.pid !== 0 && input.pid < 2)) throw new RuntimeError('cgroup_v2_required');
    let target;
    if (input.pid === 0) {
      if (!['admission_freezing', 'pending_busy'].includes(journal.value.phase) || journal.value.admittedContainerId !== input.containerId) throw new RuntimeError('admission_required');
      target = resolveReleaseTarget(input, journal.value.target);
      const directory = path.join('/sys/fs/cgroup', target.cgroup);
      if (fs.existsSync(directory) && !/^populated 0$/m.test(fs.readFileSync(path.join(directory, 'cgroup.events'), 'utf8'))) throw new RuntimeError('legacy_processes_remaining');
    } else {
      const live = processIdentity(input.pid);
      if (live?.uid !== 0) throw new RuntimeError('host_user_namespace_profile_unsupported');
      target = validateReleaseTarget({ ...live, containerId: input.containerId }, input.containerId, processIdentity(process.pid));
      for (const file of ['cgroup.freeze', 'cgroup.kill', 'cgroup.events']) fs.accessSync(path.join('/sys/fs/cgroup', target.cgroup, file), fs.constants.R_OK | (file === 'cgroup.events' ? 0 : fs.constants.W_OK));
    }
    result = { supported: true, target, stopped: input.pid === 0 };
  } else if (operation === 'release-status') {
    result = journal.value;
  } else if (operation === 'release-completion') {
    result = { protected: journal.value.controlInitialized === true && new IdentityStore(root).state().ready === true };
  } else if (operation === 'release-boot-mark') {
    if (!['fresh_protected', 'protected_ready', 'migration_pending', 'legacy_stopped'].includes(journal.value.phase)) throw new RuntimeError('admission_required');
    await journal.write(journal.value.phase, { controlInitialized: true });
    result = { admitted: true };
  } else if (operation === 'release-boot-check') {
    const populated = (fs.existsSync(path.join(root, 'apps')) && fs.readdirSync(path.join(root, 'apps')).length > 0) || fs.existsSync(path.join(root, '.env')) || fs.existsSync(path.join(root, '.pm2'));
    if (populated && !['legacy_stopped', 'protected_ready', 'migration_pending', 'fresh_protected'].includes(journal.value.phase)) throw new RuntimeError('external_release_admission_required');
    if (!populated && journal.value.phase === 'discovered') await journal.write('fresh_protected');
    result = { admitted: true };
  } else if (operation === 'release-processes') {
    result = input.protectedImage && journal.value.controlInitialized ? [] : await readLegacyPm2(root);
  } else if (operation === 'release-journal') {
    if (!['admission_freezing', 'pending_busy', 'commit_admitted', 'legacy_stopped'].includes(input.phase)) throw new RuntimeError('invalid_migration');
    if (input.containerId !== undefined && !/^[a-f0-9]{64}$/.test(input.containerId)) throw new RuntimeError('invalid_migration');
    if (input.phase === 'admission_freezing') validateReleaseTarget(input.target, input.containerId, processIdentity(process.pid));
    if (input.replacement && (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(input.replacement.name) || !/^(?:no|always|unless-stopped|on-failure(?::[1-9][0-9]{0,9})?)$/.test(input.replacement.restart))) throw new RuntimeError('invalid_migration');
    await journal.write(input.phase, { ...(input.snapshot ? { snapshot: input.snapshot } : {}), ...(input.processes ? { processes: input.processes } : {}), ...(input.containerId ? { admittedContainerId: input.containerId } : {}), ...(input.target ? { target: input.target } : {}), ...(input.replacement ? { replacement: input.replacement } : {}) });
    result = { phase: journal.value.phase };
  } else if (operation === 'release-inspect') {
    let snapshot = readDatabaseSnapshot(root);
    if (managementConnections(root, snapshot.apps.flatMap((app) => (app.ports || []).map((entry) => entry.port)))) { snapshot.busy = true; snapshot.reasons.push('request_in_progress'); }
    const rows = input.processes;
    if (!Array.isArray(rows)) throw new RuntimeError('legacy_supervisor_unavailable');
    const controlled = input.protectedImage === true && journal.value.controlInitialized === true && fs.existsSync(path.join(root, '.runtime-control/state.json'));
    const protectedUpgrade = controlled && new IdentityStore(root).state().ready === true;
    const resuming = controlled && !protectedUpgrade;
    if (resuming) snapshot = { ...journal.value.snapshot, busy: snapshot.busy, reasons: snapshot.reasons, protectedUpgrade: false };
    validateMigrationSelection(snapshot, input.keepStopped);
    snapshot.protectedUpgrade = protectedUpgrade;
    snapshot.apps = snapshot.apps.map((app) => ({ ...app, ...(resuming ? {} : protectedUpgrade ? { desired: app.status === 'running' ? 'running' : 'stopped' } : classifyLegacyApp(app, rows.find((row) => row.name === app.slug))) }));
    if (controlled) {
      const leases = path.join(root, '.runtime-control/leases.json');
      if (fs.existsSync(leases) && readOwnedJson(leases).length) { snapshot.busy = true; snapshot.reasons.push('operation_in_progress'); }
    }
    if (snapshot.apps.some((app) => app.busy)) { snapshot.busy = true; snapshot.reasons.push('operation_in_progress'); }
    for (const app of snapshot.apps) {
      appIdentity(app.appId, app.slug);
      if (app.installDir !== path.join(root, 'apps', app.slug)) throw new RuntimeError('legacy_workspace_mismatch');
      inspectDataTree(app.installDir);
    }
    const oldGroup = processIdentity(1)?.cgroup;
    for (const pid of fs.readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
      const entry = processIdentity(pid);
      if (!entry || entry.zombie || entry.cgroup !== oldGroup || entry.pid === process.pid) continue;
      for (const fd of fs.readdirSync(`/proc/${pid}/fd`)) {
        try {
          const file = fs.readlinkSync(`/proc/${pid}/fd/${fd}`);
          const flags = parseInt(fs.readFileSync(`/proc/${pid}/fdinfo/${fd}`, 'utf8').match(/^flags:\s+(\d+)/m)?.[1] || '0', 8);
          if ((flags & 3) && snapshot.apps.some((app) => file.startsWith(app.installDir + '/'))) { snapshot.busy = true; snapshot.reasons.push('open_app_writer_busy'); }
        } catch (error) {
          if (!['ENOENT', 'ESRCH'].includes(error.code)) { snapshot.busy = true; snapshot.reasons.push('writer_state_unknown'); }
        }
      }
    }
    result = snapshot;
  } else if (operation === 'release-kill') {
    // The exact target is persisted before commit. A host reboot may leave
    // Docker's PID at zero or recycle the original PID into an unrelated unit.
    const target = resolveReleaseTarget(input, journal.value.target);
    const directory = path.join('/sys/fs/cgroup', target.cgroup);
    if (!['commit_admitted', 'legacy_stopped'].includes(journal.value.phase) || journal.value.admittedContainerId !== input.containerId) throw new RuntimeError('admission_required');
    if (fs.existsSync(directory)) {
      const events = fs.readFileSync(path.join(directory, 'cgroup.events'), 'utf8');
      if (!/^populated 0$/m.test(events)) {
        if (!/^frozen 1$/m.test(events)) throw new RuntimeError('freeze_unconfirmed');
        fs.writeFileSync(path.join(directory, 'cgroup.kill'), '1');
      }
    }
    await waitFor(() => !fs.existsSync(directory) || /^populated 0$/m.test(fs.readFileSync(path.join(directory, 'cgroup.events'), 'utf8')), 'legacy_processes_remaining');
    await journal.write('legacy_stopped');
    result = { phase: 'legacy_stopped' };
  } else if (operation === 'release-convert') {
    if (!['legacy_stopped', 'migration_pending', 'protected_ready'].includes(journal.value.phase)) throw new RuntimeError('admission_required');
    const service = account('aioson');
    if (journal.value.snapshot.protectedUpgrade) {
      await journal.write('protected_ready');
      result = { ready: false, controlReady: true, phase: 'protected_ready', apps: [] };
      console.log(JSON.stringify(result)); return;
    }
    // The old image ran every app as root. Only the tar reader retains that
    // UID, with zero capabilities; all application extraction uses new UIDs.
    result = await convertSnapshot({ root, source: '/opt/aioson/play-online-src', service, immutableSource: true, caddySocket: '/run/aioson/caddy/admin.sock', legacyIdentity: { uid: 0, gid: 0 }, keepStopped: input.keepStopped || [] }, journal.value.snapshot, journal);
  } else throw new RuntimeError('invalid_migration');
  console.log(JSON.stringify(result));
}

if (require.main === module) main().catch((error) => { console.error(JSON.stringify({ ready: false, reason: error instanceof RuntimeError ? error.code : 'upgrade_failed' })); process.exitCode = 1; });

module.exports = { admitFrozenUpgrade, classifyLegacyApp, validateMigrationSelection, inspectDataTree, parseEnv, safePlatformEnvironment, readDatabaseSnapshot, databaseClient, processIdentity, resolveReleaseTarget, processesOf, NativeAdmission, UpgradeJournal, readLegacyPm2, waitFor, convertSnapshot, convertApp, copyLegacyData, sealPlatformSource, protectLegacyArtifacts, assertDirectoryChain, nativeUpgrade, inspectAdmission, acquireNativeLock };
