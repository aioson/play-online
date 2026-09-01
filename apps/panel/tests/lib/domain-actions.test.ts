import { beforeEach, describe, expect, it, vi } from 'vitest';

// AC-refound-04 (CAP-refound-dns-onboarding) — as actions do guia de domínio:
// mostrar o IP do VPS (com null quando a detecção falha — BR-refound-08),
// revalidar a propagação até verde, vincular o hostname ao app e forçar nova
// tentativa de certificado quando o vhost caiu para HTTP-only (BR-refound-01).
// Toda action exige sessão de owner antes de tocar a API interna.

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    result: { ok: true; data: unknown } | { ok: false; errorMessage: string; code?: string };
    calls: Array<{ procedure: string; input: unknown }>;
  } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    result: { ok: true, data: {} },
    calls: [],
  };

  const record = async (procedure: string, input: unknown) => {
    state.calls.push({ procedure, input });
    return state.result;
  };

  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(record),
    queryCall: vi.fn(record),
  };
});

vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: {} }));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
  queryCall: mocks.queryCall,
}));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () =>
    mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {},
  ),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      if (sessionId !== mocks.state.sessionId) return null;
      return mocks.state.activeSession;
    }
  },
}));

import {
  bindDomainAction,
  getDomainStatusAction,
  getPublicIpAction,
  probeHostnameAction,
  retryCertAction,
} from '../../lib/domain-actions.js';

describe('domain onboarding server actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = { ownerUserId: 'usr_owner' };
    mocks.state.result = { ok: true, data: {} };
    mocks.state.calls = [];
  });

  it('AC-refound-04: every action refuses to run without an owner session', async () => {
    mocks.state.sessionId = undefined;

    await expect(getPublicIpAction()).rejects.toMatchObject({ path: '/login' });
    await expect(probeHostnameAction('app.example.com', '198.51.100.7')).rejects.toMatchObject({
      path: '/login',
    });
    await expect(bindDomainAction('demo-app', 'app.example.com', 3310)).rejects.toMatchObject({
      path: '/login',
    });
    await expect(getDomainStatusAction('demo-app')).rejects.toMatchObject({ path: '/login' });
    await expect(retryCertAction('demo-app')).rejects.toMatchObject({ path: '/login' });

    expect(mocks.mutationCall).not.toHaveBeenCalled();
    expect(mocks.queryCall).not.toHaveBeenCalled();
  });

  it('AC-refound-04: getPublicIpAction returns the detected VPS address', async () => {
    mocks.state.result = { ok: true, data: { ip: '203.0.113.10', source: 'env_override' } };

    await expect(getPublicIpAction()).resolves.toEqual({
      ok: true,
      ip: '203.0.113.10',
      source: 'env_override',
    });
    expect(mocks.state.calls).toEqual([{ procedure: 'domains.publicIp', input: undefined }]);
  });

  it('BR-refound-08: a null IP is a successful answer, not an error', async () => {
    mocks.state.result = { ok: true, data: { ip: null, source: 'unavailable' } };

    await expect(getPublicIpAction()).resolves.toEqual({
      ok: true,
      ip: null,
      source: 'unavailable',
    });
  });

  it('AC-refound-04: probing reports each propagation state back to the guide', async () => {
    mocks.state.result = {
      ok: true,
      data: {
        hostname: 'app.example.com',
        status: 'unresolved',
        resolvedIps: [],
        expectedIp: '198.51.100.7',
      },
    };
    await expect(probeHostnameAction('app.example.com', '198.51.100.7')).resolves.toMatchObject({
      ok: true,
      status: 'unresolved',
    });

    mocks.state.result = {
      ok: true,
      data: {
        hostname: 'app.example.com',
        status: 'wrong_ip',
        resolvedIps: ['192.0.2.55'],
        expectedIp: '198.51.100.7',
      },
    };
    await expect(probeHostnameAction('app.example.com', '198.51.100.7')).resolves.toMatchObject({
      ok: true,
      status: 'wrong_ip',
      resolvedIps: ['192.0.2.55'],
    });

    mocks.state.result = {
      ok: true,
      data: {
        hostname: 'app.example.com',
        status: 'resolved',
        resolvedIps: ['198.51.100.7'],
        expectedIp: '198.51.100.7',
      },
    };
    await expect(probeHostnameAction('app.example.com', '198.51.100.7')).resolves.toMatchObject({
      ok: true,
      status: 'resolved',
    });

    expect(mocks.state.calls.map((c) => c.procedure)).toEqual([
      'domains.probe',
      'domains.probe',
      'domains.probe',
    ]);
  });

  it('AC-refound-04: binding sends the app port and normalizes the hostname', async () => {
    mocks.state.result = { ok: true, data: { ok: true, certStatus: 'pending' } };

    await expect(bindDomainAction('demo-app', '  App.Example.COM ', 3310)).resolves.toEqual({
      ok: true,
      certStatus: 'pending',
    });

    expect(mocks.state.calls).toEqual([
      {
        procedure: 'proxy.bind',
        input: {
          slug: 'demo-app',
          hostname: 'app.example.com',
          port: 3310,
          actorUserId: 'usr_owner',
        },
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/domains');
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
  });

  it('AC-refound-04: a hostname already bound elsewhere is reported as a conflict', async () => {
    mocks.state.result = {
      ok: false,
      errorMessage: "hostname 'app.example.com' is already bound",
      code: 'CONFLICT',
    };

    await expect(bindDomainAction('demo-app', 'app.example.com', 3310)).resolves.toMatchObject({
      ok: false,
      conflict: true,
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('BR-refound-01: the HTTP-only fallback state is surfaced and retry forces a new attempt', async () => {
    mocks.state.result = {
      ok: true,
      data: [{ hostname: 'app.example.com', scheme: 'http', certStatus: 'http_only_fallback' }],
    };
    await expect(getDomainStatusAction('demo-app')).resolves.toEqual({
      ok: true,
      domains: [{ hostname: 'app.example.com', scheme: 'http', certStatus: 'http_only_fallback' }],
    });

    mocks.state.result = { ok: true, data: { job: { outcome: 'processed' } } };
    await expect(retryCertAction('demo-app')).resolves.toEqual({ ok: true });

    expect(mocks.state.calls.map((c) => c.procedure)).toEqual(['proxy.status', 'certs.refresh']);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/domains');
  });

  it('surfaces a backend failure instead of pretending the domain is connected', async () => {
    mocks.state.result = { ok: false, errorMessage: 'Caddy admin is not configured' };

    await expect(bindDomainAction('demo-app', 'app.example.com', 3310)).resolves.toEqual({
      ok: false,
      errorMessage: 'Caddy admin is not configured',
      conflict: false,
    });
  });
});

// PROM-11 / métrica "onboarding completável sem SSH": o estado vazio é o estado
// default de uma VPS nova, então é justamente ali que o painel não pode mandar
// o operador para a CLI.
describe('AC-refound-04: os estados vazios de domínio apontam para o guia, não para a CLI', () => {
  const locales = ['pt-BR', 'en'] as const;

  it.each(locales)('%s: o CTA primário de Domínios abre o guia assistido', async (locale) => {
    const messages = (await import(`../../i18n/messages/${locale}.json`)).default;

    expect(messages.domains.empty.primaryCta).toBe(messages.domains.connectCta);
    // O corpo pode dizer que SSH não é necessário; o que não pode é mandar usar
    // a CLI para vincular o hostname.
    expect(messages.domains.empty.body).not.toMatch(/via (a |the )?CLI/i);
    expect(messages.domains.empty.body).not.toMatch(/domain-add/);
  });

  it.each(locales)('%s: o detalhe do app oferece conectar domínio em vez do comando', async (locale) => {
    const messages = (await import(`../../i18n/messages/${locale}.json`)).default;

    expect(messages.apps.detail.domains.connectCta).toBe(messages.domains.connectCta);
    expect(messages.apps.detail.domains).not.toHaveProperty('emptyCliHintSuffix');
    expect(messages.apps.detail.domains.empty).not.toMatch(/domain-add/);
  });
});
