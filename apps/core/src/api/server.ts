import Fastify, { type FastifyInstance } from 'fastify';
import {
  fastifyTRPCPlugin,
  type FastifyTRPCPluginOptions,
} from '@trpc/server/adapters/fastify';

import { makeCreateContext } from './context.js';
import type { AppServices } from './services.js';
import { appRouter, type AppRouter } from './routers/_root.js';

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
      createContext: ({ req }) => createContext({ headers: req.headers }),
    } satisfies FastifyTRPCPluginOptions<AppRouter>['trpcOptions'],
  });

  // Lightweight health endpoint outside the tRPC umbrella so the panel /
  // operator can probe without auth.
  fastify.get('/health', async () => ({ ok: true }));

  await fastify.listen({
    host: opts.host ?? INTERNAL_API_HOST,
    port: opts.port ?? INTERNAL_API_PORT,
  });
  return fastify;
}
