import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import * as tar from 'tar';

import { canInstallOnVps } from '@aioson-play-online/shared';

import type { AiCredentialRevoker } from '../ai-platform/revocation.js';
import { serverKeyOf, type DatabasePlan, type DatabasePlanDecision, type ManagedServerKey } from '../app-database/app-database-service.js';
import { detectDatabaseRequirement, type DatabaseRequirement } from '../app-database/database-requirement.js';
import type { AppRedisDecision } from '../app-redis/app-redis-service.js';
import { detectRedisRequirement, type RedisRequirement } from '../app-redis/redis-requirement.js';
import type { InstallInput, InstallResult } from '../lifecycle/install.js';
import {
  downloadTarball,
  type DownloadFailureReason,
  type EntitlementDenialCode,
  type MarketplaceClientOptions,
} from './marketplace-client.js';
import { parseEnvExample, type EnvExampleResult } from './env-example-parser.js';
import type { LogEmitterLike } from './log-emitter.js';
import type { InstallSessionRow, SessionStoreLike } from './session-store.js';

// Refoundation Phase 1 (play-online-refoundation, AC-refound-02) — o elo que
// faltava entre o wizard e o pipeline: nada executava o install quando a
// sessão chegava em `installing` (o Downloader de produção só aceita path
// local; `downloadTarball` HTTPS estava órfão). Este módulo:
//   1. prepara a sessão (download HTTPS + checksum, parse do .env.example e
//      manifest de dentro do tarball) — `prepareWizardSession`;
//   2. executa o install real quando `start_install`/`retry` transiciona a
//      sessão para `installing` — `runWizardInstall` — emitindo eventos no
//      wizardLogEmitter (SSE) e completando a sessão (done/error).
// LifecycleInstall permanece intocado (RULE-refound-02): recebe o tarball já
// baixado como source local e roda os 13 steps + rollback QA-approved.

const MANIFEST_FILENAME = 'manifest.json';
const ENV_EXAMPLE_FILENAME = '.env.example';
const PRISMA_SCHEMA_FILENAME = 'prisma/schema.prisma';

export interface WizardRunnerDeps {
  sessionStore: SessionStoreLike;
  logEmitter: LogEmitterLike;
  install: { install(input: InstallInput): Promise<InstallResult> };
  installRoot: string;
  /** Marketplace base URL — default AIOSON_COM_URL ?? https://aioson.com. */
  marketplaceBaseUrl?: string;
  /** Injectable fetch for tests (forwarded to downloadTarball). */
  fetch?: MarketplaceClientOptions['fetch'];
  /**
   * gateway-ia-central Phase 2 (RULE-gic-09, BR-gic-12) — a failed install
   * revokes the platform AI credential it was given, and a finished one records
   * how the AI step ended on the app row, where the card reads it.
   */
  aiPlatform?: {
    revoker: Pick<AiCredentialRevoker, 'revokeOrEnqueue'>;
    recordAppState(appId: bigint, state: string): Promise<void>;
  };
  /**
   * banco-do-app (CAP-bda-wizard-step, BR-bda-03, BR-bda-04) — decides where
   * the database of a build that needs one comes from. Absent, `prepare`
   * plans nothing and the wizard keeps the steps of today.
   */
  database?: { decidePlan(requirement: DatabaseRequirement, slug?: string): Promise<DatabasePlanDecision> };
  /** bancos-gerenciados (CAP-bgr-redis-app): where the app's Redis comes from. Absent, nothing is planned. */
  redis?: { decidePlan(requirement: RedisRequirement, slug: string): Promise<AppRedisDecision> };
}

/**
 * The platform AI credential a session carries, if the AI step issued one.
 * It lives inside the encrypted form data, next to the rest of the app's env.
 */
export function sessionAiCredential(
  session: Pick<InstallSessionRow, 'formDataEncrypted' | 'formDataIv' | 'formDataAuthTag'>,
): { credential: string; gatewayUrl: string } | null {
  if (!session.formDataEncrypted || !session.formDataIv || !session.formDataAuthTag) return null;
  try {
    const env = decryptWizardFormData({
      formDataEncrypted: session.formDataEncrypted,
      formDataIv: session.formDataIv,
      formDataAuthTag: session.formDataAuthTag,
    });
    return env.PLAY_AI_CREDENTIAL && env.PLAY_AI_GATEWAY_URL
      ? { credential: env.PLAY_AI_CREDENTIAL, gatewayUrl: env.PLAY_AI_GATEWAY_URL }
      : null;
  } catch {
    return null;
  }
}

// ─── Form-data at-rest crypto (mirror of database-services/secret-crypto) ────

export interface EncryptedWizardFormData {
  formDataEncrypted: string;
  formDataIv: string;
  formDataAuthTag: string;
}

function deriveWizardKey(rootSecret: string): Buffer {
  return Buffer.from(
    hkdfSync(
      'sha256',
      Buffer.from(rootSecret),
      Buffer.from('wizard_form_v1'),
      Buffer.from('aioson-play-online/install-wizard/v1'),
      32,
    ),
  );
}

export function encryptWizardFormData(
  env: Record<string, string>,
  rootSecret = process.env.INTERNAL_API_SECRET,
): EncryptedWizardFormData {
  if (!rootSecret) {
    throw new Error('INTERNAL_API_SECRET is required to encrypt wizard form data');
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveWizardKey(rootSecret), iv);
  const plaintext = JSON.stringify(env);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    formDataEncrypted: encrypted.toString('base64url'),
    formDataIv: iv.toString('base64url'),
    formDataAuthTag: cipher.getAuthTag().toString('base64url'),
  };
}

export function decryptWizardFormData(
  data: EncryptedWizardFormData,
  rootSecret = process.env.INTERNAL_API_SECRET,
): Record<string, string> {
  if (!rootSecret) {
    throw new Error('INTERNAL_API_SECRET is required to decrypt wizard form data');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    deriveWizardKey(rootSecret),
    Buffer.from(data.formDataIv, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(data.formDataAuthTag, 'base64url'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(data.formDataEncrypted, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
  return JSON.parse(plaintext) as Record<string, string>;
}

// ─── Tarball metadata reading ────────────────────────────────────────────────

/**
 * Lê arquivos específicos de dentro do tarball sem extrair para disco.
 * Aceita o layout npm-pack (`package/manifest.json`) e o layout plano
 * (`manifest.json`) — mesmo critério do TarExtractor (single top-level dir).
 */
export async function readTarballEntries(
  tarballPath: string,
  wanted: string[],
): Promise<Record<string, string>> {
  const found: Record<string, string> = {};
  const wantedSet = new Set(wanted);

  await tar.list({
    file: tarballPath,
    onReadEntry: (entry) => {
      const path = entry.path.replace(/^\.\//, '');
      const slash = path.indexOf('/');
      const basename = slash === -1 ? path : path.slice(path.indexOf('/') + 1);
      const match = wantedSet.has(path) ? path : wantedSet.has(basename) ? basename : null;
      if (!match || match in found) {
        entry.resume();
        return;
      }
      const chunks: Buffer[] = [];
      entry.on('data', (c: Buffer) => chunks.push(c));
      entry.on('end', () => {
        found[match] = Buffer.concat(chunks).toString('utf8');
      });
    },
  });

  return found;
}

// ─── Prepare (download + parse) ──────────────────────────────────────────────

export interface PrepareSuccess {
  ok: true;
  tarballPath: string;
  checksum: string;
  manifest: Record<string, unknown>;
  envExample: EnvExampleResult;
  /** banco-do-app (IF-bda-01): what the wizard does about the app's database. */
  database: DatabasePlanDecision;
  /** bancos-gerenciados (IF-bgr-10): what the wizard does about the app's Redis. */
  redis: AppRedisDecision;
}

export interface PrepareFailure {
  ok: false;
  /**
   * play-online-cloud (AC-cloud-02, IF-cloud-01) — as razões do marketplace
   * atravessam inteiras em vez de virar um `download_failed` só: cada uma tem
   * uma saída diferente na tela, e colapsá-las devolveria a falha genérica que
   * RULE-cloud-09 proíbe. As três de sessão/manifest continuam como estavam.
   */
  reason: 'session_not_found' | 'manifest_missing' | 'manifest_rejected' | DownloadFailureReason;
  /** Só em `entitlement_required`: qual das duas recusas de direito é. */
  code?: EntitlementDenialCode;
  /** Nunca contém o Bearer do dono. */
  errorMessage: string;
}

export type PrepareResult = PrepareSuccess | PrepareFailure;

function marketplaceBaseUrl(deps: WizardRunnerDeps): string {
  return deps.marketplaceBaseUrl ?? process.env.AIOSON_COM_URL ?? 'https://aioson.com';
}

async function fileExists(path: string): Promise<boolean> {
  try {
    const st = await stat(path);
    return st.isFile();
  } catch {
    return false;
  }
}

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

/** O `free`/`paid` que a linha do Catálogo carregava (IF-cloud-02). */
export type SessionCatalogPricing = NonNullable<InstallInput['catalogPricing']>;

/** The database a wizard session planned (IF-bda-08, IF-bgr-10). */
export interface SessionDatabasePlan {
  plan: DatabasePlan;
  engine: string | null;
  /** The server of a `managed_server` or `install_server` plan, from the engine. */
  serverKey?: ManagedServerKey;
}

const SESSION_PLANS: ReadonlySet<string> = new Set<DatabasePlan>(['play_server', 'managed_server', 'install_server', 'external']);

/**
 * banco-do-app (IF-bda-08) — the database the session planned. Anything but
 * the known plans reads as "no database": a session created before this
 * feature has the column NULL. bancos-gerenciados: `managed_server` and
 * `install_server` carry the server of the engine.
 */
export function sessionDatabasePlan(session: Pick<InstallSessionRow, 'databasePlan' | 'databaseEngine'>): SessionDatabasePlan | undefined {
  const plan = session.databasePlan;
  if (!plan || !SESSION_PLANS.has(plan)) return undefined;
  const engine = session.databaseEngine ?? null;
  const onServer = plan === 'managed_server' || plan === 'install_server';
  return { plan: plan as DatabasePlan, engine, ...(onServer && engine ? { serverKey: serverKeyOf(engine) } : {}) };
}

/**
 * play-online-cloud (AC-cloud-04) — a marcação FREE/PAID que o dono viu no card
 * viaja com a sessão e é gravada na linha do app pelo `create_app_row`.
 *
 * Lê defensivamente porque o valor vem de fora do processo e é opcional em toda
 * a cadeia: uma sessão criada sem `pricing` (canal repositório, sessão antiga,
 * listagem que não declarou o campo) segue sem ele, e ausência nunca vira
 * `free` — a linha do app sem a coluna significa "este install não conhecia o
 * preço", não "app gratuito". Qualquer valor fora do par é tratado como
 * ausência pelo mesmo motivo.
 */
export function sessionCatalogPricing(
  session: InstallSessionRow,
): SessionCatalogPricing | undefined {
  const value = (session as InstallSessionRow & { catalogPricing?: unknown }).catalogPricing;
  return value === 'free' || value === 'paid' ? value : undefined;
}

interface EnsureTarballFailure {
  ok: false;
  reason: DownloadFailureReason;
  code?: EntitlementDenialCode;
  errorMessage: string;
}

/**
 * O build verificado da sessão: o já baixado, ou um download novo sob a
 * identidade do dono.
 *
 * `ownerBearer` é `null` no caminho do runner, que roda fire-and-forget depois
 * do `start_install` e não tem como resolver a identidade. Nesse caminho o
 * tarball é sempre o que o `prepare` já baixou e verificou; sem ele, a resposta
 * é recusar — nunca baixar anonimamente (RULE-cloud-01).
 */
async function ensureTarball(
  deps: WizardRunnerDeps,
  session: InstallSessionRow,
  ownerBearer: string | null,
): Promise<{ ok: true; tarballPath: string; checksum: string | null; cached: boolean } | EnsureTarballFailure> {
  if (session.tarballPath && (await fileExists(session.tarballPath))) {
    // O tarball em cache é re-verificado contra o checksum registrado no
    // download: reusar o arquivo sem conferir abriria uma janela entre o
    // `prepare` e o install em que o build instalado não é o build assinado.
    if (session.tarballChecksum) {
      const actual = await hashFile(session.tarballPath).catch(() => null);
      if (actual !== session.tarballChecksum) {
        return {
          ok: false,
          reason: 'checksum_mismatch',
          errorMessage: `cached tarball expected ${session.tarballChecksum}, got ${actual ?? 'unreadable'}`,
        };
      }
    }
    return { ok: true, tarballPath: session.tarballPath, checksum: session.tarballChecksum, cached: true };
  }

  if (!ownerBearer) {
    return {
      ok: false,
      reason: 'unauthenticated',
      errorMessage:
        'no verified build in the session and no owner identity to ask aioson.com for one',
    };
  }

  const targetDir = join(deps.installRoot, 'tarballs');
  const result = await downloadTarball(session.appSlug, session.manifestVersion, targetDir, {
    bearer: ownerBearer,
    baseURL: marketplaceBaseUrl(deps),
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
  });
  if (!result.ok) {
    return {
      ok: false,
      reason: result.reason,
      ...(result.code ? { code: result.code } : {}),
      errorMessage: result.errorMessage,
    };
  }
  return { ok: true, tarballPath: result.tarballPath, checksum: result.checksum, cached: false };
}

/**
 * Baixa o tarball do marketplace (ou reusa o já baixado), lê manifest +
 * .env.example de dentro dele, valida elegibilidade VPS (AC-ME-02) e persiste
 * `tarballPath`/`tarballChecksum` na sessão. Chamado pelo painel ao entrar no
 * step `envs`.
 *
 * play-online-cloud (AC-cloud-01): `ownerBearer` é a identidade do dono sob a
 * qual o aioson.com decide entregar o build. Ela atravessa esta função e morre
 * aqui — só `tarballPath` e `tarballChecksum` chegam à sessão; o Bearer nunca é
 * persistido nem entra numa mensagem de erro.
 */
export async function prepareWizardSession(
  deps: WizardRunnerDeps,
  sessionId: string,
  ownerBearer: string,
): Promise<PrepareResult> {
  const session = await deps.sessionStore.findBySessionId(sessionId);
  if (!session) {
    return { ok: false, reason: 'session_not_found', errorMessage: 'install session not found' };
  }

  const tarball = await ensureTarball(deps, session, ownerBearer);
  if (!tarball.ok) {
    return {
      ok: false,
      reason: tarball.reason,
      ...(tarball.code ? { code: tarball.code } : {}),
      errorMessage: tarball.errorMessage,
    };
  }

  const entries = await readTarballEntries(tarball.tarballPath, [
    MANIFEST_FILENAME,
    ENV_EXAMPLE_FILENAME,
    PRISMA_SCHEMA_FILENAME,
  ]).catch(() => ({}) as Record<string, string>);

  const manifestRaw = entries[MANIFEST_FILENAME];
  if (!manifestRaw) {
    return {
      ok: false,
      reason: 'manifest_missing',
      errorMessage: `tarball does not contain ${MANIFEST_FILENAME}`,
    };
  }

  let manifest: Record<string, unknown>;
  try {
    manifest = JSON.parse(manifestRaw) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: 'manifest_missing', errorMessage: 'manifest.json is not valid JSON' };
  }

  if (manifest.slug !== session.appSlug) {
    return {
      ok: false,
      reason: 'manifest_rejected',
      errorMessage: `manifest slug '${String(manifest.slug)}' does not match session app '${session.appSlug}'`,
    };
  }

  const vps = canInstallOnVps(manifest);
  if (!vps.allowed) {
    return {
      ok: false,
      reason: 'manifest_rejected',
      errorMessage: vps.reason ?? 'app is not installable on VPS',
    };
  }

  const envExample = entries[ENV_EXAMPLE_FILENAME]
    ? parseEnvExample(entries[ENV_EXAMPLE_FILENAME])
    : { fields: [], sections: [] };

  // banco-do-app (BR-bda-01 to BR-bda-04): the build says whether it needs a
  // database; the Play's own server says whether it can create it. Nothing is
  // created here — only the plan is kept, for the step and for the install
  // that starts after "Instalar agora" (AC-bda-03).
  const requirement = detectDatabaseRequirement({
    prismaSchema: entries[PRISMA_SCHEMA_FILENAME] ?? null,
    envExample,
  });
  const database: DatabasePlanDecision = deps.database
    ? await deps.database.decidePlan(requirement, session.appSlug)
    : { needed: requirement.needed, engine: requirement.engine, plan: null, serverEngine: null, databaseEngine: null };

  // bancos-gerenciados (BR-bgr-08): a REDIS_URL or PROJECT_*_REDIS_URL in the
  // .env.example gives the app its own Redis; nothing is created here either.
  const redisRequirement = detectRedisRequirement(envExample);
  const redis: AppRedisDecision = deps.redis
    ? await deps.redis.decidePlan(redisRequirement, session.appSlug)
    : { needed: redisRequirement.needed, plan: null };

  await deps.sessionStore.updateStep(sessionId, session.step, {
    tarballPath: tarball.tarballPath,
    tarballChecksum: tarball.checksum,
    databasePlan: database.plan,
    databaseEngine: database.plan ? database.databaseEngine : null,
    redisPlan: redis.plan,
  });

  return {
    ok: true,
    tarballPath: tarball.tarballPath,
    checksum: tarball.checksum ?? '',
    manifest,
    envExample,
    database,
    redis,
  };
}

// ─── Runner (installing → done | error) ──────────────────────────────────────

/**
 * Executa o install real de uma sessão em `installing`: garante o tarball
 * (HTTPS + checksum), lê o manifest, decripta os envs coletados e delega ao
 * LifecycleInstall (13 steps + rollback). Emite eventos SSE e completa a
 * sessão. Nunca lança — toda falha vira sessão `error` + evento `error`.
 */
export async function runWizardInstall(deps: WizardRunnerDeps, sessionId: string): Promise<void> {
  const emit = (step: string, status: 'progress' | 'done' | 'error' | 'warning', message: string) =>
    deps.logEmitter.emit(sessionId, step, status, message).catch(() => undefined);

  const failSession = async (errorStep: string, errorMessage: string) => {
    await emit(errorStep, 'error', errorMessage);
    await deps.sessionStore
      .complete(sessionId, 'error', { errorMessage, errorStep })
      .catch(() => undefined);
    // BR-gic-12: an install that fails after the credential was issued must not
    // leave it alive. The rollback already removed the app; the credential is
    // what is left, and it goes the same way an uninstall sends it.
    await revokeSessionCredential(deps, sessionId, 'install_failed').catch(() => undefined);
  };

  try {
    const session = await deps.sessionStore.findBySessionId(sessionId);
    if (!session) return;
    if (session.step !== 'installing') return;

    await emit('download', 'progress', `Conferindo o build de ${session.appSlug}@${session.manifestVersion}...`);
    // Sem Bearer aqui de propósito: o build já foi baixado e verificado no
    // `prepare`, sob a identidade do dono (AC-cloud-01). O que sobra é conferir
    // o cache — nada é baixado anonimamente neste caminho.
    const tarball = await ensureTarball(deps, session, null);
    if (!tarball.ok) {
      await failSession('download', `${tarball.reason}: ${tarball.errorMessage}`);
      return;
    }
    await emit('download', 'done', 'Build da sessão conferido');
    await emit('checksum', 'done', tarball.checksum ? `SHA-256 ${tarball.checksum.slice(0, 12)}… verificado` : 'Checksum não informado pelo marketplace');

    const entries = await readTarballEntries(tarball.tarballPath, [MANIFEST_FILENAME]).catch(
      () => ({}) as Record<string, string>,
    );
    const manifestRaw = entries[MANIFEST_FILENAME];
    if (!manifestRaw) {
      await failSession('validate_manifest', `tarball does not contain ${MANIFEST_FILENAME}`);
      return;
    }

    let env: Record<string, string> = {};
    if (session.formDataEncrypted && session.formDataIv && session.formDataAuthTag) {
      try {
        env = decryptWizardFormData({
          formDataEncrypted: session.formDataEncrypted,
          formDataIv: session.formDataIv,
          formDataAuthTag: session.formDataAuthTag,
        });
      } catch {
        await failSession('write_env', 'stored wizard form data could not be decrypted');
        return;
      }
    }

    await emit('install', 'progress', 'Executando pipeline de instalação (extract → npm → build → migrate → pm2 → proxy)...');

    const catalogPricing = sessionCatalogPricing(session);
    const planned = sessionDatabasePlan(session);
    // bancos-gerenciados (RULE-bgr-23): `advance` only leaves the database
    // step once the server is up and the plan became `managed_server`.
    if (planned?.plan === 'install_server') {
      await failSession('provision_database', 'the database server this install needs is not installed yet');
      return;
    }
    const database: InstallInput['database'] = planned
      ? { plan: planned.plan as 'play_server' | 'managed_server' | 'external', engine: planned.engine, ...(planned.serverKey ? { serverKey: planned.serverKey } : {}) }
      : undefined;
    // bancos-gerenciados (CAP-bgr-redis-app): `install` became `managed` when the
    // database step was left; an external URL is already in the env.
    if (session.redisPlan === 'install') {
      await failSession('provision_redis', 'the Redis servers this install needs are not installed yet');
      return;
    }
    const redis: InstallInput['redis'] =
      session.redisPlan === 'managed' || session.redisPlan === 'external' ? { plan: session.redisPlan } : undefined;

    const result = await deps.install.install({
      manifest: manifestRaw,
      source: tarball.tarballPath,
      actorUserId: session.ownerUserId,
      env,
      installRoot: deps.installRoot,
      ...(session.hostname ? { hostname: session.hostname } : {}),
      ...(catalogPricing ? { catalogPricing } : {}),
      ...(database ? { database } : {}),
      ...(redis ? { redis } : {}),
      // "criar banco" and "migrations" appear in the log the owner watches.
      onProgress: async (event) => {
        await emit(event.step, event.status, event.message);
      },
    });

    if (!result.ok) {
      const rolledBack = result.rolledBack.length > 0 ? ` (rollback: ${result.rolledBack.join(' → ')})` : '';
      await failSession(result.failedStep, `${result.errorMessage}${rolledBack}`);
      return;
    }

    await emit('install', 'done', `App instalado — porta ${result.port}, processo ${result.pm2ProcessName}`);
    await deps.sessionStore.complete(sessionId, 'done', { appId: result.appId });
    // gateway-ia-central (CAP-gic-owner-state): the card reads the AI step's
    // outcome from the app row. A failure here costs only the card's accuracy
    // until the next "Verificar de novo" — never the finished install.
    if (session.aiPlatformState && deps.aiPlatform) {
      await deps.aiPlatform.recordAppState(result.appId, session.aiPlatformState).catch(() => undefined);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await failSession('install', message);
  }
}

/** Revoke (or queue the revocation of) the credential a session was issued. */
export async function revokeSessionCredential(
  deps: Pick<WizardRunnerDeps, 'sessionStore' | 'aiPlatform'>,
  sessionId: string,
  reason: 'install_failed' | 'install_cancelled',
  actorUserId?: string,
): Promise<void> {
  if (!deps.aiPlatform) return;
  const session = await deps.sessionStore.findBySessionId(sessionId);
  if (!session) return;
  const issued = sessionAiCredential(session);
  if (!issued) return;
  await deps.aiPlatform.revoker.revokeOrEnqueue({
    appSlug: session.appSlug,
    gatewayUrl: issued.gatewayUrl,
    credential: issued.credential,
    reason,
    actorUserId: actorUserId ?? session.ownerUserId,
  });
}
