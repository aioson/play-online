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
  resolveCname: vi.fn<(hostname: string) => Promise<string[]>>(),
  interfaces: vi.fn(),
}));

vi.mock('node:dns/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:dns/promises')>();
  return { ...actual, resolve4: hoisted.resolve4, resolveCname: hoisted.resolveCname };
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
    hoisted.resolveCname.mockResolvedValue([]);
    // Every case declares the mode it exercises; the default is the
    // installation of today, with no edge in front of it.
    vi.stubEnv('PLAY_EDGE_TARGET', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects unauthenticated callers on every query', async () => {
    const caller = appRouter.createCaller(makeCtx(false));

    await expect(caller.domains.publicIp()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(caller.domains.target()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(
      caller.domains.probe({
        hostname: 'app.example.com',
        expected: { kind: 'ip', value: '198.51.100.7' },
      }),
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
      appRouter.createCaller(makeCtx()).domains.probe({
        hostname: 'App.Example.com ',
        expected: { kind: 'ip', value: ' 198.51.100.7 ' },
      }),
    ).resolves.toEqual({
      hostname: 'app.example.com',
      status: 'resolved',
      resolvedValues: ['198.51.100.7'],
      expected: { kind: 'ip', value: '198.51.100.7' },
      proxied: false,
    });
    expect(hoisted.resolve4).toHaveBeenCalledWith('app.example.com');
  });

  it('AC-pdvb-36: the probe answers resolved and proxied for Cloudflare IPs with the proxy on', async () => {
    hoisted.resolve4.mockResolvedValue(['104.21.32.1', '172.67.140.20']);

    await expect(
      appRouter.createCaller(makeCtx()).domains.probe({
        hostname: 'loja.example.com',
        expected: { kind: 'ip', value: '198.51.100.7' },
      }),
    ).resolves.toEqual({
      hostname: 'loja.example.com',
      status: 'resolved',
      resolvedValues: ['104.21.32.1', '172.67.140.20'],
      expected: { kind: 'ip', value: '198.51.100.7' },
      proxied: true,
    });
  });

  it('AC-refound-04: probe reports wrong_ip so the guide can tell the client to fix the record', async () => {
    hoisted.resolve4.mockResolvedValue(['192.0.2.55']);

    await expect(
      appRouter.createCaller(makeCtx()).domains.probe({
        hostname: 'app.example.com',
        expected: { kind: 'ip', value: '198.51.100.7' },
      }),
    ).resolves.toMatchObject({ status: 'wrong_ip', resolvedValues: ['192.0.2.55'] });
  });

  it('AC-refound-04: probe reports unresolved while propagation is pending', async () => {
    hoisted.resolve4.mockRejectedValue(Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }));

    await expect(
      appRouter.createCaller(makeCtx()).domains.probe({
        hostname: 'app.example.com',
        expected: { kind: 'ip', value: '198.51.100.7' },
      }),
    ).resolves.toMatchObject({ status: 'unresolved', resolvedValues: [] });
  });

  it('AC-refound-04: probe rejects a malformed hostname before touching DNS', async () => {
    await expect(
      appRouter.createCaller(makeCtx()).domains.probe({
        hostname: 'http://app.example.com/',
        expected: { kind: 'ip', value: '198.51.100.7' },
      }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect(hoisted.resolve4).not.toHaveBeenCalled();
  });
});

// play-online-cloud Phase 2 (CAP-cloud-managed-hint, AC-cloud-07, BR-cloud-10,
// IF-cloud-04) — `domains.target` is what the guide asks before drawing the DNS
// record, and `domains.probe` validates whichever record it drew. The pair has
// exactly two modes and the mode is decided by one variable of IF-cloud-07:
// with `PLAY_EDGE_TARGET` the client publishes a CNAME to the edge, without it
// the guide is byte-for-byte the one of today (AC-refound-04).
describe('domains target and probe in edge mode (AC-cloud-07)', () => {
  const EDGE = 'edge.play.aioson.com';

  beforeEach(() => {
    vi.clearAllMocks();
    hoisted.interfaces.mockReturnValue({});
    hoisted.resolve4.mockResolvedValue([]);
    hoisted.resolveCname.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('AC-cloud-07: without an edge target the guide still points at the public IP', async () => {
    vi.stubEnv('PLAY_EDGE_TARGET', '');
    vi.stubEnv('VPS_PUBLIC_IP', '203.0.113.10');

    await expect(appRouter.createCaller(makeCtx()).domains.target()).resolves.toEqual({
      kind: 'ip',
      ip: '203.0.113.10',
      source: 'env_override',
    });
  });

  it('BR-refound-08: the IP mode still answers null instead of guessing', async () => {
    vi.stubEnv('PLAY_EDGE_TARGET', '');
    vi.stubEnv('VPS_PUBLIC_IP', '');
    hoisted.interfaces.mockReturnValue({ lo: [ipv4('127.0.0.1', true)] });

    await expect(appRouter.createCaller(makeCtx()).domains.target()).resolves.toEqual({
      kind: 'ip',
      ip: null,
      source: 'unavailable',
    });
  });

  it('AC-cloud-07: with an edge target the guide points at the CNAME, never at the IP', async () => {
    vi.stubEnv('PLAY_EDGE_TARGET', `  ${EDGE.toUpperCase()}  `);
    vi.stubEnv('VPS_PUBLIC_IP', '203.0.113.10');

    await expect(appRouter.createCaller(makeCtx()).domains.target()).resolves.toEqual({
      kind: 'cname',
      target: EDGE,
    });
  });

  it('AC-cloud-07: the root-terminated form of the edge target is the same target', async () => {
    vi.stubEnv('PLAY_EDGE_TARGET', `${EDGE}.`);

    await expect(appRouter.createCaller(makeCtx()).domains.target()).resolves.toEqual({
      kind: 'cname',
      target: EDGE,
    });
  });

  it('IF-cloud-07: a malformed edge target is refused naming the variable', async () => {
    vi.stubEnv('PLAY_EDGE_TARGET', 'https://edge.play.aioson.com/');

    await expect(appRouter.createCaller(makeCtx()).domains.target()).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
      message: expect.stringContaining('PLAY_EDGE_TARGET'),
    });
  });

  it('AC-cloud-07: probe validates CNAME propagation against the edge', async () => {
    hoisted.resolveCname.mockResolvedValue([`${EDGE}.`]);

    await expect(
      appRouter.createCaller(makeCtx()).domains.probe({
        hostname: 'Cliente.Example.com',
        expected: { kind: 'cname', value: `${EDGE}.` },
      }),
    ).resolves.toEqual({
      hostname: 'cliente.example.com',
      status: 'resolved',
      resolvedValues: [EDGE],
      expected: { kind: 'cname', value: EDGE },
    });
    expect(hoisted.resolveCname).toHaveBeenCalledWith('cliente.example.com');
    expect(hoisted.resolve4).not.toHaveBeenCalled();
  });

  it('AC-cloud-07: probe reports wrong_target when the CNAME points elsewhere', async () => {
    hoisted.resolveCname.mockResolvedValue(['edge.competitor.example.net']);

    await expect(
      appRouter.createCaller(makeCtx()).domains.probe({
        hostname: 'cliente.example.com',
        expected: { kind: 'cname', value: EDGE },
      }),
    ).resolves.toMatchObject({
      status: 'wrong_target',
      resolvedValues: ['edge.competitor.example.net'],
    });
  });

  it('AC-cloud-07: probe reports unresolved while the CNAME has not propagated', async () => {
    hoisted.resolveCname.mockRejectedValue(
      Object.assign(new Error('ENODATA'), { code: 'ENODATA' }),
    );

    await expect(
      appRouter.createCaller(makeCtx()).domains.probe({
        hostname: 'cliente.example.com',
        expected: { kind: 'cname', value: EDGE },
      }),
    ).resolves.toMatchObject({ status: 'unresolved', resolvedValues: [] });
  });

  it('IF-cloud-04: probe refuses an expectation kind outside the enum', async () => {
    await expect(
      appRouter.createCaller(makeCtx()).domains.probe({
        hostname: 'cliente.example.com',
        expected: { kind: 'txt', value: EDGE },
      } as unknown as { hostname: string; expected: { kind: 'cname'; value: string } }),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect(hoisted.resolveCname).not.toHaveBeenCalled();
    expect(hoisted.resolve4).not.toHaveBeenCalled();
  });
});
