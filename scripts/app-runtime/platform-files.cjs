'use strict';

// Normalize only trusted platform metadata after legacy execution is stopped.
// Application data is handled separately by the app-UID conversion pipeline.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { RuntimeError } = require('./protocol.cjs');
const { ownedDirectory, atomicJson, account } = require('./identity-store.cjs');
const { assertDirectoryChain } = require('./upgrade-admission.cjs');

function sealPlatformSource(source, service) {
  assertDirectoryChain(source);
  const files = []; const directories = [];
  const clear = (entries, isDirectory = false) => {
    if (!entries.length) return;
    execFileSync('/usr/bin/setfacl', ['--remove-all', ...(isDirectory ? ['--remove-default'] : []), '--', ...entries], { stdio: 'ignore' });
    entries.length = 0;
  };
  const visit = (location) => {
    const stat = fs.lstatSync(location);
    if (stat.isSymbolicLink()) return;
    if (!stat.isDirectory() && !stat.isFile()) throw new RuntimeError('unsafe_platform_source');
    const entries = stat.isDirectory() ? directories : files;
    entries.push(location);
    if (entries.length >= 32) clear(entries, stat.isDirectory());
    fs.chownSync(location, service.uid, service.gid);
    fs.chmodSync(location, /^\.env(?:$|\.(?!example$))/.test(path.basename(location)) && stat.isFile() ? 0o600 : stat.mode & 0o775);
    if (stat.isDirectory()) for (const name of fs.readdirSync(location)) visit(path.join(location, name));
  };
  visit(source);
  clear(files); clear(directories, true);
  execFileSync('/usr/bin/sync', ['--file-system', '--', source], { stdio: 'ignore', timeout: 60000 });
}

function quarantineLegacyControl(store, journal) {
  if (!fs.existsSync(store.control)) return;
  const stat = fs.lstatSync(store.control);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new RuntimeError('unsafe_control_directory');
  // The legacy release's app UID was 0, so ownership alone cannot authenticate
  // any old control file. Trust starts at the external admission journal.
  if (!journal.value.controlInitialized) {
    const quarantine = path.join(store.root, `.untrusted-runtime-control-${require('node:crypto').randomBytes(8).toString('hex')}`);
    fs.renameSync(store.control, quarantine);
    fs.chownSync(quarantine, 0, 0); fs.chmodSync(quarantine, 0o700);
  }
}

function protectLegacyArtifacts(store) {
  for (const name of ['.pm2', 'ecosystem.config.cjs']) {
    const file = path.join(store.root, name);
    if (!fs.existsSync(file)) continue;
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1))) throw new RuntimeError('unsafe_legacy_artifact');
    fs.chownSync(file, 0, 0);
    fs.chmodSync(file, stat.isDirectory() ? 0o700 : 0o600);
  }
}

function sealLegacyArtifactTree(directory, store, journal, rootOnly = false) {
  const config = store.config();
  const uid = rootOnly ? 0 : config.serviceUid; const gid = rootOnly ? 0 : config.serviceGid;
  const quarantine = path.join(store.control, 'legacy-artifacts');
  ownedDirectory(quarantine, 0, 0, 0o700);
  const visit = (location) => {
    const stat = fs.lstatSync(location);
    if (stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1))) {
      fs.renameSync(location, path.join(quarantine, require('node:crypto').randomBytes(16).toString('hex')));
      journal.value.quarantinedArtifacts = (journal.value.quarantinedArtifacts || 0) + 1;
      return;
    }
    const fd = fs.openSync(location, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | (stat.isDirectory() ? fs.constants.O_DIRECTORY : 0));
    try { fs.fchownSync(fd, uid, gid); fs.fchmodSync(fd, stat.isDirectory() ? 0o700 : 0o600); }
    finally { fs.closeSync(fd); }
    if (stat.isDirectory()) for (const name of fs.readdirSync(location)) visit(path.join(location, name));
  };
  for (const name of fs.readdirSync(directory)) visit(path.join(directory, name));
}

function protectCaddy(root, serviceUser) {
  if (process.getuid?.() !== 0) throw new RuntimeError('root_required');
  const service = account(serviceUser); const caddy = account('caddy');
  if (!service || !caddy || caddy.uid === service.uid) throw new RuntimeError('invalid_caddy_identity');
  let moved = 0;
  const visit = (location, quarantine) => {
    const stat = fs.lstatSync(location);
    if (stat.isSymbolicLink() || (!stat.isDirectory() && (!stat.isFile() || stat.nlink !== 1))) {
      fs.renameSync(location, path.join(quarantine, require('node:crypto').randomBytes(16).toString('hex'))); moved++; return;
    }
    if (stat.isDirectory()) {
      ownedDirectory(location, caddy.uid, service.gid, 0o2750);
      for (const name of fs.readdirSync(location)) {
        const child = path.join(location, name);
        if (child !== quarantine) visit(child, quarantine);
      }
    } else {
      const file = fs.openSync(location, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try { fs.fchownSync(file, caddy.uid, service.gid); fs.fchmodSync(file, 0o640); } finally { fs.closeSync(file); }
      if (fs.existsSync('/usr/bin/setfacl')) execFileSync('/usr/bin/setfacl', ['--remove-all', '--', location], { stdio: 'ignore' });
    }
  };
  for (const directory of ['/var/lib/caddy', '/var/log/caddy', '/etc/caddy']) {
    if (!fs.existsSync(directory)) ownedDirectory(directory, caddy.uid, service.gid, 0o2750);
    const stat = fs.lstatSync(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new RuntimeError('unsafe_caddy_directory');
    // Keep evidence on the same filesystem as the old entry. Certificate
    // state is commonly a separate volume, so a journal-volume rename fails.
    const quarantine = path.join(directory, '.aioson-isolation-quarantine');
    if (fs.existsSync(quarantine)) {
      const old = fs.lstatSync(quarantine);
      if (!old.isDirectory() || old.isSymbolicLink() || old.uid !== 0 || (old.mode & 0o077)) throw new RuntimeError('unsafe_caddy_quarantine');
    }
    ownedDirectory(quarantine, 0, 0, 0o700);
    visit(directory, quarantine);
  }
  ownedDirectory('/run/aioson', 0, 0, 0o751);
  ownedDirectory('/run/aioson/caddy', caddy.uid, service.gid, 0o2750);
  for (const file of ['/etc/caddy/caddy.json', '/var/lib/caddy/.config/caddy/autosave.json']) {
    if (!fs.existsSync(file)) continue;
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
    let config;
    try {
      const stat = fs.fstatSync(fd);
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 16 * 1024 * 1024) throw new RuntimeError('unsafe_caddy_configuration');
      config = JSON.parse(fs.readFileSync(fd, 'utf8'));
      if (!config || typeof config !== 'object' || Array.isArray(config)) throw new RuntimeError('unsafe_caddy_configuration');
    } finally { fs.closeSync(fd); }
    config.admin = { ...config.admin, listen: 'unix//run/aioson/caddy/admin.sock|0660' };
    atomicJson(file, config, 0o640, caddy.uid, service.gid);
  }
  return { protected: fs.existsSync('/usr/bin/setfacl'), quarantined: moved, ...(!fs.existsSync('/usr/bin/setfacl') ? { reason: 'acl_tools_unavailable' } : {}) };
}

module.exports = { sealPlatformSource, quarantineLegacyControl, protectLegacyArtifacts, sealLegacyArtifactTree, protectCaddy };
