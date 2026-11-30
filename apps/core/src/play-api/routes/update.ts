import type { FastifyPluginAsync } from 'fastify';
import { PLAY_CONTRACT_SCHEMA } from '@aioson-play-online/shared';

import type { PlayCoreClient } from '../core-client.js';
import { unwrap } from '../errors.js';

// play-desktop-vps-bridge (AC-pdvb-27) — `POST /update {version}` answers the
// operation the Play follows in `GET /operations/{id}`.

export const updateRoutes: FastifyPluginAsync<{ core: PlayCoreClient }> = async (fastify, opts) => {
  fastify.post<{ Body: { version?: unknown } }>('/update', async (request) => {
    const version = typeof request.body?.version === 'string' ? request.body.version : '';
    const result = unwrap(await opts.core.call<{ operation_id: string }>('requestUpdate', { version }, 'mutation'));
    return { schema: PLAY_CONTRACT_SCHEMA, operation_id: result.operation_id };
  });
};
