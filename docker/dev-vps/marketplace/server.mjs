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
 */
function packApp(slug) {
  const sourceDir = join(APPS_DIR, slug);
  const manifest = JSON.parse(readFileSync(join(sourceDir, 'manifest.json'), 'utf8'));
  const stageRoot = join(PACK_DIR, 'stage', slug);
  const stage = join(stageRoot, 'package');

  rmSync(stageRoot, { recursive: true, force: true });
  mkdirSync(stage, { recursive: true });
  cpSync(sourceDir, stage, { recursive: true });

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
    .filter((entry) => entry.isDirectory())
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

/**
 * O direito desta conta a este app (AC-cloud-04). FREE nunca exige nada; PAID
 * responde o que a assinatura desta conta diz, e os modos de teste forçam o
 * estado sem precisar assinar.
 */
function entitlementFor(account, manifest) {
  if (pricingOf(manifest) === 'free' && mode !== 'paid_missing' && mode !== 'paid_expired') {
    return 'not_required';
  }
  if (mode === 'paid_missing') return 'missing';
  if (mode === 'paid_expired') return 'expired';
  return subscriptions.get(account)?.get(manifest.slug) ?? 'missing';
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
  // importa, e a senha não.
  if (path === '/api/app-auth/token' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      let email = 'dono@local';
      try {
        email = JSON.parse(body).email ?? email;
      } catch {
        /* corpo inválido cai no e-mail padrão */
      }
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

  // Quem é o dono por trás do Bearer — o que o aioson-auth pergunta antes de
  // aceitar um handoff ou criar um vínculo (validate_owner_bearer.ts).
  if (path === '/api/app-auth/me') {
    if (!bearer) return json(res, 401, { error: 'bearer ausente' });
    return json(res, 200, { user_id: 'dev-user', email: 'dev@localhost', plan: 'jedi', expires_at: null });
  }

  if (path === '/api/workspaces') {
    if (!bearer) return json(res, 401, { error: 'bearer ausente' });
    return json(res, 200, [
      { id: 'ws-local', name: 'Workspace local', slug: 'workspace-local' },
    ]);
  }

  if (path === '/api/aioson-play/installations' && req.method === 'POST') {
    if (!bearer) return json(res, 401, { error: 'bearer ausente' });
    return json(res, 200, { record: { aioson_play_id: 'local-simulation' } });
  }

  if (path.startsWith('/api/aioson-play/installations/by-id/')) {
    if (!bearer) return json(res, 401, { error: 'bearer ausente' });
    return json(res, 200, { ok: true });
  }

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
<li><code>GET /__mode/{list|empty|unauthenticated|forbidden|server_error|invalid|dead|paid_missing|paid_expired|identity_rejected|provision_rate_limited}</code>
— força um desfecho</li>
<li><code>GET /__repack</code> — reempacota os apps</li>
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
