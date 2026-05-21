---
feature: aioson-play-online
generated_by: orchestrator
generated_at: 2026-05-21
classification: MEDIUM
target_repo: C:\dev\aioson-play-online (a criar)
parallel_workspace_strategy: out-of-tree
---

# Orchestration Plan — AIOSON Play Online

> **Estratégia escolhida (β):** este artefato é um **blueprint** de orchestration. Não usa o `parallel/` workspace deste repo (que está poluído com lanes de features anteriores). Quando o repo `aioson-play-online` for criado, rode `aioson parallel:init` LÁ pra um workspace limpo nativo daquele repo, alimentado pelos lane briefs deste documento.

## Pre-gate verification ✓

| Gate | Status | Source |
|---|---|---|
| A — Requirements | ✓ approved | `spec-aioson-play-online.md` frontmatter |
| B — Design | ✓ approved | `spec-aioson-play-online.md` frontmatter |
| C — Plan | ✓ approved | `spec-aioson-play-online.md` frontmatter |

Sem bloqueios — orchestration pode prosseguir.

## Lane mapping (4 lanes paralelas × 7 phases temporais)

```
Time → (linha do tempo de release v1)

T0 ──── T1 ───────── T2 ───────── T3 ───────── T4 ───────── T5 ───────── T6 ─────── v1

Lane 1: [Phase 1 runtime-core ████████████] [Phase 2 caddy ████████] [Phase 4-backend ████]
Lane 2: [Phase 5 manifest ████████]         [Phase 3 panel-ui ████████████████] [Phase 4-UI ████]
Lane 3:                          [Phase 6 sdk-embedded (repo aioson-auth/sdk) ████████████]
Lane 4:                                                    [Phase 7 Hostinger spike (external-blocked) ━━━━━━]
                                                              ↑ start após Phase 1-4 estáveis
```

| Lane | Phases atribuídas | Repo | Primary owner | Crítico p/ v1? |
|---|---|---|---|---|
| **Lane 1 (Core Backend)** | Phase 1 → Phase 2 → Phase 4-backend | `aioson-play-online` | @dev backend | **SIM — caminho crítico** |
| **Lane 2 (UI + Manifest)** | Phase 5 (kickoff) → Phase 3 → Phase 4-UI | `aioson-play-online` + `aioson-com` (Phase 5 PR) | @ux-ui + @dev frontend | **SIM** |
| **Lane 3 (SDK)** | Phase 6 | `aioson-auth/sdk` (separado) | @dev + @architect (design pass) | Sim, gating release |
| **Lane 4 (Hostinger)** | Phase 7 | docs only no `aioson-play-online` | @product follow-up + @dev ops | Não — soft launch v1 via script standalone se Hostinger não fechar |

## Dependency graph

```
                Phase 5 (manifest-evolution)
                       │  (libera requires_auth_embedded field)
                       │
                       ├──────────────────────────┐
                       ▼                          ▼
                Phase 1 (runtime-core)      Phase 6 (sdk-embedded)
                       │                          │
                       ▼                          │
                Phase 2 (caddy-proxy)             │
                       │                          │
                       ▼                          │
                Phase 3 (panel-ui-core)           │
                       │                          │
                       └─────────┬────────────────┘
                                 ▼
                          Phase 4 (install-wizard)
                                 │
                                 ▼
                              v1 LAUNCH

Phase 7 (Hostinger) — external-blocked, paralelo após Phase 1-4 estáveis em VPS genérico
```

**Regras de ordering:**
- Phase 5 NÃO bloqueia Phase 1 (paralelos no kickoff); Phase 5 SÓ é dep de Phase 6 (precisa de `requires_auth_embedded`) e Phase 3 (marketplace UI consome targets)
- Phase 1 bloqueia Phase 2 (caddy depende de PortAllocator + APIs internas)
- Phase 2 + Phase 3 ambos blocking Phase 4 (wizard usa Caddy + painel UI)
- Phase 6 entrega antes de Phase 4 fim (wizard step 3 depende do SDK embedded)
- Phase 7 NÃO bloqueia v1 launch — soft launch via standalone script

## Lane 1 — Core Backend (worker brief, stateless contract)

> Self-contained brief — worker não tem chat history.

**You are @dev backend implementing Lane 1 phases (runtime-core → caddy-proxy → install-wizard backend bits) in the new repo `C:\dev\aioson-play-online`.**

**Pre-leitura obrigatória (Required Context Package — `implementation-plan-aioson-play-online.md` §):**
1. `.aioson/context/prd-aioson-play-online.md`
2. `.aioson/context/requirements-aioson-play-online.md`
3. `.aioson/context/architecture-aioson-play-online.md`
4. `.aioson/plans/aioson-play-online/manifest.md`
5. `.aioson/plans/aioson-play-online/plan-runtime-core.md` (depois `plan-caddy-proxy.md`, `plan-install-wizard.md`)
6. `.aioson/plans/aioson-play-online/harness-contract.json`
7. `.aioson/context/spec-aioson-play-online.md`

**Pode escrever em (write scope):**
- `aioson-play-online/apps/core/**`
- `aioson-play-online/scripts/install.sh`, `scripts/uninstall.sh`, `scripts/systemd/*`
- `aioson-play-online/packages/shared/src/{audit-actions,app-status,trpc/*}` (compartilha com Lane 2)
- `aioson-play-online/.github/workflows/ci-{mariadb,postgres}.yml`
- `aioson-play-online/docs/{installation,api-internal}.md`

**NÃO escrever em (out of scope):**
- `apps/panel/**` (Lane 2)
- `packages/shared/src/manifest/*` (Lane 2 — Phase 5)
- `aioson-auth/sdk/**` (Lane 3, repo separado)
- `docs/hostinger-homologation.md` (Lane 4)
- `aioson-com/**` (Lane 2 — PR coordenado)

**Upstream decisions a respeitar (não re-discutir):**
- Stack: Node 22 + Prisma 5 (single schema, 2 migration sets) + Fastify + tRPC 10 + oclif + PM2 5 + Caddy v2 admin API
- Path canônico `/opt/aioson/play-online/`
- API interna `127.0.0.1:5181` + shared secret `X-Internal-Auth`
- Cookies SDK: `Domain=<host-exato>` sem dot prefix
- Crash loop = 5 restarts/60s
- Resource limit default = 512MB
- Audit log = 90d rolling
- Slug UNIQUE
- HTTPS fail = HTTP-only fallback async

**Completion signal por phase:**
- DONE — todas ACs `AC-RC-*` (Phase 1) / `AC-CP-*` (Phase 2) verdes + harness criteria C1, C2, C3, C4, C14, C15 passa
- DONE_WITH_CONCERNS — ACs verdes mas com nota explícita (ex: cobertura de teste < 80% em algum módulo)
- BLOCKED — dep ausente, bug em upstream, ou decisão precisa de @architect

**Slices ordenados (Phase 1 — 12 slices)** já documentados em `architecture-aioson-play-online.md` § "Implementation sequence pra @dev".

---

## Lane 2 — UI + Manifest (worker brief)

**You are @dev frontend + @ux-ui implementing Lane 2 phases (manifest-evolution kickoff → panel-ui-core → install-wizard UI) in `aioson-play-online` + coordinated PR in `aioson-com`.**

**Pre-leitura obrigatória:**
1-7 do Lane 1 +
8. `.aioson/plans/aioson-play-online/plan-manifest-evolution.md`
9. `.aioson/plans/aioson-play-online/plan-panel-ui-core.md`
10. `.aioson/plans/aioson-play-online/plan-install-wizard.md`
11. `.aioson/skills/design/aioson-play-os-ui/SKILL.md` (verificar se existe; adaptar light mode antes de Phase 3)

**Pode escrever em:**
- `aioson-play-online/apps/panel/**`
- `aioson-play-online/packages/shared/src/manifest/*` (Phase 5)
- `aioson-com/**` (PR separado pra Phase 5 — coordenar review)
- `aioson-play-online/docs/manifest-v2-migration.md`

**NÃO escrever em:**
- `apps/core/**` (Lane 1) — exceto se precisar adicionar endpoint tRPC novo no servidor: coordenar com Lane 1 via `shared-decisions`
- `aioson-auth/sdk/**` (Lane 3)
- `scripts/**` (Lane 1)

**Upstream decisions:**
- Painel = Next.js 15 App Router + shadcn/ui + Tailwind 4
- Auth painel = Bearer aioson.com (iron-session cookie + Bearer cifrado AES-256-GCM no DB)
- i18n pt-BR + en (paridade desktop)
- Light mode default; dark toggle persistido em cookie
- NÃO reusar shell/dock/taskbar/janelas do desktop
- Estética target: Vercel/Railway/Coolify/Fly.io
- SSE pra wizard logs via `app/api/stream/install/[id]/route.ts`

**Pré-requisito antes de Phase 3 começar coding:**
- @ux-ui adaptou skill `aioson-play-os-ui` pra light mode (deferred decision)
- @ux-ui produziu design pass das 9 telas (firstrun/login/ownership-rejection/apps/apps/[slug]/install steps 1-4/settings)

**Completion signal:**
- Phase 5 — DONE quando AC-ME-* verdes + harness C8, C9 verdes + PR `aioson-com` merged em staging
- Phase 3 — DONE quando AC-PUC-* verdes + harness C5 verde
- Phase 4-UI — DONE quando AC-IW-* verdes + harness C6, C7 verdes

---

## Lane 3 — SDK Embedded Auth (worker brief)

**You are @dev implementing Lane 3 (Phase 6 `sdk-embedded-auth`) in repo `C:\dev\services\aioson-auth\sdk\` (separado).**

**Pre-leitura obrigatória:**
1-7 do Lane 1 +
8. `.aioson/plans/aioson-play-online/plan-sdk-embedded-auth.md`
9. `C:\dev\services\aioson-auth\sdk\README.md` (interface existente que NÃO muda)
10. `.aioson/docs/integrations/auth-integration-gaps.md` § Slice A (JWT shape)

**Pode escrever em:**
- `aioson-auth/sdk/src/embedded/**` (entry nova)
- `aioson-auth/sdk/package.json` (adicionar exports `./embedded`)
- `aioson-auth/sdk/README.md` (documentar modo embedded)

**NÃO escrever em:**
- `aioson-auth/sdk/src/{core,react,express}/**` (NÃO mudar — preservar compat com service-mode)
- `aioson-play-online/**` (Lane 1 + 2)

**Upstream decisions:**
- Schema com prefixo `aioson_auth_*` (isolamento no DB do app)
- JWT_SECRET único por app
- Cookies `Domain=<host-exato>` SameSite=Lax
- Bcrypt 12 rounds (consistente com service-mode)
- Mesmo JWT shape (`binding_id` + `permissions[]`)
- Password recovery sem SMTP v1 (token + URL out-of-band)
- Migration conflict detection (warning se app tem tabela `users` própria)
- Performance gate: `requireAuth` p99 ≤ 5ms

**Completion signal:**
- DONE — AC-SE-* verdes + harness C10, C11, C12, C13 verdes
- DONE_WITH_CONCERNS — performance gate marginal (p99 5-7ms) com plano de otimização
- BLOCKED — conflito real com schema existente do `aioson-auth` core

**Coordenação com Lane 2:** Phase 6 só pode INICIAR depois de Phase 5 entregar campo `requires_auth_embedded` no manifest. Não bloqueante pra design, só pra integration test.

---

## Lane 4 — Hostinger Homologation Spike (worker brief)

**You are @product follow-up + @dev ops handling Lane 4 (Phase 7 `hostinger-homologation`) — process-oriented, not code-oriented.**

**Pre-leitura obrigatória:**
1-7 do Lane 1 +
8. `.aioson/plans/aioson-play-online/plan-hostinger-homologation.md`
9. `researchs/selfhosted-installer-pattern-2026/summary.md` (referência Hostinger Database Connect Wizard)

**Pode escrever em:**
- `aioson-play-online/docs/hostinger-homologation.md`
- `aioson-play-online/scripts/install.sh` (flag `--hostinger-mode` se necessário)

**NÃO escrever em:**
- Nenhum source code do projeto (lane é predominantemente research + ops)

**Atividades:**
1. Research Hostinger Apps Catalog (formato, requisitos, contato, prazo, custo)
2. Setup VPS Hostinger test (Cloud Startup $5-10/mês durante a fase)
3. Adequação técnica
4. Submissão formal
5. Iteração feedback

**Start condition:** Lane 1 entregou Phase 1+2 estáveis em VPS genérico (Hetzner ou DO) + Lane 2 entregou Phase 3 painel funcional.

**Completion signal:**
- DONE — Play Online aprovado no Hostinger Catalog ✓
- DONE_WITH_CONCERNS — submetido + iterando (>3 rounds)
- BLOCKED — Hostinger rejeitou; Plan B documentado (KingHost, Locaweb, marketing direto DO/Hetzner)

**Não bloqueia v1 launch.** Soft launch via standalone script enquanto Hostinger negocia.

---

## Shared decisions (iniciais)

Estas são as decisões **cross-lane** que workers DEVEM respeitar. Quando workers fizerem decisões novas que afetem outras lanes, escrever em `shared-decisions.md` do workspace nativo (no repo `aioson-play-online` quando for criado).

```
[2026-05-21, sheldon] Caddy admin API > Caddyfile fragments (Lane 1 → Lane 2 consome via tRPC)
[2026-05-21, sheldon] HTTPS fail = HTTP-only fallback async (Lane 1 → Lane 2 UI mostra cert_status)
[2026-05-21, sheldon] manifest_schema_version: "2.0" explícito (Lane 1 + Lane 2 ambos parseiam)
[2026-05-21, sheldon] Schema prefixo aioson_auth_* (Lane 3 isolated)
[2026-05-21, sheldon] JWT_SECRET único por app (Lane 1 wizard gera, Lane 3 SDK consome)
[2026-05-21, sheldon] Cookies Domain=<host-exato> sem dot (Lane 3 SDK, Lane 2 painel se aplicável)
[2026-05-21, sheldon] Hostinger 1-click MOVIDO pra Phase 7 spike (não bloqueia v1)
[2026-05-21, sheldon] TTP métrica = 30min realista
[2026-05-21, sheldon] Postgres = mesmo Prisma DATABASE_URL (Lane 1 + CI matrix)
[2026-05-21, analyst] App.slug UNIQUE — multi-instance fora v1 (Lane 1 + Lane 2 wizard)
[2026-05-21, analyst] Hard delete + audit preservado app_id=NULL (Lane 1 + Lane 2 UI mostra)
[2026-05-21, analyst] Audit retention 90d rolling (Lane 1)
[2026-05-21, analyst] Port reuse imediato (Lane 1)
[2026-05-21, analyst] UTC sempre no DB (Lane 1 + Lane 2 traduz pra TZ owner)
[2026-05-21, analyst] AppPort.kind enum = só 'marketplace' v1 (Lane 1)
[2026-05-21, architect] Monorepo pnpm (apps/core + apps/panel + packages/shared) (Lane 1 + Lane 2)
[2026-05-21, architect] tRPC v10 painel↔core (Lane 1 server + Lane 2 client; tipos em packages/shared)
[2026-05-21, architect] PM2 name persistido (não pm_id int) (Lane 1)
[2026-05-21, architect] systemd 2 units (pm2-* + aioson-play-online) (Lane 1)
[2026-05-21, architect] DNS matrix v1 = Cloudflare + Route53 + Hetzner DNS (Lane 1 Phase 2)
[2026-05-21, architect] Compat matrix: Play Online v1.x consome manifest v1.0 + v2.0; N-1 majors (Lane 1 + Lane 2)
[2026-05-21, pm] Paralelism: Phase 1‖5, Phase 2‖3, Phase 6 paralelo após Phase 5, Phase 7 spike paralelo
```

## Synchronization checkpoints

| Checkpoint | Quando | Workers envolvidos | Validação |
|---|---|---|---|
| **SC-01: manifest schema acordado** | Após Phase 5 design + Phase 1 architecture lock | Lane 1 + Lane 2 + Lane 3 | `packages/shared/manifest/schema-v2.ts` published e referenced. Lane 1 parser e Lane 2 UI consomem mesmo source. |
| **SC-02: tRPC contract published** | Após Phase 1 slice 8 (tRPC server live) | Lane 1 + Lane 2 | `packages/shared/trpc/types.ts` exporta `AppRouter` consumível pelo painel. Type-check CI bloqueia se diverge. |
| **SC-03: Phase 1 smoke E2E** | Após Phase 1 slice 12 | Lane 1 only | Container Ubuntu 22.04 + `curl ... | sh` + instalar app fixture + lifecycle completo. Gate pra Lane 4 começar. |
| **SC-04: Phase 5 PR `aioson-com` merged staging** | Após Lane 2 manifest evolution | Lane 2 + (consume Lane 1 + 3) | Marketplace lista apps com badge `vps`; filter API responde. |
| **SC-05: Phase 6 SDK published** | Após Lane 3 entrega | Lane 3 only | `@aioson/auth-sdk@<version>` published com `embedded` entry; Lane 2 Phase 4 instala dep. |
| **SC-06: Integration test full stack** | Após todas Lanes (exceto 4) entregaram | Lane 1 + 2 + 3 | App exemplo (atendimento ou fixture) instalado via wizard + login operador via embedded + URL pública com cert + logs no painel. |
| **SC-07: v1 release gate** | Pré-tag v1.0.0 | Todos | 15/15 harness criteria verdes; smoke em 3 VPS providers (Hetzner + DO + Hostinger se Lane 4 ok); release notes documentadas. |

## Worker status reporting

Cada worker que ativa uma lane (em `aioson-play-online` repo) deve gravar:

```
.aioson/context/parallel/agent-<N>.status.md  (no repo aioson-play-online quando existir)
```

Format:
```markdown
# agent-1.status.md (Lane 1 — Core Backend)
Phase active: 1 (runtime-core)
Slice active: 3 (PortAllocator-Node + file-lock)
Status: in_progress
Last commit: <hash>
Decisions made this slice:
- File-lock via proper-lockfile em /var/lock/play-online-port-allocator.lock
- TcpListener bind-check antes de gravar AppPort
Waiting for: nothing
Blocking: Phase 2 (caddy-proxy precisa de Phase 1 done)
Updated: 2026-05-22T10:30:00Z
```

Workers DEVEM gravar antes de tomar decisão que afete outras lanes (via `shared-decisions.md` updates).

## Setup quando o repo `aioson-play-online` for criado

Quando @dev iniciar a primeira sessão no repo novo:

```bash
cd C:\dev\aioson-play-online
aioson setup .                              # init AIOSON
# copiar artefatos: prd, requirements, architecture, plans, harness-contract,
# spec, sheldon-enrichment, este orchestration-plan
aioson parallel:init . --lanes=4           # init workspace limpo
# escrever lane briefs (copiar das seções acima)
aioson parallel:assign . --lane=1 --paths="apps/core/**,scripts/**,packages/shared/src/{audit-actions,app-status,trpc}/**"
aioson parallel:assign . --lane=2 --paths="apps/panel/**,packages/shared/src/manifest/**,docs/manifest-v2-migration.md"
aioson parallel:assign . --lane=3 --paths="(repo separado aioson-auth/sdk/src/embedded/**)"
aioson parallel:assign . --lane=4 --paths="docs/hostinger-homologation.md,scripts/install.sh#hostinger-flag"
```

## Handoff

```
Orchestration plan written: .aioson/context/orchestration-aioson-play-online.md
Strategy: (β) out-of-tree (parallel workspace nativo será criado no novo repo)
Lanes: 4 mapeadas, dependency graph declarado, 7 sync checkpoints (SC-01 a SC-07)
Gate D (orchestration): N/A — não existe Gate D formal no fluxo; orchestration é setup, não gate

Next agent options:
- /ux-ui — adapta skill aioson-play-os-ui pra light mode + design pass 9 telas (gates Lane 2 Phase 3)
- /dev — começa Lane 1 Phase 1 (requer criar repo aioson-play-online primeiro)
- /dev paralelo + /ux-ui — sessões em janelas separadas (mas humano coordenará)

Recomendado caminho 1: /ux-ui primeiro (light mode + design pass) → /dev depois (paralelo Lane 1 + 2)
Recomendado caminho 2: /dev Lane 1 começar agora (Phase 1 não tem UI) → /ux-ui em paralelo
```
