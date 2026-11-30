import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';

import type { FastifyPluginAsync } from 'fastify';
import { PLAY_CONTRACT_SCHEMA } from '@aioson-play-online/shared';

import type { PrecheckResult } from '../../play-channel/publish.js';
import type { PlayCoreClient } from '../core-client.js';
import { PlayApiFailure, unwrap } from '../errors.js';

// play-desktop-vps-bridge (AC-pdvb-30, AC-pdvb-31, contract changes 1, 2 and
// 14) — before publishing, and the publication.
//
// The precheck takes the project's files and the Play's links in a JSON body
// (`POST /publish/precheck`: Fastify reads no body on a GET). The contract's
// `GET /publish/precheck?project_key=` stays, and answers from what the VPS
// already knows of the app and what the Play sent last.
//
// `POST /publish` is multipart: `meta` (JSON) and `artifact` (the Catálogo
// package, a zip). The zip goes to the uploads folder the core reads, is
// handed over by path, and is removed as soon as the core has opened it.

export const MAX_ARTIFACT_BYTES = 512 * 1024 * 1024;

export const publishRoutes: FastifyPluginAsync<{ core: PlayCoreClient; uploadsDir: string }> = async (fastify, opts) => {
  fastify.get<{ Querystring: { project_key?: string } }>('/publish/precheck', async (request) => {
    const result = unwrap(await opts.core.call<PrecheckResult>('precheck', { project_key: request.query.project_key ?? '' }, 'mutation'));
    return { schema: PLAY_CONTRACT_SCHEMA, ...result };
  });

  fastify.post<{ Body: unknown }>('/publish/precheck', async (request) => {
    const result = unwrap(await opts.core.call<PrecheckResult>('precheck', request.body ?? {}, 'mutation'));
    return { schema: PLAY_CONTRACT_SCHEMA, ...result };
  });

  fastify.post('/publish', async (request) => {
    if (!request.isMultipart()) throw new PlayApiFailure(400, 'package_invalid', 'POST /publish takes multipart meta and artifact');
    await mkdir(opts.uploadsDir, { recursive: true, mode: 0o750 });
    const artifactPath = join(opts.uploadsDir, `${randomUUID()}.zip`);
    let meta: unknown = null;
    let gotArtifact = false;
    try {
      for await (const part of request.parts({ limits: { fileSize: MAX_ARTIFACT_BYTES, files: 1, fields: 4 } })) {
        if (part.type === 'field' && part.fieldname === 'meta') {
          try {
            meta = JSON.parse(String(part.value));
          } catch {
            throw new PlayApiFailure(400, 'package_invalid', 'meta is not JSON');
          }
        } else if (part.type === 'file' && part.fieldname === 'artifact') {
          await pipeline(part.file, createWriteStream(artifactPath, { mode: 0o640 }));
          if (part.file.truncated) throw new PlayApiFailure(413, 'package_invalid', 'the package is larger than 512 MB');
          gotArtifact = true;
        } else if (part.type === 'file') {
          part.file.resume();
        }
      }
      if (!meta || typeof meta !== 'object') throw new PlayApiFailure(400, 'package_invalid', 'meta is missing');
      if (!gotArtifact) throw new PlayApiFailure(400, 'package_invalid', 'artifact is missing');
      const started = unwrap(await opts.core.call<{ operation_id: string; app_id: string }>('publish', { meta, artifactPath }, 'mutation'));
      return { schema: PLAY_CONTRACT_SCHEMA, ...started };
    } finally {
      await rm(artifactPath, { force: true }).catch(() => undefined);
    }
  });
};
