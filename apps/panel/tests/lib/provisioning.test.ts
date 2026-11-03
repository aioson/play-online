import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  exchangeProvisioningToken,
  type ProvisioningExchangeInput,
  type ProvisioningExchangeResult,
} from '../../lib/aioson-com-client.js';
import type { PanelAuditInput } from '../../lib/audit-emit.js';
import type {
  FirstRunInput,
  FirstRunResult,
  InstallationRow,
  InstallationStoreLike,
} from '../../lib/installation-store.js';
import {
  claimWithProvisioningToken,
  releaseVersion,
  type ClaimDeps,
} from '../../lib/provisioning.js';

// play-online-cloud Phase 2 — CAP-cloud-headless-first-run, AC-cloud-05:
// instalar com um token de provisionamento cria a instalação registrada no
// aioson.com em nome do cliente, vinculada ao workspace quando informado, sem
// primeiro acesso manual; token reutilizado, expirado ou inválido é recusado
// com registro de auditoria e sem sessão. Auditoria em cada ramo.

const TOKEN = 'tok-prov-1';

// ─── harness ────────────────────────────────────────────────────────────────

interface Harness {
  deps: ClaimDeps;
  auditEvents: PanelAuditInput[];
  firstRunCalls: FirstRunInput[];
  exchangeCalls: Array<{ token: string; input: ProvisioningExchangeInput }>;
}

function makeHarness(options: {
  existing?: InstallationRow | null;
  exchangeResult?: ProvisioningExchangeResult;
  firstRunResult?: FirstRunResult;
  env?: NodeJS.ProcessEnv;
}): Harness {
  const auditEvents: PanelAuditInput[] = [];
  const firstRunCalls: FirstRunInput[] = [];
  const exchangeCalls: Array<{ token: string; input: ProvisioningExchangeInput }> = [];

  const installations: InstallationStoreLike = {
    get: async () => options.existing ?? null,
    firstRun: async (input) => {
      firstRunCalls.push(input);
      return (
        options.firstRunResult ?? {
          ok: true,
          installation: { aiosonPlayId: 'store-generated-id' } as InstallationRow,
        }
      );
    },
    linkWorkspace: async () => {
      throw new Error('provisioning never links a workspace after the INSERT');
    },
  };

  return {
    auditEvents,
    firstRunCalls,
    exchangeCalls,
    deps: {
      installations,
      audit: {
        emit: async (input) => {
          auditEvents.push(input);
        },
      },
      exchange: async (token, input) => {
        exchangeCalls.push({ token, input });
        return (
          options.exchangeResult ?? {
            ok: true,
            ownerUserId: 'usr_customer',
            ownerEmail: 'customer@example.com',
            projectId: null,
          }
        );
      },
      env: options.env ?? { ...({} as NodeJS.ProcessEnv), PLAY_RELEASE_VERSION: '1.4.0' },
    },
  };
}

// ─── AC-cloud-05: bootstrap com token ───────────────────────────────────────

describe('claimWithProvisioningToken (AC-cloud-05)', () => {
  it('token válido sem workspace: cria a instalação em nome do cliente e audita panel_provisioned', async () => {
    const h = makeHarness({});

    const result = await claimWithProvisioningToken(TOKEN, h.deps);

    expect(result).toMatchObject({
      ok: true,
      ownerEmail: 'customer@example.com',
      projectId: null,
    });
    // A instalação nasce com o dono que o aioson.com devolveu, e o id que o
    // aioson.com registrou entra na MESMA escrita — não existe segunda escrita
    // em que a linha local e o registro remoto possam discordar.
    const claimedId = result.ok ? result.aiosonPlayId : '';
    expect(h.firstRunCalls).toEqual([
      {
        ownerUserId: 'usr_customer',
        ownerEmail: 'customer@example.com',
        version: '1.4.0',
        aiosonPlayId: claimedId,
      },
    ]);
    // O id enviado ao aioson.com na troca é o mesmo gravado na linha local —
    // é por ele que o vínculo de workspace e a listagem de membros funcionam.
    expect(h.exchangeCalls[0]!.input.aioson_play_id).toBe(claimedId);
    expect(h.auditEvents).toEqual([
      expect.objectContaining({
        action: 'panel_provisioned',
        actorUserId: 'usr_customer',
        result: 'success',
        metadata: { aioson_play_id: claimedId },
      }),
    ]);
  });

  it('token válido com workspace: grava o vínculo ws:<projectId> e audita o projeto', async () => {
    const h = makeHarness({
      exchangeResult: {
        ok: true,
        ownerUserId: 'usr_customer',
        ownerEmail: 'customer@example.com',
        projectId: 'proj_42',
      },
    });

    const result = await claimWithProvisioningToken(TOKEN, h.deps);

    expect(result).toMatchObject({ ok: true, projectId: 'proj_42' });
    // licenca-por-workspace (AC-lpw-09, AC-lpw-11): o workspace entra no INSERT
    // pela coluna `project_id`, junto com o id. O `vps_hostname` não é passado
    // — antes ele levava o atalho `ws:proj_42` e a máquina sumia da tela.
    expect(h.firstRunCalls[0]).toMatchObject({ projectId: 'proj_42' });
    expect(h.firstRunCalls[0]).not.toHaveProperty('vpsHostname');
    expect(h.auditEvents[0]!.metadata).toMatchObject({ project_id: 'proj_42' });
  });

  it.each([
    ['reutilizado', 'token_reused'],
    ['expirado', 'token_expired'],
    ['inválido', 'token_invalid'],
  ] as const)(
    'token %s: não cria nada e audita panel_provision_rejected com a razão',
    async (_label, reason) => {
      const h = makeHarness({
        exchangeResult: { ok: false, reason, errorMessage: `exchange refused: ${reason}` },
      });

      const result = await claimWithProvisioningToken(TOKEN, h.deps);

      expect(result).toMatchObject({ ok: false, reason });
      expect(h.firstRunCalls).toEqual([]);
      expect(h.auditEvents).toEqual([
        expect.objectContaining({
          action: 'panel_provision_rejected',
          actorUserId: 'unknown',
          result: 'fail',
          metadata: { reason },
        }),
      ]);
    },
  );

  it('instalação já reivindicada: recusa ANTES da troca — o token de uso único não é queimado', async () => {
    const h = makeHarness({
      existing: { aiosonPlayId: 'existing' } as InstallationRow,
    });

    const result = await claimWithProvisioningToken(TOKEN, h.deps);

    expect(result).toMatchObject({ ok: false, reason: 'already_claimed' });
    expect(h.exchangeCalls).toEqual([]);
    expect(h.firstRunCalls).toEqual([]);
    expect(h.auditEvents).toEqual([
      expect.objectContaining({
        action: 'panel_provision_rejected',
        metadata: { reason: 'already_claimed' },
      }),
    ]);
  });

  it('corrida perdida depois da troca: audita que o token FOI consumido', async () => {
    const h = makeHarness({ firstRunResult: { ok: false, reason: 'already_claimed' } });

    const result = await claimWithProvisioningToken(TOKEN, h.deps);

    expect(result).toMatchObject({ ok: false, reason: 'already_claimed' });
    expect(h.auditEvents[0]!.errorMessage).toMatch(/token was consumed/);
  });

  it('aioson.com indisponível: recusa auditada e nada criado', async () => {
    const h = makeHarness({
      exchangeResult: {
        ok: false,
        reason: 'aioson_com_unavailable',
        errorMessage: 'fetch failed',
      },
    });

    const result = await claimWithProvisioningToken(TOKEN, h.deps);

    expect(result).toMatchObject({ ok: false, reason: 'aioson_com_unavailable' });
    expect(h.firstRunCalls).toEqual([]);
    expect(h.auditEvents[0]!.action).toBe('panel_provision_rejected');
  });

  it('sem PLAY_RELEASE_VERSION a versão gravada é o marcador de dev', async () => {
    const h = makeHarness({ env: {} as NodeJS.ProcessEnv });

    await claimWithProvisioningToken(TOKEN, h.deps);

    expect(h.firstRunCalls[0]!.version).toBe('0.0.0-dev');
    expect(releaseVersion({} as NodeJS.ProcessEnv)).toBe('0.0.0-dev');
  });
});

// ─── IF-cloud-06: contrato da troca no aioson.com ───────────────────────────

describe('exchangeProvisioningToken (IF-cloud-06)', () => {
  const input: ProvisioningExchangeInput = {
    aioson_play_id: 'play-1',
    platform: 'linux',
    machine_label: 'vps-01',
    app_version: '1.4.0',
  };

  function exchangeWith(response: Response | Error) {
    return exchangeProvisioningToken(TOKEN, input, 'https://sim.example', async () => {
      if (response instanceof Error) throw response;
      return response;
    });
  }

  it('200 devolve o dono e o projeto, consumindo o contrato do provedor', async () => {
    const result = await exchangeWith(
      new Response(
        JSON.stringify({
          owner_user_id: 'usr_customer',
          owner_email: 'customer@example.com',
          project_id: 'proj_42',
        }),
        { status: 200 },
      ),
    );

    expect(result).toEqual({
      ok: true,
      ownerUserId: 'usr_customer',
      ownerEmail: 'customer@example.com',
      projectId: 'proj_42',
    });
  });

  it('project_id nulo vira projectId null (instalação sem workspace)', async () => {
    const result = await exchangeWith(
      new Response(
        JSON.stringify({
          owner_user_id: 'usr_customer',
          owner_email: 'customer@example.com',
          project_id: null,
        }),
        { status: 200 },
      ),
    );

    expect(result).toMatchObject({ ok: true, projectId: null });
  });

  it('410 token_consumed → token_reused (uso único)', async () => {
    const result = await exchangeWith(
      new Response(JSON.stringify({ code: 'token_consumed' }), { status: 410 }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'token_reused' });
  });

  it('410 token_expired → token_expired', async () => {
    const result = await exchangeWith(
      new Response(JSON.stringify({ code: 'token_expired' }), { status: 410 }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'token_expired' });
  });

  it('404 (token desconhecido, resposta uniforme) → token_invalid', async () => {
    const result = await exchangeWith(
      new Response(JSON.stringify({ error: 'token_invalid' }), { status: 404 }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'token_invalid' });
  });

  it('5xx → aioson_com_unavailable (o token pode ser tentado de novo)', async () => {
    const result = await exchangeWith(new Response('boom', { status: 503 }));

    expect(result).toMatchObject({ ok: false, reason: 'aioson_com_unavailable' });
  });

  it('falha de rede não vaza o token na mensagem de erro', async () => {
    const result = await exchangeWith(new Error(`connect refused for ${TOKEN}`));

    expect(result).toMatchObject({ ok: false, reason: 'aioson_com_unavailable' });
    expect(result.ok ? '' : result.errorMessage).not.toContain(TOKEN);
  });

  it('200 com corpo malformado avisa que o token pode ter sido consumido', async () => {
    const result = await exchangeWith(
      new Response(JSON.stringify({ unexpected: true }), { status: 200 }),
    );

    expect(result).toMatchObject({ ok: false, reason: 'aioson_com_unavailable' });
    expect(result.ok ? '' : result.errorMessage).toMatch(/consumed/);
  });
});

// ─── rota POST /api/provision ───────────────────────────────────────────────
//
// A rota roda com o fluxo REAL de `provisioning.ts` por baixo: só o Prisma
// (banco em memória) e o `fetch` da troca (provedor simulado) são as costuras.
// É o mesmo caminho que `install.sh --provision-token` percorre em produção.

const db = vi.hoisted(() => {
  const state = {
    installation: null as null | Record<string, unknown>,
    auditRows: [] as Array<Record<string, unknown>>,
  };
  return {
    state,
    prisma: {
      installation: {
        findFirst: async () => state.installation,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          if (state.installation) {
            throw Object.assign(new Error('unique'), { code: 'P2002' });
          }
          state.installation = { ...data };
          return state.installation;
        },
        update: async ({ data }: { data: Record<string, unknown> }) => {
          state.installation = { ...(state.installation ?? {}), ...data };
          return state.installation;
        },
      },
      installAuditLog: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          state.auditRows.push(data);
          return data;
        },
      },
    },
  };
});

vi.mock('../../lib/db.js', () => ({ prisma: db.prisma }));

const { POST } = await import('../../app/api/provision/route.js');

function provisionRequest(options: {
  auth?: string | null;
  body?: unknown;
}): NextRequest {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.auth) headers['x-internal-auth'] = options.auth;
  return new NextRequest('http://127.0.0.1:3000/api/provision', {
    method: 'POST',
    headers,
    body: JSON.stringify(options.body ?? { token: TOKEN }),
  });
}

describe('POST /api/provision (AC-cloud-05)', () => {
  const SECRET = 'internal-secret-for-tests';
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv('INTERNAL_API_SECRET', SECRET);
    vi.stubEnv('AIOSON_COM_URL', 'https://sim.example');
    vi.stubGlobal('fetch', fetchMock);
    db.state.installation = null;
    db.state.auditRows = [];
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          owner_user_id: 'usr_customer',
          owner_email: 'customer@example.com',
          project_id: null,
        }),
        { status: 200 },
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('sem INTERNAL_API_SECRET a rota é fechada e nada é delegado', async () => {
    vi.stubEnv('INTERNAL_API_SECRET', '');

    const response = await POST(provisionRequest({ auth: SECRET }));

    expect(response.status).toBe(503);
    // `reason`, e não `error`: é o campo que `install.sh` extrai de qualquer
    // corpo de erro para dizer ao operador por que a entrega headless falhou.
    expect(await response.json()).toMatchObject({
      ok: false,
      reason: 'provisioning_not_configured',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.state.installation).toBeNull();
  });

  it('x-internal-auth errado é recusado antes de qualquer troca', async () => {
    const response = await POST(provisionRequest({ auth: 'wrong-secret' }));

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ ok: false, reason: 'unauthorized' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.state.installation).toBeNull();
  });

  it('sem x-internal-auth é recusado', async () => {
    const response = await POST(provisionRequest({ auth: null }));

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('corpo sem token é recusado como inválido, não delegado', async () => {
    const response = await POST(provisionRequest({ auth: SECRET, body: {} }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ ok: false, reason: 'invalid_payload' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('token válido: cria a instalação com o dono do aioson.com, audita, e NENHUMA sessão nasce', async () => {
    const response = await POST(provisionRequest({ auth: SECRET }));

    expect(response.status).toBe(201);
    const body = (await response.json()) as { aioson_play_id: string };
    expect(body).toMatchObject({ ok: true, owner_email: 'customer@example.com' });

    // Causal: a linha existe, com o dono devolvido pela troca e o mesmo id
    // anunciado ao aioson.com.
    expect(db.state.installation).toMatchObject({
      ownerUserId: 'usr_customer',
      ownerEmail: 'customer@example.com',
      aiosonPlayId: body.aioson_play_id,
    });
    expect(db.state.auditRows).toEqual([
      expect.objectContaining({ action: 'panel_provisioned', result: 'success' }),
    ]);
    // O cliente entra depois pelo /login — a rota nunca emite cookie de sessão.
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  // licenca-por-workspace (AC-lpw-09, AC-lpw-11, RULE-lpw-07).
  it('token com workspace grava project_id e preserva o hostname da máquina', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          owner_user_id: 'usr_customer',
          owner_email: 'customer@example.com',
          project_id: 'proj_42',
        }),
        { status: 200 },
      ),
    );

    const response = await POST(provisionRequest({ auth: SECRET }));

    expect(response.status).toBe(201);
    expect(db.state.installation).toMatchObject({ projectId: 'proj_42' });
    const hostname = (db.state.installation as { vpsHostname?: string }).vpsHostname;
    expect(hostname).toBeTruthy();
    expect(hostname).not.toMatch(/^ws:/);
    expect(hostname).not.toContain('proj_42');
  });

  it('token repetido (410 do provedor): 410, auditoria de recusa e nenhuma linha', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ code: 'token_consumed' }), { status: 410 }),
    );

    const response = await POST(provisionRequest({ auth: SECRET }));

    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ ok: false, reason: 'token_reused' });
    expect(db.state.installation).toBeNull();
    expect(db.state.auditRows).toEqual([
      expect.objectContaining({ action: 'panel_provision_rejected', result: 'fail' }),
    ]);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('instalação já reivindicada: 409 sem gastar o token (nenhuma troca sai)', async () => {
    db.state.installation = { aiosonPlayId: 'existing', ownerUserId: 'usr_owner' };

    const response = await POST(provisionRequest({ auth: SECRET }));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ ok: false, reason: 'already_claimed' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(db.state.auditRows).toEqual([
      expect.objectContaining({ action: 'panel_provision_rejected' }),
    ]);
  });

  it('aioson.com fora do ar: 502 e o instalador pode repetir com o mesmo token', async () => {
    fetchMock.mockRejectedValue(new Error('fetch failed'));

    const response = await POST(provisionRequest({ auth: SECRET }));

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      ok: false,
      reason: 'aioson_com_unavailable',
    });
    expect(db.state.installation).toBeNull();
  });
});
