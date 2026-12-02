import { join } from 'node:path';

import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance } from 'fastify';
import { PLAY_CONTRACT_SCHEMA } from '@aioson-play-online/shared';

import { OperationStore } from '../operations/operation-store.js';

import { CoreUnavailableError, type PlayCoreClient } from './core-client.js';
import type { PlayCredentialVerifier } from './credential.js';
import { PlayApiFailure, redact, sendFailure } from './errors.js';
import { appsRoutes } from './routes/apps.js';
import { databaseRoutes } from './routes/databases.js';
import { dataRoutes } from './routes/data.js';
import { panelInternetRoutes } from './routes/panel-internet.js';
import { updateRoutes } from './routes/update.js';
import { operationsRoutes } from './routes/operations.js';
import { MAX_ARTIFACT_BYTES, publishRoutes } from './routes/publish.js';
import { statusRoutes } from './routes/status.js';

// play-desktop-vps-bridge (CAP-pdvb-tunnel-api, AC-pdvb-20, RULE-pdvb-01,
// RULE-pdvb-04, RULE-pdvb-17) — the API the Play desktop reaches through
// `ssh -L`. It listens on the loopback only, under one prefix, and the
// credential is checked before anything else: before routing, before a 404,
// before any read. It never calls the Play; it only answers.

export const PLAY_API_HOST = '127.0.0.1';
export const PLAY_API_PORT = 3004;
export const PLAY_API_PREFIX = '/api/play-desktop/v1';

export interface PlayApiOptions {
  core: PlayCoreClient;
  credential: PlayCredentialVerifier;
  /** Values never to echo back in a detail (the shared secret of the installation). */
  secrets?: readonly string[];
  /** `/var/lib/aioson-play-online`: the uploads it writes and the operations it reads. */
  stateDir: string;
  /** Test override: the operations read straight from disk. */
  operations?: Pick<OperationStore, 'get'>;
  logger?: boolean;
}

export async function buildPlayApi(opts: PlayApiOptions): Promise<FastifyInstance> {
  const secrets = opts.secrets ?? [];
  const fastify = Fastify({
    // The default request serializer logs method, url and remote address,
    // never headers: the Bearer stays out of the log (RULE-pdvb-03).
    logger: opts.logger === false ? false : { level: process.env.LOG_LEVEL ?? 'info' },
    bodyLimit: 1024 * 1024,
  });

  fastify.addHook('onRequest', async (request, reply) => {
    if (!(await opts.credential.verify(request.headers.authorization))) {
      return sendFailure(reply, new PlayApiFailure(401, 'credential_invalid', 'missing or wrong credential'));
    }
  });

  // RULE-pdvb-20: every answer says the contract's version, the arrays of
  // GET /apps and GET /data too, which carry no object to hold it.
  fastify.addHook('onSend', async (_request, reply, payload) => {
    reply.header('x-play-contract-schema', String(PLAY_CONTRACT_SCHEMA));
    return payload;
  });

  await fastify.register(multipart, { limits: { fileSize: MAX_ARTIFACT_BYTES, files: 1, fields: 4 } });

  fastify.setNotFoundHandler((request, reply) => {
    sendFailure(reply, new PlayApiFailure(404, 'unknown', `no route ${request.method} ${request.url.split('?')[0]}`));
  });

  fastify.setErrorHandler((error, request, reply) => {
    if (error instanceof PlayApiFailure) return sendFailure(reply, error, secrets);
    if (error instanceof CoreUnavailableError) {
      request.log.error({ err: redact(error.message, secrets) }, 'core unavailable');
      return sendFailure(reply, new PlayApiFailure(503, 'unknown', error.message), secrets);
    }
    const failure = error as { statusCode?: unknown; message?: unknown };
    const status = typeof failure.statusCode === 'number' && failure.statusCode >= 400 ? failure.statusCode : 500;
    const message = typeof failure.message === 'string' ? failure.message : String(error);
    request.log.error({ err: redact(message, secrets) }, 'play api failure');
    return sendFailure(reply, new PlayApiFailure(status, 'unknown', message), secrets);
  });

  await fastify.register(
    async (api) => {
      await api.register(statusRoutes, { core: opts.core });
      await api.register(appsRoutes, { core: opts.core });
      await api.register(dataRoutes, { core: opts.core });
      await api.register(databaseRoutes, { core: opts.core });
      await api.register(panelInternetRoutes, { core: opts.core });
      await api.register(updateRoutes, { core: opts.core });
      await api.register(publishRoutes, { core: opts.core, uploadsDir: join(opts.stateDir, 'uploads') });
      await api.register(operationsRoutes, { operations: opts.operations ?? new OperationStore(join(opts.stateDir, 'operations')) });
    },
    { prefix: PLAY_API_PREFIX },
  );

  return fastify;
}
