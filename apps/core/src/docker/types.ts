export interface DockerCommandResult {
  stdout: string;
  stderr: string;
}

export interface DockerCommandRunner {
  run(args: string[], opts?: { timeoutMs?: number }): Promise<DockerCommandResult>;
}

export type DockerHealthComponent =
  | 'daemon'
  | 'socket_permissions'
  | 'internal_network'
  | 'volume_root'
  | 'proxy_reachability';

export type DockerHealthStatus = 'healthy' | 'unhealthy' | 'unknown';

export interface DockerRuntimeHealthCheck {
  component: DockerHealthComponent;
  status: DockerHealthStatus;
  detail: string | null;
  checkedAt: Date;
}

export interface DockerRuntimeHealth {
  runtime: 'docker';
  status: 'missing' | 'healthy' | 'unhealthy';
  version: string | null;
  components: DockerRuntimeHealthCheck[];
}
