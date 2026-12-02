import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import Fastify from 'fastify';
import { expect, it, vi } from 'vitest';
import { DownloadGrants } from '../../src/dumps/download-grants.js';
import { dumpDownloadRoutes } from '../../src/dumps/download-route.js';

it('AC-vad-14 grants a fresh 15-minute window, streams only that file and audits without its token', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'grant-'));
  const app = Fastify();
  try {
    const log = vi.fn();
    let now = 0;
    const grants = new DownloadGrants({ log }, () => now);
    const file = { path: join(dir, 'shop.dump'), file: 'shop.dump' };
    await writeFile(file.path, 'archive');
    const { token } = grants.issue(file, 'shop', 'session:owner');
    await app.register(dumpDownloadRoutes, { grants, sharedSecret: 'internal-test', dumps: { downloadable: async () => null } });
    const download = (secret: string) => app.inject({ url: `/copies/${token}`, headers: { 'x-internal-auth': secret, 'x-actor-user': 'session:recipient' } });
    expect((await download('incorrect')).statusCode).toBe(401);
    now = 899999;
    const ok = await download('internal-test');
    expect(ok.body).toBe('archive');
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.headers['content-disposition']).toContain('shop.dump');
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ action: 'db_copy_download', actorUserId: 'session:recipient' }));
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
    now = 900000;
    expect((await download('internal-test')).statusCode).toBe(404);
    const fresh = grants.issue(file, 'shop', 'session:coadmin');
    expect(fresh.token).not.toBe(token);
    await rm(file.path);
    expect(await grants.download(fresh.token)).toBeNull();
  } finally { await app.close(); await rm(dir, { recursive: true, force: true }); }
});
