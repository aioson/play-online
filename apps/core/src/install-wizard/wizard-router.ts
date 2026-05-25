import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { protectedProcedure, router } from '../api/trpc.js';
import { canTransition, isTerminal, type WizardStep } from './state-machine.js';

const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/, 'slug must be kebab-case lowercase');

export const installWizardRouter = router({
  create: protectedProcedure
    .input(
      z.object({
        appSlug: slug,
        manifestVersion: z.string().min(1),
        ownerUserId: z.string().min(1),
        requiresAuthEmbedded: z.boolean().default(false),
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

      const session = await ctx.services.wizardSessionStore.create(input);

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
      await ctx.services.wizardSessionStore.updateStep(input.sessionId, nextStep, updateFields);

      return { sessionId: input.sessionId, step: nextStep };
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
  return result;
}
