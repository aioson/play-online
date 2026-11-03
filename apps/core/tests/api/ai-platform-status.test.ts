// gateway-ia-central Phase 2 — o cartão "IA da plataforma" e "Reconectar IA"
// (CAP-gic-owner-state; AC-gic-23, AC-gic-24, AC-gic-29, RULE-gic-01).
//
// O estado sai do mesmo lugar que o app consulta: o saldo, lido com a
// credencial do próprio app, num gateway HTTP de mentira. A reconexão passa
// pelo router de verdade (`createCaller`), grava o `.env` real num diretório
// temporário e reinicia pelo mesmo `pm2.applyEnv` do `apps.env.set`.

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveAiPlatformStatus } from '../../src/ai-platform/status.js';
import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { FsEnvWriter } from '../../src/lifecycle/runners/env-writer.js';

const OLD = 'pac1.credencial-antiga.assinada';
const NEW = 'pac1.credencial-nova.assinada';

interface BalanceReply {
  status: number;
  body: Record<string, unknown>;
}

const balanceOk = (overrides: Record<string, unknown> = {}, connectionReady = true): BalanceReply => ({
  status: 200,
  body: {
    ok: true,
    connectionReady,
    balance: {
      allowanceTotal: 1000,
      allowanceRemaining: 700,
      extraRemaining: 0,
      pendingDeliveries: 0,
      subscriptionActive: true,
      exhausted: false,
      operatorSuspended: false,
      ...overrides,
    },
  },
});

let server: Server;
let gatewayUrl: string;
let issueMode: 'issue' | 'not_served' | 'hang' = 'issue';
let balanceReply: BalanceReply = balanceOk();
const credentialsAsked: Array<Record<string, unknown>> = [];

beforeAll(async () => {
  server = createServer((request, response) => {
    let raw = '';
    request.on('data', (chunk) => (raw += chunk));
    request.on('end', () => {
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      response.setHeader('content-type', 'application/json');
      if (request.url === '/ai/usage/balance') {
        response.statusCode = balanceReply.status;
        response.end(JSON.stringify(balanceReply.body));
        return;
      }
      credentialsAsked.push(body);
      if (issueMode === 'hang') return;
      if (issueMode === 'not_served') {
        response.statusCode = 403;
        response.end(JSON.stringify({ error: 'app_not_served' }));
        return;
      }
      response.statusCode = 201;
      response.end(JSON.stringify({ credential: NEW }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  gatewayUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const savedEnv = { ...process.env };

beforeEach(() => {
  issueMode = 'issue';
  balanceReply = balanceOk();
  credentialsAsked.length = 0;
  process.env.PLAY_AI_GATEWAY_URL = gatewayUrl;
  process.env.PLAY_TENANT_SERVICE_TOKEN = 'pts1.token-do-tenant.assinado';
});

afterEach(() => {
  process.env = { ...savedEnv };
});

/** Um app instalado: o diretório com o `.env` que o install escreveu. */
function installedApp(env: Record<string, string>, aiPlatformState: string | null = null) {
  const installDir = mkdtempSync(join(tmpdir(), 'gic-status-'));
  writeFileSync(
    join(installDir, '.env'),
    Object.entries(env)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n') + '\n',
  );
  return { slug: 'atendimento-pwa', installDir, aiPlatformState };
}

const withCredential = () => installedApp({ PORT: '4100', PLAY_AI_GATEWAY_URL: gatewayUrl, PLAY_AI_CREDENTIAL: OLD });
const status = (app: ReturnType<typeof installedApp>) => resolveAiPlatformStatus(app, { callOptions: { timeoutMs: 300 } });

describe('o estado do cartão (AC-gic-23)', () => {
  it.each([
    ['ativa', balanceOk(), 'active'],
    ['sem assinatura do app', balanceOk({ subscriptionActive: false }), 'no_subscription'],
    ['franquia e extras esgotados', balanceOk({ exhausted: true, allowanceRemaining: 0 }), 'exhausted'],
    ['pausada pelo fornecedor — mesmo sem assinatura', balanceOk({ operatorSuspended: true, subscriptionActive: false }), 'paused'],
    ['indisponível: operador sem Conexão LLM', balanceOk({}, false), 'unavailable'],
    ['não vinculada: posse perdida', { status: 403, body: { ok: false, reason: 'credential_revoked', detail: 'ownership_lost' } }, 'not_linked'],
    ['sem credencial: a credencial foi revogada', { status: 403, body: { ok: false, reason: 'credential_revoked', detail: 'revoked' } }, 'no_credential'],
    ['sem credencial: o selo não vale mais', { status: 401, body: { error: 'unauthorized' } }, 'no_credential'],
    ['oculto: o operador tirou o app da lista', { status: 403, body: { ok: false, reason: 'credential_revoked', detail: 'app_not_served' } }, 'hidden'],
  ] as const)('AC-gic-23: %s', async (_label, reply, expected) => {
    balanceReply = reply;
    expect(await status(withCredential())).toBe(expected);
  });

  it('AC-gic-23: operador inalcançável é "Indisponível", dentro do prazo', async () => {
    const app = installedApp({ PLAY_AI_GATEWAY_URL: 'http://127.0.0.1:9', PLAY_AI_CREDENTIAL: OLD });
    expect(await status(app)).toBe('unavailable');
  });

  it('AC-gic-23: sem credencial num Play com gateway é "Sem credencial" — o app instalado antes desta versão', async () => {
    expect(await status(installedApp({ PORT: '4100' }))).toBe('no_credential');
    expect(await status(installedApp({ PORT: '4100' }, 'no_credential'))).toBe('no_credential');
  });

  it('AC-gic-29: app que o operador não serve não mostra cartão', async () => {
    expect(await status(installedApp({ PORT: '4100' }, 'not_served'))).toBe('hidden');
  });

  it('um Play sem gateway configurado não mostra cartão', async () => {
    delete process.env.PLAY_AI_GATEWAY_URL;
    expect(await status(installedApp({ PORT: '4100' }))).toBe('hidden');
  });
});

// ---- Pelo router --------------------------------------------------------------------

/** Num VPS o endereço é `https://`; o servidor de mentira responde por ele. */
const PUBLIC_GATEWAY = 'https://ia.operadora.test';
const toLocalGateway: typeof fetch = (input, init) => fetch(String(input).replace(PUBLIC_GATEWAY, gatewayUrl), init);

function makeServices(app: ReturnType<typeof installedApp> & { status?: string }) {
  const rows = [{ id: 7n, slug: app.slug, installDir: app.installDir, status: app.status ?? 'running', aiPlatformState: app.aiPlatformState, ports: [{ port: 4100 }] }];
  const applyEnv = vi.fn(async () => ({ ok: true, ready: true }));
  const audit = { log: vi.fn(), logAwait: vi.fn(), flush: vi.fn() };
  const services = {
    prisma: {
      app: {
        findUnique: vi.fn(async ({ where }: { where: { slug: string } }) => rows.find((row) => row.slug === where.slug) ?? null),
        update: vi.fn(async ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const row = rows.find((candidate) => candidate.id === where.id)!;
          Object.assign(row, data);
          return row;
        }),
      },
      installation: { findFirst: vi.fn(async () => ({ aiosonPlayId: 'play-inst-1', ownerUserId: 'dono' })) },
    },
    envWriter: new FsEnvWriter(),
    pm2: { applyEnv },
    audit,
    installRoot: '/opt/aioson/play-online',
    aiPlatformCallOptions: { timeoutMs: 300, fetchImpl: toLocalGateway },
  } as unknown as AppServices;
  const ctx: Context = { services, auth: { authenticated: true }, actor: { kind: 'panel', userId: 'dono' } };
  return { caller: appRouter.createCaller(ctx), rows, applyEnv, audit };
}

describe('apps.aiPlatformStatus (IF-gic-08, RULE-gic-01)', () => {
  it('devolve só o nome do estado — nem credencial nem endereço', async () => {
    const { caller } = makeServices(withCredential());
    const result = await caller.apps.aiPlatformStatus({ slug: 'atendimento-pwa' });

    expect(result).toEqual({ state: 'active' });
    expect(JSON.stringify(result)).not.toContain(OLD);
    expect(JSON.stringify(result)).not.toContain(gatewayUrl);
  });

  it('app inexistente é NOT_FOUND', async () => {
    const { caller } = makeServices(withCredential());
    await expect(caller.apps.aiPlatformStatus({ slug: 'nao-existe' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('apps.reconnectAiPlatform — "Reconectar IA" (AC-gic-24)', () => {
  it('AC-gic-24: nova credencial no .env, o resto intacto, app reiniciado, auditado sem a credencial', async () => {
    const app = installedApp({ PORT: '4100', API_URL: 'https://x.test' }, 'no_credential');
    const { caller, rows, applyEnv, audit } = makeServices(app);

    const result = await caller.apps.reconnectAiPlatform({ slug: 'atendimento-pwa', actorUserId: 'dono' });

    expect(result).toEqual({ ok: true, restarted: true, state: 'active' });
    const written = readFileSync(join(app.installDir, '.env'), 'utf8');
    expect(written).toContain(`PLAY_AI_CREDENTIAL=${NEW}`);
    expect(written).toContain(`PLAY_AI_GATEWAY_URL=${gatewayUrl}`);
    expect(written).toContain('API_URL=https://x.test');
    expect(rows[0]!.aiPlatformState).toBe('issued');
    expect(applyEnv).toHaveBeenCalledWith(expect.objectContaining({ slug: 'atendimento-pwa', port: 4100 }));
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'ai_platform_reconnected', actorUserId: 'dono' }));
    expect(JSON.stringify(audit.log.mock.calls)).not.toContain(NEW);
    // Pediu pelo mesmo caminho do install: o token do tenant, o app e a instalação.
    expect(credentialsAsked).toEqual([
      { tenantToken: 'pts1.token-do-tenant.assinado', appSlug: 'atendimento-pwa', installationId: 'play-inst-1' },
    ]);
  });

  it('um app parado ganha a credencial e não é reiniciado', async () => {
    const app = { ...installedApp({ PORT: '4100' }, 'no_credential'), status: 'stopped' };
    const { caller, applyEnv } = makeServices(app);

    const result = await caller.apps.reconnectAiPlatform({ slug: 'atendimento-pwa', actorUserId: 'dono' });

    expect(result).toMatchObject({ ok: true, restarted: false });
    expect(applyEnv).not.toHaveBeenCalled();
  });

  it('AC-gic-29: o operador não serve o app — grava o estado, não mexe no .env e não reinicia', async () => {
    issueMode = 'not_served';
    const app = installedApp({ PORT: '4100' }, 'no_credential');
    const { caller, rows, applyEnv } = makeServices(app);

    const result = await caller.apps.reconnectAiPlatform({ slug: 'atendimento-pwa', actorUserId: 'dono' });

    expect(result).toMatchObject({ ok: false, reason: 'not_served' });
    expect(rows[0]!.aiPlatformState).toBe('not_served');
    expect(readFileSync(join(app.installDir, '.env'), 'utf8')).not.toContain('PLAY_AI_');
    expect(applyEnv).not.toHaveBeenCalled();
  });

  it('AC-gic-24: operador sem responder — o motivo volta, dentro do prazo, sem mexer em nada', async () => {
    issueMode = 'hang';
    const app = installedApp({ PORT: '4100' }, 'no_credential');
    const { caller, applyEnv } = makeServices(app);

    const started = Date.now();
    const result = await caller.apps.reconnectAiPlatform({ slug: 'atendimento-pwa', actorUserId: 'dono' });

    expect(Date.now() - started).toBeLessThan(2_300);
    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
    expect(applyEnv).not.toHaveBeenCalled();
  });
});

describe('Play em VPS próprio — a reconexão com prova de posse (Fase 3, IF-gic-08)', () => {
  const PROOF = { version: 1, kid: 'prod-1', payload: 'cGF5bG9hZA', signature: 'assinatura' };

  beforeEach(() => {
    process.env.PLAY_AI_GATEWAY_URL = PUBLIC_GATEWAY;
    delete process.env.PLAY_TENANT_SERVICE_TOKEN;
  });

  it('apps.aiProofTarget: num VPS, a audiência do gateway e a instalação; no hospedado, nada', async () => {
    const { caller } = makeServices(withCredential());
    expect(await caller.apps.aiProofTarget()).toEqual({
      target: { audience: 'https://ia.operadora.test', aiosonPlayId: 'play-inst-1' },
    });

    process.env.PLAY_AI_GATEWAY_URL = `${PUBLIC_GATEWAY}/`;
    expect((await caller.apps.aiProofTarget()).target?.audience).toBe(PUBLIC_GATEWAY);

    process.env.PLAY_TENANT_SERVICE_TOKEN = 'pts1.token-do-tenant.assinado';
    expect(await caller.apps.aiProofTarget()).toEqual({ target: null });

    delete process.env.PLAY_TENANT_SERVICE_TOKEN;
    process.env.PLAY_AI_GATEWAY_URL = 'http://ia.operadora.test';
    expect(await caller.apps.aiProofTarget()).toEqual({ target: null });
  });

  it('AC-gic-24 (VPS): a prova vira credencial, gravada e com reinício — pedida com instalação e conta do Play', async () => {
    const app = installedApp({ PORT: '4100' }, 'no_credential');
    const { caller, rows, applyEnv } = makeServices(app);

    const result = await caller.apps.reconnectAiPlatform({
      slug: 'atendimento-pwa',
      actorUserId: 'dono',
      aiProof: JSON.stringify(PROOF),
    });

    expect(result).toMatchObject({ ok: true, restarted: true });
    expect(credentialsAsked).toEqual([
      { proof: PROOF, installationId: 'play-inst-1', accountId: 'dono', appSlug: 'atendimento-pwa' },
    ]);
    expect(readFileSync(join(app.installDir, '.env'), 'utf8')).toContain(`PLAY_AI_GATEWAY_URL=${PUBLIC_GATEWAY}`);
    expect(rows[0]!.aiPlatformState).toBe('issued');
    expect(applyEnv).toHaveBeenCalled();
  });

  it('sem prova, a reconexão num VPS pede a prova e não mexe em nada', async () => {
    const app = installedApp({ PORT: '4100' }, 'no_credential');
    const { caller, rows, applyEnv } = makeServices(app);

    const result = await caller.apps.reconnectAiPlatform({ slug: 'atendimento-pwa', actorUserId: 'dono' });

    expect(result).toMatchObject({ ok: false, reason: 'proof_required' });
    expect(credentialsAsked).toEqual([]);
    expect(rows[0]!.aiPlatformState).toBe('no_credential');
    expect(applyEnv).not.toHaveBeenCalled();
  });

  it('BR-gic-02: aioson.com disse que a instalação não é do dono — o cartão passa a "Instalação não vinculada"', async () => {
    const app = installedApp({ PORT: '4100' }, 'no_credential');
    const { caller, rows } = makeServices(app);

    const result = await caller.apps.reconnectAiPlatform({
      slug: 'atendimento-pwa',
      actorUserId: 'dono',
      aiProofError: 'installation_unavailable',
    });

    expect(result).toMatchObject({ ok: false, reason: 'refused' });
    expect(rows[0]!.aiPlatformState).toBe('not_linked');
    expect(await caller.apps.aiPlatformStatus({ slug: 'atendimento-pwa' })).toEqual({ state: 'not_linked' });
    expect(credentialsAsked).toEqual([]);
  });
});
