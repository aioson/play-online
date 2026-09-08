import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { protectedProcedure, router } from '../api/trpc.js';
import {
  decryptWizardFormData,
  encryptWizardFormData,
  prepareWizardSession,
  runWizardInstall,
  sessionCatalogPricing,
  type SessionCatalogPricing,
  type WizardRunnerDeps,
} from './install-runner.js';
import { canTransition, isTerminal, type WizardStep } from './state-machine.js';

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
}

function runnerDeps(services: WizardServices): WizardRunnerDeps {
  return {
    sessionStore: services.wizardSessionStore,
    logEmitter: services.wizardLogEmitter,
    install: services.install,
    installRoot: services.installRoot,
  };
}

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
      };
    }),

  advance: protectedProcedure
    .input(
      z.object({
        sessionId: z.string().min(1),
        action: z.enum(['advance', 'skip_auth', 'start_install', 'retry']),
        data: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const session = await ctx.services.wizardSessionStore.findBySessionId(input.sessionId);
      if (!session) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'install session not found' });
      }

      const nextStep = canTransition(session.step, input.action);
      if (!nextStep) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: `cannot ${input.action} from step ${session.step}`,
        });
      }

      const updateFields = input.data ? extractUpdateFields(input.data) : undefined;
      // auth-servico-embarcado: a patch merges into the stored form data (the
      // auth step reloaded without the form still needs its binding values).
      if (input.data && isEnvPatch(input.data.envPatch)) {
        let stored: Record<string, string> = {};
        if (session.formDataEncrypted && session.formDataIv && session.formDataAuthTag) {
          stored = decryptWizardFormData({
            formDataEncrypted: session.formDataEncrypted,
            formDataIv: session.formDataIv,
            formDataAuthTag: session.formDataAuthTag,
          });
        }
        const merged = encryptWizardFormData({ ...stored, ...input.data.envPatch });
        await ctx.services.wizardSessionStore.updateStep(input.sessionId, nextStep, { ...(updateFields ?? {}), ...merged });
      } else {
        await ctx.services.wizardSessionStore.updateStep(input.sessionId, nextStep, updateFields);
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
