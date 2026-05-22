import type { IncomingHttpHeaders } from 'node:http';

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

export function makeCreateContext(opts: CreateContextOptions) {
  return function createContext({ headers }: CreateContextInput): Context {
    const headerValue = pickHeader(headers, SHARED_SECRET_HEADER);
    return {
      services: opts.services,
      auth: {
        authenticated: verifySharedSecret(headerValue, opts.sharedSecret),
      },
    };
  };
}

function pickHeader(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name];
  if (Array.isArray(value)) return value[0];
  return value;
}
