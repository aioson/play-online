// Queue Probe — processo único em `node:http`, o app de bancada dos bancos-gerenciados.
//
// O gêmeo PostgreSQL do db-probe, agora com Redis. Prova ponta a ponta:
//   - o banco que o Play cria para o app no PostgreSQL que ele instala
//     (AC-bgr-26): as notas gravadas por `POST /api/notes` voltam em `GET`
//     depois de um restart;
//   - o Redis do app (AC-bgr-30, RULE-bgr-13): uma fila BullMQ no servidor de
//     fila, com o prefixo do app. Ao subir, o app enfileira um job "boot"; o
//     worker processa cada job gravando uma nota e escreve no log
//     `[queue-probe] job <id> processado`. O cache guarda a última visita no
//     servidor de cache, pelo keyPrefix do ioredis.
//   - a bancada Redis (AC-bgr-32): `POST /api/jobs` com o texto "falhar" faz o
//     worker falhar de propósito (um job falho), e `POST /api/jobs/parked`
//     enfileira na fila "parada", que não tem worker (um job esperando).
// `/api/health` só responde 200 quando o `SELECT 1` e o PING das duas
// conexões Redis passam.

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
const { Queue, Worker } = await import('bullmq');
const { Redis } = await import('ioredis');
const prisma = new PrismaClient();

const TITLE = process.env.QUEUE_PROBE_TITLE ?? 'Notas do Queue Probe';
const MAX_TEXT = 500;

// As quatro variáveis do Redis do app. O BullMQ não aceita o keyPrefix do
// ioredis: o prefixo vai no `prefix` da fila, sem os dois-pontos finais.
const KEY_PREFIX = process.env.PROJECT_REDIS_KEY_PREFIX ?? 'queue-probe:';
const QUEUE_URL = process.env.PROJECT_QUEUE_REDIS_URL ?? process.env.REDIS_URL ?? '';
const CACHE_URL = process.env.PROJECT_CACHE_REDIS_URL ?? process.env.REDIS_URL ?? '';
const BULL_PREFIX = `${KEY_PREFIX}bull`;

const redisOptions = { maxRetriesPerRequest: null, lazyConnect: false };
const queueConnection = QUEUE_URL ? new Redis(QUEUE_URL, redisOptions) : null;
const workerConnection = QUEUE_URL ? new Redis(QUEUE_URL, redisOptions) : null;
const cache = CACHE_URL ? new Redis(CACHE_URL, { keyPrefix: KEY_PREFIX, maxRetriesPerRequest: 1 }) : null;
for (const client of [queueConnection, workerConnection, cache]) {
  client?.on('error', (err) => console.error(`[queue-probe] redis: ${err?.message ?? err}`));
}

const queue = queueConnection ? new Queue('jobs', { connection: queueConnection, prefix: BULL_PREFIX }) : null;
// Sem worker: o que entra aqui fica esperando.
const parked = queueConnection ? new Queue('parada', { connection: queueConnection, prefix: BULL_PREFIX }) : null;
const worker = workerConnection
  ? new Worker(
      'jobs',
      async (job) => {
        if (String(job.data?.text ?? '').startsWith('falhar')) throw new Error('falha de propósito (bancada)');
        const text = `job ${job.id} processado: ${String(job.data?.text ?? job.name).slice(0, MAX_TEXT)}`;
        await prisma.note.create({ data: { text } });
        console.log(`[queue-probe] job ${job.id} processado`);
        return { text };
      },
      { connection: workerConnection, prefix: BULL_PREFIX },
    )
  : null;
worker?.on('failed', (job, err) => console.error(`[queue-probe] job ${job?.id} falhou: ${err?.message ?? err}`));

if (queue) {
  queue
    .add('boot', { text: `boot de ${new Date().toISOString()}` }, { removeOnComplete: 50, removeOnFail: 50 })
    .then((job) => console.log(`[queue-probe] job ${job.id} enfileirado (boot)`))
    .catch((err) => console.error(`[queue-probe] não enfileirou o boot: ${err?.message ?? err}`));
}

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

/** Host e porta de uma URL Redis, sem usuário nem senha. */
function redisLabel(raw) {
  try {
    const url = new URL(raw);
    return `${url.hostname}:${url.port || 6379}`;
  } catch {
    return null;
  }
}

async function redisHealth() {
  if (!queueConnection || !cache) return 'not_configured';
  await Promise.all([queueConnection.ping(), cache.ping()]);
  return 'ok';
}

async function readText(req) {
  const raw = await readBody(req).catch(() => '');
  if (!raw) return { ok: true, text: null };
  try {
    const parsed = JSON.parse(raw);
    return { ok: true, text: typeof parsed.text === 'string' && parsed.text.trim() ? parsed.text.trim().slice(0, MAX_TEXT) : null };
  } catch {
    return { ok: false };
  }
}

async function handle(req, res) {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const path = url.pathname;

  if (path === '/api/health') {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (err) {
      return json(res, 503, { status: 'degraded', database: 'error', error: String(err?.code ?? 'unreachable') });
    }
    try {
      const redis = await redisHealth();
      return json(res, 200, { status: 'ok', database: 'ok', redis, target: databaseLabel(), prefix: KEY_PREFIX });
    } catch (err) {
      return json(res, 503, { status: 'degraded', database: 'ok', redis: 'error', error: String(err?.message ?? 'unreachable') });
    }
  }

  if (path === '/api/notes' && req.method === 'GET') {
    const notes = await prisma.note.findMany({ orderBy: { id: 'asc' } });
    return json(res, 200, { notes });
  }

  if (path === '/api/notes' && req.method === 'POST') {
    const body = await readText(req);
    if (!body.ok) return json(res, 400, { error: 'invalid_json' });
    const note = await prisma.note.create({ data: { text: body.text ?? `nota de ${new Date().toISOString()}` } });
    return json(res, 201, { note });
  }

  // Enfileira um job; o worker grava a nota "job <id> processado".
  if (path === '/api/jobs' && req.method === 'POST') {
    if (!queue) return json(res, 503, { error: 'redis_not_configured' });
    const body = await readText(req);
    if (!body.ok) return json(res, 400, { error: 'invalid_json' });
    const job = await queue.add('manual', { text: body.text ?? 'job manual' }, { removeOnComplete: 50, removeOnFail: 50 });
    return json(res, 202, { id: job.id });
  }

  if (path === '/api/jobs/parked' && req.method === 'POST') {
    if (!parked) return json(res, 503, { error: 'redis_not_configured' });
    const job = await parked.add('parado', { text: 'esperando' });
    return json(res, 202, { id: job.id });
  }

  const jobMatch = /^\/api\/jobs\/([A-Za-z0-9_-]{1,64})$/.exec(path);
  if (jobMatch && req.method === 'GET') {
    if (!queue) return json(res, 503, { error: 'redis_not_configured' });
    const job = await queue.getJob(jobMatch[1]);
    if (!job) return json(res, 404, { error: 'not_found' });
    return json(res, 200, { id: job.id, state: await job.getState(), result: job.returnvalue ?? null });
  }

  if (path === '/') {
    await cache?.set('cache:last-visit', new Date().toISOString(), 'EX', 3600).catch(() => undefined);
    const notes = await prisma.note.findMany({ orderBy: { id: 'desc' }, take: 20 }).catch(() => []);
    const counts = queue ? await queue.getJobCounts('completed', 'failed', 'waiting').catch(() => null) : null;
    const target = databaseLabel();
    const rows = notes.map((n) => `<li><code>#${n.id}</code> ${escapeHtml(n.text)}</li>`).join('');
    const redisLine = queue
      ? `Redis: fila <code>${escapeHtml(BULL_PREFIX)}:jobs</code> em <code>${escapeHtml(redisLabel(QUEUE_URL) ?? '?')}</code>${
          counts ? ` · <span data-jobs-completed="${counts.completed}">${counts.completed} jobs concluídos</span>, ${counts.failed} falhos` : ''
        }`
      : 'Redis: <code>sem REDIS_URL</code>';
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(TITLE)}</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:40rem;margin:3rem auto;padding:0 1.5rem}code{background:#f4f4f5;padding:.1em .35em;border-radius:4px}</style>
</head><body><h1>${escapeHtml(TITLE)}</h1>
<p>Banco: <code>${escapeHtml(target ? `${target.engine} ${target.host}/${target.database}` : 'sem DATABASE_URL')}</code></p>
<p>${redisLine}</p>
<ul>${rows || '<li>Nenhuma nota ainda.</li>'}</ul>
<p><code>POST /api/notes</code> grava uma nota; <code>POST /api/jobs</code> enfileira um job; <code>GET /api/notes</code> lista.</p></body></html>`);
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
  console.log(`[queue-probe] servindo em 127.0.0.1:${PORT}`);
});

process.on('SIGTERM', () => {
  server.close(() => {
    void Promise.allSettled([worker?.close(), queue?.close(), parked?.close()])
      .then(() => Promise.allSettled([queueConnection?.quit(), workerConnection?.quit(), cache?.quit(), prisma.$disconnect()]))
      .finally(() => process.exit(0));
  });
});
