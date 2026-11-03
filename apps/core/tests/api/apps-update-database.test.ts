// tRPC `apps.updateFromMarketplace` — banco-do-app (CAP-bda-migrate, BR-bda-12,
// AC-bda-14).
//
// "Atualizar" and "Reinstalar versão atual" keep the app's `DATABASE_URL` and
// migrate the same database; a version whose migrations need a database server,
// for an app without one, stops before the version is swapped and before any
// migration runs.
//
// The first block drives the procedure with the update stubbed (the model of
// `apps-update-entitlement.test.ts`); the second runs the real `LifecycleUpdate`
// behind it, with the production downloader and extractor, and records the
// environment the migrate received.

import { createHash } from 'node:crypto';
import http from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import * as tar from 'tar';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { AuditLogger, type AuditAdapter } from '../../src/audit/logger.js';
import type { AuditEvent } from '../../src/audit/types.js';
import { LocalSourceDownloader } from '../../src/cli/runners/local-source-downloader.js';
import { TarExtractor } from '../../src/cli/runners/tar-extractor.js';
import type { EnvWriter, ScriptRunner } from '../../src/lifecycle/ports.js';
import { LifecycleUpdate } from '../../src/lifecycle/update.js';
import type { Pm2ClientLike } from '../../src/pm2-wrapper/client.js';
import { Pm2AppWrapper } from '../../src/pm2-wrapper/wrapper.js';

const ACTOR_USER_ID = 'usr_owner';
const OWNER_BEARER = 'owner-bearer-do-dono';
const SLUG = 'db-probe';
const APP_DATABASE_URL = 'mysql://aioson_db_probe_1a2b3c4d:SenhaDoApp_0123456789@127.0.0.1:3306/aioson_app_db_probe';

const MYSQL_SCHEMA = `generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "mysql"
  url      = env("DATABASE_URL")
}

model Note {
  id   Int     @id @default(autoincrement())
  text String  @db.VarChar(280)
  done Boolean @default(false)
  @@map("notes")
}
`;

const SQLITE_SCHEMA = MYSQL_SCHEMA.replace('provider = "mysql"', 'provider = "sqlite"').replace(' @db.VarChar(280)', '');

let tempDir: string;
let installDir: string;

/** The published build: manifest, and the Prisma schema and migration when the version brings them. */
async function buildTarball(version: string, schema: string | null): Promise<Buffer> {
  const stageRoot = join(tempDir, `stage-${version}`);
  const contentDir = join(stageRoot, 'package');
  await mkdir(contentDir, { recursive: true });
  await writeFile(
    join(contentDir, 'manifest.json'),
    JSON.stringify({ slug: SLUG, name: 'DB Probe', version, manifest_schema_version: '2.0', targets: ['vps'] }),
    'utf8',
  );
  await writeFile(join(contentDir, 'server.mjs'), '// db-probe\n', 'utf8');
  if (schema) {
    await mkdir(join(contentDir, 'prisma', 'migrations', '20260911000002_note_done'), { recursive: true });
    await writeFile(join(contentDir, 'prisma', 'schema.prisma'), schema, 'utf8');
    await writeFile(
      join(contentDir, 'prisma', 'migrations', '20260911000002_note_done', 'migration.sql'),
      'ALTER TABLE `notes` ADD COLUMN `done` BOOLEAN NOT NULL DEFAULT false;\n',
      'utf8',
    );
  }
  const tarballPath = join(tempDir, `published-${version}.tgz`);
  await tar.create({ file: tarballPath, cwd: stageRoot, gzip: true }, ['package']);
  return readFile(tarballPath);
}

function serving(payload: Buffer) {
  return vi.fn(async () =>
    new Response(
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
    ),
  );
}

/** The installed app: its directory, a file of the current version and its `.env`. */
async function installApp(env: string): Promise<void> {
  await mkdir(installDir, { recursive: true });
  await writeFile(join(installDir, 'current-version.txt'), '0.1.0', 'utf8');
  await writeFile(join(installDir, '.env'), env, 'utf8');
}

function makeCtx(services: AppServices): Context {
  return { services, auth: { authenticated: true }, actor: { kind: 'panel', userId: ACTOR_USER_ID } };
}

function update(services: AppServices, version: string) {
  return appRouter.createCaller(makeCtx(services)).apps.updateFromMarketplace({
    slug: SLUG,
    version,
    actorUserId: ACTOR_USER_ID,
    ownerBearer: OWNER_BEARER,
  });
}

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'apps-update-db-'));
  installDir = join(tempDir, 'apps', SLUG);
  vi.stubEnv('AIOSON_COM_URL', 'https://aioson.test');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await rm(tempDir, { recursive: true, force: true });
});

describe('apps.updateFromMarketplace — a version that needs a database (BR-bda-12, AC-bda-14)', () => {
  function stubbedServices() {
    const updateCalls: Array<Record<string, unknown>> = [];
    const audit = { log: vi.fn(), logAwait: vi.fn(), flush: vi.fn() };
    const services = {
      prisma: {
        app: { findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => (where.slug === SLUG ? { id: 7n, installDir } : null)) },
      },
      installRoot: tempDir,
      update: {
        update: vi.fn(async (input: Record<string, unknown>) => {
          updateCalls.push(input);
          return { ok: true, slug: SLUG, fromVersion: '0.1.0', toVersion: '0.2.0' };
        }),
      },
      audit,
    } as unknown as AppServices;
    return { services, updateCalls, audit };
  }

  it('AC-bda-14: an app without a database stops before the version is swapped, and says to create the database first', async () => {
    await installApp('PORT=4120\nDB_PROBE_TITLE=Notas\n');
    vi.stubGlobal('fetch', serving(await buildTarball('0.2.0', MYSQL_SCHEMA)));
    const { services, updateCalls, audit } = stubbedServices();

    const result = await update(services, '0.2.0');

    expect(result).toEqual({ ok: false, reason: 'database_required', message: 'this version needs a database; create the app database first' });
    expect(updateCalls).toEqual([]);
    expect(await readFile(join(installDir, 'current-version.txt'), 'utf8')).toBe('0.1.0');
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'update', result: 'fail', appSlug: SLUG, metadata: { reason: 'database_required', attempted_to_version: '0.2.0' } }),
    );
  });

  it('AC-bda-14: an empty DATABASE_URL is no database either', async () => {
    await installApp('PORT=4120\nDATABASE_URL=\n');
    vi.stubGlobal('fetch', serving(await buildTarball('0.2.0', MYSQL_SCHEMA)));
    const { services, updateCalls } = stubbedServices();

    await expect(update(services, '0.2.0')).resolves.toMatchObject({ ok: false, reason: 'database_required' });
    expect(updateCalls).toEqual([]);
  });

  it('AC-bda-14: an app with its database goes on to the update with the same DATABASE_URL', async () => {
    await installApp(`PORT=4120\nDATABASE_URL=${APP_DATABASE_URL}\nDB_PROBE_TITLE=Notas\n`);
    vi.stubGlobal('fetch', serving(await buildTarball('0.2.0', MYSQL_SCHEMA)));
    const { services, updateCalls } = stubbedServices();

    await expect(update(services, '0.2.0')).resolves.toMatchObject({ ok: true, toVersion: '0.2.0' });
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]!.env).toEqual({ PORT: '4120', DATABASE_URL: APP_DATABASE_URL, DB_PROBE_TITLE: 'Notas' });
  });

  it.each([
    ['a version without a Prisma schema', null],
    ['a SQLite version', SQLITE_SCHEMA],
  ])('%s updates an app without a database as before', async (_label, schema) => {
    await installApp('PORT=4120\n');
    vi.stubGlobal('fetch', serving(await buildTarball('0.2.0', schema)));
    const { services, updateCalls } = stubbedServices();

    await expect(update(services, '0.2.0')).resolves.toMatchObject({ ok: true });
    expect(updateCalls).toHaveLength(1);
  });
});

// The real pipeline behind the procedure: what the migrate of the new version
// receives, and what the `.env` and the process keep.
describe('apps.updateFromMarketplace — the update pipeline migrates the app database (AC-bda-14, AC-bda-08)', () => {
  const servers: http.Server[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
  });

  /** The app's port answering, so the new version counts as started. */
  function listening(): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = http.createServer((_req, res) => {
        res.writeHead(200);
        res.end();
      });
      server.once('error', reject);
      server.listen({ host: '127.0.0.1', port: 0 }, () => {
        servers.push(server);
        const address = server.address();
        resolve(typeof address === 'object' && address ? address.port : 0);
      });
    });
  }

  class CapturingAudit implements AuditAdapter {
    events: AuditEvent[] = [];
    async write(event: AuditEvent): Promise<void> {
      this.events.push(event);
    }
    async deleteOlderThan(): Promise<number> {
      return 0;
    }
  }

  async function realPipeline(fromVersion: string) {
    const port = await listening();
    const row = { id: 7n, slug: SLUG, version: fromVersion, installDir, status: 'running' };
    const prisma = {
      app: {
        findUnique: vi.fn(async ({ where }: { where: { slug: string } }) =>
          where.slug === SLUG ? { id: row.id, version: row.version, installDir: row.installDir, ports: [{ port }] } : null,
        ),
        update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(row, data)),
      },
    };
    const migrateCalls: Array<{ cwd: string; env: Record<string, string> | undefined }> = [];
    const scripts: ScriptRunner = {
      run: vi.fn(async (input) => {
        if (input.args.join(' ') === 'prisma migrate deploy') migrateCalls.push({ cwd: input.cwd, env: input.env });
        return { exitCode: 0, stdout: 'Applying migration `20260911000002_note_done`\n', stderr: '', durationMs: 1 };
      }),
      hasPackageJson: vi.fn(async () => false),
      hasNpmScript: vi.fn(async () => false),
      hasPrismaSchema: vi.fn(async (cwd: string) => existsSync(join(cwd, 'prisma', 'schema.prisma'))),
    };
    const written: Array<{ path: string; values: Record<string, string> }> = [];
    const envWriter: EnvWriter = { write: vi.fn(async (input) => void written.push(input)) };
    const pm2Client: Pm2ClientLike = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn(),
      startEcosystem: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
      restart: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
      describe: vi.fn().mockResolvedValue(null),
      list: vi.fn().mockResolvedValue([]),
      dump: vi.fn().mockResolvedValue(undefined),
    };
    const adapter = new CapturingAudit();
    const audit = new AuditLogger({ adapter });
    const lifecycle = new LifecycleUpdate({
      prisma: prisma as unknown as ConstructorParameters<typeof LifecycleUpdate>[0]['prisma'],
      pm2: new Pm2AppWrapper({ client: pm2Client }),
      audit,
      downloader: new LocalSourceDownloader(),
      extractor: new TarExtractor(),
      scripts,
      envWriter,
    });
    const services = { prisma, installRoot: tempDir, update: lifecycle, audit } as unknown as AppServices;
    return { services, row, migrateCalls, written, pm2Client, scripts };
  }

  it.each([
    ['"Atualizar" to a version with a new migration', '0.1.0', '0.2.0'],
    ['"Reinstalar versão atual"', '0.2.0', '0.2.0'],
  ])('AC-bda-14: %s migrates the same database and keeps the DATABASE_URL', async (_label, fromVersion, toVersion) => {
    await installApp(`PORT=4120\nDATABASE_URL=${APP_DATABASE_URL}\nDB_PROBE_TITLE=Notas\n`);
    vi.stubGlobal('fetch', serving(await buildTarball(toVersion, MYSQL_SCHEMA)));
    const { services, row, migrateCalls, written, pm2Client } = await realPipeline(fromVersion);

    const result = await update(services, toVersion);

    expect(result).toMatchObject({ ok: true, fromVersion, toVersion });
    expect(row.version).toBe(toVersion);
    // AC-bda-08: the migrate of the new build runs against the app's database —
    // the URL the app already had, the only DATABASE_URL in its environment.
    expect(migrateCalls).toEqual([{ cwd: installDir, env: expect.objectContaining({ DATABASE_URL: APP_DATABASE_URL }) }]);
    expect(existsSync(join(installDir, 'prisma', 'migrations', '20260911000002_note_done', 'migration.sql'))).toBe(true);
    expect(written).toEqual([{ path: join(installDir, '.env'), values: { PORT: '4120', DATABASE_URL: APP_DATABASE_URL, DB_PROBE_TITLE: 'Notas' } }]);
    expect(pm2Client.startEcosystem).toHaveBeenCalledOnce();
  });

  it('AC-bda-14: without a database, nothing is swapped and no migration runs', async () => {
    await installApp('PORT=4120\n');
    vi.stubGlobal('fetch', serving(await buildTarball('0.2.0', MYSQL_SCHEMA)));
    const { services, row, migrateCalls, written, pm2Client, scripts } = await realPipeline('0.1.0');

    await expect(update(services, '0.2.0')).resolves.toMatchObject({ ok: false, reason: 'database_required' });

    expect(row.version).toBe('0.1.0');
    expect(migrateCalls).toEqual([]);
    expect(scripts.run).not.toHaveBeenCalled();
    expect(written).toEqual([]);
    expect(pm2Client.stop).not.toHaveBeenCalled();
    expect(await readFile(join(installDir, 'current-version.txt'), 'utf8')).toBe('0.1.0');
    expect(existsSync(`${installDir}.backup`)).toBe(false);
  });
});
