// gateway-ia-central Phase 2 — a etapa de IA da instalação
// (CAP-gic-remote-access, CAP-gic-revocation; AC-gic-03, AC-gic-29 do lado do
// core, BR-gic-12, RULE-gic-22).
//
// O router de verdade (`installWizard.advance`/`cancel` por `createCaller`),
// contra um gateway HTTP de mentira que emite, recusa, está fora do ar ou
// aceita a conexão e nunca responde. O que se prova: a instalação nunca espera
// o gateway além do prazo, o endereço do gateway só chega ao app junto com uma
// credencial, e uma credencial emitida para uma instalação que falhou ou foi
// cancelada é revogada.

import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { AiCredentialRevoker, type PendingAiRevocationRow, type PendingAiRevocationStore } from '../../src/ai-platform/revocation.js';
import { appRouter } from '../../src/api/routers/_root.js';
import type { AppServices } from '../../src/api/services.js';
import type { Context } from '../../src/api/trpc.js';
import { decryptWizardFormData, encryptWizardFormData } from '../../src/install-wizard/install-runner.js';
import type {
  CreateSessionInput,
  InstallSessionRow,
  SessionStoreLike,
  UpdateFields,
} from '../../src/install-wizard/session-store.js';
import type { WizardStep } from '../../src/install-wizard/state-machine.js';

const OWNER = 'owner-lanchonete';
const APP = 'atendimento-pwa';
const TENANT_TOKEN = 'pts1.token-do-tenant.assinado';
const ISSUED = 'pac1.credencial-emitida.assinada';
const DEADLINE_MS = 300;

// ---- O gateway de mentira ------------------------------------------------------

type GatewayMode = 'issue' | 'not_served' | 'hang' | 'refuse' | 'proof_reused';

interface SeenRequest {
  url: string;
  authorization: string | undefined;
  body: Record<string, unknown>;
}

let server: Server;
let gatewayUrl: string;
let mode: GatewayMode = 'issue';
const seen: SeenRequest[] = [];

function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = '';
    request.on('data', (chunk) => (raw += chunk));
    request.on('end', () => resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {}));
  });
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    const body = await readBody(request);
    seen.push({ url: request.url ?? '', authorization: request.headers.authorization, body });
    if (mode === 'hang') return; // aceita a conexão e nunca responde
    response.setHeader('content-type', 'application/json');
    if (request.url === '/ai/credentials/revoke') {
      response.end(JSON.stringify({ ok: true, alreadyRevoked: false }));
      return;
    }
    if (mode === 'not_served') {
      response.statusCode = 403;
      response.end(JSON.stringify({ error: 'app_not_served' }));
      return;
    }
    if (mode === 'refuse') {
      response.statusCode = 401;
      response.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }
    if (mode === 'proof_reused') {
      response.statusCode = 403;
      response.end(JSON.stringify({ ok: false, reason: 'proof_reused', message: 'prova de posse já usada' }));
      return;
    }
    response.statusCode = 201;
    response.end(JSON.stringify({ credential: ISSUED }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  gatewayUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

// ---- O store de sessão em memória ----------------------------------------------

class MemorySessionStore implements SessionStoreLike {
  readonly rows = new Map<string, InstallSessionRow>();
  private next = 1n;

  async create(input: CreateSessionInput): Promise<InstallSessionRow> {
    const id = this.next++;
    const row: InstallSessionRow = {
      id,
      sessionId: `sess-${id}`,
      appSlug: input.appSlug,
      manifestVersion: input.manifestVersion,
      step: 'url',
      hostname: null,
      dnsStatus: null,
      formDataEncrypted: null,
      formDataIv: null,
      formDataAuthTag: null,
      requiresAuthEmbedded: input.requiresAuthEmbedded,
      catalogPricing: null,
      aiPlatformState: null,
      resourceEstimate: null,
      ownerUserId: input.ownerUserId,
      tarballPath: null,
      tarballChecksum: null,
      errorMessage: null,
      errorStep: null,
      appId: null,
      startedAt: new Date(),
      completedAt: null,
      updatedAt: new Date(),
    };
    this.rows.set(row.sessionId, row);
    return row;
  }

  async findBySessionId(sessionId: string) {
    const row = this.rows.get(sessionId);
    return row ? { ...row } : null;
  }

  async findActiveBySlug() {
    return null;
  }

  async updateStep(sessionId: string, step: WizardStep, extra?: Partial<UpdateFields>) {
    this.patch(sessionId, { step, ...clean(extra) });
  }

  async complete(sessionId: string, step: 'done' | 'cancelled' | 'error', extra?: Partial<UpdateFields>) {
    this.patch(sessionId, { step, completedAt: new Date(), ...clean(extra) });
  }

  private patch(sessionId: string, values: Partial<InstallSessionRow>) {
    const row = this.rows.get(sessionId);
    if (!row) throw new Error(`no session ${sessionId}`);
    Object.assign(row, values);
  }
}

function clean(extra?: Partial<UpdateFields>): Partial<InstallSessionRow> {
  return Object.fromEntries(Object.entries(extra ?? {}).filter(([, value]) => value !== undefined)) as Partial<InstallSessionRow>;
}

class MemoryRevocationStore implements PendingAiRevocationStore {
  readonly rows: PendingAiRevocationRow[] = [];
  async enqueue(row: Omit<PendingAiRevocationRow, 'id'>) {
    this.rows.push({ ...row, id: BigInt(this.rows.length + 1) });
  }
  async listDue() {
    return [];
  }
  async reschedule() {}
  async remove() {}
}

// ---- Os serviços que o router enxerga -------------------------------------------

const savedEnv = { ...process.env };

/** O endereço público do gateway num VPS: `https://`, atendido pelo servidor de mentira. */
const PUBLIC_GATEWAY = 'https://ia.operadora.test';

/** Leva `https://ia.operadora.test` ao servidor HTTP local; o resto do código não sabe. */
const toLocalGateway: typeof fetch = (input, init) =>
  fetch(String(input).replace(PUBLIC_GATEWAY, gatewayUrl), init);

function makeServices() {
  const sessions = new MemorySessionStore();
  const audit = { log: vi.fn(), logAwait: vi.fn(), flush: vi.fn() };
  const revocations = new MemoryRevocationStore();
  const services = {
    prisma: {
      installation: {
        findFirst: vi.fn(async () => ({ aiosonPlayId: 'play-inst-1', ownerUserId: OWNER })),
      },
      app: { update: vi.fn(async () => ({})) },
    },
    audit,
    wizardSessionStore: sessions,
    wizardLogEmitter: { emit: vi.fn(async () => undefined), readFrom: vi.fn(async () => []) },
    install: { install: vi.fn() },
    installRoot: mkdtempSync(join(tmpdir(), 'gic-wizard-')),
    aiRevoker: new AiCredentialRevoker({ store: revocations, audit }),
    aiPlatformCallOptions: { timeoutMs: DEADLINE_MS, fetchImpl: toLocalGateway },
  } as unknown as AppServices;
  return { services, sessions, audit, revocations };
}

function caller(services: AppServices) {
  const ctx: Context = { services, auth: { authenticated: true }, actor: { kind: 'panel', userId: OWNER } };
  return appRouter.createCaller(ctx);
}

/** Uma sessão pronta para `start_install`, com o formulário de envs do dono. */
async function reviewSession(sessions: MemorySessionStore, formEnv: Record<string, string> = { API_URL: 'https://x.test' }) {
  const session = await sessions.create({ appSlug: APP, manifestVersion: '1.0.0', ownerUserId: OWNER, requiresAuthEmbedded: false });
  await sessions.updateStep(session.sessionId, 'review', encryptWizardFormData(formEnv));
  return session.sessionId;
}

function sessionEnv(sessions: MemorySessionStore, sessionId: string): Record<string, string> {
  const row = sessions.rows.get(sessionId)!;
  return decryptWizardFormData({
    formDataEncrypted: row.formDataEncrypted!,
    formDataIv: row.formDataIv!,
    formDataAuthTag: row.formDataAuthTag!,
  });
}

async function waitFor(check: () => boolean, timeoutMs = 3_000) {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error('condition not reached');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

beforeEach(() => {
  mode = 'issue';
  seen.length = 0;
  process.env.INTERNAL_API_SECRET = 'segredo-interno-do-core-0123456789abcdef';
  process.env.PLAY_AI_GATEWAY_URL = gatewayUrl;
  process.env.PLAY_TENANT_SERVICE_TOKEN = TENANT_TOKEN;
});

afterEach(() => {
  process.env = { ...savedEnv };
});

// ---- Os testes ----------------------------------------------------------------------

describe('a etapa de IA do install (AC-gic-03, RULE-gic-22)', () => {
  it('emitida: o app recebe as duas envs juntas e a sessão guarda "issued"', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);

    const result = await caller(services).installWizard.advance({ sessionId, action: 'start_install' });

    expect(result.step).toBe('installing');
    const env = sessionEnv(sessions, sessionId);
    expect(env).toMatchObject({ PLAY_AI_GATEWAY_URL: gatewayUrl, PLAY_AI_CREDENTIAL: ISSUED, API_URL: 'https://x.test' });
    expect(sessions.rows.get(sessionId)!.aiPlatformState).toBe('issued');
  });

  it.each([
    ['aceita a conexão e nunca responde', 'hang' as const],
    ['está fora do ar', 'down' as const],
  ])('AC-gic-03: com o gateway que %s, a instalação segue dentro do prazo, sem URL sem credencial', async (_label, scenario) => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);
    if (scenario === 'hang') mode = 'hang';
    else process.env.PLAY_AI_GATEWAY_URL = 'http://127.0.0.1:9'; // porta fechada

    const started = Date.now();
    const result = await caller(services).installWizard.advance({ sessionId, action: 'start_install' });
    const elapsed = Date.now() - started;

    expect(result.step).toBe('installing');
    expect(elapsed).toBeLessThan(DEADLINE_MS + 2_000);
    const env = sessionEnv(sessions, sessionId);
    expect(env).not.toHaveProperty('PLAY_AI_GATEWAY_URL');
    expect(env).not.toHaveProperty('PLAY_AI_CREDENTIAL');
    // Nada revertido: o vínculo com o Play segue, só a IA fica para depois.
    expect(env).toMatchObject({ PLAY_HOSTED: 'true', API_URL: 'https://x.test' });
    expect(sessions.rows.get(sessionId)!.aiPlatformState).toBe('no_credential');
  });

  it('AC-gic-29: app que o operador não serve fica sem credencial e marcado "not_served"', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);
    mode = 'not_served';

    await caller(services).installWizard.advance({ sessionId, action: 'start_install' });

    expect(sessionEnv(sessions, sessionId)).not.toHaveProperty('PLAY_AI_GATEWAY_URL');
    expect(sessions.rows.get(sessionId)!.aiPlatformState).toBe('not_served');
  });

  it('um Play sem gateway configurado não pergunta nada e não marca estado', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);
    delete process.env.PLAY_AI_GATEWAY_URL;

    await caller(services).installWizard.advance({ sessionId, action: 'start_install' });

    expect(seen).toEqual([]);
    expect(sessions.rows.get(sessionId)!.aiPlatformState).toBeNull();
  });

  it('o dono não escolhe a credencial de serviço: a do formulário não chega ao app', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions, { PLAY_AI_GATEWAY_URL: 'http://outro', PLAY_AI_CREDENTIAL: 'pac1.inventada' });
    mode = 'hang';

    await caller(services).installWizard.advance({ sessionId, action: 'start_install' });

    const env = sessionEnv(sessions, sessionId);
    expect(env).not.toHaveProperty('PLAY_AI_GATEWAY_URL');
    expect(env).not.toHaveProperty('PLAY_AI_CREDENTIAL');
  });

  it('AC-gic-07 (core): o pedido ao gateway leva só o token do tenant, app e instalação — sem Authorization', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);

    await caller(services).installWizard.advance({ sessionId, action: 'start_install' });

    const issuance = seen.find((request) => request.url === '/ai/credentials')!;
    expect(issuance.authorization).toBeUndefined();
    expect(Object.keys(issuance.body).sort()).toEqual(['appSlug', 'installationId', 'tenantToken']);
    expect(issuance.body).toMatchObject({ appSlug: APP, installationId: 'play-inst-1' });
  });
});

describe('Play em VPS próprio: a credencial vem da prova de posse (Fase 3)', () => {
  const PROOF = { version: 1, kid: 'prod-1', payload: 'eyJ0eXAiOiJhaV9nYXRld2F5X3Byb29mIn0', signature: 'assinatura-da-prova' };

  beforeEach(() => {
    process.env.PLAY_AI_GATEWAY_URL = PUBLIC_GATEWAY;
    delete process.env.PLAY_TENANT_SERVICE_TOKEN;
  });

  it('AC-gic-01: com a prova, o app sobe com as duas envs — sem campo novo no wizard', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);

    const result = await caller(services).installWizard.advance({
      sessionId,
      action: 'start_install',
      aiProof: JSON.stringify(PROOF),
    });

    expect(result.step).toBe('installing');
    const claim = seen.find((request) => request.url === '/ai/credentials/claim')!;
    expect(claim.body).toEqual({ proof: PROOF, installationId: 'play-inst-1', accountId: OWNER, appSlug: APP });
    expect(sessionEnv(sessions, sessionId)).toMatchObject({ PLAY_AI_GATEWAY_URL: PUBLIC_GATEWAY, PLAY_AI_CREDENTIAL: ISSUED });
    expect(sessions.rows.get(sessionId)!.aiPlatformState).toBe('issued');
  });

  it('AC-gic-07 (core): o pedido leva só a prova, instalação, conta e app — sem Authorization; a prova não fica na sessão', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);

    await caller(services).installWizard.advance({ sessionId, action: 'start_install', aiProof: JSON.stringify(PROOF) });

    const claim = seen.find((request) => request.url === '/ai/credentials/claim')!;
    expect(claim.authorization).toBeUndefined();
    expect(Object.keys(claim.body).sort()).toEqual(['accountId', 'appSlug', 'installationId', 'proof']);
    const row = sessions.rows.get(sessionId)!;
    expect(JSON.stringify({ ...row, id: String(row.id) })).not.toContain(PROOF.signature);
    expect(JSON.stringify(sessionEnv(sessions, sessionId))).not.toContain(PROOF.signature);
  });

  it('AC-gic-32: endereço http:// num VPS é recusado — ninguém é chamado e o app instala sem IA', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);
    process.env.PLAY_AI_GATEWAY_URL = gatewayUrl; // http://127.0.0.1:…, sem token de tenant

    const result = await caller(services).installWizard.advance({ sessionId, action: 'start_install', aiProof: JSON.stringify(PROOF) });

    expect(result.step).toBe('installing');
    expect(seen).toEqual([]);
    expect(sessionEnv(sessions, sessionId)).not.toHaveProperty('PLAY_AI_GATEWAY_URL');
    expect(sessions.rows.get(sessionId)!.aiPlatformState).toBeNull();
  });

  it('BR-gic-02: aioson.com disse que a instalação não é do dono — "Instalação não vinculada", sem chamar o gateway', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);

    await caller(services).installWizard.advance({ sessionId, action: 'start_install', aiProofError: 'installation_unavailable' });

    expect(seen).toEqual([]);
    expect(sessions.rows.get(sessionId)!.aiPlatformState).toBe('not_linked');
    expect(sessionEnv(sessions, sessionId)).not.toHaveProperty('PLAY_AI_CREDENTIAL');
  });

  it.each([
    ['sem prova nenhuma', {}],
    ['aioson.com fora do ar', { aiProofError: 'unavailable' as const }],
  ])('%s: a instalação segue e o cartão fica em "Sem credencial"', async (_label, extra) => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);

    const result = await caller(services).installWizard.advance({ sessionId, action: 'start_install', ...extra });

    expect(result.step).toBe('installing');
    expect(seen).toEqual([]);
    expect(sessions.rows.get(sessionId)!.aiPlatformState).toBe('no_credential');
  });

  it('prova recusada pelo gateway (já usada) não emite e fica marcada "refused"', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);
    mode = 'proof_reused';

    await caller(services).installWizard.advance({ sessionId, action: 'start_install', aiProof: JSON.stringify(PROOF) });

    expect(sessions.rows.get(sessionId)!.aiPlatformState).toBe('refused');
    expect(sessionEnv(sessions, sessionId)).not.toHaveProperty('PLAY_AI_GATEWAY_URL');
  });

  it('uma prova acima de 4 096 caracteres é recusada na entrada', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);

    await expect(
      caller(services).installWizard.advance({ sessionId, action: 'start_install', aiProof: 'x'.repeat(4_097) }),
    ).rejects.toThrow();
    expect(sessions.rows.get(sessionId)!.step).toBe('review');
  });
});

describe('credencial emitida para uma instalação que não terminou (BR-gic-12, RULE-gic-09)', () => {
  it('AC-gic-16: a instalação que falha depois da emissão revoga a credencial', async () => {
    const { services, sessions, audit } = makeServices();
    const sessionId = await reviewSession(sessions);

    await caller(services).installWizard.advance({ sessionId, action: 'start_install' });
    // Sem build verificado na sessão, o pipeline falha no primeiro passo; a
    // revogação roda depois, em segundo plano, como no painel de verdade.
    await waitFor(() =>
      audit.log.mock.calls.some(([event]) => (event as { action: string }).action === 'ai_credential_revoked'),
    );

    expect(sessions.rows.get(sessionId)!.step).toBe('error');
    expect(seen.find((request) => request.url === '/ai/credentials/revoke')!.body).toEqual({ credential: ISSUED });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ai_credential_revoked', metadata: expect.objectContaining({ reason: 'install_failed' }) }),
    );
  });

  it('BR-gic-12: cancelar depois da emissão revoga a credencial', async () => {
    const { services, sessions, audit } = makeServices();
    const sessionId = await reviewSession(sessions);
    // A credencial já está na sessão, de uma tentativa anterior.
    await sessions.updateStep(sessionId, 'error', encryptWizardFormData({ PLAY_AI_GATEWAY_URL: gatewayUrl, PLAY_AI_CREDENTIAL: ISSUED }));

    await caller(services).installWizard.cancel({ sessionId, actorUserId: OWNER });

    expect(seen.find((request) => request.url === '/ai/credentials/revoke')!.body).toEqual({ credential: ISSUED });
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ai_credential_revoked',
        actorUserId: OWNER,
        metadata: expect.objectContaining({ reason: 'install_cancelled' }),
      }),
    );
  });

  it('uma nova tentativa sem resposta do gateway não leva ao app a credencial da tentativa que falhou', async () => {
    const { services, sessions } = makeServices();
    const sessionId = await reviewSession(sessions);
    await sessions.updateStep(sessionId, 'error', encryptWizardFormData({ API_URL: 'https://x.test', PLAY_AI_GATEWAY_URL: gatewayUrl, PLAY_AI_CREDENTIAL: ISSUED }));
    mode = 'hang';

    await caller(services).installWizard.advance({ sessionId, action: 'retry' });

    const env = sessionEnv(sessions, sessionId);
    expect(env).not.toHaveProperty('PLAY_AI_CREDENTIAL');
    expect(env).toMatchObject({ API_URL: 'https://x.test' });
  });
});
