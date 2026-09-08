// tRPC `apps.updateFromMarketplace` — IF-cloud-01 (AC-cloud-01, AC-cloud-02).
//
// Atualizar é baixar de novo, então a atualização passa pelo mesmo direito da
// instalação: o Bearer do dono viaja no download, o aioson.com decide, e a
// recusa volta tipada para a tela dizer "assine", "entre de novo", "tente de
// novo" ou "assinatura vencida" — nunca uma falha genérica (RULE-cloud-09).
//
// createCaller contra um AppServices stubado e `fetch` simulado: a procedure de
// produção, sua validação de input, o gate protegido e a fronteira com o
// LifecycleUpdate que o painel usa no botão "Atualizar".

import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as tar from 'tar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';

const ACTOR_USER_ID = 'operator-42';
const OWNER_BEARER = 'owner-bearer-super-secret';
const SLUG = 'flow-deck';
const VERSION = '1.3.0';

let tempDir: string;
let updateCalls: Array<Record<string, unknown>>;
let updateResult: { ok: boolean; [key: string]: unknown };

function makeServices(): AppServices {
  const prisma = {
    app: {
      findUnique: vi.fn(async ({ where }: { where: { slug: string } }) =>
        where.slug === SLUG ? { id: 7n, installDir: join(tempDir, 'apps', SLUG) } : null,
      ),
    },
  };
  return {
    prisma,
    installRoot: tempDir,
    update: {
      update: vi.fn(async (input: Record<string, unknown>) => {
        updateCalls.push(input);
        return updateResult;
      }),
    },
    audit: { log: vi.fn(), logAwait: vi.fn(), flush: vi.fn() },
  } as unknown as AppServices;
}

function makeCtx(services: AppServices): Context {
  return {
    services,
    auth: { authenticated: true },
    actor: { kind: 'panel', userId: ACTOR_USER_ID },
  };
}

/** O build publicado, com o `manifest.json` que o update lê de dentro dele. */
async function buildTarball(): Promise<Buffer> {
  const stageRoot = join(tempDir, 'stage');
  const contentDir = join(stageRoot, 'package');
  await mkdir(contentDir, { recursive: true });
  await writeFile(
    join(contentDir, 'manifest.json'),
    JSON.stringify({
      slug: SLUG,
      name: 'Flow Deck',
      version: VERSION,
      manifest_schema_version: '2.0',
      targets: ['vps'],
    }),
    'utf8',
  );
  const tarballPath = join(tempDir, 'published.tgz');
  await tar.create({ file: tarballPath, cwd: stageRoot, gzip: true }, ['package']);
  return readFile(tarballPath);
}

function serving(payload: Buffer) {
  return vi.fn(async () => new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(payload));
        controller.close();
      },
    }),
    {
      status: 200,
      headers: {
        'x-checksum-sha256': createHash('sha256').update(payload).digest('hex'),
        'content-length': String(payload.length),
      },
    },
  ));
}

function denying(status: number, body: Record<string, unknown>) {
  return vi.fn(async () => new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  }));
}

function caller() {
  return appRouter.createCaller(makeCtx(makeServices())).apps;
}

/** Quantos arquivos foram parar no diretório de tarballs desta instalação. */
async function downloadedFiles(): Promise<string[]> {
  return readdir(join(tempDir, 'tarballs')).catch(() => [] as string[]);
}

describe('apps.updateFromMarketplace — direito por app (AC-cloud-01, AC-cloud-02)', () => {
  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'apps-update-'));
    updateCalls = [];
    updateResult = { ok: true, slug: SLUG, fromVersion: '1.2.0', toVersion: VERSION };
    vi.stubEnv('AIOSON_COM_URL', 'https://aioson.test');
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    await rm(tempDir, { recursive: true, force: true });
  });

  it('AC-cloud-01: an entitled update carries the owner identity to the aioson-play download route', async () => {
    const payload = await buildTarball();
    const fetchImpl = serving(payload);
    vi.stubGlobal('fetch', fetchImpl);

    const result = await caller().updateFromMarketplace({
      slug: SLUG,
      version: VERSION,
      actorUserId: ACTOR_USER_ID,
      ownerBearer: OWNER_BEARER,
    });

    expect(result).toMatchObject({ ok: true, toVersion: VERSION });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      `https://aioson.test/api/aioson-play/apps/${SLUG}/versions/${VERSION}/download`,
    );
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${OWNER_BEARER}`);
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]).toMatchObject({ slug: SLUG, installRoot: tempDir });
  });

  it('AC-cloud-02: a refused identity comes back typed and updates nothing', async () => {
    vi.stubGlobal('fetch', denying(401, { ok: false, error: 'authentication_required' }));

    const result = await caller().updateFromMarketplace({
      slug: SLUG,
      version: VERSION,
      actorUserId: ACTOR_USER_ID,
      ownerBearer: OWNER_BEARER,
    });

    expect(result).toMatchObject({ ok: false, reason: 'unauthenticated' });
    expect(updateCalls).toEqual([]);
    expect(await downloadedFiles()).toEqual([]);
  });

  it('AC-cloud-02: a missing subscription and an expired one are two different outcomes', async () => {
    vi.stubGlobal('fetch', denying(403, { ok: false, code: 'app_subscription_required' }));
    const missing = await caller().updateFromMarketplace({
      slug: SLUG,
      version: VERSION,
      actorUserId: ACTOR_USER_ID,
      ownerBearer: OWNER_BEARER,
    });

    vi.stubGlobal('fetch', denying(403, { ok: false, code: 'app_subscription_expired' }));
    const expired = await caller().updateFromMarketplace({
      slug: SLUG,
      version: VERSION,
      actorUserId: ACTOR_USER_ID,
      ownerBearer: OWNER_BEARER,
    });

    expect(missing).toMatchObject({
      ok: false,
      reason: 'entitlement_required',
      code: 'app_subscription_required',
    });
    expect(expired).toMatchObject({
      ok: false,
      reason: 'entitlement_required',
      code: 'app_subscription_expired',
    });
    expect(updateCalls).toEqual([]);
    expect(await downloadedFiles()).toEqual([]);
  });

  it('AC-cloud-02: an unreachable aioson.com is "try again", not a refused identity', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('ECONNREFUSED'); }));

    const result = await caller().updateFromMarketplace({
      slug: SLUG,
      version: VERSION,
      actorUserId: ACTOR_USER_ID,
      ownerBearer: OWNER_BEARER,
    });

    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(updateCalls).toEqual([]);
  });

  it('RULE-cloud-01: the typed denial never carries the owner Bearer', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error(`upstream rejected Bearer ${OWNER_BEARER}`);
    }));

    const result = await caller().updateFromMarketplace({
      slug: SLUG,
      version: VERSION,
      actorUserId: ACTOR_USER_ID,
      ownerBearer: OWNER_BEARER,
    });

    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain(OWNER_BEARER);
  });

  it('a corrupted build is still an error — it is not an outcome the owner can act on', async () => {
    const payload = await buildTarball();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(payload));
          controller.close();
        },
      }),
      { status: 200, headers: { 'x-checksum-sha256': 'a'.repeat(64) } },
    )));

    await expect(
      caller().updateFromMarketplace({
        slug: SLUG,
        version: VERSION,
        actorUserId: ACTOR_USER_ID,
        ownerBearer: OWNER_BEARER,
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(updateCalls).toEqual([]);
  });

  it('refuses an update without an owner identity and for an app that is not installed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('should not be called'); }));

    await expect(
      caller().updateFromMarketplace({
        slug: SLUG,
        version: VERSION,
        actorUserId: ACTOR_USER_ID,
        ownerBearer: '',
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    await expect(
      caller().updateFromMarketplace({
        slug: 'ghost-app',
        version: VERSION,
        actorUserId: ACTOR_USER_ID,
        ownerBearer: OWNER_BEARER,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
