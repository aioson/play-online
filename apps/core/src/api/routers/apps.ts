import { join } from 'node:path';

import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import type { AuditAction, AuditResult } from '../../audit/types.js';
import { isSecretKey, readEnvFile } from '../../lifecycle/runners/env-reader.js';
import { downloadTarball, readTarballEntries, type DownloadError } from '../../install-wizard/index.js';
import { readAppLogs, type LogStream } from '../log-reader.js';
import { protectedProcedure, requireActorUserId, router } from '../trpc.js';

// All mutations require X-Internal-Auth. Inputs are validated by Zod; the
// router delegates business logic to lifecycle orchestrators (slices 6 + 7)
// and exposes read queries directly off Prisma.

const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z][a-z0-9-]{0,62}[a-z0-9]$/, 'slug must be kebab-case lowercase');

const installInput = z.object({
  manifest: z.union([z.string(), z.record(z.string(), z.unknown())]),
  source: z.string().min(1),
  actorUserId: z.string().min(1),
  env: z.record(z.string(), z.string()).default({}),
  readyTimeoutMs: z.number().int().positive().optional(),
  pm2Script: z
    .object({
      command: z.string().min(1),
      args: z.array(z.string()),
    })
    .optional(),
  /** Phase 2 — optional public hostname to bind via Caddy after pm2_start. */
  hostname: z.string().min(1).max(253).optional(),
  /** Opt out of HSTS for the hostname above. */
  disableHsts: z.boolean().optional(),
});

const slugActor = z.object({
  slug,
  actorUserId: z.string().min(1),
});

const updateInput = installInput.extend({
  slug,
});

/** Mirrors the `AuthBindingStatus` enum of migration `0019`. */
const authBindingStatus = z.enum(['active', 'failed', 'origin_pending', 'embedded']);

type AuthBindingStatus = z.infer<typeof authBindingStatus>;

export const appsRouter = router({
  list: protectedProcedure
    .input(
      z
        .object({
          status: z
            .enum(['installing', 'running', 'stopped', 'error', 'uninstalling'])
            .optional(),
          take: z.number().int().min(1).max(200).default(50),
          cursor: z.string().optional(), // app id as bigint-string
        })
        .default({}),
    )
    .query(async ({ ctx, input }) => {
      const rows = await ctx.services.prisma.app.findMany({
        where: input.status ? { status: input.status } : undefined,
        orderBy: { updatedAt: 'desc' },
        take: input.take + 1,
        cursor: input.cursor ? { id: BigInt(input.cursor) } : undefined,
        skip: input.cursor ? 1 : 0,
        select: {
          id: true,
          slug: true,
          version: true,
          status: true,
          installedAt: true,
          lastStartedAt: true,
          updatedAt: true,
        },
      });
      const hasMore = rows.length > input.take;
      const items = hasMore ? rows.slice(0, -1) : rows;
      return {
        items: items.map((r) => ({ ...r, id: r.id.toString() })),
        nextCursor: hasMore ? items.at(-1)!.id.toString() : null,
      };
    }),

  /**
   * The app detail read. `include` (never `select`) is what makes it return
   * every scalar of the row, so `authBindingId` / `authBindingStatus` travel
   * with it from migration `0019` on — the read side of the binding
   * (CAP-ase-app-binding) needs no extra field here.
   */
  bySlug: protectedProcedure
    .input(z.object({ slug }))
    .query(async ({ ctx, input }) => {
      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.slug },
        include: {
          ports: { select: { processName: true, port: true, kind: true, boundAt: true } },
          runtime: {
            select: {
              pm2ProcessId: true,
              lastSeen: true,
              crashState: true,
              restartCount60s: true,
              lastCrashError: true,
              updatedAt: true,
            },
          },
        },
      });
      if (!app) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
      }
      return {
        ...app,
        id: app.id.toString(),
      };
    }),

  /**
   * IF-ase-06 / AC-ase-10, AC-ase-11, AC-ase-13 — records on the app what the
   * binding step of the install (or of the wizard) got out of the Auth.
   *
   * The panel owns the call to the Auth because only it can resolve the
   * owner's Bearer; the core owns the record, and refuses the ones that would
   * lie. `active` without a `bindingId` is the lie that matters: the detail
   * would say "vínculo com o Auth: ativo" for an app whose
   * `VITE_AIOSON_AUTH_BINDING_ID` is empty (AC-ase-10). The failure is written
   * the same way as the success — never swallowed (AC-ase-11) — and `embedded`
   * is the deliberate skip of an app that declares `requires_auth_embedded`
   * (RULE-ase-06), which is why it clears any id instead of keeping one.
   *
   * Re-running it is idempotent: the same input leaves the same row, which is
   * what "tentar de novo" and a reinstall both depend on.
   */
  setAuthBinding: protectedProcedure
    .input(
      z.object({
        slug,
        status: authBindingStatus,
        // The panel's install action carries its nullable Prisma value through
        // for the intentional embedded case; normalize null below as omission.
        bindingId: z.string().min(1).max(64).optional().nullable(),
        /** Why it is not `active` — the typed cause of `auth-service-client`. */
        reason: z.string().min(1).max(255).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const actorUserId = requireActorUserId(ctx);
      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.slug },
        select: { id: true, slug: true, authBindingId: true },
      });
      if (!app) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
      }

      const bindingId = resolveAuthBindingId(
        input.status,
        input.bindingId ?? undefined,
        app.authBindingId,
      );

      await ctx.services.prisma.app.update({
        where: { id: app.id },
        data: { authBindingId: bindingId, authBindingStatus: input.status },
      });

      const event = AUTH_BINDING_AUDIT[input.status];
      if (event) {
        ctx.services.audit.log({
          appId: app.id,
          appSlug: app.slug,
          // Migration `0019` ships in this same slice, so the database accepts
          // these values. The hand-maintained union in `src/audit/types.ts` is
          // outside this lane's write paths; the assertion goes away once that
          // union gains the members.
          action: event.action as AuditAction,
          actorUserId,
          result: event.result,
          ...(input.status === 'failed' && input.reason ? { errorMessage: input.reason } : {}),
          metadata: {
            binding_status: input.status,
            binding_id: bindingId,
            ...(input.reason !== undefined ? { reason: input.reason } : {}),
          },
        });
      }

      return {
        ok: true as const,
        slug: app.slug,
        authBindingId: bindingId,
        authBindingStatus: input.status,
      };
    }),

  install: protectedProcedure.input(installInput).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.install.install({
      manifest: input.manifest,
      source: input.source,
      actorUserId: input.actorUserId,
      env: input.env,
      installRoot: ctx.services.installRoot,
      readyTimeoutMs: input.readyTimeoutMs,
      pm2Script: input.pm2Script,
      ...(input.hostname !== undefined ? { hostname: input.hostname } : {}),
      ...(input.disableHsts !== undefined ? { disableHsts: input.disableHsts } : {}),
    });
    if (!result.ok) {
      throw new TRPCError({
        code: 'INTERNAL_SERVER_ERROR',
        message: `install failed at ${result.failedStep}: ${result.errorMessage}`,
        cause: result,
      });
    }
    return { ...result, appId: result.appId.toString() };
  }),

  uninstall: protectedProcedure.input(slugActor).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.uninstall.uninstall(input);
    if (!result.ok) {
      const code = result.reason === 'app_not_found' ? 'NOT_FOUND' : 'INTERNAL_SERVER_ERROR';
      throw new TRPCError({
        code,
        message: result.errorMessage ?? result.reason,
        cause: result,
      });
    }
    return result;
  }),

  start: protectedProcedure.input(slugActor).mutation(async ({ ctx, input }) => {
    return ctx.services.restart.start(input);
  }),

  stop: protectedProcedure.input(slugActor).mutation(async ({ ctx, input }) => {
    return ctx.services.restart.stop(input);
  }),

  restart: protectedProcedure.input(slugActor).mutation(async ({ ctx, input }) => {
    return ctx.services.restart.restart(input);
  }),

  /**
   * Phase 3 slice 33 — tail pm2-logrotate output for the panel's logs view.
   * AC-PUC-08: last N bytes (~1000 lines) per stream, optional stdout/stderr
   * filter, panel-side rendering / download.
   */
  logs: protectedProcedure
    .input(
      z.object({
        slug,
        stream: z.enum(['stdout', 'stderr', 'both']).default('both'),
        maxBytes: z.number().int().min(1024).max(1024 * 1024).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const exists = await ctx.services.prisma.app.findUnique({
        where: { slug: input.slug },
        select: { slug: true },
      });
      if (!exists) {
        throw new TRPCError({
          code: 'NOT_FOUND',
          message: `app '${input.slug}' not found`,
        });
      }
      const streams: LogStream[] =
        input.stream === 'both' ? ['stdout', 'stderr'] : [input.stream];
      return readAppLogs({
        slug: input.slug,
        streams,
        ...(input.maxBytes !== undefined ? { maxBytes: input.maxBytes } : {}),
        installRoot: ctx.services.installRoot,
      });
    }),

  /**
   * Phase 3 slice 34 — read the app's `.env` for the edit form. Values are
   * always returned in full (loopback API behind X-Internal-Auth); the
   * `isSecret` flag drives client-side masking with a reveal toggle.
   */
  env: router({
    get: protectedProcedure
      .input(z.object({ slug }))
      .query(async ({ ctx, input }) => {
        const app = await ctx.services.prisma.app.findUnique({
          where: { slug: input.slug },
          select: { slug: true, installDir: true, status: true },
        });
        if (!app) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: `app '${input.slug}' not found`,
          });
        }
        const envPath = join(app.installDir, '.env');
        const parsed = await readEnvFile(envPath);
        const fields = parsed
          ? parsed.order.map((key) => ({
              key,
              value: parsed.values[key]!,
              isSecret: isSecretKey(key),
            }))
          : [];
        return {
          slug: app.slug,
          status: app.status,
          envPath,
          present: parsed !== null,
          fields,
        };
      }),

    /**
     * Save the .env (full overwrite — same semantics as the install
     * pipeline's write_env step) and optionally restart the app via PM2
     * when it is currently running.
     */
    set: protectedProcedure
      .input(
        z.object({
          slug,
          actorUserId: z.string().min(1),
          values: z.record(z.string(), z.string()),
          /** Restart the app after writing. No-op when status !== running. */
          restart: z.boolean().default(true),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const app = await ctx.services.prisma.app.findUnique({
          where: { slug: input.slug },
          select: {
            slug: true,
            installDir: true,
            status: true,
            ports: { select: { port: true }, take: 1 },
          },
        });
        if (!app) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: `app '${input.slug}' not found`,
          });
        }
        const envPath = join(app.installDir, '.env');

        try {
          await ctx.services.envWriter.write({ path: envPath, values: input.values });
        } catch (err) {
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: `failed to write .env: ${err instanceof Error ? err.message : String(err)}`,
          });
        }

        ctx.services.audit.log({
          appSlug: app.slug,
          action: 'env_change',
          result: 'success',
          actorUserId: input.actorUserId,
          metadata: { keys: Object.keys(input.values).sort(), restart: input.restart },
        });

        let restarted: 'restarted' | 'skipped_not_running' | 'skipped_by_caller' =
          'skipped_by_caller';
        let restartError: string | null = null;
        if (input.restart) {
          if (app.status !== 'running') {
            restarted = 'skipped_not_running';
          } else {
            // Gravar o `.env` e chamar `pm2 restart` não entrega nada: o PM2
            // reusa o ambiente do *start*, montado no ecosystem da instalação.
            // O processo seguia com os valores antigos enquanto esta procedure
            // devolvia `restarted` — a tela dizia que salvou e o app não via a
            // mudança. `applyEnv` reescreve o ecosystem e sobe de novo, que é
            // o caminho que a troca de versão já usava.
            const result = await ctx.services.pm2.applyEnv({
              slug: app.slug,
              rootDir: ctx.services.installRoot,
              env: input.values,
              ...(app.ports[0] ? { port: app.ports[0].port } : {}),
            });
            if (result.ok) {
              restarted = 'restarted';
              if (result.ready === false) {
                restartError = 'app did not bind its port after the env change';
              }
            } else {
              restarted = 'skipped_not_running';
              restartError = result.errorMessage ?? 'env apply failed';
            }
          }
        }

        return {
          slug: app.slug,
          envPath,
          fieldCount: Object.keys(input.values).length,
          restarted,
          ...(restartError ? { restartError } : {}),
        };
      }),
  }),

  installFromGitHub: protectedProcedure
    .input(
      z.object({
        repoUrl: z.string().min(1),
        branch: z.string().min(1).default('main'),
        slug,
        actorUserId: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { sshKeyManager } = ctx.services;
      if (!sshKeyManager) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'SSH key manager not configured',
        });
      }

      const keyInfo = await sshKeyManager.ensureKeyPair(ctx.services.installRoot);
      const gitProvider = new (await import('../../lifecycle/runners/git-source-provider.js')).GitSourceProvider(
        new (await import('../../lifecycle/runners/script-runner.js')).ExecFileScriptRunner(),
      );

      const installDir = join(ctx.services.installRoot, 'apps', input.slug);

      const gitResult = await gitProvider.clone({
        repoUrl: input.repoUrl,
        branch: input.branch,
        targetDir: installDir,
        sshKeyPath: keyInfo.keyPath,
      });

      const app = await ctx.services.prisma.app.create({
        data: {
          slug: input.slug,
          version: gitResult.commitHash.slice(0, 7),
          manifestSchemaVersion: '2.0',
          installDir,
          manifestSnapshot: { slug: input.slug, git: true },
          status: 'stopped',
          installSource: 'github',
          gitRepoUrl: input.repoUrl,
          gitBranch: input.branch,
          gitLastCommit: gitResult.commitHash,
        },
      });

      await ctx.services.prisma.appRuntime.create({
        data: { appId: app.id, crashState: 'ok', restartCount60s: 0 },
      });

      ctx.services.audit.log({
        appId: app.id,
        appSlug: input.slug,
        action: 'install',
        actorUserId: input.actorUserId,
        result: 'success',
        metadata: {
          install_source: 'github',
          repo_url: input.repoUrl,
          branch: input.branch,
          commit: gitResult.commitHash,
        },
      });

      return {
        ok: true as const,
        appId: app.id.toString(),
        slug: input.slug,
        commitHash: gitResult.commitHash,
      };
    }),

  update: protectedProcedure.input(updateInput).mutation(async ({ ctx, input }) => {
    const result = await ctx.services.update.update({
      slug: input.slug,
      manifest: input.manifest,
      source: input.source,
      actorUserId: input.actorUserId,
      env: input.env,
      installRoot: ctx.services.installRoot,
      readyTimeoutMs: input.readyTimeoutMs,
      pm2Script: input.pm2Script,
    });
    if (!result.ok) {
      throw new TRPCError({
        code: 'INTERNAL_SERVER_ERROR',
        message: `update failed at ${result.failedStep}: ${result.errorMessage}`,
        cause: result,
      });
    }
    return result;
  }),

  /**
   * Refoundation Phase 1 (AC-refound-02) — "Atualizar" do canal Catálogo.
   * `update` exige manifest + tarball já resolvidos pelo chamador (contrato
   * da CLI); o painel só conhece slug + versão-alvo, então esta procedure
   * busca o build publicado (checksum SHA-256 verificado no downloadTarball),
   * lê o manifest de dentro do tarball e delega ao LifecycleUpdate — que
   * preserva a porta e restaura o backup em falha (`restored: true`).
   *
   * play-online-cloud Phase 1 (AC-cloud-01, AC-cloud-02) — atualizar é baixar,
   * então a atualização passa exatamente pelo mesmo direito da instalação: o
   * `ownerBearer` vai no download e a recusa do aioson.com volta tipada, para
   * a tela dizer "assinatura vencida" em vez de uma falha genérica
   * (RULE-cloud-09). O checksum continua erro: build corrompido não é um
   * estado do dono, é um build que ninguém deve instalar.
   */
  updateFromMarketplace: protectedProcedure
    .input(
      z.object({
        slug,
        version: z.string().min(1),
        actorUserId: z.string().min(1),
        /** Identidade do dono. Vai ao aioson.com e não é persistida. */
        ownerBearer: z.string().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.slug },
        select: { id: true, installDir: true },
      });
      if (!app) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
      }

      const baseURL = process.env.AIOSON_COM_URL ?? 'https://aioson.com';
      const download = await downloadTarball(
        input.slug,
        input.version,
        join(ctx.services.installRoot, 'tarballs'),
        { bearer: input.ownerBearer, baseURL },
      );
      if (!download.ok) {
        if (isEntitlementDenial(download.reason)) {
          return {
            ok: false as const,
            reason: download.reason,
            ...(download.code ? { code: download.code } : {}),
            message: download.errorMessage,
          };
        }
        throw new TRPCError({
          code: download.reason === 'checksum_mismatch' ? 'BAD_REQUEST' : 'INTERNAL_SERVER_ERROR',
          message: `marketplace download failed (${download.reason}): ${download.errorMessage}`,
        });
      }

      const entries = await readTarballEntries(download.tarballPath, ['manifest.json']);
      const manifestRaw = entries['manifest.json'];
      if (!manifestRaw) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'tarball does not contain manifest.json',
        });
      }

      // Preserva o .env atual — update reescreve o arquivo com o que recebe.
      const parsedEnv = await readEnvFile(join(app.installDir, '.env')).catch(() => null);
      const env = parsedEnv?.values ?? {};

      const result = await ctx.services.update.update({
        slug: input.slug,
        manifest: manifestRaw,
        source: download.tarballPath,
        actorUserId: input.actorUserId,
        env,
        installRoot: ctx.services.installRoot,
      });

      if (!result.ok) {
        throw new TRPCError({
          code: 'INTERNAL_SERVER_ERROR',
          message: `update failed at ${result.failedStep}: ${result.errorMessage}${result.restored ? ' (versão anterior restaurada)' : ''}`,
          cause: result,
        });
      }
      return result;
    }),
});

/**
 * As recusas que o dono resolve por conta própria — assinar, entrar de novo ou
 * esperar o aioson.com voltar (AC-cloud-02). Elas voltam como resultado para a
 * tela poder oferecer a saída de cada uma; o resto continua erro.
 */
const ENTITLEMENT_DENIALS = [
  'unauthenticated',
  'entitlement_required',
  'unavailable',
] as const satisfies readonly DownloadError['reason'][];

type EntitlementDenialReason = (typeof ENTITLEMENT_DENIALS)[number];

function isEntitlementDenial(reason: DownloadError['reason']): reason is EntitlementDenialReason {
  return (ENTITLEMENT_DENIALS as readonly string[]).includes(reason);
}

/**
 * Which audit event each outcome of the binding step is. `embedded` has none
 * on purpose: nothing was created in the Auth and nothing failed — the skip of
 * RULE-ase-06 is recorded by the app row itself, and naming it after a
 * creation or a failure would put a wrong event in an append-only trail.
 */
const AUTH_BINDING_AUDIT: Record<
  AuthBindingStatus,
  { action: string; result: AuditResult } | null
> = {
  active: { action: 'auth_binding_created', result: 'success' },
  failed: { action: 'auth_binding_failed', result: 'fail' },
  origin_pending: { action: 'auth_origin_synced', result: 'partial' },
  embedded: null,
};

/**
 * The id each outcome may keep. A failed re-bind preserves the id the app
 * already had — "we have a binding and the last attempt failed" is the honest
 * record, and dropping the id would make the next origin sync unable to find
 * it. `origin_pending` needs a binding to exist at all, from the input or from
 * the row.
 */
function resolveAuthBindingId(
  status: AuthBindingStatus,
  incoming: string | undefined,
  stored: string | null,
): string | null {
  if (status === 'embedded') {
    if (incoming) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'embedded apps get no auth binding (RULE-ase-06) — drop bindingId',
      });
    }
    return null;
  }

  if (status === 'active' && !incoming) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'an active auth binding requires a bindingId',
    });
  }

  const resolved = incoming ?? stored;
  if (status === 'origin_pending' && !resolved) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'origin_pending requires a binding — none given and none stored',
    });
  }
  return resolved;
}
