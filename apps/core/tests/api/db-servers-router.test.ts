import { describe, expect, it, vi } from 'vitest';

import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { ServerActionError } from '../../src/db-servers/server-actions.js';
import type { ServerRowView } from '../../src/db-servers/server-status.js';

// bancos-gerenciados (CAP-bgr-servidores, CAP-bgr-sinais, IF-bgr-09) — the
// procedures of Serviços' database servers through the real router: the rows
// with the install form, the error tokens the panel reads, the dump failure
// as an answer, and "Pede atenção".

const ROWS: ServerRowView[] = [
  { key: 'panel', engine: 'mariadb', packageEngine: null, state: 'panel', version: '10.6.23', usage: { databases: 3 }, reason: 'panel_server', apps: [], job: null, actions: ['detail', 'logs'] },
  { key: 'postgresql', engine: 'postgresql', packageEngine: null, state: 'stopped', version: '14.13', usage: null, reason: null, apps: ['agenda-clinica'], job: null, actions: ['restart'] },
];

function setup() {
  const actions = {
    install: vi.fn(async () => ({ id: '7', state: 'requested' })),
    restart: vi.fn(async () => ({ id: '8', state: 'requested' })),
    uninstall: vi.fn(async () => ({ id: '9', state: 'requested' })),
    changeAdminPassword: vi.fn(async () => undefined),
    setMaxmemory: vi.fn(async (_key: string, mb: number) => ({ maxmemoryMb: mb })),
    logs: vi.fn(async () => 'journal lines'),
  };
  const dbServers = {
    installForm: () => 'vps',
    status: { list: async () => ROWS, row: async (key: string) => ROWS.find((row) => row.key === key) ?? null },
    registry: { get: async (key: string) => (key === 'postgresql' ? { packageName: 'postgresql', port: 5432, dataDir: '/var/lib/postgresql/14/main', unit: 'postgresql@14-main', hasAdminCredential: true, maxmemoryMb: null, installedAt: new Date('2026-10-13T12:00:00Z'), removedAt: null } : null) },
    jobs: { get: async (id: string) => (id === '7' ? { id: '7', state: 'running', step: 'package' } : null) },
    actions,
  };
  const services = { dbServers } as unknown as AppServices;
  const api = appRouter.createCaller({ services, auth: { authenticated: true }, actor: { kind: 'panel', userId: 'usr_owner' } } as Context).dbServers;
  return { api, actions };
}

describe('dbServers', () => {
  it('AC-bgr-20, AC-bgr-22: lists the rows with the install form, and the detail never carries the credential itself', async () => {
    const { api } = setup();
    expect(await api.list()).toEqual({ installForm: 'vps', servers: ROWS });
    const detail = await api.detail({ serverKey: 'postgresql' });
    expect(detail).toMatchObject({ listen: '127.0.0.1:5432', dataDir: '/var/lib/postgresql/14/main', credentialEncrypted: true, packageName: 'postgresql' });
    expect(JSON.stringify(detail)).not.toMatch(/password|secret/i);
  });

  it('install, job, restart and logs reach the actions with the actor', async () => {
    const { api, actions } = setup();
    expect(await api.install({ serverKey: 'postgresql' })).toMatchObject({ id: '7' });
    expect(actions.install).toHaveBeenCalledWith('postgresql', 'usr_owner');
    expect(await api.job({ id: '7' })).toMatchObject({ step: 'package' });
    await expect(api.job({ id: '99' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await api.restart({ serverKey: 'redis-queue' });
    expect(await api.logs({ serverKey: 'panel' })).toEqual({ text: 'journal lines' });
  });

  it('AC-bgr-42: the refusals come back as tokens the panel reads', async () => {
    const { api, actions } = setup();
    actions.uninstall.mockRejectedValueOnce(new ServerActionError('apps_linked', 'apps use it', { apps: ['agenda-clinica', 'crm'] }));
    await expect(api.uninstall({ serverKey: 'postgresql' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', message: 'apps_linked:agenda-clinica,crm' });
    actions.install.mockRejectedValueOnce(new ServerActionError('install_form', 'no', { installForm: 'legacy_vps' }));
    await expect(api.install({ serverKey: 'postgresql' })).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', message: 'install_form:legacy_vps' });
    actions.setMaxmemory.mockRejectedValueOnce(new ServerActionError('maxmemory_range', 'no', { minMb: 101, maxMb: 4095 }));
    await expect(api.setMaxmemory({ serverKey: 'redis-queue', maxmemoryMb: 50 })).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'maxmemory_range:101:4095' });
    await expect(api.setMaxmemory({ serverKey: 'redis-queue', maxmemoryMb: 1.5 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    // 0 and a cap above the VPS reach the domain, which names the limits (the bench sent 0 and got a generic error)
    actions.setMaxmemory.mockRejectedValueOnce(new ServerActionError('maxmemory_range', 'no', { minMb: 1, maxMb: 3999 }));
    await expect(api.setMaxmemory({ serverKey: 'redis-queue', maxmemoryMb: 0 })).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'maxmemory_range:1:3999' });
    actions.setMaxmemory.mockRejectedValueOnce(new ServerActionError('maxmemory_range', 'no', { minMb: 1, maxMb: 3999 }));
    await expect(api.setMaxmemory({ serverKey: 'redis-queue', maxmemoryMb: 2_000_000 })).rejects.toMatchObject({ code: 'BAD_REQUEST', message: 'maxmemory_range:1:3999' });
  });

  it('AC-bgr-42: a dump that fails before deleting the data is an answer with its cause', async () => {
    const { api, actions } = setup();
    actions.uninstall.mockRejectedValueOnce(new ServerActionError('dump_failed', 'the dump failed (disk_full)', { dumpCause: 'disk_full' }));
    expect(await api.uninstall({ serverKey: 'postgresql', purgeData: true, typedName: 'postgresql' })).toEqual({ ok: false, reason: 'dump_failed', cause: 'disk_full', message: 'the dump failed (disk_full)' });
    expect(await api.uninstall({ serverKey: 'postgresql' })).toEqual({ ok: true, job: { id: '9', state: 'requested' } });
    expect(actions.uninstall).toHaveBeenLastCalledWith('postgresql', { purgeData: false }, 'usr_owner');
  });

  it('AC-bgr-25: "Pede atenção" from the rows', async () => {
    const { api } = setup();
    expect(await api.attention()).toEqual({ signals: [{ kind: 'server_down', target: 'postgresql', apps: ['agenda-clinica'], actions: ['restart', 'logs'] }] });
  });
});
