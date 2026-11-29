'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const { createHash, randomUUID, randomBytes } = require('node:crypto');
const { IdentityStore, atomicJson, readOwnedJson } = require('./identity-store.cjs');
const { VERSION, MAX_FRAME, MAX_OUTPUT, RuntimeError, validateRequest, buildLaunch } = require('./protocol.cjs');

const ROOT = '/opt/aioson/play-online';
const SOCKET = '/run/aioson/app-runtime.sock';
const pm = (raw, method, ...args) => new Promise((resolve, reject) => raw[method](...(method === 'dump' ? [true, ...args] : args), (error, value) => error ? reject(new RuntimeError('supervisor_failed')) : resolve(value)));

function loadPm2(store) {
  const home = path.join(store.control, 'pm2');
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  // PM2 forks its daemon from this environment. No root Play secret or
  // caller-provided loader option may enter that daemon or its launchers.
  process.env = { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: store.control, USER: 'root', LOGNAME: 'root', LANG: 'C.UTF-8', PM2_HOME: home };
  const module = ['/usr/lib/node_modules/pm2', '/usr/local/lib/node_modules/pm2'].find((candidate) => fs.existsSync(candidate));
  if (!module) throw new RuntimeError('pm2_unavailable');
  let parent = module;
  while (parent !== '/') {
    const stat = fs.lstatSync(parent);
    if (stat.uid !== 0 || (stat.mode & 0o022) || stat.isSymbolicLink()) throw new RuntimeError('unsafe_pm2_module');
    parent = path.dirname(parent);
  }
  return require(module);
}

function privateName(record, name) {
  return `app-${record.appId}-${createHash('sha256').update(name).digest('hex').slice(0, 24)}`;
}

function publicProcess(record, descriptor, raw) {
  if (!raw) return null;
  return {
    name: descriptor.name, pmId: raw.pm_id ?? -1, status: raw.pm2_env?.status ?? 'errored',
    restartTime: raw.pm2_env?.restart_time ?? 0, unstableRestarts: raw.pm2_env?.unstable_restarts ?? 0,
    ...(typeof raw.monit?.memory === 'number' ? { memoryBytes: raw.monit.memory } : {}),
  };
}

function secureLogDirectory(store, directory) {
  const base = path.join(store.root, 'logs');
  const relative = path.relative(base, directory);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new RuntimeError('unsafe_log_path');
  const config = store.config();
  let current = base;
  for (const part of ['', ...relative.split(path.sep).filter(Boolean)]) {
    if (part) current = path.join(current, part);
    if (!fs.existsSync(current)) fs.mkdirSync(current, { mode: 0o700 });
    const stat = fs.lstatSync(current);
    if (!stat.isDirectory() || stat.isSymbolicLink() || ![0, config.serviceUid].includes(stat.uid)) throw new RuntimeError('unsafe_log_path');
    fs.chownSync(current, config.serviceUid, config.serviceGid); fs.chmodSync(current, 0o700);
  }
  for (const name of ['stdout.log', 'stderr.log']) {
    const location = path.join(directory, name);
    const previous = fs.lstatSync(location, { throwIfNoEntry: false });
    if (previous && (!previous.isFile() || previous.nlink !== 1 || ![0, config.serviceUid].includes(previous.uid))) throw new RuntimeError('unsafe_log_file');
    const fd = fs.openSync(location, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_APPEND | fs.constants.O_NOFOLLOW, 0o600);
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1 || ![0, config.serviceUid].includes(stat.uid)) throw new RuntimeError('unsafe_log_file');
      fs.fchownSync(fd, config.serviceUid, config.serviceGid); fs.fchmodSync(fd, 0o600);
    } finally { fs.closeSync(fd); }
  }
}

class Broker {
  constructor(store, raw) {
    this.store = store;
    this.raw = raw;
    this.jobs = new Map();
    this.leases = new Map();
    this.leasePath = path.join(store.control || '/', 'leases.json');
    if (store.control && fs.existsSync(this.leasePath)) {
      this.leases = new Map(readOwnedJson(this.leasePath).map(([slug, lease]) => [slug, { ...lease, recovered: true }]));
      this.saveLeases();
    }
    this.uploads = new Map();
    this.subscribers = new Set();
    this.expectedStops = new Map();
  }

  async connect() {
    await pm(this.raw, 'connect');
    const bus = await pm(this.raw, 'launchBus');
    bus.on('process:event', (packet) => {
      const name = packet.process?.name;
      if (!name) return;
      for (const record of Object.values(this.store.registry().apps)) {
        const descriptor = record.processes?.find((entry) => entry.privateName === name);
        if (descriptor) {
          const expectedUntil = this.expectedStops.get(name) ?? 0;
          const manually = packet.manually === true || expectedUntil >= Date.now();
          if (packet.event === 'exit') this.expectedStops.delete(name);
          const event = { name: descriptor.name, event: packet.event, manually, at: typeof packet.at === 'number' ? packet.at : Date.now() };
          for (const send of this.subscribers) send({ type: 'event', data: event });
          return;
        }
      }
    });
  }

  checkLease(request) {
    const lease = this.leases.get(request.slug);
    const readonly = request.action === 'describe' || (request.action === 'files' && ['read', 'exists', 'list', 'stat'].includes(request.data?.op));
    if (!readonly && !lease) throw new RuntimeError('lease_required');
    if (request.lease && (!lease || lease.token !== request.lease)) throw new RuntimeError('invalid_lease');
    if (lease && lease.token !== request.lease) throw new RuntimeError('app_busy');
    if (lease?.recovered) throw new RuntimeError('operation_recovery_required');
  }

  saveLeases() { if (this.store.control) atomicJson(this.leasePath, [...this.leases]); }

  reconcileLeaseOwners() {
    let changed = false;
    for (const lease of this.leases.values()) {
      if (!lease.owner || lease.recovered) continue;
      const current = require('./upgrade.cjs').processIdentity(lease.owner.pid);
      if (!current || current.start !== lease.owner.start || current.uid !== lease.owner.uid || current.zombie) { lease.recovered = true; changed = true; }
    }
    if (changed) this.saveLeases();
  }

  async handle(request, send) {
    const { action, appId, slug, data } = validateRequest(request);
    this.reconcileLeaseOwners();
    if (action === 'status') return { ...this.store.status(), operations: [...this.leases].map(([slug, lease]) => ({ slug, purpose: lease.purpose, jobs: lease.jobs, recovered: lease.recovered === true })) };
    if (action === 'events') return null;
    if (action === 'migration') return this.migration(data);
    if (action === 'list') {
      const list = await pm(this.raw, 'list');
      return Object.values(this.store.registry().apps).flatMap((record) => (record.processes ?? []).map((entry) => publicProcess(record, entry, list.find((row) => row.name === entry.privateName))).filter(Boolean));
    }
    if (action === 'dump') { await pm(this.raw, 'dump'); return true; }
    if (action === 'lease') {
      if (data.purpose === 'migration') {
        this.store.requireControl();
        if (!Object.values(this.store.registry().apps).some((record) => record.slug === data.slug && record.phase !== 'retired')) throw new RuntimeError('unknown_app');
      } else this.store.requireReady();
      if (this.leases.has(data.slug)) throw new RuntimeError('app_busy');
      const token = randomUUID();
      const owner = data.ownerPid === undefined ? undefined : require('./upgrade.cjs').processIdentity(data.ownerPid);
      if (data.ownerPid !== undefined && (!owner || ![0, this.store.config().serviceUid].includes(owner.uid))) throw new RuntimeError('invalid_lease_owner');
      this.leases.set(data.slug, { token, purpose: data.purpose, jobs: 0, generation: Date.now(), ...(owner ? { owner: { pid: owner.pid, start: owner.start, uid: owner.uid } } : {}) });
      this.saveLeases();
      return { token };
    }
    if (action === 'release') {
      const lease = this.leases.get(data.slug);
      if (!lease || lease.token !== data.token) throw new RuntimeError('invalid_lease');
      if (lease.jobs > 0) { lease.recovered = true; this.saveLeases(); throw new RuntimeError('app_busy'); }
      const record = this.store.registry().apps[lease.appId];
      if (record && await this.hasUnmanagedProcesses(record)) { lease.recovered = true; this.saveLeases(); throw new RuntimeError('app_busy'); }
      this.leases.delete(data.slug);
      this.saveLeases();
      return true;
    }
    this.checkLease(request);
    if (action === 'prepare') {
      const migration = this.leases.get(slug)?.purpose === 'migration';
      const current = this.store.registry().apps[appId];
      if (!migration && (!current || current.phase === 'allocating')) require('./platform-state.cjs').assertDatabaseIdentity(this.store.root, appId, slug);
      const record = migration ? this.store.get(appId, slug) : this.store.prepare(appId, slug);
      const lease = this.leases.get(slug);
      if (lease) { lease.appId = appId; this.saveLeases(); }
      return { appId: record.appId, slug: record.slug };
    }
    const record = this.store.get(appId, slug);
    const activeLease = this.leases.get(slug);
    if (activeLease && activeLease.appId !== appId) { activeLease.appId = appId; this.saveLeases(); }
    if (action === 'describe') {
      const entry = record.processes.find((entry) => entry.name === (data.name ?? slug));
      if (!entry) return null;
      const raw = await pm(this.raw, 'describe', entry.privateName);
      return publicProcess(record, entry, raw[0]);
    }
    if (activeLease?.purpose === 'migration' && ['files', 'configure'].includes(action)) this.store.requireControl();
    else this.store.requireReady();
    switch (action) {
      case 'run': return this.run(record, { command: data.command, args: data.args, env: data.env ?? {} }, send, data.timeoutMs);
      case 'files': return this.file(record, data, send);
      case 'configure': return this.configure(record, data.processes);
      case 'start': return this.start(record, data.names);
      case 'stop': return this.stop(record, data.name ?? slug);
      case 'restart': await this.stop(record, data.name ?? slug); return this.start(record, [data.name ?? slug]);
      case 'remove': return this.remove(record);
      case 'remove_process': return this.removeProcess(record, data.name);
      case 'purge': {
        await this.remove(record);
        await this.file(record, { op: 'clear', path: '.' }, send);
        // Only rmdir on the exact registered root. Recursive traversal ran as the app.
        const stat = await fsp.lstat(record.workspace);
        if (!stat.isDirectory() || stat.isSymbolicLink() || stat.uid !== record.uid) throw new RuntimeError('unsafe_workspace');
        await fsp.rmdir(record.workspace);
        record.phase = 'retired';
        this.store.update(record);
        return true;
      }
      case 'upload': return this.upload(record, data);
      case 'extract': return this.extract(record, data, send);
      default: throw new RuntimeError('unsupported_operation');
    }
  }

  async migration(data) {
    if (data.op === 'status') return this.store.status();
    if (data.op === 'recover') {
      if ([...this.leases.values()].some((lease) => !lease.recovered) || this.jobs.size) throw new RuntimeError('app_busy');
      const snapshot = require('./upgrade.cjs').readDatabaseSnapshot(this.store.root);
      if (snapshot.busy) throw new RuntimeError('database_operation_in_progress');
      for (const record of Object.values(this.store.registry().apps).filter((record) => record.phase !== 'retired')) if (await this.hasUnmanagedProcesses(record)) throw new RuntimeError('app_busy');
      this.leases.clear(); this.saveLeases();
      return this.store.status();
    }
    this.store.requireControl();
    if (this.leases.size || this.jobs.size) throw new RuntimeError('app_busy');
    const state = this.store.state();
    if (['fail', 'protect'].includes(data.op) && state.ready) throw new RuntimeError('migration_not_pending');
    if (data.op === 'fail') {
      const record = this.store.get(data.appId, data.slug);
      state.apps ||= {};
      state.apps[record.appId] = { ...(state.apps[record.appId] || {}), appId: record.appId, slug: record.slug, phase: 'files_ready', reason: data.reason };
      this.store.writeState(state);
    } else if (data.op === 'protect') {
      const record = this.store.get(data.appId, data.slug);
      if (!record.processes.some((entry) => entry.name === record.slug)) throw new RuntimeError('profile_required');
      record.phase = 'protected'; this.store.update(record);
      if (state.apps?.[record.appId]) { state.apps[record.appId].phase = 'protected'; delete state.apps[record.appId].reason; }
      this.store.writeState(state);
    } else {
      if (Object.values(this.store.registry().apps).some((record) => !['protected', 'retired'].includes(record.phase))) throw new RuntimeError('migration_pending');
      if (Object.values(state.apps || {}).some((record) => !['protected', 'restored'].includes(record.phase))) throw new RuntimeError('migration_pending');
      state.ready = true; state.controlReady = true; state.phase = 'protected';
      this.store.writeState(state);
    }
    return this.store.status();
  }

  async run(record, profile, send, timeoutMs = 600000, descriptor) {
    const key = randomBytes(12).toString('hex');
    const file = this.store.profile(record, key, profile);
    const launch = buildLaunch(record, process.execPath, path.join(__dirname, 'run-app.cjs'), file);
    const lease = this.leases.get(record.slug);
    if (lease) { lease.jobs++; lease.appId = record.appId; this.saveLeases(); }
    try {
      return await new Promise((resolve, reject) => {
        const child = spawn(launch.command, launch.args, { cwd: '/', env: launch.env, detached: true, stdio: ['ignore', 'pipe', 'pipe', ...(descriptor === undefined ? [] : [descriptor])] });
        this.jobs.set(key, { child, appId: record.appId });
        let bytes = 0;
        let overflow = false;
        let timedOut = false;
        const startedAt = Date.now();
        const signal = (name) => this.signalGroup(record, child.pid, name);
        const timer = setTimeout(() => { timedOut = true; signal('TERM'); setTimeout(() => signal('KILL'), 1500).unref(); }, timeoutMs);
        const stream = (type, buffer) => {
          bytes += buffer.length;
          if (bytes > MAX_OUTPUT) { overflow = true; signal('KILL'); return; }
          for (let offset = 0; offset < buffer.length; offset += 48 * 1024) send({ type, data: buffer.subarray(offset, offset + 48 * 1024).toString('base64') });
        };
        child.stdout.on('data', (buffer) => stream('stdout', buffer));
        child.stderr.on('data', (buffer) => stream('stderr', buffer));
        child.once('error', () => { clearTimeout(timer); this.jobs.delete(key); reject(new RuntimeError('launch_failed')); });
        child.once('close', (code) => {
          clearTimeout(timer);
          this.jobs.delete(key);
          resolve({ exitCode: overflow ? 125 : timedOut ? 124 : code ?? 1, durationMs: Date.now() - startedAt });
        });
      });
    } finally {
      if (lease) { lease.jobs--; this.saveLeases(); }
      await fsp.unlink(file).catch(() => undefined);
    }
  }

  signalGroup(record, pid, signal) {
    if (!Number.isSafeInteger(pid) || pid < 2) return;
    // Permission checks happen as this app, including in a PID-reuse race.
    const launch = buildLaunch(record, '/usr/bin/kill', '', '');
    const separator = launch.args.indexOf('--');
    try { execFileSync(launch.command, [...launch.args.slice(0, separator + 1), '/usr/bin/kill', `-${signal}`, '--', `-${pid}`], { env: launch.env, stdio: 'ignore', timeout: 3000 }); } catch { /* Exited or permission denied. */ }
  }

  async file(record, operation, send) {
    const output = [];
    const result = await this.run(record, { kind: 'files', operation }, (frame) => {
      if (frame.type === 'stdout') output.push(Buffer.from(frame.data, 'base64'));
      else send(frame);
    }, 30000);
    if (result.exitCode !== 0) throw new RuntimeError('file_operation_failed');
    return JSON.parse(Buffer.concat(output).toString('utf8')).result;
  }

  async configure(record, processes) {
    const retained = new Set(processes.map((entry) => entry.name));
    for (const entry of [...record.processes]) if (!retained.has(entry.name)) await this.removeProcess(record, entry.name);
    for (const entry of processes) {
      const key = createHash('sha256').update(entry.name).digest('hex').slice(0, 24);
      const file = this.store.profile(record, key, { command: entry.command, args: entry.args, env: entry.env ?? {} });
      const descriptor = { name: entry.name, key, file, privateName: privateName(record, entry.name), maxMemory: entry.maxMemory ?? '512M' };
      const previous = record.processes.findIndex((row) => row.name === entry.name);
      if (previous >= 0) record.processes[previous] = descriptor;
      else record.processes.push(descriptor);
    }
    const names = new Set(processes.map((entry) => entry.name));
    record.processes = record.processes.filter((entry) => names.has(entry.name));
    this.store.update(record);
    return true;
  }

  async start(record, names) {
    if (await this.hasUnmanagedProcesses(record)) throw new RuntimeError('app_busy');
    const wanted = names ?? record.processes.map((entry) => entry.name);
    for (const name of wanted) {
      const entry = record.processes.find((entry) => entry.name === name);
      if (!entry) throw new RuntimeError('unknown_process');
      if ((await pm(this.raw, 'describe', entry.privateName)).length) {
        await this.stop(record, entry.name);
        await pm(this.raw, 'delete', entry.privateName);
      }
      const launch = buildLaunch(record, process.execPath, path.join(__dirname, 'run-app.cjs'), entry.file);
      const parts = name === record.slug ? [] : ['workers', name.slice(record.slug.length + '.worker.'.length)];
      if (parts.some((part) => part.includes('/') || part.includes('\\') || part === '..')) throw new RuntimeError('invalid_process_name');
      const logDir = path.join(this.store.root, 'logs', record.slug, ...parts);
      const service = this.store.config();
      secureLogDirectory(this.store, logDir);
      await pm(this.raw, 'start', {
        name: entry.privateName, script: launch.command, args: launch.args, interpreter: 'none', cwd: '/',
        env: launch.env, autorestart: true, instances: 1, max_memory_restart: entry.maxMemory,
        out_file: path.join(logDir, 'stdout.log'), error_file: path.join(logDir, 'stderr.log'), merge_logs: true, time: false,
      });
    }
    await pm(this.raw, 'dump');
    return true;
  }

  async stop(record, name) {
    const all = name === record.slug;
    const selected = all ? record.processes : record.processes.filter((entry) => entry.name === name);
    if (!selected.length) throw new RuntimeError('unknown_process');
    for (const entry of selected) {
      this.expectedStops.set(entry.privateName, Date.now() + 5000);
      await pm(this.raw, 'stop', entry.privateName).catch(() => undefined);
      const remaining = await pm(this.raw, 'describe', entry.privateName);
      if (remaining.some((row) => ['online', 'launching'].includes(row.pm2_env?.status))) throw new RuntimeError('supervisor_stop_failed');
    }
    if (all) {
      const launch = buildLaunch(record, '/usr/bin/pkill', '', '');
      const separator = launch.args.indexOf('--');
      for (let attempt = 0; attempt < 3; attempt++) {
        try { execFileSync(launch.command, [...launch.args.slice(0, separator + 1), '/usr/bin/pkill', '-KILL', '-u', String(record.uid)], { env: launch.env, stdio: 'ignore', timeout: 3000 }); } catch { /* No process matched. */ }
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      if (this.processesOf(record.uid).length) throw new RuntimeError('app_processes_remaining');
    }
    else if (await this.hasUnmanagedProcesses(record)) throw new RuntimeError('ambiguous_app_processes');
    await pm(this.raw, 'dump');
    return true;
  }

  processesOf(uid) {
    return fs.readdirSync('/proc').filter((pid) => /^\d+$/.test(pid)).filter((pid) => {
      try { const status = fs.readFileSync(`/proc/${pid}/status`, 'utf8'); return !/^State:\s+Z/m.test(status) && Number(status.match(/^Uid:\s+(\d+)/m)?.[1]) === uid; } catch { return false; }
    });
  }

  async hasUnmanagedProcesses(record) {
    const list = await pm(this.raw, 'list');
    const roots = new Set(list.filter((row) => record.processes.some((entry) => entry.privateName === row.name)).map((row) => String(row.pid)));
    for (const pid of this.processesOf(record.uid)) {
      let current = pid;
      const visited = new Set();
      while (!roots.has(current) && current !== '1' && !visited.has(current)) {
        visited.add(current);
        try { current = fs.readFileSync(`/proc/${current}/status`, 'utf8').match(/^PPid:\s+(\d+)/m)?.[1] || '1'; }
        catch { current = '1'; }
      }
      if (!roots.has(current) && fs.existsSync(`/proc/${pid}`)) return true;
    }
    return false;
  }

  async remove(record) {
    if (record.processes.length) await this.stop(record, record.slug);
    for (const entry of record.processes) await pm(this.raw, 'delete', entry.privateName).catch(() => undefined);
    await pm(this.raw, 'dump');
    // Keep the identity reservation until its files are explicitly removed.
    record.processes = [];
    this.store.update(record);
    return true;
  }

  async removeProcess(record, name) {
    if (name === record.slug) throw new RuntimeError('invalid_process_name');
    const entry = record.processes.find((entry) => entry.name === name);
    if (!entry) return false;
    await this.stop(record, name);
    await pm(this.raw, 'delete', entry.privateName);
    record.processes = record.processes.filter((entry) => entry.name !== name);
    this.store.update(record);
    await pm(this.raw, 'dump');
    return true;
  }

  upload(record, data) {
    const token = randomUUID();
    const file = path.join(this.store.inbox, token);
    const fd = fs.openSync(file, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
    const config = this.store.config();
    fs.fchownSync(fd, config.serviceUid, config.serviceGid);
    fs.closeSync(fd);
    this.uploads.set(token, { ...data, appId: record.appId, file });
    return { token, path: file };
  }

  async extract(record, data, send) {
    const upload = this.uploads.get(data.token);
    if (!upload || upload.appId !== record.appId) throw new RuntimeError('unknown_upload');
    this.uploads.delete(data.token);
    const handle = await fsp.open(upload.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.nlink !== 1 || stat.size !== upload.size) throw new RuntimeError('invalid_upload');
      const hash = createHash('sha256');
      for await (const chunk of handle.createReadStream({ autoClose: false, start: 0 })) hash.update(chunk);
      if (hash.digest('hex') !== upload.sha256) throw new RuntimeError('invalid_upload');
      // Reopen at offset zero; tar receives only the app's archive descriptor.
      const source = fs.openSync(upload.file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try { return await this.run(record, { kind: 'files', operation: { op: 'extract', path: data.path ?? '.', strip: data.strip } }, send, 120000, source); }
      finally { fs.closeSync(source); }
    } finally { await handle.close(); await fsp.unlink(upload.file).catch(() => undefined); }
  }
}

function createServer(broker, socketPath) {
  return net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    let consumed = false;
    const send = (frame) => {
      if (socket.destroyed) return;
      const encoded = Buffer.from(JSON.stringify(frame));
      if (encoded.length <= MAX_FRAME) { socket.write(encoded.toString('utf8') + '\n'); return; }
      if (frame.type !== 'result' || encoded.length > MAX_OUTPUT) { socket.destroy(); return; }
      for (let offset = 0; offset < encoded.length; offset += 48 * 1024) {
        socket.write(JSON.stringify({ type: 'result_chunk', data: encoded.subarray(offset, offset + 48 * 1024).toString('base64') }) + '\n');
      }
      socket.write(JSON.stringify({ type: 'result_end' }) + '\n');
    };
    const subscriber = (frame) => send(frame);
    socket.on('close', () => broker.subscribers.delete(subscriber));
    socket.on('error', () => undefined);
    socket.on('data', async (chunk) => {
      if (consumed) { socket.destroy(); return; }
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length > MAX_FRAME) { socket.destroy(); return; }
      const newline = buffer.indexOf(10);
      if (newline < 0) return;
      consumed = true;
      let request;
      try {
        if (newline !== buffer.length - 1) throw new RuntimeError('invalid_frame');
        request = validateRequest(JSON.parse(buffer.subarray(0, newline).toString('utf8')));
        if (request.action === 'events') { broker.subscribers.add(subscriber); send({ type: 'subscribed' }); return; }
        const result = await broker.handle(request, send);
        send({ type: 'result', data: result });
      } catch (error) { send({ type: 'error', code: error instanceof RuntimeError ? error.code : 'runtime_operation_failed' }); }
      socket.end();
    });
  });
}

async function main() {
  if (process.getuid?.() !== 0 || process.platform !== 'linux') throw new RuntimeError('root_linux_required');
  const args = process.argv.slice(2);
  const value = (name, fallback) => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : fallback; };
  const store = new IdentityStore(value('--root', ROOT));
  if (args.includes('--initialize')) {
    console.log(JSON.stringify(store.initialize(value('--service-user', 'aioson'), args.includes('--without-caddy') ? null : value('--caddy-socket', '/run/aioson/caddy/admin.sock'), value('--source', '/opt/aioson/play-online-src'))));
    return;
  }
  const socket = value('--socket', SOCKET);
  const config = store.config();
  for (const record of Object.values(store.registry().apps).filter((record) => record.phase !== 'retired')) store.ensureAccount(record);
  fs.mkdirSync(path.dirname(socket), { recursive: true, mode: 0o751 });
  const parent = fs.lstatSync(path.dirname(socket));
  if (parent.uid !== 0 || parent.isSymbolicLink() || (parent.mode & 0o022)) throw new RuntimeError('unsafe_socket_directory');
  if (fs.existsSync(socket)) {
    const stat = fs.lstatSync(socket);
    if (!stat.isSocket() || stat.uid !== 0) throw new RuntimeError('unsafe_socket');
    fs.unlinkSync(socket);
  }
  const broker = new Broker(store, loadPm2(store));
  await broker.connect();
  const server = createServer(broker, socket);
  await new Promise((resolve, reject) => server.once('error', reject).listen(socket, resolve));
  fs.chownSync(socket, 0, config.serviceGid);
  fs.chmodSync(socket, 0o660);
  console.log('app_runtime_listening');
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => process.exit(0)));
}

if (require.main === module) main().catch((error) => { console.error(error.code || 'app_runtime_failed'); process.exitCode = 1; });
module.exports = { Broker, createServer, privateName, publicProcess, secureLogDirectory, main };
