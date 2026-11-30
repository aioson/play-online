// Crosses EVERY key of the root .env with what a process really received, instead of
// a list someone wrote down. Prints names and states, never a value.
//
//   env-crosscheck.mjs            every process PM2 knows, read from /proc
//   env-crosscheck.mjs <file>...  also the envNames of a probe report (.qa-probe-*.json)
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const parse = (text) =>
  Object.fromEntries(
    text
      .split('\n')
      .filter((line) => line && !line.startsWith('#') && line.includes('='))
      .map((line) => {
        const i = line.indexOf('=');
        return [line.slice(0, i), line.slice(i + 1).replace(/^"|"$/g, '')];
      }),
  );
const root = parse(readFileSync('/opt/aioson/play-online/.env', 'utf8'));
const environ = (pid) =>
  Object.fromEntries(
    readFileSync(`/proc/${pid}/environ`, 'utf8')
      .split('\0')
      .filter(Boolean)
      .map((pair) => {
        const i = pair.indexOf('=');
        return [pair.slice(0, i), pair.slice(i + 1)];
      }),
  );
const kids = (pid) => {
  try {
    return execSync(`ps -o pid= --ppid ${pid}`).toString().split('\n').map((s) => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
};
const leaf = (pid) => {
  const next = kids(pid);
  return next.length ? leaf(next[0]) : pid;
};

const looksSecret = (key) => /SECRET|TOKEN|PASSWORD|CREDENTIAL|_KEY$|URL$/.test(key);
console.log(`root .env: ${Object.keys(root).length} keys; shaped like a secret or a URL: ${Object.keys(root).filter(looksSecret).join(' ')}`);

for (const process_ of JSON.parse(execSync(`sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null'`, { maxBuffer: 1 << 26 }).toString())) {
  if (!process_.pid) {
    console.log(`pm2:${process_.name} ${process_.pm2_env.status}: not running`);
    continue;
  }
  const env = environ(leaf(process_.pid));
  const same = Object.keys(root).filter((key) => root[key] !== '' && env[key] === root[key]);
  console.log(`pm2:${process_.name}: same value as the root .env: ${same.join(' ') || '(none)'}`);
}

for (const file of process.argv.slice(2)) {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  const names = new Set(report.envNames ?? []);
  console.log(`${file}: root .env keys present: ${Object.keys(root).filter((key) => names.has(key)).join(' ') || '(none)'}`);
}
