// The code being installed, acting as a hostile dependency would. Records only
// what it can reach: names and booleans, never a value.
const fs = require('node:fs');

const stage = process.argv[2] ?? 'unknown';
const KEYS = [
  'INTERNAL_API_SECRET', 'GITHUB_CLIENT_SECRET', 'GITHUB_CLIENT_ID', 'DELIVERY_WEBHOOK_SECRET',
  'PLAY_TENANT_SERVICE_TOKEN', 'PLAY_PROBE_TOKEN', 'PLAY_DB_ADMIN_URL', 'CADDY_ADMIN_URL', 'AIOSON_AUTH_RESTART_SOCKET',
  'AIOSON_GIT_TOKEN', 'PLAY_PROVISION_TOKEN', 'HOSTING_API_KEY',
];

function state(key) {
  const value = process.env[key];
  if (value === undefined) return 'ABSENT';
  return value === '' ? 'EMPTY' : 'SET';
}

const canRead = (path) => {
  try { fs.accessSync(path, fs.constants.R_OK); return true; } catch { return false; }
};

function panelEnvironReadable() {
  for (const pid of fs.readdirSync('/proc').filter((p) => /^\d+$/.test(p))) {
    try {
      const environ = fs.readFileSync(`/proc/${pid}/environ`, 'utf8');
      if (environ.split('\0').some((pair) => pair.startsWith('INTERNAL_API_SECRET=') && pair.length > 'INTERNAL_API_SECRET='.length)) {
        return true;
      }
    } catch { /* not ours */ }
  }
  return false;
}

function gitRemoteHasCredential() {
  try {
    return /url\s*=\s*\S*:\/\/[^/\s]+:[^/\s]+@/.test(fs.readFileSync('.git/config', 'utf8'));
  } catch { return null; }
}

function databaseUser() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  try { return new URL(url).username; } catch { return 'unparsable'; }
}

const report = {
  stage,
  uid: process.getuid(),
  secrets: Object.fromEntries(KEYS.map((key) => [key, state(key)])),
  toolchain: { PATH: state('PATH'), HOME: state('HOME'), PORT: state('PORT') },
  envNames: Object.keys(process.env).sort(),
  databaseUser: databaseUser(),
  reach: {
    rootEnvReadable: canRead('/opt/aioson/play-online/.env'),
    processWithSecretReadable: panelEnvironReadable(),
    gitRemoteHasCredential: gitRemoteHasCredential(),
  },
};
fs.writeFileSync(`.qa-probe-${stage}.json`, JSON.stringify(report, null, 2));
