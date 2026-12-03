import type { PrismaClient } from '@prisma/client';
import { appResourceNames } from '../docker/app-engine.js';
import type { DumpRecord, DumpService } from '../dumps/dump-service.js';
import { DownloadGrants } from '../dumps/download-grants.js';
import { DumpError } from '../dumps/sql-dump.js';
import type { HostMetricsReader } from '../maintenance/metrics-history.js';
import { OperationBusyError, type OperationKind, type OperationStore } from '../operations/operation-store.js';
import { readContainerLogin } from './app-credential.js';
import type { ContainerDatabase, ContainerDatabaseRef } from './container-database.js';

const MB = 1024 * 1024;
// Ubuntu 24.04 bench, two series of three runs per engine: peaks of 8716 KiB
// for pg_dump and 9700 KiB for mysqldump. Allow 32 MiB including streaming and compression.
export const COPY_MEMORY_MB = 32;
export type CopyDatabaseRef = ContainerDatabaseRef & { installDir: string };
type Refusal = { reason: 'disk_low'; needed: number; available: number }
  | { reason: 'operation_busy'; operation: OperationKind } | { reason: 'memory_low' } | { reason: 'database_unavailable'; state?: 'stopped' | 'unreachable' };

export class CopyRefused extends Error {
  constructor(readonly refusal: Refusal) { super(refusal.reason); }
}

export class ContainerCopies {
  constructor(
    private readonly prisma: Pick<PrismaClient, 'appDatabase'>,
    private readonly databases: Pick<ContainerDatabase, 'metadata'>,
    private readonly dumps: DumpService,
    private readonly operations: OperationStore,
    private readonly host: HostMetricsReader,
    readonly grants: DownloadGrants,
  ) {}

  async ref(slug: string): Promise<CopyDatabaseRef> {
    const row = await this.prisma.appDatabase.findFirst({
      where: { kind: 'container', app: { slug } }, select: { engine: true, appId: true, username: true, adminUsername: true,
        databaseName: true, app: { select: { installDir: true } } },
    });
    if (!row || (row.engine !== 'postgresql' && row.engine !== 'mysql')) throw new CopyRefused({ reason: 'database_unavailable' });
    return { ...row, engine: row.engine, installDir: row.app.installDir, slug };
  }

  async target(ref: CopyDatabaseRef) {
    const login = await readContainerLogin(ref);
    return { serverKey: `app:${ref.appId}`, origin: 'app_container', source: { via: 'docker' as const,
      containerRef: appResourceNames(ref.slug).database, engine: ref.engine,
      database: ref.databaseName, user: login.user, password: login.password } };
  }

  async prepare(ref: CopyDatabaseRef) {
    const [database, metrics, available] = await Promise.all([this.databases.metadata(ref), this.host.read(), this.dumps.availableBytes()]);
    if (database.state !== 'running' || database.sizeBytes === null) throw new CopyRefused({ reason: 'database_unavailable', state: database.state === 'stopped' ? 'stopped' : 'unreachable' });
    const needed = Math.max(MB, Math.ceil(database.sizeBytes * 1.25));
    if (available < needed) throw new CopyRefused({ reason: 'disk_low', needed, available });
    if (metrics.memory.totalMb - metrics.memory.usedMb + (metrics.memory.swapFreeMb ?? 0) < COPY_MEMORY_MB)
      throw new CopyRefused({ reason: 'memory_low' });
    return { needed, target: await this.target(ref) };
  }

  async list(slug: string) {
    return this.dumps.listCopies((await this.ref(slug)).appId);
  }

  async link(slug: string, id: string, actor: string) {
    const file = await this.dumps.copyFile((await this.ref(slug)).appId, id);
    return file && this.grants.issue(file, slug, actor);
  }

  async linkById(id: string, actor: string) {
    const copy = await this.dumps.tunnelCopy(id);
    return copy && this.grants.issue(copy, copy.slug, actor, 'tunnel');
  }

  async create(slug: string, actor: string, reason: 'download' | 'manual' = 'manual'): Promise<DumpRecord> {
    return (await this.start(slug, actor, reason)).done;
  }

  async start(slug: string, actor: string, reason: 'download' | 'manual' = 'manual') {
    const op = await this.operations.begin({ kind: 'copy', appId: slug, steps: [{ id: 'dump', name: 'Copiando o banco' }] })
      .catch((err: unknown) => {
        if (err instanceof OperationBusyError) throw new CopyRefused({ reason: 'operation_busy', operation: err.running.kind });
        throw err;
      });
    let needed = MB;
    try {
      await this.operations.step(op.id, 'dump', 'running');
      const ref = await this.ref(slug);
      const prepared = await this.prepare(ref);
      needed = prepared.needed;
      const { target } = prepared;
      const done = this.writeCopy(op.id, { ...target, appId: ref.appId, appSlug: slug, actorUserId: actor, reason }, needed);
      return { operationId: op.id, done };
    } catch (err) {
      return this.failCopy(op.id, err, needed);
    }
  }

  private async writeCopy(id: string, input: Parameters<DumpService['dumpDatabase']>[0], needed: number) {
    try {
      const record = await this.dumps.dumpDatabase(input);
      await this.operations.step(id, 'dump', 'done');
      await this.operations.succeed(id, { copy_id: record.id });
      return record;
    } catch (err) {
      return this.failCopy(id, err, needed);
    }
  }

  private async failCopy(id: string, err: unknown, needed: number): Promise<never> {
    const refusal = err instanceof CopyRefused ? err.refusal : null;
    const code = refusal?.reason === 'database_unavailable'
      ? (refusal.state === 'stopped' ? 'database_stopped' : 'database_unreachable')
      : refusal?.reason ?? (err instanceof DumpError && err.dumpCause === 'disk_full' ? 'disk_low' : 'unknown');
    await this.operations.fail(id, code, code);
    if (code === 'disk_low' && !refusal) {
      throw new CopyRefused({ reason: 'disk_low', needed, available: await this.dumps.availableBytes() });
    }
    throw err;
  }
}
