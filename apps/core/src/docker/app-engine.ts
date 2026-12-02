import { waitUntilReady } from '../pm2-wrapper/tcp-ready.js';
import type {
  AppProcessEngine,
  EngineAppState,
  EngineStartInput,
  EngineStartResult,
} from '../lifecycle/ports.js';
import { DockerCommandError } from './client.js';
import type { DockerCommandRunner } from './types.js';

// play-desktop-vps-bridge (CAP-pdvb-engine, AC-pdvb-02, RULE-pdvb-01/13/16) —
// every app of a VPS installed by the Play desktop runs in a container of its
// own image, on a network of its own:
//
// - the allocated port is published on `127.0.0.1` only: the proxy, on the
//   host's network, is the one thing that dials it;
// - 512 MB of memory unless the app asks for another limit, with no swap on
//   top, so one app cannot starve the VPS;
// - `--restart unless-stopped`, so Docker brings the app back after a crash or
//   a reboot even with the core down; the reconciler counts the crashes and
//   turns the restart off at 5 in 60 s (the crash policy of the PM2 engine);
// - the `journald` driver, which the installer caps at 7 days or 100 MB;
// - no Docker socket, no platform network, no new privileges.
//
// The app's variables reach the container as `-e NAME`, with the values in the
// environment of the `docker` call and never in its arguments (RULE-pdvb-03).

export const DEFAULT_APP_MEMORY_MB = 512;
export const APP_LABEL = 'aioson.app';
export const ROLE_LABEL = 'aioson.role';

export interface AppResourceNames {
  container: string;
  network: string;
  dataVolume: string;
  database: string;
  databaseVolume: string;
  redis: string;
  redisVolume: string;
  imageRepository: string;
}

export function appResourceNames(slug: string): AppResourceNames {
  return {
    container: `aioson-app-${slug}`,
    network: `aioson-app-${slug}`,
    dataVolume: `aioson-app-${slug}-data`,
    database: `aioson-app-${slug}-db`,
    databaseVolume: `aioson-app-${slug}-db`,
    redis: `aioson-app-${slug}-redis`,
    redisVolume: `aioson-app-${slug}-redis`,
    imageRepository: `aioson-app/${slug}`,
  };
}

/** A variable name Docker takes in `-e NAME` and a shell would too. */
/** A variable name the engine hands to Docker as `--env NAME`. */
export const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export interface DockerAppEngineOptions {
  backgroundGateway?: { sync(): Promise<void> };
  expectStop?: (containerId: string) => () => void;
  /** Waits for the published port; injectable so the tests need no socket. */
  waitReady?: (port: number, timeoutMs: number) => Promise<boolean>;
  /** Whether the reconciler parked the app after a crash loop. */
  isCrashed?: (slug: string) => Promise<boolean>;
}

export class DockerAppEngine implements AppProcessEngine {
  private readonly waitReady: (port: number, timeoutMs: number) => Promise<boolean>;
  private readonly isCrashed: (slug: string) => Promise<boolean>;
  private readonly backgroundGateway?: DockerAppEngineOptions['backgroundGateway'];
  private readonly expectStop?: DockerAppEngineOptions['expectStop'];

  constructor(
    private readonly docker: DockerCommandRunner,
    opts: DockerAppEngineOptions = {},
  ) {
    this.waitReady = opts.waitReady ?? ((port, timeoutMs) => waitUntilReady(port, { timeoutMs }));
    this.isCrashed = opts.isCrashed ?? (async () => false);
    this.backgroundGateway = opts.backgroundGateway;
    this.expectStop = opts.expectStop;
  }

  async start(input: EngineStartInput): Promise<EngineStartResult> {
    const names = appResourceNames(input.slug);
    await this.ensureNetwork(input.slug);
    await this.backgroundGateway?.sync();
    await this.removeContainer(names.container);
    const env: Record<string, string> = { ...input.env, PORT: String(input.port), HOST: '0.0.0.0' };
    const created = await this.docker.run(createAppContainerArgs({ ...input, env }), {
      env: Object.fromEntries(Object.entries(env).filter(([name]) => ENV_NAME.test(name))),
      timeoutMs: 60_000,
    });
    const containerId = created.stdout.trim();
    await this.docker.run(['start', names.container], { timeoutMs: 60_000 });
    const ready = await this.waitReady(input.port, input.readyTimeoutMs ?? 30_000);
    return { ready, containerId };
  }

  async resume(slug: string): Promise<void> {
    const { container } = appResourceNames(slug);
    // A container the reconciler parked has its restart turned off.
    await this.docker.run(['update', '--restart', 'unless-stopped', container], { timeoutMs: 30_000 });
    await this.docker.run(['start', container], { timeoutMs: 60_000 });
  }

  async stop(slug: string): Promise<void> {
    const { container } = appResourceNames(slug);
    await this.stopContainer(container, ['stop', '--time', '20', container], 60_000);
  }

  async restart(slug: string): Promise<void> {
    const { container } = appResourceNames(slug);
    await this.docker.run(['update', '--restart', 'unless-stopped', container], { timeoutMs: 30_000 });
    await this.stopContainer(container, ['restart', '--time', '20', container], 90_000);
  }

  async remove(slug: string): Promise<void> {
    await this.removeContainer(appResourceNames(slug).container);
  }

  async state(slug: string): Promise<EngineAppState> {
    let raw: string;
    try {
      raw = (await this.docker.run(['container', 'inspect', '--format', '{{json .State}}', appResourceNames(slug).container])).stdout;
    } catch (err) {
      if (isNoSuchObject(err)) return 'missing';
      throw err;
    }
    const state = JSON.parse(raw) as { Status?: string; Restarting?: boolean; ExitCode?: number; OOMKilled?: boolean };
    if (state.Status === 'running') return 'running';
    if (state.Status === 'restarting' || state.Restarting) return 'starting';
    if (await this.isCrashed(slug)) return 'crashed';
    // Killed from outside (out of memory, `docker kill`) and not brought back.
    if (state.OOMKilled || (state.Status === 'exited' && state.ExitCode !== 0 && state.ExitCode !== 143)) return 'crashed';
    return 'stopped';
  }

  async logs(slug: string, lines: number): Promise<string[]> {
    const count = Math.max(1, Math.min(Math.trunc(lines) || 200, 2000));
    let out: { stdout: string; stderr: string };
    try {
      out = await this.docker.run(['logs', '--tail', String(count), appResourceNames(slug).container], { timeoutMs: 15_000 });
    } catch (err) {
      if (isNoSuchObject(err)) return [];
      throw err;
    }
    // The app's stdout and stderr come back on the two streams of the CLI.
    return `${out.stdout}${out.stderr}`.split('\n').filter((line, index, all) => line !== '' || index < all.length - 1).slice(-count);
  }

  async ensureNetwork(slug: string): Promise<void> {
    await ensureAppNetwork(this.docker, slug);
  }

  private async removeContainer(name: string): Promise<void> {
    try {
      await this.stopContainer(name, ['rm', '--force', name], 60_000);
    } catch (err) {
      if (!isNoSuchObject(err)) throw err;
    }
  }

  private async stopContainer(name: string, command: string[], timeoutMs: number): Promise<void> {
    let cancel: (() => void) | undefined;
    if (this.expectStop) {
      const { stdout } = await this.docker.run(['container', 'inspect', '--format', '{{.Id}} {{.State.Running}}', name]);
      const [id, running] = stdout.trim().split(' ');
      if (id && running === 'true') cancel = this.expectStop(id);
    }
    try { await this.docker.run(command, { timeoutMs }); }
    catch (err) { cancel?.(); throw err; }
  }
}

/**
 * The app's own network, created once. Everything of the app joins it — the
 * app, its database, its Redis, its migrations — so it must exist before the
 * first of them, not only when the app starts.
 */
export async function ensureAppNetwork(docker: DockerCommandRunner, slug: string): Promise<void> {
  const { network } = appResourceNames(slug);
  try {
    await docker.run(['network', 'inspect', network], { timeoutMs: 10_000 });
  } catch (err) {
    if (!isNoSuchObject(err)) throw err;
    await docker.run(['network', 'create', '--driver', 'bridge', '--label', `${APP_LABEL}=${slug}`, network], { timeoutMs: 15_000 });
  }
}

/** The `docker create` of an app: everything that makes it isolated, nothing secret. */
export function createAppContainerArgs(input: EngineStartInput): string[] {
  const names = appResourceNames(input.slug);
  const memory = `${input.memoryMb ?? DEFAULT_APP_MEMORY_MB}m`;
  const args = [
    'create',
    '--name', names.container,
    '--hostname', input.slug,
    '--network', names.network,
    '--publish', `127.0.0.1:${input.port}:${input.port}`,
    '--memory', memory,
    '--memory-swap', memory,
    '--pids-limit', '512',
    '--restart', 'unless-stopped',
    '--security-opt', 'no-new-privileges:true',
    '--log-driver', 'journald',
    '--log-opt', `tag=${names.container}`,
    '--label', `${APP_LABEL}=${input.slug}`,
    '--label', `${ROLE_LABEL}=app`,
  ];
  for (const volume of input.volumes ?? []) args.push('--mount', `type=volume,source=${volume.name},target=${volume.target}`);
  if (input.env['PLAY_BACKGROUND_URL']) args.push('--add-host', 'host.docker.internal:host-gateway');
  for (const name of Object.keys(input.env).sort()) {
    if (ENV_NAME.test(name)) args.push('--env', name);
  }
  args.push(input.image);
  args.push(...(input.command ?? []));
  return args;
}

export function isNoSuchObject(err: unknown): boolean {
  const text = err instanceof DockerCommandError ? `${err.stderr} ${err.message}` : err instanceof Error ? err.message : String(err);
  return /no such (container|object|network|volume|image)|not found/i.test(text);
}
