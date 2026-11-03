import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// play-vivo — CAP-pv-hosted-heartbeat (AC-pv-06, AC-pv-47): num Play hospedado
// a batida vem do operador. O reconciliador do hosting chama `POST
// /api/heartbeat` com o `PLAY_PROBE_TOKEN` e o estado da instalação; a rota
// autentica e repassa ao core como `background.beat` com origem `operator`.

const PROBE_TOKEN = 'probe-token-for-tests';

const mocks = vi.hoisted(() => ({
  mutationCalls: [] as Array<{ procedure: string; input: unknown }>,
  mutationResult: { ok: true, data: {} } as
    | { ok: true; data: unknown }
    | { ok: false; status: number; errorMessage: string },
}));

vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: vi.fn(async (procedure: string, input: unknown) => {
    mocks.mutationCalls.push({ procedure, input });
    return mocks.mutationResult;
  }),
  queryCall: vi.fn(async () => mocks.mutationResult),
}));

const { POST } = await import('../../app/api/heartbeat/route.js');
const { bearerMatches, probeAuthorized } = await import('../../lib/probe-auth.js');

const BEAT = { beatId: '42', at: '2026-10-01T12:00:01.000Z', coreMs: 12, due: 1, recovered: 0, skipped: 0 };

function beat(authorization?: string, body?: string) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (authorization !== undefined) headers.authorization = authorization;
  return POST(
    new NextRequest('http://tenant:3003/api/heartbeat', {
      method: 'POST',
      headers,
      ...(body !== undefined ? { body } : {}),
    }),
  );
}

describe('POST /api/heartbeat (AC-pv-06, AC-pv-47)', () => {
  beforeEach(() => {
    vi.stubEnv('PLAY_PROBE_TOKEN', PROBE_TOKEN);
    mocks.mutationCalls = [];
    mocks.mutationResult = { ok: true, data: BEAT };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sem token responde 401 e não bate', async () => {
    const response = await beat(undefined, JSON.stringify({ installationState: 'active' }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ ok: false, error: 'unauthorized' });
    expect(mocks.mutationCalls).toHaveLength(0);
  });

  it('token errado responde 401 e não bate', async () => {
    const response = await beat('Bearer outro-token-qualquer', JSON.stringify({ installationState: 'active' }));
    expect(response.status).toBe(401);
    expect(mocks.mutationCalls).toHaveLength(0);
  });

  it('sem PLAY_PROBE_TOKEN no ambiente a batida é recusada mesmo com Bearer vazio', async () => {
    vi.stubEnv('PLAY_PROBE_TOKEN', '');
    const response = await beat('Bearer ', JSON.stringify({ installationState: 'active' }));
    expect(response.status).toBe(401);
    expect(mocks.mutationCalls).toHaveLength(0);
  });

  it('repassa ao core com origem operator e o estado ativo', async () => {
    const response = await beat(`Bearer ${PROBE_TOKEN}`, JSON.stringify({ installationState: 'active' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, installationState: 'active', ...BEAT });
    expect(mocks.mutationCalls).toEqual([
      { procedure: 'background.beat', input: { source: 'operator', installationState: 'active' } },
    ]);
  });

  it('repassa a suspensão: o core para de planejar (AC-pv-06)', async () => {
    const response = await beat(`bearer ${PROBE_TOKEN}`, JSON.stringify({ installationState: 'suspended' }));
    expect(response.status).toBe(200);
    expect(mocks.mutationCalls[0]!.input).toEqual({ source: 'operator', installationState: 'suspended' });
  });

  it('corpo vazio vale como batida ativa; estado desconhecido é 400', async () => {
    expect((await beat(`Bearer ${PROBE_TOKEN}`)).status).toBe(200);
    expect(mocks.mutationCalls[0]!.input).toEqual({ source: 'operator', installationState: 'active' });

    mocks.mutationCalls = [];
    const bad = await beat(`Bearer ${PROBE_TOKEN}`, JSON.stringify({ installationState: 'paused' }));
    expect(bad.status).toBe(400);
    expect((await beat(`Bearer ${PROBE_TOKEN}`, '{nope')).status).toBe(400);
    expect(mocks.mutationCalls).toHaveLength(0);
  });

  it('core fora responde 503 sem inventar a batida', async () => {
    mocks.mutationResult = { ok: false, status: 0, errorMessage: 'internal API unreachable: ECONNREFUSED' };
    const response = await beat(`Bearer ${PROBE_TOKEN}`, JSON.stringify({ installationState: 'active' }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, error: 'core_unreachable' });
  });
});

describe('probe-auth', () => {
  it('compara o Bearer em tempo constante e recusa token ausente ou de outro tamanho', () => {
    expect(bearerMatches(`Bearer ${PROBE_TOKEN}`, PROBE_TOKEN)).toBe(true);
    expect(bearerMatches(`Bearer ${PROBE_TOKEN}x`, PROBE_TOKEN)).toBe(false);
    expect(bearerMatches(PROBE_TOKEN, PROBE_TOKEN)).toBe(false);
    expect(bearerMatches(null, PROBE_TOKEN)).toBe(false);
    expect(bearerMatches('Bearer ', '')).toBe(false);
    expect(probeAuthorized(`Bearer ${PROBE_TOKEN}`, { PLAY_PROBE_TOKEN: PROBE_TOKEN })).toBe(true);
    expect(probeAuthorized(`Bearer ${PROBE_TOKEN}`, {})).toBe(false);
  });
});
