import { mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';
import type { PlayErrorCode } from '@aioson-play-online/shared';

import type { AuditLogger } from '../audit/index.js';
import { appResourceNames, isNoSuchObject } from '../docker/app-engine.js';
import type { DockerCommandRunner } from '../docker/types.js';
import { OperationBusyError, type OperationStore } from '../operations/operation-store.js';
import { AppNotFoundError, readAppData } from './apps-view.js';
import { PlayChannelRefusal } from './publish.js';

// play-desktop-vps-bridge (CAP-pdvb-app-removal, AC-pdvb-26, BR-pdvb-25,
// RULE-bgr-08) — "Tirar da VPS". The app's data is copied first: its
// PostgreSQL or MySQL by dump, its Redis by its snapshot, its SQLite file as
// it is. Only when every copy is on disk do the containers, the network, the
// volumes, the routes and the record go; the audit keeps the app's rows with
// `app_id = NULL`. A copy that fails deletes nothing, and answers `disk_low`
// when the disk is what ran out.

export interface RemoveDeps {
  prisma: PrismaClient;
  docker: DockerCommandRunner;
  audit: AuditLogger;
  operations: OperationStore;
  stateDir: string;
  installRoot: string;
  /** The routes of the app's addresses (`CaddyProxy.unbind`), when the core has the proxy. */
  unbindDomain?: (slug: string, hostname: string) => Promise<void>;
  now?: () => Date;
}

export interface RemoveResult {
  backup_path: string | null;
}

export class AppRemoval {
  constructor(private readonly deps: RemoveDeps) {}

  async remove(id: string, actorUserId: string): Promise<RemoveResult> {
    const app = await this.deps.prisma.app.findUnique({
      where: { slug: id },
      select: {
        id: true,
        slug: true,
        appDatabase: { select: { engine: true, databaseName: true, username: true } },
        appRedis: { select: { id: true } },
        domains: { where: { removedAt: null }, select: { hostname: true } },
      },
    });
    if (!app) throw new AppNotFoundError(id);

    let op;
    try {
      op = await this.deps.operations.begin({ kind: 'remove', appId: app.slug, steps: [{ id: 'backup', name: 'Copiando os dados' }, { id: 'remove', name: 'Tirando o app da VPS' }] });
    } catch (err) {
      if (err instanceof OperationBusyError) throw new PlayChannelRefusal('operation_busy', err.message);
      throw err;
    }
    const names = appResourceNames(app.slug);
    const stamp = (this.deps.now?.() ?? new Date()).toISOString().replace(/[:.]/g, '-');
    const folder = join(this.deps.stateDir, 'backups', `${app.slug}-${stamp}`);
    const files: string[] = [];
    try {
      await this.deps.operations.step(op.id, 'backup', 'running');
      const data = await readAppData(this.deps.stateDir, app.slug);
      const copies: Array<() => Promise<string>> = [];
      if (app.appDatabase) copies.push(() => this.dumpDatabase(names.database, app.appDatabase!, folder));
      if (app.appRedis) copies.push(() => this.copyRedis(names.redis, folder));
      if (data.sqlite) copies.push(() => this.copySqlite(names.container, data.sqlite!, folder));
      if (copies.length > 0) await mkdir(folder, { recursive: true, mode: 0o700 });
      for (const copy of copies) files.push(await copy());
      await this.deps.operations.step(op.id, 'backup', 'done');
    } catch (err) {
      // BR-pdvb-25: nothing is deleted, and the copies made so far go too.
      await rm(folder, { recursive: true, force: true }).catch(() => undefined);
      const code: PlayErrorCode = isDiskFull(err) ? 'disk_low' : 'unknown';
      const detail = `the copy of the app's data failed; nothing was deleted: ${err instanceof Error ? err.message.slice(0, 500) : String(err)}`;
      await this.deps.operations.fail(op.id, code, detail);
      this.deps.audit.log({ appId: app.id, appSlug: app.slug, action: 'uninstall', actorUserId, result: 'fail', errorMessage: detail, metadata: { engine: 'docker', reason: code } });
      throw new PlayChannelRefusal(code, detail, code === 'disk_low' ? 507 : 500);
    }

    await this.deps.operations.step(op.id, 'remove', 'running');
    for (const domain of app.domains) await this.deps.unbindDomain?.(app.slug, domain.hostname).catch(() => undefined);
    for (const container of [names.container, names.database, names.redis]) await this.quiet(['rm', '--force', '--volumes', container]);
    const volumes = (await this.deps.docker.run(['volume', 'ls', '--quiet', '--filter', `label=aioson.app=${app.slug}`]).catch(() => ({ stdout: '' }))).stdout
      .split('\n').map((line) => line.trim()).filter(Boolean);
    for (const volume of new Set([...volumes, names.dataVolume, names.databaseVolume, names.redisVolume])) await this.quiet(['volume', 'rm', '--force', volume]);
    await this.quiet(['network', 'rm', names.network]);
    const images = (await this.deps.docker.run(['image', 'ls', '--quiet', '--filter', `label=aioson.app=${app.slug}`]).catch(() => ({ stdout: '' }))).stdout
      .split('\n').map((line) => line.trim()).filter(Boolean);
    if (images.length > 0) await this.quiet(['image', 'rm', '--force', ...new Set(images)]);
    await rm(join(this.deps.installRoot, 'apps', app.slug), { recursive: true, force: true }).catch(() => undefined);
    await rm(join(this.deps.stateDir, 'apps', app.slug), { recursive: true, force: true }).catch(() => undefined);
    // CASCADE takes ports, runtime, domains, database and Redis rows; the audit keeps `app_id = NULL`.
    await this.deps.prisma.app.delete({ where: { id: app.id } });

    const backupPath = files.length === 0 ? null : files.length === 1 ? files[0]! : folder;
    this.deps.audit.log({ appId: null, appSlug: app.slug, action: 'uninstall', actorUserId, result: 'success', metadata: { engine: 'docker', backup_path: backupPath, copies: files.length } });
    await this.deps.operations.succeed(op.id, { backup_path: backupPath });
    return { backup_path: backupPath };
  }

  private async dumpDatabase(container: string, db: { engine: string; databaseName: string; username: string }, folder: string): Promise<string> {
    const file = join(folder, `${db.databaseName}.sql`);
    const args = db.engine === 'mysql'
      ? ['exec', container, 'sh', '-c', `exec mysqldump --single-transaction --no-tablespaces -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE"`]
      : ['exec', container, 'sh', '-c', 'exec pg_dump --no-owner -U "$POSTGRES_USER" "$POSTGRES_DB"'];
    await this.toFile(args, file);
    await this.notEmpty(file);
    return file;
  }

  private async copyRedis(container: string, folder: string): Promise<string> {
    const file = join(folder, 'redis.rdb');
    await this.deps.docker.run(['exec', container, 'sh', '-c', 'redis-cli -a "$REDIS_PASSWORD" --no-auth-warning SAVE >/dev/null'], { timeoutMs: 120_000 });
    await this.toFile(['exec', container, 'cat', '/data/dump.rdb'], file);
    return file;
  }

  private async copySqlite(container: string, path: string, folder: string): Promise<string> {
    const file = join(folder, path.split('/').at(-1) ?? 'app.db');
    await this.toFile(['exec', container, 'cat', `/app/${path}`], file);
    return file;
  }

  private async toFile(args: string[], file: string): Promise<void> {
    if (!this.deps.docker.runToFile) throw new Error('this docker client cannot copy data to a file');
    await this.deps.docker.runToFile(args, file, { timeoutMs: 15 * 60_000 });
  }

  private async notEmpty(file: string): Promise<void> {
    if ((await stat(file)).size === 0) throw new Error(`the dump ${file} came out empty`);
  }

  private async quiet(args: string[]): Promise<void> {
    try {
      await this.deps.docker.run(args, { timeoutMs: 60_000 });
    } catch (err) {
      if (!isNoSuchObject(err)) throw err;
    }
  }
}

function isDiskFull(err: unknown): boolean {
  const text = err instanceof Error ? `${(err as NodeJS.ErrnoException).code ?? ''} ${err.message}` : String(err);
  return /ENOSPC|No space left on device/i.test(text);
}
