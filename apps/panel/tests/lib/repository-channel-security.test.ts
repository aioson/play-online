import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Security review of the Repository channel. Everything below is a negative
// test of a boundary: what a request without a session, a hostile repository
// URL or the code being installed must not reach.
//   SF-canal-repositorio-01 — children get a tool allowlist, not the panel's env
//   SF-canal-repositorio-03, -14, -16 — only https://github.com/<owner>/<repo> reaches git
//   SF-canal-repositorio-04 — the OAuth callback requires the owner's session
//   SF-canal-repositorio-05 — the callback only accepts a flow this browser started
//   SF-canal-repositorio-06 — the account actions require the owner's session
//   SF-canal-repositorio-07, -11, -17 — database, port and process come from the core
//   SF-canal-repositorio-08 — the token is never in an argument or a remote
//   SF-canal-repositorio-15 — no shell between the panel and the install commands
//   QA-CRP-F1 — no redirect carries the panel's bind address

const { TOKEN, COMMIT } = vi.hoisted(() => {
  // The route reads the OAuth client at module load.
  process.env.GITHUB_CLIENT_ID = 'synthetic-client-id';
  process.env.GITHUB_CLIENT_SECRET = 'synthetic-client-secret';
  return { TOKEN: 'synthetic-gh-token', COMMIT: 'a'.repeat(40) };
});

const mocks = vi.hoisted(() => {
  const promisifyCustom = Symbol.for('nodejs.util.promisify.custom');

  const state: { sessionId?: string; activeSession: null | { ownerUserId: string } } = {
    sessionId: 'sess-owner',
    activeSession: { ownerUserId: 'usr_owner' },
  };

  const execFileAsync = vi.fn(async (_cmd: string, args: string[], _opts?: { env?: NodeJS.ProcessEnv }) => {
    if (args[0] === 'rev-parse') return { stdout: `${COMMIT}\n`, stderr: '' };
    return { stdout: '', stderr: '' };
  });
  const disconnectGitHub = vi.fn(async (_login: string) => undefined);
  const switchActiveAccount = vi.fn(async (_login: string) => undefined);

  return {
    state,
    disconnectGitHub,
    switchActiveAccount,
    execFileAsync,
    execFile: Object.assign(vi.fn(), { [promisifyCustom]: execFileAsync }),
    writeFile: vi.fn(async (_path: string, _content: string, _opts?: unknown) => undefined),
    createBinding: vi.fn(async (): Promise<{ ok: boolean; bindingId?: string; reason?: string }> => ({ ok: true, bindingId: 'bind-1' })),
    mutationCall: vi.fn(async (_procedure: string, _input?: unknown): Promise<unknown> => ({ ok: true, data: {} })),
    prisma: {
      $executeRawUnsafe: vi.fn(async () => 0),
      installAuditLog: { create: vi.fn(async () => ({})) },
      gitHubConnection: { updateMany: vi.fn(() => 'updateMany'), upsert: vi.fn(() => 'upsert') },
      $transaction: vi.fn(async () => []),
    },
  };
});

vi.mock('node:child_process', () => ({ execFile: mocks.execFile }));
vi.mock('node:fs/promises', () => ({
  // A repository with an install, a build and a start script, so every child runs.
  readFile: vi.fn(async (path: unknown) => {
    if (String(path).replace(/\\/g, '/').endsWith('/package.json')) {
      return JSON.stringify({ scripts: { build: 'x', start: 'x' } });
    }
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  }),
  writeFile: mocks.writeFile,
  access: vi.fn(async (path: unknown) => {
    if (String(path).replace(/\\/g, '/').endsWith('/package.json')) return undefined;
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((path: string) => {
    throw Object.assign(new Error('NEXT_REDIRECT'), { path });
  }),
}));
vi.mock('../../lib/db.js', () => ({ prisma: mocks.prisma }));
vi.mock('../../lib/github-client.js', () => ({
  getGitHubAccessToken: vi.fn(async () => TOKEN),
  disconnectGitHub: mocks.disconnectGitHub,
  switchActiveAccount: mocks.switchActiveAccount,
}));
vi.mock('../../lib/internal-api.js', () => ({
  mutationCall: mocks.mutationCall,
  queryCall: vi.fn(async () => ({ ok: true, data: [] })),
}));
vi.mock('../../lib/auth-service-client.js', () => ({
  authServicePublicUrl: () => 'https://auth.example.test',
  createBinding: mocks.createBinding,
  isValidPublicOrigin: () => true,
}));
vi.mock('../../lib/session.js', () => ({
  getSession: vi.fn(async () => (mocks.state.sessionId ? { sessionId: mocks.state.sessionId } : {})),
}));
vi.mock('../../lib/session-store.js', () => ({
  PrismaOwnerSessionStore: class {
    async findActiveBySessionId() {
      return mocks.state.activeSession;
    }
  },
}));

import { GET as githubCallback } from '../../app/api/github/callback/route.js';
import { GET as githubConnect } from '../../app/api/github/connect/route.js';
import { disconnectGitHubAction, switchGitHubAccountAction } from '../../lib/github-actions.js';
import { githubOAuthStateCookie } from '../../lib/github-oauth.js';

const GITHUB_OAUTH_STATE_COOKIE = githubOAuthStateCookie();
import { installFromGitHub } from '../../lib/install-actions.js';

const fetchMock = vi.fn(async (url: string | URL) => {
  const href = String(url);
  if (href.includes('login/oauth/access_token')) return Response.json({ access_token: 'new-synthetic-token' });
  if (href.includes('api.github.com/user')) return Response.json({ login: 'someone' });
  return new Response('ok', { status: 200 });
});

const APP_DIR = '/opt/aioson/play-online/apps/flow-deck';
const APP_DATABASE_URL = 'mysql://aioson_flow_deck:own-password@127.0.0.1:3306/aioson_app_flow_deck';

function coreAnswers(overrides: Record<string, unknown> = {}) {
  const answers: Record<string, unknown> = {
    'repositoryInstall.begin': { ok: true, data: { appId: '7', lease: 'install-fence', commit: COMMIT, facts: { requiresAuthEmbedded: false, name: 'Flow deck' } } },
    'repositoryInstall.finish': { ok: true, data: { ready: true } },
    'repositoryInstall.abort': { ok: true, data: { ok: true } },
    ...overrides,
  };
  mocks.mutationCall.mockImplementation(async (procedure: string) => answers[procedure] ?? { ok: true, data: {} });
}

function install(repoUrl: string, branch = 'main') {
  return installFromGitHub({ repoUrl, branch, slug: 'flow-deck' });
}

function coreCalls(): string[] {
  return mocks.mutationCall.mock.calls.map(([procedure]) => String(procedure));
}

beforeEach(() => {
  vi.clearAllMocks();
  coreAnswers();
  vi.stubGlobal('fetch', fetchMock);
  mocks.state.sessionId = 'sess-owner';
  mocks.state.activeSession = { ownerUserId: 'usr_owner' };
  vi.stubEnv('INTERNAL_API_SECRET', 'synthetic-internal-secret');
  vi.stubEnv('GITHUB_CLIENT_SECRET', 'synthetic-client-secret');
  vi.stubEnv('DELIVERY_WEBHOOK_SECRET', 'synthetic-webhook-secret');
  vi.stubEnv('DATABASE_URL', 'mysql://play:play-password@127.0.0.1:3306/aioson_play_online');
  vi.stubEnv('PATH', '/usr/bin');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('AC-CRP-07/08/10: the panel delegates app code and filesystem to the core', () => {
  it('keeps the owner session, URL and slug checks before the core begins', async () => {
    mocks.state.sessionId = undefined;
    await expect(install('https://github.com/acme/flow-deck')).rejects.toMatchObject({ path: '/login' });
    expect(coreCalls()).toEqual([]);
  });
  it('uses begin and finish, with one opaque lease and no panel secret or GitHub token', async () => {
    expect((await install('https://github.com/acme/flow-deck')).ok).toBe(true);
    expect(coreCalls()).toEqual(['repositoryInstall.begin', 'repositoryInstall.finish']);
    expect(mocks.execFileAsync).not.toHaveBeenCalled();
    expect(mocks.writeFile).not.toHaveBeenCalled();
    expect(mocks.prisma.$executeRawUnsafe).not.toHaveBeenCalled();
    expect(mocks.mutationCall).toHaveBeenCalledWith('repositoryInstall.finish', expect.objectContaining({ slug: 'flow-deck', lease: 'install-fence', bindingId: 'bind-1', bindingStatus: 'origin_pending' }));
    const calls = JSON.stringify(mocks.mutationCall.mock.calls);
    for (const secret of [TOKEN, 'synthetic-internal-secret', 'synthetic-client-secret', 'synthetic-webhook-secret', APP_DATABASE_URL]) expect(calls).not.toContain(secret);
  });
  it('returns a registration conflict without trying to remove an existing app', async () => {
    coreAnswers({ 'repositoryInstall.begin': { ok: false, errorMessage: 'already installed' } });
    const result = await install('https://github.com/acme/flow-deck');
    expect(result.ok).toBe(false);
    expect(result.errorMessage).toContain('already installed');
    expect(coreCalls()).toEqual(['repositoryInstall.begin']);
  });
  it('aborts the held install when the owner Auth binding fails', async () => {
    mocks.createBinding.mockResolvedValueOnce({ ok: false, reason: 'unavailable' });
    const result = await install('https://github.com/acme/flow-deck');
    expect(result.ok).toBe(false);
    expect(coreCalls()).toEqual(['repositoryInstall.begin', 'repositoryInstall.abort']);
    expect(mocks.mutationCall).toHaveBeenCalledWith('repositoryInstall.abort', { slug: 'flow-deck', lease: 'install-fence', actorUserId: 'usr_owner' });
  });
  it('reports a pending cleanup without asserting that it removed the app', async () => {
    mocks.createBinding.mockResolvedValueOnce({ ok: false, reason: 'unavailable' });
    coreAnswers({ 'repositoryInstall.abort': { ok: false, errorMessage: 'unavailable' } });
    expect((await install('https://github.com/acme/flow-deck')).errorMessage).toContain('limpeza está pendente');
  });
  it('never force-cancels a possibly running migration after finish times out (AC-CRP-17)', async () => {
    coreAnswers({ 'repositoryInstall.finish': { ok: false, errorMessage: 'timeout' } });
    const result = await install('https://github.com/acme/flow-deck');
    expect(result.ok).toBe(false);
    expect(result.errorMessage).toContain('operação em andamento');
    expect(coreCalls()).toEqual(['repositoryInstall.begin', 'repositoryInstall.finish']);
  });
});
describe('SF-canal-repositorio-03, -14, -16: only a github.com repository reaches git', () => {
  it('reaches git for a github.com repository', async () => {
    await install('https://github.com/acme/flow-deck');
    expect(coreCalls()).toEqual(['repositoryInstall.begin', 'repositoryInstall.finish']);
  });

  it.each([
    ['another host', 'https://evil.test/acme/flow-deck.git'],
    ['a lookalike subdomain', 'https://github.com.evil.test/acme/flow-deck.git'],
    ['github.com as the path', 'https://evil.test/github.com/flow-deck.git'],
    ['github.com as the userinfo', 'https://github.com@evil.test/flow-deck.git'],
    ['a backslash the URL parser reads as github.com', 'https://github.com\\@evil.test/acme/flow-deck.git'],
    ['another port', 'https://github.com:8443/acme/flow-deck.git'],
    ['plain http', 'http://github.com/acme/flow-deck.git'],
    ['a credential in the URL', 'https://someone:secret@github.com/acme/flow-deck.git'],
    ['a local path', 'file:///var/tmp/repo.git'],
    ['an internal service', 'http://127.0.0.1:18080/acme/flow-deck.git'],
    ['another transport', 'ext::sh -c id'],
    ['a path that climbs', 'https://github.com/acme/flow-deck.git/../x'],
  ])('refuses %s, before the core or git hear of it', async (_label, repoUrl) => {
    const result = await install(repoUrl);

    expect(result.ok).toBe(false);
    expect(mocks.execFileAsync).not.toHaveBeenCalled();
    expect(coreCalls()).toEqual([]);
  });
});

describe('git options cannot come from the input', () => {
  it.each([
    ['a repoUrl', '--upload-pack=synthetic', 'main'],
    ['a branch', 'https://github.com/acme/flow-deck', '--synthetic'],
    ['a repoUrl with a line break', 'https://github.com/acme/x\nsynthetic', 'main'],
    ['an empty repoUrl', '', 'main'],
  ])('refuses %s shaped like an option before git runs', async (_label, repoUrl, branch) => {
    const result = await install(repoUrl, branch);
    expect(result.ok).toBe(false);
    expect(mocks.execFileAsync).not.toHaveBeenCalled();
  });


});

// The panel's standalone server builds request.url from its bind address, so
// these requests use it on purpose: it must never reach a Location header.
const BIND_ORIGIN = 'http://0.0.0.0:3003';
const STATE = 'synthetic-oauth-state';

function callbackRequest(query = `code=synthetic-code&state=${STATE}`, cookie: string | null = STATE) {
  return new NextRequest(`${BIND_ORIGIN}/api/github/callback?${query}`, {
    headers: cookie === null ? {} : { cookie: `${GITHUB_OAUTH_STATE_COOKIE}=${cookie}` },
  });
}

function expectLocation(response: Response, expected: string) {
  expect(response.status).toBe(307);
  expect(response.headers.get('location')).toBe(expected);
}

function expectNothingWritten() {
  expect(fetchMock).not.toHaveBeenCalled();
  expect(mocks.prisma.$transaction).not.toHaveBeenCalled();
}

describe('SF-canal-repositorio-04: the OAuth callback requires the owner', () => {
  it('without a session cookie: no token exchange and no connection written', async () => {
    mocks.state.sessionId = undefined;
    expectLocation(await githubCallback(callbackRequest()), '/login');
    expectNothingWritten();
  });

  it('with a session that is no longer active: the same', async () => {
    mocks.state.activeSession = null;
    expectLocation(await githubCallback(callbackRequest()), '/login');
    expectNothingWritten();
  });

  it('with the owner and the flow they started: the connection is written', async () => {
    expectLocation(await githubCallback(callbackRequest()), '/repository?github=connected&account=someone');
    expect(mocks.prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe('SF-canal-repositorio-05: the callback only accepts a flow this browser started', () => {
  const REFUSED = '/repository?error=oauth_state_invalid';

  it.each([
    ['no state at all, the link another site prepares', 'code=attacker-1', null],
    ['a state, with no cookie to compare it to', `code=attacker-1&state=${STATE}`, null],
    ['a cookie, with no state in the URL', 'code=attacker-1', STATE],
    ['a state that does not match', 'code=attacker-1&state=another-value', STATE],
    ['a state of another length', 'code=attacker-1&state=x', STATE],
    ['an empty state and an empty cookie', 'code=attacker-1&state=', ''],
  ])('refuses %s, before exchanging the code', async (_label, query, cookie) => {
    expectLocation(await githubCallback(callbackRequest(query, cookie)), REFUSED);
    expectNothingWritten();
  });

  it('a state can only be used once: the cookie goes away with the answer', async () => {
    const response = await githubCallback(callbackRequest());
    const cleared = response.headers.get('set-cookie') ?? '';
    expect(cleared).toContain(`${GITHUB_OAUTH_STATE_COOKIE}=;`);
    expect(cleared).toContain('Path=/;');
    expect(cleared.toLowerCase()).toMatch(/max-age=0|expires=thu, 01 jan 1970/);
  });

  it('a refused state also consumes the cookie', async () => {
    const response = await githubCallback(callbackRequest('code=attacker-1&state=another-value'));
    expect(response.headers.get('set-cookie') ?? '').toContain(`${GITHUB_OAUTH_STATE_COOKIE}=;`);
  });
});

describe('GET /api/github/connect starts the flow', () => {
  const authorizeUrl = (response: Response) => new URL(response.headers.get('location') ?? '');

  it('answers 404 with the Repository channel off', async () => {
    vi.stubEnv('PLAY_CHANNELS', 'catalog');
    expect((await githubConnect()).status).toBe(404);
  });

  it('sends a visitor with no session to the login, setting nothing', async () => {
    mocks.state.sessionId = undefined;
    const response = await githubConnect();
    expectLocation(response, '/login');
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('sends the owner to GitHub with a state of their own', async () => {
    const response = await githubConnect();
    const url = authorizeUrl(response);

    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('synthetic-client-id');
    expect(url.searchParams.get('scope')).toBe('repo');
    expect(url.searchParams.get('redirect_uri')).toMatch(/\/api\/github\/callback$/);

    const state = url.searchParams.get('state') ?? '';
    expect(state.length).toBeGreaterThanOrEqual(32);
    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toContain(`${GITHUB_OAUTH_STATE_COOKIE}=${state}`);
    expect(cookie).toContain('HttpOnly');
    expect(cookie.toLowerCase()).toContain('samesite=lax');
    expect(cookie).toContain('Path=/;');
    expect(cookie).not.toContain('Domain=');
    expect(cookie.toLowerCase()).toContain('max-age=600');
  });

  it('never repeats a state', async () => {
    const [first, second] = [await githubConnect(), await githubConnect()];
    expect(authorizeUrl(first).searchParams.get('state')).not.toBe(authorizeUrl(second).searchParams.get('state'));
  });

  it('closes the loop: the state it issued is the one the callback accepts', async () => {
    const started = await githubConnect();
    const state = authorizeUrl(started).searchParams.get('state') ?? '';
    const response = await githubCallback(callbackRequest(`code=synthetic-code&state=${state}`, state));
    expectLocation(response, '/repository?github=connected&account=someone');
  });
});

describe('QA-CRP-F1: no redirect carries the bind address', () => {
  it('a missing code', async () => {
    expectLocation(await githubCallback(callbackRequest(`state=${STATE}`)), '/repository?error=no_code');
  });

  it('a refused token exchange', async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ error_description: 'bad code' }));
    expectLocation(await githubCallback(callbackRequest()), '/repository?error=bad%20code');
  });

  it('an unexpected failure', async () => {
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    expectLocation(await githubCallback(callbackRequest()), '/repository?error=network%20down');
  });
});

describe('SF-canal-repositorio-06: the account actions require the owner', () => {
  const form = () => {
    const data = new FormData();
    data.set('login', 'someone');
    return data;
  };

  it.each([
    ['disconnect', disconnectGitHubAction, mocks.disconnectGitHub],
    ['switch', switchGitHubAccountAction, mocks.switchActiveAccount],
  ])('%s: without a session nothing changes, and the visitor goes to the login', async (_label, action, effect) => {
    mocks.state.sessionId = undefined;
    await expect(action(form())).rejects.toMatchObject({ path: '/login' });
    expect(effect).not.toHaveBeenCalled();
  });

  it.each([
    ['disconnect', disconnectGitHubAction, mocks.disconnectGitHub],
    ['switch', switchGitHubAccountAction, mocks.switchActiveAccount],
  ])('%s: a session that is no longer active changes nothing either', async (_label, action, effect) => {
    mocks.state.activeSession = null;
    await expect(action(form())).rejects.toMatchObject({ path: '/login' });
    expect(effect).not.toHaveBeenCalled();
  });

  it.each([
    ['disconnect', disconnectGitHubAction, mocks.disconnectGitHub],
    ['switch', switchGitHubAccountAction, mocks.switchActiveAccount],
  ])('%s: the owner still can', async (_label, action, effect) => {
    await expect(action(form())).rejects.toMatchObject({ path: '/repository' });
    expect(effect).toHaveBeenCalledWith('someone');
  });
});

describe('SF-canal-repositorio-09: the token never reaches the database in the clear', () => {
  it('the callback stores it sealed', async () => {
    fetchMock.mockImplementationOnce(async () => Response.json({ access_token: 'gho_new_synthetic_token' }));

    await githubCallback(callbackRequest());

    const calls = mocks.prisma.gitHubConnection.upsert.mock.calls as unknown as Array<[{ create: { accessToken: string }; update: { accessToken: string } }]>;
    const stored = calls[0]![0];
    expect(stored.create.accessToken).not.toContain('gho_new_synthetic_token');
    expect(stored.update.accessToken).not.toContain('gho_new_synthetic_token');
    expect(stored.create.accessToken.startsWith('v1.')).toBe(true);
  });
});
