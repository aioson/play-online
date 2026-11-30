// Prints, for each process of interest, whether a Play secret is set in its real
// environment. Walks to the leaf process: npm clobbers its own environ area.
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const KEYS = ['DATABASE_URL','PLAY_DB_ADMIN_URL','INTERNAL_API_SECRET','GITHUB_CLIENT_SECRET','DELIVERY_WEBHOOK_SECRET','PLAY_TENANT_SERVICE_TOKEN','PLAY_PROBE_TOKEN','GITHUB_CLIENT_ID','CADDY_ADMIN_URL','AIOSON_AUTH_RESTART_SOCKET','AIOSON_AUTH_INTERNAL_URL'];
const root = Object.fromEntries(readFileSync('/opt/aioson/play-online/.env','utf8').split('\n').filter(l=>l&&!l.startsWith('#')&&l.includes('=')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^"|"$/g,'')]}));
const envOf = (pid) => Object.fromEntries(readFileSync(`/proc/${pid}/environ`,'utf8').split('\0').filter(Boolean).map(s=>{const i=s.indexOf('=');return [s.slice(0,i),s.slice(i+1)]}));
const kids = (pid) => { try { return execSync(`ps -o pid= --ppid ${pid}`).toString().split('\n').map(s=>s.trim()).filter(Boolean); } catch { return []; } };
const leaf = (pid) => { const k = kids(pid); return k.length ? leaf(k[0]) : pid; };
const show = (label,pid) => {
  const target = leaf(pid);
  let env; try { env = envOf(target); } catch(e){ console.log(label,target,'unreadable',e.code); return; }
  const out = KEYS.map(k => {
    if (!(k in env)) return `${k}=ABSENT`;
    if (env[k]==='') return `${k}=EMPTY`;
    return `${k}=${root[k]!==undefined && root[k]===env[k] ? 'SAME_AS_ROOT' : 'OWN_VALUE'}`;
  }).filter(s=>!s.endsWith('=ABSENT') || KEYS.slice(0,7).some(k=>s.startsWith(k+'=')));
  console.log(`${label} pid=${pid}->${target} user=${execSync(`ps -o user= -p ${target}`).toString().trim()}: ${out.join(' ')}`);
};
for (const [label,unit] of [['core','aioson-play-online'],['panel','aioson-panel']]) show(label, execSync(`systemctl show -p MainPID --value ${unit}`).toString().trim());
const list = JSON.parse(execSync(`sudo -u aioson bash -lc 'pm2 jlist 2>/dev/null'`,{maxBuffer:1<<26}).toString());
for (const p of list) if (p.pid) show(`pm2:${p.name}`, p.pid);
