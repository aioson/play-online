import type { FastifyPluginAsync } from 'fastify';
import { PLAY_CONTRACT_SCHEMA } from '@aioson-play-online/shared';

import type { ApiApp, ApiAppState, ApiDataItem } from '../../play-channel/apps-view.js';
import type { PlayCoreClient } from '../core-client.js';
import { unwrap } from '../errors.js';

// play-desktop-vps-bridge (AC-pdvb-22, AC-pdvb-23) — the apps of the VPS, their
// actions and log, and the data. `GET /apps` and `GET /data` are the arrays of
// contract §4 as they are (the Play reads them so); their `schema` travels in
// the `x-play-contract-schema` header every answer of this API carries.

const APP_ID = '^[A-Za-z0-9._-]{1,128}$';
const idParams = { type: 'object', properties: { id: { type: 'string', pattern: APP_ID } }, required: ['id'] } as const;

export const appsRoutes: FastifyPluginAsync<{ core: PlayCoreClient }> = async (fastify, opts) => {
  fastify.get('/apps', async (): Promise<ApiApp[]> => unwrap(await opts.core.call<ApiApp[]>('apps', undefined, 'query')));

  for (const action of ['start', 'stop', 'restart'] as const) {
    fastify.post<{ Params: { id: string } }>(`/apps/:id/${action}`, { schema: { params: idParams } }, async (request) => {
      const result = unwrap(await opts.core.call<{ state: ApiAppState }>('appAction', { id: request.params.id, action }, 'mutation'));
      return { schema: PLAY_CONTRACT_SCHEMA, state: result.state };
    });
  }

  fastify.get<{ Params: { id: string }; Querystring: { lines?: string } }>(
    '/apps/:id/log',
    { schema: { params: idParams } },
    async (request) => {
      const lines = Math.min(Math.max(Number.parseInt(request.query.lines ?? '200', 10) || 200, 1), 2000);
      const result = unwrap(await opts.core.call<{ lines: string[] }>('appLog', { id: request.params.id, lines }, 'query'));
      return { schema: PLAY_CONTRACT_SCHEMA, lines: result.lines };
    },
  );

  // AC-pdvb-36: the address of the site; `host_invalid` and `host_in_use` as they are.
  fastify.put<{ Params: { id: string }; Body: { host?: unknown } }>('/apps/:id/domain', { schema: { params: idParams } }, async (request) => {
    const host = typeof request.body?.host === 'string' ? request.body.host : '';
    const result = unwrap(await opts.core.call<{ host: string; tls: boolean }>('setDomain', { id: request.params.id, host }, 'mutation'));
    return { schema: PLAY_CONTRACT_SCHEMA, host: result.host, tls: result.tls };
  });

  // AC-pdvb-26: "Tirar da VPS" answers where the copy of the app's data is.
  fastify.delete<{ Params: { id: string } }>('/apps/:id', { schema: { params: idParams } }, async (request) => {
    const result = unwrap(await opts.core.call<{ backup_path: string | null }>('removeApp', { id: request.params.id }, 'mutation'));
    return { schema: PLAY_CONTRACT_SCHEMA, backup_path: result.backup_path };
  });

  fastify.get('/data', async (): Promise<ApiDataItem[]> => unwrap(await opts.core.call<ApiDataItem[]>('data', undefined, 'query')));
};
