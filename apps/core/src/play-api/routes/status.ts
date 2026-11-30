import type { FastifyPluginAsync } from 'fastify';
import { PLAY_CONTRACT_SCHEMA, type PlayStatusResponse } from '@aioson-play-online/shared';

import type { PlayCoreClient } from '../core-client.js';

// play-desktop-vps-bridge (AC-pdvb-21) — `GET /status`: version, the newer
// version of the manifest or null, the owner, disk and memory with their
// 7-day figures, and the apps. The core owns the facts; this adds `schema`.

export const statusRoutes: FastifyPluginAsync<{ core: PlayCoreClient }> = async (fastify, opts) => {
  fastify.get('/status', async (): Promise<PlayStatusResponse> => {
    const status = await opts.core.status();
    return { schema: PLAY_CONTRACT_SCHEMA, ...status };
  });
};
