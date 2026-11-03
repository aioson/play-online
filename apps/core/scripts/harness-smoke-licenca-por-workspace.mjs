#!/usr/bin/env node
// RG-smoke — o caminho feliz Core roda no stack de verdade.
//
// O critério anterior era `vitest run` sobre nove arquivos que `pnpm test` já
// rodava: subconjunto estrito da camada de unidade, sem um sinal executável a
// mais. A travessia real existia só como artefato rodado à mão.
//
// Aqui ela é o critério. O script zera o estado do painel, sobe DOIS Chrome
// com perfis próprios e `--ignore-certificate-errors` — o CA interno do Caddy
// rotaciona a cada `docker compose down -v` — e replaya quatro roteiros
// intercalados entre eles:
//
//   1. workspace-coadmin-and-entitlement   (A, o dono)  vínculo, recusa do
//      estranho, catálogo com direito herdado, instalação do app pago, direito
//      revogado com o app no ar
//   2. coadmin-opens-settings              (B, o co-adm) ele ENTRA e ABRE
//      Configurações — a interação cuja ausência deixou passar QA-LPW-01
//   3. owner-revokes-coadmin-session       (A)          o dono corta a sessão
//      dele, escolhida pelo e-mail e não por um id opaco
//   4. coadmin-cut-on-next-request         (B)          o navegador que ainda
//      carrega aquele cookie cai no login na requisição seguinte
//
// São dois navegadores porque o cookie de sessão é HttpOnly: num só, o segundo
// login substitui o primeiro e o corte não tem quem o sofra. Foi exatamente
// nesse ponto que a entrega parou na lista do dono em vez de provar o corte.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../..');
const SLUG = 'licenca-por-workspace';
const CONTAINER = 'aioson-vps';
const DATABASE = 'aioson_play_online';
const PLAY_DOMAIN = process.env.PLAY_DOMAIN ?? '127-0-0-1.sslip.io';
const PANEL_URL = `https://play.${PLAY_DOMAIN}`;
const IS_WINDOWS = process.platform === 'win32';
const WALKTHROUGHS = resolve(REPO_ROOT, '.aioson/qa/walkthroughs', SLUG);

/** Roteiro, navegador que o roda, e o que ele deixa para o próximo. */
const RUNS = [
  { script: 'workspace-coadmin-and-entitlement.json', browser: 'owner' },
  { script: 'coadmin-opens-settings.json', browser: 'coadmin' },
  { script: 'owner-revokes-coadmin-session.json', browser: 'owner' },
  { script: 'coadmin-cut-on-next-request.json', browser: 'coadmin' },
];

/** Apps que os roteiros instalam; ficar de uma rodada anterior trava o wizard. */
const APPS_TO_CLEAR = ['paid-deck'];

const browsers = new Map();

function log(message) {
  process.stdout.write(`harness-smoke: ${message}\n`);
}

function docker(args, options = {}) {
  return spawnSync('docker', args, { encoding: 'utf8', ...options });
}

function sql(statement) {
  return docker(['exec', CONTAINER, 'mysql', '-N', '-B', '-e', statement, DATABASE]);
}

// --- pré-condições ---------------------------------------------------------

function requireStack() {
  // RG-boot já sabe responder isto, e responder duas coisas diferentes sobre o
  // mesmo stack é como um contrato começa a mentir.
  const probe = spawnSync(process.execPath, [join(HERE, 'harness-boot-probe.mjs')], {
    stdio: 'inherit',
  });
  return probe.status === 0;
}

async function requireMarketplace(retries = 10) {
  for (let attempt = 0; attempt < retries; attempt += 1) {
    const probe = docker([
      'exec',
      CONTAINER,
      'curl',
      '-fsS',
      '--max-time',
      '5',
      'http://marketplace:8080/health',
    ]);
    if (probe.status === 0) {
      log('marketplace simulado respondendo');
      return true;
    }
    await delay(2000);
  }
  log('o marketplace simulado não respondeu — rode `docker compose exec vps vps-simulate`');
  return false;
}

// --- estado ----------------------------------------------------------------

/**
 * O roteiro 1 começa na FirstRun: a instalação precisa estar SEM DONO, sem
 * sessão viva e sem o app pago instalado. Desinstalar vem antes de apagar as
 * linhas — o `uninstall` lê a tabela `apps` que a limpeza não toca, mas o
 * wizard recusa começar com uma sessão de instalação viva.
 */
function resetState() {
  const installed = sql('select slug from apps');
  if (installed.status !== 0) {
    log(`não consegui ler o banco do painel: ${installed.stderr.trim()}`);
    return false;
  }
  const slugs = installed.stdout.split('\n').map((line) => line.trim()).filter(Boolean);

  for (const slug of slugs.filter((candidate) => APPS_TO_CLEAR.includes(candidate))) {
    log(`desinstalando ${slug} de uma rodada anterior…`);
    const uninstall = docker([
      'exec',
      '-u',
      'aioson',
      CONTAINER,
      'node',
      '/opt/aioson/play-online-src/apps/core/dist/cli/index.js',
      'uninstall',
      slug,
      '--actor',
      'harness-smoke',
    ]);
    if (uninstall.status !== 0) {
      log(`uninstall ${slug} falhou: ${uninstall.stderr.trim() || uninstall.stdout.trim()}`);
      return false;
    }
  }

  const wipe = sql(
    'delete from install_session_logs; delete from install_sessions; ' +
      'delete from owner_sessions; delete from panel_login_attempts; delete from installations',
  );
  if (wipe.status !== 0) {
    log(`limpeza falhou: ${wipe.stderr.trim()}`);
    return false;
  }
  log('estado zerado: sem dono, sem sessão, sem app pago — a FirstRun é o começo');
  return true;
}

// --- navegadores -----------------------------------------------------------

function findChrome() {
  const fromEnv = process.env.AIOSON_BROWSER_CHROME;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  const candidates = IS_WINDOWS
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        join(process.env.LOCALAPPDATA ?? '', 'Google\\Chrome\\Application\\chrome.exe'),
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
    : [
        '/usr/bin/google-chrome',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      ];
  return candidates.find((candidate) => candidate && existsSync(candidate)) ?? null;
}

async function cdpReady(port) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return true;
    } catch {
      // ainda subindo
    }
    await delay(1000);
  }
  return false;
}

async function launchBrowser(role, port) {
  const chrome = findChrome();
  if (!chrome) {
    log('não achei um Chrome. Aponte AIOSON_BROWSER_CHROME para o executável.');
    return false;
  }

  // Perfil descartável por navegador: `--ignore-certificate-errors` só vale em
  // perfil próprio, e dois perfis é o que dá DUAS sessões vivas ao mesmo tempo.
  const profile = mkdtempSync(join(tmpdir(), `aioson-harness-${role}-`));
  const child = spawn(
    chrome,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--ignore-certificate-errors',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      'about:blank',
    ],
    { stdio: 'ignore', detached: false },
  );
  browsers.set(role, { child, profile, port });

  if (!(await cdpReady(port))) {
    log(`o Chrome de ${role} não abriu o CDP em ${port}`);
    return false;
  }
  log(`navegador ${role}: CDP em http://127.0.0.1:${port}`);
  return true;
}

function closeBrowsers() {
  for (const [role, browser] of browsers) {
    try {
      if (IS_WINDOWS && browser.child.pid) {
        spawnSync('taskkill', ['/pid', String(browser.child.pid), '/T', '/F'], {
          stdio: 'ignore',
        });
      } else {
        browser.child.kill('SIGTERM');
      }
    } catch {
      // já morreu
    }
    try {
      rmSync(browser.profile, { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // perfil em uso pelo Chrome saindo; temp é descartável de qualquer jeito
    }
    log(`navegador ${role} fechado`);
  }
  browsers.clear();
}

// --- travessia -------------------------------------------------------------

function replay({ script, browser }) {
  const target = browsers.get(browser);
  log(`▶ ${script} (navegador ${browser})`);
  const run = spawnSync(
    IS_WINDOWS ? 'aioson.cmd' : 'aioson',
    [
      'browser:run',
      '.',
      `--script=${join(WALKTHROUGHS, script)}`,
      `--url=${PANEL_URL}`,
      `--slug=${SLUG}`,
      `--cdp=http://127.0.0.1:${target.port}`,
    ],
    { cwd: REPO_ROOT, stdio: 'inherit', shell: IS_WINDOWS },
  );
  return run.status === 0;
}

/**
 * A mudança de estado por trás da tela. O roteiro 4 prova que o co-administrador
 * cai no login; esta consulta prova que foi a revogação que o derrubou, e que
 * a trilha registrou quem cortou a sessão de quem — sem Bearer nenhum.
 */
/**
 * Um escalar do banco, ou `null` quando a consulta não respondeu. Nunca um
 * número inventado: `Number('')` é `0`, e um `0` vindo de consulta quebrada
 * faria a asserção de "nenhum Bearer na metadata" passar justamente quando não
 * dá para saber. Falha de leitura é falha, não ausência.
 */
function scalar(statement) {
  const result = sql(statement);
  if (result.status !== 0) {
    log(`consulta falhou: ${result.stderr.trim()}`);
    return null;
  }
  const value = Number(result.stdout.trim());
  return Number.isFinite(value) ? value : null;
}

function countRevocations() {
  return scalar("select count(*) from install_audit_log where action = 'panel_session_revoked'");
}

function assertRevocationOnTheTrail(baseline) {
  const revokedNow = countRevocations();
  const softDeleted = scalar(
    'select count(*) from owner_sessions where revoked_at is not null',
  );
  const leakedBearers = scalar(
    "select count(*) from install_audit_log where action = 'panel_session_revoked' and metadata like '%bearer%'",
  );

  if (baseline === null || revokedNow === null || softDeleted === null || leakedBearers === null) {
    log('trilha ilegível — sem consulta não há evidência de estado');
    return false;
  }

  // Delta, não total: `install_audit_log` sobrevive à limpeza de propósito
  // (retenção de 90d), e um total acumulado de rodadas antigas passaria mesmo
  // que esta travessia não tivesse revogado nada.
  const revocations = revokedNow - baseline;

  const ok = revocations >= 1 && softDeleted >= 1 && leakedBearers === 0;
  log(
    ok
      ? `trilha: +${revocations} panel_session_revoked nesta travessia, ${softDeleted} sessão(ões) com revoked_at, nenhum Bearer na metadata`
      : `trilha inesperada: revogações nesta travessia=${revocations} linhas=${softDeleted} bearer=${leakedBearers}`,
  );
  return ok;
}

// --- execução --------------------------------------------------------------

process.on('SIGINT', () => {
  closeBrowsers();
  process.exit(130);
});

let ok = false;
try {
  if (!requireStack()) throw new Error('o stack do docker/dev-vps não está de pé');
  if (!(await requireMarketplace())) throw new Error('marketplace simulado fora do ar');
  if (!resetState()) throw new Error('não consegui zerar o estado do painel');
  const revocationsBefore = countRevocations();

  if (!(await launchBrowser('owner', 19222))) throw new Error('navegador do dono não subiu');
  if (!(await launchBrowser('coadmin', 19223))) throw new Error('navegador do co-adm não subiu');

  // Sequencial e sem `--continue`: cada roteiro depende do estado que o
  // anterior deixa, e parar no primeiro vermelho é o que dá um diagnóstico.
  let allGreen = true;
  for (const run of RUNS) {
    if (!replay(run)) {
      log(`✗ ${run.script} reprovou — os roteiros seguintes não foram rodados`);
      allGreen = false;
      break;
    }
  }

  ok = allGreen && assertRevocationOnTheTrail(revocationsBefore);
} catch (error) {
  log(String(error instanceof Error ? error.message : error));
} finally {
  closeBrowsers();
}

log(ok ? 'OK — a travessia inteira passou no stack real' : 'FALHOU');
process.exit(ok ? 0 : 1);
