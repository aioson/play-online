import type {
  DockerAppService, DockerPlatformService, DockerServiceRow, DockerServiceState, DockerServicesSnapshot,
} from '@aioson-play-online/shared';
import type { PrismaClient } from '@prisma/client';

import type { AuthServiceMonitor } from '../auth-service/monitor.js';
import { PLATFORM_LABEL, PLATFORM_SERVICES } from '../caddy/platform-addresses.js';
import type { HostMetricsReader } from '../maintenance/metrics-history.js';
import { parseDockerSize } from '../maintenance/resource-snapshot.js';
import { nameOf } from '../play-channel/apps-view.js';
import { requiresAuthAddress } from '../play-channel/needs.js';
import { APP_LABEL, ROLE_LABEL } from './app-engine.js';
import type { DockerCommandRunner } from './types.js';
import { WORKER_LABEL } from './worker-engine.js';

const timeoutMs = 6_000;
const platformNames: ReadonlyArray<[Exclude<DockerPlatformService, 'other'>, string]> = [
  ['proxy', 'aioson-proxy'], ['panel', 'aioson-panel'], ['core', 'aioson-core'],
  ['playApi', 'aioson-play-api'], ['auth', PLATFORM_SERVICES.auth.container],
  ['portal', PLATFORM_SERVICES.portal.container], ['database', 'aioson-db'],
];
const appRoles = ['app', 'worker', 'database', 'redis', 'other'] as const;
const fields = ['.Names', '.State', '.Status', ...[APP_LABEL, ROLE_LABEL, WORKER_LABEL, PLATFORM_LABEL].map(
  (label) => '(.Label "' + label + '")',
)];
const listFormat = '[' + fields.map((field) => '{{json ' + field + '}}').join(',') + ']';

interface Container {
  name: string;
  state: DockerServiceState;
  stoppedWithError: boolean;
  app: string;
  role: string;
  worker: string;
}

export class DockerServicesView {
  constructor(
    private readonly docker: DockerCommandRunner,
    private readonly host: HostMetricsReader,
    private readonly prisma: Pick<PrismaClient, 'installation' | 'app'>,
  ) {}

  async read(monitor: Pick<AuthServiceMonitor, 'status'>): Promise<DockerServicesSnapshot> {
    const [containers, host, installation, apps] = await Promise.all([
      this.list(), this.host.read(),
      this.prisma.installation.findFirst({ select: { authHost: true } }),
      this.prisma.app.findMany({
        orderBy: { slug: 'asc' },
        select: { slug: true, manifestSnapshot: true, authBindingId: true,
          appDatabase: { select: { kind: true } }, appRedis: { select: { id: true } } },
      }),
    ]);
    const auth = containers.find((container) => !container.app && container.name === PLATFORM_SERVICES.auth.container);
    const [memory, status] = await Promise.all([
      this.memory(containers),
      auth?.state === 'running' ? monitor.status() : null,
    ]);
    const issue = status?.cause === 'database_unreachable' ? 'database'
      : status?.cause === 'service_unreachable' ? 'unreachable'
        : auth?.stoppedWithError ? 'exited' : null;
    const row = <Role>(role: Role, container?: Container): DockerServiceRow<Role> =>
      container ? { role, name: container.name, state: container.state, memoryBytes: memory.get(container.name) ?? null,
        ...(container.worker ? { worker: container.worker } : {}) }
        : { role, name: null, state: 'missing', memoryBytes: null };

    const platform = platformNames.map(([role, name]) => row<DockerPlatformService>(role,
      containers.find((container) => !container.app && container.name === name)));
    for (const container of containers.filter((entry) => !entry.app)) {
      if (!platform.some(({ name }) => name === container.name)) platform.push(row('other', container));
    }
    const byApp = new Map<string, DockerServiceRow<DockerAppService>[]>(apps.map(({ slug }) => [slug, []]));
    for (const container of containers.filter((entry) => entry.app)) {
      const role = appRoles.find((value) => value === container.role) ?? 'other';
      const rows = byApp.get(container.app) ?? [];
      rows.push(row(role, container));
      byApp.set(container.app, rows);
    }
    const registered = new Map(apps.map((app) => [app.slug, app]));
    return {
      memory: { totalMb: host.memory.totalMb, usedMb: host.memory.usedMb, swapUsedMb: host.memory.swapUsedMb ?? null },
      platform,
      apps: [...byApp].map(([slug, rows]) => {
        const app = registered.get(slug);
        const workbenchKey = app?.appDatabase?.kind === 'container' ? 'app:' + slug : null;
        if (!rows.some(({ role }) => role === 'app')) rows.push(row('app'));
        if (workbenchKey && !rows.some(({ role }) => role === 'database')) rows.push(row('database'));
        if (!rows.some(({ role }) => role === 'redis')) {
          rows.push({ ...row('redis'), state: app?.appRedis ? 'stopped' : 'missing' });
        }
        rows.sort((a, b) => appRoles.indexOf(a.role) - appRoles.indexOf(b.role));
        return { slug, name: nameOf(app?.manifestSnapshot) ?? slug, rows, workbenchKey };
      }),
      auth: { host: installation?.authHost ?? null,
        requested: apps.some((app) => !!app.authBindingId || requiresAuthAddress(app.manifestSnapshot)), issue },
    };
  }

  private async list(): Promise<Container[]> {
    const { stdout } = await this.docker.run(['ps', '--all', '--format', listFormat], { timeoutMs });
    return stdout.trim().split(/\r?\n/).filter(Boolean).flatMap((line) => {
      const [name, rawState, status, app, role, worker, platform] = JSON.parse(line) as string[];
      if (!name || (!app && !platform)) return [];
      const state = rawState === 'running' || rawState === 'paused' ? rawState
        : rawState === 'restarting' ? 'starting' : 'stopped';
      const exitCode = Number(/^Exited \((\d+)\)/.exec(status ?? '')?.[1] ?? 0);
      // Docker stop normally sends SIGTERM (128 + 15).
      return [{ name, state, stoppedWithError: exitCode > 0 && exitCode !== 143, app: app ?? '',
        role: role || (app && name === 'aioson-app-' + app ? 'app' : ''), worker: worker ?? '' }];
    });
  }

  private async memory(containers: Container[]): Promise<Map<string, number>> {
    const names = containers.filter(({ state }) => state === 'running' || state === 'paused').map(({ name }) => name);
    if (!names.length) return new Map();
    const { stdout } = await this.docker.run(['stats', '--no-stream', '--format', '{{.Name}} {{.MemUsage}}', ...names], { timeoutMs });
    const values = new Map<string, number>();
    for (const line of stdout.trim().split(/\r?\n/)) {
      const match = /^(\S+)\s+([\d.]+\s*[A-Za-z]+)\s*\//.exec(line);
      if (match?.[1] && match[2]) values.set(match[1], parseDockerSize(match[2]));
    }
    return values;
  }
}
