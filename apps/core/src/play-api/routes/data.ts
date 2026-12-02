import type { FastifyPluginAsync } from 'fastify';

import type { ApiDataItem } from '../../play-channel/apps-view.js';
import type { PlayCoreClient } from '../core-client.js';
import { unwrap } from '../errors.js';

export const dataRoutes: FastifyPluginAsync<{ core: PlayCoreClient }> = async (fastify, { core }) => {
  fastify.get('/data', async () => unwrap(await core.call<ApiDataItem[]>('data', undefined, 'query')));
};
