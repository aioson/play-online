// Marketplace de mentira — o lado do aioson.com que ainda não existe.
//
// O painel busca o Catálogo em `/api/aioson-play/apps?targets=vps` sob o Bearer
// do dono, e o core baixa o build em
// `/api/aioson-play/apps/{slug}/versions/{v}/download` — também sob o Bearer.
// Nenhuma das duas rotas está publicada no aioson.com (QA-FINDING-04 / OQ-5,
// ver `.aioson/docs/integrations/play-online-vps-catalog.md` §1 e §3.1). Sem
// provedor, o Catálogo do painel só alcança "indisponível" e a instalação nunca
// começa.
//
// Este servidor fala aquele contrato — o documentado, não uma aproximação — para
// que o VPS simulado exercite o caminho de produção inteiro. Só o outro lado do
// fio é controlado: painel, core, PM2 e Caddy rodam de verdade.
//
// Sem dependência nenhuma de propósito: roda direto na imagem node:22-alpine,
// montado como volume, sem build de imagem própria.

import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

import { handleAiGatewayRoute } from './ai-gateway.mjs';
import { handlePublishRoute, isStagedVersionDir } from './staged-versions.mjs';

const PORT = Number(process.env.MARKETPLACE_PORT ?? 8080);
const APPS_DIR = process.env.APPS_DIR ?? '/srv/apps';
const UPSTREAM_DIR = process.env.UPSTREAM_DIR ?? '/upstream';
const PACK_DIR = process.env.PACK_DIR ?? '/var/lib/marketplace';

// Estado do Catálogo. O painel tem desfechos textualmente distintos
// (AC-refound-09, AC-cloud-02) e o dono só consegue vê-los se o provedor puder
// falhar sob comando. `GET /__mode/<modo>` troca isto em memória — instrumento
// de teste, nunca contrato de produto.
//
// `forbidden` sobrevive como resíduo: RULE-cloud-02 tirou o 403 de catálogo do
// contrato, e o modo continua aqui justamente para provar que o painel trata um
// 403 residual como indisponibilidade, não como estado de conta.
//
// Os três modos de direito (AC-cloud-01/AC-cloud-02) forçam a recusa do
// download sem depender de assinar nada: `paid_missing` e `paid_expired`
// respondem "sem assinatura" e "assinatura vencida", e `identity_rejected`
// recusa a identidade. Eles mexem no **direito**, não no preço, de propósito: o
// card precisa continuar oferecendo "Instalar" para o wizard chegar até o
// download e mostrar cada estado. O outro lado do AC-cloud-04 — o card com
// "Assine para instalar" — se prova com `MARKETPLACE_PAID_SLUGS` e as rotas de
// assinatura, sem modo nenhum ligado.
//
// `provision_rate_limited` é o único modo que não fala de Catálogo: força o 429
// das duas rotas de token de provisionamento (IF-cloud-06), o desfecho que o
// instalador precisa saber abortar e que não dá para produzir de outro jeito
// numa simulação sem limite de taxa de verdade.
const MODES = new Set([
  'list',
  'empty',
  'unauthenticated',
  'forbidden',
  'server_error',
  'invalid',
  'dead',
  'paid_missing',
  'paid_expired',
  'identity_rejected',
  'provision_rate_limited',
  // licenca-por-workspace (AC-lpw-01, AC-lpw-02) — todo app PAID responde
  // `active` para quem é membro de algum workspace, sem compra pessoal
  // nenhuma. É o modo que deixa o smoke do funcionário rodar sem montar uma
  // compra de verdade; a assinatura por workspace de verdade está nas rotas
  // `/api/workspaces/{id}/apps/{slug}/subscription`.
  'workspace_active',
]);
let mode = process.env.MARKETPLACE_MODE ?? 'list';

/**
 * Apps cobrados nesta simulação. Vazio por padrão: o `flow-deck` do Fluxo 1
 * segue FREE e instala sem assinatura nenhuma (AC-cloud-04). Um app também é
 * PAID quando o próprio manifest diz `"pricing": "paid"`.
 */
const PAID_SLUGS = new Set(
  (process.env.MARKETPLACE_PAID_SLUGS ?? '')
    .split(',')
    .map((slug) => slug.trim())
    .filter(Boolean),
);

/**
 * Assinatura por app e por conta (AC-cloud-03), em memória.
 * `conta → slug → 'active' | 'expired'`. Cancelar deixa `expired` — vencida não
 * é o mesmo que nunca assinada, e as duas têm texto próprio no painel.
 */
const subscriptions = new Map();
const expiredPlans = new Set();

/**
 * licenca-por-workspace (AC-lpw-01) — assinatura por **workspace** e por app.
 * `workspaceId → slug → 'active' | 'expired'`.
 *
 * É a compra da empresa: quem é membro do workspace tem direito ao app sem
 * nenhuma compra pessoal. Cancelar deixa `expired`, pelo mesmo motivo da
 * assinatura pessoal — vencida e nunca-assinada são estados distintos, com
 * textos distintos no painel (AC-lpw-12).
 */
const workspaceSubscriptions = new Map();

/**
 * licenca-por-workspace (AC-lpw-03, AC-lpw-04) — assentos de dispositivo.
 * `licenseId → deviceId → { activatedByUserId, clientKind, activatedAt, lastValidatedAt }`.
 *
 * A bancada não modelava assento nenhum, então o caminho que a feature muda —
 * o dispositivo do membro ocupando um assento **em nome dele** — não tinha onde
 * ser exercitado localmente. Aqui ele passa a existir, do mesmo jeito que
 * `play-online-cloud` fez para a assinatura por app.
 *
 * A chave do assento é o `deviceId`, nunca a conta: é isso que faz a mesma
 * máquina chegando pelos dois caminhos ocupar UM assento (RULE-lpw-10).
 */
const seats = new Map();

/** 3 assentos por compra — o mesmo número de hoje (RULE-lpw-03). */
const MAX_DEVICES = Number(process.env.MARKETPLACE_MAX_DEVICES ?? 3);

/**
 * A licença que dá direito a esta conta neste app, ou `null` quando não há.
 * Licença de workspace ganha da pessoal quando as duas existem — é a da
 * empresa que tem assentos para a equipe.
 */
function licenseFor(account, slug) {
  for (const workspace of workspacesForAccount(account)) {
    if (workspaceSubscriptions.get(workspace.id)?.get(slug) === 'active') {
      return { id: `lic-ws-${workspace.id}-${slug}`, slug, workspace };
    }
  }
  if (subscriptions.get(account)?.get(slug) === 'active') {
    return { id: `lic-user-${account}-${slug}`, slug, workspace: null };
  }
  return null;
}

function seatsOf(licenseId) {
  const existing = seats.get(licenseId);
  if (existing) return existing;
  const created = new Map();
  seats.set(licenseId, created);
  return created;
}

/** O corpo que o Play espera de validate/activate. */
function licenseStateBody(license, valid) {
  return {
    valid,
    status: valid ? 'ACTIVE' : 'UNKNOWN',
    state: valid ? 'ACTIVE' : 'UNKNOWN',
    kind: valid ? 'SUBSCRIPTION' : 'UNKNOWN',
    license_id: valid ? license.id : null,
    expires_at: null,
    grace_until: null,
    max_devices: valid ? MAX_DEVICES : null,
    entitlement_token: valid ? `simulated.${license.id}` : null,
    // AC-lpw-07 — de onde o direito veio; `null` é compra pessoal.
    workspace_name: valid ? license.workspace?.name ?? null : null,
  };
}

/**
 * Clientes que este aioson.com conhece, para a emissão poder responder
 * `customer_not_found` (IF-cloud-06). Vazio por padrão — todo e-mail é um
 * cliente —, para o caminho feliz do smoke funcionar sem configurar nada. Com
 * a lista preenchida, só os e-mails dela emitem token.
 */
const KNOWN_CUSTOMERS = new Set(
  (process.env.MARKETPLACE_KNOWN_CUSTOMERS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean),
);

/**
 * Tokens de provisionamento vivos (IF-cloud-06), em memória.
 * `token → { ownerUserId, ownerEmail, projectId, expiresAt, consumedAt }`.
 *
 * O token consumido continua no mapa de propósito: `token_consumed` e
 * `token_expired` são desfechos distintos de "token que não existe", e o painel
 * tem texto próprio para cada um (AC-cloud-05). Apagar na troca colapsaria os
 * três num 404 só.
 */
const provisioningTokens = new Map();

/**
 * Instalações registradas pela troca de token, `aioson_play_id → registro`. É o
 * lado servidor de "a instalação nasce registrada em nome do cliente": o mesmo
 * que `POST /api/aioson-play/installations` faria se o dono estivesse na frente
 * de um navegador.
 */
const provisionedInstallations = new Map();

/**
 * licenca-por-workspace (AC-lpw-09, AC-lpw-10) — os workspaces desta simulação.
 *
 * Até aqui `GET /api/workspaces` devolvia uma lista fixa para qualquer Bearer e
 * `by-id/...` respondia `{ ok: true }` para **qualquer** subcaminho — inclusive
 * `/members`, que por isso nunca produzia co-administrador nenhum. Sem membro
 * de verdade, o caminho que o painel usa para reconhecer um co-administrador
 * não existia na bancada, e o defeito do vínculo era invisível aqui.
 *
 * Os membros são declarados por e-mail porque é o e-mail que o operador digita
 * no login; a conta sai dele por `accountIdFor`, o mesmo derivador que a
 * emissão do Bearer usa.
 *
 * Formato de `MARKETPLACE_WORKSPACES` (JSON):
 *   [{ "id": "ws-acme", "name": "Acme", "slug": "acme",
 *      "owner": "dono@simulacao.test",
 *      "members": { "admin@simulacao.test": "ADMIN" } }]
 */
const DEFAULT_WORKSPACES = [
  {
    id: 'ws-local',
    name: 'Workspace local',
    slug: 'workspace-local',
    owner: 'dono@simulacao.test',
    members: {
      'admin@simulacao.test': 'ADMIN',
      'func@simulacao.test': 'MEMBER',
    },
  },
];

const workspaces = new Map(
  parseWorkspaces(process.env.MARKETPLACE_WORKSPACES).map((workspace) => [
    workspace.id,
    workspace,
  ]),
);

function parseWorkspaces(raw) {
  const declared = (() => {
    if (!raw) return DEFAULT_WORKSPACES;
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : DEFAULT_WORKSPACES;
    } catch {
      console.log('[marketplace] MARKETPLACE_WORKSPACES inválido — usando o padrão');
      return DEFAULT_WORKSPACES;
    }
  })();

  return declared.map((workspace) => ({
    id: String(workspace.id),
    name: String(workspace.name ?? workspace.id),
    slug: String(workspace.slug ?? workspace.id),
    ownerEmail: String(workspace.owner ?? 'dono@simulacao.test'),
    members: Object.entries(workspace.members ?? {}).map(([email, role]) => ({
      email: String(email),
      role: String(role).toUpperCase(),
    })),
  }));
}

/**
 * Instalações que este aioson.com conhece, `aioson_play_id → registro`.
 *
 * A troca do token de provisionamento já escrevia aqui; o registro interativo
 * (`POST /api/aioson-play/installations`, o que o painel chama no FirstRun)
 * passa a escrever também. Sem isso não há de quem seja a instalação, e nem o
 * vínculo nem a rota `/members` têm como recusar quem não é dono.
 */
const installations = provisionedInstallations;

/** OWNER, ADMIN, MEMBER — ou `null` quando a conta não pertence ao workspace. */
function workspaceRoleOf(workspace, account) {
  if (!workspace || !account) return null;
  if (accountIdFor(workspace.ownerEmail) === account) return 'OWNER';
  const member = workspace.members.find((entry) => accountIdFor(entry.email) === account);
  return member ? member.role : null;
}

function workspacesForAccount(account) {
  return [...workspaces.values()].filter(
    (workspace) => workspaceRoleOf(workspace, account) !== null,
  );
}

/** Os membros como a rota `/members` do aioson.com os devolve. */
function membersOf(workspace) {
  return [
    {
      user_id: accountIdFor(workspace.ownerEmail),
      email: workspace.ownerEmail,
      display_name: workspace.ownerEmail.split('@')[0],
      role: 'OWNER',
    },
    ...workspace.members.map((member) => ({
      user_id: accountIdFor(member.email),
      email: member.email,
      display_name: member.email.split('@')[0],
      role: member.role,
    })),
  ];
}

const log = (...args) => console.log('[marketplace]', ...args);

// ─── empacotamento ───────────────────────────────────────────────────────────

/**
 * Monta o tarball publicável de um app a partir de `apps/<slug>/`.
 *
 * Layout npm-pack (`package/…`): o TarExtractor do core remove o diretório
 * comum de topo (`tar-extractor.ts:detectStripComponents`), então o app é
 * extraído direto em `install_dir`.
 *
 * Quando existe um tree upstream montado em `upstream/<slug>/dist`, o build de
 * verdade daquele app entra como `public/`. É o que faz a simulação servir a UI
 * real em vez de uma maquete.
 *
 * `layers` são copiadas em ordem por cima umas das outras: a base sozinha, ou a
 * base e a sobreposição de uma versão preparada (`staged-versions.mjs`). O
 * manifest que vale é o que sobra por cima.
 */
function packApp(slug, layers = [join(APPS_DIR, slug)]) {
  const stageRoot = join(PACK_DIR, 'stage', slug);
  const stage = join(stageRoot, 'package');

  rmSync(stageRoot, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  for (const layer of layers) cpSync(layer, stage, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(stage, 'manifest.json'), 'utf8'));

  const upstreamDist = join(UPSTREAM_DIR, slug, 'dist');
  const publicDir = join(stage, 'public');
  if (existsSync(join(upstreamDist, 'index.html'))) {
    cpSync(upstreamDist, publicDir, { recursive: true });
    log(`${slug}: UI de verdade vinda de ${upstreamDist}`);
  } else {
    mkdirSync(publicDir, { recursive: true });
    writeFileSync(join(publicDir, 'index.html'), placeholderUi(manifest), 'utf8');
    log(`${slug}: sem build upstream em ${upstreamDist} — servindo página de aviso`);
  }

  const tarball = join(PACK_DIR, `${slug}-${manifest.version}.tgz`);
  rmSync(tarball, { force: true });
  // busybox tar. `-C stageRoot package` mantém o diretório de topo no arquivo.
  execFileSync('tar', ['-czf', tarball, '-C', stageRoot, 'package'], { stdio: 'inherit' });

  const checksum = createHash('sha256').update(readFileSync(tarball)).digest('hex');
  const bytes = statSync(tarball).size;
  rmSync(stageRoot, { recursive: true, force: true });

  log(`${slug}@${manifest.version} empacotado — ${bytes} bytes, sha256 ${checksum.slice(0, 12)}…`);
  return { slug, manifest, tarball, checksum, bytes };
}

function placeholderUi(manifest) {
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${manifest.name}</title>
<style>body{font:16px/1.6 system-ui,sans-serif;margin:0;display:grid;place-items:center;
min-height:100vh;background:#0b0d12;color:#e6e8ee}main{max-width:34rem;padding:2rem}
code{background:#1a1e27;padding:.15em .4em;border-radius:4px}</style></head>
<body><main><h1>${manifest.name}</h1>
<p>Este pacote foi instalado sem o build da interface.</p>
<p>Monte o tree do app em <code>/upstream/${manifest.slug}</code> no container
<code>marketplace</code> (variável <code>FLOW_DECK_SRC</code>) e reinstale para
servir a UI de verdade.</p></main></body></html>`;
}

const catalog = new Map();

function packAll() {
  mkdirSync(PACK_DIR, { recursive: true });
  const slugs = readdirSync(APPS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !isStagedVersionDir(entry.name))
    .map((entry) => entry.name);

  for (const slug of slugs) {
    try {
      const packed = packApp(slug);
      catalog.set(packed.manifest.slug, packed);
    } catch (err) {
      log(`ERRO ao empacotar ${slug}: ${err.message}`);
    }
  }
}

// ─── contrato do Catálogo ────────────────────────────────────────────────────

/** `free` ou `paid` — o preço que o Catálogo põe no card (AC-cloud-04). */
function pricingOf(manifest) {
  return manifest.pricing === 'paid' || PAID_SLUGS.has(manifest.slug) ? 'paid' : 'free';
}

/**
 * A conta por trás do Bearer. Os bearers desta simulação carregam `user_id` no
 * payload; qualquer outro formato vira uma conta derivada da própria string —
 * o que importa é que o mesmo Bearer sempre caia na mesma conta.
 */
function accountOf(bearer) {
  if (!bearer) return null;
  const payload = bearer.split('.')[1];
  if (payload) {
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (typeof parsed.user_id === 'string' && parsed.user_id) return parsed.user_id;
    } catch {
      /* não é o JWT de mentira: cai no hash abaixo */
    }
  }
  return `anon-${createHash('sha256').update(bearer).digest('hex').slice(0, 12)}`;
}

/** O e-mail do payload do Bearer, quando ele o carrega. */
function emailOf(bearer) {
  const payload = bearer?.split('.')[1];
  if (!payload) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed.email === 'string' && parsed.email ? parsed.email : null;
  } catch {
    return null;
  }
}

/**
 * O direito desta conta a este app (AC-cloud-04). FREE nunca exige nada; PAID
 * responde o que a assinatura desta conta diz, e os modos de teste forçam o
 * estado sem precisar assinar.
 */
function entitlementFor(account, manifest) {
  if (pricingOf(manifest) === 'free' && mode !== 'paid_missing' && mode !== 'paid_expired') {
    // RULE-lpw-06: FREE nunca exige workspace nem consome assento.
    return 'not_required';
  }
  if (mode === 'paid_missing') return 'missing';
  if (mode === 'paid_expired') return 'expired';
  // licenca-por-workspace: o modo do smoke concede pelo workspace, sem
  // ninguém ter assinado pessoalmente — é o caso do funcionário usando o app
  // que a empresa comprou.
  if (mode === 'workspace_active' && workspacesForAccount(account).length > 0) return 'active';

  const personal = subscriptions.get(account)?.get(manifest.slug) ?? null;
  if (personal === 'active') return 'active';

  // AC-lpw-01 — a compra do workspace vale para todo membro dele. `active` de
  // qualquer origem ganha; entre nada e vencido, vencido é a resposta mais
  // informativa e é a que o painel sabe distinguir.
  const fromWorkspace = workspaceEntitlementFor(account, manifest.slug);
  if (fromWorkspace === 'active') return 'active';
  return personal ?? fromWorkspace ?? 'missing';
}

/** O melhor direito que os workspaces desta conta dão a este app. */
function workspaceEntitlementFor(account, slug) {
  let best = null;
  for (const workspace of workspacesForAccount(account)) {
    const status = workspaceSubscriptions.get(workspace.id)?.get(slug);
    if (status === 'active') return 'active';
    if (status) best = status;
  }
  return best;
}

/**
 * Uma linha do Catálogo, em snake_case, como o normalizador do painel espera
 * (`aioson-com-client.ts:normalizeCatalogEntry`). Campos extras são ignorados
 * do outro lado, então o que sai daqui é só o que o contrato define.
 *
 * RULE-cloud-02: a listagem não filtra por plano — toda conta identificada vê a
 * lista inteira, e o direito viaja por linha.
 */
function catalogRow({ manifest }, { account = null, baseUrl = '' } = {}) {
  const pricing = pricingOf(manifest);
  return {
    slug: manifest.slug,
    name: manifest.name,
    version: manifest.version,
    description: manifest.description ?? null,
    vps_partial: manifest.vps_partial === true,
    vps_partial_notes: manifest.vps_partial_notes ?? null,
    requires_auth_embedded: manifest.requires_auth_embedded === true,
    pricing,
    entitlement: entitlementFor(account, manifest),
    ...(pricing === 'paid'
      ? { subscribe_url: `${baseUrl}/apps/${encodeURIComponent(manifest.slug)}/subscribe` }
      : {}),
  };
}

function vpsApps(options = {}) {
  return [...catalog.values()]
    .filter(({ manifest }) => Array.isArray(manifest.targets) && manifest.targets.includes('vps'))
    .map((entry) => catalogRow(entry, options));
}

/**
 * O identificador do dono por trás de um e-mail. Uma função só porque dois
 * caminhos precisam chegar à mesma conta: o login do painel
 * (`POST /api/app-auth/token`) e a troca do token de provisionamento, que
 * registra a instalação antes de o cliente logar pela primeira vez. Se os dois
 * divergissem, o cliente entraria numa conta que não é dona da própria
 * instalação (AC-cloud-05).
 */
function accountIdFor(email) {
  // Normalizado: o operador emite o token com o e-mail como o escreveu e o
  // cliente loga com o e-mail como ele o escreve. Sem isto, uma maiúscula de
  // diferença põe o cliente numa conta que não é dona da própria instalação.
  return `local-${createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 12)}`;
}

/**
 * Bearer de mentira no formato JWT que o painel decodifica sem validar
 * assinatura (`parseBearerPayload`: header.payload.signature em base64url).
 */
function issueBearer(email) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header = encode({ alg: 'none', typ: 'JWT' });
  const payload = encode({
    exp: now + 30 * 24 * 60 * 60,
    iat: now,
    user_id: accountIdFor(email),
    email,
  });
  return `${header}.${payload}.local-simulation`;
}

// ─── servidor ────────────────────────────────────────────────────────────────

const json = (res, status, body) => {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json',
    'access-control-allow-origin': '*',
  });
  res.end(payload);
};

/**
 * Lê o corpo e entrega o JSON ao callback. Corpo ausente ou inválido vira `{}`
 * — quem chama valida o que precisa e devolve o erro do próprio contrato, em
 * vez de um 400 genérico que nenhum consumidor sabe ler.
 */
const withJsonBody = (req, done) => {
  let raw = '';
  req.on('data', (chunk) => (raw += chunk));
  req.on('end', () => {
    try {
      done(raw ? JSON.parse(raw) : {});
    } catch {
      done({});
    }
  });
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'marketplace'}`);
  const path = url.pathname;

  if (path.startsWith('/__mode/')) {
    const next = decodeURIComponent(path.slice('/__mode/'.length));
    if (!MODES.has(next)) {
      return json(res, 400, { error: `modo desconhecido: ${next}`, known: [...MODES] });
    }
    mode = next;
    log(`modo do Catálogo → ${mode}`);
    return json(res, 200, { mode });
  }

  if (path === '/__repack') {
    packAll();
    return json(res, 200, { packed: [...catalog.keys()] });
  }

  // banco-do-app (CAP-bda-migrate) — publica uma versão preparada de um app.
  if (handlePublishRoute(path, { appsDir: APPS_DIR, pack: packApp, catalog, json, res, log })) return;

  if (path === '/health') {
    return json(res, 200, {
      ok: true,
      mode,
      apps: [...catalog.keys()],
      // O que o smoke headless precisa olhar sem abrir navegador: se a
      // instalação nasceu registrada e se o token foi mesmo consumido.
      provisioning: {
        tokens_issued: provisioningTokens.size,
        tokens_consumed: [...provisioningTokens.values()].filter((t) => t.consumedAt).length,
        installations: [...provisionedInstallations.keys()],
      },
    });
  }

  if (path === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(indexPage());
  }

  // Troca de credencial. É por aqui que a simulação entra: o login real do
  // painel resolve a base por `AIOSON_COM_URL`, então a mesma tela de produção
  // troca a credencial aqui. Aceita qualquer e-mail e qualquer senha, e deriva
  // o identificador do dono do e-mail — por isso repetir o mesmo e-mail
  // importa, e a senha não. A única senha recusada é `senha-errada`: com ela,
  // o roteiro prova a senha errada no portão da escrita liberada
  // (bancos-gerenciados, AC-bgr-36) sem precisar de outra conta.
  if (path === '/api/app-auth/token' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      let email = 'dono@local';
      let password = '';
      try {
        const parsed = JSON.parse(body);
        email = parsed.email ?? email;
        password = String(parsed.password ?? '');
      } catch {
        /* corpo inválido cai no e-mail padrão */
      }
      if (password === 'senha-errada') return json(res, 401, { error: 'invalid_credentials', message: 'invalid credentials' });
      json(res, 200, { bearer: issueBearer(email) });
    });
    return undefined;
  }

  // Página de assinatura de um app PAID — o destino de "Assine para instalar".
  // A conta de verdade assina no aioson.com; aqui a página só mostra o estado e
  // as duas chamadas que o smoke local usa (AC-cloud-03).
  const subscribePage = path.match(/^\/apps\/([^/]+)\/subscribe$/);
  if (subscribePage) {
    const slug = decodeURIComponent(subscribePage[1]);
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(subscribePageHtml(slug));
  }

  // Rotas sob a identidade do dono. Todas exigem Bearer — o Catálogo é ligado à
  // identidade, nunca uma superfície anônima (contrato §"Decisão"); o gate por
  // app acontece no download (RULE-cloud-02).
  const bearer = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  const account = accountOf(bearer);
  const baseUrl = `http://${req.headers.host ?? `localhost:${PORT}`}`;

  if (path === '/__account/expired-plan' && (req.method === 'PUT' || req.method === 'DELETE')) {
    if (!bearer || !account) return json(res, 401, { error: 'authentication_required' });
    if (req.method === 'PUT') expiredPlans.add(account);
    else expiredPlans.delete(account);
    return json(res, 200, { expired: expiredPlans.has(account) });
  }

  // ─── tokens de provisionamento (IF-cloud-06) ───────────────────────────────
  //
  // O par que faz a instalação headless: o operador emite um token em nome de
  // um cliente e o passa ao instalador; o painel troca o token, e a instalação
  // já nasce registrada e vinculada aqui, sem ninguém abrir navegador
  // (AC-cloud-05).

  // Emissão — sob a credencial do operador.
  if (path === '/api/aioson-play/provisioning-tokens' && req.method === 'POST') {
    if (mode === 'provision_rate_limited') {
      return json(res, 429, { error: 'rate_limited' });
    }
    if (!bearer) return json(res, 401, { error: 'operator_credential_rejected' });

    return withJsonBody(req, (body) => {
      const email = String(body.customer_email ?? '').trim().toLowerCase();
      if (!email) {
        return json(res, 404, { error: 'customer_not_found' });
      }
      if (KNOWN_CUSTOMERS.size > 0 && !KNOWN_CUSTOMERS.has(email)) {
        log(`emissão recusada — ${email} não está em MARKETPLACE_KNOWN_CUSTOMERS`);
        return json(res, 404, { error: 'customer_not_found' });
      }

      // `ttl_minutes: 0` nasce vencido de propósito: é como o smoke prova o
      // ramo `token_expired` sem esperar o relógio.
      const ttlMinutes = Number.isFinite(Number(body.ttl_minutes))
        ? Math.max(0, Number(body.ttl_minutes))
        : 60;
      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);

      provisioningTokens.set(token, {
        ownerUserId: accountIdFor(email),
        ownerEmail: email,
        projectId: typeof body.project_id === 'string' && body.project_id ? body.project_id : null,
        expiresAt,
        consumedAt: null,
      });
      log(`token de provisionamento emitido para ${email} — vence em ${expiresAt.toISOString()}`);
      return json(res, 201, { token, expires_at: expiresAt.toISOString() });
    });
  }

  // Troca — sem sessão nenhuma. Uso único: o segundo uso do mesmo token é
  // recusado com `token_consumed` e não registra instalação nenhuma.
  if (path === '/api/aioson-play/provisioning-tokens/exchange' && req.method === 'POST') {
    if (mode === 'provision_rate_limited') {
      return json(res, 429, { error: 'rate_limited' });
    }

    return withJsonBody(req, (body) => {
      const token = typeof body.token === 'string' ? body.token : '';
      const record = provisioningTokens.get(token);
      // Resposta uniforme para token desconhecido: quem tenta adivinhar não
      // aprende nada com a diferença entre "nunca existiu" e "não é seu".
      if (!record) {
        log('troca recusada — token desconhecido');
        return json(res, 404, { error: 'token_invalid' });
      }
      if (record.consumedAt) {
        log(`troca recusada — token já usado em ${record.consumedAt.toISOString()}`);
        return json(res, 410, { code: 'token_consumed', error: 'token_consumed' });
      }
      if (record.expiresAt.getTime() <= Date.now()) {
        log(`troca recusada — token vencido em ${record.expiresAt.toISOString()}`);
        return json(res, 410, { code: 'token_expired', error: 'token_expired' });
      }

      record.consumedAt = new Date();
      const aiosonPlayId = typeof body.aioson_play_id === 'string' && body.aioson_play_id
        ? body.aioson_play_id
        : `local-${randomBytes(8).toString('hex')}`;
      provisionedInstallations.set(aiosonPlayId, {
        ownerUserId: record.ownerUserId,
        ownerEmail: record.ownerEmail,
        projectId: record.projectId,
        machineLabel: body.machine_label ?? null,
        platform: body.platform ?? null,
        appVersion: body.app_version ?? null,
        registeredAt: record.consumedAt.toISOString(),
      });
      log(
        `instalação ${aiosonPlayId} registrada para ${record.ownerEmail}` +
          `${record.projectId ? ` no projeto ${record.projectId}` : ''}`,
      );
      return json(res, 200, {
        owner_user_id: record.ownerUserId,
        owner_email: record.ownerEmail,
        project_id: record.projectId,
      });
    });
  }

  if (path === '/api/aioson-play/apps') {
    if (mode === 'dead') return req.socket.destroy();
    if (mode === 'server_error') return json(res, 503, { error: 'provedor fora do ar' });
    if (mode === 'invalid') return json(res, 200, { unexpected: true });
    if (mode === 'unauthenticated' || mode === 'identity_rejected' || !bearer) {
      return json(res, 401, { error: 'bearer ausente ou inválido' });
    }
    if (mode === 'forbidden') {
      return json(res, 403, { error: 'assinatura sem direito ao Catálogo' });
    }
    if (mode === 'empty') return json(res, 200, { apps: [] });

    const targets = url.searchParams.get('targets');
    const options = { account, baseUrl };
    const apps = targets === 'vps'
      ? vpsApps(options)
      : [...catalog.values()].map((entry) => catalogRow(entry, options));
    log(`catálogo servido — ${apps.length} app(s) para a conta ${account}`);
    return json(res, 200, { apps });
  }

  // Download do build sob a identidade do dono (AC-cloud-01, contrato §3.1).
  // Chamado pelo core (`marketplace-client.ts:downloadTarball`), que confere o
  // `x-checksum-sha256` contra o que streamou. Quem decide entregar é este
  // lado — o painel não decide nada por conta própria (RULE-cloud-01).
  const download = path.match(
    /^\/api\/aioson-play\/apps\/([^/]+)\/versions\/([^/]+)\/download$/,
  );
  if (download) {
    const slug = decodeURIComponent(download[1]);
    const version = decodeURIComponent(download[2]);

    if (mode === 'dead') return req.socket.destroy();
    if (mode === 'server_error') return json(res, 503, { ok: false, error: 'provedor fora do ar' });
    if (mode === 'identity_rejected' || !bearer) {
      log(`download ${slug}@${version} recusado — identidade não aceita`);
      return json(res, 401, { ok: false, error: 'authentication_required' });
    }

    const entry = catalog.get(slug);
    if (!entry) {
      return json(res, 404, { ok: false, error: 'catalog_app_not_found', slug });
    }
    if (entry.manifest.version !== version) {
      return json(res, 404, {
        ok: false,
        error: 'release_not_available',
        published: entry.manifest.version,
      });
    }

    const entitlement = entitlementFor(account, entry.manifest);
    if (entitlement === 'missing' || entitlement === 'expired') {
      const code = entitlement === 'expired'
        ? 'app_subscription_expired'
        : 'app_subscription_required';
      log(`download ${slug}@${version} recusado por direito (${code}) — conta ${account}`);
      return json(res, 403, { ok: false, error: code, code });
    }

    res.writeHead(200, {
      'content-type': 'application/gzip',
      'content-length': String(entry.bytes),
      'x-checksum-sha256': entry.checksum,
      'cache-control': 'no-store',
    });
    log(`download ${slug}@${version} entregue — conta ${account} (${entitlement})`);
    return createReadStream(entry.tarball).pipe(res);
  }

  // Assinar e cancelar um app na conta (AC-cloud-03). Muda o direito por conta
  // e por app na hora: a consulta seguinte do Catálogo já reflete.
  const subscription = path.match(/^\/api\/apps\/([^/]+)\/subscription$/);
  if (subscription && (req.method === 'POST' || req.method === 'DELETE')) {
    const slug = decodeURIComponent(subscription[1]);
    if (!bearer) return json(res, 401, { ok: false, error: 'authentication_required' });
    const entry = catalog.get(slug);
    if (!entry) return json(res, 404, { ok: false, error: 'catalog_app_not_found', slug });

    const owned = subscriptions.get(account) ?? new Map();
    subscriptions.set(account, owned);
    // Cancelar deixa `expired`, não apaga: vencida e nunca-assinada são estados
    // diferentes, com textos diferentes no painel (AC-cloud-02).
    const status = req.method === 'POST' ? 'active' : 'expired';
    owned.set(slug, status);
    log(`assinatura de ${slug} → ${status} para a conta ${account}`);
    return json(res, 200, { ok: true, slug, entitlement: status });
  }

  // licenca-por-workspace (AC-lpw-03, AC-lpw-04) — o assento de dispositivo.
  //
  // Quem reivindica é a conta do Bearer, sempre: a "sessão do dono" não existe
  // como conceito aqui, e é isso que a feature está provando (RULE-lpw-02).
  if (path === '/api/licenses/activate' && req.method === 'POST') {
    if (!bearer) return json(res, 401, { error: 'invalid_or_expired_token' });
    return withJsonBody(req, (body) => {
      const slug = typeof body?.app_slug === 'string' ? body.app_slug : '';
      const deviceId = typeof body?.device_id === 'string' ? body.device_id.trim() : '';
      if (!slug || !deviceId) return json(res, 400, { error: 'invalid_input' });

      const license = licenseFor(account, slug);
      if (!license) return json(res, 403, { error: 'activation_denied' });

      const licenseSeats = seatsOf(license.id);
      const existing = licenseSeats.get(deviceId);
      // RULE-lpw-10: o mesmo dispositivo não abre um segundo assento, venha ele
      // pela Federação ou pelo workspace.
      if (!existing && licenseSeats.size >= MAX_DEVICES) {
        log(`assento recusado para ${account} em ${slug} — limite de ${MAX_DEVICES}`);
        return json(res, 409, {
          error: 'seat_limit',
          max_devices: MAX_DEVICES,
          devices_in_use: [...licenseSeats.entries()].map(([id, seat]) => ({
            device_id: id,
            client_kind: seat.clientKind,
            last_validated_at: seat.lastValidatedAt,
          })),
        });
      }

      licenseSeats.set(deviceId, {
        activatedByUserId: existing?.activatedByUserId ?? account,
        clientKind: typeof body?.client_kind === 'string' ? body.client_kind : 'PLAY_DESKTOP',
        activatedAt: existing?.activatedAt ?? new Date().toISOString(),
        lastValidatedAt: new Date().toISOString(),
      });
      log(`assento de ${slug} ativado para ${account} no dispositivo ${deviceId}`);
      return json(res, 200, { activated: true, ...licenseStateBody(license, true) });
    });
  }

  if (path === '/api/licenses/validate' && req.method === 'POST') {
    if (!bearer) return json(res, 401, { error: 'invalid_or_expired_token' });
    return withJsonBody(req, (body) => {
      const slug = typeof body?.app_slug === 'string' ? body.app_slug : '';
      const deviceId = typeof body?.device_id === 'string' ? body.device_id.trim() : '';
      const license = licenseFor(account, slug);
      const seat = license ? seatsOf(license.id).get(deviceId) : undefined;
      // AC-lpw-08 — a membership é conferida AGORA: quem saiu do workspace
      // deixa de ter licença e o assento antigo já não vale.
      const valid = Boolean(license && seat);
      if (valid) seat.lastValidatedAt = new Date().toISOString();
      return json(res, 200, licenseStateBody(license ?? { id: null }, valid));
    });
  }

  if (path === '/api/licenses/me' && req.method === 'GET') {
    if (!bearer) return json(res, 401, { error: 'invalid_or_expired_token' });
    const licenses = [];
    for (const entry of catalog.values()) {
      const license = licenseFor(account, entry.manifest.slug);
      if (!license) continue;
      const licenseSeats = seatsOf(license.id);
      const isBuyer = license.workspace === null;
      licenses.push({
        id: license.id,
        app_slug: license.slug,
        max_devices: MAX_DEVICES,
        devices_in_use: licenseSeats.size,
        // AC-lpw-04 — o membro enxerga apenas os PRÓPRIOS dispositivos; o
        // parque dos colegas não é assunto dele. A contagem acima continua
        // explicando por que o limite estourou.
        devices: [...licenseSeats.entries()]
          .filter(([, seat]) => isBuyer || seat.activatedByUserId === account)
          .map(([id, seat]) => ({
            device_id: id,
            client_kind: seat.clientKind,
            activated_at: seat.activatedAt,
            last_validated_at: seat.lastValidatedAt,
          })),
      });
    }
    return json(res, 200, { licenses });
  }

  if (path === '/api/licenses/release-seat' && req.method === 'POST') {
    if (!bearer) return json(res, 401, { error: 'invalid_or_expired_token' });
    return withJsonBody(req, (body) => {
      const licenseId = typeof body?.license_id === 'string' ? body.license_id : '';
      const deviceId = typeof body?.device_id === 'string' ? body.device_id.trim() : '';
      const licenseSeats = seats.get(licenseId);
      const seat = licenseSeats?.get(deviceId);
      if (!seat) return json(res, 404, { error: 'not_found' });
      // AC-lpw-04: o membro libera só o próprio dispositivo. O do colega segue
      // exclusivo de quem o ocupou (e do comprador, no provedor de verdade).
      if (seat.activatedByUserId !== account) {
        return json(res, 403, { error: 'seat_not_yours' });
      }
      licenseSeats.delete(deviceId);
      log(`assento ${deviceId} liberado por ${account}`);
      return json(res, 200, { ok: true });
    });
  }

  // licenca-por-workspace (AC-lpw-01, AC-lpw-15) — a compra da EMPRESA. Assinar
  // aqui dá direito a todo membro do workspace sem nenhuma compra pessoal;
  // cancelar revoga em tempo de execução, e é assim que o smoke prova que a
  // instância no ar continua servindo e só a atualização seguinte é recusada
  // (RULE-lpw-09).
  const workspaceSubscription = path.match(
    /^\/api\/workspaces\/([^/]+)\/apps\/([^/]+)\/subscription$/,
  );
  if (workspaceSubscription && (req.method === 'POST' || req.method === 'DELETE')) {
    if (!bearer) return json(res, 401, { ok: false, error: 'authentication_required' });
    const workspaceId = decodeURIComponent(workspaceSubscription[1]);
    const slug = decodeURIComponent(workspaceSubscription[2]);

    const workspace = workspaces.get(workspaceId);
    if (!workspace) return json(res, 404, { ok: false, error: 'project_not_found' });
    const role = workspaceRoleOf(workspace, account);
    // Quem paga pela equipe é quem manda no workspace, não qualquer membro.
    if (role !== 'OWNER' && role !== 'ADMIN') {
      return json(res, 403, { ok: false, error: 'not_workspace_admin' });
    }
    if (!catalog.get(slug)) {
      return json(res, 404, { ok: false, error: 'catalog_app_not_found', slug });
    }

    const owned = workspaceSubscriptions.get(workspaceId) ?? new Map();
    workspaceSubscriptions.set(workspaceId, owned);
    const status = req.method === 'POST' ? 'active' : 'expired';
    owned.set(slug, status);
    log(`assinatura de ${slug} → ${status} para o workspace ${workspaceId}`);
    return json(res, 200, { ok: true, slug, project_id: workspaceId, entitlement: status });
  }

  // Quem é o dono por trás do Bearer — o que o aioson-auth pergunta antes de
  // aceitar um handoff ou criar um vínculo (validate_owner_bearer.ts).
  if (path === '/api/app-auth/me') {
    if (!bearer) return json(res, 401, { error: 'bearer ausente' });
    if (expiredPlans.has(account)) return json(res, 200, { user_id: 'dev-user', email: 'dev@localhost', plan: 'free', expires_at: '2020-01-01T00:00:00Z' });
    return json(res, 200, { user_id: 'dev-user', email: 'dev@localhost', plan: 'jedi', expires_at: null });
  }

  // licenca-por-workspace (AC-lpw-09): os workspaces DESTA conta, não uma lista
  // fixa. Quem não pertence a nenhum vê a lista vazia, que é o que a tela de
  // vínculo precisa saber dizer.
  if (path === '/api/workspaces') {
    if (!bearer) return json(res, 401, { error: 'bearer ausente' });
    const mine = workspacesForAccount(account);
    log(`workspaces da conta ${account}: ${mine.length}`);
    return json(
      res,
      200,
      mine.map((workspace) => ({
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
      })),
    );
  }

  // O registro interativo do FirstRun. Guardar o dono aqui é o que permite às
  // rotas abaixo recusarem quem não é dono da instalação.
  if (path === '/api/aioson-play/installations' && req.method === 'POST') {
    if (!bearer) return json(res, 401, { error: 'bearer ausente' });
    return withJsonBody(req, (body) => {
      const aiosonPlayId = typeof body?.aioson_play_id === 'string' && body.aioson_play_id
        ? body.aioson_play_id
        : `local-${randomBytes(8).toString('hex')}`;
      const existing = installations.get(aiosonPlayId);
      installations.set(aiosonPlayId, {
        ownerUserId: existing?.ownerUserId ?? account,
        ownerEmail: existing?.ownerEmail ?? emailOf(bearer) ?? 'dono@simulacao.test',
        projectId: existing?.projectId ?? null,
        machineLabel: body?.machine_label ?? existing?.machineLabel ?? null,
        platform: body?.platform ?? existing?.platform ?? null,
        appVersion: existing?.appVersion ?? null,
        registeredAt: existing?.registeredAt ?? new Date().toISOString(),
      });
      log(`instalação ${aiosonPlayId} registrada para a conta ${account}`);
      return json(res, 200, { record: { aioson_play_id: aiosonPlayId } });
    });
  }

  const byId = path.match(/^\/api\/aioson-play\/installations\/by-id\/([^/]+)(\/members)?$/);
  if (byId) {
    if (!bearer) return json(res, 401, { error: 'bearer ausente' });
    const aiosonPlayId = decodeURIComponent(byId[1]);
    const wantsMembers = Boolean(byId[2]);
    const installation = installations.get(aiosonPlayId);
    if (!installation) return json(res, 404, { error: 'not_found' });

    const isInstallationOwner = installation.ownerUserId === account;

    // AC-lpw-09 — o vínculo. O provedor confere posse da instalação E
    // posse/membership do workspace antes de gravar; o painel não decide nada.
    if (!wantsMembers && req.method === 'PATCH') {
      return withJsonBody(req, (body) => {
        const projectId = typeof body?.project_id === 'string' ? body.project_id : '';
        if (!projectId) return json(res, 400, { error: 'project_id is required' });
        if (!isInstallationOwner) return json(res, 403, { error: 'ownership_conflict' });

        const workspace = workspaces.get(projectId);
        if (!workspace) return json(res, 404, { error: 'project_not_found' });
        if (workspaceRoleOf(workspace, account) === null) {
          log(`vínculo recusado — ${account} não é dono nem membro de ${projectId}`);
          return json(res, 403, { error: 'not_workspace_member' });
        }

        installation.projectId = projectId;
        log(`instalação ${aiosonPlayId} vinculada ao workspace ${projectId}`);
        return json(res, 200, { ok: true, record: { project_id: projectId } });
      });
    }

    // AC-lpw-10 — quem entra no painel como co-administrador. IDOR-guarded como
    // no provedor: só o dono da instalação, o dono do workspace ou um membro
    // dele leem esta lista.
    if (wantsMembers && req.method === 'GET') {
      if (!installation.projectId) {
        if (!isInstallationOwner) return json(res, 403, { error: 'forbidden' });
        return json(res, 200, { members: [], project_id: null });
      }

      const workspace = workspaces.get(installation.projectId);
      if (!workspace) {
        if (!isInstallationOwner) return json(res, 403, { error: 'forbidden' });
        return json(res, 200, { members: [], project_id: installation.projectId });
      }

      if (!isInstallationOwner && workspaceRoleOf(workspace, account) === null) {
        return json(res, 403, { error: 'forbidden' });
      }

      return json(res, 200, {
        project_id: workspace.id,
        project_name: workspace.name,
        members: membersOf(workspace),
      });
    }

    if (!wantsMembers && req.method === 'GET') {
      return json(res, 200, {
        record: {
          aioson_play_id: aiosonPlayId,
          owner_user_id: installation.ownerUserId,
          project_id: installation.projectId ?? null,
        },
      });
    }

    return json(res, 405, { error: `método não simulado: ${req.method} ${path}` });
  }

  // gateway-ia-central Fase 3 — prova de posse e revalidação (ai-gateway.mjs).
  if (handleAiGatewayRoute(req, res, { path, bearer, account, installations, json, withJsonBody, log })) return;

  return json(res, 404, { error: `rota não simulada: ${path}` });
});

const PAGE_STYLE = `body{font:15px/1.6 system-ui,sans-serif;max-width:52rem;margin:3rem auto;padding:0 1.5rem}
table{border-collapse:collapse;width:100%;margin:1rem 0}td,th{border:1px solid #ddd;padding:.5rem .75rem;text-align:left}
code{background:#f4f4f5;padding:.1em .35em;border-radius:4px}
pre{background:#f4f4f5;padding:.75rem 1rem;border-radius:6px;overflow-x:auto}`;

function indexPage() {
  const rows = vpsApps()
    .map(
      (app) => `<tr><td><code>${app.slug}</code></td><td>${app.name}</td>
<td>${app.version}</td><td>${app.pricing.toUpperCase()}</td><td>${app.vps_partial ? 'sim' : 'não'}</td></tr>`,
    )
    .join('\n');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Marketplace simulado</title>
<style>${PAGE_STYLE}</style></head><body>
<h1>Marketplace simulado</h1>
<p>Faz o papel do <code>aioson.com</code> para o VPS local. Modo do Catálogo agora:
<strong>${mode}</strong>.</p>
<h2>Apps elegíveis a VPS</h2>
<table><tr><th>slug</th><th>nome</th><th>versão</th><th>preço</th><th>vps_partial</th></tr>${rows}</table>
<p>O direito de cada linha é por conta e por app, e sai na listagem
(<code>entitlement</code>). Para tornar um app pago, suba o container com
<code>MARKETPLACE_PAID_SLUGS=slug1,slug2</code>.</p>
<h2>Rotas</h2>
<ul>
<li><code>GET /api/aioson-play/apps?targets=vps</code> — Catálogo com <code>pricing</code>,
<code>entitlement</code> e <code>subscribe_url</code> por linha (exige Bearer)</li>
<li><code>GET /api/aioson-play/apps/{slug}/versions/{v}/download</code> — build +
<code>x-checksum-sha256</code> (exige Bearer; 403 <code>app_subscription_required</code>
ou <code>app_subscription_expired</code> sem direito)</li>
<li><code>POST|DELETE /api/apps/{slug}/subscription</code> — assina e cancela na conta do Bearer</li>
<li><code>POST /api/aioson-play/provisioning-tokens</code> — emite um token em nome de
um cliente (exige Bearer do operador); corpo
<code>{ customer_email, project_id?, ttl_minutes? }</code>, resposta
<code>{ token, expires_at }</code>. <code>ttl_minutes: 0</code> nasce vencido, para provar
<code>token_expired</code> sem esperar</li>
<li><code>POST /api/aioson-play/provisioning-tokens/exchange</code> — troca de uso único,
sem sessão; corpo <code>{ token, aioson_play_id, machine_label, platform, app_version }</code>,
resposta <code>{ owner_user_id, owner_email, project_id }</code>. Registra a instalação
deste lado. 404 <code>token_invalid</code>, 410 <code>token_consumed</code> ou
<code>token_expired</code></li>
<li><code>GET /api/workspaces</code> — os workspaces DESTA conta (dono ou membro)</li>
<li><code>POST|DELETE /api/workspaces/{id}/apps/{slug}/subscription</code> — a compra da empresa:
dá (ou revoga) o direito a todo membro do workspace, sem compra pessoal. Exige papel
OWNER ou ADMIN no workspace</li>
<li><code>POST /api/licenses/activate</code> — reivindica um assento para o dispositivo, em nome
da conta do Bearer; 409 <code>seat_limit</code> nomeando o limite e os dispositivos em uso</li>
<li><code>POST /api/licenses/validate</code> — revalida o assento; devolve <code>workspace_name</code>
quando o direito vem da empresa</li>
<li><code>GET /api/licenses/me</code> — as licenças desta conta com os dispositivos que ela
enxerga (o membro vê só os próprios; a contagem em uso continua completa)</li>
<li><code>POST /api/licenses/release-seat</code> — libera um assento; 403 <code>seat_not_yours</code>
no dispositivo de terceiro</li>
<li><code>PATCH /api/aioson-play/installations/by-id/{id}</code> — vincula a instalação a um
workspace; corpo <code>{ project_id }</code>. 403 <code>ownership_conflict</code> para quem não
é dono da instalação, 404 <code>project_not_found</code>, 403 <code>not_workspace_member</code></li>
<li><code>GET /api/aioson-play/installations/by-id/{id}/members</code> — membros do workspace
vinculado com <code>role</code>; 403 para quem não é dono da instalação nem membro do
workspace; <code>{ members: [], project_id: null }</code> sem vínculo</li>
<li><code>GET /__mode/{list|empty|unauthenticated|forbidden|server_error|invalid|dead|paid_missing|paid_expired|identity_rejected|provision_rate_limited|workspace_active}</code>
— força um desfecho</li>
<li><code>GET /__repack</code> — reempacota os apps (cada um volta à versão base)</li>
<li><code>GET /__publish/{slug}/{versão}</code> — publica uma versão preparada em
<code>apps/{slug}@{versão}/</code> (sobreposição à base); a versão da própria base volta a ela</li>
</ul>
<h2>Instalação headless</h2>
<p>O operador emite o token, o instalador o recebe em <code>--provision-token</code> e a
instalação nasce registrada em nome do cliente, sem primeiro acesso por navegador
(AC-cloud-05):</p>
<pre>curl -s -X POST -H "Authorization: Bearer $OPERATOR" -H 'content-type: application/json' \\
  -d '{"customer_email":"cliente@exemplo.com"}' \\
  http://localhost:15080/api/aioson-play/provisioning-tokens

docker compose exec -e PLAY_PROVISION_TOKEN=&lt;token&gt; vps vps-provision</pre>
<p>Para ver quem foi registrado: <code>GET /health</code> traz
<code>provisioning.installations</code>. Com
<code>MARKETPLACE_KNOWN_CUSTOMERS=a@x.com,b@y.com</code> a emissão passa a responder
<code>customer_not_found</code> para qualquer outro e-mail.</p>
</body></html>`;
}

function subscribePageHtml(slug) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Assinar ${slug}</title>
<style>${PAGE_STYLE}</style></head><body>
<h1>Assinar <code>${slug}</code></h1>
<p>No aioson.com de verdade esta página abre o Checkout mensal da Stripe. Aqui
ela é o destino do "Assine para instalar" e documenta as duas chamadas que
mudam o direito desta conta a este app na hora (AC-cloud-03):</p>
<pre>curl -X POST   -H "Authorization: Bearer $BEARER" http://localhost:15080/api/apps/${slug}/subscription
curl -X DELETE -H "Authorization: Bearer $BEARER" http://localhost:15080/api/apps/${slug}/subscription</pre>
<p>O Bearer é o mesmo que o painel obteve no login (<code>POST /api/app-auth/token</code>).
Depois de assinar, a próxima consulta do Catálogo já mostra a linha instalável;
depois de cancelar, ela mostra a assinatura vencida.</p>
<p><a href="/">← marketplace simulado</a></p>
</body></html>`;
}

packAll();
server.listen(PORT, '0.0.0.0', () => {
  log(`ouvindo em :${PORT} — apps: ${[...catalog.keys()].join(', ') || '(nenhum)'}`);
});
