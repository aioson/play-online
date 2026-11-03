#!/usr/bin/env node
// RG-smoke (gateway-ia-central) — o gateway de IA público visto de fora, como
// a internet o vê (AC-gic-02, AC-gic-32), e a pré-condição do roteiro do
// cartão do dono.
//
//   node apps/hosting/scripts/harness-public-probe.mjs [--prepare-card=<slug>]
//
// Pela borda publicada no host (HTTPS em HOSTING_HTTPS_PORT, padrão 8443,
// confiando na CA interna da própria borda; HTTP em HOSTING_HTTP_PORT, padrão
// 8080): as rotas de app existem, as de admin, de tenant e a emissão por
// token de tenant não, HTTP simples é recusado, credencial em query string é
// 400 e nenhum preflight libera outra origem.
//
// `--prepare-card=<slug>` revoga no gateway a credencial do app instalado no
// Play em VPS (`aioson-play-image`), sem mexer no `.env` dele, para o cartão
// ficar em "Sem credencial" — a pré-condição de ai-platform-card.json. A
// credencial é lida e usada dentro do container e nunca impressa.

import { spawnSync } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';

const HOST = process.env.HOSTING_AI_PUBLIC_HOSTNAME ?? 'ia.127-0-0-1.sslip.io';
const HTTPS_PORT = Number(process.env.HOSTING_HTTPS_PORT ?? 8443);
const HTTP_PORT = Number(process.env.HOSTING_HTTP_PORT ?? 8080);
const log = (message) => process.stdout.write(`harness-public-probe: ${message}\n`);

const caResult = spawnSync('docker', ['exec', 'hosting-edge', 'cat', '/data/caddy/pki/authorities/local/root.crt'], { encoding: 'utf8' });
if (caResult.status !== 0) {
  log('could not read the edge CA from hosting-edge');
  process.exit(1);
}
const ca = caResult.stdout;
const lookup = (_host, options, done) =>
  options?.all ? done(null, [{ address: '127.0.0.1', family: 4 }]) : done(null, '127.0.0.1', 4);

function call({ secure = true, method = 'POST', path, body, headers = {} }) {
  return new Promise((resolve) => {
    const client = secure ? https : http;
    const request = client.request(
      {
        host: HOST,
        port: secure ? HTTPS_PORT : HTTP_PORT,
        method,
        path,
        lookup,
        ...(secure ? { ca, servername: HOST } : {}),
        headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      },
      (response) => {
        response.resume();
        response.on('end', () => resolve({ status: response.statusCode, headers: response.headers }));
      },
    );
    request.on('error', (error) => resolve({ status: `error ${error.code ?? error.message}`, headers: {} }));
    if (body !== undefined) request.write(JSON.stringify(body));
    request.end();
  });
}

const checks = [
  ['POST /ai/usage/balance {} (the route exists)', { path: '/ai/usage/balance', body: {} }, 400],
  ['POST /ai/credentials/claim {} (the route exists)', { path: '/ai/credentials/claim', body: {} }, 400],
  ['GET /admin/ai/usage', { method: 'GET', path: '/admin/ai/usage' }, 404],
  ['GET /admin/llm/connections', { method: 'GET', path: '/admin/llm/connections' }, 404],
  ['POST /ai/credentials (tenant-token issuance)', { path: '/ai/credentials', body: {} }, 404],
  ['POST /tenants', { path: '/tenants', body: {} }, 404],
  ['GET /edge/ask', { method: 'GET', path: '/edge/ask?domain=x.test' }, 404],
  ['GET /health', { method: 'GET', path: '/health' }, 404],
  ['POST /ai/gateway?credential=pac2.x.y', { path: '/ai/gateway?credential=pac2.x.y', body: {} }, 400],
  ['plain HTTP POST /ai/gateway', { secure: false, path: '/ai/gateway', body: {} }, 403],
];

let failures = 0;
for (const [label, options, expected] of checks) {
  const { status } = await call(options);
  if (status !== expected) failures += 1;
  log(`${status === expected ? 'ok  ' : 'FAIL'} ${label} → ${status} (expected ${expected})`);
}
const preflight = await call({
  method: 'OPTIONS',
  path: '/ai/gateway',
  headers: { origin: 'https://site-malicioso.test', 'access-control-request-method': 'POST' },
});
const allowOrigin = preflight.headers['access-control-allow-origin'];
if (allowOrigin) failures += 1;
log(`${allowOrigin ? 'FAIL' : 'ok  '} CORS preflight → access-control-allow-origin ${allowOrigin ?? 'absent'}`);

const prepare = process.argv.find((arg) => arg.startsWith('--prepare-card='))?.slice('--prepare-card='.length);
if (prepare) {
  // Inside the Play: read the app's credential and revoke it by itself (IF-gic-04).
  const script = [
    "const fs=require('node:fs');",
    `const env=fs.readFileSync('/opt/aioson/play-online/apps/${prepare}/.env','utf8');`,
    "const get=(k)=>(env.split('\\n').find((l)=>l.startsWith(k+'='))||'').slice(k.length+1).trim();",
    "fetch(get('PLAY_AI_GATEWAY_URL')+'/ai/credentials/revoke',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({credential:get('PLAY_AI_CREDENTIAL')})})",
    ".then((r)=>{console.log('revoke '+r.status);process.exit(r.status===200?0:1)}).catch((e)=>{console.log('revoke failed '+e.message);process.exit(1)});",
  ].join('');
  const revoked = spawnSync('docker', ['exec', 'aioson-play-image', 'node', '-e', script], { encoding: 'utf8' });
  if (revoked.status !== 0) failures += 1;
  log(`prepare card for ${prepare}: ${revoked.stdout.trim() || revoked.stderr.trim()}`);
}

log(failures === 0 ? 'OK' : `${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
