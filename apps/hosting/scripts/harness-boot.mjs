#!/usr/bin/env node
// RG-boot (gateway-ia-central) — os três processos da feature sobem e
// respondem, e a superfície pública recusa subir pela metade (AC-gic-33).
//
//   1. A imagem de release, sem as variáveis da superfície pública, NÃO sobe o
//      `hosting-ai`: sai com código 2 e nomeia cada variável que falta.
//   2. Na bancada em pé: `hosting-api` responde /health, `hosting-ai` aceita
//      conexão em 5192 e registrou "public AI gateway listening", e o core do
//      Play em VPS (`aioson-play-image`) responde /health.
//
// Pré-requisitos: Docker, a imagem (`PLAY_IMAGE`, padrão play-online:v0.1.0-gic.3)
// e as bancadas docker/hosting (perfil public-ai) e docker/dev-vps (perfil image).

import { spawnSync } from 'node:child_process';

const IMAGE = process.env.PLAY_IMAGE ?? 'play-online:v0.1.0-gic.3';
const log = (message) => process.stdout.write(`harness-boot: ${message}\n`);
const docker = (args) => spawnSync('docker', args, { encoding: 'utf8' });
const failures = [];

function refusesHalfConfigured() {
  const run = docker([
    'run', '--rm', '--entrypoint', 'node', '-w', '/opt/aioson/play-online-src',
    '-e', 'DATABASE_URL=mysql://harness:harness@nowhere:3306/harness',
    IMAGE, 'apps/hosting/dist/api/public-ai-boot.js',
  ]);
  const output = `${run.stdout}\n${run.stderr}`;
  const required = [
    'HOSTING_AI_PUBLIC_ORIGIN',
    'HOSTING_AI_CREDENTIAL_KEY',
    'HOSTING_AI_PROOF_PUBLIC_KEYS_JSON',
    'HOSTING_AI_TRUSTED_PROXY',
    'HOSTING_LLM_ENCRYPTION_KEY',
  ];
  const missingNames = required.filter((name) => !output.includes(name));
  if (run.status !== 2) failures.push(`hosting-ai half-configured exited ${run.status}, expected 2`);
  if (missingNames.length > 0) failures.push(`refusal did not name: ${missingNames.join(', ')}`);
  if (/listening/i.test(output)) failures.push('half-configured hosting-ai started listening');
  log(`half-configured hosting-ai → exit ${run.status}, names ${required.length - missingNames.length}/${required.length} variables`);
}

function answers(label, args) {
  const result = docker(args);
  if (result.status !== 0) failures.push(`${label} did not answer (${(result.stderr || result.stdout).trim().slice(0, 200)})`);
  else log(`${label} → ok`);
}

refusesHalfConfigured();
answers('hosting-api /health', ['exec', 'hosting-api', 'curl', '-fsS', '-o', '/dev/null', 'http://127.0.0.1:5191/health']);
answers('hosting-ai :5192', [
  'exec', 'hosting-ai', 'node', '-e',
  "require('net').connect(5192,'127.0.0.1').on('connect',()=>process.exit(0)).on('error',()=>process.exit(1))",
]);
const aiLogs = docker(['logs', 'hosting-ai']);
if (!`${aiLogs.stdout}${aiLogs.stderr}`.includes('public AI gateway listening')) failures.push('hosting-ai never logged "public AI gateway listening"');
answers('VPS core /health', ['exec', 'aioson-play-image', 'curl', '-fsS', '-o', '/dev/null', 'http://127.0.0.1:5181/health']);

if (failures.length > 0) {
  for (const failure of failures) log(`FAILED — ${failure}`);
  process.exit(1);
}
log('OK');
