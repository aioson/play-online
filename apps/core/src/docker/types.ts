export interface DockerCommandResult {
  stdout: string;
  stderr: string;
}

export interface DockerRunOptions {
  timeoutMs?: number;
  /** Extra environment for the `docker` CLI: the values behind `-e NAME` flags. */
  env?: Record<string, string>;
  /** Written to the CLI's stdin (a build context tar, a dump to restore). */
  input?: string | Buffer;
  /** Every chunk the CLI prints, as it prints it (the build log). */
  onOutput?: (chunk: string) => void;
  maxBuffer?: number;
}

export interface DockerCommandRunner {
  run(args: string[], opts?: DockerRunOptions): Promise<DockerCommandResult>;
  /** The CLI's stdout, byte for byte, into a file (a dump, a copied SQLite); stderr comes back. */
  runToFile?(args: string[], file: string, opts?: DockerRunOptions): Promise<{ bytes: number; stderr: string }>;
  /** Streams a file to the CLI's stdin, optionally decoding gzip. */
  runFromFile?(args: string[], file: string, opts?: DockerRunOptions & { gzip?: boolean }): Promise<DockerCommandResult>;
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
