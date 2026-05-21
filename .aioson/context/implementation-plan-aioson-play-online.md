---
feature: aioson-play-online
status: approved
created_by: pm
created_at: 2026-05-21
classification: MEDIUM
gate: C
gate_status: approved
---

# Implementation Plan — AIOSON Play Online

## Gate C Summary

Gate A (requirements) e Gate B (design) aprovados. Plano fasado externo já existe em `.aioson/plans/aioson-play-online/` com 7 fases (Path B, score 21). Architecture monorepo cravada. Requirements Phase 1 (runtime-core) com 5 entidades + 15 BR + 10 edge cases. Harness contract URGENT com 15 binary criteria. **Gate C aprovado:** prerequisites todos satisfeitos; @orchestrator (ou @dev direto pra Phase 1) pode iniciar.

## Required Context Package

Ordem obrigatória de leitura pelo `@dev` (e qualquer agente downstream) ao iniciar Phase 1:

1. `.aioson/context/prd-aioson-play-online.md` — vision, problem, scope, ACs PRD-level
2. `.aioson/context/requirements-aioson-play-online.md` — Phase 1 entities + 15 business rules + edge cases
3. `.aioson/context/architecture-aioson-play-online.md` — folder structure monorepo + tech stack + module mapping
4. `.aioson/plans/aioson-play-online/manifest.md` — 14 pre-made decisions não-negociáveis + deferred decisions
5. `.aioson/plans/aioson-play-online/plan-runtime-core.md` — Phase 1 detalhada (15 ACs binários AC-RC-*)
6. `.aioson/plans/aioson-play-online/harness-contract.json` — definition of done (URGENT, 15 criteria)
7. `.aioson/context/spec-aioson-play-online.md` — diário vivo (gates + decisões)

Phases 2+ adicionam respectivos `plan-{phase}.md` ao package quando entrarem.

## Pre-Taken Decisions

Lista compacta — detalhes nos artefatos. **Nenhuma destas será re-discutida com @dev**:

**Stack:**
- Monorepo pnpm (`apps/core` + `apps/panel` + `packages/shared`)
- Node 22 LTS + Prisma 5 + Fastify + tRPC 10 + oclif + Next.js 15 + shadcn/ui + Tailwind 4
- MariaDB/MySQL default + Postgres alternativa (single schema, 2 migration sets, CI matrix)
- PM2 5+ com `pm2-logrotate`
- Caddy v2 (admin API, NÃO Caddyfile fragments) com `xcaddy` custom build
- systemd 2 units (PM2 + Play Online API)

**Convenções:**
- API interna tRPC sobre Fastify, bind 127.0.0.1:5181, shared secret `X-Internal-Auth`
- Path canônico: `/opt/aioson/play-online/`
- UTC sempre no DB (TIMESTAMPTZ Postgres / DATETIME UTC MariaDB)
- Prefixo `aioson_auth_*` pras tabelas do SDK embedded
- Cookies `Domain=<host-exato>` (sem dot prefix), `SameSite=Lax`

**Policies:**
- App.slug UNIQUE (1 slug = 1 deploy por VPS); multi-instance out v1
- Hard delete + audit preservado (`app_id = NULL`); audit retention 90d rolling
- Port reuse imediato pós-uninstall
- Crash loop = 5 restarts/60s
- Resource limit default = 512MB (`AIOSON_PM2_MAX_MEMORY` override)
- HTTPS fail = HTTP-only fallback async com retry exponencial até 24h
- JWT_SECRET único por app; rotação manual
- Password recovery sem SMTP v1 (out-of-band via painel)

**Escopo:**
- v1 single-tenant per VPS, único owner (Bearer aioson.com)
- v1 sem `requires_services` (apps que dependem ficam `targets: ["desktop"]`)
- v1 sem SSO entre apps (cada app é silo)
- Hostinger 1-click → Phase 7 spike paralelo (não bloqueia v1 launch via standalone script)

## Execution Sequence

| Phase | Slug | Scope | Primary files (planned) | Done criteria |
|---|---|---|---|---|
| 1 | `runtime-core` | PortAllocator-Node, PM2 wrapper, Prisma schema (5 tabelas), audit logger, CLI lifecycle, tRPC server, script standalone, systemd | `apps/core/src/{port-allocator,pm2-wrapper,lifecycle,audit,api,cli,db}/*`; `apps/core/prisma/`; `scripts/install.sh`; `scripts/systemd/*` | ACs C1, C2, C14, C15 do harness verdes |
| 2 | `caddy-proxy` | Caddy admin API client, vhost builder, cert TLS lifecycle, retry queue, DNS-01 opt-in (Cloudflare/Route53/Hetzner) | `apps/core/src/caddy/*`; `packages/caddy-build/build.sh` | C3, C4 verdes |
| 3 | `panel-ui-core` | Next.js painel + auth Bearer aioson.com + dashboard + per-app actions + logs view + edit .env | `apps/panel/app/(auth)/apps/*`; `apps/panel/app/(public)/{firstrun,login}/*`; `apps/panel/lib/{trpc,session,i18n}/*` | C5 verde |
| 4 | `install-wizard` | Wizard 4-step + form generator de `.env.example` + DNS validation + cancel-install + SSE logs + health check | `apps/panel/app/(auth)/install/*`; `apps/core/src/api/routers/install-session.ts`; `apps/core/src/env-secrets/*` | C6, C7 verdes |
| 5 | `manifest-evolution` | Campos manifest v2.0 + validator cross-field (Zod refinements) + parser retro-compat + PR coordenado em `aioson-com` | `packages/shared/manifest/*`; `apps/core/src/manifest/*`; (repo separado: `aioson-com/`) | C8, C9 verdes |
| 6 | `sdk-embedded-auth` | `@aioson/auth-sdk/embedded` entry + backend interno + migrations idempotentes + bootstrap + recovery sem SMTP | (repo separado: `aioson-auth/sdk/src/embedded/*`) | C10, C11, C12, C13 verdes |
| 7 | `hostinger-homologation` | Research + adequação script + submissão Hostinger Apps Catalog | `docs/hostinger-homologation.md` | Listing aprovado ou Plan B documentado |

**Paralelismo permitido:**
- Phase 1 ‖ Phase 5 (manifest schema é cross-cutting)
- Phase 2 ‖ Phase 3 (caddy backend ‖ Next.js painel; Phase 4 depende de ambos)
- Phase 6 ‖ Phase 2-5 (repo separado `aioson-auth/sdk`)
- Phase 7 ‖ Phase 2-6 (external-blocked spike)

## Checkpoints

Após cada phase concluir, `@dev` deve atualizar:

1. **`spec-aioson-play-online.md`** — adicionar entry em `## What was built` com data + slug da phase + arquivos principais entregues + decisões tomadas em runtime.
2. **`features.md`** — quando Phase 7 (última) entregar, mover entry de `in_progress` pra `done` com data de completion.
3. **Dossier** — `aioson dossier:add-finding --section="Agent Trail" --content="Phase X done. ACs verdes: ..."`.
4. **Project pulse** — atualizar `last_agent`, `active_work`, `next_recommendation`.

Após Phase 1 + 2 + 3 + 4 estarem estáveis em VPS genérico (smoke E2E passa), iniciar **Phase 7 spike paralelo** mesmo que Phases 5/6 ainda não tenham fechado.

**Gate de release v1:** todos os 15 binary criteria do harness contract verdes + smoke E2E em VPS limpo + script standalone documentado.

## Handoff

```
Implementation plan written: .aioson/context/implementation-plan-aioson-play-online.md
Gate C: approved
Next agent: @orchestrator (MEDIUM — coordena paralelismo entre 7 phases)
            ou /ux-ui (skill light mode adapt, paralelo)
            ou /dev (Phase 1 não tem UI — pode arrancar direto)
Action: /orchestrator  ou  /ux-ui  ou  /dev
```
