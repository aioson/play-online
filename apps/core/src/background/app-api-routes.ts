// The app's local background API (play-vivo, CAP-pv-app-queues, IF-pv-10,
// AC-pv-33, AC-pv-46, RULE-pv-13).
//
// Mounted at `PLAY_BACKGROUND_URL` (`http://127.0.0.1:<core port>/background/v1`)
// and authenticated only by the app's own `PLAY_BACKGROUND_SECRET`
// (`Authorization: Bearer <secret>`), never by the panel's shared secret:
//
//   POST /queues/:queue/items        { payload }               → 202 { id }
//   POST /queues/:queue/claim        { max ≤ 10, leaseSeconds ≤ 300 } → 200 { items: [{ id, payload, attempt }] }
//   POST /queue-items/:id/ack        { attempt }               → 204
//   POST /queue-items/:id/fail       { attempt, error }        → 204
// Settlement must echo the claim's attempt so an expired holder cannot
// settle an item that another worker has claimed again.
//
// The secret is checked on `onRequest`, before the body is read: a call
// without a valid secret is 401 and its body is never parsed. The secret names
// its app, and every call is resolved inside that app only — a queue it did
// not declare, a queue of another app or an item of another app is 404 and
// nothing is written (AC-pv-46). A claim on a `route:` queue is 409. A payload
// above 256 KiB is 413 (the body cap is checked by the parser too).

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import type { AppSecretReader } from './app-secret.js';
import {
  MAX_CLAIM_ITEMS,
  MAX_LEASE_SECONDS,
  MAX_QUEUE_PAYLOAD_BYTES,
  QueueConsumerError,
  QueueItemNotFoundError,
  QueueNotFoundError,
  QueuePayloadError,
  type QueueService,
} from './queue-service.js';

/** The `{ payload }` envelope may add a little JSON around the 256 KiB payload. */
export const PUBLISH_BODY_LIMIT = MAX_QUEUE_PAYLOAD_BYTES + 4 * 1024;
/** claim / ack / fail bodies are small. */
export const SMALL_BODY_LIMIT = 16 * 1024;
const ERROR_TEXT_MAX = 4_000;

export interface AppApiRoutesOptions {
  queues: Pick<QueueService, 'publish' | 'claim' | 'ack' | 'fail' | 'deliverDue'>;
  secrets: Pick<AppSecretReader, 'verify'>;
  onError?: (err: unknown, context: string) => void;
}

const queueParams = z.object({ queue: z.string().min(1).max(64) });
const itemParams = z.object({ id: z.string().min(1).max(32) });
const publishBody = z.object({ payload: z.unknown() }).passthrough();
const claimBody = z
  .object({
    max: z.number().int().min(1).max(MAX_CLAIM_ITEMS).optional(),
    leaseSeconds: z.number().int().min(1).max(MAX_LEASE_SECONDS).optional(),
  })
  .passthrough();
const ackBody = z.object({ attempt: z.number().int().min(1) }).passthrough();
const failBody = ackBody.extend({ error: z.string().max(ERROR_TEXT_MAX).nullable().optional() });

class BadRequest extends Error {}

function bearer(header: string | string[] | undefined): string | null {
  const value = Array.isArray(header) ? header[0] : header;
  const match = typeof value === 'string' ? /^Bearer\s+(\S+)\s*$/i.exec(value) : null;
  return match?.[1] ?? null;
}

function parse<T>(schema: z.ZodType<T>, value: unknown, what: string): T {
  const result = schema.safeParse(value ?? {});
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue?.path.length ? `${what}.${issue.path.join('.')}` : what;
    throw new BadRequest(`${field}: ${issue?.message ?? 'invalid'}`);
  }
  return result.data;
}

/** Fastify plugin; register with `{ prefix: BACKGROUND_API_PATH }`. */
export async function appApiRoutes(fastify: FastifyInstance, opts: AppApiRoutesOptions): Promise<void> {
  const appOf = new WeakMap<FastifyRequest, string>();
  const onError = opts.onError ?? (() => {});

  fastify.addHook('onRequest', async (request, reply) => {
    const slug = await opts.secrets.verify(bearer(request.headers.authorization)).catch(() => null);
    if (!slug) return reply.code(401).send({ error: 'unauthorized' });
    appOf.set(request, slug);
  });

  fastify.setErrorHandler((err: unknown, _request, reply) => {
    sendError(reply, err, onError);
  });

  const slugOf = (request: FastifyRequest): string => {
    const slug = appOf.get(request);
    if (!slug) throw new Error('background API call without an authenticated app');
    return slug;
  };

  fastify.post('/queues/:queue/items', { bodyLimit: PUBLISH_BODY_LIMIT }, async (request, reply) => {
    const { queue } = parse(queueParams, request.params, 'params');
    const body = parse(publishBody, request.body, 'body');
    if (!('payload' in body)) throw new BadRequest('body.payload: required');
    const item = await opts.queues.publish(slugOf(request), queue, body.payload);
    // A route consumer gets the item right away; the beat retries what is left.
    void opts.queues.deliverDue().catch((err) => onError(err, 'background queue delivery'));
    return reply.code(202).send({ id: item.id });
  });

  fastify.post('/queues/:queue/claim', { bodyLimit: SMALL_BODY_LIMIT }, async (request, reply) => {
    const { queue } = parse(queueParams, request.params, 'params');
    const body = parse(claimBody, request.body, 'body');
    const items = await opts.queues.claim(slugOf(request), queue, {
      ...(body.max !== undefined ? { max: body.max } : {}),
      ...(body.leaseSeconds !== undefined ? { leaseSeconds: body.leaseSeconds } : {}),
    });
    return reply.code(200).send({ items });
  });

  fastify.post('/queue-items/:id/ack', { bodyLimit: SMALL_BODY_LIMIT }, async (request, reply) => {
    const { id } = parse(itemParams, request.params, 'params');
    const body = parse(ackBody, request.body, 'body');
    await opts.queues.ack(slugOf(request), id, { attempt: body.attempt });
    return reply.code(204).send();
  });

  fastify.post('/queue-items/:id/fail', { bodyLimit: SMALL_BODY_LIMIT }, async (request, reply) => {
    const { id } = parse(itemParams, request.params, 'params');
    const body = parse(failBody, request.body, 'body');
    await opts.queues.fail(slugOf(request), id, body.error ?? null, { attempt: body.attempt });
    return reply.code(204).send();
  });
}

function sendError(reply: FastifyReply, err: unknown, onError: (err: unknown, context: string) => void): void {
  if (err instanceof QueueNotFoundError) {
    reply.code(404).send({ error: 'queue_not_found', message: err.message });
    return;
  }
  if (err instanceof QueueItemNotFoundError) {
    reply.code(404).send({ error: 'item_not_found', message: err.message });
    return;
  }
  if (err instanceof QueueConsumerError) {
    reply.code(409).send({ error: 'consumer_not_worker', message: err.message });
    return;
  }
  if (err instanceof QueuePayloadError) {
    if (err.code === 'too_large') reply.code(413).send({ error: 'payload_too_large', message: err.message });
    else reply.code(400).send({ error: 'invalid_payload', message: err.message });
    return;
  }
  if (err instanceof BadRequest) {
    reply.code(400).send({ error: 'bad_request', message: err.message });
    return;
  }
  const status = (err as { statusCode?: unknown }).statusCode;
  if (status === 413) {
    reply.code(413).send({ error: 'payload_too_large', message: `body above ${MAX_QUEUE_PAYLOAD_BYTES} bytes` });
    return;
  }
  if (typeof status === 'number' && status >= 400 && status < 500) {
    reply.code(status).send({ error: 'bad_request', message: (err as Error).message });
    return;
  }
  onError(err, 'background API');
  reply.code(500).send({ error: 'internal_error' });
}
