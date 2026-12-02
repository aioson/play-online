import { describe, expect, it } from 'vitest';

import { PANEL_ROUTE_ID, PANEL_UPSTREAM, PanelInternet } from '../../src/caddy/panel-internet.js';

// CAP-pdvb-panel-access (AC-pdvb-39, BR-pdvb-15) — the panel on the internet
// only with a padlock: the first request asks for the certificate without
// serving the panel; the next, with the certificate, opens; closing removes it.

function setup(certificates: Array<{ subjects: string[]; notAfter: Date }> = [], ownerUserId: string | null = 'usr_owner') {
  const routes = new Map<string, unknown>();
  const hosts: Array<string | null> = [];
  const panel = new PanelInternet({
    prisma: {
      appDomain: { findFirst: async ({ where }: { where: { hostname: string } }) => (where.hostname === 'loja.exemplo.com' ? { id: 1n } : null) },
      installation: {
        updateMany: async ({ data }: { data: { panelHost: string | null } }) => { hosts.push(data.panelHost); return { count: 1 }; },
        findFirst: async () => ({ ownerUserId, panelHost: hosts.at(-1) ?? null }),
      },
    } as never,
    admin: {
      getRoute: async (id: string) => (routes.get(id) as never) ?? null,
      deleteRoute: async (id: string) => { routes.delete(id); },
      postRoute: async (route: { '@id': string }) => { routes.set(route['@id'], route); return { routeId: route['@id'] }; },
      replaceRoute: async (route: { '@id': string }) => { routes.set(route['@id'], route); },
    },
    certificates: async () => certificates,
    now: () => new Date('2026-11-29T00:00:00Z'),
  });
  return { panel, routes, hosts };
}

const route = (routes: Map<string, unknown>) => JSON.stringify(routes.get(PANEL_ROUTE_ID) ?? null);

describe('AC-pdvb-39 the panel on the internet', () => {
  it('without a certificate: certificate_missing, the issuing route, nothing of the panel served', async () => {
    const { panel, routes, hosts } = setup();
    expect(await panel.open('painel.exemplo.com')).toMatchObject({ ok: false, code: 'certificate_missing' });
    expect(route(routes)).toContain('static_response');
    expect(route(routes)).not.toContain(PANEL_UPSTREAM);
    expect(hosts).toEqual([]);
  });

  it('with a valid certificate: the host points at the panel and is recorded', async () => {
    const { panel, routes, hosts } = setup([{ subjects: ['painel.exemplo.com'], notAfter: new Date('2027-02-01T00:00:00Z') }]);
    expect(await panel.open('Painel.Exemplo.com')).toEqual({ ok: true, host: 'painel.exemplo.com', open: true });
    expect(route(routes)).toContain(PANEL_UPSTREAM);
    expect(route(routes)).toContain('"protocol":"https"');
    expect(route(routes)).toContain('"/firstrun/*"');
    expect(hosts).toEqual(['painel.exemplo.com']);
  });

  it('AC-pdvb-16 keeps the unclaimed manual panel private', async () => {
    const { panel, routes } = setup([], null);
    expect(await panel.open('painel.exemplo.com')).toMatchObject({ ok: false });
    expect(routes.size).toBe(0);
  });

  it('AC-pdvb-39 updates the recorded state when changing to an uncertified host', async () => {
    const { panel, routes } = setup([{ subjects: ['painel.exemplo.com'], notAfter: new Date('2027-02-01T00:00:00Z') }]);
    await panel.open('painel.exemplo.com');
    expect(await panel.open('outro.exemplo.com')).toMatchObject({ code: 'certificate_missing' });
    expect(await panel.state()).toEqual({ host: null, open: false });
    expect(route(routes)).not.toContain(PANEL_UPSTREAM);
  });

  it('a certificate about to end does not count', async () => {
    const { panel } = setup([{ subjects: ['painel.exemplo.com'], notAfter: new Date('2026-11-29T12:00:00Z') }]);
    expect(await panel.open('painel.exemplo.com')).toMatchObject({ code: 'certificate_missing' });
  });

  it('closing takes the route away', async () => {
    const { panel, routes, hosts } = setup([{ subjects: ['painel.exemplo.com'], notAfter: new Date('2027-02-01T00:00:00Z') }]);
    await panel.open('painel.exemplo.com');
    expect(await panel.close()).toEqual({ ok: true, host: null, open: false });
    expect(routes.has(PANEL_ROUTE_ID)).toBe(false);
    expect(hosts.at(-1)).toBeNull();
  });

  it("an app's address or a name that is not a site is refused", async () => {
    const { panel } = setup();
    expect(await panel.open('loja.exemplo.com')).toMatchObject({ code: 'host_in_use' });
    expect(await panel.open('vps1.localhost')).toMatchObject({ code: 'host_invalid' });
    expect(await panel.open('not a host')).toMatchObject({ code: 'host_invalid' });
  });
});
