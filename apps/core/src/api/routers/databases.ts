import { TRPCError } from '@trpc/server';
import {
  cleanupDatabaseVolumesInputSchema,
  connectServiceToDatabaseInputSchema,
  createManagedDatabaseForAppInputSchema,
  createManagedDatabaseInputSchema,
  createDatabaseBackupInputSchema,
  destructiveDatabaseActionInputSchema,
  listDatabasesForAppInputSchema,
  readDatabaseLogsInputSchema,
  type AppManagedDatabaseDto,
  type PaasDatabaseCleanupDto,
  type PaasDatabaseLogsDto,
  type CreateManagedDatabaseDto,
  type CreateManagedDatabaseForAppDto,
  type PaasBackupJobDto,
  type PaasDatabaseServiceDto,
  type PaasServiceDto,
  type ServiceNetworkBindingDto,
} from '@aioson-play-online/shared';

import { DatabaseLogReader, DatabaseVolumeCleaner, ManagedDatabaseProvisioner } from '../../database-services/index.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';

export const databasesRouter = router({
  create: protectedProcedure
    .input(createManagedDatabaseInputSchema)
    .mutation(async ({ ctx, input }): Promise<CreateManagedDatabaseDto> => {
      const actorUserId = requireActorUserId(ctx);
      const result = await new ManagedDatabaseProvisioner(ctx.services.prisma, ctx.services.dockerRunner).create({
        environmentId: BigInt(input.environmentId),
        slug: input.slug,
        name: input.name,
        engine: input.engine,
        databaseName: input.databaseName,
        username: input.username,
      });
      if (!result) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: `environment '${input.environmentId}' not found`,
        });
      }
      ctx.services.audit.log({
        appSlug: result.service.slug,
        action: 'paas_database_create',
        actorUserId,
        result: 'success',
        metadata: {
          ...actorAuditMetadata(ctx),
          serviceId: result.service.id.toString(),
          databaseServiceId: result.database.id.toString(),
          engine: result.database.engine,
          internalHostname: result.database.internalHostname,
          publicPort: result.database.publicPort,
        },
      });
      return {
        service: serializeService(result.service),
        database: serializeDatabase(result.database),
      };
    }),

  /**
   * Refoundation Phase 4 (AC-refound-06) — "Criar banco gerenciado" no detalhe
   * do app. O painel manda só o slug do app; o core resolve o ambiente interno,
   * aloca a porta loopback com bind-check e devolve a credencial UMA vez.
   */
  createForApp: protectedProcedure
    .input(createManagedDatabaseForAppInputSchema)
    .mutation(async ({ ctx, input }): Promise<CreateManagedDatabaseForAppDto> => {
      const actorUserId = requireActorUserId(ctx);

      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.appSlug },
        select: { id: true, slug: true },
      });
      if (!app) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.appSlug}' not found` });
      }

      const provisioner = new ManagedDatabaseProvisioner(
        ctx.services.prisma,
        ctx.services.dockerRunner,
      );
      const environmentId = await provisioner.ensureInternalEnvironment();

      const result = await provisioner.create({
        environmentId,
        slug: `${app.slug}-db`,
        name: `Banco de ${app.slug}`,
        engine: input.engine,
        databaseName: input.databaseName,
        username: input.username,
        appId: app.id,
      });
      if (!result) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: 'internal environment for app databases could not be resolved',
        });
      }

      ctx.services.audit.log({
        appId: app.id,
        appSlug: app.slug,
        action: 'paas_database_create',
        actorUserId,
        result: 'success',
        metadata: {
          ...actorAuditMetadata(ctx),
          databaseServiceId: result.database.id.toString(),
          engine: result.database.engine,
          publicPort: result.database.publicPort,
          scope: 'app',
        },
      });

      return {
        database: serializeDatabase(result.database),
        appSlug: app.slug,
        password: result.password,
        connectionString: buildLoopbackConnectionString({
          engine: result.database.engine,
          username: result.database.username,
          password: result.password,
          port: result.database.publicPort,
          internalHostname: result.database.internalHostname,
          internalPort: result.database.internalPort,
          databaseName: result.database.databaseName,
        }),
        envVarName: 'DATABASE_URL',
      };
    }),

  /** Bancos gerenciados de um app. Nunca devolve credencial. */
  listByApp: protectedProcedure
    .input(listDatabasesForAppInputSchema)
    .query(async ({ ctx, input }): Promise<AppManagedDatabaseDto[]> => {
      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.appSlug },
        select: { id: true },
      });
      if (!app) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.appSlug}' not found` });
      }

      const rows = await ctx.services.prisma.databaseService.findMany({
        where: { appId: app.id },
        orderBy: { createdAt: 'desc' },
      });

      return rows.map((row) => ({
        id: row.id.toString(),
        serviceId: row.serviceId.toString(),
        engine: row.engine,
        databaseName: row.databaseName,
        username: row.username,
        internalHostname: row.internalHostname,
        internalPort: row.internalPort,
        publicPort: row.publicPort,
        containerRef: row.containerRef,
        createdAt: row.createdAt,
      }));
    }),

  connectApplication: protectedProcedure
    .input(connectServiceToDatabaseInputSchema)
    .mutation(async ({ ctx, input }): Promise<ServiceNetworkBindingDto> => {
      const actorUserId = requireActorUserId(ctx);
      const binding = await new ManagedDatabaseProvisioner(ctx.services.prisma, ctx.services.dockerRunner).connectApplication({
        applicationServiceId: BigInt(input.applicationServiceId),
        databaseServiceId: BigInt(input.databaseServiceId),
      });
      if (!binding) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: 'application service and database service must exist in the same environment',
        });
      }
      ctx.services.audit.log({
        appSlug: `service-${input.applicationServiceId}`,
        action: 'paas_database_create',
        actorUserId,
        result: 'success',
        metadata: {
          ...actorAuditMetadata(ctx),
          applicationServiceId: input.applicationServiceId,
          databaseServiceId: input.databaseServiceId,
          internalHostname: binding.internalHostname,
        },
      });
      return serializeBinding(binding);
    }),

  logs: protectedProcedure
    .input(readDatabaseLogsInputSchema)
    .query(async ({ ctx, input }): Promise<PaasDatabaseLogsDto> => {
      const database = await ctx.services.prisma.databaseService.findUnique({
        where: { id: BigInt(input.databaseServiceId) },
        select: { id: true, containerRef: true, service: { select: { slug: true } } },
      });
      if (!database) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `database service '${input.databaseServiceId}' not found` });
      }
      if (!database.containerRef) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: `database service '${input.databaseServiceId}' has no running container reference`,
        });
      }

      const result = await new DatabaseLogReader(ctx.services.dockerRunner).read({
        containerRef: database.containerRef,
        tail: input.tail,
      });
      return {
        databaseServiceId: database.id.toString(),
        containerRef: result.containerRef,
        tail: result.tail,
        lines: result.lines,
      };
    }),

  cleanupVolumes: protectedProcedure
    .input(cleanupDatabaseVolumesInputSchema)
    .mutation(async ({ ctx, input }): Promise<PaasDatabaseCleanupDto> => {
      const actorUserId = requireActorUserId(ctx);
      const activeVolumes = await ctx.services.prisma.databaseService.findMany({
        select: {
          id: true,
          volumeName: true,
          service: { select: { slug: true, status: true } },
        },
      });
      const result = await new DatabaseVolumeCleaner(ctx.services.dockerRunner).cleanup({
        dryRun: input.dryRun,
        volumeNamePrefix: input.volumeNamePrefix,
        activeVolumes: activeVolumes.map((volume) => ({
          databaseServiceId: volume.id,
          volumeName: volume.volumeName,
          serviceSlug: volume.service.slug,
        })),
      });

      ctx.services.audit.log({
        appSlug: '__database_cleanup__',
        action: 'paas_database_destructive_action',
        actorUserId,
        result: 'success',
        metadata: {
          ...actorAuditMetadata(ctx),
          destructiveAction: 'cleanup',
          dryRun: input.dryRun,
          volumeNamePrefix: input.volumeNamePrefix,
          scannedVolumeCount: result.scannedVolumeCount,
          protectedVolumeCount: result.protectedVolumes.length,
          removableVolumeCount: result.removableVolumes.length,
          removedVolumeCount: result.removedVolumes.length,
        },
      });

      return {
        dryRun: result.dryRun,
        volumeNamePrefix: result.volumeNamePrefix,
        scannedVolumeCount: result.scannedVolumeCount,
        protectedVolumes: serializeCleanupVolumes(result.protectedVolumes),
        removableVolumes: serializeCleanupVolumes(result.removableVolumes),
        removedVolumes: serializeCleanupVolumes(result.removedVolumes),
      };
    }),

  destructiveAction: protectedProcedure
    .input(destructiveDatabaseActionInputSchema)
    .mutation(async ({ ctx, input }) => {
      const actorUserId = requireActorUserId(ctx);
      const database = await ctx.services.prisma.databaseService.findUnique({
        where: { id: BigInt(input.databaseServiceId) },
        include: { service: true },
      });
      if (!database) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `database service '${input.databaseServiceId}' not found` });
      }

      const expectedConfirmation = `${input.action.toUpperCase()} ${database.service.slug}`;
      if (input.confirmation !== expectedConfirmation) {
        ctx.services.audit.log({
          appSlug: database.service.slug,
          action: 'paas_database_destructive_action',
          actorUserId,
          result: 'fail',
          errorMessage: `confirmation must be '${expectedConfirmation}'`,
          metadata: {
            ...actorAuditMetadata(ctx),
            databaseServiceId: database.id.toString(),
            serviceId: database.serviceId.toString(),
            destructiveAction: input.action,
          },
        });
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `confirmation must be '${expectedConfirmation}'`,
        });
      }

      if (database.containerRef) {
        await ctx.services.dockerRunner.run(['rm', '-f', database.containerRef], { timeoutMs: 60_000 });
      }
      if (input.action !== 'cleanup') {
        await ctx.services.dockerRunner.run(['volume', 'rm', database.volumeName], { timeoutMs: 60_000 });
      }
      const nextStatus = input.action === 'delete' ? 'archived' : 'stopped';
      const isAppScopedDelete = input.action === 'delete' && database.appId != null;
      if (isAppScopedDelete) {
        // Banco de app removido de vez: o registro sai junto com os assets.
        // Arquivar e manter a linha fazia o detalhe do app continuar listando um
        // banco que não existe mais, prendia a porta loopback e ocupava o slug do
        // service, de modo que o app nunca mais conseguia criar outro banco. O
        // cascade do schema leva DatabaseService, credenciais, bindings e backups
        // junto; o histórico fica na trilha de auditoria abaixo.
        await ctx.services.prisma.service.delete({ where: { id: database.serviceId } });
      } else {
        await ctx.services.prisma.service.update({
          where: { id: database.serviceId },
          data: { status: nextStatus },
        });
      }

      ctx.services.audit.log({
        appSlug: database.service.slug,
        action: 'paas_database_destructive_action',
        actorUserId,
        result: 'success',
        metadata: {
          ...actorAuditMetadata(ctx),
          databaseServiceId: database.id.toString(),
          serviceId: database.serviceId.toString(),
          destructiveAction: input.action,
          confirmation: input.confirmation,
          volumeName: database.volumeName,
          containerRef: database.containerRef,
          // A trilha é o que sobra de um banco de app removido: o registro foi
          // apagado junto com os assets.
          recordRemoved: isAppScopedDelete,
          ...(database.appId != null ? { appId: database.appId.toString() } : {}),
        },
      });

      return { ok: true, status: nextStatus };
    }),

  backup: protectedProcedure
    .input(createDatabaseBackupInputSchema)
    .mutation(async ({ ctx, input }): Promise<PaasBackupJobDto> => {
      const actorUserId = requireActorUserId(ctx);
      const database = await ctx.services.prisma.databaseService.findUnique({
        where: { id: BigInt(input.databaseServiceId) },
        include: { service: true },
      });
      if (!database) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `database service '${input.databaseServiceId}' not found` });
      }

      const job = await ctx.services.prisma.backupJob.create({
        data: {
          databaseServiceId: database.id,
          status: 'running',
        },
      });
      const artifactPath = `/opt/aioson/play-online/backups/${database.service.slug}-${job.id.toString()}.sql`;

      try {
        const command = buildBackupCommand(database.engine, database.containerRef, database.databaseName, artifactPath);
        await ctx.services.dockerRunner.run(command, { timeoutMs: 15 * 60_000 });
        const finished = await ctx.services.prisma.backupJob.update({
          where: { id: job.id },
          data: {
            status: 'succeeded',
            artifactPath,
            finishedAt: new Date(),
          },
        });
        ctx.services.audit.log({
          appSlug: database.service.slug,
          action: 'paas_database_backup',
          actorUserId,
          result: 'success',
          metadata: {
            ...actorAuditMetadata(ctx),
            databaseServiceId: database.id.toString(),
            backupJobId: finished.id.toString(),
            artifactPath,
          },
        });
        return serializeBackupJob(finished);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const failed = await ctx.services.prisma.backupJob.update({
          where: { id: job.id },
          data: {
            status: 'failed',
            errorMessage: message,
            finishedAt: new Date(),
          },
        });
        ctx.services.audit.log({
          appSlug: database.service.slug,
          action: 'paas_database_backup',
          actorUserId,
          result: 'fail',
          errorMessage: message,
          metadata: {
            ...actorAuditMetadata(ctx),
            databaseServiceId: database.id.toString(),
            backupJobId: failed.id.toString(),
          },
        });
        return serializeBackupJob(failed);
      }
    }),
});

function buildBackupCommand(
  engine: 'postgres' | 'mysql' | 'mariadb',
  containerRef: string | null,
  databaseName: string,
  artifactPath: string,
): string[] {
  if (!containerRef) throw new Error('database containerRef is missing');
  if (engine === 'postgres') {
    return ['exec', containerRef, 'sh', '-lc', `pg_dump ${databaseName} > ${artifactPath}`];
  }
  return ['exec', containerRef, 'sh', '-lc', `mysqldump ${databaseName} > ${artifactPath}`];
}

function serializeService(row: {
  id: bigint;
  environmentId: bigint;
  slug: string;
  name: string;
  type: 'application' | 'database' | 'internal';
  runtime: 'pm2' | 'docker' | 'external';
  status: 'draft' | 'queued' | 'building' | 'running' | 'stopped' | 'failed' | 'degraded' | 'archived';
  sourceKind: 'aioson_marketplace' | 'github' | 'generic_git' | 'dockerfile' | 'internal' | null;
  appId: bigint | null;
  createdAt: Date;
  updatedAt: Date;
}): PaasServiceDto {
  return {
    id: row.id.toString(),
    environmentId: row.environmentId.toString(),
    slug: row.slug,
    name: row.name,
    type: row.type,
    runtime: row.runtime,
    status: row.status,
    sourceKind: row.sourceKind,
    appId: row.appId?.toString() ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializeCleanupVolumes(
  rows: Array<{
    volumeName: string;
    reason?: 'active_database_service' | 'prefix_match';
    databaseServiceId?: bigint;
    serviceSlug?: string;
  }>,
): PaasDatabaseCleanupDto['protectedVolumes'] {
  return rows.map((row) => ({
    volumeName: row.volumeName,
    reason: row.reason,
    databaseServiceId: row.databaseServiceId?.toString(),
    serviceSlug: row.serviceSlug,
  }));
}

/**
 * Connection string que o app cola no `.env`. Com porta loopback publicada
 * aponta para 127.0.0.1 (o app roda em PM2 no host); sem ela, cai no alias da
 * rede Docker. Em nenhum caso aponta para um endereço público —
 * RULE-refound-05.
 */
function buildLoopbackConnectionString(input: {
  engine: 'postgres' | 'mysql' | 'mariadb';
  username: string;
  password: string;
  port: number | null;
  internalHostname: string;
  internalPort: number;
  databaseName: string;
}): string {
  const scheme = input.engine === 'postgres' ? 'postgresql' : 'mysql';
  const host = input.port === null ? input.internalHostname : '127.0.0.1';
  const port = input.port ?? input.internalPort;
  const credentials = `${encodeURIComponent(input.username)}:${encodeURIComponent(input.password)}`;
  return `${scheme}://${credentials}@${host}:${port}/${input.databaseName}`;
}

function serializeDatabase(row: {
  id: bigint;
  serviceId: bigint;
  engine: 'postgres' | 'mysql' | 'mariadb';
  databaseName: string;
  username: string;
  internalHostname: string;
  internalPort: number;
  volumeName: string;
  containerRef: string | null;
  publicPort: number | null;
  createdAt: Date;
  updatedAt: Date;
}): PaasDatabaseServiceDto {
  return {
    id: row.id.toString(),
    serviceId: row.serviceId.toString(),
    engine: row.engine,
    databaseName: row.databaseName,
    username: row.username,
    internalHostname: row.internalHostname,
    internalPort: row.internalPort,
    volumeName: row.volumeName,
    containerRef: row.containerRef,
    publicPort: row.publicPort,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializeBinding(row: {
  id: bigint;
  applicationServiceId: bigint;
  databaseServiceId: bigint;
  internalHostname: string;
  envVarName: string;
  createdAt: Date;
}): ServiceNetworkBindingDto {
  return {
    id: row.id.toString(),
    applicationServiceId: row.applicationServiceId.toString(),
    databaseServiceId: row.databaseServiceId.toString(),
    internalHostname: row.internalHostname,
    envVarName: row.envVarName,
    createdAt: row.createdAt,
  };
}

function serializeBackupJob(row: {
  id: bigint;
  databaseServiceId: bigint;
  status: 'running' | 'succeeded' | 'failed';
  artifactPath: string | null;
  errorMessage: string | null;
  startedAt: Date;
  finishedAt: Date | null;
}): PaasBackupJobDto {
  return {
    id: row.id.toString(),
    databaseServiceId: row.databaseServiceId.toString(),
    status: row.status,
    artifactPath: row.artifactPath,
    errorMessage: row.errorMessage,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  };
}
