import { request } from 'node:http';

import { inspectDockerNetwork } from './network.js';
import type { DockerCommandRunner, DockerRuntimeHealth, DockerRuntimeHealthCheck } from './types.js';
import { validateVolumeRoot } from './volumes.js';

export interface DockerRuntimeCheckOptions {
  networkName: string;
  volumeRoot: string;
  caddyAdminUrl?: string;
}

export class DockerRuntimeChecker {
  constructor(private readonly runner: DockerCommandRunner) {}

  async check(opts: DockerRuntimeCheckOptions): Promise<DockerRuntimeHealth> {
    const checkedAt = new Date();
    const daemon = await this.checkDaemon(checkedAt);
    const socket = await this.checkSocketPermissions(checkedAt);
    const network = await this.checkNetwork(opts.networkName, checkedAt);
    const volumeRoot = await this.checkVolumeRoot(opts.volumeRoot, checkedAt);
    const proxy = await this.checkProxyReachability(opts.caddyAdminUrl, checkedAt);
    const components = [daemon.component, socket, network, volumeRoot, proxy];
    const hasUnhealthy = components.some((c) => c.status === 'unhealthy');

    return {
      runtime: 'docker',
      status: daemon.component.status === 'unhealthy' ? 'missing' : hasUnhealthy ? 'unhealthy' : 'healthy',
      version: daemon.version,
      components,
    };
  }

  private async checkDaemon(checkedAt: Date): Promise<{ component: DockerRuntimeHealthCheck; version: string | null }> {
    try {
      const result = await this.runner.run(['version', '--format', '{{.Server.Version}}'], {
        timeoutMs: 10_000,
      });
      const version = result.stdout.trim() || null;
      return {
        version,
        component: {
          component: 'daemon',
          status: version ? 'healthy' : 'unknown',
          detail: version,
          checkedAt,
        },
      };
    } catch (err) {
      return {
        version: null,
        component: {
          component: 'daemon',
          status: 'unhealthy',
          detail: redact(String(err instanceof Error ? err.message : err)),
          checkedAt,
        },
      };
    }
  }

  private async checkSocketPermissions(checkedAt: Date): Promise<DockerRuntimeHealthCheck> {
    try {
      await this.runner.run(['info', '--format', '{{json .SecurityOptions}}'], { timeoutMs: 10_000 });
      return {
        component: 'socket_permissions',
        status: 'healthy',
        detail: 'docker info succeeded',
        checkedAt,
      };
    } catch (err) {
      return {
        component: 'socket_permissions',
        status: 'unhealthy',
        detail: redact(String(err instanceof Error ? err.message : err)),
        checkedAt,
      };
    }
  }

  private async checkNetwork(networkName: string, checkedAt: Date): Promise<DockerRuntimeHealthCheck> {
    const result = await inspectDockerNetwork(this.runner, networkName);
    return {
      component: 'internal_network',
      status: result.ok ? 'healthy' : 'unhealthy',
      detail: result.ok ? networkName : redact(result.detail),
      checkedAt,
    };
  }

  private async checkVolumeRoot(volumeRoot: string, checkedAt: Date): Promise<DockerRuntimeHealthCheck> {
    const result = await validateVolumeRoot(volumeRoot);
    return {
      component: 'volume_root',
      status: result.ok ? 'healthy' : 'unhealthy',
      detail: result.ok ? volumeRoot : redact(result.detail),
      checkedAt,
    };
  }

  private async checkProxyReachability(
    caddyAdminUrl: string | undefined,
    checkedAt: Date,
  ): Promise<DockerRuntimeHealthCheck> {
    if (!caddyAdminUrl) {
      return {
        component: 'proxy_reachability',
        status: 'unknown',
        detail: 'Caddy admin URL not configured',
        checkedAt,
      };
    }

    return new Promise((resolve) => {
      const req = request(caddyAdminUrl, { method: 'GET', timeout: 5_000 }, (res) => {
        res.resume();
        resolve({
          component: 'proxy_reachability',
          status: res.statusCode && res.statusCode < 500 ? 'healthy' : 'unhealthy',
          detail: `status=${res.statusCode ?? 'unknown'}`,
          checkedAt,
        });
      });
      req.on('timeout', () => {
        req.destroy();
        resolve({
          component: 'proxy_reachability',
          status: 'unhealthy',
          detail: 'timeout',
          checkedAt,
        });
      });
      req.on('error', (err) => {
        resolve({
          component: 'proxy_reachability',
          status: 'unhealthy',
          detail: redact(err.message),
          checkedAt,
        });
      });
      req.end();
    });
  }
}

function redact(value: string): string {
  return value.replace(/(token|secret|password|authorization)=\S+/gi, '$1=[redacted]');
}
