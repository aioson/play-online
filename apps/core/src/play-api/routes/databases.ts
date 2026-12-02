import { PLAY_CONTRACT_SCHEMA, playDatabaseAccessInputSchema, type PlayDatabaseAccess } from '@aioson-play-online/shared';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { CoreUnavailableError, type PlayCoreClient } from '../core-client.js';
import { PlayApiFailure, unwrap } from '../errors.js';

async function download(core: PlayCoreClient, procedure: string, input: { id: string; name?: string }, reply: FastifyReply) {
  const grant = unwrap(await core.call<{ token: string }>(procedure, input, 'mutation'));
  const abort = new AbortController();
  reply.raw.once('close', () => abort.abort());
  const response = await core.downloadCopy(grant.token, abort.signal);
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    if (response.status === 404) throw new PlayApiFailure(404, 'backup_not_found', 'the backup is unavailable');
    throw new CoreUnavailableError('core download unavailable');
  }
  reply.type(response.headers.get('content-type') ?? 'application/octet-stream');
  reply.header('content-disposition', response.headers.get('content-disposition') ?? 'attachment');
  return reply.send(response.body);
}

export const databaseRoutes: FastifyPluginAsync<{ core: PlayCoreClient }> = async (api, { core }) => {
  api.addHook('onSend', async (_req, reply, body) => {
    reply.header('cache-control', 'no-store');
    return body;
  });
  api.post<{ Params: { key: string } }>('/databases/:key/access', async (req) => {
    const body = playDatabaseAccessInputSchema.safeParse(req.body ?? {});
    if (!body.success) throw new PlayApiFailure(400, 'unknown', 'invalid access request');
    const result = unwrap(await core.call<Omit<PlayDatabaseAccess, 'schema'>>('databaseAccess', { key: req.params.key, ...body.data }, 'mutation'));
    return { schema: PLAY_CONTRACT_SCHEMA, ...result };
  });
  api.get<{ Params: { key: string } }>('/databases/:key/backups', async req =>
    unwrap(await core.call('databaseBackups', req.params, 'query')));
  api.post<{ Params: { key: string } }>('/databases/:key/backups', async (req, reply) => {
    const operation = unwrap(await core.call<{ operation_id: string }>('startDatabaseBackup', req.params, 'mutation'));
    return reply.code(202).send({ schema: PLAY_CONTRACT_SCHEMA, ...operation });
  });
  api.get<{ Params: { id: string } }>('/backups/:id/file', (req, reply) => download(core, 'backupFile', req.params, reply));
  api.get('/removed-backups', async () => unwrap(await core.call('removedBackups', undefined, 'query')));
  api.get<{ Params: { id: string; name: string } }>('/removed-backups/:id/files/:name', (req, reply) => download(core, 'removedBackupFile', req.params, reply));
};
