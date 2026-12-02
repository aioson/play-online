import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { aiProofFields, aiProofOf } from '../ai-platform/proof-input.js';
import { requestPlatformAiEnv, type AiProofInput } from '../ai-platform/status.js';
import { mintAppCredential } from '../api/routers/app-access.js';
import { protectedProcedure, requireActorUserId, router, type AppServices } from '../api/trpc.js';
import { guard as guardServerAction } from '../api/routers/db-servers.js';
import type { DatabaseRequirement } from '../app-database/database-requirement.js';
import { parseExternalRedisUrl, type RedisServerKey } from '../app-redis/app-redis-service.js';
import { isRedisVariable } from '../app-redis/redis-requirement.js';
import {
  decryptWizardFormData,
  encryptWizardFormData,
  prepareWizardSession,
  revokeSessionCredential,
  runWizardInstall,
  sessionCatalogPricing,
  sessionDatabasePlan,
  type SessionCatalogPricing,
  type WizardRunnerDeps,
} from './install-runner.js';
import { canTransition, isTerminal, type WizardAction, type WizardStep } from './state-machine.js';

// Refoundation Phase 1 (AC-refound-02) — desvio documentado no dossiê: o plano
// listava este router como reuso sem mudança, mas nada disparava o install
// real na transição para `installing`. Mudanças aditivas: procedure `prepare`
// (download + parse do tarball), aceite de `data.env` no advance (cifrado
// at-rest core-side) e o fire-and-forget de `runWizardInstall` em
// `start_install`/`retry`. State machine, create/get/cancel/logs intocados.

interface WizardServices {
  wizardSessionStore: WizardRunnerDeps['sessionStore'];
  wizardLogEmitter: WizardRunnerDeps['logEmitter'];
  install: WizardRunnerDeps['install'];
  installRoot: string;
  prisma: AppServices['prisma'];
  aiRevoker: AppServices['aiRevoker'];
  appDatabases: AppServices['appDatabases'];
  appRedis?: AppServices['appRedis'];
  dockerInstallDatabase?: AppServices['dockerInstallDatabase'];
  dockerInstallRedis?: AppServices['dockerInstallRedis'];
}

function runnerDeps(services: WizardServices): WizardRunnerDeps {
  return {
    sessionStore: services.wizardSessionStore,
    logEmitter: services.wizardLogEmitter,
    install: services.install,
    installRoot: services.installRoot,
    database: services.dockerInstallDatabase ?? services.appDatabases,
    // tests that build only the database service keep working without Redis
    redis: services.dockerInstallRedis ?? services.appRedis,
    aiPlatform: {
      revoker: services.aiRevoker,
      recordAppState: async (appId, state) => {
        await services.prisma.app.update({ where: { id: appId }, data: { aiPlatformState: state } });
      },
    },
  };
}

/** The platform AI keys the Play writes; the owner's env form never sets them. */
const PLATFORM_AI_KEYS = ['PLAY_AI_GATEWAY_URL', 'PLAY_AI_CREDENTIAL'] as const;

const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/, 'slug must be kebab-case lowercase');

/**
 * play-online-cloud (IF-cloud-02) — enum fechado, nunca `z.string()`. A coluna
 * é `VARCHAR(8)` sem CHECK e o MySQL fora do modo estrito trunca em vez de
 * recusar, então esta é a única fronteira onde um valor maior seria barrado
 * (contrato recebido da unidade `1-backend-pricing`).
 */
const catalogPricing = z.enum(['free', 'paid']);

/**
 * O input do store mais o preço do Catálogo. Declarado aqui porque
 * `CreateSessionInput` pertence ao store, e a sessão precisa carregar o campo
 * do card até o `create_app_row`.
 */
type CreateSessionWithPricing = Parameters<WizardRunnerDeps['sessionStore']['create']>[0] & {
  catalogPricing?: SessionCatalogPricing;
};

export const installWizardRouter = router({
  create: protectedProcedure
    .input(
      z.object({
        appSlug: slug,
        manifestVersion: z.string().min(1),
        ownerUserId: z.string().min(1),
        requiresAuthEmbedded: z.boolean().default(false),
        /**
         * AC-cloud-04 — como o Catálogo precificou o app no card que o dono
         * clicou. Opcional: o canal repositório e a CLI não têm o que dizer
         * aqui, e a listagem pode responder sem o campo.
         */
        pricing: catalogPricing.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.services.wizardSessionStore.findActiveBySlug(
        input.appSlug,
        input.ownerUserId,
      );
      if (existing) {
        throw new TRPCError({
          code: 'CONFLICT',
          message: `active install session already exists for ${input.appSlug}`,
        });
      }

      const createInput: CreateSessionWithPricing = {
        appSlug: input.appSlug,
        manifestVersion: input.manifestVersion,
        ownerUserId: input.ownerUserId,
        requiresAuthEmbedded: input.requiresAuthEmbedded,
        ...(input.pricing ? { catalogPricing: input.pricing } : {}),
      };
      const session = await ctx.services.wizardSessionStore.create(createInput);

      ctx.services.audit.log({
        appSlug: input.appSlug,
        action: 'wizard_started',
        result: 'success',
        actorUserId: input.ownerUserId,
        metadata: { sessionId: session.sessionId },
      });

      return {
        sessionId: session.sessionId,
        step: session.step,
        appSlug: session.appSlug,
        pricing: sessionCatalogPricing(session) ?? null,
      };
    }),

  get: protectedProcedure
    .input(z.object({ sessionId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const session = await ctx.services.wizardSessionStore.findBySessionId(input.sessionId);
      if (!session) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'install session not found' });
      }
      return {
        ...session,
        id: session.id.toString(),
        appId: session.appId?.toString() ?? null,
        // IF-cloud-02 — a sessão devolve o preço do Catálogo com o nome do
        // contrato, e `null` quando o install não veio de uma linha do card.
        pricing: sessionCatalogPricing(session) ?? null,
        // banco-do-app (AC-bda-06): "Banco: conexão externa em <host>" — só o
        // host, nunca a URL nem a senha que ela carrega.
        databaseHost: externalDatabaseHost(session),
        // bancos-gerenciados (AC-bgr-45): "Redis externo em <host>", never the URL.
        redisHost: externalRedisHost(session),
      };
    }),

  /**
   * banco-do-app (IF-bda-03, CAP-bda-external) — "Testar conexão" of the
   * external database the step asks for. The answer is a category; the URL is
   * never echoed back.
   */
  testDatabaseConnection: protectedProcedure
    .input(z.object({ sessionId: z.string().min(1), url: z.string().max(8192) }))
    .mutation(async ({ ctx, input }) => {
      const session = await ctx.services.wizardSessionStore.findBySessionId(input.sessionId);
      if (!session) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'install session not found' });
      }
      if (sessionDatabasePlan(session)?.plan !== 'external') {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'this install session has no external database plan' });
      }
      return ctx.services.appDatabases.testExternalConnection(input.url, {
        appEngine: session.databaseEngine,
        rateKey: `wizard:${session.sessionId}`,
      });
    }),

  advance: protectedProcedure
    .input(
      z.object({
        sessionId: z.string().min(1),
        action: z.enum(['advance', 'skip_auth', 'start_install', 'retry']),
        data: z.record(z.string(), z.unknown()).optional(),
        // gateway-ia-central Phase 3 (IF-gic-08): num VPS, a prova de posse que
        // o painel obteve do aioson.com — ou por que não obteve. Só é usada no
        // passo que dispara a instalação e nunca é gravada na sessão.
        ...aiProofFields,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const session = await ctx.services.wizardSessionStore.findBySessionId(input.sessionId);
      if (!session) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'install session not found' });
      }

      // banco-do-app (CAP-bda-wizard-step, AC-bda-01): with a database planned
      // by `prepare`, leaving Envs lands on the database step whichever way
      // the panel asked to leave it; without one the transitions are today's
      // (AC-bda-02).
      const databasePlan = sessionDatabasePlan(session);
      // bancos-gerenciados (CAP-bgr-redis-app): the database step also holds
      // the app's Redis, so a build with Redis alone has it too.
      const redisPlan = sessionRedisPlan(session);
      const action: WizardAction =
        (databasePlan || redisPlan) && session.step === 'envs' && (input.action === 'advance' || input.action === 'skip_auth')
          ? 'database'
          : input.action;

      const nextStep = canTransition(session.step, action);
      if (!nextStep) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `cannot ${input.action} from step ${session.step}`,
        });
      }

      // bancos-gerenciados (AC-bgr-26, RULE-bgr-23): "Continuar" stays off
      // until the server of the app's engine is installed — and the core says
      // so too. Once it is up, the plan becomes the server the Play installed.
      if (session.step === 'database' && databasePlan?.plan === 'install_server') {
        const decided = await (ctx.services.dockerInstallDatabase ?? ctx.services.appDatabases).decidePlan(requirementOfEngine(databasePlan.engine), session.appSlug);
        if (decided.plan !== 'managed_server') {
          throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'database_server_not_ready' });
        }
        await ctx.services.wizardSessionStore.updateStep(input.sessionId, session.step, {
          databasePlan: 'managed_server',
          databaseEngine: decided.databaseEngine,
        });
      }
      // The same for the Redis servers: both up, the plan is the managed one.
      if (session.step === 'database' && redisPlan === 'install') {
        const decided = await (ctx.services.dockerInstallRedis ?? ctx.services.appRedis).decidePlan({ needed: true, declared: [] }, session.appSlug);
        if (decided.plan !== 'managed') {
          throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'redis_server_not_ready' });
        }
        await ctx.services.wizardSessionStore.updateStep(input.sessionId, session.step, { redisPlan: 'managed' });
      }

      // With a database plan the owner's form never sets DATABASE_URL: the
      // Play writes it at install time (AC-bda-01), or the database step
      // stores the connection it tested (AC-bda-06) — and a later step that
      // re-sends the whole form keeps that one.
      const storedDatabaseUrl = databasePlan?.plan === 'external' ? storedFormEnv(session)['DATABASE_URL'] : undefined;
      const storedRedisUrl = redisPlan === 'external' ? storedFormEnv(session)['REDIS_URL'] : undefined;
      const data = (databasePlan || redisPlan) && input.data
        ? keepStoredUrls(withoutCallerUrls(input.data, { database: Boolean(databasePlan), redis: Boolean(redisPlan) }), { DATABASE_URL: storedDatabaseUrl, REDIS_URL: storedRedisUrl })
        : input.data;
      const updateFields = data ? extractUpdateFields(data) : undefined;

      // banco-do-app (RULE-bda-05, AC-bda-06): leaving the database step of an
      // external plan needs a connection that passes the test here, on the
      // server — whatever the panel showed.
      const tested =
        databasePlan?.plan === 'external' && session.step === 'database'
          ? await testedDatabaseUrl(ctx.services, session, input.data?.['databaseUrl'])
          : undefined;
      // bancos-gerenciados (AC-bgr-45, BR-bgr-22): an external Redis leaves the
      // step only with a URL of the right shape; it is stored like the database's.
      const redisUrl = redisPlan === 'external' && session.step === 'database' ? validRedisUrl(input.data?.['redisUrl']) : undefined;

      // play-online-service Phase 1 (CAP-01, AC-06, IF-01) — o vínculo com o
      // dono da instalação é conferido aqui, antes do primeiro passo do
      // install. Uma recusa neste ponto não deixa nada para trás: nenhum
      // diretório criado, nenhuma porta alocada, nenhum rollback a executar.
      const binding =
        nextStep === 'installing'
          ? await playBindingEnv(ctx.services, {
              appSlug: session.appSlug,
              ownerUserId: session.ownerUserId,
              proof: aiProofOf(input),
            })
          : undefined;
      const playEnv = binding?.env;
      const aiStateField = binding?.aiPlatformState ? { aiPlatformState: binding.aiPlatformState } : {};

      // auth-servico-embarcado: a patch merges into the stored form data (the
      // auth step reloaded without the form still needs its binding values).
      const callerPatch =
        data && isEnvPatch(data.envPatch) ? data.envPatch : undefined;
      // `data.env` chega na mesma chamada em que o painel avança do passo de
      // envs; entra na base para não ser sobrescrito pelo que já estava
      // guardado quando a transição também carrega credencial do Play.
      const callerEnv = data && isEnvPatch(data.env) ? data.env : undefined;
      // A credencial do Play entra depois do patch do chamador: quem instala é
      // o dono, mas nem por isso escolhe a própria credencial de serviço.
      const envPatch =
        callerPatch || playEnv || tested || redisUrl
          ? { ...(callerPatch ?? {}), ...(tested ? { DATABASE_URL: tested.url } : {}), ...(redisUrl ? { REDIS_URL: redisUrl } : {}), ...(playEnv ?? {}) }
          : undefined;
      const engineField = tested ? { databaseEngine: tested.engine } : {};

      if (envPatch) {
        let stored: Record<string, string> = {};
        if (session.formDataEncrypted && session.formDataIv && session.formDataAuthTag) {
          stored = decryptWizardFormData({
            formDataEncrypted: session.formDataEncrypted,
            formDataIv: session.formDataIv,
            formDataAuthTag: session.formDataAuthTag,
          });
        }
        const plain: Record<string, string> = { ...stored, ...(callerEnv ?? {}), ...envPatch };
        // gateway-ia-central (AC-gic-03): the gateway address only ever
        // travels with a credential. When this attempt did not get one — and
        // on a retry that includes a credential a failed attempt already
        // revoked — neither key reaches the app.
        if (binding && binding.aiPlatformState !== 'issued') {
          for (const key of PLATFORM_AI_KEYS) delete plain[key];
        }
        const merged = encryptWizardFormData(plain);
        await ctx.services.wizardSessionStore.updateStep(input.sessionId, nextStep, {
          ...(updateFields ?? {}),
          ...merged,
          ...aiStateField,
          ...engineField,
        });
      } else {
        await ctx.services.wizardSessionStore.updateStep(input.sessionId, nextStep, {
          ...(updateFields ?? {}),
          ...aiStateField,
        });
      }

      // AC-refound-02 — a transição para `installing` dispara o pipeline real
      // (fire-and-forget: o painel acompanha via SSE /install/events).
      if (nextStep === 'installing') {
        void runWizardInstall(runnerDeps(ctx.services), input.sessionId).catch(() => undefined);
      }

      return { sessionId: input.sessionId, step: nextStep };
    }),

  /**
   * IF-cloud-01 — o download do build sob a identidade do dono.
   *
   * A recusa do aioson.com volta **como resultado**, não como erro: o painel
   * precisa distinguir "sem assinatura deste app", "identidade não aceita",
   * "aioson.com indisponível" e "assinatura vencida" para oferecer a saída
   * certa em cada uma (AC-cloud-02), e um `TRPCError` colapsaria as quatro na
   * falha genérica que RULE-cloud-09 proíbe. Sessão inexistente e manifest
   * inválido continuam erro — não são estados do dono, são chamada errada.
   */
  prepare: protectedProcedure
    .input(
      z.object({
        sessionId: z.string().min(1),
        /**
         * Bearer do dono. Atravessa até o `downloadTarball` e morre lá: não é
         * gravado na sessão nem entra em mensagem nenhuma (RULE-cloud-01).
         */
        ownerBearer: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const result = await prepareWizardSession(
        runnerDeps(ctx.services),
        input.sessionId,
        input.ownerBearer,
      );
      if (!result.ok) {
        if (result.reason === 'session_not_found') {
          throw new TRPCError({ code: 'NOT_FOUND', message: result.errorMessage });
        }
        if (result.reason === 'manifest_missing' || result.reason === 'manifest_rejected') {
          throw new TRPCError({ code: 'BAD_REQUEST', message: result.errorMessage });
        }
        return {
          ok: false as const,
          reason: result.reason,
          ...(result.code ? { code: result.code } : {}),
          message: result.errorMessage,
        };
      }
      const manifest = result.manifest as {
        vps_partial?: boolean;
        vps_partial_notes?: string;
        requires_auth_embedded?: boolean;
      };
      return {
        ok: true as const,
        checksum: result.checksum,
        envFields: result.envExample.fields,
        envSections: result.envExample.sections,
        vpsPartial: manifest.vps_partial ?? false,
        vpsPartialNotes: manifest.vps_partial_notes ?? null,
        requiresAuthEmbedded: manifest.requires_auth_embedded ?? false,
        // banco-do-app (IF-bda-01): the database step reads this.
        database: {
          needed: result.database.needed,
          engine: result.database.engine,
          plan: result.database.plan,
          ...(result.database.reason ? { reason: result.database.reason } : {}),
          serverEngine: result.database.serverEngine,
          // bancos-gerenciados (IF-bgr-10): the engine of the database the app
          // gets, the server it lives on and its name (the Review shows it).
          databaseEngine: result.database.databaseEngine,
          ...(result.database.serverKey ? { serverKey: result.database.serverKey } : {}),
          ...(result.database.databaseName ? { databaseName: result.database.databaseName } : {}),
          // QA-BGR-F2 (AC-bgr-21): the server's install already running — a
          // reload on this step follows it again instead of offering it anew.
          ...(result.database.installJob ? { installJob: result.database.installJob } : {}),
        },
        // bancos-gerenciados (IF-bgr-10, AC-bgr-30): the Redis block of the step.
        redis: result.redis,
      };
    }),

  /**
   * bancos-gerenciados (IF-bgr-10, AC-bgr-26, BR-bgr-25): "Instalar <motor> e
   * continuar" — asks the helper for the server the session's plan needs, or
   * answers the install that already runs. The job is the one Serviços shows;
   * leaving the wizard does not cancel it.
   */
  installServer: protectedProcedure
    .input(z.object({ sessionId: z.string().min(1), serverKey: z.enum(['postgresql', 'mysql', 'redis-cache', 'redis-queue']).optional() }))
    .mutation(async ({ ctx, input }) => {
      const session = await ctx.services.wizardSessionStore.findBySessionId(input.sessionId);
      if (!session) throw new TRPCError({ code: 'NOT_FOUND', message: 'install session not found' });
      // A Redis server the session's Redis plan is waiting for (AC-bgr-30).
      if (input.serverKey === 'redis-cache' || input.serverKey === 'redis-queue') {
        if (sessionRedisPlan(session) !== 'install') {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'this install session plans no Redis server install' });
        }
        const redisKey: RedisServerKey = input.serverKey;
        return guardServerAction(() => ctx.services.appRedis.installServer(redisKey, requireActorUserId(ctx)));
      }
      const planned = sessionDatabasePlan(session);
      if (planned?.plan !== 'install_server' || !planned.serverKey) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'this install session plans no server install' });
      }
      const key = planned.serverKey;
      return guardServerAction(() => ctx.services.dbServers.actions.install(key, requireActorUserId(ctx)));
    }),

  /**
   * bancos-gerenciados (AC-bgr-27, BR-bgr-05): the database step's way out
   * and back — `external` when the owner prefers a connection of their own
   * or the server install failed (only while the Play's server is missing:
   * never a choice when it can serve the app, RULE-bda-08), `server` to go
   * back to the server of the engine.
   */
  chooseDatabase: protectedProcedure
    .input(z.object({ sessionId: z.string().min(1), choice: z.enum(['external', 'server']) }))
    .mutation(async ({ ctx, input }) => {
      const session = await ctx.services.wizardSessionStore.findBySessionId(input.sessionId);
      if (!session) throw new TRPCError({ code: 'NOT_FOUND', message: 'install session not found' });
      const planned = sessionDatabasePlan(session);
      if (!planned || session.step !== 'database') {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'this install session is not on its database step' });
      }
      const decided = await (ctx.services.dockerInstallDatabase ?? ctx.services.appDatabases).decidePlan(requirementOfEngine(planned.engine), session.appSlug);
      if (input.choice === 'external') {
        if (decided.plan !== 'install_server') {
          throw new TRPCError({ code: 'BAD_REQUEST', message: 'the external connection is offered only while the server is missing' });
        }
        await ctx.services.wizardSessionStore.updateStep(input.sessionId, session.step, { databasePlan: 'external', databaseEngine: planned.engine });
        return { plan: 'external' as const, databaseEngine: planned.engine };
      }
      if (decided.plan === 'external') {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'the Play cannot hold this database' });
      }
      await ctx.services.wizardSessionStore.updateStep(input.sessionId, session.step, { databasePlan: decided.plan, databaseEngine: decided.databaseEngine });
      return {
        plan: decided.plan,
        databaseEngine: decided.databaseEngine,
        ...(decided.serverKey ? { serverKey: decided.serverKey } : {}),
        ...(decided.databaseName ? { databaseName: decided.databaseName } : {}),
        // QA-BGR-F2: back on the server while its install runs, the step follows it.
        ...(decided.installJob ? { installJob: decided.installJob } : {}),
      };
    }),

  cancel: protectedProcedure
    .input(
      z.object({
        sessionId: z.string().min(1),
        actorUserId: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const session = await ctx.services.wizardSessionStore.findBySessionId(input.sessionId);
      if (!session) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'install session not found' });
      }

      if (isTerminal(session.step)) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `session already in terminal state: ${session.step}`,
        });
      }

      const nextStep = canTransition(session.step, 'cancel');
      if (!nextStep) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `cannot cancel from step ${session.step}`,
        });
      }

      await ctx.services.wizardSessionStore.complete(input.sessionId, 'cancelled');

      // BR-gic-12: cancelled after the AI step issued a credential — it goes.
      await revokeSessionCredential(
        runnerDeps(ctx.services),
        input.sessionId,
        'install_cancelled',
        input.actorUserId,
      ).catch(() => undefined);

      ctx.services.audit.log({
        appSlug: session.appSlug,
        action: 'wizard_cancelled',
        result: 'success',
        actorUserId: input.actorUserId,
        metadata: {
          sessionId: input.sessionId,
          cancelledAtStep: session.step,
        },
      });

      return { sessionId: input.sessionId, step: 'cancelled' as const };
    }),

  logs: protectedProcedure
    .input(
      z.object({
        sessionId: z.string().min(1),
        afterSeq: z.number().int().min(0).default(0),
      }),
    )
    .query(async ({ ctx, input }) => {
      const events = await ctx.services.wizardLogEmitter.readFrom(
        input.sessionId,
        input.afterSeq,
      );
      return { events };
    }),
});

/** The owner's form as the session keeps it, decrypted core-side; `{}` when there is none. */
function storedFormEnv(
  session: { formDataEncrypted: string | null; formDataIv: string | null; formDataAuthTag: string | null },
): Record<string, string> {
  if (!session.formDataEncrypted || !session.formDataIv || !session.formDataAuthTag) return {};
  try {
    return decryptWizardFormData({
      formDataEncrypted: session.formDataEncrypted,
      formDataIv: session.formDataIv,
      formDataAuthTag: session.formDataAuthTag,
    });
  } catch {
    return {};
  }
}

/**
 * banco-do-app (AC-bda-06): the host of the external connection the session
 * holds, for the Revisão. Only for an external plan, and only the host.
 */
function externalDatabaseHost(session: Parameters<typeof storedFormEnv>[0] & { databasePlan: string | null }): string | null {
  if (session.databasePlan !== 'external') return null;
  const url = storedFormEnv(session)['DATABASE_URL'];
  if (!url) return null;
  try {
    return new URL(url).hostname || null;
  } catch {
    return null;
  }
}

function externalRedisHost(session: Parameters<typeof storedFormEnv>[0] & { redisPlan?: string | null }): string | null {
  if (session.redisPlan !== 'external') return null;
  const url = storedFormEnv(session)['REDIS_URL'];
  return url ? (parseExternalRedisUrl(url)?.host ?? null) : null;
}

/**
 * A step that re-sends the whole form (`env`) would replace the stored one —
 * and with it the connection the database step tested. That one stays.
 */
function keepStoredUrls(data: Record<string, unknown>, stored: Record<string, string | undefined>): Record<string, unknown> {
  const kept = Object.fromEntries(Object.entries(stored).filter(([, value]) => value !== undefined)) as Record<string, string>;
  if (Object.keys(kept).length === 0 || !isEnvPatch(data['env'])) return data;
  return { ...data, env: { ...(data['env'] as Record<string, string>), ...kept } };
}

/**
 * RULE-bda-05 on the server: the external connection is tested again when the
 * owner leaves the step, and only a passing one is stored. The refusal names
 * the category, never the URL.
 */
async function testedDatabaseUrl(
  services: AppServices,
  session: { sessionId: string; databaseEngine: string | null },
  raw: unknown,
): Promise<{ url: string; engine: string }> {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'an external database needs a tested connection (databaseUrl)' });
  }
  const result = await services.appDatabases.testExternalConnection(raw, {
    appEngine: session.databaseEngine,
    rateKey: `wizard:${session.sessionId}`,
  });
  if (!result.ok) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: `database connection test failed: ${result.reason}` });
  }
  return { url: raw.trim(), engine: result.engine };
}

/**
 * The advance payload without the owner's DATABASE_URL, in the full form
 * (`env`) and in the patch (`envPatch`). Everything else passes untouched.
 */
/**
 * With a plan, the owner's form never sets what the Play writes:
 * `DATABASE_URL` (AC-bda-01) and the four Redis variables (AC-bgr-30).
 */
function withoutCallerUrls(data: Record<string, unknown>, plans: { database: boolean; redis: boolean }): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data };
  for (const key of ['env', 'envPatch'] as const) {
    const env = out[key];
    if (!env || typeof env !== 'object' || Array.isArray(env)) continue;
    out[key] = Object.fromEntries(
      Object.entries(env as Record<string, unknown>).filter(([name]) => !(plans.database && name === 'DATABASE_URL') && !(plans.redis && isRedisVariable(name))),
    );
  }
  return out;
}

function isEnvPatch(value: unknown): value is Record<string, string> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && Object.values(value as Record<string, unknown>).every((item) => typeof item === 'string');
}

function extractUpdateFields(data: Record<string, unknown>): Record<string, unknown> {
  const allowed = [
    'hostname', 'dnsStatus',
    'formDataEncrypted', 'formDataIv', 'formDataAuthTag',
    'resourceEstimate', 'tarballPath', 'tarballChecksum',
  ];
  const result: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in data) result[key] = data[key];
  }

  // AC-refound-02 — o painel envia os envs coletados como objeto plano pela
  // API loopback (shared-secret); a cifra at-rest acontece aqui, core-side,
  // com chave derivada do INTERNAL_API_SECRET (mesmo padrão secret-crypto).
  if ('env' in data && data.env && typeof data.env === 'object' && !Array.isArray(data.env)) {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(data.env as Record<string, unknown>)) {
      if (typeof v === 'string') env[k] = v;
    }
    Object.assign(result, encryptWizardFormData(env));
  }

  return result;
}

/**
 * play-online-service Phase 1 (CAP-01, AC-06, IF-01) — o ambiente que amarra o
 * app instalado à instalação que o hospeda.
 *
 * Três variáveis e nada além disso: onde está o backend do Play, que a
 * instalação é hospedada, e a credencial de serviço restrita que só abre
 * `appAccess.resolve`. Nem chave de provedor de LLM, nem `INTERNAL_API_SECRET`
 * — um app instalado não recebe o segredo que abre o PaaS inteiro.
 *
 * Sem linha `Installation` o VPS ainda não passou pelo FirstRun: o app instala
 * como autônomo, sem vínculo a conferir, que é o comportamento de hoje.
 */
async function playBindingEnv(
  services: AppServices,
  session: { appSlug: string; ownerUserId: string; proof: AiProofInput },
): Promise<{ env: Record<string, string>; aiPlatformState: string | null } | undefined> {
  const installation = await services.prisma.installation.findFirst({
    orderBy: { installedAt: 'asc' },
    select: { aiosonPlayId: true, ownerUserId: true },
  });
  if (!installation) return undefined;

  if (session.ownerUserId !== installation.ownerUserId) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'install session owner does not match the installation owner',
    });
  }

  const rootSecret = process.env.INTERNAL_API_SECRET;
  if (!rootSecret) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'INTERNAL_API_SECRET missing — refusing to install an app without a service credential',
    });
  }

  const env: Record<string, string> = {
    PLAY_HOSTED: 'true',
    PLAY_CORE_URL: `http://127.0.0.1:${process.env.INTERNAL_API_PORT ?? '5181'}`,
    PLAY_APP_CREDENTIAL: mintAppCredential(
      {
        slug: session.appSlug,
        inst: installation.aiosonPlayId,
        iat: Math.floor(Date.now() / 1000),
      },
      rootSecret,
    ),
  };

  // play-online-service Phase 3 (CAP-04) — a credencial do gateway de IA.
  // Vem do hosting, que e quem assina, e por isso e uma ida a rede. Falhar
  // aqui nao derruba a instalacao: o app sobe sem IA da plataforma, mostra a
  // indisponibilidade no painel e mantem o atendimento manual.
  // gateway-ia-central (AC-gic-03, RULE-gic-22): with a deadline, and with the
  // gateway address only ever next to a credential.
  // gateway-ia-central Phase 3: num VPS, a credencial vem da prova de posse
  // que o painel trouxe — o token de conta do dono nunca passa por aqui.
  const ai = await requestPlatformAiEnv(
    {
      appSlug: session.appSlug,
      installationId: installation.aiosonPlayId,
      accountId: installation.ownerUserId,
      proof: session.proof,
    },
    { callOptions: services.aiPlatformCallOptions },
  );
  return { env: { ...env, ...ai.env }, aiPlatformState: ai.state };
}

/** The Redis plan a session holds (bancos-gerenciados), `null` without one. */
function sessionRedisPlan(session: { redisPlan?: string | null }): 'managed' | 'install' | 'external' | null {
  const plan = session.redisPlan;
  return plan === 'managed' || plan === 'install' || plan === 'external' ? plan : null;
}

/** AC-bgr-45 on the server: `redis://usuário:senha@host:porta`, the same shape the field checks. */
function validRedisUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !parseExternalRedisUrl(raw)) {
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'an external Redis needs a URL redis://user:password@host:port (redisUrl)' });
  }
  return raw.trim();
}

/** The requirement a session's engine stands for: MariaDB is the MySQL family. */
function requirementOfEngine(engine: string | null): DatabaseRequirement {
  return { needed: true, engine: engine === 'postgresql' ? 'postgresql' : engine ? 'mysql' : 'unknown', source: 'prisma_schema' };
}
