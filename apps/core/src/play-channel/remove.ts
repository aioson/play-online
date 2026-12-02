import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';

import type { PrismaClient } from '@prisma/client';
import type { PlayErrorCode } from '@aioson-play-online/shared';

import { removeContainerWorkbenchCredential } from '../app-database/container-workbench-users.js';
import type { AuditLogger } from '../audit/index.js';
import { appResourceNames, isNoSuchObject } from '../docker/app-engine.js';
import { APP_WORK_DIR, appDataMounts, type AppDataRecord } from '../docker/data-volumes.js';
import { DockerCommandError } from '../docker/client.js';
import { ImageLock } from '../docker/image-lock.js';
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
  revokeBackgroundRoute?: (slug: string) => Promise<void>;
}

export interface RemoveResult {
  backup_path: string | null;
}

export class AppRemoval {
  constructor(private readonly deps: RemoveDeps) {}

  get backupRoot(): string {
    return join(this.deps.stateDir, 'backups');
  }

  async remove(id: string, actorUserId: string, options: { panel?: boolean } = {}): Promise<RemoveResult> {
    let op;
    try {
      op = await this.deps.operations.begin({ kind: 'remove', appId: id, steps: [{ id: 'backup', name: 'Copiando os dados' }, { id: 'remove', name: 'Tirando o app da VPS' }] });
    } catch (err) {
      if (err instanceof OperationBusyError && !options.panel) throw new PlayChannelRefusal('operation_busy', err.message);
      if (isDiskFull(err)) throw new PlayChannelRefusal('disk_low', 'there is no disk space to begin the backup', 507);
      throw err;
    }
    let folder: string | undefined;
    let backupPath: string | null = null;
    let prepared = false;
    let appId: bigint | null = null;
    try {
      const app = await this.deps.prisma.app.findUnique({
        where: { slug: id },
        select: {
          id: true,
          slug: true,
          manifestSnapshot: true,
          appDatabase: { select: { engine: true, databaseName: true, kind: true } },
          appRedis: { select: { kind: true } },
          domains: { where: { removedAt: null }, select: { hostname: true } },
        },
      });
      if (!app) throw new AppNotFoundError(id);
      appId = app.id;
      const names = appResourceNames(app.slug);
      const data = await readAppData(this.deps.stateDir, app.slug);
      const state = join(this.deps.stateDir, 'apps', app.slug);
      const receipt = join(state, 'removal-backup.json');
      await this.deps.operations.step(op.id, 'backup', 'running');
      const saved = await readFile(receipt, 'utf8').catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT') throw err;
        return null;
      });
      if (saved !== null) {
        backupPath = (JSON.parse(saved) as RemoveResult).backup_path;
        if (backupPath !== null) await stat(backupPath);
      } else {
        const files: string[] = [];
        const database = app.appDatabase?.kind === 'external' ? null : app.appDatabase;
        const redis = app.appRedis?.kind === 'external' ? null : app.appRedis;
        if (database || redis || data.sqlite) {
          await mkdir(this.backupRoot, { recursive: true, mode: 0o700 });
          folder = await mkdtemp(join(this.backupRoot, `.pending-${app.slug}-`));
          if (database) files.push(await this.dumpDatabase(names.database, database, folder));
          if (redis) files.push(await this.copyRedis(names.redis, folder));
          if (data.sqlite) {
            const file = await this.copySqlite(app.slug, data, data.sqlite, folder);
            if (file) files.push(file);
          }
        }
        if (folder && files.length) {
          const snapshot = app.manifestSnapshot as { name?: unknown } | null;
          const label = typeof snapshot?.name === 'string' ? snapshot.name : app.slug;
          await writeFile(join(folder, 'copy.json'), JSON.stringify({ slug: app.slug, label,
            createdAt: new Date().toISOString(), files: files.map(file => basename(file)) }), { mode: 0o600, flush: true });
          const published = join(this.backupRoot, basename(folder).slice('.pending-'.length));
          await rename(folder, published);
          folder = published;
          backupPath = files.length === 1 ? join(folder, basename(files[0]!)) : folder;
        } else {
          if (folder) await rm(folder, { recursive: true, force: true });
          backupPath = null;
        }
        await mkdir(state, { recursive: true });
        const temporary = `${receipt}.${op.id}.tmp`;
        try {
          await writeFile(temporary, JSON.stringify({ backup_path: backupPath }), { mode: 0o600, flush: true });
          await rename(temporary, receipt);
        } finally {
          await rm(temporary, { force: true }).catch(() => undefined);
        }
      }
      prepared = true;
      await this.deps.operations.step(op.id, 'backup', 'done');

      await this.deps.operations.step(op.id, 'remove', 'running');
      await this.deps.revokeBackgroundRoute?.(app.slug);
      const containers = await this.ownedResources(['ps', '--all', '--quiet'], app.slug);
      for (const container of containers) await this.quiet(['rm', '--force', '--volumes', container]);
      const volumes = await this.ownedResources(['volume', 'ls', '--quiet'], app.slug);
      // Before data volumes were labelled, their names were derived from the
      // persisted folder order. Only include names from that app's metadata.
      const legacy = new Set(data.legacyFolders ?? data.folders);
      for (const mount of appDataMounts(app.slug, data)) {
        if (legacy.has(mount.target.slice(APP_WORK_DIR.length + 1))) volumes.push(mount.name);
      }
      for (const volume of new Set(volumes)) await this.quiet(['volume', 'rm', '--force', volume]);
      await this.quiet(['network', 'rm', names.network]);
      const images = await this.ownedResources(['image', 'ls', '--quiet'], app.slug);
      if (images.length > 0) await this.quiet(['image', 'rm', '--force', ...new Set(images)]);
      for (const domain of app.domains) await this.deps.unbindDomain?.(app.slug, domain.hostname);
      await rm(join(this.deps.installRoot, 'apps', app.slug), { recursive: true, force: true });
      await this.deps.prisma.$transaction([
        removeContainerWorkbenchCredential(this.deps.prisma, app.id),
        this.deps.prisma.app.delete({ where: { id: app.id } }),
      ]);
      await rm(state, { recursive: true, force: true }).catch(() => undefined);
    } catch (err) {
      if (!prepared && folder) await rm(folder, { recursive: true, force: true }).catch(() => undefined);
      const code: PlayErrorCode = err instanceof AppNotFoundError ? 'app_not_found' : !prepared && isDiskFull(err) ? 'disk_low' : 'unknown';
      const detail = prepared ? 'app cleanup failed after the backup was saved' : 'the copy of the app data failed before removal';
      await this.deps.operations.fail(op.id, code, detail, prepared ? { backup_path: backupPath } : null).catch(() => undefined);
      if (err instanceof AppNotFoundError) throw err;
      this.deps.audit.log({ appId, appSlug: id, action: 'uninstall', actorUserId, result: 'fail', errorMessage: detail, metadata: { engine: 'docker', reason: code } });
      throw new PlayChannelRefusal(code, detail, code === 'disk_low' ? 507 : 500);
    }

    await this.deps.operations.step(op.id, 'remove', 'done');
    this.deps.audit.log({ appId: null, appSlug: id, action: 'uninstall', actorUserId, result: 'success', metadata: { engine: 'docker', backup_path: backupPath } });
    await this.deps.operations.succeed(op.id, { backup_path: backupPath });
    return { backup_path: backupPath };
  }

  private async dumpDatabase(container: string, db: { engine: string; databaseName: string }, folder: string): Promise<string> {
    const file = join(folder, 'database.sql');
    const args = db.engine === 'mysql'
      ? ['exec', container, 'sh', '-c', 'MYSQL_PWD="$MYSQL_PASSWORD" exec mysqldump --single-transaction --no-tablespaces -u"$MYSQL_USER" "$MYSQL_DATABASE"']
      : ['exec', container, 'sh', '-c', 'exec pg_dump --no-owner -U "$POSTGRES_USER" "$POSTGRES_DB"'];
    await this.toFile(args, file);
    return file;
  }

  private async copyRedis(container: string, folder: string): Promise<string> {
    const file = join(folder, 'redis.rdb');
    const saved = await this.deps.docker.run(['exec', container, 'sh', '-c', 'REDISCLI_AUTH="$REDIS_PASSWORD" exec redis-cli SAVE'], { timeoutMs: 120_000 });
    if (saved.stdout.trim() !== 'OK') throw new Error(`Redis did not save its snapshot: ${saved.stdout.trim()}`);
    await this.toFile(['exec', container, 'cat', '/data/dump.rdb'], file);
    return file;
  }

  private async copySqlite(slug: string, data: AppDataRecord, path: string, folder: string): Promise<string | null> {
    const absolute = `${APP_WORK_DIR}/${path}`;
    const mount = appDataMounts(slug, data)
      .filter(({ target }) => absolute.startsWith(`${target}/`))
      .sort((a, b) => b.target.length - a.target.length)[0];
    if (!mount) throw new Error('no volume contains the SQLite file');
    await this.deps.docker.run(['volume', 'inspect', mount.name]);
    const { container } = appResourceNames(slug);
    const state = await this.deps.docker.run(['inspect', '--format', '{{.State.Status}}', container])
      .catch((err: unknown) => {
        if (!isNoSuchObject(err)) throw err;
        return { stdout: '' };
      });
    const pause = state.stdout.trim() === 'running';
    const file = join(folder, 'sqlite.tar');
    const relative = absolute.slice(mount.target.length + 1);
    if (pause) await this.deps.docker.run(['pause', container]);
    try {
      await this.toFile([
        'run', '--rm', '--network', 'none', '--read-only', '--security-opt', 'no-new-privileges:true',
        '--mount', `type=volume,source=${mount.name},target=/data,readonly,volume-nocopy`,
        '--entrypoint', 'sh', ImageLock.load().resolve('node', '22'), '-c',
        'cd /data || exit 1; db="$1"; [ -f "$db" ] || exit 44; set -- "$db"; for suffix in -wal -journal; do if [ -f "$db$suffix" ]; then set -- "$@" "$db$suffix"; fi; done; exec tar -cf - -- "$@"',
        'backup', relative,
      ], file);
      return file;
    } catch (err) {
      if (!(err instanceof DockerCommandError) || err.exitCode !== 44) throw err;
      await rm(file, { force: true });
      return null;
    } finally {
      if (pause) await this.deps.docker.run(['unpause', container]);
    }
  }

  private async toFile(args: string[], file: string): Promise<void> {
    if (!this.deps.docker.runToFile) throw new Error('this docker client cannot copy data to a file');
    const copy = await this.deps.docker.runToFile(args, file, { timeoutMs: 15 * 60_000 });
    if (copy.bytes === 0) throw new Error('the backup file is empty');
  }

  private async ownedResources(args: string[], slug: string): Promise<string[]> {
    const { stdout } = await this.deps.docker.run([...args, '--filter', `label=aioson.app=${slug}`]);
    return stdout.trim().split(/\s+/).filter(Boolean);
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
