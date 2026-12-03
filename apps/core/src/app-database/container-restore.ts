import { stat } from 'node:fs/promises';
import type { PrismaClient } from '@prisma/client';
import type { PlayErrorCode } from '@aioson-play-online/shared';

import type { AuditLogger } from '../audit/logger.js';
import { decryptDatabaseSecret } from '../database-services/secret-crypto.js';
import { APP_LABEL, ROLE_LABEL } from '../docker/app-engine.js';
import type { DockerCommandRunner } from '../docker/types.js';
import type { DumpRecord, DumpService } from '../dumps/dump-service.js';
import { DumpError, dumpExtension } from '../dumps/sql-dump.js';
import { OperationBusyError, operationView, type OperationStore } from '../operations/operation-store.js';
import type { AppsView } from '../play-channel/apps-view.js';
import { CopyRefused, type ContainerCopies, type CopyDatabaseRef } from './container-copies.js';
import type { ContainerWorkbenchUsers } from './container-workbench-users.js';

const STEPS = [
  { id: 'copy', name: 'Copiando o banco atual' },
  { id: 'stop', name: 'Parando o app' },
  { id: 'restore', name: 'Restaurando' },
  { id: 'start', name: 'Ligando o app' },
];
const IDENTIFIER = /^[a-z0-9_]{1,63}$/;
const LOAD_TIMEOUT = 10 * 60_000;

type CopyFile = Pick<DumpRecord, 'file' | 'path'>;
type CopyTarget = Awaited<ReturnType<ContainerCopies['target']>>;
type RestoreOutcome = 'failed' | 'rolled_back' | 'rollback_failed' | 'start_failed' | 'rollback_start_failed' | 'stop_failed' | 'interrupted';
type RestoreCopies = { selected: string; before?: string };

export class RestoreRefused extends Error {
  constructor(readonly reason: 'typed_name' | 'backup_not_found') { super(reason); }
}

interface RestoreDeps {
  copies: Pick<ContainerCopies, 'ref' | 'prepare'>;
  dumps: Pick<DumpService, 'copyFile' | 'dumpDatabase' | 'availableBytes'>;
  apps: Pick<AppsView, 'action'>;
  operations: OperationStore;
  docker: DockerCommandRunner;
  audit: Pick<AuditLogger, 'log'>;
  prisma: Pick<PrismaClient, 'appDatabase'>;
  users: Pick<ContainerWorkbenchUsers, 'refresh'>;
  clearCrash?: (slug: string) => Promise<void>;
}

export class ContainerRestore {
  constructor(private readonly deps: RestoreDeps) {}

  async status(slug: string, id: string) {
    const record = await this.deps.operations.get(id);
    return record?.kind === 'restore' && record.app_id === slug ? operationView(record) : null;
  }

  async start(slug: string, copyId: string, typedName: string, actor: string) {
    const { copies, dumps, operations } = this.deps;
    let opId: string | undefined;
    let ref: CopyDatabaseRef | undefined;
    try {
      opId = (await operations.begin({ kind: 'restore', appId: slug, steps: STEPS })).id;
      ref = await copies.ref(slug);
      if (typedName !== ref.databaseName) throw new RestoreRefused('typed_name');
      const selected = await dumps.copyFile(ref.appId, copyId);
      if (!selected?.file.endsWith(dumpExtension(ref.engine))
        || !(await stat(selected.path).catch(() => null))?.isFile()) throw new RestoreRefused('backup_not_found');
      const { target, needed } = await copies.prepare(ref);
      await operations.step(opId, 'copy', 'running');
      const done = this.execute(opId, ref, actor, selected, target, needed);
      return { operationId: opId, done };
    } catch (err) {
      this.record(slug, actor, 'fail', ref);
      if (err instanceof OperationBusyError) throw new CopyRefused({ reason: 'operation_busy', operation: err.running.kind });
      if (opId) {
        const code = err instanceof RestoreRefused && err.reason === 'backup_not_found' ? err.reason
          : err instanceof CopyRefused && (err.refusal.reason === 'disk_low' || err.refusal.reason === 'memory_low') ? err.refusal.reason : 'unknown';
        await operations.fail(opId, code, null);
      }
      throw err;
    }
  }

  private async execute(id: string, ref: CopyDatabaseRef, actor: string, selected: CopyFile, target: CopyTarget, needed: number) {
    const { operations, dumps } = this.deps;
    const files: RestoreCopies = { selected: selected.file };
    let outcome: RestoreOutcome | null;
    let code: PlayErrorCode = 'unknown';
    let available: number | undefined;
    try {
      const load = await this.loader(ref, target.source);
      const before = await dumps.dumpDatabase({ ...target, appId: ref.appId, appSlug: ref.slug, actorUserId: actor, reason: 'before_restore' });
      files.before = before.file;
      await operations.setResult(id, files);
      await operations.step(id, 'copy', 'done');
      outcome = await operations.duringRestore(id, ref.slug, () => this.replace(id, ref.slug, selected, before, load));
    } catch (err) {
      outcome = 'failed';
      if (err instanceof DumpError && err.dumpCause === 'disk_full') {
        code = 'disk_low';
        available = await dumps.availableBytes().catch(() => 0);
      }
    }
    this.record(ref.slug, actor, outcome ? 'fail' : 'success', ref, files, outcome);
    if (outcome) await operations.fail(id, code, null, { ...files, outcome, ...(available === undefined ? {} : { needed, available }) });
    else await operations.succeed(id, files);
  }

  private async replace(id: string, slug: string, selected: CopyFile, before: CopyFile, load: (path: string) => Promise<void>): Promise<RestoreOutcome | null> {
    const { apps, docker, operations } = this.deps;
    const resume = async () => {
      if (await apps.action(slug, 'start', this.deps.clearCrash) !== 'running') throw new Error('app did not start');
    };
    await operations.step(id, 'stop', 'running');
    try {
      await apps.action(slug, 'stop');
      const { stdout } = await docker.run(['ps', '--filter', `label=${APP_LABEL}=${slug}`, '--format', `{{.Label "${ROLE_LABEL}"}}`]);
      if (stdout.split(/\s+/).some(role => role === 'app' || role === 'worker')) throw new Error('app containers are still running');
    } catch {
      await resume().catch(() => undefined);
      return 'stop_failed';
    }
    await operations.step(id, 'stop', 'done');
    await operations.step(id, 'restore', 'running');
    let recovered = false;
    try {
      await load(selected.path);
      await operations.step(id, 'restore', 'done');
    } catch {
      try {
        await load(before.path);
      } catch {
        return 'rollback_failed';
      }
      recovered = true;
      await operations.step(id, 'restore', 'failed');
    }
    await operations.step(id, 'start', 'running');
    try {
      await resume();
      await operations.step(id, 'start', 'done');
    } catch {
      return recovered ? 'rollback_start_failed' : 'start_failed';
    }
    return recovered ? 'rolled_back' : null;
  }

  private async loader(ref: CopyDatabaseRef, source: CopyTarget['source']) {
    const { docker, users } = this.deps;
    if (!docker.runFromFile || !IDENTIFIER.test(ref.databaseName) || !IDENTIFIER.test(ref.username)) throw new Error('invalid restore target');
    const runFromFile = docker.runFromFile.bind(docker);
    const database = ref.databaseName;
    const admin = await this.admin(ref, source.password);
    const exec = ['exec', '-i'];
    if (ref.engine === 'postgresql') {
      const env = { PGPASSWORD: admin.password };
      const command = [...exec, '--env', 'PGPASSWORD', source.containerRef, 'timeout', '600'];
      const maintenance = database === 'postgres' ? 'template1' : 'postgres';
      const { stdout: containerId } = await docker.run(['inspect', '--format', '{{.Id}}', source.containerRef]);
      return async (path: string) => {
        await docker.run([...command, 'psql', '-X', '--no-password', '--set=ON_ERROR_STOP=1', '-U', admin.user, '-d', maintenance,
          '-c', `DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`,
          '-c', `CREATE DATABASE "${database}" OWNER "${ref.username}"`], { env, timeoutMs: LOAD_TIMEOUT + 5_000 });
        await runFromFile([...command, 'pg_restore', '--exit-on-error', '--single-transaction', '--no-owner', '--no-privileges',
          '-U', admin.user, '--role', ref.username, '-d', database], path, { env, gzip: false, timeoutMs: LOAD_TIMEOUT + 5_000, maxBuffer: 65536 });
        await users.refresh(ref, containerId.trim());
      };
    }

    const env = ref.adminUsername ? { MYSQL_PWD: admin.password } : undefined;
    const command = env ? [...exec, '--env', 'MYSQL_PWD', source.containerRef, 'timeout', '600', 'mysql']
      : [...exec, source.containerRef, 'timeout', '600', 'sh', '-c', 'export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; exec mysql "$@"', 'mysql'];
    const mysql = [...command, '--protocol=socket', '--user=root', '--binary-mode', '--local-infile=0'];
    const options = { env, timeoutMs: LOAD_TIMEOUT + 5_000, maxBuffer: 65536 };
    const { stdout } = await docker.run([...mysql, '-N', '-B', '-e', `SELECT DEFAULT_CHARACTER_SET_NAME, DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '${database}'`], options);
    const [charset, collation] = stdout.trim().split(/\s+/);
    if (!charset || !collation || !IDENTIFIER.test(charset) || !IDENTIFIER.test(collation)) throw new Error('invalid MySQL database defaults');
    return async (path: string) => {
      await docker.run([...mysql, '-e', `DROP DATABASE IF EXISTS \`${database}\`; CREATE DATABASE \`${database}\` CHARACTER SET ${charset} COLLATE ${collation}`], options);
      await runFromFile([...mysql, database], path, { ...options, gzip: true });
    };
  }

  private async admin(ref: CopyDatabaseRef, appPassword: string) {
    if (!ref.adminUsername) return { user: ref.username, password: appPassword };
    const row = await this.deps.prisma.appDatabase.findUnique({ where: { appId: ref.appId },
      select: { adminUsername: true, adminSecretEncrypted: true, adminSecretIv: true, adminSecretAuthTag: true } });
    if (row?.adminUsername !== ref.adminUsername || !row.adminSecretEncrypted || !row.adminSecretIv || !row.adminSecretAuthTag) {
      throw new Error('missing database administrator credential');
    }
    return { user: row.adminUsername,
      password: decryptDatabaseSecret({ secretEncrypted: row.adminSecretEncrypted, secretIv: row.adminSecretIv, secretAuthTag: row.adminSecretAuthTag }) };
  }

  private record(slug: string, actor: string, result: 'success' | 'fail', ref?: CopyDatabaseRef, files?: RestoreCopies, outcome?: RestoreOutcome | null) {
    this.deps.audit.log({ action: 'db_restore', actorUserId: actor, result, appId: ref?.appId ?? null, appSlug: slug,
      metadata: { database: ref?.databaseName ?? `app:${slug}`, source: 'panel', ...files, ...(outcome ? { outcome } : {}) } });
  }
}
