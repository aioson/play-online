'use strict';

const path = require('node:path');

const VERSION = 1;
const MAX_FRAME = 1024 * 1024;
const MAX_OUTPUT = 16 * 1024 * 1024;
const RESERVED = new Set(['all', 'default', 'panel', 'portal', 'caddy', 'core-api']);
const GLOBAL = new Set(['status', 'list', 'events', 'dump', 'lease', 'release', 'migration']);
const ACTIONS = new Set([...GLOBAL, 'prepare', 'run', 'files', 'configure', 'start', 'stop', 'restart', 'remove', 'remove_process', 'purge', 'describe', 'upload', 'extract', 'lease', 'release', 'migration']);
const FIELDS = {
  prepare: [], run: ['command', 'args', 'env', 'timeoutMs'],
  files: ['op', 'path', 'content', 'destination'],
  configure: ['processes'], start: ['names'], stop: ['name'], restart: ['name'], remove: [], remove_process: ['name'], purge: [], describe: ['name'],
  upload: ['size', 'sha256'], extract: ['token', 'strip', 'path'], lease: ['slug', 'purpose', 'ownerPid'], release: ['slug', 'token'],
  migration: ['op', 'appId', 'slug', 'reason'], status: [], list: [], events: [], dump: [],
};

class RuntimeError extends Error {
  constructor(code, message = code) { super(message); this.code = code; }
}

function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RuntimeError('invalid_request');
  return value;
}

function fields(value, allowed) {
  object(value);
  if (Object.keys(value).some((key) => !allowed.includes(key))) throw new RuntimeError('invalid_field');
}

function text(value, max = 8192) {
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) throw new RuntimeError('invalid_string');
  return value;
}

function appIdentity(appId, slug) {
  if (typeof appId !== 'string' || !/^[1-9][0-9]{0,19}$/.test(appId)) throw new RuntimeError('invalid_app_id');
  text(slug, 128);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug) || RESERVED.has(slug.toLowerCase())) throw new RuntimeError('invalid_app_slug');
  return { appId, slug };
}

function safeRelativePath(value, rootAllowed = false) {
  text(value, 4096);
  if (rootAllowed && value === '.') return value;
  if (!value || path.posix.isAbsolute(value) || value.includes('\\') || value.split('/').some((p) => p === '..' || p === '.' || p === '')) {
    throw new RuntimeError('invalid_path');
  }
  return value;
}

function environment(value) {
  object(value);
  for (const [key, entry] of Object.entries(value)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new RuntimeError('invalid_env');
    text(entry, MAX_FRAME);
  }
  return value;
}

function command(value) {
  text(value.command, 4096);
  if (!value.command) throw new RuntimeError('invalid_command');
  if (!Array.isArray(value.args) || value.args.length > 1024) throw new RuntimeError('invalid_arguments');
  value.args.forEach((arg) => text(arg));
  if (value.env !== undefined) environment(value.env);
  if (value.timeoutMs !== undefined && (!Number.isSafeInteger(value.timeoutMs) || value.timeoutMs < 1 || value.timeoutMs > 86400000)) throw new RuntimeError('invalid_timeout');
}

function validateRequest(value) {
  fields(value, ['version', 'id', 'action', 'appId', 'slug', 'data', 'lease']);
  if (value.version !== VERSION || typeof value.id !== 'string' || !/^[A-Za-z0-9-]{1,80}$/.test(value.id) || !ACTIONS.has(value.action)) throw new RuntimeError('invalid_request');
  if (!GLOBAL.has(value.action)) appIdentity(value.appId, value.slug);
  else if (value.appId !== undefined || value.slug !== undefined) throw new RuntimeError('invalid_scope');
  if (value.lease !== undefined) text(value.lease, 80);
  const data = value.data ?? {};
  fields(data, FIELDS[value.action]);
  if (value.action === 'run') command(data);
  if (value.action === 'files') {
    if (!['read', 'write', 'exists', 'remove', 'mkdir', 'rename', 'list', 'clear', 'stat', 'copy', 'snapshot', 'restore', 'activate'].includes(data.op)) throw new RuntimeError('invalid_file_operation');
    safeRelativePath(data.path, ['list', 'clear', 'stat', 'exists'].includes(data.op));
    if (data.destination !== undefined) safeRelativePath(data.destination);
    if (data.content !== undefined) text(data.content, MAX_FRAME);
  }
  if (value.action === 'configure') {
    if (!Array.isArray(data.processes) || data.processes.length > 128) throw new RuntimeError('invalid_processes');
    for (const entry of data.processes) {
      fields(entry, ['name', 'command', 'args', 'env', 'maxMemory']);
      text(entry.name, 256);
      if (entry.name !== value.slug && !(entry.name.startsWith(value.slug + '.worker.') && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(entry.name.slice(value.slug.length + 8)))) throw new RuntimeError('invalid_process_name');
      command(entry);
      if (entry.maxMemory !== undefined && !/^[1-9][0-9]*[KMG]$/i.test(entry.maxMemory)) throw new RuntimeError('invalid_memory');
    }
  }
  if (data.name !== undefined) text(data.name, 256);
  if (data.names !== undefined && (!Array.isArray(data.names) || data.names.some((n) => typeof n !== 'string' || n.length > 256))) throw new RuntimeError('invalid_process_name');
  if (value.action === 'upload' && (!Number.isSafeInteger(data.size) || data.size < 0 || data.size > 4 * 1024 ** 3 || !/^[a-f0-9]{64}$/.test(data.sha256))) throw new RuntimeError('invalid_upload');
  if (value.action === 'extract' && (typeof data.token !== 'string' || !/^[a-f0-9-]{36}$/.test(data.token) || ![0, 1].includes(data.strip))) throw new RuntimeError('invalid_upload');
  if (value.action === 'extract') safeRelativePath(data.path ?? '.', true);
  if (value.action === 'lease' && !['mutation', 'migration'].includes(data.purpose)) throw new RuntimeError('invalid_lease');
  if (value.action === 'lease' && data.ownerPid !== undefined && (!Number.isSafeInteger(data.ownerPid) || data.ownerPid < 1 || data.ownerPid > 2147483647)) throw new RuntimeError('invalid_lease');
  if (['lease', 'release'].includes(value.action)) appIdentity('1', data.slug);
  if (value.action === 'release') text(data.token, 80);
  if (value.action === 'migration') {
    if (!['status', 'protect', 'activate', 'recover', 'fail'].includes(data.op)) throw new RuntimeError('invalid_migration');
    if (['protect', 'fail'].includes(data.op)) appIdentity(data.appId, data.slug);
    else if (data.appId !== undefined || data.slug !== undefined) throw new RuntimeError('invalid_scope');
    if (data.op === 'fail') {
      if (!['database_owner_recovery_required', 'repository_origin_unknown', 'app_port_unknown', 'app_preparation_failed'].includes(data.reason)) throw new RuntimeError('invalid_migration');
    } else if (data.reason !== undefined) throw new RuntimeError('invalid_scope');
  }
  return { ...value, data };
}

function buildLaunch(identity, node, launcher, profile) {
  if (!Number.isSafeInteger(identity.uid) || identity.uid < 1 || !Number.isSafeInteger(identity.gid) || identity.gid < 1) throw new RuntimeError('invalid_identity');
  return {
    command: '/usr/bin/setpriv',
    args: [`--reuid=${identity.uid}`, `--regid=${identity.gid}`, '--clear-groups', '--bounding-set=-all', '--inh-caps=-all', '--ambient-caps=-all', '--no-new-privs', '--', node, launcher, profile],
    env: { PATH: '/usr/local/bin:/usr/bin:/bin', LANG: 'C.UTF-8' },
  };
}

module.exports = { VERSION, MAX_FRAME, MAX_OUTPUT, RuntimeError, validateRequest, safeRelativePath, appIdentity, environment, buildLaunch };
