import { z } from 'zod';

import {
  PAAS_ENVIRONMENT_KINDS,
  PAAS_PROJECT_STATUSES,
  PAAS_RUNTIME_HEALTH_STATUSES,
  PAAS_RUNTIME_STATUSES,
  PAAS_SERVICE_RUNTIMES,
  PAAS_SERVICE_SOURCE_KINDS,
  PAAS_SERVICE_STATUSES,
  PAAS_SERVICE_TYPES,
  PAAS_BUILD_TYPES,
  PAAS_DEPLOYMENT_TRIGGERS,
  PAAS_GIT_SOURCE_KINDS,
  PAAS_DATABASE_ENGINES,
  PAAS_CERTIFICATE_STATUSES,
  PAAS_DATABASE_DESTRUCTIVE_ACTIONS,
} from './status.js';

// SF-04: identidade do ator vem do transporte (header x-actor-user injetado
// pelo client server-side do painel), nunca do body — ver architecture.md § SF-04.
export const PAAS_ACTOR_KINDS = ['panel', 'cli', 'system', 'webhook'] as const;
export const paasActorKindSchema = z.enum(PAAS_ACTOR_KINDS);
export type PaasActorKind = z.infer<typeof paasActorKindSchema>;

export const paasActorUserIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9@._:-]+$/, 'actor user id must be a simple identifier');

export const paasSlugSchema = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/, 'slug must be kebab-case lowercase');

export const paasNameSchema = z.string().min(1).max(120);

export const paasProjectStatusSchema = z.enum(PAAS_PROJECT_STATUSES);
export const paasEnvironmentKindSchema = z.enum(PAAS_ENVIRONMENT_KINDS);
export const paasServiceTypeSchema = z.enum(PAAS_SERVICE_TYPES);
export const paasServiceRuntimeSchema = z.enum(PAAS_SERVICE_RUNTIMES);
export const paasServiceStatusSchema = z.enum(PAAS_SERVICE_STATUSES);
export const paasServiceSourceKindSchema = z.enum(PAAS_SERVICE_SOURCE_KINDS);
export const paasRuntimeStatusSchema = z.enum(PAAS_RUNTIME_STATUSES);
export const paasRuntimeHealthStatusSchema = z.enum(PAAS_RUNTIME_HEALTH_STATUSES);
export const paasGitSourceKindSchema = z.enum(PAAS_GIT_SOURCE_KINDS);
export const paasBuildTypeSchema = z.enum(PAAS_BUILD_TYPES);
export const paasDeploymentTriggerSchema = z.enum(PAAS_DEPLOYMENT_TRIGGERS);
export const paasDatabaseEngineSchema = z.enum(PAAS_DATABASE_ENGINES);
export const paasCertificateStatusSchema = z.enum(PAAS_CERTIFICATE_STATUSES);
export const paasDatabaseDestructiveActionSchema = z.enum(PAAS_DATABASE_DESTRUCTIVE_ACTIONS);

export const createProjectInputSchema = z.object({
  slug: paasSlugSchema,
  name: paasNameSchema,  description: z.string().max(2_000).optional(),
});

export const createEnvironmentInputSchema = z.object({
  projectId: z.string().regex(/^\d+$/, 'projectId must be a bigint string'),  slug: paasSlugSchema.default('production'),
  name: paasNameSchema.default('Production'),
  kind: paasEnvironmentKindSchema.default('production'),
});

export const createServiceInputSchema = z.object({
  environmentId: z.string().regex(/^\d+$/, 'environmentId must be a bigint string'),
  slug: paasSlugSchema,
  name: paasNameSchema,
  type: paasServiceTypeSchema,
  runtime: paasServiceRuntimeSchema,
  status: paasServiceStatusSchema.default('draft'),
  sourceKind: paasServiceSourceKindSchema.optional(),
  appId: z.string().regex(/^\d+$/, 'appId must be a bigint string').optional(),});

export const dockerRuntimeHealthInputSchema = z
  .object({
    networkName: z.string().min(1).max(128).default('aioson-play-online'),
    volumeRoot: z.string().min(1).max(512).default('/opt/aioson/play-online/docker-volumes'),
  })
  .default({});

const gitUrlSchema = z
  .string()
  .min(1)
  .max(512)
  .refine((value) => /^(https:\/\/|ssh:\/\/|git@)/.test(value), 'git URL must use https, ssh, or git@');

export const createGitHubDeploymentInputSchema = z.object({
  environmentId: z.string().regex(/^\d+$/, 'environmentId must be a bigint string'),
  slug: paasSlugSchema,
  name: paasNameSchema,  repositoryOwner: z.string().min(1).max(120),
  repositoryName: z.string().min(1).max(120),
  branch: z.string().min(1).max(128).default('main'),
  commitSha: z.string().regex(/^[a-f0-9]{7,40}$/i, 'commitSha must be a Git SHA'),
  buildType: paasBuildTypeSchema.default('auto'),
  dockerfilePath: z.string().min(1).max(256).default('Dockerfile'),
});

export const createGenericGitDeploymentInputSchema = z.object({
  environmentId: z.string().regex(/^\d+$/, 'environmentId must be a bigint string'),
  slug: paasSlugSchema,
  name: paasNameSchema,  repositoryUrl: gitUrlSchema,
  branch: z.string().min(1).max(128).default('main'),
  commitSha: z.string().regex(/^[a-f0-9]{7,40}$/i, 'commitSha must be a Git SHA'),
  buildType: paasBuildTypeSchema.default('dockerfile'),
  dockerfilePath: z.string().min(1).max(256).default('Dockerfile'),
});

export const createManagedDatabaseInputSchema = z.object({
  environmentId: z.string().regex(/^\d+$/, 'environmentId must be a bigint string'),
  slug: paasSlugSchema,
  name: paasNameSchema,  engine: paasDatabaseEngineSchema,
  databaseName: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'databaseName must be a SQL identifier'),
  username: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'username must be a SQL identifier'),
});

// Refoundation Phase 4 (CAP-refound-managed-db, AC-refound-06) — criação do
// banco a partir do detalhe do app. O painel só conhece o slug do app; o core
// resolve o Project/Environment interno e a porta loopback.
export const createManagedDatabaseForAppInputSchema = z.object({
  appSlug: paasSlugSchema,
  engine: paasDatabaseEngineSchema,
  databaseName: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'databaseName must be a SQL identifier'),
  username: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'username must be a SQL identifier'),
});

export const listDatabasesForAppInputSchema = z.object({
  appSlug: paasSlugSchema,
});

export const connectServiceToDatabaseInputSchema = z.object({
  applicationServiceId: z.string().regex(/^\d+$/, 'applicationServiceId must be a bigint string'),
  databaseServiceId: z.string().regex(/^\d+$/, 'databaseServiceId must be a bigint string'),});

export const bindDockerDomainInputSchema = z.object({
  serviceId: z.string().regex(/^\d+$/, 'serviceId must be a bigint string'),
  hostname: z
    .string()
    .min(1)
    .max(253)
    .transform((value) => value.toLowerCase()),
  targetPort: z.number().int().min(1).max(65_535),});

export const triggerWebhookDeploymentInputSchema = z.object({
  serviceId: z.string().regex(/^\d+$/, 'serviceId must be a bigint string'),
  deliveryId: z.string().min(1).max(128),
  signature: z.string().min(1).max(256),
  body: z.string().min(1).max(20_000),});

export const retryFailedDeploymentInputSchema = z.object({
  deploymentJobId: z.string().regex(/^\d+$/, 'deploymentJobId must be a bigint string'),});

export const destructiveDatabaseActionInputSchema = z.object({
  databaseServiceId: z.string().regex(/^\d+$/, 'databaseServiceId must be a bigint string'),
  action: paasDatabaseDestructiveActionSchema,
  confirmation: z.string().min(1).max(120),});

export const createDatabaseBackupInputSchema = z.object({
  databaseServiceId: z.string().regex(/^\d+$/, 'databaseServiceId must be a bigint string'),});

export const readDatabaseLogsInputSchema = z.object({
  databaseServiceId: z.string().regex(/^\d+$/, 'databaseServiceId must be a bigint string'),
  tail: z.number().int().min(1).max(500).default(100),
});

export const cleanupDatabaseVolumesInputSchema = z.object({  dryRun: z.boolean().default(true),
  volumeNamePrefix: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'volumeNamePrefix must be a Docker volume name prefix')
    .default('aioson-db-'),
});

export const resourceSnapshotInputSchema = z
  .object({
    dockerDiskUsageWarningBytes: z
      .number()
      .int()
      .positive()
      .default(50 * 1024 * 1024 * 1024),
    containerCpuWarningPercent: z.number().min(1).max(100).default(90),
    containerMemoryWarningPercent: z.number().min(1).max(100).default(80),
  })
  .default({});

export type CreateProjectInput = z.infer<typeof createProjectInputSchema>;
export type CreateEnvironmentInput = z.infer<typeof createEnvironmentInputSchema>;
export type CreateServiceInput = z.infer<typeof createServiceInputSchema>;
export type DockerRuntimeHealthInput = z.infer<typeof dockerRuntimeHealthInputSchema>;
export type CreateGitHubDeploymentInput = z.infer<typeof createGitHubDeploymentInputSchema>;
export type CreateGenericGitDeploymentInput = z.infer<typeof createGenericGitDeploymentInputSchema>;
export type CreateManagedDatabaseInput = z.infer<typeof createManagedDatabaseInputSchema>;
export type CreateManagedDatabaseForAppInput = z.infer<typeof createManagedDatabaseForAppInputSchema>;
export type ListDatabasesForAppInput = z.infer<typeof listDatabasesForAppInputSchema>;
export type ConnectServiceToDatabaseInput = z.infer<typeof connectServiceToDatabaseInputSchema>;
export type BindDockerDomainInput = z.infer<typeof bindDockerDomainInputSchema>;
export type TriggerWebhookDeploymentInput = z.infer<typeof triggerWebhookDeploymentInputSchema>;
export type RetryFailedDeploymentInput = z.infer<typeof retryFailedDeploymentInputSchema>;
export type DestructiveDatabaseActionInput = z.infer<typeof destructiveDatabaseActionInputSchema>;
export type CreateDatabaseBackupInput = z.infer<typeof createDatabaseBackupInputSchema>;
export type ReadDatabaseLogsInput = z.infer<typeof readDatabaseLogsInputSchema>;
export type CleanupDatabaseVolumesInput = z.infer<typeof cleanupDatabaseVolumesInputSchema>;
export type ResourceSnapshotInput = z.infer<typeof resourceSnapshotInputSchema>;
