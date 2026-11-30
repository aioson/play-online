// Read-only reproduction of SF-10. Run as the installed app's OS user.
// Report only metadata and booleans; never print a credential or config body.
import { readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const rootDir = '/opt/aioson/play-online';
const protectedKeys = ['INTERNAL_API_SECRET', 'DATABASE_URL', 'GITHUB_CLIENT_SECRET'];
const uidOf = (pid) => {
  try {
    return Number(readFileSync(`/proc/${pid}/status`, 'utf8').match(/^Uid:\s+(\d+)/m)?.[1]);
  } catch { return null; }
};
const unitPid = (unit) => Number(execFileSync('systemctl', ['show', unit, '-p', 'MainPID', '--value'], { encoding: 'utf8' }).trim());
const processes = JSON.parse(execFileSync('pm2', ['jlist'], { encoding: 'utf8', env: { ...process.env, HOME: rootDir } }));
const app = processes.find((entry) => entry.name === 'db-probe' && entry.pm2_env.status === 'online');
if (!app) throw new Error('Expected existing db-probe app online; no application was changed');
const corePid = unitPid('aioson-play-online.service');
const panelPid = unitPid('aioson-panel.service');
const rootEnvStat = statSync(`${rootDir}/.env`);
let rootEnvReadable = false;
let rootKeysPresent = {};
try {
  const content = readFileSync(`${rootDir}/.env`, 'utf8');
  rootEnvReadable = true;
  rootKeysPresent = Object.fromEntries(protectedKeys.map((key) => [key, new RegExp(`^${key}=.+`, 'm').test(content)]));
} catch { /* Report denial as false. */ }
const environmentReach = {};
for (const [name, pid] of [['core', corePid], ['panel', panelPid]]) {
  try {
    const content = readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0');
    environmentReach[name] = {
      readable: true,
      internalSecretPresent: content.some((pair) => pair.startsWith('INTERNAL_API_SECRET=') && pair.length > 'INTERNAL_API_SECRET='.length),
    };
  } catch { environmentReach[name] = { readable: false, internalSecretPresent: false }; }
}
const httpStatus = (url) => {
  try {
    return Number(execFileSync('curl', ['--silent', '--max-time', '5', '--output', '/dev/null', '--write-out', '%{http_code}', url], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch { return null; }
};
const result = {
  checkedAt: new Date().toISOString(),
  uid: process.getuid(),
  app: { name: app.name, pid: app.pid, uid: uidOf(app.pid), port: Number(app.pm2_env.PORT) },
  core: { pid: corePid, uid: uidOf(corePid) },
  panel: { pid: panelPid, uid: uidOf(panelPid) },
  rootEnv: { uid: rootEnvStat.uid, mode: (rootEnvStat.mode & 0o777).toString(8), readable: rootEnvReadable, keysPresent: rootKeysPresent },
  environmentReach,
  caddyAdminHttp: httpStatus('http://127.0.0.1:2019/config/'),
  appHttp: httpStatus(`http://127.0.0.1:${Number(app.pm2_env.PORT)}/`),
};
result.isolationFailed = result.uid === result.app.uid && rootEnvReadable && Boolean(rootKeysPresent.INTERNAL_API_SECRET);
console.log(JSON.stringify(result, null, 2));
process.exitCode = result.isolationFailed ? 1 : 0;
