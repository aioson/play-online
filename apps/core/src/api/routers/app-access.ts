import { createHmac, timingSafeEqual } from 'node:crypto';

import { z } from 'zod';

import { publicProcedure, router } from '../trpc.js';

/**
 * play-online-service Phase 1 (CAP-01, AC-01, AC-06, IF-01) — o Play Online
 * decide quem abre um app instalado aqui.
 *
 * Um app instalado não sabe de quem é a instalação em que ele roda: ele só vê
 * o ApiToken que a pessoa acabou de apresentar, e um ApiToken válido de outra
 * conta continua sendo um ApiToken válido. Quem sabe é este processo, que tem
 * a linha `Installation` com o dono. Por isso a emissão da sessão do app passa
 * por aqui: identidade conferida no aioson.com **e** vínculo conferido na
 * instalação, antes de o app selar qualquer cookie.
 *
 * `publicProcedure` de propósito: o `X-Internal-Auth` é o segredo do painel, e
 * entregá-lo a um app instalado seria dar a ele o PaaS inteiro — exatamente o
 * que RULE proíbe. A autenticação desta rota é a credencial de serviço
 * restrita, que só abre `appAccess` e é derivada por instalação/app. Ela viaja
 * no input e não em header porque o `Context` do tRPC deste core é montado a
 * partir de headers fixos; mudar a fábrica do contexto para um caso só sairia
 * do recorte desta fase (registrado em `spec-play-online-service.md`).
 */

const CREDENTIAL_PREFIX = 'pas1';
const CREDENTIAL_PURPOSE = 'aioson-play-app-credential-v1';
/** Folga de relógio aceita entre quem emite e quem confere. */
const CLOCK_SKEW_SECONDS = 300;

export interface AppCredentialClaims {
  /** Slug do app a que a credencial pertence. */
  slug: string;
  /** `aioson_play_id` da instalação que a emitiu. */
  inst: string;
  /** Emissão, em segundos epoch. */
  iat: number;
}

export type AppAccessDenialReason =
  | 'unauthenticated'
  | 'not_installation_owner'
  | 'app_not_installed'
  | 'credential_revoked'
  | 'unavailable';

export interface AppAccessGranted {
  ok: true;
  accountId: string;
  installationId: string;
  appSlug: string;
  userId: string;
  email: string;
  displayName?: string;
  plan?: string;
  subscriptionId?: string;
  allowedFeatures: string[];
}

export interface AppAccessDenied {
  ok: false;
  reason: AppAccessDenialReason;
  /** Para o log do operador. Nunca contém token nem credencial. */
  message: string;
}

export type AppAccessResult = AppAccessGranted | AppAccessDenied;

// ---- Credencial de serviço --------------------------------------------------

function credentialKey(rootSecret: string): Buffer {
  return createHmac('sha256', rootSecret).update(CREDENTIAL_PURPOSE).digest();
}

function base64UrlEncode(value: Buffer | string): string {
  return Buffer.from(value).toString('base64url');
}

/**
 * Emite a credencial restrita de uma instalação para um app. Chamada pelo
 * wizard no momento em que o app é instalado.
 *
 * Revogação disponível nesta fase: desinstalar o app (a linha some e a
 * credencial deixa de resolver) ou girar o `INTERNAL_API_SECRET` pela CLI
 * `rotate-secret` (derruba todas de uma vez). Revogação por credencial exige a
 * tabela que chega na migração da fase 3/4 — registrado em
 * `spec-play-online-service.md` para não passar por esquecimento.
 */
export function mintAppCredential(
  claims: AppCredentialClaims,
  rootSecret: string,
): string {
  if (!rootSecret) throw new Error('INTERNAL_API_SECRET is required to mint an app credential');
  const payload = base64UrlEncode(JSON.stringify(claims));
  const mac = createHmac('sha256', credentialKey(rootSecret)).update(payload).digest();
  return `${CREDENTIAL_PREFIX}.${payload}.${base64UrlEncode(mac)}`;
}

/** Confere o selo da credencial. Não olha banco — só diz se nós a emitimos. */
export function verifyAppCredential(
  credential: string | undefined,
  rootSecret: string,
): AppCredentialClaims | null {
  if (!credential || !rootSecret) return null;
  const parts = credential.split('.');
  if (parts.length !== 3 || parts[0] !== CREDENTIAL_PREFIX) return null;

  const expected = createHmac('sha256', credentialKey(rootSecret)).update(parts[1]!).digest();
  let presented: Buffer;
  try {
    presented = Buffer.from(parts[2]!, 'base64url');
  } catch {
    return null;
  }
  if (presented.length !== expected.length) return null;
  if (!timingSafeEqual(presented, expected)) return null;

  try {
    const claims = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8'));
    if (
      typeof claims?.slug !== 'string' ||
      typeof claims?.inst !== 'string' ||
      typeof claims?.iat !== 'number'
    ) {
      return null;
    }
    return { slug: claims.slug, inst: claims.inst, iat: claims.iat };
  } catch {
    return null;
  }
}

// ---- Resolução do acesso ----------------------------------------------------

export interface InstallationRow {
  aiosonPlayId: string;
  ownerUserId: string;
  ownerEmail: string;
}

export interface AppRow {
  slug: string;
  status: string;
  installedAt: Date;
}

export interface AiosonComIdentity {
  ok: boolean;
  userId: string;
  email: string;
  displayName?: string;
  plan?: string;
  subscriptionId?: string;
  allowedFeatures: string[];
}

export interface AppAccessDeps {
  rootSecret: string;
  findInstallation: () => Promise<InstallationRow | null>;
  findApp: (slug: string) => Promise<AppRow | null>;
  validateUserToken: (token: string) => Promise<AiosonComIdentity | null>;
  now?: () => number;
}

export interface AppAccessInput {
  appCredential: string;
  userToken: string;
}

/** Status em que a instalação do app já não autoriza ninguém. */
const REVOKED_APP_STATUSES = new Set(['uninstalling']);

/**
 * A decisão inteira, sem tRPC no caminho — é esta função que
 * `apps/core/tests/app-access.test.ts` exercita com duas contas e duas
 * instalações.
 */
export async function resolveAppAccess(
  deps: AppAccessDeps,
  input: AppAccessInput,
): Promise<AppAccessResult> {
  const claims = verifyAppCredential(input.appCredential, deps.rootSecret);
  if (!claims) {
    return { ok: false, reason: 'credential_revoked', message: 'credencial de serviço inválida' };
  }

  const installation = await deps.findInstallation();
  if (!installation) {
    return { ok: false, reason: 'unavailable', message: 'instalação ainda não registrada' };
  }
  // Replay entre instalações: a credencial emitida em outro Play não vale aqui,
  // mesmo que o selo confira — o segredo pode ser o mesmo em uma restauração.
  if (claims.inst !== installation.aiosonPlayId) {
    return { ok: false, reason: 'credential_revoked', message: 'credencial de outra instalação' };
  }

  const app = await deps.findApp(claims.slug);
  if (!app) {
    return { ok: false, reason: 'app_not_installed', message: 'app não instalado nesta instalação' };
  }
  if (REVOKED_APP_STATUSES.has(app.status)) {
    return { ok: false, reason: 'credential_revoked', message: 'app em remoção' };
  }
  // Credencial datada no futuro não veio deste emissor: ou o relógio de quem
  // emitiu está errado, ou a claim foi montada à mão.
  const nowSeconds = Math.floor((deps.now?.() ?? Date.now()) / 1000);
  if (claims.iat > nowSeconds + CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: 'credential_revoked', message: 'credencial datada no futuro' };
  }

  if (!input.userToken) {
    return { ok: false, reason: 'unauthenticated', message: 'ApiToken ausente' };
  }

  let identity: AiosonComIdentity | null;
  try {
    identity = await deps.validateUserToken(input.userToken);
  } catch {
    return { ok: false, reason: 'unavailable', message: 'aioson.com não respondeu a validação' };
  }
  if (!identity || !identity.ok || !identity.userId) {
    return { ok: false, reason: 'unauthenticated', message: 'aioson.com recusou o ApiToken' };
  }

  // O vínculo. Identidade válida não é autorização: precisa ser a conta dona
  // desta instalação (AC-06).
  if (identity.userId !== installation.ownerUserId) {
    return {
      ok: false,
      reason: 'not_installation_owner',
      message: 'conta autenticada não é a dona desta instalação',
    };
  }

  return {
    ok: true,
    accountId: installation.ownerUserId,
    installationId: installation.aiosonPlayId,
    appSlug: app.slug,
    userId: identity.userId,
    email: identity.email || installation.ownerEmail,
    ...(identity.displayName ? { displayName: identity.displayName } : {}),
    ...(identity.plan ? { plan: identity.plan } : {}),
    ...(identity.subscriptionId ? { subscriptionId: identity.subscriptionId } : {}),
    allowedFeatures: identity.allowedFeatures,
  };
}

// ---- Identidade no aioson.com ----------------------------------------------

export function aiosonComBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return (env.AIOSON_COM_URL ?? 'https://aioson.com').replace(/\/$/, '');
}

/**
 * Mesmo contrato que o app já usa hoje (`/api/auth/validate`), lido aqui para
 * que a identidade e o vínculo sejam conferidos no mesmo lugar.
 */
export async function validateAgainstAiosonCom(
  token: string,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<AiosonComIdentity | null> {
  const response = await fetchImpl(`${aiosonComBaseUrl(env)}/api/auth/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;

  const raw = (await response.json()) as Record<string, unknown>;
  const user = (raw.user ?? {}) as Record<string, unknown>;
  const ok = raw.ok === true || raw.valid === true;
  return {
    ok,
    userId: String(raw.userId ?? user.id ?? ''),
    email: String(raw.email ?? user.email ?? ''),
    displayName: (raw.displayName ?? user.displayName) as string | undefined,
    plan: (raw.plan ?? user.plan) as string | undefined,
    subscriptionId: raw.subscriptionId as string | undefined,
    allowedFeatures: Array.isArray(raw.allowedFeatures) ? (raw.allowedFeatures as string[]) : [],
  };
}

// ---- Router -----------------------------------------------------------------

const resolveInput = z.object({
  appCredential: z.string().min(1).max(2048),
  userToken: z.string().min(1).max(8192),
});

export const appAccessRouter = router({
  resolve: publicProcedure
    .input(resolveInput)
    .mutation(async ({ ctx, input }): Promise<AppAccessResult> => {
      const rootSecret = process.env.INTERNAL_API_SECRET ?? '';
      return resolveAppAccess(
        {
          rootSecret,
          findInstallation: async () => {
            const row = await ctx.services.prisma.installation.findFirst({
              orderBy: { installedAt: 'asc' },
              select: { aiosonPlayId: true, ownerUserId: true, ownerEmail: true },
            });
            return row ?? null;
          },
          findApp: async (slug: string) => {
            const row = await ctx.services.prisma.app.findUnique({
              where: { slug },
              select: { slug: true, status: true, installedAt: true },
            });
            return row ? { slug: row.slug, status: String(row.status), installedAt: row.installedAt } : null;
          },
          validateUserToken: (token: string) => validateAgainstAiosonCom(token),
        },
        input,
      );
    }),
});
