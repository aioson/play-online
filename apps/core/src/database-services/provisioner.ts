import type { PaasDatabaseDestructiveAction } from '@aioson-play-online/shared';
import type { PrismaClient } from '@prisma/client';

import type { DockerCommandRunner } from '../docker/index.js';
import { isPortFree } from '../port-allocator/bind-check.js';
import { encryptDatabaseSecret, generateDatabasePassword } from './secret-crypto.js';

export type DatabaseEngine = 'postgres' | 'mysql' | 'mariadb';

export interface CreateManagedDatabaseInput {
  environmentId: bigint;
  slug: string;
  name: string;
  engine: DatabaseEngine;
  databaseName: string;
  username: string;
  /**
   * Refoundation Phase 4 (CAP-refound-managed-db) — quando presente, o banco
   * pertence a um App dos dois canais. Apps v1 rodam em PM2 no host e não
   * alcançam o alias da rede Docker, então o container também publica uma
   * porta em 127.0.0.1 (NUNCA 0.0.0.0 — RULE-refound-05).
   */
  appId?: bigint;
}

const INTERNAL_NETWORK = 'aioson-play-online';

/** Faixa de portas loopback reservada aos bancos gerenciados dos apps. */
export const MANAGED_DB_PORT_RANGE = { start: 3500, end: 3599 } as const;

export class ManagedDatabasePortExhaustedError extends Error {
  constructor(range: { start: number; end: number }) {
    super(`no free loopback port for a managed database in ${range.start}-${range.end}`);
    this.name = 'ManagedDatabasePortExhaustedError';
  }
}

/**
 * Escolhe a primeira porta loopback livre da faixa: descarta as já persistidas
 * e confirma com bind-check imediatamente antes do `docker run`, o mesmo
 * critério do PortAllocator dos apps.
 */
export async function allocateLoopbackPort(
  prisma: PrismaClient,
  probe: (port: number) => Promise<boolean> = (port) => isPortFree(port),
  range: { start: number; end: number } = MANAGED_DB_PORT_RANGE,
): Promise<number> {
  const taken = new Set(
    (
      await prisma.databaseService.findMany({
        where: { publicPort: { not: null } },
        select: { publicPort: true },
      })
    ).map((row) => row.publicPort as number),
  );

  for (let port = range.start; port <= range.end; port++) {
    if (taken.has(port)) continue;
    if (await probe(port)) return port;
  }
  throw new ManagedDatabasePortExhaustedError(range);
}

export class ManagedDatabaseProvisioner {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly dockerRunner: DockerCommandRunner,
    /** Injectable bind-check, so tests can simulate an occupied port. */
    private readonly probePort: (port: number) => Promise<boolean> = (port) => isPortFree(port),
  ) {}

  async create(input: CreateManagedDatabaseInput) {
    const environment = await this.prisma.environment.findUnique({
      where: { id: input.environmentId },
      select: { id: true },
    });
    if (!environment) return null;

    // Banco de um App precisa de porta loopback: o app roda em PM2 no host e
    // não enxerga o alias da rede Docker. Escolhida ANTES do docker run e
    // confirmada por bind-check (RULE-refound-05: sempre 127.0.0.1).
    const loopbackPort = input.appId
      ? await allocateLoopbackPort(this.prisma, this.probePort)
      : null;

    const password = generateDatabasePassword();
    const encrypted = encryptDatabaseSecret(password);
    const runtime = runtimeFor(
      input.engine,
      input.slug,
      input.databaseName,
      input.username,
      password,
      loopbackPort,
    );

    let volumeName: string | null = null;
    let containerRef: string | null = null;

    try {
      await this.dockerRunner.run(['volume', 'create', runtime.volumeName], { timeoutMs: 30_000 });
      volumeName = runtime.volumeName;

      const container = await this.dockerRunner.run(runtime.runArgs, { timeoutMs: 60_000 });
      containerRef = container.stdout.trim() || runtime.containerName;

      const service = await this.prisma.service.create({
        data: {
          environmentId: input.environmentId,
          slug: input.slug,
          name: input.name,
          type: 'database',
          runtime: 'docker',
          status: 'running',
          sourceKind: 'internal',
        },
      });

      const database = await this.prisma.databaseService.create({
        data: {
          serviceId: service.id,
          engine: input.engine,
          databaseName: input.databaseName,
          username: input.username,
          internalHostname: runtime.internalHostname,
          internalPort: runtime.internalPort,
          volumeName: runtime.volumeName,
          containerRef,
          publicPort: loopbackPort,
          ...(input.appId ? { appId: input.appId } : {}),
          credentials: {
            create: {
              kind: 'primary',
              secretName: 'DATABASE_PASSWORD',
              secretEncrypted: encrypted.secretEncrypted,
              secretIv: encrypted.secretIv,
              secretAuthTag: encrypted.secretAuthTag,
            },
          },
        },
      });

      return { service, database, password };
    } catch (error) {
      await cleanupManagedDatabaseRuntime(this.dockerRunner, { containerRef, volumeName });
      throw error;
    }
  }

  /**
   * Cria (ou reusa) o Project/Environment interno onde ficam os bancos dos
   * apps. A PaaS genérica saiu do painel, mas o modelo Project→Environment→
   * Service segue sendo a casa dos services no core — a âncora evita
   * duplicar o modelo só para os apps.
   */
  async ensureInternalEnvironment(): Promise<bigint> {
    const projectSlug = 'aioson-apps-internal';
    const environmentSlug = 'production';

    const existing = await this.prisma.environment.findFirst({
      where: { slug: environmentSlug, project: { slug: projectSlug } },
      select: { id: true },
    });
    if (existing) return existing.id;

    const project =
      (await this.prisma.project.findUnique({ where: { slug: projectSlug }, select: { id: true } })) ??
      (await this.prisma.project.create({
        data: {
          slug: projectSlug,
          name: 'Apps do Play (interno)',
          description: 'Âncora interna dos bancos gerenciados dos apps. Não aparece no painel.',
        },
        select: { id: true },
      }));

    const environment = await this.prisma.environment.create({
      data: { projectId: project.id, slug: environmentSlug, name: 'production' },
      select: { id: true },
    });
    return environment.id;
  }

  async connectApplication(input: { applicationServiceId: bigint; databaseServiceId: bigint }) {
    const [application, databaseService] = await Promise.all([
      this.prisma.service.findUnique({
        where: { id: input.applicationServiceId },
        select: { id: true, type: true, environmentId: true },
      }),
      this.prisma.service.findUnique({
        where: { id: input.databaseServiceId },
        select: { id: true, type: true, environmentId: true, databaseService: true },
      }),
    ]);

    if (!application || application.type !== 'application') return null;
    if (!databaseService || databaseService.type !== 'database' || !databaseService.databaseService) return null;
    if (application.environmentId !== databaseService.environmentId) return null;

    return this.prisma.serviceNetworkBinding.create({
      data: {
        applicationServiceId: application.id,
        databaseServiceId: databaseService.id,
        databaseRecordId: databaseService.databaseService.id,
        internalHostname: databaseService.databaseService.internalHostname,
        envVarName: 'DATABASE_URL',
      },
    });
  }
}

/** A managed database as its removal needs it. */
export interface ManagedDatabaseRuntimeRecord {
  serviceId: bigint;
  containerRef: string | null;
  volumeName: string;
  appId: bigint | null;
}

export interface ManagedDatabaseRemoval {
  status: 'archived' | 'stopped';
  /** An app's database deleted for good takes its record with it. */
  recordRemoved: boolean;
}

/**
 * Removes a managed database — the container, the volume (kept by `cleanup`)
 * and, for an app's database deleted for good, the record. The destructive
 * action of the databases router and the uninstall (banco-do-app, AC-bda-12)
 * both go through here, so both leave the same state behind. A container or a
 * volume that is already gone counts as removed: a second attempt finishes
 * what the first one started.
 */
export async function removeManagedDatabase(
  prisma: PrismaClient,
  dockerRunner: DockerCommandRunner,
  database: ManagedDatabaseRuntimeRecord,
  action: PaasDatabaseDestructiveAction,
): Promise<ManagedDatabaseRemoval> {
  if (database.containerRef) {
    await removeDockerObject(dockerRunner, ['rm', '-f', database.containerRef]);
  }
  if (action !== 'cleanup') {
    await removeDockerObject(dockerRunner, ['volume', 'rm', database.volumeName]);
  }
  const status = action === 'delete' ? 'archived' : 'stopped';
  const recordRemoved = action === 'delete' && database.appId != null;
  if (recordRemoved) {
    // Banco de app removido de vez: o registro sai junto com os assets.
    // Arquivar e manter a linha fazia o detalhe do app continuar listando um
    // banco que não existe mais, prendia a porta loopback e ocupava o slug do
    // service, de modo que o app nunca mais conseguia criar outro banco. O
    // cascade do schema leva DatabaseService, credenciais, bindings e backups
    // junto; o histórico fica na trilha de auditoria de quem chamou.
    await prisma.service.delete({ where: { id: database.serviceId } });
  } else {
    await prisma.service.update({ where: { id: database.serviceId }, data: { status } });
  }
  return { status, recordRemoved };
}

async function removeDockerObject(dockerRunner: DockerCommandRunner, args: string[]): Promise<void> {
  try {
    await dockerRunner.run(args, { timeoutMs: 60_000 });
  } catch (error) {
    if (!isAlreadyGone(error)) throw error;
  }
}

/** Docker's answer for a container or a volume that does not exist. */
function isAlreadyGone(error: unknown): boolean {
  const stderr = (error as { stderr?: unknown } | null)?.stderr;
  const text = `${typeof stderr === 'string' ? stderr : ''} ${error instanceof Error ? error.message : String(error)}`;
  return /no such (container|volume)/i.test(text);
}

async function cleanupManagedDatabaseRuntime(
  dockerRunner: DockerCommandRunner,
  runtime: { containerRef: string | null; volumeName: string | null },
) {
  if (runtime.containerRef) {
    try {
      await dockerRunner.run(['rm', '-f', runtime.containerRef], { timeoutMs: 60_000 });
    } catch {
      // Cleanup is best-effort so the original provisioning error remains the caller-visible failure.
    }
  }

  if (runtime.volumeName) {
    try {
      await dockerRunner.run(['volume', 'rm', runtime.volumeName], { timeoutMs: 60_000 });
    } catch {
      // Cleanup is best-effort so the original provisioning error remains the caller-visible failure.
    }
  }
}

/**
 * RULE-refound-05 — quando há porta loopback, ela é publicada explicitamente
 * em `127.0.0.1`. `-p <porta>:<interna>` sem host faria o Docker escutar em
 * 0.0.0.0 e expor o banco na internet.
 */
function loopbackPublishArgs(loopbackPort: number | null, internalPort: number): string[] {
  return loopbackPort === null ? [] : ['-p', `127.0.0.1:${loopbackPort}:${internalPort}`];
}

function runtimeFor(
  engine: DatabaseEngine,
  slug: string,
  databaseName: string,
  username: string,
  password: string,
  loopbackPort: number | null = null,
): {
  containerName: string;
  internalHostname: string;
  internalPort: number;
  volumeName: string;
  runArgs: string[];
} {
  const containerName = `aioson-db-${slug}`;
  const internalHostname = `${slug}.db.internal`;
  const volumeName = `aioson-db-${slug}-data`;

  if (engine === 'postgres') {
    const internalPort = 5432;
    return {
      containerName,
      internalHostname,
      internalPort,
      volumeName,
      runArgs: [
        'run',
        '-d',
        '--name',
        containerName,
        '--network',
        INTERNAL_NETWORK,
        '--network-alias',
        internalHostname,
        ...loopbackPublishArgs(loopbackPort, internalPort),
        '-v',
        `${volumeName}:/var/lib/postgresql/data`,
        '-e',
        `POSTGRES_DB=${databaseName}`,
        '-e',
        `POSTGRES_USER=${username}`,
        '-e',
        `POSTGRES_PASSWORD=${password}`,
        'postgres:16-alpine',
      ],
    };
  }

  const image = engine === 'mariadb' ? 'mariadb:11' : 'mysql:8';
  const internalPort = 3306;
  return {
    containerName,
    internalHostname,
    internalPort,
    volumeName,
    runArgs: [
      'run',
      '-d',
      '--name',
      containerName,
      '--network',
      INTERNAL_NETWORK,
      '--network-alias',
      internalHostname,
      ...loopbackPublishArgs(loopbackPort, internalPort),
      '-v',
      `${volumeName}:/var/lib/mysql`,
      '-e',
      `MYSQL_DATABASE=${databaseName}`,
      '-e',
      `MYSQL_USER=${username}`,
      '-e',
      `MYSQL_PASSWORD=${password}`,
      '-e',
      `MYSQL_ROOT_PASSWORD=${generateDatabasePassword()}`,
      image,
    ],
  };
}
