// BG Probe is the single-process Node HTTP test app for play-vivo.
//
// The 2.1 manifest declares the schedules; Play calls `/jobs/*` on schedule
// using the app's port and `Authorization: Bearer <PLAY_BACKGROUND_SECRET>`.
// Each call appears on the app page (`/`) and in `GET /api/calls`, including
// the Bearer check result but never the secret. There are no dependencies.
//
//   tick        200, one call per minute
//   falha       500, exercises retry and escalation behavior
//   lenta       responds after the declared timeout
//   redireciona 302 to core; Play must not follow the redirect
//   resumo      new schedule added in 0.2.0
//
// Queues (Phase 5): `POST /api/publish/<queue>` publishes `{ payload }` to
// `PLAY_BACKGROUND_URL/queues/<queue>/items` with the app's own secret and
// answers with the core's status and body, so the walkthrough sees the 202 and
// the refusals. The core delivers the `outbox` items to `POST /queue/outbox`.
// That consumer fails with 500 when the item payload has `"fail": true`, or
// while the switch `POST /api/queue-fail` `{ "on": true }` is on. The
// `jobs` queue belongs to the worker.

import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// PM2 injects the allocated app port into the process environment.
const PORT = Number(process.env.PORT ?? 3320);

// The installed `.env` is the live configuration source where Play stores
// `PLAY_BACKGROUND_SECRET` and `PLAY_BACKGROUND_URL`.
try {
  process.loadEnvFile(resolve(import.meta.dirname, '.env'));
} catch {
  /* Without an .env file, keep using the environment injected by PM2. */
}

// Read the packaged manifest version so 0.2.0 identifies itself after update.
const VERSION = (() => {
  try {
    return JSON.parse(readFileSync(resolve(import.meta.dirname, 'manifest.json'), 'utf8')).version;
  } catch {
    return 'desconhecida';
  }
})();
const SLOW_MS = Number(process.env.BG_PROBE_SLOW_MS ?? 20_000);
const MAX_CALLS = 500;

/** Received calls, ordered from oldest to newest. */
const calls = [];

/** Publications made through `/api/publish`, newest last. */
const publications = [];

/** While on, every delivery to a `/queue/*` consumer route fails with 500. */
let queueFailing = false;

const json = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
};

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function digest(value) {
  return createHash('sha256').update(value, 'utf8').digest();
}

/** `ok`, `missing` (no Bearer), `wrong` (different Bearer), or `unset` (the app has no secret). */
function checkBearer(req) {
  const expected = process.env.PLAY_BACKGROUND_SECRET ?? '';
  if (!expected) return 'unset';
  const header = req.headers.authorization ?? '';
  const match = /^Bearer (.+)$/.exec(header);
  if (!match) return 'missing';
  const given = match[1].trim();
  return timingSafeEqual(digest(given), digest(expected)) && given.length === expected.length ? 'ok' : 'wrong';
}

function record(req, name, auth) {
  const call = {
    n: calls.length === 0 ? 1 : calls[calls.length - 1].n + 1,
    name,
    method: req.method,
    at: new Date().toISOString(),
    auth,
    runId: req.headers['x-play-run-id'] ?? null,
    scheduledFor: req.headers['x-play-scheduled-for'] ?? null,
    attempt: req.headers['x-play-attempt'] ? Number(req.headers['x-play-attempt']) : null,
    queueItemId: req.headers['x-play-queue-item-id'] ?? null,
  };
  calls.push(call);
  if (calls.length > MAX_CALLS) calls.shift();
  return call;
}

/** Core origin parsed from `PLAY_BACKGROUND_URL` (`http://127.0.0.1:<port>/background/v1`). */
function coreOrigin() {
  try {
    return new URL(process.env.PLAY_BACKGROUND_URL ?? '').origin;
  } catch {
    return 'http://127.0.0.1:3001';
  }
}

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

function page() {
  const rows = calls
    .slice()
    .reverse()
    .map(
      (call) =>
        `<li data-testid="bg-probe-call" data-name="${escapeHtml(call.name)}" data-auth="${call.auth}">` +
        `<time>${escapeHtml(call.at)}</time> · <strong>${escapeHtml(call.name)}</strong> · ${escapeHtml(call.method)} · Bearer ${call.auth}` +
        `${call.attempt ? ` · tentativa ${call.attempt}` : ''}</li>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Pauta do BG Probe</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="font-family: system-ui, sans-serif; max-width: 48rem; margin: 2rem auto; padding: 0 1rem">
<h1>Pauta do BG Probe</h1>
<p>Versão ${escapeHtml(VERSION)} · ${calls.length} chamada(s) do Play registradas.</p>
<ol reversed data-testid="bg-probe-calls">${rows || '<li>Nenhuma chamada ainda.</li>'}</ol>
</body></html>`;
}

async function handleJob(req, res, name) {
  const auth = checkBearer(req);
  const call = record(req, name, auth);
  if (auth !== 'ok') {
    json(res, 401, { error: 'bearer_invalid', auth });
    return;
  }
  switch (name) {
    case 'falha':
      json(res, 500, { error: 'falha de propósito', n: call.n });
      return;
    case 'lenta':
      await sleep(SLOW_MS);
      json(res, 200, { ok: true, name, n: call.n, sleptMs: SLOW_MS });
      return;
    case 'redireciona':
      res.writeHead(302, { location: `${coreOrigin()}/background/v1/redirect-probe` });
      res.end();
      return;
    default:
      json(res, 200, { ok: true, name, n: call.n });
  }
}

async function readJson(req, max = 300 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > max) throw Object.assign(new Error('body too large'), { status: 413 });
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error('body must be JSON'), { status: 400 });
  }
}

/** Publishes one item to the core with this app's secret; returns the core's status and body. */
async function publish(queue, payload) {
  const base = (process.env.PLAY_BACKGROUND_URL ?? '').replace(/\/+$/, '');
  const secret = process.env.PLAY_BACKGROUND_SECRET ?? '';
  if (!base || !secret) return { queue, status: 503, core: { error: 'background_unconfigured' } };
  const response = await fetch(`${base}/queues/${encodeURIComponent(queue)}/items`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` },
    body: JSON.stringify({ payload }),
    redirect: 'manual',
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  publications.push({ at: new Date().toISOString(), queue, status: response.status, id: body?.id ?? null });
  if (publications.length > MAX_CALLS) publications.shift();
  return { queue, status: response.status, core: body };
}

async function handleQueue(req, res, name) {
  const auth = checkBearer(req);
  const call = record(req, `queue:${name}`, auth);
  if (auth !== 'ok') return json(res, 401, { error: 'bearer_invalid', auth });
  const body = await readJson(req);
  call.payload = body?.payload ?? null;
  if (queueFailing || body?.payload?.fail === true) {
    return json(res, 500, { error: 'consumidor falhou de propósito', item: body?.id ?? null, n: call.n });
  }
  return json(res, 200, { ok: true, queue: name, item: body?.id ?? null, n: call.n });
}

async function handle(req, res) {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const path = url.pathname;

  if (path === '/api/health') return json(res, 200, { ok: true, app: 'bg-probe', version: VERSION });

  if (path === '/api/calls' && req.method === 'GET') {
    return json(res, 200, { version: VERSION, total: calls.length, calls, publications, queueFailing });
  }

  // `?count=N` (up to 50) publishes N items, each payload tagged with `seq`.
  const publishMatch = /^\/api\/publish\/([a-z0-9-]+)$/.exec(path);
  if (publishMatch && req.method === 'POST') {
    const body = await readJson(req);
    const payload = body.payload ?? body;
    const count = Math.min(Math.max(Number(url.searchParams.get('count') ?? 1) || 1, 1), 50);
    if (count === 1) {
      const result = await publish(publishMatch[1], payload);
      return json(res, result.status, result);
    }
    const results = [];
    for (let i = 0; i < count; i += 1) results.push(await publish(publishMatch[1], { ...payload, seq: i + 1 }));
    const status = results.every((r) => r.status === 202) ? 202 : results.find((r) => r.status !== 202).status;
    return json(res, status, { queue: publishMatch[1], status, results });
  }

  if (path === '/api/queue-fail' && req.method === 'POST') {
    const body = await readJson(req);
    queueFailing = body.on === true;
    return json(res, 200, { queueFailing });
  }

  const job = /^\/jobs\/([a-z0-9-]+)$/.exec(path);
  if (job && (req.method === 'POST' || req.method === 'GET')) return handleJob(req, res, job[1]);

  // Phase 5: queues declared with `consumer: "route:/queue/<name>"` are delivered here.
  const queue = /^\/queue\/([a-z0-9-]+)$/.exec(path);
  if (queue && req.method === 'POST') return handleQueue(req, res, queue[1]);

  if (path === '/' && req.method === 'GET') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page());
    return;
  }

  json(res, 404, { error: 'not_found' });
}

createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (!res.headersSent) json(res, err?.status ?? 500, { error: err instanceof Error ? err.message : String(err) });
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log(`bg-probe ${VERSION} ouvindo em :${PORT}`);
});
