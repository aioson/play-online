---
feature: aioson-play-online
status: in_progress
started: 2026-05-21
phase_scope: 1
phase_slug: runtime-core
gate_requirements: approved
gate_design: approved
gate_plan: approved
---

# Spec — AIOSON Play Online (Phase 1: runtime-core)

> Esqueleto vivo. Será enriquecido pelo `@architect` (decisões técnicas concretas) e `@dev` (durante implementação). `@analyst` deixou aqui o essencial pra @architect arrancar.

## What was built

_(A ser preenchido pelo @dev conforme cada slice da Phase 1 entregar)_

## Entities adicionadas (Phase 1)

5 entidades novas no DB interno do Play Online (MariaDB default, Postgres alternativa):

- **`installations`** — singleton (1 row); guarda `aioson_play_id` UUID v7 permanente + owner cached + version Play Online
- **`apps`** — 1 row por app instalado; slug UNIQUE; status state machine (installing/running/stopped/error/uninstalling); manifest snapshot JSON
- **`app_ports`** — 1 ou N rows por app (1 single-process, N split-stack); UNIQUE(port); kind enum (`marketplace` apenas v1)
- **`app_runtimes`** — 1:1 com `apps`; estado live PM2 (pm2_process_id, crash_state, restart_count_60s, last_seen)
- **`install_audit_log`** — N rows por app; ON DELETE SET NULL preserva log após hard delete; retention 90d rolling

Detalhamento completo: `.aioson/context/requirements-aioson-play-online.md` § "New entities and fields".

## Key decisions (Phase 1)

| Data | Decisão | Razão |
|---|---|---|
| 2026-05-21 | `App.slug` UNIQUE (1 slug = 1 deploy por VPS) | Multi-instance fora de escopo v1; simplicidade > flexibilidade |
| 2026-05-21 | Hard delete no uninstall + audit log preservado (`app_id = NULL`) | Forensics sem complexidade de soft delete |
| 2026-05-21 | Audit log retention = **90d rolling** (cron diário 03:00 UTC) | Balanço forensics vs DB bloat; sem configurabilidade no v1 |
| 2026-05-21 | Port release imediato pós-uninstall (sem cooldown) | Cache DNS/cookies é responsabilidade do cliente |
| 2026-05-21 | **UTC always** no DB (TIMESTAMPTZ Postgres / DATETIME UTC MariaDB) | Sem ambiguidade cross-timezone; padrão B2B SaaS |
| 2026-05-21 | `AppPort.kind` enum = só `marketplace` v1 | Sem `draft`/`service` (out-of-scope v1); enum reservado pra extensão futura |
| 2026-05-21 (sheldon) | Caddy admin API > Caddyfile fragments | Elimina race condition (Risk 3 briefing) — aplicável Phase 2 |
| 2026-05-21 (sheldon) | Crash loop = 5 restarts/60s | Padrão estável; PM2 wrapper para tentativas |
| 2026-05-21 (sheldon) | Resource limit default = 512MB | Defensivo; override via `AIOSON_PM2_MAX_MEMORY` env |
| 2026-05-21 (sheldon) | `pm2-logrotate` 7d/100MB built-in | Sem custom logging code v1 |

## Edge cases handled (Phase 1)

- Multi install concorrente do mesmo slug → segundo bloqueia (UNIQUE violation)
- Install bombing após porta alocada → orphan limpo pelo audit job
- VPS reboot durante install → status reconciliado pra `error` no boot
- DB connection lost durante audit write → fail silently, stderr captura
- Migration falha cross-DB → CI bloqueia merge
- Disk full → cleanup parcial via rollback transacional best-effort
- `package.json` corrompido → `npm ci` falha; rollback executa
- App engines.node divergente → warning não-bloqueante

Detalhes: `requirements-aioson-play-online.md` § "Edge cases".

## Dependencies (Phase 1)

### Reads (não modifica)
- `manifest.json` do app sendo instalado (snapshot JSON salvo em `apps.manifest_snapshot`)
- `.env.example` do app (input do wizard Phase 4; Phase 1 só lê pra gravar `.env` final)
- `package.json` do app (`engines.node` warning; scripts `build`/`start`)
- `aioson.com /api/app-auth/token` (FirstRun login do owner)

### Writes (cria/modifica)
- Tabelas internas: `installations`, `apps`, `app_ports`, `app_runtimes`, `install_audit_log` (DB interno MariaDB/Postgres)
- Filesystem: `/opt/aioson/play-online/apps/<slug>/` (install dir)
- Filesystem: `/opt/aioson/play-online/ecosystem/<slug>.config.js` (PM2 ecosystem)
- Filesystem: `/opt/aioson/play-online/logs/<slug>/{stdout,stderr}.log` (via pm2-logrotate)
- Filesystem: `/var/lock/play-online-port-allocator.lock` (file-lock)
- PM2 daemon (process state)

### Doesn't touch
- DB dos APPS (cada app gerencia seu próprio DB via `DATABASE_URL` no `.env`)
- Caddy config (Phase 2)
- aioson-auth SDK (Phase 6)

## Notes pro @architect (input pra `architecture-aioson-play-online.md`)

5 decisões técnicas críticas pendentes (deferidas pelo sheldon ou levantadas pelo analyst):

1. **Pacote boundary**: `@aioson/play-core` standalone npm vs embedded no repo? Sugestão @analyst: embedded v1, extrair v2.
2. **Prisma cross-DB schema**: `provider = "mysql"` vs `"postgresql"` via env. Investigar opções (multi-provider, conditional SQL raw, etc.).
3. **API interna `/api/internal/*` protocolo**: tRPC (type-safe), GraphQL, JSON REST simples, gRPC? Painel Phase 3 é Next.js TS.
4. **PM2 process_id encoding**: pm_id int vs name string. Persistir o que pra reconciliação eficiente?
5. **systemd unit ordering**: Play Online precisa wait DB up antes de `pm2 resurrect`. `After=mariadb.service network-online.target`?

Também:
- DNS provider matrix concreta v1 (Phase 2): Cloudflare + Route53 + Hetzner DNS como inicial (sheldon AC-CP-09); validar adequação.
- Compat matrix Play Online ↔ desktop ↔ manifest version: usar `software-update-compatibility.md` como base ou política nova?

## Notes pro @dev (depois do @architect)

- **Path canônico**: `/opt/aioson/play-online/` é raiz de tudo (apps/, ecosystem/, logs/, .env, play-online.db); script standalone cria esse layout.
- **Não usar `localhost` hardcoded** — sempre `127.0.0.1` interno (porta 5181 API interna). Apps usam env vars no run-time.
- **PortAllocator-Node**: reler `.aioson/docs/integrations/port-management.md` §3; conceito é o mesmo, sintaxe é TypeScript.
- **Audit log**: cada operação importante → 1 row; **fail silently se DB cair** (não bloqueia operação principal).
- **CLI** `play-online <cmd>` com subcomandos: install/uninstall/start/stop/restart/update/status/resurrect/list/logs/rotate-secret.

## Notes pro @qa

- Smoke critical pra Phase 1: alocar 500 portas paralelas em 5 processos → 0 colisões.
- Cross-DB suite (MariaDB + Postgres) é mandatória em CI.
- Crash loop test com app rigged.
- Resource limit test com app aloca 800MB.
- Hard delete + audit preserve test (verificar `app_id = NULL` mas `app_slug` mantido).
- Boot resurrection test (VPS restart simulado via container).
- Edge case "install bombing após port alloc": ferramentas pra forçar fail mid-install (kill -9 etc.).

## Próximos passos

Esta spec evolui à medida que @architect → @dev → @qa entregam cada slice da Phase 1. Phases 2-7 terão seus próprios `requirements-aioson-play-online.md` extensions e `spec-aioson-play-online.md` updates conforme entrarem em implementação.

```
Phase 1 (esta):  @architect → @ux-ui (skip se sem UI) → @dev → @qa
Phase 2 onwards: @analyst (round seguinte) → @architect → ...
```
