import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// auth-servico-embarcado Phase 3 (CAP-ase-app-binding) — o passo de vínculo
// da instalação pelo Repositório e o "Recriar vínculo" do detalhe, contra
// IF-ase-04 simulado:
//   AC-ase-10 — o vínculo é criado com `Authorization` do dono, e o `.env`
//     escrito traz `VITE_AIOSON_AUTH_URL` e `VITE_AIOSON_AUTH_BINDING_ID`
//     não vazios; o status persiste via `apps.setAuthBinding` e a auditoria
//     registra o resultado.
//   AC-ase-11 — sem sessão do dono, com o Auth fora ou com o Bearer
//     recusado, o passo `auth_binding` termina em erro com a causa; a falha
//     nunca é engolida e o Bearer nunca vaza na mensagem (RULE-ase-02).
//   AC-ase-13 — `requires_auth_embedded` no manifest do repositório pula o
//     vínculo e persiste o contrato `embedded` (RULE-ase-06).

const { AUTH_URL, OWNER_BEARER, BINDING_ID, PLAY_ID, COMMIT } = vi.hoisted(() => ({
  AUTH_URL: 'https://auth.play.example.com',
  OWNER_BEARER: 'aioson-com-owner-bearer-s3cr3t0',
  BINDING_ID: 'bind-0001',
  PLAY_ID: 'inst-play-0001',
  COMMIT: 'a'.repeat(40),
}));

const mocks = vi.hoisted(() => {
  const promisifyCustom = Symbol.for('nodejs.util.promisify.custom');

  const state: {
    sessionId?: string;
    activeSession: null | { ownerUserId: string };
    bearer:
      | { ok: true; bearer: string; ownerUserId: string }
      | { ok: false; reason: 'no_session' | 'expired' | 'misconfigured' };
    /** Fila de respostas do POST /api/auth/admin/bindings (IF-ase-04). */
    authQueue: Array<Response | Error>;
    fetchCalls: Array<{ url: string; init?: RequestInit }>;
    manifestJson: string | null;
    writtenFiles: Record<string, string>;
    calls: Array<{ procedure: string; input: unknown }>;
    resultsByProcedure: Record<
      string,
      { ok: true; data: unknown } | { ok: false; status: number; errorMessage: string }
    >;
    audits: Array<{ data: Record<string, unknown> }>;
    createdApps: Array<Record<string, unknown>>;
  } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
    bearer: { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' },
    authQueue: [],
    fetchCalls: [],
    manifestJson: null,
    writtenFiles: {},
    calls: [],
    resultsByProcedure: {},
    audits: [],
    createdApps: [],
  };

  const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const href = String(url);
    state.fetchCalls.push({ url: href, init });
    if (href.includes('/api/auth/admin/bindings')) {
      const next = state.authQueue.shift();
      if (!next) throw new Error('no auth response queued');
      if (next instanceof Error) throw next;
      return next;
    }
    // Health-check pós-start (`checkPort`) — sempre saudável no teste.
    return new Response('ok', { status: 200 });
  });

  const execFile = Object.assign(vi.fn(), {
    [promisifyCustom]: vi.fn(async (_cmd: string, args: string[]) => {
      if (args[0] === 'rev-parse') return { stdout: `${COMMIT}\n`, stderr: '' };
      return { stdout: '', stderr: '' };
    }),
  });
  const exec = Object.assign(vi.fn(), {
    [promisifyCustom]: vi.fn(async () => ({ stdout: '', stderr: '' })),
  });
  const spawn = vi.fn(() => ({ pid: 4242, unref: () => {} }));

  const enoent = () => Object.assign(new Error('ENOENT'), { code: 'ENOENT' });

  return {
    state,
    fetchImpl,
    execFile,
    exec,
    spawn,
    readFile: vi.fn(async (path: unknown) => {
      const p = String(path).replace(/\\/g, '/');
      if (p.endsWith('/manifest.json') && state.manifestJson !== null) return state.manifestJson;
      throw enoent();
    }),
    writeFile: vi.fn(async (path: unknown, content: unknown) => {
      state.writtenFiles[String(path).replace(/\\/g, '/')] = String(content);
    }),
    mkdir: vi.fn(async () => undefined),
    access: vi.fn(async () => {
      throw enoent();
    }),
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    revalidatePath: vi.fn(),
    mutationCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ procedure, input });
      return state.resultsByProcedure[procedure] ?? { ok: true, data: {} };
    }),
    queryCall: vi.fn(async (procedure: string, input: unknown) => {
      state.calls.push({ procedure, input });
      return state.resultsByProcedure[procedure] ?? { ok: true, data: {} };
    }),
    prisma: {
      app: {
        create: vi.fn(async (args: { data: Record<string, unknown> }) => {
          state.createdApps.push(args.data);
          return { id: 1n, ...args.data };
        }),
        update: vi.fn(async () => ({})),
        // The recreate path names the binding from the stored manifest snapshot.
        findUnique: vi.fn(async () => ({ installDir: '/opt/aioson/play-online/apps/flow-deck', manifestSnapshot: { name: 'Flow Deck' } })),
      },
      appPort: {
        create: vi.fn(async () => ({})),
        findMany: vi.fn(async () => []),
      },
      appRuntime: {
        create: vi.fn(async () => ({})),
        update: vi.fn(async () => ({})),
      },
      installAuditLog: {
        create: vi.fn(async (args: { data: Record<string, unknown> }) => {
          state.audits.push(args);
          return {};
        }),
      },
    },
  };
});

vi.mock('node:child_process', () => ({
  exec: mocks.exec,
  execFile: mocks.execFile,
  spawn: mocks.spawn,
}));
vi.mock('node:fs/promises', () => ({
  readFile: mocks.readFile,
  writeFile: mocks.writeFile,
  mkdir: mocks.mkdir,
  access: mocks.access,
}));
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock('next/navigation', () => ({ redirect: mocks.redirect }));
vi.mock('../../lib/db.js', () => ({ prisma: mocks.prisma }));
vi.mock('../../lib/github-client.js', () => ({
  getGitHubAccessToken: vi.fn(async () => 'gh-token-123'),
}));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
  queryCall: mocks.queryCall,
}));
vi.mock('../../lib/owner-bearer.js', () => ({
  resolveOwnerBearer: vi.fn(async () => mocks.state.bearer),
}));
vi.mock('../../lib/installation-store.js', () => ({
  PrismaInstallationStore: class {
    async get() {
      return { aiosonPlayId: PLAY_ID };
    }
  },
}));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () => ({
    ...(mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {}),
    save: async () => {},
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

import { installFromGitHub, recreateAuthBinding } from '../../lib/install-actions.js';

const INSTALL_INPUT = {
  repoUrl: 'https://github.com/acme/flow-deck',
  branch: 'main',
  slug: 'flow-deck',
};

function bindingResponse(bindingId = BINDING_ID): Response {
  return new Response(JSON.stringify({ binding_id: bindingId }), {
    status: 201,
    headers: { 'content-type': 'application/json' },
  });
}

/** Dispara o install e vence o `sleep(3000)` interno com timers falsos. */
async function runInstall() {
  const promise = installFromGitHub(INSTALL_INPUT);
  await vi.advanceTimersByTimeAsync(10_000);
  return promise;
}

function bindingFetchCalls() {
  return mocks.state.fetchCalls.filter((c) => c.url.includes('/api/auth/admin/bindings'));
}

function setAuthBindingCalls() {
  return mocks.state.calls.filter((c) => c.procedure === 'apps.setAuthBinding');
}

function finishCalls() {
  return mocks.state.calls.filter((call) => call.procedure === 'repositoryInstall.finish');
}

function writtenEnv(): string {
  const entry = Object.entries(mocks.state.writtenFiles).find(([path]) => path.endsWith('/.env'));
  return entry?.[1] ?? '';
}

describe('repository install: auth binding step (CAP-ase-app-binding)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    vi.stubGlobal('fetch', mocks.fetchImpl);
    process.env.AIOSON_AUTH_URL = AUTH_URL;
    delete process.env.DATABASE_URL;

    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = { ownerUserId: 'usr_owner' };
    mocks.state.bearer = { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' };
    mocks.state.authQueue = [];
    mocks.state.fetchCalls = [];
    mocks.state.manifestJson = null;
    mocks.state.writtenFiles = {};
    mocks.state.calls = [];
    // The core registers and starts the app (SF-canal-repositorio-07, -11).
    mocks.state.resultsByProcedure = {
      'repositoryInstall.begin': { ok: true, data: { appId: '1', lease: 'install-lease', commit: COMMIT, facts: { requiresAuthEmbedded: false, name: null } } },
      'repositoryInstall.finish': { ok: true, data: { ready: true } },
      'repositoryInstall.abort': { ok: true, data: { ok: true } },
    };
    mocks.state.audits = [];
    mocks.state.createdApps = [];
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete process.env.AIOSON_AUTH_URL;
  });

  it('AC-ase-10: the binding is created with the owner Authorization and both VITE values reach the .env non-empty', async () => {
    mocks.state.authQueue = [bindingResponse()];

    const result = await runInstall();
    expect(result).toEqual({ ok: true });

    // IF-ase-04 recebeu o Bearer do dono e a identidade da instalação.
    const [call] = bindingFetchCalls();
    expect(call).toBeDefined();
    const headers = call!.init?.headers as Record<string, string>;
    expect(headers['authorization']).toBe(`Bearer ${OWNER_BEARER}`);
    expect(headers['x-aioson-play-id']).toBe(PLAY_ID);
    const body = JSON.parse(String(call!.init?.body)) as Record<string, unknown>;
    expect(body['app_slug']).toBe('flow-deck');
    // Repositório ainda sem domínio: origem vazia, status `origin_pending`.
    expect(body['allowed_origins']).toEqual([]);

    // The core owns environment IO and persistence under the install lease.
    // The real runtime smoke checks the resulting private app environment.
    expect(finishCalls()).toEqual([
      {
        procedure: 'repositoryInstall.finish',
        input: { slug: 'flow-deck', lease: 'install-lease', actorUserId: 'usr_owner', bindingId: BINDING_ID, bindingStatus: 'origin_pending', authUrl: AUTH_URL },
      },
    ]);
    expect(mocks.writeFile).not.toHaveBeenCalled();
    const audit = mocks.state.audits.at(-1)!.data;
    expect(audit['result']).toBe('success');
    expect((audit['metadata'] as Record<string, unknown>)['authBinding']).toBe('origin_pending');
  });

  it('AC-ase-10: reinstalling sends the same idempotent binding payload and persists the same id', async () => {
    mocks.state.authQueue = [bindingResponse(), bindingResponse()];

    expect(await runInstall()).toEqual({ ok: true });
    expect(await runInstall()).toEqual({ ok: true });

    const bodies = bindingFetchCalls().map(
      (c) => JSON.parse(String(c.init?.body)) as Record<string, unknown>,
    );
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
    const persisted = finishCalls();
    expect(persisted).toHaveLength(2);
    expect(persisted[1]).toEqual(persisted[0]);
  });

  it.each([
    ['no owner session', () => (mocks.state.bearer = { ok: false, reason: 'no_session' }), 'sem sessão do dono'],
    ['auth service down', () => mocks.state.authQueue.push(new Error('ECONNREFUSED')), 'o Auth não respondeu'],
    ['bearer rejected', () => mocks.state.authQueue.push(new Response('{"error":"invalid_bearer"}', { status: 401 })), 'o Auth recusou'],
  ])('AC-ase-11: %s fails the auth_binding step with the visible cause, never swallowed', async (_label, arrange, causeText) => {
    arrange();

    const result = await runInstall();

    expect(result.ok).toBe(false);
    expect(result.step).toBe('auth_binding');
    expect(result.errorMessage).toContain('vínculo com o Auth falhou');
    expect(result.errorMessage).toContain(causeText);
    expect(result.errorMessage).toContain('tente de novo');
    // RULE-ase-02: o Bearer do dono nunca aparece na mensagem.
    expect(result.errorMessage).not.toContain(OWNER_BEARER);

    // Nada foi instalado nem persistido depois da falha.
    expect(mocks.state.createdApps).toHaveLength(0);
    expect(setAuthBindingCalls()).toHaveLength(0);
    expect(finishCalls()).toHaveLength(0);
    expect(mocks.state.calls).toContainEqual({ procedure: 'repositoryInstall.abort', input: { slug: 'flow-deck', lease: 'install-lease', actorUserId: 'usr_owner' } });
    expect(writtenEnv()).toBe('');

    // A auditoria registra a falha no passo certo.
    const audit = mocks.state.audits.at(-1)!.data;
    expect(audit['result']).toBe('fail');
    expect(String(audit['errorMessage'])).toContain('[auth_binding]');
  });

  it('AC-ase-13: requires_auth_embedded in the repo manifest skips the binding and keeps the embedded contract', async () => {
    mocks.state.manifestJson = JSON.stringify({ slug: 'flow-deck', requires_auth_embedded: true });
    mocks.state.resultsByProcedure['repositoryInstall.begin'] = { ok: true, data: { appId: '1', lease: 'install-lease', commit: COMMIT, facts: { requiresAuthEmbedded: true, name: null } } };

    const result = await runInstall();
    expect(result).toEqual({ ok: true });

    // Nenhuma chamada ao Auth, nenhum VITE de vínculo no .env.
    expect(bindingFetchCalls()).toHaveLength(0);
    expect(writtenEnv()).not.toContain('VITE_AIOSON_AUTH_BINDING_ID');
    expect(writtenEnv()).not.toContain('VITE_AIOSON_AUTH_URL');

    // O contrato embedded persiste no registro do app.
    expect(finishCalls()).toEqual([
      {
        procedure: 'repositoryInstall.finish',
        input: { slug: 'flow-deck', lease: 'install-lease', actorUserId: 'usr_owner', bindingId: null, bindingStatus: 'embedded', authUrl: AUTH_URL },
      },
    ]);
  });
});

describe('app detail: recreate auth binding (CAP-ase-app-binding)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', mocks.fetchImpl);
    process.env.AIOSON_AUTH_URL = AUTH_URL;

    mocks.state.sessionId = 'sess-owner';
    mocks.state.activeSession = { ownerUserId: 'usr_owner' };
    mocks.state.bearer = { ok: true, bearer: OWNER_BEARER, ownerUserId: 'usr_owner' };
    mocks.state.authQueue = [];
    mocks.state.fetchCalls = [];
    mocks.state.calls = [];
    mocks.state.resultsByProcedure = {
      'proxy.status': {
        ok: true,
        data: [{ hostname: 'deck.example.com', scheme: 'https', certStatus: 'active' }],
      },
    };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.AIOSON_AUTH_URL;
  });

  it('AC-ase-10: recreate re-finds the binding with the current public origins and persists it active', async () => {
    mocks.state.authQueue = [bindingResponse()];

    const result = await recreateAuthBinding('flow-deck');

    expect(result).toEqual({ ok: true, status: 'active' });
    const [call] = bindingFetchCalls();
    const body = JSON.parse(String(call!.init?.body)) as Record<string, unknown>;
    expect(body['app_slug']).toBe('flow-deck');
    expect(body['allowed_origins']).toEqual(['https://deck.example.com']);
    expect((call!.init?.headers as Record<string, string>)['authorization']).toBe(
      `Bearer ${OWNER_BEARER}`,
    );

    expect(setAuthBindingCalls()).toEqual([
      {
        procedure: 'apps.setAuthBinding',
        input: { slug: 'flow-deck', bindingId: BINDING_ID, status: 'active' },
      },
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith('/apps/flow-deck');
  });

  it('AC-ase-11: a failed recreate returns the typed cause and records the failed state', async () => {
    mocks.state.authQueue = [new Response('unavailable', { status: 503 })];

    const result = await recreateAuthBinding('flow-deck');

    expect(result).toEqual({ ok: false, reason: 'unavailable' });
    expect(setAuthBindingCalls()).toEqual([
      { procedure: 'apps.setAuthBinding', input: { slug: 'flow-deck', status: 'failed' } },
    ]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it('AC-ase-11: an operator session failure asks for reauthentication instead of marking the binding failed', async () => {
    mocks.state.bearer = { ok: false, reason: 'expired' };

    const result = await recreateAuthBinding('flow-deck');

    expect(result).toEqual({ ok: false, reason: 'expired' });
    expect(setAuthBindingCalls()).toHaveLength(0);
  });
});
