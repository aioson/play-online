---
feature_slug: aioson-play-online
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-05-21T19:28:05.572Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-05-21T19:28:05.572Z
---
## Why

Apps construídos no AIOSON Play desktop hoje rodam apenas em webview Tauri sobre `127.0.0.1`. Quando o cliente precisa acessar de mobile, equipe externa, parceiros, ou de qualquer lugar pela internet, não há caminho factível: o webview é Tauri-nativo, ProductBridge (`:5180`) é loopback-only, identidade é single-machine, e contratos do app assumem `localhost`. Dev do app não tem como entregar uma versão "web" sem reescrever a integração. Resultado: o ecossistema fica preso ao desktop e perde casos de uso B2B onde web é obrigatório (compartilhar com equipe, mobile, dar acesso temporário a parceiro, integração com webhooks externos).

## What

_(preencher manualmente — PRD não encontrado ou sem seção de Escopo)_

## Code Map

```yaml
files:
- path: apps/core/src/lifecycle
  role: core-module
  coupling_risk: high
  added_by: architect
  added_at: 2026-05-21T20:17:43.663Z
- path: apps/core/src/port-allocator
  role: core-module
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-21T20:17:44.240Z
- path: apps/core/src/pm2-wrapper
  role: integration
  coupling_risk: high
  added_by: architect
  added_at: 2026-05-21T20:17:44.804Z
- path: apps/core/src/api
  role: command-entry
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-21T20:17:45.496Z
- path: apps/core/src/caddy
  role: integration
  coupling_risk: medium
  added_by: architect
  added_at: 2026-05-21T20:17:46.151Z
- path: apps/core/src/cli
  role: cli
  coupling_risk: low
  added_by: architect
  added_at: 2026-05-21T20:17:46.740Z
- path: apps/panel
  role: core-module
  coupling_risk: low
  added_by: architect
  added_at: 2026-05-21T20:17:47.377Z
- path: packages/shared
  role: schema
  coupling_risk: low
  added_by: architect
  added_at: 2026-05-21T20:17:48.012Z
modules: []
patterns: []
```

## Rules & Design-Docs aplicáveis

_(vazio — populado a partir da Phase 2)_

## Research Index

```yaml
researchs:
- slug: selfhosted-installer-pattern-2026
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Prior art zdunecki/selfhosted faz wizard + native wrapper + 1-click deploy — referencia arquitetural pro Phase 4. Mercado validado (Coolify, Caprover, Umbrel)
  added_at: 2026-05-21T20:01:00.349Z
  summary_path: researchs/selfhosted-installer-pattern-2026/summary.md
- slug: webview2-youtube-embed-2026
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Confirma decisao vps_partial=true para apps YouTube/loopback. Origin policy YouTube nao-documentada
  added_at: 2026-05-21T20:01:00.746Z
  summary_path: researchs/webview2-youtube-embed-2026/summary.md
- slug: laravel-herd-helper-windows-2026
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Principio 'fallback sempre' aplicado em Phase 2 (TLS fail nao aborta install) e Phase 4 (npm fail tem 3 opcoes)
  added_at: 2026-05-21T20:01:01.128Z
  summary_path: researchs/laravel-herd-helper-windows-2026/summary.md
```

## Agent Trail

_(vazio — populado a partir da Phase 2)_

<!-- sha256:4126ad4aff8f1336c0e51d2b7de258a8028745a943c242098677726474ad0a02 -->
**2026-05-21T19:28:05.877Z** | @product | _What_

MVP: Painel admin opensource single-tenant per VPS para publicar apps AIOSON como sites online (PM2+Caddy+MariaDB). Stack: Next.js+Prisma+shadcn. Manifest ganha targets+vps_partial+supports_subpath. SDK @aioson/auth-sdk dual-mode via AIOSON_AUTH_EMBEDDED=true. Auth painel=Bearer aioson.com. Hostinger 1-click DENTRO do MVP. Constraints: sem requires_services no v1, sem SSO entre apps, sem sync offline-first, sem multi-user painel.

<!-- sha256:4466b3b53e20c21648070496854011efc201c29b55c876762d9ce1859ce71db1 -->
**2026-05-21T20:01:01.517Z** | @sheldon | _Agent Trail_

Sizing: 21 (entities=7 above 3, phases=7 paralelo, integrations=8, flows=5, AC complexity). Decision: Path B phased plan externo em .aioson/plans/aioson-play-online/ (manifest + 7 plan-{phase}.md). Improvements applied: 7 criticos + 9 importantes (16/22 do gap analysis). 14 pre-made decisions, 10 deferred decisions com owners explicitos. Harness contract URGENT mode com 15 binary criteria + 2 advisory (surface sensivel: auth+secrets+ownership+TLS publico).

<!-- sha256:d3070fbb0dae0da04ef6d04a11ef1c112cd59d41718667137165596e37e31dc1 -->
**2026-05-21T20:09:44.816Z** | @analyst | _Agent Trail_

Requirements Phase 1 (runtime-core) mapeados. 5 entidades field-level: installations, apps, app_ports, app_runtimes, install_audit_log. 15 business rules. 10 edge cases. Decisoes: slug UNIQUE, hard delete + audit preserve, 90d retention rolling, UTC sempre, kind enum so marketplace v1. Pendencias: 5 decisoes tecnicas pro architect (pacote boundary, Prisma cross-DB, API protocolo, PM2 encoding, systemd ordering). Phases 2-7 em rodadas futuras.

<!-- sha256:ac3db7580b85756bffbf949add44788e44285afc0de6abe3874a7f6137402b5a -->
**2026-05-21T20:17:30.524Z** | @architect | _Agent Trail_

Arquitetura definida: monorepo pnpm (apps/core + apps/panel + packages/shared), tRPC v10 painel-core, Prisma single schema + 2 migration sets cross-DB MariaDB+Postgres, Fastify+oclif core, Next.js 15 painel. 5 decisoes cravadas: pacote embedded v1, Prisma multi-provider via env, tRPC API, PM2 name persisted, systemd ordering 2 units. DNS matrix v1 Cloudflare+Route53+Hetzner. Compat matrix manifest v1.0 retro-compat + v2.0 full. 7 fases mapeadas com module-level detail.

<!-- sha256:7edb0726fdbc8ce2a2bfc23466fe59c8b40b3f3343ced040ef9d55feb0544c10 -->
**2026-05-21T20:26:44.097Z** | @pm | _Agent Trail_

Plano refinado. Stories: 15 ACs PRD-level (AC-apo-01 a AC-apo-15) mapeadas pro harness contract C1-C15. Prioridade: 7 phases sequenciadas com paralelismo declarado (Phase 1||5; Phase 2||3; Phase 6 paralelo; Phase 7 spike). Gate C aprovado.

<!-- sha256:5d67286340f60e82004f573855536e218a4b332ee27f117828f48fc35d2d1f2d -->
**2026-05-21T20:35:54.132Z** | @orchestrator | _Agent Trail_

Orquestracao iniciada. Lanes: 4. Gate C: approved. Estrategia (beta) out-of-tree: orchestration-aioson-play-online.md como blueprint; parallel workspace nativo sera inicializado no repo aioson-play-online quando criado. Lane 1=runtime+caddy+wizard-backend; Lane 2=manifest+panel+wizard-UI; Lane 3=sdk-embedded (repo aioson-auth/sdk); Lane 4=Hostinger spike. 7 sync checkpoints SC-01..SC-07. 22 shared-decisions iniciais documentadas.

<!-- sha256:1ed63c3c50de19056db9c6626a0641d0968b00618f4e5c58f73b046b8ded4613 -->
**2026-05-21T21:01:13.156Z** | @ux-ui | _Agent Trail_

UI spec concluida. Telas: 11 (6 Phase 3 + 5 Phase 4). Design skill: aioson-play-os-ui reuso parcial confirmado (tokens+primitivos herdados; OS-shell layer NAO usado: dock/taskbar/traffic-lights/multi-window). 9 componentes novos especificados (ShellLayout/Sidebar/Topbar/UserMenu/LocaleSwitcher/ThemeToggle/AppStatusCard-signature/WizardProgressIndicator/EnvFormGenerator/DnsValidationFeedback/LiveLogPane). Direction: Precision & Density + Light default + Dark toggle. Light mode usado via data-theme do skill (sem modificacao). Anti-generic tests do produto: AppStatusCard integra process+URL+cert em 1 componente. Empty states + responsive + a11y + motion documentados.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
