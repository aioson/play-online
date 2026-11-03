import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import type { CredentialState } from './access-state.js';

/**
 * A credencial de IA de um app instalado, nos dois modos (play-online-service
 * Phase 3, gateway-ia-central Phase 3 — CAP-gic-ownership-proof,
 * CAP-gic-revocation; OQ-6, RULE-gic-09, RULE-gic-19).
 *
 * Dois formatos, duas raízes, duas redes:
 *
 * - **`pac1`** — tenant hospedado. Assinada com uma chave derivada de
 *   `HOSTING_API_KEY`, emitida pelo token de tenant (`pts1`) e aceita só na
 *   rede privada do host (`hosting-api`).
 * - **`pac2`** — Play num VPS próprio. Assinada com `HOSTING_AI_CREDENTIAL_KEY`,
 *   emitida em troca de uma prova de posse do aioson.com e aceita só na
 *   superfície pública (`hosting-ai`), que nunca vê `HOSTING_API_KEY`.
 *
 * Separar as raízes é o que deixa o processo exposto à internet sem o segredo
 * que abre o ciclo de vida dos tenants: vazar o `hosting-ai` não forja `pac1`.
 *
 * O selo prova origem, não permissão. Quem decide se a credencial ainda vale é
 * o registro (`app_ai_credentials`), que guarda o hash — nunca a credencial.
 */

const HOSTED_PREFIX = 'pac1';
const HOSTED_PURPOSE = 'aioson-play-ai-credential-v1';
const VPS_PREFIX = 'pac2';
const VPS_PURPOSE = 'aioson-play-ai-credential-v2';

/** Tamanho mínimo de `HOSTING_AI_CREDENTIAL_KEY` (OQ-6). */
export const MIN_VPS_CREDENTIAL_KEY_LENGTH = 32;

export type InstallationKind = 'hosted' | 'vps';

export interface AiCredentialClaims {
  /** Conta dona da instância, no aioson.com. */
  acc: string;
  /** Slug do tenant hospedado; `null` numa credencial de VPS (`pac2`). */
  tenant: string | null;
  /** Slug do app instalado que está chamando. */
  app: string;
  /** `aioson_play_id` da instalação. */
  inst: string;
  /** Emissão, em segundos epoch. */
  iat: number;
}

/** Quem assinou esta credencial. Uma superfície aceita um formato só. */
export interface CredentialSeal {
  verify(credential: string): AiCredentialClaims | null;
}

// ---- Selo -------------------------------------------------------------------

function sealKey(secret: string, purpose: string): Buffer {
  return createHmac('sha256', secret).update(purpose).digest();
}

function seal(prefix: string, purpose: string, secret: string, body: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  const mac = createHmac('sha256', sealKey(secret, purpose)).update(payload).digest('base64url');
  return `${prefix}.${payload}.${mac}`;
}

function open(prefix: string, purpose: string, secret: string, credential: string | undefined): Record<string, unknown> | null {
  if (!credential || !secret) return null;
  const parts = credential.split('.');
  if (parts.length !== 3 || parts[0] !== prefix) return null;

  const expected = createHmac('sha256', sealKey(secret, purpose)).update(parts[1]!).digest();
  const presented = Buffer.from(parts[2]!, 'base64url');
  if (presented.length !== expected.length || !timingSafeEqual(presented, expected)) return null;

  try {
    const body = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as unknown;
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

export function mintAiCredential(claims: AiCredentialClaims, rootSecret: string): string {
  if (!rootSecret) throw new Error('hosting API key is required to mint an AI credential');
  if (claims.tenant === null) throw new Error('a hosted AI credential needs a tenant');
  return seal(HOSTED_PREFIX, HOSTED_PURPOSE, rootSecret, { ...claims });
}

export function verifyAiCredential(credential: string | undefined, rootSecret: string): AiCredentialClaims | null {
  const body = open(HOSTED_PREFIX, HOSTED_PURPOSE, rootSecret, credential);
  if (!body || !isText(body.acc) || !isText(body.tenant) || !isText(body.app) || !isText(body.inst)) return null;
  return {
    acc: body.acc,
    tenant: body.tenant,
    app: body.app,
    inst: body.inst,
    iat: typeof body.iat === 'number' ? body.iat : 0,
  };
}

/** `pac2`: conta, instalação e app vêm da prova verificada, nunca do corpo. */
export function mintVpsAiCredential(claims: Omit<AiCredentialClaims, 'tenant'>, credentialKey: string): string {
  if (credentialKey.length < MIN_VPS_CREDENTIAL_KEY_LENGTH) {
    throw new Error('HOSTING_AI_CREDENTIAL_KEY is required to mint a VPS AI credential');
  }
  return seal(VPS_PREFIX, VPS_PURPOSE, credentialKey, {
    acc: claims.acc,
    inst: claims.inst,
    app: claims.app,
    kind: 'vps',
    iat: claims.iat,
  });
}

export function verifyVpsAiCredential(credential: string | undefined, credentialKey: string): AiCredentialClaims | null {
  if (credentialKey.length < MIN_VPS_CREDENTIAL_KEY_LENGTH) return null;
  const body = open(VPS_PREFIX, VPS_PURPOSE, credentialKey, credential);
  if (!body || body.kind !== 'vps' || !isText(body.acc) || !isText(body.app) || !isText(body.inst)) return null;
  return {
    acc: body.acc,
    tenant: null,
    app: body.app,
    inst: body.inst,
    iat: typeof body.iat === 'number' ? body.iat : 0,
  };
}

/** Rede privada: só `pac1`. */
export function hostedCredentialSeal(rootSecret: string): CredentialSeal {
  return { verify: (credential) => verifyAiCredential(credential, rootSecret) };
}

/** Superfície pública: só `pac2` (OQ-6). */
export function vpsCredentialSeal(credentialKey: string): CredentialSeal {
  return { verify: (credential) => verifyVpsAiCredential(credential, credentialKey) };
}

/** SHA-256 da credencial. O registro guarda o hash, nunca a credencial. */
export function credentialFingerprint(credential: string): string {
  return createHash('sha256').update(credential).digest('hex');
}

// ---- Registro (Prisma, tipado à mão) ----------------------------------------

export interface AppAiCredentialRow {
  accountId: string;
  tenantSlug: string | null;
  appSlug: string;
  installationId: string;
  /** `InstallationKind` na escrita; a coluna é texto, então a leitura é `string`. */
  installationKind: string;
  accountEmail: string | null;
  credentialHash: string;
  revokedAt: Date | null;
  revokedReason: string | null;
}

export interface CredentialWhere {
  credentialHash?: string;
  accountId?: string;
  installationId?: string | { in: string[] };
  installationKind?: InstallationKind;
  revokedAt?: null;
}

export interface CredentialUpdate {
  revokedAt?: Date;
  revokedReason?: string;
  lastUsedAt?: Date;
  lastRevalidatedAt?: Date;
}

export interface AppAiCredentialDelegate {
  findUnique(args: { where: { credentialHash: string } }): PromiseLike<AppAiCredentialRow | null>;
  upsert(args: {
    where: { installationId_appSlug: { installationId: string; appSlug: string } };
    create: AppAiCredentialRow & { issuedAt?: Date };
    update: Partial<AppAiCredentialRow> & { issuedAt?: Date };
  }): PromiseLike<unknown>;
  updateMany(args: { where: CredentialWhere; data: CredentialUpdate }): PromiseLike<{ count: number }>;
}

interface TenantStatusDelegate {
  findUnique(args: { where: { slug: string } }): PromiseLike<{ status: string } | null>;
}

export interface AiAccessClient {
  appAiCredential: AppAiCredentialDelegate;
  tenant: TenantStatusDelegate;
}

/** Motivo gravado quando a revalidação da posse revoga (RULE-gic-13). */
export const OWNERSHIP_LOST_REASON = 'ownership_lost';

/**
 * Quem foi desligado. Uma instância suspensa ou removida — ou um app cuja
 * credencial foi revogada — não continua consumindo IA do operador só porque o
 * selo ainda confere.
 *
 * A política devolve **por que** a credencial não vale, e esse motivo sai no
 * `detail` de `credential_revoked` — o app decide o que mostrar, o operador lê
 * no log sem abrir o banco.
 */
export interface AiAccessPolicy {
  /** Recebe a credencial apresentada porque o registro é por impressão digital. */
  resolve(claims: AiCredentialClaims, credential: string): Promise<CredentialState>;
  /** Grava o último uso de uma chamada concedida. Falhar aqui não recusa nada. */
  recordUse?(credential: string): Promise<void>;
}

/** Estados em que o tenant ainda pode consumir IA do operador. */
const ACTIVE_TENANT_STATUSES = new Set(['active']);

export interface PrismaAiAccessPolicyOptions {
  /**
   * Apps que o operador declara servir (`HOSTING_AI_SERVED_APPS`, RULE-gic-17).
   * App retirado da lista passa a ser recusado como revogado, sem esperar
   * ninguém reemitir nem revogar nada.
   */
  servedApps: ReadonlySet<string>;
  now?: () => Date;
}

export class PrismaAiAccessPolicy implements AiAccessPolicy {
  private readonly prisma: AiAccessClient;
  private readonly servedApps: ReadonlySet<string>;
  private readonly now: () => Date;

  constructor(prisma: AiAccessClient, options: PrismaAiAccessPolicyOptions) {
    this.prisma = prisma;
    this.servedApps = options.servedApps;
    this.now = options.now ?? (() => new Date());
  }

  async resolve(claims: AiCredentialClaims, credential: string): Promise<CredentialState> {
    const registered = await this.prisma.appAiCredential.findUnique({
      where: { credentialHash: credentialFingerprint(credential) },
    });
    // Sem registro a credencial é órfã: foi assinada por esta chave, mas não
    // corresponde a nenhuma emissão viva. Vale como revogada.
    if (!registered) return 'orphan';
    if (registered.revokedAt) {
      return registered.revokedReason === OWNERSHIP_LOST_REASON ? 'ownership_lost' : 'revoked';
    }
    if (!matchesRegistration(registered, claims)) return 'orphan';
    if (!this.servedApps.has(claims.app)) return 'app_not_served';

    // Um VPS não tem tenant: quem responde por ele é a revalidação da posse.
    if (claims.tenant === null) return 'active';
    const tenant = await this.prisma.tenant.findUnique({ where: { slug: claims.tenant } });
    return tenant && ACTIVE_TENANT_STATUSES.has(tenant.status) ? 'active' : 'tenant_inactive';
  }

  async recordUse(credential: string): Promise<void> {
    await this.prisma.appAiCredential.updateMany({
      where: { credentialHash: credentialFingerprint(credential) },
      data: { lastUsedAt: this.now() },
    });
  }
}

function matchesRegistration(registered: AppAiCredentialRow, claims: AiCredentialClaims): boolean {
  if (registered.appSlug !== claims.app || registered.installationId !== claims.inst) return false;
  if (claims.tenant === null) return registered.installationKind === 'vps';
  return registered.installationKind === 'hosted' && registered.tenantSlug === claims.tenant;
}

/**
 * Registra uma emissão. A chave é (instalação, app) nos dois modos: reemitir
 * aposenta a anterior, e duas instalações da mesma conta e app têm cada uma a
 * sua (AC-gic-34).
 */
async function register(
  prisma: Pick<AiAccessClient, 'appAiCredential'>,
  row: AppAiCredentialRow,
): Promise<void> {
  const issuedAt = new Date();
  await prisma.appAiCredential.upsert({
    where: { installationId_appSlug: { installationId: row.installationId, appSlug: row.appSlug } },
    create: { ...row, issuedAt },
    update: { ...row, issuedAt },
  });
}

/** Emite e registra a credencial hospedada (`pac1`) de um app. */
export async function issueAiCredential(
  prisma: Pick<AiAccessClient, 'appAiCredential'>,
  claims: AiCredentialClaims,
  rootSecret: string,
): Promise<string> {
  const credential = mintAiCredential(claims, rootSecret);
  await register(prisma, {
    accountId: claims.acc,
    tenantSlug: claims.tenant,
    appSlug: claims.app,
    installationId: claims.inst,
    installationKind: 'hosted',
    accountEmail: null,
    credentialHash: credentialFingerprint(credential),
    revokedAt: null,
    revokedReason: null,
  });
  return credential;
}

/**
 * Emite e registra a credencial de VPS (`pac2`). O e-mail só vem quando a
 * prova o trouxe — o operador vende o app (D9); senão a seção Consumo mostra o
 * id da conta.
 */
export async function issueVpsAiCredential(
  prisma: Pick<AiAccessClient, 'appAiCredential'>,
  claims: Omit<AiCredentialClaims, 'tenant'> & { email: string | null },
  credentialKey: string,
): Promise<string> {
  const credential = mintVpsAiCredential(claims, credentialKey);
  await register(prisma, {
    accountId: claims.acc,
    tenantSlug: null,
    appSlug: claims.app,
    installationId: claims.inst,
    installationKind: 'vps',
    accountEmail: claims.email,
    credentialHash: credentialFingerprint(credential),
    revokedAt: null,
    revokedReason: null,
  });
  return credential;
}

/**
 * Revoga pela própria credencial (RULE-gic-09). Idempotente: credencial
 * inexistente ou já revogada conta como confirmação, porque é exatamente o que
 * quem desinstala precisa ouvir para parar de tentar.
 */
export async function revokeAiCredentialByCredential(
  prisma: Pick<AiAccessClient, 'appAiCredential'>,
  credential: string,
  now: Date = new Date(),
): Promise<{ alreadyRevoked: boolean }> {
  const result = await prisma.appAiCredential.updateMany({
    where: { credentialHash: credentialFingerprint(credential), revokedAt: null },
    data: { revokedAt: now },
  });
  return { alreadyRevoked: result.count === 0 };
}
