// Marketplace de mentira — o lado do aioson.com que ainda não existe.
//
// O painel busca o Catálogo em `/api/aioson-play/apps?targets=vps` sob o Bearer
// do dono, e o core baixa o build em
// `/api/marketplace/apps/{slug}/versions/{v}/download`. Nenhuma das duas rotas
// está publicada no aioson.com (QA-FINDING-04 / OQ-5, ver
// `.aioson/docs/integrations/play-online-vps-catalog.md` §1). Sem provedor, o
// Catálogo do painel só alcança "indisponível" e a instalação nunca começa.
//
// Este servidor fala aquele contrato — o documentado, não uma aproximação — para
// que o VPS simulado exercite o caminho de produção inteiro. Só o outro lado do
// fio é controlado: painel, core, PM2 e Caddy rodam de verdade.
//
// Sem dependência nenhuma de propósito: roda direto na imagem node:22-alpine,
// montado como volume, sem build de imagem própria.

import { createHash } from 'node:crypto';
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

// Estado do Catálogo. O painel tem cinco desfechos textualmente distintos
// (AC-refound-09) e o dono só consegue vê-los se o provedor puder falhar sob
// comando. `GET /__mode/<modo>` troca isto em memória — instrumento de teste,
// nunca contrato de produto.
const MODES = new Set([
  'list',
  'empty',
  'unauthenticated',
  'forbidden',
  'server_error',
  'invalid',
  'dead',
]);
let mode = process.env.MARKETPLACE_MODE ?? 'list';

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

/**
 * Uma linha do Catálogo, em snake_case, como o normalizador do painel espera
 * (`aioson-com-client.ts:normalizeCatalogEntry`). Campos extras são ignorados
 * do outro lado, então o que sai daqui é só o que o contrato define.
 */
function catalogRow({ manifest }) {
  return {
    slug: manifest.slug,
    name: manifest.name,
    version: manifest.version,
    description: manifest.description ?? null,
    vps_partial: manifest.vps_partial === true,
    vps_partial_notes: manifest.vps_partial_notes ?? null,
    requires_auth_embedded: manifest.requires_auth_embedded === true,
  };
}

function vpsApps() {
  return [...catalog.values()]
    .filter(({ manifest }) => Array.isArray(manifest.targets) && manifest.targets.includes('vps'))
    .map(catalogRow);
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
    user_id: `local-${createHash('sha256').update(email).digest('hex').slice(0, 12)}`,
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
    return json(res, 200, { ok: true, mode, apps: [...catalog.keys()] });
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

  // Download do build. Chamado pelo core (`marketplace-client.ts:downloadTarball`),
  // que confere o `x-checksum-sha256` contra o que streamou.
  const download = path.match(
    /^\/api\/marketplace\/apps\/([^/]+)\/versions\/([^/]+)\/download$/,
  );
  if (download) {
    const slug = decodeURIComponent(download[1]);
    const version = decodeURIComponent(download[2]);
    const entry = catalog.get(slug);
    if (!entry) return json(res, 404, { error: `app '${slug}' não publicado aqui` });
    if (entry.manifest.version !== version) {
      return json(res, 404, {
        error: `versão '${version}' inexistente para '${slug}'`,
        published: entry.manifest.version,
      });
    }
    res.writeHead(200, {
      'content-type': 'application/gzip',
      'content-length': String(entry.bytes),
      'x-checksum-sha256': entry.checksum,
    });
    log(`download ${slug}@${version}`);
    return createReadStream(entry.tarball).pipe(res);
  }

  // Rotas sob a identidade do dono. Todas exigem Bearer — o Catálogo é ligado à
  // assinatura, nunca uma superfície anônima (decisão do dono, contrato §"Decisão").
  const bearer = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');

  if (path === '/api/aioson-play/apps') {
    if (mode === 'dead') return req.socket.destroy();
    if (mode === 'server_error') return json(res, 503, { error: 'provedor fora do ar' });
    if (mode === 'invalid') return json(res, 200, { unexpected: true });
    if (mode === 'unauthenticated' || !bearer) {
      return json(res, 401, { error: 'bearer ausente ou inválido' });
    }
    if (mode === 'forbidden') {
      return json(res, 403, { error: 'assinatura sem direito ao Catálogo' });
    }
    if (mode === 'empty') return json(res, 200, { apps: [] });

    const targets = url.searchParams.get('targets');
    const apps = targets === 'vps' ? vpsApps() : [...catalog.values()].map(catalogRow);
    log(`catálogo servido — ${apps.length} app(s) para bearer ${bearer.slice(0, 10)}…`);
    return json(res, 200, { apps });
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

function indexPage() {
  const rows = vpsApps()
    .map(
      (app) => `<tr><td><code>${app.slug}</code></td><td>${app.name}</td>
<td>${app.version}</td><td>${app.vps_partial ? 'sim' : 'não'}</td></tr>`,
    )
    .join('\n');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Marketplace simulado</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:52rem;margin:3rem auto;padding:0 1.5rem}
table{border-collapse:collapse;width:100%;margin:1rem 0}td,th{border:1px solid #ddd;padding:.5rem .75rem;text-align:left}
code{background:#f4f4f5;padding:.1em .35em;border-radius:4px}</style></head><body>
<h1>Marketplace simulado</h1>
<p>Faz o papel do <code>aioson.com</code> para o VPS local. Modo do Catálogo agora:
<strong>${mode}</strong>.</p>
<h2>Apps elegíveis a VPS</h2>
<table><tr><th>slug</th><th>nome</th><th>versão</th><th>vps_partial</th></tr>${rows}</table>
<h2>Rotas</h2>
<ul>
<li><code>GET /api/aioson-play/apps?targets=vps</code> — Catálogo (exige Bearer)</li>
<li><code>GET /api/marketplace/apps/{slug}/versions/{v}/download</code> — build + <code>x-checksum-sha256</code></li>
<li><code>GET /__mode/{list|empty|unauthenticated|forbidden|server_error|invalid|dead}</code> — força um desfecho</li>
<li><code>GET /__repack</code> — reempacota os apps</li>
</ul></body></html>`;
}

packAll();
server.listen(PORT, '0.0.0.0', () => {
  log(`ouvindo em :${PORT} — apps: ${[...catalog.keys()].join(', ') || '(nenhum)'}`);
});
