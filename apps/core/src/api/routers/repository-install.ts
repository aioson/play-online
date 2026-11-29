import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import {
  GIT_BRANCH,
  GITHUB_REPO_URL,
  RepositoryInstallStateError,
  RepositoryReservedSlugError,
  RepositorySlugTakenError,
} from '../../lifecycle/repository-install.js';
import { protectedProcedure, router } from '../trpc.js';

// SF-canal-repositorio-07, -11, -15, -17 — what the panel's Repository install asks
// of the core. See `lifecycle/repository-install.ts`.

const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/, 'slug must be kebab-case lowercase');

const slugActor = z.object({ slug, actorUserId: z.string().min(1) });

async function mapped<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof RepositorySlugTakenError) throw new TRPCError({ code: 'CONFLICT', message: err.message });
    if (err instanceof RepositoryReservedSlugError) throw new TRPCError({ code: 'BAD_REQUEST', message: err.message });
    if (err instanceof RepositoryInstallStateError) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: err.message });
    throw err;
  }
}

export const repositoryInstallRouter = router({
  begin: protectedProcedure
    .input(
      z.object({
        slug,
        repoUrl: z.string().max(512).regex(GITHUB_REPO_URL, 'only https://github.com/<owner>/<repository>'),
        branch: z.string().max(128).regex(GIT_BRANCH, 'invalid branch'),
        actorUserId: z.string().min(1),
      }),
    )
    .mutation(({ ctx, input }) => mapped(() => ctx.services.repositoryInstall.begin(input))),

  finish: protectedProcedure
    .input(z.object({ slug, lease: z.string().uuid(), actorUserId: z.string().min(1), bindingId: z.string().min(1).max(190).nullable(), bindingStatus: z.enum(['origin_pending', 'embedded']), authUrl: z.string().url().nullable() }))
    .mutation(({ ctx, input }) => mapped(() => ctx.services.repositoryInstall.finish(input))),

  authFacts: protectedProcedure.input(z.object({ slug }))
    .query(({ ctx, input }) => mapped(() => ctx.services.repositoryInstall.authFacts(input.slug))),

  abort: protectedProcedure
    .input(slugActor.extend({ lease: z.string().uuid() }))
    .mutation(({ ctx, input }) => mapped(() => ctx.services.repositoryInstall.abort(input))),
});
