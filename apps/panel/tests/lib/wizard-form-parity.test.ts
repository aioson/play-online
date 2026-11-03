import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// AC-refound-07 (rule crud-surface-integrity) — paridade create-edit no par de
// formulários do canal Catálogo: cada variável de ambiente aceita na criação
// (wizard, step `envs`) continua editável depois (Editar .env), a edição atinge
// o registro certo (o app pelo slug, não o vizinho) e nada é enviado sem sessão
// de owner. O teste dirige as actions reais, não a página.
//
// auth-servico-embarcado Phase 3 (AC-ase-10, AC-ase-11, AC-ase-13) — o step
// de auth do wizard contra IF-ase-04 simulado: o vínculo criado com a origem
// do hostname injeta os VITE_* nos envs antes do start_install; a falha
// tipada bloqueia o avanço; `requires_auth_embedded` avança sem vínculo.

const { AUTH_URL, OWNER_BEARER, BINDING_ID } = vi.hoisted(() => ({
  AUTH_URL: 'https://auth.play.example.com',
  OWNER_BEARER: 'aioson-com-owner-bearer-s3cr3t0',
  BINDING_ID: 'bind-0009',
}));

const mocks = vi.hoisted(() => {
  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    mutationResult: { ok: true; data: unknown } | { ok: false; errorMessage: string };
    /** Resultado por procedure — o fallback continua `mutationResult`. */
    resultsByProcedure: Record<
      string,
      { ok: true; data: unknown } | { ok: false; errorMessage: string }
    >;
    mutations: Array<{ procedure: string; input: unknown }>;
    savedSession: Record<string, unknown>;
    bearer:
      | { ok: true; bearer: string; ownerUserId: string }
      | { ok: false; reason: 'no_session' | 'expired' | 'misconfigured' };
    fetchQueue: Array<Response | Error>;
    fetchCalls: Array<{ url: string; init?: RequestInit }>;
  } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    mutationResult: { ok: true, data: {} },
    resultsByProcedure: {},
    mutations: [],
    savedSession: {},
    bearer: { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' },
    fetchQueue: [],
    fetchCalls: [],
  };

  const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
    state.fetchCalls.push({ url: String(url), init });
    const next = state.fetchQueue.shift();
    if (!next) throw new Error('no response queued');
    if (next instanceof Error) throw next;
    return next;
  });

  return {
    state,
    fetchImpl,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.mutations.push({ procedure, input });
      return state.resultsByProcedure[procedure] ?? state.mutationResult;
    }),
    queryCall: vi.fn(async (procedure: string, input: unknown) => {
      state.mutations.push({ procedure, input });
      return state.resultsByProcedure[procedure] ?? state.mutationResult;
    }),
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
  getSession: vi.fn(async () => ({
    ...(mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {}),
    save: async () => {
      mocks.state.savedSession = { ...mocks.state.savedSession };
    },
  })),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId(sessionId: string) {
      if (sessionId !== mocks.state.sessionId) return null;
      return mocks.state.activeSession;
    }
  },
}));
vi.mock('../../lib/owner-bearer.js', () => ({
  resolveOwnerBearer: vi.fn(async () => mocks.state.bearer),
}));
vi.mock('../../lib/installation-store.js', () => ({
  PrismaInstallationStore: class {
    async get() {
      return { aiosonPlayId: 'inst-play-0001' };
    }
  },
}));

import { envFieldsForForm } from '../../components/features/wizard/DatabaseStep.js';
import { saveAppEnvAction } from '../../lib/env-actions.js';
import {
  advanceWizardAuthStep,
  advanceWizardStep,
  prepareWizardSession,
} from '../../lib/wizard-actions.js';

const CREATE_FIELDS = ['APP_KEY', 'SMTP_HOST', 'FEATURE_FLAG'] as const;

describe('catalog install: create-edit field parity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = { ownerUserId: 'usr_owner' };
    mocks.state.mutationResult = { ok: true, data: {} };
    mocks.state.resultsByProcedure = {};
    mocks.state.mutations = [];
  });

  it('AC-refound-07: every env accepted at install stays editable afterwards, on the right app', async () => {
    // Create — the wizard collects the envs and hands them to the core, which
    // encrypts them before they reach the database.
    mocks.state.mutationResult = { ok: true, data: { sessionId: 'sess-1', step: 'review' } };
    const created = await advanceWizardStep('sess-1', 'skip_auth', {
      env: { APP_KEY: 'k-created', SMTP_HOST: 'smtp.example.com', FEATURE_FLAG: 'on' },
    });
    expect(created).toEqual({ ok: true, step: 'review' });

    const createCall = mocks.state.mutations.at(-1)!;
    expect(createCall.procedure).toBe('installWizard.advance');
    const createdEnv = (createCall.input as { data: { env: Record<string, string> } }).data.env;
    expect(Object.keys(createdEnv).sort()).toEqual([...CREATE_FIELDS].sort());

    // Edit — the same keys go through the .env editor of one specific app.
    mocks.state.mutationResult = {
      ok: true,
      data: { slug: 'demo-app', envPath: '/opt/demo-app/.env', fieldCount: 3, restarted: 'restarted' },
    };
    const saved = await saveAppEnvAction(
      'demo-app',
      [
        { key: 'APP_KEY', value: 'k-edited' },
        { key: 'SMTP_HOST', value: 'smtp.example.com' },
        { key: 'FEATURE_FLAG', value: 'off' },
      ],
      true,
    );
    expect(saved).toMatchObject({ ok: true, restarted: 'restarted' });

    const editCall = mocks.state.mutations.at(-1)!;
    expect(editCall.procedure).toBe('apps.env.set');
    const editInput = editCall.input as { slug: string; values: Record<string, string> };

    // The edit hit the app it was asked to edit, and no field silently dropped.
    expect(editInput.slug).toBe('demo-app');
    expect(Object.keys(editInput.values).sort()).toEqual([...CREATE_FIELDS].sort());
    expect(editInput.values.APP_KEY).toBe('k-edited');
    expect(editInput.values.FEATURE_FLAG).toBe('off');

    // Only the edited app's pages are revalidated — a neighbour keeps its cache.
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/demo-app');
    expect(mocks.revalidatePath).not.toHaveBeenCalledWith('/apps/other-app');
  });

  it('AC-refound-07: blank keys never reach persistence as empty rows', async () => {
    mocks.state.mutationResult = {
      ok: true,
      data: { slug: 'demo-app', envPath: '/opt/demo-app/.env', fieldCount: 1, restarted: 'skipped_by_caller' },
    };

    await saveAppEnvAction(
      'demo-app',
      [
        { key: '  ', value: 'orphan' },
        { key: ' APP_KEY ', value: 'trimmed' },
      ],
      false,
    );

    const input = mocks.state.mutations.at(-1)!.input as { values: Record<string, string> };
    expect(input.values).toEqual({ APP_KEY: 'trimmed' });
  });

  it('AC-refound-07: both halves of the pair refuse to run without an owner session', async () => {
    mocks.state.sessionId = undefined;

    await expect(prepareWizardSession('sess-1')).rejects.toMatchObject({ path: '/login' });
    await expect(
      advanceWizardStep('sess-1', 'advance', { env: { APP_KEY: 'x' } }),
    ).rejects.toMatchObject({ path: '/login' });
    await expect(
      saveAppEnvAction('demo-app', [{ key: 'APP_KEY', value: 'x' }], false),
    ).rejects.toMatchObject({ path: '/login' });

    expect(mocks.mutationCall).not.toHaveBeenCalled();
  });

  it('AC-refound-02: prepare returns the env form of the published build', async () => {
    mocks.state.mutationResult = {
      ok: true,
      data: {
        checksum: 'a'.repeat(64),
        envFields: [
          {
            key: 'APP_KEY',
            defaultValue: 'changeme',
            description: 'required chave da app',
            section: 'Core',
            isSecret: true,
            isRequired: true,
          },
        ],
        envSections: ['Core'],
        vpsPartial: true,
        vpsPartialNotes: 'Sem envio de e-mail no VPS.',
        requiresAuthEmbedded: false,
      },
    };

    const result = await prepareWizardSession('sess-1');

    // IF-cloud-01: o Bearer do dono viaja no prepare para o download ser
    // autenticado no aioson.com (AC-cloud-01).
    expect(mocks.state.mutations.at(-1)).toEqual({
      procedure: 'installWizard.prepare',
      input: { sessionId: 'sess-1', ownerBearer: OWNER_BEARER },
    });
    expect(result.ok).toBe(true);
    expect(result.data?.envFields.map((f) => f.key)).toEqual(['APP_KEY']);
    expect(result.data?.vpsPartial).toBe(true);
  });

  // banco-do-app (AC-bda-01, AC-bda-02) — the form the wizard seeds from the
  // `.env.example` and the patch it sends when leaving Envs.
  it('AC-bda-01: with a database planned, DATABASE_URL is neither in the form nor in the patch', async () => {
    const declared = [
      { key: 'DATABASE_URL', defaultValue: '' },
      { key: 'APP_KEY', defaultValue: 'changeme' },
    ];
    const values = Object.fromEntries(envFieldsForForm(declared, 'play_server').map((f) => [f.key, f.defaultValue]));
    mocks.state.mutationResult = { ok: true, data: { sessionId: 'sess-1', step: 'database' } };

    const result = await advanceWizardStep('sess-1', 'advance', { env: values });

    expect(result).toEqual({ ok: true, step: 'database' });
    const env = (mocks.state.mutations.at(-1)!.input as { data: { env: Record<string, string> } }).data.env;
    expect(env).toEqual({ APP_KEY: 'changeme' });
    expect(env).not.toHaveProperty('DATABASE_URL');
  });

  it('AC-bda-02: without a plan, DATABASE_URL is a field and travels like any other', async () => {
    const declared = [{ key: 'DATABASE_URL', defaultValue: 'file:./data.db' }];
    const values = Object.fromEntries(envFieldsForForm(declared, null).map((f) => [f.key, f.defaultValue]));
    mocks.state.mutationResult = { ok: true, data: { sessionId: 'sess-1', step: 'auth' } };

    await advanceWizardStep('sess-1', 'advance', { env: values });

    const env = (mocks.state.mutations.at(-1)!.input as { data: { env: Record<string, string> } }).data.env;
    expect(env).toEqual({ DATABASE_URL: 'file:./data.db' });
  });

  it('AC-refound-02: a prepare failure is reported instead of advancing the wizard', async () => {
    mocks.state.mutationResult = {
      ok: false,
      errorMessage: 'marketplace download failed (checksum_mismatch)',
    };

    const result = await prepareWizardSession('sess-1');

    expect(result).toEqual({
      ok: false,
      errorMessage: 'marketplace download failed (checksum_mismatch)',
    });
  });
});

describe('catalog install: wizard auth binding step (CAP-ase-app-binding)', () => {
  const wizardSession = (overrides: Record<string, unknown> = {}) => ({
    ok: true as const,
    data: {
      sessionId: 'sess-1',
      appSlug: 'flow-deck',
      manifestVersion: '1.0.0',
      step: 'auth',
      hostname: 'deck.example.com',
      requiresAuthEmbedded: false,
      errorMessage: null,
      errorStep: null,
      ...overrides,
    },
  });

  const bindingResponse = () =>
    new Response(JSON.stringify({ binding_id: BINDING_ID }), {
      status: 201,
      headers: { 'content-type': 'application/json' },
    });

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mocks.fetchImpl);
    process.env.AIOSON_AUTH_URL = AUTH_URL;

    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = { ownerUserId: 'usr_owner' };
    mocks.state.bearer = { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' };
    mocks.state.mutationResult = { ok: true, data: {} };
    mocks.state.resultsByProcedure = {
      'installWizard.get': wizardSession(),
      'installWizard.advance': { ok: true, data: { sessionId: 'sess-1', step: 'review' } },
    };
    mocks.state.mutations = [];
    mocks.state.fetchQueue = [];
    mocks.state.fetchCalls = [];
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.AIOSON_AUTH_URL;
  });

  it('AC-ase-10: the auth step creates the binding with the hostname origin and injects non-empty VITE envs before start_install', async () => {
    mocks.state.fetchQueue = [bindingResponse()];

    const result = await advanceWizardAuthStep('sess-1', { APP_KEY: 'k-created' });

    expect(result).toEqual({ ok: true, step: 'review' });

    // IF-ase-04 com o Bearer do dono e a origem pública do hostname do app.
    const [call] = mocks.state.fetchCalls;
    expect(call!.url).toBe(`${AUTH_URL}/api/auth/admin/bindings`);
    expect((call!.init?.headers as Record<string, string>)['authorization']).toBe(
      `Bearer ${OWNER_BEARER}`,
    );
    const body = JSON.parse(String(call!.init?.body)) as Record<string, unknown>;
    expect(body['app_slug']).toBe('flow-deck');
    expect(body['allowed_origins']).toEqual(['https://deck.example.com']);

    // O advance levou os envs coletados + os dois VITE_* não vazios.
    const advance = mocks.state.mutations.find((m) => m.procedure === 'installWizard.advance')!;
    const env = (advance.input as { data: { env: Record<string, string> } }).data.env;
    expect(env['APP_KEY']).toBe('k-created');
    expect(env['VITE_AIOSON_AUTH_URL']).toBe(AUTH_URL);
    expect(env['VITE_AIOSON_AUTH_BINDING_ID']).toBe(BINDING_ID);
    expect(env['VITE_AIOSON_AUTH_URL']).not.toBe('');
    expect(env['VITE_AIOSON_AUTH_BINDING_ID']).not.toBe('');
  });

  it.each([
    ['owner session missing', () => (mocks.state.bearer = { ok: false, reason: 'no_session' }), 'no_session'],
    ['auth service down', () => mocks.state.fetchQueue.push(new Error('ECONNREFUSED')), 'unavailable'],
    ['bearer rejected', () => mocks.state.fetchQueue.push(new Response('nope', { status: 401 })), 'rejected'],
  ])('AC-ase-11: %s blocks the advance with the typed cause', async (_label, arrange, reason) => {
    arrange();

    const result = await advanceWizardAuthStep('sess-1', { APP_KEY: 'k' });

    expect(result).toEqual({ ok: false, reason });
    // O wizard não avançou: a falha nunca é engolida (AC-ase-11).
    expect(
      mocks.state.mutations.filter((m) => m.procedure === 'installWizard.advance'),
    ).toHaveLength(0);
  });

  it('AC-ase-13: requires_auth_embedded advances without any binding and without VITE injection', async () => {
    mocks.state.resultsByProcedure['installWizard.get'] = wizardSession({
      requiresAuthEmbedded: true,
    });

    const result = await advanceWizardAuthStep('sess-1', { APP_KEY: 'k' });

    expect(result).toEqual({ ok: true, step: 'review' });
    expect(mocks.state.fetchCalls).toHaveLength(0);

    const advance = mocks.state.mutations.find((m) => m.procedure === 'installWizard.advance')!;
    const env = (advance.input as { data: { env: Record<string, string> } }).data.env;
    expect(env).toEqual({ APP_KEY: 'k' });
  });
});
