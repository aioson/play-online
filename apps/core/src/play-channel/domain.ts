import type { PrismaClient } from '@prisma/client';

import type { CaddyProxy } from '../caddy/proxy.js';
import type { CertJobStoreLike } from '../cert-jobs/prisma-adapter.js';
import { AppNotFoundError } from './apps-view.js';
import { PlayChannelRefusal } from './publish.js';

// play-desktop-vps-bridge (CAP-pdvb-domains, AC-pdvb-36, BR-pdvb-22) —
// `PUT /apps/{id}/domain`: the address of an app's site. The route goes to the
// proxy the same way the panel's domain flow puts it, and the certificate is
// asked for at once. A host that is not a site name is `host_invalid`; a host
// another app has is `host_in_use`, and that app keeps it. The same host on
// the same app answers as it is; a new host replaces the old one.

const INITIAL_CERT_RETRY_MS = 60_000;

export interface DomainDeps {
  prisma: PrismaClient;
  proxy: Pick<CaddyProxy, 'bind' | 'unbind'>;
  certJobs?: Pick<CertJobStoreLike, 'enqueue'>;
}

export class AppDomains {
  constructor(private readonly deps: DomainDeps) {}

  async set(id: string, rawHost: string, actorUserId: string): Promise<{ host: string; tls: boolean }> {
    const host = rawHost.trim().toLowerCase().replace(/\.$/, '');
    const app = await this.deps.prisma.app.findUnique({
      where: { slug: id },
      select: {
        id: true,
        slug: true,
        ports: { select: { port: true }, orderBy: { id: 'asc' }, take: 1 },
        domains: { where: { removedAt: null }, select: { hostname: true, certStatus: true } },
      },
    });
    if (!app) throw new AppNotFoundError(id);
    const current = app.domains.find((domain) => domain.hostname === host);
    if (current) return { host, tls: current.certStatus === 'issued' };
    const port = app.ports[0]?.port;
    if (!port) throw new PlayChannelRefusal('unknown', `the app ${id} has no port`, 500);

    const bound = await this.deps.proxy.bind({ slug: app.slug, hostname: host, port, actorUserId });
    if (!bound.ok) {
      if (bound.reason === 'invalid_hostname') throw new PlayChannelRefusal('host_invalid', bound.errorMessage, 400);
      if (bound.reason === 'hostname_taken') throw new PlayChannelRefusal('host_in_use', bound.errorMessage, 409);
      if (bound.reason === 'app_not_found') throw new AppNotFoundError(id);
      throw new PlayChannelRefusal('unknown', bound.errorMessage, 503);
    }
    await this.deps.certJobs?.enqueue({
      appId: app.id,
      appDomainId: bound.appDomainId,
      hostname: host,
      challenge: 'http_01',
      nextRetryAt: new Date(Date.now() + INITIAL_CERT_RETRY_MS),
    }).catch(() => undefined);
    // One address per site through the Play: the previous one leaves.
    for (const old of app.domains) {
      await this.deps.proxy.unbind({ slug: app.slug, hostname: old.hostname, actorUserId }).catch(() => undefined);
    }
    return { host, tls: false };
  }
}
