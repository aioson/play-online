import type { IncomingHttpHeaders } from 'node:http';

import { paasActorUserIdSchema } from '@aioson-play-online/shared';

import type { AppServices } from './services.js';
import type { Context } from './trpc.js';
import { SHARED_SECRET_HEADER, verifySharedSecret } from './middleware/shared-secret.js';

export interface CreateContextOptions {
  services: AppServices;
  /** The runtime-resolved secret. Read from /opt/aioson/play-online/.env. */
  sharedSecret: string;
}

export interface CreateContextInput {
  /** Headers as Fastify / Node provide them (lowercased keys). */
  headers: IncomingHttpHeaders;
}

// SF-04: header de atribuição de ator, injetado exclusivamente pelo client
// server-side do painel a partir da sessão autenticada (nunca pelo browser).
export const ACTOR_USER_HEADER = 'x-actor-user';

export function makeCreateContext(opts: CreateContextOptions) {
  return function createContext({ headers }: CreateContextInput): Context {
    const headerValue = pickHeader(headers, SHARED_SECRET_HEADER);
    const rawActorUser = pickHeader(headers, ACTOR_USER_HEADER);
    const parsedActorUser = paasActorUserIdSchema.safeParse(rawActorUser ?? '');
    return {
      services: opts.services,
      auth: {
        authenticated: verifySharedSecret(headerValue, opts.sharedSecret),
      },
      // Transporte HTTP = painel (único cliente HTTP interno em produção).
      // userId só entra quando o header é válido — nunca do body.
      actor: {
        kind: 'panel',
        ...(parsedActorUser.success ? { userId: parsedActorUser.data } : {}),
      },
    };
  };
}

function pickHeader(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name];
  if (Array.isArray(value)) return value[0];
  return value;
}
