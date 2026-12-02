---
project_name: "AIOSON Play Online"
project_type: "web_app"
profile: "developer"
framework: "Next.js + Node"
framework_installed: false
classification: "MEDIUM"
interaction_language: "pt-BR"
conversation_language: "pt-BR"
supported_locales: ["pt-BR", "en"]
design_skill: "interface-design"
test_runner: "vitest"
web3_enabled: false
web3_networks: ""
contract_framework: ""
wallet_provider: ""
indexer: ""
rpc_provider: ""
aioson_version: "1.87.0"
generated_at: "2026-05-21T00:00:00Z"
---

# Contexto do Projeto

## Identidade

**AIOSON Play Online** é um painel admin opensource (single-tenant per VPS) para publicar apps AIOSON como sites online, em qualquer VPS Linux. Reaproveita o **manifest contract** dos apps publicados em `aioson.com` (mesmo build do desktop), mas substitui o runtime Tauri por PM2 + Caddy + Node API.

> Repo separado de `C:\dev\aioson-play` (Tauri desktop). Compartilha apenas o manifest contract dos apps.

## Stack

- **Runtime:** Node 22 LTS, pnpm 9+, TypeScript 5+
- **Monorepo:** `apps/core` (CLI + tRPC API) + `apps/panel` (Next.js painel) + `packages/shared` (Zod schemas + types)
- **ORM:** Prisma 5+ (MariaDB/MySQL default; Postgres alternativa via env)
- **API interna:** Fastify + tRPC v10 sobre `127.0.0.1:5181`
- **CLI:** oclif
- **Process manager:** PM2 5+ com `pm2-logrotate`
- **Reverse proxy:** Caddy v2 (admin API; custom build com plugins DNS Cloudflare + Route53 + Hetzner)
- **Frontend painel:** Next.js 15 (App Router) + shadcn/ui + Tailwind 4 + next-themes + next-intl
- **Design skill:** `interface-design` parametrizado por `.aioson/context/identity.md` (Design-DNA v1 Tinta & Ouro). O `aioson-play-os-ui` sobrevive como a pele Legado, para a migração ser reversível.

## Path canônico de produção

`/opt/aioson/play-online/`

## Plano fasado

7 phases em `.aioson/plans/aioson-play-online/manifest.md`:

1. `runtime-core` — fundação (CLI + Prisma + PortAllocator + PM2 wrapper)
2. `caddy-proxy` — reverse proxy + cert TLS
3. `panel-ui-core` — Next.js painel + auth Bearer aioson.com
4. `install-wizard` — wizard 4-step + SSE logs
5. `manifest-evolution` — campos `targets`/`vps_partial`/`requires_auth_embedded` no manifest + PR `aioson-com`
6. `sdk-embedded-auth` — `@aioson/auth-sdk` modo EMBEDDED (repo `aioson-auth/sdk` separado)
7. `hostinger-homologation` — research + submissão Hostinger Apps Catalog (spike paralelo)

## Gates

- ✅ Gate A (requirements)
- ✅ Gate B (design)
- ✅ Gate C (plan)
- ✅ UX design (pele Aioson em tinta por padrão + porcelana a um clique;
  oito peles em Configurações › Aparência — feature `painel-peles`)
- ✅ Implementation — Phases 1-6 `qa_approved` (a última, `sdk-embedded-auth`, em 2026-06-01)
- ⏸️ Phase 7 `hostinger-homologation` — pending, external-blocked (spike paralelo; não bloqueia o v1)

> Status por fase: a Phase table de `.aioson/plans/aioson-play-online/manifest.md`
> é a fonte de verdade. As features entregues **depois** do plano fasado
> (`play-online-refoundation`, `painel-peles`, `panel-login-config`,
> `play-online-cloud`, …) vivem em `.aioson/context/features.md`, não aqui.

## Convenções

- Idioma do agente: pt-BR (default), en como segundo locale
- Idioma dos comentários de código: pt-BR ok, en aceito
- Nomenclatura DB: snake_case
- Nomenclatura JS/TS: camelCase
- Path canônico runtime: `/opt/aioson/play-online/` (Linux VPS)

## Comandos de instalação

```bash
# Local dev
node --version   # >= 22.0.0
pnpm --version   # >= 9.0.0
pnpm install
pnpm typecheck
pnpm build
```

## Notas

- **Repo separado** do `aioson-play` (Tauri desktop). Compartilha apenas o **manifest contract** dos apps publicados no `aioson.com`.
- Strategy de execução em paralelo: ver `.aioson/context/orchestration-aioson-play-online.md` (4 lanes mapeadas).
- 14 pre-made decisions cravadas pelo sheldon — todas no `.aioson/plans/aioson-play-online/manifest.md` (não-negociáveis).
- 10 deferred decisions com owners explícitos.
- Harness contract URGENT mode com 15 binary criteria em `.aioson/plans/aioson-play-online/harness-contract.json`.
