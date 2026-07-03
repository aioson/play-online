export const PAAS_PROJECT_STATUSES = ['active', 'archived'] as const;
export type PaasProjectStatus = (typeof PAAS_PROJECT_STATUSES)[number];

export const PAAS_ENVIRONMENT_KINDS = ['production', 'staging', 'development', 'custom'] as const;
export type PaasEnvironmentKind = (typeof PAAS_ENVIRONMENT_KINDS)[number];

export const PAAS_SERVICE_TYPES = ['application', 'database', 'internal'] as const;
export type PaasServiceType = (typeof PAAS_SERVICE_TYPES)[number];

export const PAAS_SERVICE_RUNTIMES = ['pm2', 'docker', 'external'] as const;
export type PaasServiceRuntime = (typeof PAAS_SERVICE_RUNTIMES)[number];

export const PAAS_SERVICE_STATUSES = [
  'draft',
  'queued',
  'building',
  'running',
  'stopped',
  'failed',
  'degraded',
  'archived',
] as const;
export type PaasServiceStatus = (typeof PAAS_SERVICE_STATUSES)[number];

export const PAAS_SERVICE_SOURCE_KINDS = [
  'aioson_marketplace',
  'github',
  'generic_git',
  'dockerfile',
  'internal',
] as const;
export type PaasServiceSourceKind = (typeof PAAS_SERVICE_SOURCE_KINDS)[number];

export const PAAS_RUNTIME_STATUSES = [
  'missing',
  'installing',
  'healthy',
  'unhealthy',
  'unsupported',
  'disabled',
] as const;
export type PaasRuntimeStatus = (typeof PAAS_RUNTIME_STATUSES)[number];

export const PAAS_RUNTIME_HEALTH_STATUSES = ['healthy', 'unhealthy', 'unknown'] as const;
export type PaasRuntimeHealthStatus = (typeof PAAS_RUNTIME_HEALTH_STATUSES)[number];

export const PAAS_GIT_SOURCE_KINDS = ['github', 'generic_git'] as const;
export type PaasGitSourceKind = (typeof PAAS_GIT_SOURCE_KINDS)[number];

export const PAAS_BUILD_TYPES = ['auto', 'dockerfile'] as const;
export type PaasBuildType = (typeof PAAS_BUILD_TYPES)[number];

export const PAAS_DEPLOYMENT_JOB_STATUSES = ['queued', 'running', 'succeeded', 'failed', 'canceled'] as const;
export type PaasDeploymentJobStatus = (typeof PAAS_DEPLOYMENT_JOB_STATUSES)[number];

export const PAAS_DEPLOYMENT_TRIGGERS = ['manual', 'webhook', 'retry'] as const;
export type PaasDeploymentTrigger = (typeof PAAS_DEPLOYMENT_TRIGGERS)[number];

export const PAAS_DEPLOYMENT_LOG_STREAMS = ['system', 'stdout', 'stderr'] as const;
export type PaasDeploymentLogStream = (typeof PAAS_DEPLOYMENT_LOG_STREAMS)[number];

export const PAAS_DATABASE_ENGINES = ['postgres', 'mysql', 'mariadb'] as const;
export type PaasDatabaseEngine = (typeof PAAS_DATABASE_ENGINES)[number];

export const PAAS_CERTIFICATE_STATUSES = ['pending', 'active', 'failed', 'retrying', 'http_only'] as const;
export type PaasCertificateStatus = (typeof PAAS_CERTIFICATE_STATUSES)[number];

export const PAAS_DATABASE_DESTRUCTIVE_ACTIONS = ['delete', 'reset', 'cleanup'] as const;
export type PaasDatabaseDestructiveAction = (typeof PAAS_DATABASE_DESTRUCTIVE_ACTIONS)[number];

export const PAAS_BACKUP_JOB_STATUSES = ['running', 'succeeded', 'failed'] as const;
export type PaasBackupJobStatus = (typeof PAAS_BACKUP_JOB_STATUSES)[number];
