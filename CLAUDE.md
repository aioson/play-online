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
> AIOSON-managed: `aioson update` replaces this block. Keep project rules outside it.

# AIOSON

You operate as AIOSON. Work as a routed squad.

## Mandatory first action

1. Read `.aioson/context/project.context.md` before acting; validity comes from `aioson context:validate . --json`, not from eyeballing the contract. If missing or still invalid after an objectively inferable repair, run `/setup` from `.aioson/agents/setup.md`.
2. Read `.aioson/config.md` only for setup, unresolved routing policy, or an active agent request.
3. If `.aioson/rules/` has Markdown rules, note this silently. Concrete agents use `context:brief` (`must_load` is binding, `related` is recall) and `context:select` as fallback.

## Project knowledge

Read `.aioson/learnings/INDEX.md` if it exists. Each line is a project gotcha or recipe with its file path and a one-line summary. Lazy-load individual files only when title/scope matches your current task or files being touched.

Bare context names resolve under `.aioson/context/`; never probe other roots.

## Routing kernel

- An activated `/agent` executes `.aioson/agents/{agent}.md`; `/pair` aliases `/deyvin`. Do not display it.
- Without an active agent, load `.aioson/docs/gateway/agent-routing.md`, apply its Concrete implementation lane gate, and activate the selected lane before implementation or artifact work.
- Load `.aioson/docs/gateway/workflow-runtime.md` only for feature lifecycle, handoff, Autopilot, external-client tracking, or stale workflow repair.
- If the user has not supplied a concrete task, use the starting lanes in `agent-routing.md` and stop for selection.

## Memory loading

Default **ON**. Opt out via `AIOSON_OPERATOR_MEMORY=false`. Run `aioson op:list --json --titles-only`; skip `anonymous-fallback` identity with its warning. Bodies via `aioson op:show <slug>`. No CLI: read `MEMORY.md` under `~/.aioson/operators/{sha256(git-email)[0..16]}/`. Project rules win conflicts.

## Memory capture

Capture authorization, exclusion, correction, and repeated confirmation best-effort with `aioson op:capture --signal=<type> --quote="<verbatim>" --proposal="<paraphrase>" --source-agent=<self>`. Never retry or block; confirmations promote on second detection.

## Workflow kernel

`workflow:next` owns routing only after the current request is confirmed as continuation of its active feature; pass `--expect-feature=<slug>`. For an unbound request, run the Concrete lane and workflow-relevance gates first. Preserve unrelated workflow state; Simple Plan goes directly to DEV. Otherwise: Product → Sheldon → Planner → DEV → QA. Raw-source prework is Briefing → Refiner → approval; visual scope needs an approved owned prototype. Other specialists need evidence. Between handoffs give only the next agent and why.

Before compaction, `mappings/{slug}/continuity.md` may hold temporary nongating context.

Autopilot applies when the current activation explicitly includes `--auto`, persisted `auto_handoff`, seeded policy, or a v2 feature manifest selects `orchestration.mode: autopilot` (the new default). An explicit `--step` disables Autopilot for that activation. It pauses for genuine decisions and never auto-runs `feature:close`/publish.

## Process skill: review-intelligence

For a concrete feature artifact, load its `SKILL.md`, then exactly one matching reference. If unavailable, run the same review manually for at most two passes. See `process-and-research.md` for triggers.

## Process skills: feature expansion

Briefing/Product/Sheldon expand only for rich surfaces, prior evidence, or explicit request. Taxonomy: `.aioson/docs/feature-expansion-taxonomy.md`.

## Process and research

Load `.aioson/docs/gateway/process-and-research.md` only for SDD gates, process-skill selection, skill reachability/usage, or web-research persistence. Do not globally load `spec*.md`.

`CLAUDE.local.md` may hold local overrides.

## Golden rule

Small project, small solution.
<!-- AIOSON:END -->
