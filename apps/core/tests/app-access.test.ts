// play-online-service Phase 1 — `appAccess.resolve` (CAP-01, AC-01, AC-06, IF-01).
//
// O que estes testes precisam provar é uma frase só: um ApiToken válido não é
// autorização. Duas contas, duas instalações, e a pergunta em cada caso é se o
// Play Online separa "esta pessoa existe" de "esta pessoa é dona daqui".
//
// A decisão é exercitada de verdade — `resolveAppAccess` é a mesma função que
// a procedure chama em produção, e o último bloco chama a procedure pelo
// `createCaller`, com o Prisma stubbado no lugar do banco.

import { describe, expect, it, vi } from 'vitest';

import {
  mintAppCredential,
  resolveAppAccess,
  verifyAppCredential,
  type AppAccessDeps,
  type AiosonComIdentity,
} from '../src/api/routers/app-access.js';
import { appRouter } from '../src/api/routers/_root.js';
import type { AppServices } from '../src/api/services.js';
import type { Context } from '../src/api/trpc.js';

const SECRET = 'internal-api-secret-de-teste-0123456789';
const APP_SLUG = 'atendimento-pwa';

const INSTALLATION_A = {
  aiosonPlayId: '0190a1b2-c3d4-7e5f-8901-aaaaaaaaaaaa',
  ownerUserId: 'user-alice',
  ownerEmail: 'alice@exemplo.com',
};
const INSTALLATION_B = {
  aiosonPlayId: '0190a1b2-c3d4-7e5f-8901-bbbbbbbbbbbb',
  ownerUserId: 'user-bruno',
  ownerEmail: 'bruno@exemplo.com',
};

const APP_ROW = {
  slug: APP_SLUG,
  status: 'running',
  installedAt: new Date('2026-09-01T10:00:00.000Z'),
};

function identity(userId: string, email: string): AiosonComIdentity {
  return {
    ok: true,
    userId,
    email,
    displayName: 'Conta de teste',
    plan: 'whatsapp_smart_service',
    subscriptionId: `sub-${userId}`,
    allowedFeatures: ['whatsapp_pwa_access'],
  };
}

function deps(overrides: Partial<AppAccessDeps> = {}): AppAccessDeps {
  return {
    rootSecret: SECRET,
    findInstallation: async () => INSTALLATION_A,
    findApp: async (slug) => (slug === APP_SLUG ? APP_ROW : null),
    validateUserToken: async () => identity(INSTALLATION_A.ownerUserId, INSTALLATION_A.ownerEmail),
    ...overrides,
  };
}

function credentialFor(installationId: string, slug = APP_SLUG, secret = SECRET): string {
  return mintAppCredential(
    { slug, inst: installationId, iat: Math.floor(Date.parse('2026-09-01T10:00:30.000Z') / 1000) },
    secret,
  );
}

describe('credencial de serviço da instalação', () => {
  it('só é aceita pelo segredo que a emitiu, e não sobrevive a adulteração', () => {
    const credential = credentialFor(INSTALLATION_A.aiosonPlayId);

    expect(verifyAppCredential(credential, SECRET)).toMatchObject({
      slug: APP_SLUG,
      inst: INSTALLATION_A.aiosonPlayId,
    });

    // Girar o INTERNAL_API_SECRET é a revogação em massa desta fase.
    expect(verifyAppCredential(credential, 'outro-segredo-qualquer-0123456789')).toBeNull();

    // Trocar o slug nas claims sem poder reassinar não passa.
    const [prefix, payload, mac] = credential.split('.');
    const forged = Buffer.from(JSON.stringify({ slug: 'outro-app', inst: INSTALLATION_A.aiosonPlayId, iat: 1 }))
      .toString('base64url');
    expect(verifyAppCredential(`${prefix}.${forged}.${mac}`, SECRET)).toBeNull();
    expect(verifyAppCredential(`${prefix}.${payload}.${'A'.repeat(43)}`, SECRET)).toBeNull();
    expect(verifyAppCredential('token-inventado', SECRET)).toBeNull();
    expect(verifyAppCredential(undefined, SECRET)).toBeNull();
  });
});

describe('appAccess — identidade conferida e vínculo conferido (AC-01)', () => {
  it('devolve o vínculo quando quem entra é a dona da instalação', async () => {
    const result = await resolveAppAccess(deps(), {
      appCredential: credentialFor(INSTALLATION_A.aiosonPlayId),
      userToken: 'token-da-alice',
    });

    expect(result).toMatchObject({
      ok: true,
      accountId: INSTALLATION_A.ownerUserId,
      installationId: INSTALLATION_A.aiosonPlayId,
      appSlug: APP_SLUG,
      userId: INSTALLATION_A.ownerUserId,
      allowedFeatures: ['whatsapp_pwa_access'],
    });
  });

  it('recusa um ApiToken que o aioson.com não valida', async () => {
    const result = await resolveAppAccess(
      deps({ validateUserToken: async () => null }),
      { appCredential: credentialFor(INSTALLATION_A.aiosonPlayId), userToken: 'token-expirado' },
    );
    expect(result).toMatchObject({ ok: false, reason: 'unauthenticated' });
  });

  it('não transforma indisponibilidade do aioson.com em acesso', async () => {
    const result = await resolveAppAccess(
      deps({
        validateUserToken: async () => {
          throw new Error('ECONNREFUSED');
        },
      }),
      { appCredential: credentialFor(INSTALLATION_A.aiosonPlayId), userToken: 'token-da-alice' },
    );
    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });
});

describe('appAccess — dois clientes, duas instalações (AC-06)', () => {
  it('nega a conta válida que não é a dona desta instalação', async () => {
    const result = await resolveAppAccess(
      deps({
        validateUserToken: async () => identity(INSTALLATION_B.ownerUserId, INSTALLATION_B.ownerEmail),
      }),
      { appCredential: credentialFor(INSTALLATION_A.aiosonPlayId), userToken: 'token-do-bruno' },
    );

    expect(result).toMatchObject({ ok: false, reason: 'not_installation_owner' });
    // A recusa não vaza nada do negócio da Alice.
    expect(JSON.stringify(result)).not.toContain(INSTALLATION_A.ownerEmail);
    expect(JSON.stringify(result)).not.toContain(INSTALLATION_A.ownerUserId);
  });

  it('replay: a credencial de uma instalação não abre a outra', async () => {
    // Mesmo segredo nas duas — o caso de uma restauração de backup.
    const result = await resolveAppAccess(
      deps({ findInstallation: async () => INSTALLATION_B }),
      { appCredential: credentialFor(INSTALLATION_A.aiosonPlayId), userToken: 'token-do-bruno' },
    );
    expect(result).toMatchObject({ ok: false, reason: 'credential_revoked' });
  });

  it('replay: o ApiToken da dona não vale na instalação do outro', async () => {
    const result = await resolveAppAccess(
      deps({
        findInstallation: async () => INSTALLATION_B,
        validateUserToken: async () => identity(INSTALLATION_A.ownerUserId, INSTALLATION_A.ownerEmail),
      }),
      { appCredential: credentialFor(INSTALLATION_B.aiosonPlayId), userToken: 'token-da-alice' },
    );
    expect(result).toMatchObject({ ok: false, reason: 'not_installation_owner' });
  });
});

describe('appAccess — revogação', () => {
  it('app desinstalado deixa de resolver', async () => {
    const result = await resolveAppAccess(deps({ findApp: async () => null }), {
      appCredential: credentialFor(INSTALLATION_A.aiosonPlayId),
      userToken: 'token-da-alice',
    });
    expect(result).toMatchObject({ ok: false, reason: 'app_not_installed' });
  });

  it('app em remoção deixa de resolver antes de a linha sumir', async () => {
    const result = await resolveAppAccess(
      deps({ findApp: async () => ({ ...APP_ROW, status: 'uninstalling' }) }),
      { appCredential: credentialFor(INSTALLATION_A.aiosonPlayId), userToken: 'token-da-alice' },
    );
    expect(result).toMatchObject({ ok: false, reason: 'credential_revoked' });
  });

  it('credencial emitida por outro segredo não resolve', async () => {
    const result = await resolveAppAccess(deps(), {
      appCredential: credentialFor(INSTALLATION_A.aiosonPlayId, APP_SLUG, 'segredo-anterior-0123456789abcdef'),
      userToken: 'token-da-alice',
    });
    expect(result).toMatchObject({ ok: false, reason: 'credential_revoked' });
  });

  it('credencial datada no futuro não resolve', async () => {
    const future = mintAppCredential(
      {
        slug: APP_SLUG,
        inst: INSTALLATION_A.aiosonPlayId,
        iat: Math.floor(Date.now() / 1000) + 3600,
      },
      SECRET,
    );
    const result = await resolveAppAccess(deps(), {
      appCredential: future,
      userToken: 'token-da-alice',
    });
    expect(result).toMatchObject({ ok: false, reason: 'credential_revoked' });
  });

  it('instalação ainda não registrada não autoriza ninguém', async () => {
    const result = await resolveAppAccess(deps({ findInstallation: async () => null }), {
      appCredential: credentialFor(INSTALLATION_A.aiosonPlayId),
      userToken: 'token-da-alice',
    });
    expect(result).toMatchObject({ ok: false, reason: 'unavailable' });
  });
});

describe('appAccess.resolve — a procedure registrada em _root', () => {
  function makeContext(): Context {
    const prisma = {
      installation: {
        findFirst: vi.fn(async () => INSTALLATION_A),
      },
      app: {
        findUnique: vi.fn(async ({ where }: { where: { slug: string } }) =>
          where.slug === APP_SLUG ? APP_ROW : null,
        ),
      },
    };
    return {
      services: { prisma } as unknown as AppServices,
      // Sem X-Internal-Auth de propósito: a rota é chamada por um app
      // instalado, que não tem o segredo do painel (IF-01).
      auth: { authenticated: false },
      actor: { kind: 'panel' },
    };
  }

  it('responde sem X-Internal-Auth e continua exigindo a credencial de serviço', async () => {
    const previousSecret = process.env.INTERNAL_API_SECRET;
    const previousUrl = process.env.AIOSON_COM_URL;
    process.env.INTERNAL_API_SECRET = SECRET;
    process.env.AIOSON_COM_URL = 'https://aioson.test';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          userId: INSTALLATION_A.ownerUserId,
          email: INSTALLATION_A.ownerEmail,
          allowedFeatures: ['whatsapp_pwa_access'],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    try {
      const caller = appRouter.createCaller(makeContext());

      await expect(
        caller.appAccess.resolve({
          appCredential: credentialFor(INSTALLATION_A.aiosonPlayId),
          userToken: 'token-da-alice',
        }),
      ).resolves.toMatchObject({ ok: true, installationId: INSTALLATION_A.aiosonPlayId });

      await expect(
        caller.appAccess.resolve({ appCredential: 'pas1.nao.vale', userToken: 'token-da-alice' }),
      ).resolves.toMatchObject({ ok: false, reason: 'credential_revoked' });

      // O ApiToken vai no header Authorization, nunca na URL.
      const [url, init] = fetchSpy.mock.calls[0]!;
      expect(String(url)).toBe('https://aioson.test/api/auth/validate');
      expect(String(url)).not.toContain('token-da-alice');
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer token-da-alice');
    } finally {
      fetchSpy.mockRestore();
      if (previousSecret === undefined) delete process.env.INTERNAL_API_SECRET;
      else process.env.INTERNAL_API_SECRET = previousSecret;
      if (previousUrl === undefined) delete process.env.AIOSON_COM_URL;
      else process.env.AIOSON_COM_URL = previousUrl;
    }
  });
});
