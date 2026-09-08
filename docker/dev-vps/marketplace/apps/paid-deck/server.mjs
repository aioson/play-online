// Flow Deck — processo único do build de VPS.
//
// No desktop o app roda em dois processos (`concurrently`: API Express em
// BACKEND_PORT + `vite preview` em PORT). No VPS o Play Online aloca **uma**
// porta por app, injeta `PORT` no ambiente do PM2 e espera alguém aceitar
// conexão em `127.0.0.1:PORT` (`pm2-wrapper/tcp-ready.ts`), então o build de VPS
// serve a interface e a API do mesmo processo e da mesma origem.
//
// Escopo desta build está declarado no manifest (`vps_partial: true`): serve a
// interface e o healthcheck. O backend Express + Prisma e o serviço aioson-auth
// não vêm junto — ver `vps_partial_notes`.

import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';

// A porta é lida ANTES do `.env`: quem manda nela é o PM2, que injeta a porta
// alocada no ambiente do processo. Um valor velho no arquivo não pode vencer.
const PORT = Number(process.env.PORT ?? process.env.BACKEND_PORT ?? 3301);

// O `.env` do diretório de instalação é a fonte viva da configuração do app: o
// editor de envs do painel grava nele, e o `pm2 restart` que vem depois reusa o
// ambiente do start — quem não relê o arquivo continua com o valor antigo. O
// `server.ts` do Flow Deck faz o mesmo `loadEnvFile` pela mesma razão.
try {
  process.loadEnvFile(resolve(import.meta.dirname, '.env'));
} catch {
  /* sem .env: segue com o ambiente que o PM2 injetou */
}

const ROOT = resolve(import.meta.dirname, 'public');
const SLUG = process.env.AIOSON_APP_SLUG ?? 'flow-deck';
const BOARD_TITLE = process.env.FLOW_DECK_BOARD_TITLE ?? 'Meu quadro';
const STARTED_AT = new Date().toISOString();

// O bundle do app é construído antes de ser publicado, então `import.meta.env`
// não pode carregar o endereço do aioson-auth deste VPS — ele nem existia no
// build. Quem sabe é este processo, que recebe as variáveis no `.env` escrito
// pela instalação; a interface pergunta em `/config.json` antes de renderizar.
const RUNTIME_CONFIG = {
  authUrl: process.env.VITE_AIOSON_AUTH_URL ?? process.env.AIOSON_AUTH_URL ?? null,
  bindingId: process.env.VITE_AIOSON_AUTH_BINDING_ID ?? SLUG,
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.map': 'application/json; charset=utf-8',
};

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};

/** Resolve um path da requisição dentro de `public/`, recusando escapes. */
function resolveAsset(pathname) {
  const decoded = decodeURIComponent(pathname);
  const candidate = resolve(join(ROOT, normalize(decoded)));
  if (candidate !== ROOT && !candidate.startsWith(ROOT + '/')) return null;
  if (!existsSync(candidate) || !statSync(candidate).isFile()) return null;
  return candidate;
}

function sendFile(res, file) {
  res.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    'content-length': String(statSync(file).size),
  });
  createReadStream(file).pipe(res);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const path = url.pathname;

  if (path === '/config.json') {
    return json(res, 200, RUNTIME_CONFIG);
  }

  // O orquestrador de instalação só considera o app pronto quando esta rota
  // responde 2xx (`lifecycle/healthcheck.ts`, default `/api/health`).
  if (path === '/api/health') {
    return json(res, 200, {
      status: 'ok',
      slug: SLUG,
      version: '0.1.5-vps.1',
      services: { prisma: { configured: false }, auth: { configured: false } },
    });
  }

  if (path === '/api/vps-info') {
    return json(res, 200, {
      slug: SLUG,
      boardTitle: BOARD_TITLE,
      port: PORT,
      host: req.headers.host ?? null,
      forwardedFor: req.headers['x-forwarded-for'] ?? null,
      container: hostname(),
      startedAt: STARTED_AT,
      pm2ProcessName: process.env.name ?? process.env.PM2_PROCESS_NAME ?? null,
      timezone: process.env.TZ ?? null,
    });
  }

  if (path.startsWith('/api/')) {
    // Superfície ausente nesta build, e dizer isso é melhor do que devolver a
    // SPA com content-type de HTML para uma chamada de API.
    return json(res, 501, {
      error: 'not_implemented_on_vps',
      message: 'Esta build de VPS não inclui o backend do Flow Deck.',
    });
  }

  if (path === '/_vps') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(vpsPage(req));
  }

  const asset = resolveAsset(path === '/' ? '/index.html' : path);
  if (asset) return sendFile(res, asset);

  // SPA: rota de cliente cai no index.
  const index = join(ROOT, 'index.html');
  if (existsSync(index)) return sendFile(res, index);

  return json(res, 404, { error: 'not_found' });
});

function vpsPage(req) {
  const rows = [
    ['slug', SLUG],
    ['porta interna', PORT],
    ['Host recebido', req.headers.host ?? '—'],
    ['X-Forwarded-For', req.headers['x-forwarded-for'] ?? '—'],
    ['container', hostname()],
    ['no ar desde', STARTED_AT],
    ['FLOW_DECK_BOARD_TITLE', BOARD_TITLE],
    ['TZ', process.env.TZ ?? '—'],
  ]
    .map(([k, v]) => `<tr><th>${k}</th><td><code>${v}</code></td></tr>`)
    .join('');

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Flow Deck — no VPS</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:44rem;margin:3rem auto;padding:0 1.5rem}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:.5rem .75rem;text-align:left}
th{width:14rem;background:#fafafa;font-weight:600}
code{background:#f4f4f5;padding:.1em .35em;border-radius:4px}</style></head><body>
<h1>Flow Deck está servindo por aqui</h1>
<p>Esta página vem do processo que o PM2 subiu dentro do VPS. O
<code>Host</code> abaixo é o subdomínio pelo qual o Caddy encaminhou a
requisição — se ele bate com o que você digitou no navegador, o roteamento
está fechado ponta a ponta.</p>
<table>${rows}</table>
<p><a href="/">← interface do app</a> · <a href="/api/health">/api/health</a></p>
</body></html>`;
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[flow-deck] servindo ${ROOT} em 127.0.0.1:${PORT}`);
});

process.on('SIGTERM', () => server.close(() => process.exit(0)));
