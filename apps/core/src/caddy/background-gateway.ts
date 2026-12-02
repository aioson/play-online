import { isDeepStrictEqual } from 'node:util';
import { BACKGROUND_API_PATH, BACKGROUND_GATEWAY_HOST } from '../background/app-secret.js';
import { APP_LABEL, appResourceNames } from '../docker/app-engine.js';
import type { DockerCommandRunner } from '../docker/types.js';
import type { CaddyAdminClient } from './admin-client.js';
import type { CaddyRoute } from './types.js';

export const BACKGROUND_LISTENER_PORT = 5182;
const ROUTE_ID = 'play-online-background';

export function buildBackgroundRoute(ranges: string[]): CaddyRoute {
  return {
    '@id': ROUTE_ID,
    handle: [{
      handler: 'subroute',
      routes: [
        ...(ranges.length ? [{
          match: [{
            host: [BACKGROUND_GATEWAY_HOST],
            path: [BACKGROUND_API_PATH, `${BACKGROUND_API_PATH}/*`],
            remote_ip: { ranges },
            protocol: 'http',
          }],
          handle: [{ handler: 'reverse_proxy', upstreams: [{ dial: `127.0.0.1:${BACKGROUND_LISTENER_PORT}` }] }],
        }] : []),
        {
          match: [{ host: [BACKGROUND_GATEWAY_HOST] }],
          handle: [{ handler: 'static_response', status_code: 404 }],
        },
      ],
    }],
  };
}

export class BackgroundGateway {
  private pending = Promise.resolve();

  constructor(private readonly docker: DockerCommandRunner, private readonly caddy: CaddyAdminClient) {}

  sync(excludeSlug?: string): Promise<void> {
    const next = this.pending.then(() => this.update(excludeSlug));
    this.pending = next.catch(() => undefined);
    return next;
  }

  private async update(excludeSlug?: string): Promise<void> {
    const { stdout } = await this.docker.run(['network', 'ls', '--filter', `label=${APP_LABEL}`, '--format', '{{.ID}}']);
    const ids = stdout.trim().split(/\s+/).filter(Boolean);
    const ranges = ids.length ? await this.subnets(ids, excludeSlug) : [];
    const route = buildBackgroundRoute(ranges);
    const current = await this.caddy.getRoute(route['@id']);
    if (current && isDeepStrictEqual(current.handle, route.handle)) return;
    if (current && this.caddy.replaceRoute) await this.caddy.replaceRoute(route);
    else {
      if (current) await this.caddy.deleteRoute(route['@id']);
      await this.caddy.postRoute(route);
    }
  }

  private async subnets(ids: string[], excludeSlug?: string): Promise<string[]> {
    const { stdout } = await this.docker.run(['network', 'inspect', ...ids]);
    const networks = JSON.parse(stdout) as { Name: string; IPAM: { Config: { Subnet?: string }[] | null } }[];
    const excluded = excludeSlug ? appResourceNames(excludeSlug).network : null;
    return [...new Set(networks.filter(({ Name }) => Name !== excluded)
      .flatMap((network) => (network.IPAM.Config ?? []).flatMap(({ Subnet }) => Subnet ? [Subnet] : [])))].sort();
  }
}
