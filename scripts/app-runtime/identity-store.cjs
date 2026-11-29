'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { RuntimeError, appIdentity } = require('./protocol.cjs');

function atomicJson(file, value, mode = 0o600, uid = 0, gid = 0) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  const fd = fs.openSync(temporary, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL, mode);
  try {
    fs.writeFileSync(fd, JSON.stringify(value));
    fs.fchownSync(fd, uid, gid);
    fs.fchmodSync(fd, mode);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  fs.renameSync(temporary, file);
  const directory = fs.openSync(path.dirname(file), fs.constants.O_RDONLY);
  try { fs.fsyncSync(directory); } finally { fs.closeSync(directory); }
}

function ownedDirectory(directory, uid, gid, mode) {
  fs.mkdirSync(directory, { recursive: true, mode });
  const stat = fs.lstatSync(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new RuntimeError('unsafe_directory');
  if (fs.existsSync('/usr/bin/setfacl')) execFileSync('/usr/bin/setfacl', ['--remove-all', '--remove-default', '--', directory], { stdio: 'ignore' });
  fs.chownSync(directory, uid, gid);
  fs.chmodSync(directory, mode);
}

function account(name) {
  try {
    const fields = execFileSync('/usr/bin/getent', ['passwd', name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(':');
    return { name: fields[0], uid: Number(fields[2]), gid: Number(fields[3]), home: fields[5] };
  } catch { return null; }
}

function readOwnedJson(file) {
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.uid !== 0 || (stat.mode & 0o022) || stat.nlink !== 1) throw new RuntimeError('unsafe_control_file');
    return JSON.parse(fs.readFileSync(fd, 'utf8'));
  } finally { fs.closeSync(fd); }
}

function verifyIsolationPrimitives(service) {
  if (!service || service.uid === 0) throw new RuntimeError('invalid_service_user');
  for (const command of ['/usr/bin/setpriv', '/usr/bin/tar', '/usr/bin/setfacl', '/usr/bin/getfacl', '/usr/bin/sync', '/usr/bin/flock', '/usr/sbin/useradd', '/usr/sbin/groupadd']) if (!fs.existsSync(command)) throw new RuntimeError('isolation_primitives_unavailable');
  try {
    execFileSync('/usr/bin/setpriv', [`--reuid=${service.uid}`, `--regid=${service.gid}`, '--clear-groups', '--bounding-set=-all', '--inh-caps=-all', '--ambient-caps=-all', '--no-new-privs', '--', process.execPath, '-e', "const fs=require('fs');const s=fs.readFileSync('/proc/self/status','utf8');if(process.getuid()===0||!/^NoNewPrivs:\\s+1$/m.test(s)||!/^CapEff:\\s+0+$/m.test(s)||!/^CapBnd:\\s+0+$/m.test(s))process.exit(1)"], { env: { PATH: '/usr/local/bin:/usr/bin:/bin' }, stdio: 'ignore', timeout: 5000 });
  } catch { throw new RuntimeError('isolation_primitives_unavailable'); }
}

class IdentityStore {
  constructor(root) {
    this.root = path.resolve(root);
    this.control = path.join(this.root, '.runtime-control');
    this.registryPath = path.join(this.control, 'identities.json');
    this.configPath = path.join(this.control, 'config.json');
    this.statePath = path.join(this.control, 'state.json');
    this.profiles = path.join(this.root, '.runtime-profiles');
    this.inbox = path.join(this.root, '.runtime-inbox');
  }

  initialize(serviceUser, caddySocket, sourceDir = '/opt/aioson/play-online-src') {
    if (process.getuid?.() !== 0) throw new RuntimeError('root_required');
    const service = account(serviceUser);
    if (!service || service.uid === 0) throw new RuntimeError('invalid_service_user');
    let primitivesReady = true;
    try { verifyIsolationPrimitives(service); } catch { primitivesReady = false; }
    ownedDirectory(this.root, 0, service.gid, 0o751);
    ownedDirectory(this.control, 0, 0, 0o700);
    ownedDirectory(this.profiles, 0, 0, 0o711);
    ownedDirectory(this.inbox, 0, service.gid, 0o750);
    ownedDirectory(path.join(this.root, 'apps'), 0, service.gid, 0o751);
    for (const name of ['logs', 'tarballs', 'ecosystem', 'locks', 'dumps']) {
      ownedDirectory(path.join(this.root, name), service.uid, service.gid, 0o700);
    }
    ownedDirectory(path.join(this.root, 'logs', 'platform'), service.uid, service.gid, 0o700);
    ownedDirectory(path.join(this.root, '.platform-home'), service.uid, service.gid, 0o700);
    if (service.home === this.root) execFileSync('/usr/sbin/usermod', ['--home', path.join(this.root, '.platform-home'), service.name], { stdio: 'ignore' });
    // Management can boot while execution is blocked. No app file/command
    // operation is admitted until these primitives have passed initialization.
    atomicJson(this.configPath, { version: 1, serviceUser, serviceUid: service.uid, serviceGid: service.gid, caddySocket, sourceDir, primitivesReady });
    if (!fs.existsSync(this.registryPath)) atomicJson(this.registryPath, { version: 1, apps: {} });
    if (!fs.existsSync(this.statePath)) {
      const legacy = fs.readdirSync(path.join(this.root, 'apps')).filter((name) => !name.startsWith('.'));
      atomicJson(this.statePath, { version: 1, ready: legacy.length === 0, phase: legacy.length ? 'migration_required' : 'protected', legacy });
    }
    return this.status();
  }

  config() { return readOwnedJson(this.configPath); }
  registry() { return readOwnedJson(this.registryPath); }
  state() { return readOwnedJson(this.statePath); }
  writeState(state) { atomicJson(this.statePath, { ...state, version: 1 }); }
  save(registry) { atomicJson(this.registryPath, registry); }

  status(control = false) {
    const config = this.config();
    const state = this.state();
    const reasons = [];
    if (config.primitivesReady !== true) reasons.push('isolation_primitives_unavailable');
    if (!fs.existsSync('/usr/bin/setfacl') || !fs.existsSync('/usr/bin/getfacl')) reasons.push('acl_tools_unavailable');
    if (!state.ready && !(control && state.controlReady)) reasons.push(state.phase || 'migration_required');
    try {
      const source = fs.lstatSync(config.sourceDir || '/opt/aioson/play-online-src');
      if (!source.isDirectory() || source.isSymbolicLink() || ![0, config.serviceUid].includes(source.uid) || (source.mode & 0o002)) reasons.push('unsafe_platform_source');
      const env = fs.lstatSync(path.join(this.root, '.env'));
      if (!env.isFile() || env.isSymbolicLink() || env.nlink !== 1 || ![0, config.serviceUid].includes(env.uid) || (env.mode & 0o077)) reasons.push('unsafe_platform_environment');
    } catch { reasons.push('platform_files_unavailable'); }
    if (!fs.existsSync('/usr/bin/setpriv')) reasons.push('setpriv_unavailable');
    try {
      for (const name of ['tcp', 'tcp6']) if (fs.readFileSync(`/proc/net/${name}`, 'utf8').trim().split('\n').slice(1).some((line) => { const fields = line.trim().split(/\s+/); return fields[3] === '0A' && parseInt(fields[1].split(':')[1], 16) === 2019; })) reasons.push('local_caddy_tcp_admin_available');
    } catch { reasons.push('network_boundary_unavailable'); }
    for (const record of Object.values(this.registry().apps).filter((record) => record.phase !== 'retired')) {
      try { this.validateAccount(record); } catch { reasons.push(`identity_conflict:${record.slug}`); }
    }
    const leases = path.join(this.control, 'leases.json');
    if (fs.existsSync(leases) && readOwnedJson(leases).some(([, lease]) => lease.recovered)) reasons.push('operation_recovery_required');
    if (config.caddySocket) {
      try {
        const stat = fs.lstatSync(config.caddySocket);
        const parent = fs.lstatSync(path.dirname(config.caddySocket));
        if (!stat.isSocket() || stat.gid !== config.serviceGid || (stat.mode & 0o007) || !parent.isDirectory() || parent.isSymbolicLink() || (parent.mode & 0o007)) reasons.push('unsafe_caddy_socket');
        const acl = execFileSync('/usr/bin/getfacl', ['--absolute-names', '--omit-header', config.caddySocket, path.dirname(config.caddySocket)], { encoding: 'utf8', timeout: 2000, maxBuffer: 16384, stdio: ['ignore', 'pipe', 'ignore'] });
        if (/^(?:user|group):[^:]+:|^default:/m.test(acl)) reasons.push('unsafe_caddy_acl');
      } catch { reasons.push('caddy_unavailable'); }
    }
    return { version: 1, ready: reasons.length === 0, controlReady: state.controlReady === true || state.ready === true, phase: state.phase, reasons,
      historicalExposure: state.snapshot ? 'possible_prior_exposure_secrets_not_rotated' : undefined,
      quarantinedArtifacts: state.quarantinedArtifacts || 0, quarantinedWorkspaces: state.quarantinedWorkspaces || 0,
      apps: [...Object.values(this.registry().apps).filter((record) => record.phase !== 'retired').map(({ appId, slug, uid, gid, phase }) => ({ appId, slug, uid, gid, phase: state.apps?.[appId]?.phase || phase, desired: state.apps?.[appId]?.desired, reason: state.apps?.[appId]?.reason })),
        ...Object.values(state.apps || {}).filter((record) => !this.registry().apps[record.appId]).map(({ appId, slug, phase, desired, reason }) => ({ appId, slug, phase, desired, reason }))] };
  }

  requireReady() {
    const status = this.status();
    if (!status.ready) throw new RuntimeError('runtime_not_ready', status.reasons.join(', '));
  }

  requireControl() {
    const status = this.status(true);
    if (!status.ready) throw new RuntimeError('runtime_not_ready', status.reasons.join(', '));
  }

  get(appId, slug) {
    appIdentity(appId, slug);
    const record = this.registry().apps[appId];
    if (!record || record.slug !== slug || record.phase === 'retired') throw new RuntimeError('unknown_app');
    this.validateAccount(record);
    return record;
  }

  validateAccount(record) {
    const current = account(record.user);
    const config = this.config();
    if (!current || current.uid !== record.uid || current.gid !== record.gid || current.uid === 0 || current.uid === config.serviceUid || current.gid === config.serviceGid) throw new RuntimeError('identity_conflict');
  }

  prepare(appId, slug, internal = {}) {
    if (!internal.migration) this.requireReady();
    appIdentity(appId, slug);
    const registry = this.registry();
    const pending = registry.apps[appId];
    if (pending && pending.slug !== slug) throw new RuntimeError('app_identity_conflict');
    if (pending && pending.phase !== 'allocating') return this.get(appId, slug);
    if (!pending && Object.values(registry.apps).some((entry) => entry.slug === slug && entry.phase !== 'retired')) throw new RuntimeError('app_identity_conflict');
    const user = `aplay-${BigInt(appId).toString(36)}`;
    const workspace = path.join(this.root, 'apps', slug);
    if (!pending && fs.existsSync(workspace)) throw new RuntimeError('migration_required');
    if (!pending && account(user)) throw new RuntimeError('identity_conflict');
    if (!pending) {
      let uid = 50000;
      const reserved = new Set(Object.values(registry.apps).map((entry) => entry.uid));
      const used = (database, value) => {
        try { execFileSync('/usr/bin/getent', [database, String(value)], { stdio: 'ignore' }); return true; } catch { return false; }
      };
      while (reserved.has(uid) || used('passwd', uid) || used('group', uid)) uid++;
      if (uid > 60000) throw new RuntimeError('identity_capacity');
      registry.apps[appId] = { appId, slug, user, uid, gid: uid, workspace, phase: 'allocating', processes: [] };
      this.save(registry);
    }
    this.ensureAccount(registry.apps[appId]);
    const created = account(user);
    if (!created) throw new RuntimeError('account_creation_failed');
    const record = { appId, slug, user, uid: created.uid, gid: created.gid, workspace, phase: internal.migration ? 'identity_ready' : 'protected', processes: [] };
    this.validateAccount(record);
    ownedDirectory(workspace, record.uid, record.gid, 0o700);
    ownedDirectory(path.join(workspace, '.home'), record.uid, record.gid, 0o700);
    ownedDirectory(path.join(workspace, '.tmp'), record.uid, record.gid, 0o700);
    const service = this.config();
    ownedDirectory(path.join(this.root, 'logs', slug), service.serviceUid, service.serviceGid, 0o700);
    registry.apps[appId] = record;
    this.save(registry);
    return record;
  }

  ensureAccount(record) {
    const current = account(record.user);
    if (current) { this.validateAccount(record); return; }
    try {
      try { execFileSync('/usr/bin/getent', ['passwd', String(record.uid)], { stdio: 'ignore' }); throw new RuntimeError('identity_conflict'); }
      catch (error) { if (error instanceof RuntimeError) throw error; }
      let group;
      try { group = execFileSync('/usr/bin/getent', ['group', String(record.gid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(':'); } catch { /* New image: rehydrate the reserved group. */ }
      if (group && group[0] !== record.user) throw new RuntimeError('identity_conflict');
      if (!group) execFileSync('/usr/sbin/groupadd', ['--gid', String(record.gid), record.user], { stdio: 'ignore' });
      execFileSync('/usr/sbin/useradd', ['--no-create-home', '--uid', String(record.uid), '--gid', String(record.gid), '--home-dir', path.join(record.workspace, '.home'), '--shell', '/usr/sbin/nologin', record.user], { stdio: 'ignore' });
      this.validateAccount(record);
    } catch (error) { if (error instanceof RuntimeError) throw error; throw new RuntimeError('account_creation_failed'); }
  }

  update(record) {
    const registry = this.registry();
    if (registry.apps[record.appId]?.slug !== record.slug) throw new RuntimeError('unknown_app');
    registry.apps[record.appId] = record;
    this.save(registry);
  }

  profile(record, key, content) {
    if (!/^[a-f0-9]{24}$/.test(key)) throw new RuntimeError('invalid_profile');
    const file = path.join(this.profiles, `${record.appId}-${key}.json`);
    atomicJson(file, { ...content, uid: record.uid, gid: record.gid, cwd: record.workspace, home: path.join(record.workspace, '.home'), tmp: path.join(record.workspace, '.tmp') }, 0o640, 0, record.gid);
    return file;
  }
}

module.exports = { IdentityStore, atomicJson, ownedDirectory, account, readOwnedJson, verifyIsolationPrimitives };
