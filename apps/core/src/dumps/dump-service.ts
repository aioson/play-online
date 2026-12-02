import { existsSync } from 'node:fs';
import { chmod, mkdir, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';

import type { PrismaClient } from '@prisma/client';

import type { AuditLogger } from '../audit/logger.js';
import { runRedisDump, type RedisDumpSource } from './redis-dump.js';
import { DumpError, dumpExtension, runSqlDump, type DumpSource, type SpawnLike } from './sql-dump.js';

// bancos-gerenciados (CAP-bgr-dump, RULE-bgr-08, AC-bgr-17, AC-bgr-18) — the
// dumps the Play keeps. Every one lands in `<root>/dumps` (mode 0700, owned by
// the service user), as `<target>-<YYYYMMDD-HHMMSS>Z<ext>` with mode 0600,
// gets a `database_dumps` row and an audit line, and lives 7 days: the
// `dumps_retention` task deletes the file and marks the row. A dump for "Baixar
// dump" (`reason = 'download'`) is downloadable for 15 minutes through
// `GET /dumps/:id`; the others are the safety copy before a removal, never
// served. A failed dump writes nothing, and the caller removes nothing (BR-bgr-15).

export const DUMP_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const DOWNLOAD_WINDOW_MS = 15 * 60 * 1000;

export type DumpReason = 'download' | 'drop_database' | 'uninstall_app' | 'flush_redis' | 'uninstall_server' | 'manual' | 'before_restore';

export interface DumpRecord {
  id: string;
  file: string;
  path: string;
  bytes: number;
}

export interface DumpDatabaseInput {
  source: DumpSource;
  serverKey: string;
  /** Where the database comes from, for the audit of a download (`play_server`, `container`, …). */
  origin?: string;
  appId?: bigint | null;
  appSlug?: string | null;
  reason: DumpReason;
  actorUserId: string;
}

export interface DumpServiceDeps {
  prisma: Pick<PrismaClient, 'databaseDump' | 'app'>;
  audit: AuditLogger;
  /** `<root>/dumps`. */
  dir: string;
  now?: () => Date;
  /** Test seam for the dump tool. */
  spawn?: SpawnLike;
  /** Test seam for the Redis dump. */
  redisDump?: typeof runRedisDump;
}

export class DumpService {
  private readonly now: () => Date;

  constructor(private readonly deps: DumpServiceDeps) {
    this.now = deps.now ?? (() => new Date());
  }

  get dir(): string {
    return this.deps.dir;
  }

  /** Dumps one database. Throws `DumpError` with the cause; nothing is recorded then. */
  async dumpDatabase(input: DumpDatabaseInput): Promise<DumpRecord> {
    const target = input.source.database;
    await this.ensureDir();
    const file = this.freeName(target, dumpExtension(input.source.engine));
    const path = join(this.deps.dir, file);
    let bytes: number;
    try {
      ({ bytes } = await runSqlDump(input.source, path, { scratchDir: this.deps.dir, ...(this.deps.spawn ? { spawn: this.deps.spawn } : {}) }));
    } catch (err) {
      const cause = err instanceof DumpError ? err.dumpCause : 'failed';
      this.auditDump(input, 'fail', { cause }, `dump failed: ${cause}`);
      throw err;
    }
    const row = await this.deps.prisma.databaseDump.create({
      data: {
        serverKey: input.serverKey,
        targetKind: 'database',
        target,
        appSlug: input.appSlug ?? null,
        reason: input.reason,
        fileName: file,
        sizeBytes: BigInt(bytes),
        createdBy: input.actorUserId,
      },
      select: { id: true },
    }).catch(async (error: unknown) => {
      await rm(path, { force: true });
      throw error;
    });
    this.auditDump(input, 'success', { file, bytes });
    return { id: row.id.toString(), file, path, bytes };
  }

  /**
   * The keys of a Redis instance (`match: '*'`) or of one app's prefix, as
   * JSONL restorable by RESTORE, before they are deleted. Throws `DumpError`.
   */
  async dumpRedis(input: {
    source: RedisDumpSource;
    serverKey: string;
    target: string;
    targetKind: 'redis_server' | 'redis_prefix';
    appSlug?: string | null;
    reason: DumpReason;
    actorUserId: string;
  }): Promise<DumpRecord> {
    await this.ensureDir();
    const file = this.freeName(input.target, '.jsonl');
    const path = join(this.deps.dir, file);
    const audit = (result: 'success' | 'fail', extra: Record<string, unknown>, errorMessage?: string) =>
      this.deps.audit.log({
        appSlug: input.appSlug ?? '__server__',
        action: 'db_dump_create',
        actorUserId: input.actorUserId,
        result,
        ...(errorMessage ? { errorMessage } : {}),
        metadata: { server: input.serverKey, target: input.target, kind: input.targetKind, reason: input.reason, ...extra },
      });
    let bytes: number;
    let keys: number;
    try {
      ({ bytes, keys } = await (this.deps.redisDump ?? runRedisDump)(input.source, path));
    } catch (err) {
      await rm(path, { force: true });
      const cause = err instanceof DumpError ? err.dumpCause : 'failed';
      audit('fail', { cause }, `dump failed: ${cause}`);
      throw err instanceof DumpError ? err : new DumpError('failed', err instanceof Error ? err.message : String(err));
    }
    const row = await this.deps.prisma.databaseDump.create({
      data: { serverKey: input.serverKey, targetKind: input.targetKind, target: input.target, appSlug: input.appSlug ?? null, reason: input.reason, fileName: file, sizeBytes: BigInt(bytes), createdBy: input.actorUserId },
      select: { id: true },
    });
    audit('success', { file, bytes, keys });
    return { id: row.id.toString(), file, path, bytes };
  }

  /** The dump of a "Baixar dump" still inside its 15 minutes, or `null`. */
  async downloadable(id: string): Promise<{ path: string; file: string } | null> {
    if (!/^\d{1,19}$/.test(id)) return null;
    const row = await this.deps.prisma.databaseDump.findUnique({ where: { id: BigInt(id) } });
    if (!row || row.reason !== 'download' || row.removedAt) return null;
    if (this.now().getTime() - row.createdAt.getTime() > DOWNLOAD_WINDOW_MS) return null;
    const path = join(this.deps.dir, row.fileName);
    return existsSync(path) ? { path, file: row.fileName } : null;
  }

  async availableBytes() {
    await this.ensureDir();
    const disk = await statfs(this.dir);
    return disk.bavail * disk.bsize;
  }

  async listCopies(appId: bigint) {
    const rows = await this.deps.prisma.databaseDump.findMany({
      where: { serverKey: `app:${appId}`, targetKind: 'database', removedAt: null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true, createdAt: true, reason: true, fileName: true, sizeBytes: true },
    });
    return rows.map(row => ({ id: String(row.id), createdAt: row.createdAt.toISOString(), reason: row.reason, file: row.fileName, bytes: Number(row.sizeBytes) }));
  }

  /** An unscoped tunnel ID must still identify a retained copy of the current app installation. */
  async tunnelCopy(id: string) {
    if (!/^\d{1,19}$/.test(id) || BigInt(id) > 9223372036854775807n) return null;
    const row = await this.deps.prisma.databaseDump.findFirst({
      where: { id: BigInt(id), targetKind: 'database', removedAt: null, serverKey: { startsWith: 'app:' } },
      select: { fileName: true, serverKey: true, appSlug: true },
    });
    if (!row?.appSlug) return null;
    const app = await this.deps.prisma.app.findUnique({ where: { slug: row.appSlug }, select: { id: true } });
    if (!app || row.serverKey !== `app:${app.id}`) return null;
    return { file: row.fileName, path: join(this.dir, row.fileName), slug: row.appSlug };
  }

  async copyFile(appId: bigint, id: string) {
    if (!/^\d{1,19}$/.test(id)) return null;
    const row = await this.deps.prisma.databaseDump.findFirst({
      where: { id: BigInt(id), serverKey: `app:${appId}`, targetKind: 'database', removedAt: null }, select: { fileName: true },
    });
    return row ? { path: join(this.dir, row.fileName), file: row.fileName } : null;
  }

  /** The 7-day retention: deletes the files and marks their rows. */
  async prune(): Promise<{ removed: number }> {
    const cutoff = new Date(this.now().getTime() - DUMP_RETENTION_MS);
    const old = await this.deps.prisma.databaseDump.findMany({ where: { removedAt: null, createdAt: { lt: cutoff } }, select: { id: true, fileName: true } });
    for (const row of old) {
      await rm(join(this.deps.dir, row.fileName), { force: true });
      await this.deps.prisma.databaseDump.update({ where: { id: row.id }, data: { removedAt: this.now() } });
    }
    return { removed: old.length };
  }

  private auditDump(input: DumpDatabaseInput, result: 'success' | 'fail', extra: Record<string, unknown>, errorMessage?: string): void {
    const download = input.reason === 'download';
    this.deps.audit.log({
      appId: input.appId ?? null,
      appSlug: input.appSlug ?? '__server__',
      action: download ? 'db_export' : 'db_dump_create',
      actorUserId: input.actorUserId,
      result,
      ...(errorMessage ? { errorMessage } : {}),
      metadata: {
        database: input.source.database,
        server: input.serverKey,
        ...(input.origin ? { origin: input.origin } : {}),
        ...(download ? { format: 'dump' } : { reason: input.reason }),
        ...extra,
      },
    });
  }

  private async ensureDir(): Promise<void> {
    await mkdir(this.deps.dir, { recursive: true, mode: 0o700 });
    await chmod(this.deps.dir, 0o700).catch(() => undefined);
  }

  private freeName(target: string, ext: string): string {
    const stamp = this.now().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    let name = `${target}-${stamp}Z${ext}`;
    for (let n = 2; existsSync(join(this.deps.dir, name)); n++) name = `${target}-${stamp}Z-${n}${ext}`;
    return name;
  }
}
