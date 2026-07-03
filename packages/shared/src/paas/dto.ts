import type {
  PaasEnvironmentKind,
  PaasBuildType,
  PaasDatabaseEngine,
  PaasCertificateStatus,
  PaasBackupJobStatus,
  PaasDeploymentJobStatus,
  PaasDeploymentTrigger,
  PaasGitSourceKind,
  PaasProjectStatus,
  PaasRuntimeHealthStatus,
  PaasRuntimeStatus,
  PaasServiceRuntime,
  PaasServiceSourceKind,
  PaasServiceStatus,
  PaasServiceType,
} from './status.js';

export interface PaasProjectDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  status: PaasProjectStatus;
  defaultEnvironmentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaasEnvironmentDto {
  id: string;
  projectId: string;
  slug: string;
  name: string;
  kind: PaasEnvironmentKind;
  status: PaasProjectStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaasServiceDto {
  id: string;
  environmentId: string;
  slug: string;
  name: string;
  type: PaasServiceType;
  runtime: PaasServiceRuntime;
  status: PaasServiceStatus;
  sourceKind: PaasServiceSourceKind | null;
  appId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RuntimeHealthComponentDto {
  component: 'daemon' | 'socket_permissions' | 'internal_network' | 'volume_root' | 'proxy_reachability';
  status: PaasRuntimeHealthStatus;
  detail: string | null;
  checkedAt: Date;
}

export interface RuntimeHealthDto {
  runtime: 'docker';
  status: PaasRuntimeStatus;
  version: string | null;
  components: RuntimeHealthComponentDto[];
}

export interface PaasDeploymentJobDto {
  id: string;
  serviceId: string;
  status: PaasDeploymentJobStatus;
  trigger: PaasDeploymentTrigger;
  sourceKind: PaasGitSourceKind;
  buildType: PaasBuildType;
  branch: string;
  commitSha: string;
  imageRef: string | null;
  containerRef: string | null;
  errorMessage: string | null;
  queuedAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
}

export interface CreateDeploymentServiceDto {
  service: PaasServiceDto;
  deployment: PaasDeploymentJobDto;
}

export interface PaasDatabaseServiceDto {
  id: string;
  serviceId: string;
  engine: PaasDatabaseEngine;
  databaseName: string;
  username: string;
  internalHostname: string;
  internalPort: number;
  volumeName: string;
  containerRef: string | null;
  publicPort: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateManagedDatabaseDto {
  service: PaasServiceDto;
  database: PaasDatabaseServiceDto;
}

export interface ServiceNetworkBindingDto {
  id: string;
  applicationServiceId: string;
  databaseServiceId: string;
  internalHostname: string;
  envVarName: string;
  createdAt: Date;
}

export interface PaasDomainBindingDto {
  id: string;
  serviceId: string;
  hostname: string;
  caddyRouteId: string | null;
  targetHost: string;
  targetPort: number;
  certificateStatus: PaasCertificateStatus;
  boundAt: Date;
  removedAt: Date | null;
}

export interface PaasBackupJobDto {
  id: string;
  databaseServiceId: string;
  status: PaasBackupJobStatus;
  artifactPath: string | null;
  errorMessage: string | null;
  startedAt: Date;
  finishedAt: Date | null;
}

export interface PaasDatabaseLogLineDto {
  sequence: number;
  stream: 'stdout' | 'stderr';
  message: string;
}

export interface PaasDatabaseLogsDto {
  databaseServiceId: string;
  containerRef: string;
  tail: number;
  lines: PaasDatabaseLogLineDto[];
}

export interface PaasCleanupVolumeDto {
  volumeName: string;
  reason?: 'active_database_service' | 'prefix_match';
  databaseServiceId?: string;
  serviceSlug?: string;
}

export interface PaasDatabaseCleanupDto {
  dryRun: boolean;
  volumeNamePrefix: string;
  scannedVolumeCount: number;
  protectedVolumes: PaasCleanupVolumeDto[];
  removableVolumes: PaasCleanupVolumeDto[];
  removedVolumes: PaasCleanupVolumeDto[];
}

export interface PaasResourceContainerDto {
  name: string;
  cpuPercent: number;
  memoryPercent: number;
}

export interface PaasResourceWarningDto {
  kind: 'disk' | 'cpu' | 'memory';
  subject: string;
  value: number;
  threshold: number;
  message: string;
}

export interface PaasResourceSnapshotDto {
  checkedAt: Date;
  dockerDiskUsageBytes: number;
  containers: PaasResourceContainerDto[];
  warnings: PaasResourceWarningDto[];
}
