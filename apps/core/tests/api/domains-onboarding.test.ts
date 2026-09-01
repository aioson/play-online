import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// AC-refound-04 (CAP-refound-dns-onboarding) — o guia assistido pergunta ao
// core duas coisas: para qual IP o cliente aponta o DNS (`domains.publicIp`,
// com null quando a detecção falha — BR-refound-08) e se o registro já
// propagou (`domains.probe`). Mesmo padrão dos demais testes de router:
// createCaller sobre services stubados, sem camada HTTP. `node:dns` e
// `node:os` são módulos nativos ESM (não aceitam spyOn), então entram por
// vi.mock com um holder mutável por caso.

const hoisted = vi.hoisted(() => ({
  resolve4: vi.fn<(hostname: string) => Promise<string[]>>(),
  interfaces: vi.fn(),
}));

vi.mock('node:dns/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:dns/promises')>();
  return { ...actual, resolve4: hoisted.resolve4 };
});

vi.mock('node:os', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:os')>();
  return { ...actual, networkInterfaces: hoisted.interfaces };
});

const { appRouter } = await import('../../src/api/routers/_root.js');
type Context = import('../../src/api/trpc.js').Context;
type AppServices = import('../../src/api/services.js').AppServices;

function makeCtx(authenticated = true): Context {
  return {
    services: {
      prisma: {},
      audit: {},
      retentionCron: {},
      pm2: {},
      portAllocator: {},
      install: {},
      uninstall: {},
      restart: {},
      update: {},
      resurrect: {},
      installRoot: '/opt/aioson/play-online',
      caddy: null,
    } as unknown as AppServices,
    auth: { authenticated },
  } as Context;
}

function ipv4(address: string, internal = false) {
  return {
    address,
    netmask: '255.255.255.0',
    family: 'IPv4' as const,
    mac: '00:00:00:00:00:00',
    internal,
    cidr: `${address}/24`,
  };
}

describe('domains onboarding queries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.interfaces.mockReturnValue({});
    hoisted.resolve4.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects unauthenticated callers on both queries', async () => {
    const caller = appRouter.createCaller(makeCtx(false));

    await expect(caller.domains.publicIp()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(
      caller.domains.probe({ hostname: 'app.example.com', expectedIp: '198.51.100.7' }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('AC-refound-04: publicIp reports the configured VPS address', async () => {
    vi.stubEnv('VPS_PUBLIC_IP', '203.0.113.10');

    await expect(appRouter.createCaller(makeCtx()).domains.publicIp()).resolves.toEqual({
      ip: '203.0.113.10',
      source: 'env_override',
    });
  });

  it('AC-refound-04: publicIp falls back to the public interface address', async () => {
    vi.stubEnv('VPS_PUBLIC_IP', '');
    hoisted.interfaces.mockReturnValue({
      lo: [ipv4('127.0.0.1', true)],
      eth0: [ipv4('198.51.100.7')],
    });

    await expect(appRouter.createCaller(makeCtx()).domains.publicIp()).resolves.toEqual({
      ip: '198.51.100.7',
      source: 'network_interface',
    });
  });

  it('BR-refound-08: publicIp answers null instead of guessing when detection fails', async () => {
    vi.stubEnv('VPS_PUBLIC_IP', '');
    hoisted.interfaces.mockReturnValue({
      lo: [ipv4('127.0.0.1', true)],
      eth0: [ipv4('10.0.0.243')],
    });

    await expect(appRouter.createCaller(makeCtx()).domains.publicIp()).resolves.toEqual({
      ip: null,
      source: 'unavailable',
    });
  });

  it('AC-refound-04: probe reports resolved when the record already points at the VPS', async () => {
    hoisted.resolve4.mockResolvedValue(['198.51.100.7']);

    await expect(
      appRouter
        .createCaller(makeCtx())
        .domains.probe({ hostname: 'App.Example.com ', expectedIp: ' 198.51.100.7 ' }),
    ).resolves.toEqual({
      hostname: 'app.example.com',
      status: 'resolved',
      resolvedIps: ['198.51.100.7'],
      expectedIp: '198.51.100.7',
    });
    expect(hoisted.resolve4).toHaveBeenCalledWith('app.example.com');
  });

  it('AC-refound-04: probe reports wrong_ip so the guide can tell the client to fix the record', async () => {
    hoisted.resolve4.mockResolvedValue(['192.0.2.55']);

    await expect(
      appRouter
        .createCaller(makeCtx())
        .domains.probe({ hostname: 'app.example.com', expectedIp: '198.51.100.7' }),
    ).resolves.toMatchObject({ status: 'wrong_ip', resolvedIps: ['192.0.2.55'] });
  });

  it('AC-refound-04: probe reports unresolved while propagation is pending', async () => {
    hoisted.resolve4.mockRejectedValue(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }));

    await expect(
      appRouter
        .createCaller(makeCtx())
        .domains.probe({ hostname: 'app.example.com', expectedIp: '198.51.100.7' }),
    ).resolves.toMatchObject({ status: 'unresolved', resolvedIps: [] });
  });

  it('AC-refound-04: probe rejects a malformed hostname before touching DNS', async () => {
    await expect(
      appRouter
        .createCaller(makeCtx())
        .domains.probe({ hostname: 'http://app.example.com/', expectedIp: '198.51.100.7' }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect(hoisted.resolve4).not.toHaveBeenCalled();
  });
});
