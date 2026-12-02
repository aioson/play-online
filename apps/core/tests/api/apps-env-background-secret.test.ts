// tRPC `apps.env.get` / `apps.env.set` — play-vivo (CAP-pv-app-schedules,
// AC-pv-27, RULE-pv-13).
//
// The background secret lives in the app's `.env`, where the app reads it,
// but it is the Play's credential and not a setting of the owner's: the env
// editor never receives it, and saving the editor (a full overwrite) keeps
// the secret that is in the file — whatever the form sends under its name.

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { PLAY_BACKGROUND_SECRET, PLAY_BACKGROUND_URL } from '../../src/background/app-secret.js';
import { FsEnvWriter } from '../../src/lifecycle/runners/env-writer.js';

const ACTOR_USER_ID = 'usr_owner';
const SLUG = 'bg-probe';
const SECRET = `pbs1.${SLUG}.${'a'.repeat(43)}`;
const URL = 'http://127.0.0.1:5181/background/v1';

let installDir: string;

beforeEach(async () => {
  installDir = await mkdtemp(join(tmpdir(), 'env-bg-secret-'));
});
afterEach(async () => {
  await rm(installDir, { recursive: true, force: true });
});

function makeServices(status = 'running', appDatabase: { kind: string } | null = null) {
  const audit = { log: vi.fn() };
  const applyEnv = vi.fn().mockResolvedValue({ ok: true, ready: true });
  const services = {
    prisma: {
      app: {
        findUnique: vi.fn(async () => ({ slug: SLUG, installDir, status, appDatabase, ports: [{ port: 3300 }] })),
      },
    },
    envWriter: new FsEnvWriter(),
    audit,
    pm2: { applyEnv },
    installRoot: installDir,
  } as unknown as AppServices;
  return { services, audit, applyEnv };
}

function caller(services: AppServices) {
  const ctx: Context = { services, auth: { authenticated: true }, actor: { kind: 'panel', userId: ACTOR_USER_ID } };
  return appRouter.createCaller(ctx).apps.env;
}

async function writeAppEnv(values: Record<string, string>) {
  await writeFile(join(installDir, '.env'), Object.entries(values).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', 'utf8');
}

async function readAppEnv(): Promise<string> {
  return readFile(join(installDir, '.env'), 'utf8');
}

describe('apps.env.get — AC-pv-27: the panel never sees the background secret', () => {
  it('omits PLAY_BACKGROUND_SECRET and keeps every other key in file order', async () => {
    await writeAppEnv({ PORT: '3300', [PLAY_BACKGROUND_SECRET]: SECRET, [PLAY_BACKGROUND_URL]: URL, API_KEY: 'k' });
    const { services } = makeServices();

    const result = await caller(services).get({ slug: SLUG });

    expect(result.fields.map((f) => f.key)).toEqual(['PORT', PLAY_BACKGROUND_URL, 'API_KEY']);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });
});

describe('apps.env.set — AC-pv-27: saving the editor keeps the secret in the file', () => {
  it('a save without the key keeps the secret, and the restarted process receives it', async () => {
    await writeAppEnv({ PORT: '3300', [PLAY_BACKGROUND_SECRET]: SECRET, [PLAY_BACKGROUND_URL]: URL });
    const { services, audit, applyEnv } = makeServices();

    const result = await caller(services).set({
      slug: SLUG,
      actorUserId: ACTOR_USER_ID,
      values: { PORT: '3300', [PLAY_BACKGROUND_URL]: URL, NEW_FLAG: 'on' },
    });

    expect(result.restarted).toBe('restarted');
    expect(result.fieldCount).toBe(3);
    const written = await readAppEnv();
    expect(written).toContain(`${PLAY_BACKGROUND_SECRET}=${SECRET}`);
    expect(written).toContain('NEW_FLAG=on');
    expect(applyEnv).toHaveBeenCalledWith(
      expect.objectContaining({ env: expect.objectContaining({ [PLAY_BACKGROUND_SECRET]: SECRET, NEW_FLAG: 'on' }) }),
    );
    // The audit names the keys the owner saved — never the secret.
    expect(JSON.stringify(audit.log.mock.calls)).not.toContain(SECRET);
    expect(audit.log.mock.calls[0]![0].metadata.keys).toEqual(['NEW_FLAG', PLAY_BACKGROUND_URL, 'PORT']);
  });

  it('a value sent under the secret name never replaces the secret in the file', async () => {
    await writeAppEnv({ [PLAY_BACKGROUND_SECRET]: SECRET });
    const { services } = makeServices('stopped');

    await caller(services).set({
      slug: SLUG,
      actorUserId: ACTOR_USER_ID,
      values: { [PLAY_BACKGROUND_SECRET]: 'forged-by-the-form' },
    });

    const written = await readAppEnv();
    expect(written).toContain(`${PLAY_BACKGROUND_SECRET}=${SECRET}`);
    expect(written).not.toContain('forged-by-the-form');
  });

  it('an app without a secret gets none from the form either', async () => {
    await writeAppEnv({ PORT: '3300' });
    const { services } = makeServices('stopped');

    await caller(services).set({
      slug: SLUG,
      actorUserId: ACTOR_USER_ID,
      values: { PORT: '3301', [PLAY_BACKGROUND_SECRET]: 'forged-by-the-form' },
    });

    const written = await readAppEnv();
    expect(written).toContain('PORT=3301');
    expect(written).not.toContain(PLAY_BACKGROUND_SECRET);
  });
});

describe('apps.env — managed container database credentials (RULE-vad-02)', () => {
  const databaseUrl = 'postgresql://app:fixture-password@db:5432/notes';

  it('omits the app credential and preserves the original connection when saving other settings', async () => {
    await writeAppEnv({ PORT: '3300', DATABASE_URL: databaseUrl });
    const { services, audit } = makeServices('stopped', { kind: 'container' });
    const env = caller(services);
    const view = await env.get({ slug: SLUG });
    expect(view.fields.map(({ key }) => key)).toEqual(['PORT']);
    expect(JSON.stringify(view)).not.toContain('fixture-password');
    const submissions: Record<string, string>[] = [{ PORT: '3301' }, { PORT: '3301', DATABASE_URL: 'submitted-by-form' }];
    for (const values of submissions) {
      await env.set({ slug: SLUG, actorUserId: ACTOR_USER_ID, values });
      expect(await readAppEnv()).toContain(databaseUrl);
    }
    expect(await readAppEnv()).toContain('PORT=3301');
    expect(audit.log.mock.calls[1]![0].metadata.keys).toEqual(['PORT']);
  });

  it('rejects overwriting the file if the managed connection is missing', async () => {
    await writeAppEnv({ PORT: '3300' });
    const { services } = makeServices('stopped', { kind: 'container' });
    await expect(caller(services).set({ slug: SLUG, actorUserId: ACTOR_USER_ID, values: { PORT: '3301' } }))
      .rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    expect(await readAppEnv()).toBe('PORT=3300\n');
  });

  it('retains ordinary editing for a user-provided connection string', async () => {
    await writeAppEnv({ DATABASE_URL: databaseUrl });
    const { services } = makeServices('stopped');
    const env = caller(services);
    expect((await env.get({ slug: SLUG })).fields[0]?.value).toBe(databaseUrl);
    await env.set({ slug: SLUG, actorUserId: ACTOR_USER_ID, values: { DATABASE_URL: 'user-connection' } });
    expect(await readAppEnv()).toContain('DATABASE_URL=user-connection');
  });
});
