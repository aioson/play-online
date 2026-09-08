import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// play-online-cloud Phase 2 — CAP-cloud-health-version, AC-cloud-14: a
// instalação responde a uma sonda autenticada com a saúde dos componentes e a
// versão instalada; sem autenticação a sonda é recusada; o `/health` do core em
// loopback (coberto em apps/core/tests/api) continua sendo o liveness ping.
//
// A agregação vive no core (`installations.health`); a costura aqui é a API
// interna — a rota só autentica com `PLAY_PROBE_TOKEN` e repassa.

const PROBE_TOKEN = 'probe-token-for-tests';

const mocks = vi.hoisted(() => ({
  queryCalls: [] as Array<{ procedure: string; input: unknown }>,
  queryResult: { ok: true, data: {} } as
    | { ok: true; data: unknown }
    | { ok: false; status: number; errorMessage: string },
}));

vi.mock('../../lib/internal-api.js', () => ({
  queryCall: vi.fn(async (procedure: string, input: unknown) => {
    mocks.queryCalls.push({ procedure, input });
    return mocks.queryResult;
  }),
  mutationCall: vi.fn(async () => mocks.queryResult),
}));

const { GET } = await import('../../app/api/health/route.js');

const HEALTH = {
  version: '1.4.0',
  aiosonPlayId: 'play-1',
  busy: false,
  components: { database: 'ok', pm2: 'ok', caddy: 'degraded', auth_service: 'ok' },
  hostnames: ['loja.example.com', 'play.example.com'],
};

function probe(authorization?: string) {
  const headers: Record<string, string> = {};
  if (authorization !== undefined) headers.authorization = authorization;
  return GET(new NextRequest('https://play.example.com/api/health', { headers }));
}

describe('GET /api/health (AC-cloud-14)', () => {
  beforeEach(() => {
    vi.stubEnv('PLAY_PROBE_TOKEN', PROBE_TOKEN);
    mocks.queryCalls = [];
    mocks.queryResult = { ok: true, data: HEALTH };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sonda autenticada devolve a versão instalada e a saúde dos componentes', async () => {
    const response = await probe(`Bearer ${PROBE_TOKEN}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(HEALTH);
    // A resposta é a do agregador do core, pedida à API interna — nunca
    // inventada na rota.
    expect(mocks.queryCalls).toEqual([
      { procedure: 'installations.health', input: null },
    ]);
  });

  it('sem Authorization a sonda é recusada e nada sobre a instalação vaza', async () => {
    const response = await probe();

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, error: 'unauthorized' });
    expect(mocks.queryCalls).toEqual([]);
  });

  it('token errado é recusado sem consultar o core', async () => {
    const response = await probe('Bearer wrong-token');

    expect(response.status).toBe(401);
    expect(mocks.queryCalls).toEqual([]);
  });

  it('esquema que não é Bearer é recusado', async () => {
    const response = await probe(`Basic ${PROBE_TOKEN}`);

    expect(response.status).toBe(401);
    expect(mocks.queryCalls).toEqual([]);
  });

  it('sem PLAY_PROBE_TOKEN no ambiente a sonda não existe — 401 mesmo com token', async () => {
    vi.stubEnv('PLAY_PROBE_TOKEN', '');

    const response = await probe(`Bearer ${PROBE_TOKEN}`);

    expect(response.status).toBe(401);
    expect(mocks.queryCalls).toEqual([]);
  });

  it('core fora do ar: 503 dizendo isso, em vez de inventar saúde', async () => {
    mocks.queryResult = {
      ok: false,
      status: 0,
      errorMessage: 'internal API unreachable: ECONNREFUSED',
    };

    const response = await probe(`Bearer ${PROBE_TOKEN}`);

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, error: 'core_unreachable' });
  });
});
