// DB Probe — processo único em `node:http`, o app de bancada do banco-do-app.
//
// Prova ponta a ponta o banco que o Play cria para o app: `/api/health` só
// responde 200 quando o `SELECT 1` passa pelo `DATABASE_URL` que o app
// recebeu, e as notas gravadas por `POST /api/notes` voltam em `GET` depois de
// um restart. Nenhuma dependência além do Prisma.

import { createServer } from 'node:http';
import { resolve } from 'node:path';

// A porta vem do PM2, que injeta a porta alocada no ambiente do processo.
const PORT = Number(process.env.PORT ?? 3310);

// O `.env` da instalação é a fonte viva da configuração (o editor de envs do
// painel grava nele). `loadEnvFile` não sobrescreve o que o processo já tem.
try {
  process.loadEnvFile(resolve(import.meta.dirname, '.env'));
} catch {
  /* sem .env: segue com o ambiente que o PM2 injetou */
}

const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient();

const TITLE = process.env.DB_PROBE_TITLE ?? 'Notas do DB Probe';
const MAX_TEXT = 500;

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
};

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 4096) {
        reject(new Error('body too large'));
        req.destroy();
      }
    });
    req.on('end', () => resolveBody(raw));
    req.on('error', reject);
  });
}

/** O motor e o banco do `DATABASE_URL`, sem usuário nem senha. */
function databaseLabel() {
  try {
    const url = new URL(process.env.DATABASE_URL ?? '');
    return { engine: url.protocol.replace(/:$/, ''), host: url.hostname, database: url.pathname.replace(/^\//, '') };
  } catch {
    return null;
  }
}

async function handle(req, res) {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const path = url.pathname;

  if (path === '/api/health') {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return json(res, 200, { status: 'ok', database: 'ok', target: databaseLabel() });
    } catch (err) {
      return json(res, 503, { status: 'degraded', database: 'error', error: String(err?.code ?? 'unreachable') });
    }
  }

  if (path === '/api/notes' && req.method === 'GET') {
    const notes = await prisma.note.findMany({ orderBy: { id: 'asc' } });
    return json(res, 200, { notes });
  }

  if (path === '/api/notes' && req.method === 'POST') {
    let text = `nota de ${new Date().toISOString()}`;
    const raw = await readBody(req).catch(() => '');
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (typeof parsed.text === 'string' && parsed.text.trim()) text = parsed.text.trim().slice(0, MAX_TEXT);
      } catch {
        return json(res, 400, { error: 'invalid_json' });
      }
    }
    const note = await prisma.note.create({ data: { text } });
    return json(res, 201, { note });
  }

  if (path === '/') {
    const notes = await prisma.note.findMany({ orderBy: { id: 'desc' }, take: 20 }).catch(() => []);
    const target = databaseLabel();
    const rows = notes.map((n) => `<li><code>#${n.id}</code> ${escapeHtml(n.text)}</li>`).join('');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(TITLE)}</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1.5rem}code{background:#f4f4f5;padding:.1em .35em;border-radius:4px}</style>
</head><body><h1>${escapeHtml(TITLE)}</h1>
<p>Banco: <code>${escapeHtml(target ? `${target.engine} ${target.host}/${target.database}` : 'sem DATABASE_URL')}</code></p>
<ul>${rows || '<li>Nenhuma nota ainda.</li>'}</ul>
<p><code>POST /api/notes</code> grava uma nota; <code>GET /api/notes</code> lista.</p></body></html>`);
  }

  return json(res, 404, { error: 'not_found' });
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const server = createServer((req, res) => {
  handle(req, res).catch((err) => json(res, 500, { error: 'internal', code: String(err?.code ?? 'unknown') }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[db-probe] servindo em 127.0.0.1:${PORT}`);
});

process.on('SIGTERM', () => {
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
});
