import { createReadStream } from 'node:fs';

import { paasActorUserIdSchema } from '@aioson-play-online/shared';
import type { FastifyPluginAsync } from 'fastify';

import { SHARED_SECRET_HEADER, verifySharedSecret } from '../api/middleware/shared-secret.js';
import type { DownloadGrants } from './download-grants.js';
import type { DumpService } from './dump-service.js';

// bancos-gerenciados (CAP-bgr-dump, AC-bgr-18, IF-bgr-07) — `GET /dumps/:id`,
// outside tRPC because the body is a file. Only the panel reaches it, with the
// internal secret; it serves a "Baixar dump" dump still inside its 15 minutes
// and nothing else — a dump taken before a removal is never served, and an
// unknown or old id is the same 404.

export interface DumpDownloadRoutesOptions {
  dumps: Pick<DumpService, 'downloadable'>;
  sharedSecret: string;
  grants?: DownloadGrants;
}

export const dumpDownloadRoutes: FastifyPluginAsync<DumpDownloadRoutesOptions> = async (fastify, opts) => {
  fastify.get<{ Params: { token: string } }>('/copies/:token', { logLevel: 'silent' }, async (req, reply) => {
    const raw = req.headers[SHARED_SECRET_HEADER];
    reply.header('cache-control', 'no-store');
    if (!verifySharedSecret(Array.isArray(raw) ? raw[0] : raw, opts.sharedSecret)) return reply.code(401).send();
    const actor = paasActorUserIdSchema.safeParse(req.headers['x-actor-user']);
    const result = await opts.grants?.download(req.params.token, actor.success ? actor.data : undefined);
    if (!result) return reply.code(404).send();
    return reply.header('content-type', 'application/octet-stream')
      .header('content-disposition', `attachment; filename="${result.file}"`).send(result.stream);
  });
  fastify.get<{ Params: { id: string } }>('/dumps/:id', async (req, reply) => {
    const raw = req.headers[SHARED_SECRET_HEADER];
    const secret = Array.isArray(raw) ? raw[0] : raw;
    if (!verifySharedSecret(secret, opts.sharedSecret)) return reply.code(401).send({ error: 'unauthorized' });
    const dump = await opts.dumps.downloadable(req.params.id);
    if (!dump) return reply.code(404).send({ error: 'not_found' });
    return reply
      .header('content-type', dump.file.endsWith('.gz') ? 'application/gzip' : 'application/octet-stream')
      .header('content-disposition', `attachment; filename="${dump.file}"`)
      .header('cache-control', 'no-store')
      .send(createReadStream(dump.path));
  });
};
