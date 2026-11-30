import type { PrismaClient } from '@prisma/client';

import type { CaddyAdminClient, CaddyCertificate } from './admin-client.js';
import { buildSecurityHeaders } from './headers.js';
import { isPublicSiteName, normalizeHost, platformHostOwner } from './platform-addresses.js';

// play-desktop-vps-bridge (CAP-pdvb-panel-access, AC-pdvb-39, BR-pdvb-15) —
// the panel is reached through the tunnel; opening it on the internet is a
// choice, and only with a padlock. The first request for a host without a
// valid certificate answers `certificate_missing` and puts the route that
// makes Caddy issue one — a route that serves nothing of the panel. The next
// request, once the certificate is there, points the host at the panel.
// Closing takes the route away. The same rule serves the CLI of a manual
// install.

export const PANEL_ROUTE_ID = 'aioson-panel-internet';
export const PANEL_UPSTREAM = '127.0.0.1:3003';
/** A certificate this close to its end does not count as a padlock. */
const MIN_REMAINING_MS = 24 * 60 * 60 * 1000;

export type PanelInternetResult =
  | { ok: true; host: string | null; open: boolean }
  | { ok: false; code: 'certificate_missing' | 'host_invalid' | 'host_in_use'; detail: string };

export interface PanelInternetDeps {
  prisma: PrismaClient;
  admin: Pick<CaddyAdminClient, 'postRoute' | 'deleteRoute' | 'getRoute'>;
  /** The certificates Caddy keeps (`listCertificatesFromState(CADDY_STATE_DIR)`). */
  certificates: () => Promise<CaddyCertificate[]>;
  now?: () => Date;
}

export class PanelInternet {
  constructor(private readonly deps: PanelInternetDeps) {}

  async open(rawHost: string): Promise<PanelInternetResult> {
    const host = normalizeHost(rawHost);
    if (!isPublicSiteName(host)) return { ok: false, code: 'host_invalid', detail: `'${host}' is not a public site name` };
    const app = await this.deps.prisma.appDomain.findFirst({ where: { hostname: host, removedAt: null }, select: { id: true } });
    if (app) return { ok: false, code: 'host_in_use', detail: `'${host}' is the address of an app` };
    const platform = await platformHostOwner(this.deps.prisma, host);
    if (platform && platform !== 'panel') return { ok: false, code: 'host_in_use', detail: `'${host}' is the address of the ${platform}` };

    if (!(await this.hasValidCertificate(host))) {
      // The route that gets the certificate issued, serving nothing of the panel.
      await this.putRoute({
        '@id': PANEL_ROUTE_ID,
        match: [{ host: [host] }],
        handle: [{ handler: 'static_response', status_code: 503, body: 'O painel ainda não está aberto neste endereço.' }],
        terminal: true,
      });
      return { ok: false, code: 'certificate_missing', detail: `there is no valid certificate for '${host}' yet; it was asked for` };
    }

    await this.putRoute({
      '@id': PANEL_ROUTE_ID,
      match: [{ host: [host] }],
      handle: [buildSecurityHeaders({}), { handler: 'reverse_proxy', upstreams: [{ dial: PANEL_UPSTREAM }] }],
      terminal: true,
    });
    await this.deps.prisma.installation.updateMany({ data: { panelHost: host } });
    return { ok: true, host, open: true };
  }

  async close(): Promise<PanelInternetResult> {
    await this.deps.admin.deleteRoute(PANEL_ROUTE_ID).catch(() => undefined);
    await this.deps.prisma.installation.updateMany({ data: { panelHost: null } });
    return { ok: true, host: null, open: false };
  }

  async state(): Promise<{ host: string | null; open: boolean }> {
    const installation = await this.deps.prisma.installation.findFirst({ select: { panelHost: true } });
    return { host: installation?.panelHost ?? null, open: Boolean(installation?.panelHost) };
  }

  private async hasValidCertificate(host: string): Promise<boolean> {
    const now = (this.deps.now?.() ?? new Date()).getTime();
    const certificates = await this.deps.certificates().catch(() => []);
    return certificates.some((cert) => cert.subjects.map((s) => s.toLowerCase()).includes(host) && cert.notAfter.getTime() - now > MIN_REMAINING_MS);
  }

  private async putRoute(route: Parameters<CaddyAdminClient['postRoute']>[0]): Promise<void> {
    if (await this.deps.admin.getRoute(PANEL_ROUTE_ID).catch(() => null)) await this.deps.admin.deleteRoute(PANEL_ROUTE_ID);
    await this.deps.admin.postRoute(route);
  }
}
