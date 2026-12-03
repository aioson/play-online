export type DockerServiceState = 'running' | 'starting' | 'paused' | 'stopped' | 'missing';
export type DockerPlatformService = 'proxy' | 'panel' | 'core' | 'playApi' | 'auth' | 'portal' | 'database' | 'other';
export type DockerAppService = 'app' | 'worker' | 'database' | 'redis' | 'other';

export interface DockerServiceRow<Role> {
  name: string | null;
  role: Role;
  state: DockerServiceState;
  memoryBytes: number | null;
  worker?: string;
}

export interface DockerServicesSnapshot {
  memory: { totalMb: number; usedMb: number; swapUsedMb: number | null };
  platform: DockerServiceRow<DockerPlatformService>[];
  apps: {
    slug: string;
    name: string;
    rows: DockerServiceRow<DockerAppService>[];
    workbenchKey: string | null;
  }[];
  auth: {
    host: string | null;
    requested: boolean;
    issue: 'exited' | 'database' | 'unreachable' | null;
  };
}

export type DockerServicesViewResult =
  | { kind: 'docker'; snapshot: DockerServicesSnapshot }
  | { kind: 'unavailable' }
  | { kind: 'legacy' };
