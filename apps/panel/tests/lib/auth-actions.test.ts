import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  type Exchange =
    | {
        ok: true;
        bearer: string;
        payload: { exp: number; user_id: string; email: string };
      }
    | { ok: false; reason: string; errorMessage: string };

  const state: {
    installation: null | {
      id?: bigint;
      aiosonPlayId: string;
      ownerUserId: string;
      ownerEmail: string;
      totpSecretEncrypted?: string | null;
      totpSecretIv?: string | null;
      totpSecretAuthTag?: string | null;
      totpEnabledAt?: Date | null;
    };
    exchange: Exchange;
    session: { sessionId?: string; save: () => Promise<void>; destroy: () => void };
    createdSessions: Array<Record<string, unknown>>;
    auditEvents: Array<Record<string, unknown>>;
    fetchResponse: Response;
    failures: { byIdentifier: number; byIp: number };
    recordedAttempts: Array<{ identifier: string; ipAddress: string | null; success: boolean }>;
    clearedIdentifiers: string[];
    recoveryCodeHashes: string[];
    recoveryConsumeCount: number;
    /** Só os testes de FirstRun ligam isto; loginAction nunca deve chamar firstRun. */
    firstRunResult: null | { ok: true; installation: { aiosonPlayId: string } };
    /** Opções com que o factory do login construiu o cliente do aioson.com. */
    loginClientOptions: Array<{ baseURL?: string } | undefined>;
    /** licenca-por-workspace: a sessão viva que `resolveOwnerBearer` encontra. */
    activeSession: null | {
      id: bigint;
      ownerUserId: string;
      bearerEncrypted: string;
      bearerIv: string;
      bearerAuthTag: string;
    };
    /** Resposta do aioson.com ao PATCH de vínculo. */
    linkAccepted: boolean;
  } = {
    installation: null,
    exchange: {
      ok: true,
      bearer: 'jwt-owner',
      payload: {
        exp: 1_800_000_000,
        user_id: 'usr_owner',
        email: 'owner@example.com',
      },
    },
    session: {
      save: vi.fn(async () => undefined),
      destroy: vi.fn(),
    },
    createdSessions: [],
    auditEvents: [],
    fetchResponse: new Response(JSON.stringify({ members: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }),
    failures: { byIdentifier: 0, byIp: 0 },
    recordedAttempts: [],
    clearedIdentifiers: [],
    recoveryCodeHashes: [],
    recoveryConsumeCount: 1,
    firstRunResult: null,
    loginClientOptions: [],
    activeSession: null,
    linkAccepted: true,
  };

  return {
    state,
    redirect: vi.fn((path: string) => {
      const err = new Error('NEXT_REDIRECT');
      Object.assign(err, { path });
      throw err;
    }),
    headers: vi.fn(async () => ({
      get: (key: string) => {
        if (key === 'user-agent') return 'Vitest Agent';
        if (key === 'x-forwarded-for') return '198.51.100.25, 10.0.0.2';
        return null;
      },
    })),
    cookies: vi.fn(async () => ({ get: vi.fn() })),
    exchangeCredentials: vi.fn(async () => state.exchange),
    fetch: vi.fn(async () => state.fetchResponse),
    linkPlayToWorkspace: vi.fn(async () => state.linkAccepted),
    linkWorkspace: vi.fn(async (_projectId: string) => undefined),
  };
});

vi.mock('next/navigation', () => ({
  redirect: mocks.redirect,
}));

vi.mock('next/headers', () => ({
  headers: mocks.headers,
  cookies: mocks.cookies,
}));

vi.mock('iron-session', () => ({
  getIronSession: vi.fn(async () => mocks.state.session),
}));

vi.mock('../../lib/db.js', () => ({
  prisma: {
    installation: {
      update: vi.fn(),
    },
    panelLoginAttempt: {
      count: vi.fn(async () => 0),
      create: vi.fn(async () => undefined),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    panelRecoveryCode: {
      findMany: vi.fn(async () => mocks.state.recoveryCodeHashes.map((codeHash) => ({ codeHash }))),
      updateMany: vi.fn(async () => ({ count: mocks.state.recoveryConsumeCount })),
    },
  },
}));

vi.mock('../../lib/rate-limit.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/rate-limit.js')>();
  return {
    ...actual,
    PrismaLoginAttemptStore: class {
      async countFailuresSince() {
        return mocks.state.failures;
      }

      async record(input: { identifier: string; ipAddress: string | null; success: boolean }) {
        mocks.state.recordedAttempts.push(input);
      }

      async clearFor(identifier: string) {
        mocks.state.clearedIdentifiers.push(identifier);
      }
    },
  };
});

// `fetchLinkedWorkspace` fica o REAL de propósito: é ele que traduz a resposta
// HTTP de `/members` no papel do usuário, e é isso que os casos de dono/membro/
// estranho exercitam através de `mocks.state.fetchResponse`. Só o cliente de
// credenciais e as duas chamadas de escrita são trocados.
vi.mock('../../lib/aioson-com-client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/aioson-com-client.js')>()),
  HttpAiosonComClient: class {
    constructor(opts?: { baseURL?: string }) {
      mocks.state.loginClientOptions.push(opts);
    }

    exchangeCredentials = mocks.exchangeCredentials;
  },
  registerPlayInstallation: vi.fn(),
  linkPlayToWorkspace: mocks.linkPlayToWorkspace,
}));

vi.mock('../../lib/installation-store.js', () => ({
  PrismaInstallationStore: class {
    async get() {
      return mocks.state.installation;
    }

    async firstRun() {
      if (!mocks.state.firstRunResult) {
        throw new Error('firstRun should not be called by loginAction');
      }
      return mocks.state.firstRunResult;
    }

    linkWorkspace = mocks.linkWorkspace;
  },
}));

vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async create(input: Record<string, unknown>) {
      mocks.state.createdSessions.push(input);
      return {
        id: 1n,
        sessionId: input.sessionId,
        ownerUserId: input.ownerUserId,
        expiresAt: input.expiresAt,
      };
    }

    async findActiveBySessionId() {
      return mocks.state.activeSession;
    }

    async revoke() {
      return undefined;
    }
  },
}));

vi.mock('../../lib/audit-emit.js', () => ({
  PrismaPanelAuditEmitter: class {
    async emit(event: Record<string, unknown>) {
      mocks.state.auditEvents.push(event);
    }
  },
}));

import { authenticator } from 'otplib';

import { firstRunAction, linkWorkspaceAction, loginAction } from '../../lib/auth-actions.js';
import { encryptBearer } from '../../lib/crypto.js';
import {
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
} from '../../lib/totp.js';

const STRONG_SECRET = '12345678901234567890123456789012';

function credentialsForm(next?: string): FormData {
  const form = new FormData();
  form.set('email', 'owner@example.com');
  form.set('password', 'correct horse battery staple');
  if (next !== undefined) form.set('next', next);
  return form;
}

describe('loginAction ownership flow', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.stubEnv('INTERNAL_API_SECRET', STRONG_SECRET);
    vi.stubGlobal('fetch', mocks.fetch);
    mocks.state.installation = {
      aiosonPlayId: 'play_1',
      ownerUserId: 'usr_owner',
      ownerEmail: 'owner@example.com',
    };
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-owner',
      payload: {
        exp: 1_800_000_000,
        user_id: 'usr_owner',
        email: 'owner@example.com',
      },
    };
    mocks.state.session = {
      save: vi.fn(async () => undefined),
      destroy: vi.fn(),
    };
    mocks.state.createdSessions = [];
    mocks.state.auditEvents = [];
    mocks.state.failures = { byIdentifier: 0, byIp: 0 };
    mocks.state.recordedAttempts = [];
    mocks.state.clearedIdentifiers = [];
    mocks.state.recoveryCodeHashes = [];
    mocks.state.recoveryConsumeCount = 1;
    mocks.state.firstRunResult = null;
    mocks.state.activeSession = null;
    mocks.state.linkAccepted = true;
    mocks.state.fetchResponse = new Response(JSON.stringify({ members: [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  it('returns validation error before any remote auth call when credentials are invalid', async () => {
    const form = new FormData();
    form.set('email', 'not-an-email');
    form.set('password', '');

    const result = await loginAction(null, form);

    expect(result).toMatchObject({ ok: false, reason: 'invalid_input' });
    expect(mocks.exchangeCredentials).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it('redirects to FirstRun when the installation has not been claimed', async () => {
    mocks.state.installation = null;

    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({
      path: '/firstrun',
    });

    expect(mocks.exchangeCredentials).not.toHaveBeenCalled();
    expect(mocks.redirect).toHaveBeenCalledWith('/firstrun');
  });

  it('creates an owner session and redirects to a safe next path', async () => {
    await expect(loginAction(null, credentialsForm('/apps/demo'))).rejects.toMatchObject({
      path: '/apps/demo',
    });

    expect(mocks.exchangeCredentials).toHaveBeenCalledWith(
      'owner@example.com',
      'correct horse battery staple',
    );
    expect(mocks.state.createdSessions).toHaveLength(1);
    expect(mocks.state.createdSessions[0]).toMatchObject({
      ownerUserId: 'usr_owner',
      userAgent: 'Vitest Agent',
      ipAddress: '198.51.100.25',
    });
    expect(mocks.state.session.sessionId).toEqual(
      mocks.state.createdSessions[0]?.sessionId,
    );
    expect(mocks.state.session.save).toHaveBeenCalledTimes(1);
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_login',
        actorUserId: 'usr_owner',
        result: 'success',
      }),
    );
  });

  it('falls back to /apps when next path is unsafe', async () => {
    await expect(loginAction(null, credentialsForm('https://evil.example'))).rejects.toMatchObject({
      path: '/apps',
    });

    expect(mocks.redirect).toHaveBeenCalledWith('/apps');
  });

  it('redirects non-owner non-member users to ownership rejection and does not create a session', async () => {
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-stranger',
      payload: {
        exp: 1_800_000_000,
        user_id: 'usr_stranger',
        email: 'stranger@example.com',
      },
    };

    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({
      path: '/login/ownership-rejection',
    });

    expect(mocks.fetch).toHaveBeenCalledWith(
      'https://aioson.com/api/aioson-play/installations/by-id/play_1/members',
      expect.objectContaining({
        headers: { Authorization: 'Bearer jwt-stranger' },
      }),
    );
    expect(mocks.state.createdSessions).toHaveLength(0);
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_login_rejected',
        actorUserId: 'usr_stranger',
        result: 'fail',
        metadata: expect.objectContaining({
          reason: 'ownership_mismatch',
          attempted_user: 'usr_stranger',
          expected_user: 'usr_owner',
        }),
      }),
    );
  });

  it('allows a workspace ADMIN member even when they are not the installation owner', async () => {
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-admin',
      payload: {
        exp: 1_800_000_000,
        user_id: 'usr_admin',
        email: 'admin@example.com',
      },
    };
    // O co-administrador só existe quando há workspace vinculado: a rota
    // `/members` do aioson.com devolve `project_id` junto com os membros, e uma
    // instalação sem vínculo devolve `project_id: null` com lista vazia.
    mocks.state.fetchResponse = new Response(
      JSON.stringify({
        project_id: 'proj_42',
        project_name: 'Acme',
        members: [{ user_id: 'usr_admin', email: 'admin@example.com', role: 'ADMIN' }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({
      path: '/apps',
    });

    expect(mocks.state.createdSessions).toHaveLength(1);
    expect(mocks.state.createdSessions[0]).toMatchObject({
      ownerUserId: 'usr_admin',
    });
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_login',
        actorUserId: 'usr_admin',
        result: 'success',
      }),
    );
  });
  // --- Refoundation Phase 3: rate limit + optional 2FA ---------------------
  // AC-refound-05 / BR-refound-05.

  it('AC-refound-05: an unchanged flow — no 2FA enrolled means login works exactly as before', async () => {
    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({ path: '/apps' });

    expect(mocks.state.createdSessions).toHaveLength(1);
    expect(mocks.state.recordedAttempts).toContainEqual({
      identifier: 'owner@example.com',
      ipAddress: '198.51.100.25',
      success: true,
    });
    expect(mocks.state.clearedIdentifiers).toContain('owner@example.com');
  });

  it('BR-refound-05: over the limit the login is blocked temporarily, before reaching aioson.com', async () => {
    mocks.state.failures = { byIdentifier: 5, byIp: 5 };

    const result = await loginAction(null, credentialsForm());

    expect(result).toMatchObject({ ok: false, reason: 'rate_limited' });
    expect(result && 'retryAfterSeconds' in result && result.retryAfterSeconds).toBeGreaterThan(0);
    // The panel must not become a brute-force oracle against the identity service.
    expect(mocks.exchangeCredentials).not.toHaveBeenCalled();
    expect(mocks.state.createdSessions).toEqual([]);
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({ action: 'panel_login_throttled', result: 'fail' }),
    );
  });

  it('AC-refound-05: a wrong password counts toward the window, an aioson.com outage does not', async () => {
    mocks.state.exchange = {
      ok: false,
      reason: 'invalid_credentials',
      errorMessage: 'invalid credentials',
    };
    await loginAction(null, credentialsForm());
    expect(mocks.state.recordedAttempts).toEqual([
      { identifier: 'owner@example.com', ipAddress: '198.51.100.25', success: false },
    ]);

    mocks.state.recordedAttempts = [];
    mocks.state.exchange = {
      ok: false,
      reason: 'aioson_com_unavailable',
      errorMessage: 'aioson.com timeout',
    };
    await loginAction(null, credentialsForm());
    expect(mocks.state.recordedAttempts).toEqual([]);
  });

  it('AC-refound-05: with 2FA enrolled, the right password alone does not create a session', async () => {
    enrollTotp();

    const result = await loginAction(null, credentialsForm());

    expect(result).toMatchObject({ ok: false, reason: 'totp_required' });
    expect(mocks.state.createdSessions).toEqual([]);
  });

  it('AC-refound-05: a wrong TOTP code is rejected and burns a rate-limit slot', async () => {
    enrollTotp();
    const form = credentialsForm();
    form.set('totpCode', '000000');

    const result = await loginAction(null, form);

    expect(result).toMatchObject({ ok: false, reason: 'totp_invalid' });
    expect(mocks.state.createdSessions).toEqual([]);
    expect(mocks.state.recordedAttempts).toContainEqual({
      identifier: 'owner@example.com',
      ipAddress: '198.51.100.25',
      success: false,
    });
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({ action: 'panel_login_rejected', errorMessage: 'invalid second factor' }),
    );
  });

  it('AC-refound-05: a valid TOTP code completes the login', async () => {
    const secret = enrollTotp();
    const form = credentialsForm();
    form.set('totpCode', authenticator.generate(secret));

    await expect(loginAction(null, form)).rejects.toMatchObject({ path: '/apps' });

    expect(mocks.state.createdSessions).toHaveLength(1);
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_login',
        result: 'success',
        metadata: { second_factor: 'totp' },
      }),
    );
  });

  it('AC-refound-05: a recovery code also completes the login and is consumed once', async () => {
    enrollTotp();
    const { plain, hashes } = generateRecoveryCodes(3);
    mocks.state.recoveryCodeHashes = hashes;

    const form = credentialsForm();
    form.set('totpCode', plain[1]!);

    await expect(loginAction(null, form)).rejects.toMatchObject({ path: '/apps' });
    expect(mocks.state.createdSessions).toHaveLength(1);
  });

  it('AC-refound-05: a recovery code already spent by a concurrent login is refused', async () => {
    enrollTotp();
    const { plain, hashes } = generateRecoveryCodes(3);
    mocks.state.recoveryCodeHashes = hashes;
    // updateMany matches 0 rows — another request consumed it first.
    mocks.state.recoveryConsumeCount = 0;

    const form = credentialsForm();
    form.set('totpCode', plain[0]!);

    const result = await loginAction(null, form);

    expect(result).toMatchObject({ ok: false, reason: 'totp_invalid' });
    expect(mocks.state.createdSessions).toEqual([]);
  });

  // licenca-por-workspace (AC-lpw-14) — o co-administrador rebaixado no
  // aioson.com não abre sessão nova. A resposta de `/members` é lida no
  // momento do login, então basta o papel ter mudado lá.
  it('AC-lpw-14: um co-administrador rebaixado a MEMBER é recusado no login seguinte', async () => {
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-admin',
      payload: { exp: 1_800_000_000, user_id: 'usr_admin', email: 'admin@example.com' },
    };
    mocks.state.fetchResponse = new Response(
      JSON.stringify({
        project_id: 'proj_42',
        members: [{ user_id: 'usr_admin', email: 'admin@example.com', role: 'MEMBER' }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({
      path: '/login/ownership-rejection',
    });

    expect(mocks.state.createdSessions).toEqual([]);
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_login_rejected',
        actorUserId: 'usr_admin',
        metadata: expect.objectContaining({ reason: 'ownership_mismatch' }),
      }),
    );
  });

  it('AC-lpw-10: instalação sem workspace vinculado não produz co-administrador', async () => {
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-admin',
      payload: { exp: 1_800_000_000, user_id: 'usr_admin', email: 'admin@example.com' },
    };
    // É o que a rota devolve quando `project_id` está NULL na instalação.
    mocks.state.fetchResponse = new Response(
      JSON.stringify({ members: [], project_id: null }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );

    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({
      path: '/login/ownership-rejection',
    });
    expect(mocks.state.createdSessions).toEqual([]);
  });
});

// licenca-por-workspace Phase 1 (CAP-lpw-workspace-binding, AC-lpw-09,
// AC-lpw-11). O defeito que esta fase conserta: a action importava
// `linkPlayToWorkspace`, nunca o chamava, gravava `ws:<projectId>` por cima do
// hostname e redirecionava para `/apps` — vínculo nenhum, sucesso na tela.
describe('linkWorkspaceAction', () => {
  const SESSION_ID = 'sess_owner';

  function encryptedSession(bearer: string) {
    const enc = encryptBearer(bearer, STRONG_SECRET);
    return {
      id: 1n,
      ownerUserId: 'usr_owner',
      bearerEncrypted: enc.ciphertext,
      bearerIv: enc.iv,
      bearerAuthTag: enc.authTag,
    };
  }

  function linkForm(projectId = 'proj_42'): FormData {
    const form = new FormData();
    form.set('projectId', projectId);
    return form;
  }

  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.stubEnv('INTERNAL_API_SECRET', STRONG_SECRET);
    vi.stubEnv('AIOSON_COM_URL', 'http://marketplace:8080');
    vi.stubGlobal('fetch', mocks.fetch);
    mocks.state.installation = {
      aiosonPlayId: 'play_1',
      ownerUserId: 'usr_owner',
      ownerEmail: 'owner@example.com',
    };
    mocks.state.session = {
      sessionId: SESSION_ID,
      save: vi.fn(async () => undefined),
      destroy: vi.fn(),
    };
    mocks.state.activeSession = encryptedSession('jwt-owner');
    mocks.state.auditEvents = [];
    mocks.state.linkAccepted = true;
    mocks.state.firstRunResult = null;
  });

  it('AC-lpw-09: o vínculo aceito pelo aioson.com é o que fica gravado', async () => {
    await expect(linkWorkspaceAction(null, linkForm())).rejects.toMatchObject({
      path: '/apps',
    });

    // O painel não decide o vínculo: manda o project_id com o Bearer da sessão
    // viva e espera a confirmação.
    expect(mocks.linkPlayToWorkspace).toHaveBeenCalledWith(
      'jwt-owner',
      'play_1',
      'proj_42',
      'http://marketplace:8080',
    );
    expect(mocks.linkWorkspace).toHaveBeenCalledWith('proj_42');
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_workspace_linked',
        actorUserId: 'usr_owner',
        result: 'success',
        metadata: expect.objectContaining({ project_id: 'proj_42' }),
      }),
    );
  });

  it('AC-lpw-09: provedor recusa → erro na tela, nenhuma escrita, sem redirect', async () => {
    mocks.state.linkAccepted = false;

    const result = await linkWorkspaceAction(null, linkForm());

    expect(result).toMatchObject({ ok: false, reason: 'link_rejected' });
    expect(mocks.linkWorkspace).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({
        action: 'panel_workspace_link_failed',
        result: 'fail',
        metadata: expect.objectContaining({ project_id: 'proj_42', reason: 'link_rejected' }),
      }),
    );
  });

  it('AC-lpw-09: rede fora é indistinguível de recusa — e também não grava nada', async () => {
    // `linkPlayToWorkspace` fecha por padrão: devolve `false` tanto em 4xx
    // quanto em timeout ou DNS fora.
    mocks.linkPlayToWorkspace.mockRejectedValueOnce(new Error('network down'));

    await expect(linkWorkspaceAction(null, linkForm())).rejects.toThrow(/network down/);
    expect(mocks.linkWorkspace).not.toHaveBeenCalled();
  });

  it('Bearer ilegível (segredo rotacionado) falha explicitamente, sem tocar o aioson.com', async () => {
    // O texto cifrado veio de outro INTERNAL_API_SECRET: a tag GCM não confere
    // e o Bearer não abre. Falhar em silêncio aqui repetiria o defeito.
    const stale = encryptBearer('jwt-owner', '99999999999999999999999999999999');
    mocks.state.activeSession = {
      id: 1n,
      ownerUserId: 'usr_owner',
      bearerEncrypted: stale.ciphertext,
      bearerIv: stale.iv,
      bearerAuthTag: stale.authTag,
    };

    const result = await linkWorkspaceAction(null, linkForm());

    expect(result).toMatchObject({ ok: false, reason: 'misconfigured' });
    expect(mocks.linkPlayToWorkspace).not.toHaveBeenCalled();
    expect(mocks.linkWorkspace).not.toHaveBeenCalled();
    expect(mocks.state.auditEvents).toContainEqual(
      expect.objectContaining({ action: 'panel_workspace_link_failed' }),
    );
  });

  it('sem workspace escolhido não há chamada nem escrita', async () => {
    const result = await linkWorkspaceAction(null, new FormData());

    expect(result).toMatchObject({ ok: false, reason: 'invalid_input' });
    expect(mocks.linkPlayToWorkspace).not.toHaveBeenCalled();
    expect(mocks.linkWorkspace).not.toHaveBeenCalled();
  });

  it('sessão morta manda reautenticar em vez de vincular', async () => {
    mocks.state.activeSession = null;

    await expect(linkWorkspaceAction(null, linkForm())).rejects.toMatchObject({
      path: '/login',
    });
    expect(mocks.linkPlayToWorkspace).not.toHaveBeenCalled();
  });

  it('egress de credencial: nenhum ramo deixa o Bearer na auditoria nem no estado', async () => {
    mocks.state.linkAccepted = false;
    const rejected = await linkWorkspaceAction(null, linkForm());
    mocks.state.linkAccepted = true;
    await expect(linkWorkspaceAction(null, linkForm())).rejects.toMatchObject({
      path: '/apps',
    });

    const trail = JSON.stringify(mocks.state.auditEvents);
    expect(trail).not.toContain('jwt-owner');
    expect(JSON.stringify(rejected)).not.toContain('jwt-owner');
  });

  // A contraparte na tela: recusa fica visível com a causa, sucesso nunca passa
  // por aqui porque a action redireciona (AC-lpw-09).
  describe('WorkspaceSelector feedback', () => {
    it('renders each refusal with its own reason, and nothing on success', async () => {
      const { linkFeedback } = await import(
        '../../components/features/WorkspaceSelector.js'
      );

      expect(
        linkFeedback({ ok: false, reason: 'link_rejected', errorMessage: 'recusado' }),
      ).toEqual({ reason: 'link_rejected', message: 'recusado' });
      expect(
        linkFeedback({ ok: false, reason: 'misconfigured', errorMessage: 'indisponível' }),
      ).toEqual({ reason: 'misconfigured', message: 'indisponível' });
      expect(linkFeedback(null)).toBeNull();
      expect(linkFeedback({ ok: true })).toBeNull();
    });
  });
});

// AC-refound-05 / BR-refound-05 — FirstRun também emite sessão de owner. Numa VPS
// recém-instalada é a única porta aberta: quem alcançar `/firstrun` antes do dono
// não pode varrer credenciais contra o aioson.com sem freio.
describe('firstRunAction rate limit', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.stubEnv('INTERNAL_API_SECRET', STRONG_SECRET);
    vi.stubGlobal('fetch', mocks.fetch);
    // Instalação ainda não reivindicada — a janela em que FirstRun aceita
    // credenciais.
    mocks.state.installation = null;
    mocks.state.firstRunResult = { ok: true, installation: { aiosonPlayId: 'play_1' } };
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-owner',
      payload: { exp: 1_800_000_000, user_id: 'usr_owner', email: 'owner@example.com' },
    };
    mocks.state.session = { save: vi.fn(async () => undefined), destroy: vi.fn() };
    mocks.state.createdSessions = [];
    mocks.state.auditEvents = [];
    mocks.state.failures = { byIdentifier: 0, byIp: 0 };
    mocks.state.recordedAttempts = [];
    mocks.state.clearedIdentifiers = [];
  });

  it('AC-refound-05: over the limit FirstRun is blocked before it reaches aioson.com', async () => {
    mocks.state.failures = { byIdentifier: 5, byIp: 5 };

    const result = await firstRunAction(null, credentialsForm());

    expect(result).toMatchObject({ ok: false, reason: 'rate_limited' });
    expect(result).toHaveProperty('retryAfterSeconds');
    // BR-refound-05: o bloqueio é sempre temporário.
    expect((result as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(0);
    expect(mocks.exchangeCredentials).not.toHaveBeenCalled();
    expect(mocks.state.auditEvents.at(-1)).toMatchObject({ action: 'panel_login_throttled' });
  });

  it('AC-refound-05: an IP scanning e-mails at FirstRun is stopped by the IP counter alone', async () => {
    mocks.state.failures = { byIdentifier: 0, byIp: 5 };

    const result = await firstRunAction(null, credentialsForm());

    expect(result).toMatchObject({ ok: false, reason: 'rate_limited' });
    expect(mocks.exchangeCredentials).not.toHaveBeenCalled();
  });

  it('AC-refound-05: a wrong credential at FirstRun burns a rate-limit slot', async () => {
    mocks.state.exchange = {
      ok: false,
      reason: 'invalid_credentials',
      errorMessage: 'invalid credentials',
    };

    const result = await firstRunAction(null, credentialsForm());

    expect(result).toMatchObject({ ok: false, reason: 'invalid_credentials' });
    expect(mocks.state.recordedAttempts).toEqual([
      { identifier: 'owner@example.com', ipAddress: '198.51.100.25', success: false },
    ]);
    expect(mocks.state.auditEvents.at(-1)).toMatchObject({
      action: 'panel_login_rejected',
      metadata: { stage: 'first_run', reason: 'invalid_credentials' },
    });
  });

  it('AC-refound-05: an aioson.com outage does not burn a slot at FirstRun', async () => {
    mocks.state.exchange = {
      ok: false,
      reason: 'unavailable',
      errorMessage: 'aioson.com is unreachable',
    };

    await firstRunAction(null, credentialsForm());

    expect(mocks.state.recordedAttempts).toEqual([]);
  });

  it('AC-refound-05: a successful claim clears the window and still creates the session', async () => {
    await expect(firstRunAction(null, credentialsForm())).rejects.toThrow('NEXT_REDIRECT');

    expect(mocks.state.recordedAttempts).toEqual([
      { identifier: 'owner@example.com', ipAddress: '198.51.100.25', success: true },
    ]);
    expect(mocks.state.clearedIdentifiers).toEqual(['owner@example.com']);
    expect(mocks.state.createdSessions).toHaveLength(1);
    expect(mocks.redirect).toHaveBeenCalledWith('/firstrun/workspace');
  });
});

/** Marks the installation as 2FA-enabled and returns the plain secret. */
function enrollTotp(): string {
  const secret = generateTotpSecret();
  const encrypted = encryptTotpSecret(secret, STRONG_SECRET);
  mocks.state.installation = {
    id: 1n,
    aiosonPlayId: 'play_1',
    ownerUserId: 'usr_owner',
    ownerEmail: 'owner@example.com',
    totpSecretEncrypted: encrypted.ciphertext,
    totpSecretIv: encrypted.iv,
    totpSecretAuthTag: encrypted.authTag,
    totpEnabledAt: new Date('2026-09-01T00:00:00Z'),
  };
  return secret;
}
// AC-plc-01 / RULE-plc-01 / BR-plc-01 / BR-plc-02 (panel-login-config) — o
// cliente que troca a credencial do login era o último caminho de rede VIVO do
// painel que fixava `https://aioson.com`, e por isso o login de verdade não
// funcionava onde o aioson.com é inalcançável. O que se afirma aqui não é o
// argumento do construtor: a opção capturada do factory vai para o cliente DE
// VERDADE, e a asserção é sobre a URL que `exchangeCredentials` bate.
describe('AC-plc-01: base do aioson.com no cliente do login', () => {
  const globalForAioson = globalThis as unknown as { aiosonClient?: unknown };

  /** JWT de mentira no formato que `parseBearerPayload` aceita. */
  function fakeBearer(): string {
    const encode = (value: unknown) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    return [
      encode({ alg: 'none', typ: 'JWT' }),
      encode({ exp: 1_800_000_000, user_id: 'usr_owner', email: 'owner@example.com' }),
      'signature',
    ].join('.');
  }

  /**
   * Dirige o login de verdade, colhe as opções com que o factory construiu o
   * cliente e devolve a URL que o cliente real bate com elas.
   */
  async function urlReachedByLogin(): Promise<string> {
    // O singleton é process-wide; sem o reset a base seria a do primeiro ramo.
    delete globalForAioson.aiosonClient;
    mocks.state.loginClientOptions = [];

    await expect(loginAction(null, credentialsForm())).rejects.toMatchObject({
      path: '/apps',
    });
    expect(mocks.state.loginClientOptions).toHaveLength(1);

    const { HttpAiosonComClient } = await vi.importActual<
      typeof import('../../lib/aioson-com-client.js')
    >('../../lib/aioson-com-client.js');

    const reached: string[] = [];
    const client = new HttpAiosonComClient({
      ...mocks.state.loginClientOptions[0],
      fetch: async (input) => {
        reached.push(String(input));
        return new Response(JSON.stringify({ bearer: fakeBearer() }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
    const exchange = await client.exchangeCredentials(
      'owner@example.com',
      'correct horse battery staple',
    );

    expect(exchange.ok).toBe(true);
    expect(reached).toHaveLength(1);
    return reached[0]!;
  }

  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    vi.stubEnv('INTERNAL_API_SECRET', STRONG_SECRET);
    vi.stubGlobal('fetch', mocks.fetch);
    mocks.state.installation = {
      aiosonPlayId: 'play_1',
      ownerUserId: 'usr_owner',
      ownerEmail: 'owner@example.com',
    };
    mocks.state.exchange = {
      ok: true,
      bearer: 'jwt-owner',
      payload: { exp: 1_800_000_000, user_id: 'usr_owner', email: 'owner@example.com' },
    };
    mocks.state.session = { save: vi.fn(async () => undefined), destroy: vi.fn() };
    mocks.state.createdSessions = [];
    mocks.state.auditEvents = [];
    mocks.state.failures = { byIdentifier: 0, byIp: 0 };
    mocks.state.recordedAttempts = [];
    mocks.state.clearedIdentifiers = [];
    mocks.state.firstRunResult = null;
    mocks.state.activeSession = null;
    mocks.state.linkAccepted = true;
  });

  afterEach(() => {
    // Nada de cliente meio-construído vazando para o resto da suíte.
    delete globalForAioson.aiosonClient;
  });

  it('BR-plc-01: com AIOSON_COM_URL a troca de credencial vai para essa base', async () => {
    vi.stubEnv('AIOSON_COM_URL', 'http://marketplace:8080');

    expect(await urlReachedByLogin()).toBe('http://marketplace:8080/api/app-auth/token');
  });

  it('BR-plc-02: sem a variável o destino de produção continua o aioson.com', async () => {
    vi.stubEnv('AIOSON_COM_URL', undefined);

    expect(await urlReachedByLogin()).toBe('https://aioson.com/api/app-auth/token');
  });
});
