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
  type ServiceNetworkBindingDto,
} from '@aioson-play-online/shared';

import { DatabaseLogReader, DatabaseVolumeCleaner, ManagedDatabaseProvisioner, removeManagedDatabase } from '../../database-services/index.js';
import { actorAuditMetadata, protectedProcedure, requireActorUserId, router } from '../trpc.js';

/**
 * bancos-gerenciados (RULE-bgr-18, F11, AC-bgr-47) — no database is born in a
 * container anymore. The Play creates an app's database on its own server or
 * on a server it installed; the containers created before stay listed, usable,
 * openable in the workbench and removable. Both creation procedures answer
 * FORBIDDEN before any Docker work or record, so no path of the core creates
 * one. The input schemas stay so an old caller gets this answer, not a 400.
 */
function refuseContainerDatabase(): never {
  throw new TRPCError({
    code: 'FORBIDDEN',
    message: "no new database is created in a container (RULE-bgr-18): the Play creates the app's database on a database server",
  });
}

export const databasesRouter = router({
  create: protectedProcedure.input(createManagedDatabaseInputSchema).mutation((): CreateManagedDatabaseDto => {
    refuseContainerDatabase();
  }),

  createForApp: protectedProcedure.input(createManagedDatabaseForAppInputSchema).mutation((): CreateManagedDatabaseForAppDto => {
    refuseContainerDatabase();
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

      const removal = await removeManagedDatabase(ctx.services.prisma, ctx.services.dockerRunner, database, input.action);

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
          recordRemoved: removal.recordRemoved,
          ...(database.appId != null ? { appId: database.appId.toString() } : {}),
        },
      });

      return { ok: true, status: removal.status };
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
