import { join } from 'node:path';

import { TRPCError } from '@trpc/server';
import { z } from 'zod';

import { aiProofFields, aiProofOf } from '../../ai-platform/proof-input.js';
import { reconnectPlatformAi, resolveAiPlatformStatus, resolveAiProofTarget } from '../../ai-platform/status.js';
import { detectDatabaseRequirement } from '../../app-database/database-requirement.js';
import type { AuditAction, AuditResult } from '../../audit/types.js';
import { isSecretKey, readEnvFile } from '../../lifecycle/runners/env-reader.js';
import type { UpdateFailure } from '../../lifecycle/update.js';
import { PLAY_BACKGROUND_SECRET } from '../../background/app-secret.js';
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
        worker: readDeclaredWorker(app.manifestSnapshot),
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
    // banco-do-app (AC-bda-12): a database that could not be removed stops the
    // uninstall with the app still installed and stopped — a state the owner
    // resolves by trying again, so it comes back as a result the modal names.
    // bancos-gerenciados (BR-bgr-27): so does a dump that failed before the
    // removal — the result carries the cause for the modal's text.
    if (!result.ok && (result.reason === 'database_remove_failed' || result.reason === 'database_dump_failed')) return result;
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

  /**
   * play-online-service Phase 6 (CAP-06) — o worker persistente declarado pelo
   * manifest, conferido no lifecycle.
   *
   * Estado real, dito sem rodeio: o pipeline de instalacao sobe **um** processo
   * pm2 por app (`npm start`), e o wrapper espera a porta TCP abrir antes de
   * considerar o start pronto. Um worker nao escuta porta, entao subi-lo pelo
   * mesmo caminho travaria no readiness. Por isso `supervised` e `false`: o
   * manifest declara, o painel mostra, e o start/stop do worker ainda nao
   * acompanha o do app.
   *
   * O que falta para fechar (fora do recorte desta fase, registrado em
   * `spec-play-online-service.md`): processo secundario sem readiness de porta
   * no `Pm2AppWrapper`, e `LifecycleRestart` levando os dois juntos.
   */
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
        // play-vivo (AC-pv-27, RULE-pv-13): the background secret is the
        // Play's, not a setting of the owner's — the panel never sees it.
        const fields = parsed
          ? parsed.order.filter((key) => key !== PLAY_BACKGROUND_SECRET).map((key) => ({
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

        // play-vivo (AC-pv-27): the form never carries the background secret
        // (env.get omits it), so a full overwrite would erase it. The secret
        // in the current file wins over anything the form sends under its name.
        const current = await readEnvFile(envPath).catch(() => null);
        const currentSecret = current?.values[PLAY_BACKGROUND_SECRET];
        const ownerValues = Object.fromEntries(
          Object.entries(input.values).filter(([key]) => key !== PLAY_BACKGROUND_SECRET),
        );
        const values: Record<string, string> = currentSecret
          ? { ...ownerValues, [PLAY_BACKGROUND_SECRET]: currentSecret }
          : ownerValues;

        try {
          await ctx.services.envWriter.write({ path: envPath, values });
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
          metadata: { keys: Object.keys(ownerValues).sort(), restart: input.restart },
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
              env: values,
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
          fieldCount: Object.keys(ownerValues).length,
          restarted,
          ...(restartError ? { restartError } : {}),
        };
      }),
  }),

  /**
   * gateway-ia-central (CAP-gic-owner-state, IF-gic-08) — the "IA da
   * plataforma" card. A state name and nothing else: no credential, no gateway
   * address (RULE-gic-01). "Verificar de novo" is this same query.
   */
  aiPlatformStatus: protectedProcedure
    .input(z.object({ slug }))
    .query(async ({ ctx, input }) => {
      const app = await ctx.services.prisma.app.findUnique({
        where: { slug: input.slug },
        select: { slug: true, installDir: true, aiPlatformState: true },
      });
      if (!app) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
      }
      const state = await resolveAiPlatformStatus(app, { callOptions: ctx.services.aiPlatformCallOptions });
      return { state };
    }),

  /**
   * gateway-ia-central Phase 3 (IF-gic-06) — what the panel needs to ask
   * aioson.com for an ownership proof: the gateway's audience and this Play's
   * installation id. `null` on the hosted path and without platform AI. The
   * app does not have to exist yet: the install wizard asks before it does.
   */
  aiProofTarget: protectedProcedure.input(z.object({}).optional()).query(async ({ ctx }) => ({
    target: await resolveAiProofTarget({ prisma: ctx.services.prisma }),
  })),

  /** "Reconectar IA" (AC-gic-24): new credential, same app, same data. */
  reconnectAiPlatform: protectedProcedure
    .input(
      z.object({
        slug,
        actorUserId: z.string().min(1),
        /** Phase 3 — the aioson.com proof a VPS presents; never the owner's Bearer. */
        ...aiProofFields,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const result = await reconnectPlatformAi(
        {
          prisma: ctx.services.prisma,
          envWriter: ctx.services.envWriter,
          pm2: ctx.services.pm2,
          audit: ctx.services.audit,
          installRoot: ctx.services.installRoot,
          callOptions: ctx.services.aiPlatformCallOptions,
        },
        { slug: input.slug, actorUserId: input.actorUserId, proof: aiProofOf(input) },
      );
      if (!result) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `app '${input.slug}' not found` });
      }
      return result;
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
        message: updateFailureMessage(result),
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

      const entries = await readTarballEntries(download.tarballPath, ['manifest.json', PRISMA_SCHEMA_ENTRY]);
      const manifestRaw = entries['manifest.json'];
      if (!manifestRaw) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'tarball does not contain manifest.json',
        });
      }

      // Preserva o .env atual — update reescreve o arquivo com o que recebe.
      // Com ele vai o `DATABASE_URL` do app: a versão nova migra o mesmo banco
      // (banco-do-app, AC-bda-14).
      const parsedEnv = await readEnvFile(join(app.installDir, '.env')).catch(() => null);
      const env = parsedEnv?.values ?? {};

      // banco-do-app (BR-bda-12, AC-bda-14): uma versão cujas migrations pedem
      // um servidor de banco, num app sem banco, para aqui — antes de trocar a
      // versão e sem rodar migration nenhuma. O dono cria o banco no card do
      // app e atualiza de novo.
      if (lacksRequiredDatabase(entries[PRISMA_SCHEMA_ENTRY], env)) {
        const message = 'this version needs a database; create the app database first';
        ctx.services.audit.log({
          appId: app.id,
          appSlug: input.slug,
          action: 'update',
          actorUserId: input.actorUserId,
          result: 'fail',
          errorMessage: message,
          metadata: { reason: 'database_required', attempted_to_version: input.version },
        });
        return { ok: false as const, reason: 'database_required' as const, message };
      }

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
          message: updateFailureMessage(result),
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

/** Where a build carries its Prisma schema — what says whether its migrations need a database. */
const PRISMA_SCHEMA_ENTRY = 'prisma/schema.prisma';

/**
 * banco-do-app (BR-bda-12) — the new build's Prisma schema is on a database
 * server the Play knows (MySQL/MariaDB or PostgreSQL), so its migrations need
 * one, and the installed app has no `DATABASE_URL` to run them against.
 */
function lacksRequiredDatabase(prismaSchema: string | undefined, env: Record<string, string>): boolean {
  const requirement = detectDatabaseRequirement({ prismaSchema: prismaSchema ?? null });
  return requirement.needed && requirement.source === 'prisma_schema' && !env['DATABASE_URL']?.trim();
}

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

/**
 * What the owner reads when an update did not go through. play-vivo
 * (AC-pv-25): a refused manifest names the field and says the previous
 * version is still running — it was never stopped.
 */
export function updateFailureMessage(result: UpdateFailure): string {
  const base = `update failed at ${result.failedStep}: ${result.errorMessage}`;
  if (result.failedStep === 'validate_manifest') return `${base} (versão anterior continua rodando)`;
  return result.restored ? `${base} (versão anterior restaurada)` : base;
}

/** Le a declaracao de worker do manifest, sem inventar o que nao esta la. */
function readDeclaredWorker(snapshot: unknown): {
  declared: boolean;
  command: string | null;
  processes: number;
  supervised: boolean;
} {
  const manifest = (snapshot ?? {}) as Record<string, unknown>;
  const runtime = (manifest.runtime ?? {}) as Record<string, unknown>;
  const command = typeof runtime.worker === 'string' ? runtime.worker : null;
  const processes = typeof manifest.processes === 'number' ? manifest.processes : 1;
  return {
    declared: command !== null || processes > 1,
    command,
    processes,
    // Ver o comentario em `start`: declarado nao e o mesmo que supervisionado.
    supervised: false,
  };
}
