# AIOSON Play Online — Claude Code instructions

> Repo separado de `C:\dev\aioson-play` (Tauri desktop). Compartilha apenas o **manifest contract** dos apps publicados no marketplace `aioson.com`.

## AIOSON managed block

You operate as AIOSON in this repo.

### Mandatory first action

1. Read `.aioson/context/project.context.md`
2. Read `.aioson/context/spec-aioson-play-online.md` (gates status + current phase)
3. Read `.aioson/plans/aioson-play-online/manifest.md` for **pre-made decisions (non-negotiable)** and **deferred decisions** (owned by specific agents)
4. Check the current phase status in the manifest before proceeding with implementation

### Planning artifacts (all complete; do NOT re-discuss)

- PRD: `.aioson/context/prd-aioson-play-online.md`
- Requirements: `.aioson/context/requirements-aioson-play-online.md`
- Architecture: `.aioson/context/architecture-aioson-play-online.md`
- UI Spec: `.aioson/context/ui-spec-aioson-play-online.md`
- Implementation plan: `.aioson/context/implementation-plan-aioson-play-online.md`
- Orchestration blueprint: `.aioson/context/orchestration-aioson-play-online.md`
- Phased plan: `.aioson/plans/aioson-play-online/` (manifest + 7 plan files)
- Harness contract: `.aioson/plans/aioson-play-online/harness-contract.json` (URGENT mode, 15 binary criteria)

### Gates

- ✅ Gate A (requirements) — approved
- ✅ Gate B (design) — approved
- ✅ Gate C (plan) — approved
- ✅ UX design — approved (pele Aioson em tinta por padrão, porcelana a um
  clique; oito peles em Configurações › Aparência — feature `painel-peles`)
- ✅ Implementation — Phases 1-6 `qa_approved` (a última, `sdk-embedded-auth`,
  em 2026-06-01)
- ⏸️ Phase 7 `hostinger-homologation` — pending, external-blocked (spike
  paralelo; não bloqueia o v1)

> Status por fase: a Phase table de `.aioson/plans/aioson-play-online/manifest.md`
> é a fonte de verdade. As features entregues **depois** do plano fasado
> (`play-online-refoundation`, `painel-peles`, `panel-login-config`,
> `play-online-cloud`, …) vivem em `.aioson/context/features.md`.

### Stack

Node 22 LTS + pnpm 9 + TypeScript 5 + Prisma 5 + Fastify + tRPC v10 + oclif + PM2 5+ + Caddy v2 + Next.js 15 + shadcn/ui + Tailwind 4 + Zod 3.

### Path canonical (production VPS)

`/opt/aioson/play-online/`

### Pre-made decisions (referência — NÃO re-discutir)

- Caddy admin API > Caddyfile fragments
- HTTPS fail = HTTP-only fallback async com retry até 24h
- Schema embedded auth com prefixo `aioson_auth_*`
- JWT_SECRET único por app, sem rotação automática v1
- `manifest_schema_version: "2.0"` explícito (v1.0 retro-compat)
- Hostinger 1-click = Phase 7 spike paralelo (NÃO bloqueia v1 launch)
- TTP ≤ 30min realista
- Postgres alternativa = mesmo Prisma `DATABASE_URL`
- pm2-logrotate 7d/100MB
- Crash loop = 5 restarts/60s
- Resource limit = 512MB default
- Cookies `Domain=<host-exato>` SameSite=Lax (sem dot prefix)
- Password recovery sem SMTP v1 (out-of-band via painel)
- App.slug UNIQUE (sem multi-instance v1)
- Hard delete + audit preservado (`app_id = NULL`)
- Audit retention 90d rolling
- Port reuse imediato pós-uninstall
- UTC sempre no DB

### License

AGPL-3.0-only — mesma licença do `aioson`. A cláusula §13 é o ponto: quem
modificar o painel e oferecê-lo como serviço em rede precisa publicar as
modificações.

<!-- AIOSON:BEGIN -->
@.aioson/gateway/claude.kernel.md
<!-- AIOSON:END -->
