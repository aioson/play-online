import type { FastifyPluginAsync } from 'fastify';

import { operationView, type OperationStore } from '../../operations/operation-store.js';
import { PlayApiFailure } from '../errors.js';

// play-desktop-vps-bridge (AC-pdvb-25, AC-pdvb-27) — `GET /operations/{id}`
// reads the operation's file straight from disk, never through the core: it
// keeps answering while the core itself is being swapped by an update.

export const operationsRoutes: FastifyPluginAsync<{ operations: Pick<OperationStore, 'get'> }> = async (fastify, opts) => {
  fastify.get<{ Params: { id: string } }>('/operations/:id', async (request) => {
    const record = await opts.operations.get(request.params.id);
    if (!record) throw new PlayApiFailure(404, 'unknown', `no operation ${request.params.id.slice(0, 64)}`);
    return operationView(record);
  });
};
