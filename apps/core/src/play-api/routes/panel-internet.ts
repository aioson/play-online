import type { FastifyPluginAsync } from 'fastify';
import { PLAY_CONTRACT_SCHEMA } from '@aioson-play-online/shared';

import type { PlayCoreClient } from '../core-client.js';
import { PlayApiFailure, unwrap } from '../errors.js';

// play-desktop-vps-bridge (AC-pdvb-39, BR-pdvb-15) — `POST /panel/internet
// {host}` opens the panel on the internet once the host has a valid
// certificate (the first request answers `certificate_missing` and asks for
// it); `DELETE /panel/internet` closes it.

export const panelInternetRoutes: FastifyPluginAsync<{ core: PlayCoreClient }> = async (fastify, opts) => {
  fastify.post<{ Body: { host?: unknown } }>('/panel/internet', async (request) => {
    const host = request.body?.host;
    if (typeof host !== 'string' || !host.length || host.length > 253) {
      throw new PlayApiFailure(400, 'host_invalid', 'Informe o domínio HTTPS do painel.');
    }
    const result = unwrap(await opts.core.call<{ host: string | null; open: boolean }>('panelInternet', { host }, 'mutation'));
    return { schema: PLAY_CONTRACT_SCHEMA, ...result };
  });

  fastify.delete('/panel/internet', async () => {
    const result = unwrap(await opts.core.call<{ host: string | null; open: boolean }>('panelInternet', { host: null }, 'mutation'));
    return { schema: PLAY_CONTRACT_SCHEMA, ...result };
  });
};
