import { readFileSync } from 'node:fs';
const m = JSON.parse(readFileSync('/opt/aioson/play-online-src/apps/panel/.next/server/server-reference-manifest.json','utf8'));
const want = new Set(['installFromGitHub','disconnectGitHubAction','switchGitHubAccountAction']);
const out = {};
for (const [id, v] of Object.entries(m.node)) if (want.has(v.exportedName)) out[v.exportedName] = { id, pages: Object.keys(v.workers||{}).filter(p=>/repository/.test(p)) };
console.log(JSON.stringify(out));
