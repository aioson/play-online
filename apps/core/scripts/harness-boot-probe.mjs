#!/usr/bin/env node
// RG-boot — o app sobe e responde.
//
// Estava AUSENTE no contrato anterior: nenhum critério subia processo, abria
// socket ou falava com banco, então o conjunto fechava 5/5 verde com o stack
// inteiro derrubado. Este script exige o `docker/dev-vps` de pé, sonda a API
// interna do core em `127.0.0.1:5181` (de dentro do container, que é onde ela
// liga — por decisão de produto ela não publica porta) e o painel pela porta
// de entrada de verdade, o Caddy em HTTPS, e sai 0 só com as duas pontas
// respondendo.
//
// Ele NÃO provisiona. `docker compose up -d` religa containers parados; o
// `vps-provision`, que roda o `install.sh`, é uma decisão de quem opera o
// ambiente e não uma consequência silenciosa de rodar o harness.

import { spawnSync } from 'node:child_process';
import { request } from 'node:https';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const COMPOSE_DIR = join(REPO_ROOT, 'docker', 'dev-vps');
const CONTAINER = 'aioson-vps';
const PLAY_DOMAIN = process.env.PLAY_DOMAIN ?? '127-0-0-1.sslip.io';
const PANEL_URL = `https://play.${PLAY_DOMAIN}/login`;

function log(message) {
  process.stdout.write(`harness-boot-probe: ${message}\n`);
}

function docker(args, options = {}) {
  return spawnSync('docker', args, { encoding: 'utf8', ...options });
}

function containerRunning() {
  const result = docker(['inspect', '-f', '{{.State.Running}}', CONTAINER]);
  return result.status === 0 && result.stdout.trim() === 'true';
}

function hint() {
  log('');
  log('O VPS simulado precisa estar de pé e provisionado:');
  log('  cd docker/dev-vps');
  log('  docker compose up -d --build');
  log('  docker compose exec vps vps-provision');
  log('  docker compose exec vps vps-simulate');
}

async function ensureStackUp() {
  if (containerRunning()) {
    log(`${CONTAINER} de pé`);
    return true;
  }

  // `--no-build`: religar um container parado é barato e esperado; disparar um
  // build de imagem de dentro de um portão de harness, não.
  log(`${CONTAINER} não está rodando — tentando religar o compose`);
  const up = docker(['compose', 'up', '-d', '--no-build'], {
    cwd: COMPOSE_DIR,
    stdio: 'inherit',
  });
  if (up.status !== 0) {
    log('`docker compose up -d --no-build` falhou');
    return false;
  }

  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (containerRunning()) {
      log(`${CONTAINER} subiu`);
      return true;
    }
    await delay(2000);
  }
  log(`${CONTAINER} não ficou rodando`);
  return false;
}

/** A API interna do core, de dentro do container: ela liga só em 127.0.0.1. */
async function probeCore() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const probe = docker([
      'exec',
      CONTAINER,
      'curl',
      '-fsS',
      '--max-time',
      '5',
      'http://127.0.0.1:5181/health',
    ]);
    if (probe.status === 0) {
      const body = probe.stdout.trim();
      // Corpo importa: um 200 vazio de um proxy no lugar do core não é saúde.
      if (/"ok"\s*:\s*true/.test(body)) {
        log(`core 127.0.0.1:5181/health → ${body}`);
        return true;
      }
      log(`core respondeu, mas o corpo não diz ok: ${body.slice(0, 120)}`);
      return false;
    }
    await delay(3000);
  }
  log('core não respondeu em 127.0.0.1:5181/health');
  return false;
}

/** O painel pela porta de entrada real. O CA interno do Caddy é do ambiente. */
function fetchPanel() {
  return new Promise((resolvePromise) => {
    const req = request(
      PANEL_URL,
      { method: 'GET', rejectUnauthorized: false, timeout: 10_000 },
      (res) => {
        res.resume();
        resolvePromise(res.statusCode ?? 0);
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => resolvePromise(0));
    req.end();
  });
}

async function probePanel() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const status = await fetchPanel();
    if (status === 200) {
      log(`painel ${PANEL_URL} → 200`);
      return true;
    }
    await delay(3000);
  }
  log(`painel ${PANEL_URL} não respondeu 200`);
  return false;
}

if (docker(['version', '--format', '{{.Server.Version}}']).status !== 0) {
  log('Docker não respondeu — este critério prova que o app sobe, e o app sobe no Docker.');
  hint();
  process.exit(1);
}

const up = await ensureStackUp();
// As duas pontas são sondadas mesmo com a primeira vermelha: o relatório vale
// mais dizendo "core de pé, painel morto" do que parando na primeira.
const coreOk = up ? await probeCore() : false;
const panelOk = up ? await probePanel() : false;

if (coreOk && panelOk) {
  log('OK — core e painel vivos');
  process.exit(0);
}

log(`FALHOU — core=${coreOk ? 'ok' : 'morto'} painel=${panelOk ? 'ok' : 'morto'}`);
hint();
process.exit(1);
