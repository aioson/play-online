import Fastify, { type FastifyInstance } from 'fastify';
import {
  fastifyTRPCPlugin,
  type FastifyTRPCPluginOptions,
} from '@trpc/server/adapters/fastify';

import { appApiRoutes } from '../background/app-api-routes.js';
import { BACKGROUND_API_PATH } from '../background/app-secret.js';
import { BACKGROUND_LISTENER_PORT } from '../caddy/background-gateway.js';
import { dumpDownloadRoutes } from '../dumps/download-route.js';
import { makeCreateContext } from './context.js';
import type { AppServices } from './services.js';
import { appRouter, type AppRouter } from './routers/_root.js';
import { SHARED_SECRET_HEADER, verifySharedSecret } from './middleware/shared-secret.js';

// AC-RC-11: bind 127.0.0.1:5181 only — never expose externally.
export const INTERNAL_API_HOST = '127.0.0.1';
export const INTERNAL_API_PORT = 5181;
export const TRPC_MOUNT_PATH = '/trpc';

export interface StartServerOptions {
  services: AppServices;
  /** Shared secret (32-byte base64url generated at install — AC-RC-12). */
  sharedSecret: string;
  host?: string;
  port?: number;
}

export async function startApiServer(opts: StartServerOptions): Promise<FastifyInstance> {
  const fastify = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? 'info' },
    disableRequestLogging: false,
  });

  const createContext = makeCreateContext({
    services: opts.services,
    sharedSecret: opts.sharedSecret,
  });

  await fastify.register(fastifyTRPCPlugin, {
    prefix: TRPC_MOUNT_PATH,
    trpcOptions: {
      router: appRouter,
      responseMeta: ({ info }) => info?.calls.some(({ path }) => path === 'appContainerDatabases.revealAppCredential' || path === 'playDesktop.databaseAccess')
        ? { headers: { 'cache-control': 'no-store' } }
        : {},
      createContext: ({ req }) => createContext({ headers: req.headers }),
    } satisfies FastifyTRPCPluginOptions<AppRouter>['trpcOptions'],
  });

  // play-vivo (CAP-pv-app-queues, IF-pv-10): the app's own background API at
  // `PLAY_BACKGROUND_URL`, authenticated by the app's background secret only.
  if (!opts.services.playDesktop?.docker) await registerBackgroundApi(fastify, opts.services);

  // bancos-gerenciados (CAP-bgr-dump, IF-bgr-07): "Baixar dump" — the file
  // itself, outside tRPC, behind the same internal secret.
  await fastify.register(dumpDownloadRoutes, { dumps: opts.services.dumps, grants: opts.services.appCopies?.grants, sharedSecret: opts.sharedSecret });

  // Lightweight health endpoint outside the tRPC umbrella so the panel /
  // operator can probe without auth.
  fastify.get('/health', async () => ({ ok: true }));

  // Phase 4 — SSE endpoint for wizard install logs. Outside tRPC because SSE
  // is not a query/mutation (tRPC v11 subscriptions are WebSocket-only).
  // Protected by X-Internal-Auth (same as tRPC routes).
  fastify.get<{ Params: { sessionId: string }; Querystring: { lastSeq?: string } }>(
    '/install/events/:sessionId',
    async (req, reply) => {
      const secret = pickHeader(req.headers, SHARED_SECRET_HEADER);
      if (!verifySharedSecret(secret, opts.sharedSecret)) {
        return reply.code(401).send({ error: 'unauthorized' });
      }

      const { sessionId } = req.params;
      const lastSeq = Number(req.query.lastSeq || '0') || 0;

      reply.raw.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });

      const emitter = opts.services.wizardLogEmitter;
      const sessionStore = opts.services.wizardSessionStore;

      // Send any events the client missed (reconnect via Last-Event-ID).
      const missed = await emitter.readFrom(sessionId, lastSeq);
      for (const event of missed) {
        reply.raw.write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`);
      }

      let currentSeq = missed.length > 0 ? missed[missed.length - 1]!.seq : lastSeq;

      // Poll for new events until the session reaches a terminal state.
      const interval = setInterval(async () => {
        try {
          const session = await sessionStore.findBySessionId(sessionId);
          if (!session) {
            clearInterval(interval);
            reply.raw.write(`event: error\ndata: {"message":"session not found"}\n\n`);
            reply.raw.end();
            return;
          }

          const fresh = await emitter.readFrom(sessionId, currentSeq);
          for (const event of fresh) {
            reply.raw.write(`id: ${event.seq}\ndata: ${JSON.stringify(event)}\n\n`);
          }
          if (fresh.length > 0) {
            currentSeq = fresh[fresh.length - 1]!.seq;
          }

          if (session.step === 'done' || session.step === 'cancelled' || session.step === 'error') {
            reply.raw.write(`event: end\ndata: {"step":"${session.step}"}\n\n`);
            clearInterval(interval);
            reply.raw.end();
          }
        } catch {
          clearInterval(interval);
          reply.raw.end();
        }
      }, 1000);

      req.raw.on('close', () => {
        clearInterval(interval);
      });
    },
  );

  await fastify.listen({
    host: opts.host ?? INTERNAL_API_HOST,
    port: opts.port ?? INTERNAL_API_PORT,
  });
  return fastify;
}

export async function startBackgroundServer(services: AppServices['background'], port = BACKGROUND_LISTENER_PORT): Promise<FastifyInstance> {
  const server = Fastify();
  await registerBackgroundApi(server, { background: services });
  await server.listen({ host: INTERNAL_API_HOST, port });
  return server;
}

async function registerBackgroundApi(server: FastifyInstance, services: Pick<AppServices, 'background'>): Promise<void> {
  await server.register(appApiRoutes, {
    prefix: BACKGROUND_API_PATH,
    queues: services.background.queueService,
    secrets: services.background.appSecrets,
    onError: (err, context) => server.log.error({ err }, context),
  });
}

function pickHeader(headers: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const value = headers[key];
  if (Array.isArray(value)) return value[0];
  return value;
}
