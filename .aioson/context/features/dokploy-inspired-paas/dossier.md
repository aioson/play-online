---
feature_slug: dokploy-inspired-paas
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-06-03T18:46:14.247Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-06-03T18:46:14.247Z
---
## Why

O Play Online atual resolve bem o caso "publicar apps AIOSON como sites", mas não resolve a dor maior do dono de VPS que quer operar vários projetos próprios ou de clientes sem configurar Docker, banco, proxy, SSL, webhooks e backups por SSH. Quando o usuário compara com Dokploy, Coolify ou Railway, a lacuna percebida é clara: o Play Online ainda parece um instalador de apps AIOSON, não uma plataforma de deploy no VPS.

## What

_(preencher manualmente — PRD não encontrado ou sem seção de Escopo)_

## Code Map

```yaml
files:
- path: apps/core/src/docker
  role: integration
  coupling_risk: high
  added_by: architect
  added_at: 2026-06-03T19:10:47.140Z
- path: apps/core/src/deploy-queue
  role: core-module
  coupling_risk: high
  added_by: architect
  added_at: 2026-06-03T19:10:47.176Z
- path: apps/core/src/domains
  role: integration
  coupling_risk: high
  added_by: architect
  added_at: 2026-06-03T19:10:47.197Z
- path: apps/panel/components/features/paas
  role: core-module
  coupling_risk: medium
  added_by: architect
  added_at: 2026-06-03T19:10:47.237Z
- path: packages/shared/src/paas
  role: schema
  coupling_risk: medium
  added_by: architect
  added_at: 2026-06-03T19:10:47.245Z
- path: apps/core/src/databases
  role: core-module
  coupling_risk: high
  added_by: architect
  added_at: 2026-06-03T19:10:47.278Z
- path: apps/panel/app/(panel)/projects/page.tsx
  role: io-layer
  coupling_risk: low
  added_by: dev
  added_at: 2026-07-03T04:36:11.417Z
- path: apps/panel/lib/paas-actions.ts
  role: io-layer
  coupling_risk: low
  added_by: dev
  added_at: 2026-07-03T04:36:12.531Z
- path: apps/panel/lib/paas-data.ts
  role: io-layer
  coupling_risk: low
  added_by: dev
  added_at: 2026-07-03T04:36:13.774Z
modules: []
patterns: []
```

## Rules & Design-Docs aplicáveis

- [.aioson/design-docs/componentization.md](.aioson/design-docs/componentization.md) — Feature spans runtime, deploy, database, proxy and UI modules

- [.aioson/rules/security-baseline.md](.aioson/rules/security-baseline.md) — Docker, secrets, webhooks, database and backup surfaces are security-sensitive

## Research Index

```yaml
researchs:
- slug: dokploy
  verdict: has-alternatives
  agent_who_added: sheldon
  why_relevant: Fonte principal para gaps, priorização e roadmap Dokploy-inspired PaaS
  added_at: 2026-06-03T18:57:23.402Z
  summary_path: researchs/dokploy/summary.md
```

## Agent Trail

_(vazio — populado a partir da Phase 2)_

<!-- sha256:168a4ce9ed142c3d707563fabbf4c29e45652c6cfd9409a157805e28d0617639 -->
**2026-06-03T18:46:14.783Z** | @product | _What_

MVP: PaaS hibrida AIOSON-first com Docker coexistente, Project/Environment/Service, deploy Git auto-detectado, bancos gerenciados, internal networking, dominio/SSL, webhook, fila e logs. Constraints: preservar PM2/Caddy para apps AIOSON; sem paridade completa com Dokploy.

<!-- sha256:6411f3013ee9e2630905c45f7f8eac2c71ceae46beaa3b08d09ed76502d0bd37 -->
**2026-06-03T18:57:23.899Z** | @sheldon | _Agent Trail_

Sizing: 24. Decision: Path B external phased plan. Plan: .aioson/plans/dokploy-inspired-paas/manifest.md. Harness: URGENT draft with 15 binary criteria + 1 advisory.

<!-- sha256:a74cac78fc980ccc751dc224b784f438a08440f2e90468071e223408ac7d1455 -->
**2026-06-03T19:04:34.913Z** | @analyst | _Agent Trail_

Requirements mapped. Edge cases documented. Pending items for architecture: Docker posture, proxy strategy, build system, database set, backup gate, terminal ownership.

<!-- sha256:d34c53e09777bc60cdd133da4a43481d853cc81fd8df9cac39409a80ad5503f5 -->
**2026-06-03T19:11:02.171Z** | @architect | _Agent Trail_

Arquitetura definida: Docker opt-in, Caddy proxy único, Nixpacks-first, Dockerfile fallback, Postgres + MariaDB/MySQL, deploy queue serializada, backups manuais e terminal web deferred.

<!-- sha256:295c1eaae571371de0a832fa78fa357561e9c710bdd6be5f4f5b2849f5af41f1 -->
**2026-06-03T19:16:17.313Z** | @pm | _Agent Trail_

Plano refinado. Stories: 7 phases. Prioridade: MEDIUM Gate C.

<!-- sha256:835d81668e9e58728eb377e4d425d54ec50fb27a07188a19e6d006564c01639d -->
**2026-06-03T19:28:40.750Z** | @orchestrator | _Agent Trail_

Orchestration started. Lanes: 3. Gate C: approved. Strategy: foundation-first; lane-1 runtime foundation, lane-2 service taxonomy, lane-3 deploy/database/domain/ops after dependencies.

<!-- sha256:2841db55cd9d8c296bcc2aa886b02990d332a1fab5865ac801fb66f2a44c8424 -->
**2026-06-03T19:53:08.331Z** | @discovery-design-doc | _Agent Trail_

Discovery & design doc: readiness generated for lane-1 runtime foundation and lane-2 service taxonomy. Readiness: ready_with_warnings. Next: @dev.

<!-- sha256:5a93af175b104e176819252c45aa464bd59592a0f5c4118c091479abef8036c9 -->
**2026-06-03T20:33:29.193Z** | @dev | _Agent Trail_

Slice: lane-1 Docker runtime foundation and lane-2 Project/Environment/Service foundation implemented. Verification: core test/build/typecheck passed; shared build passed. Concern: live MySQL/Postgres migration application pending; workspace typecheck still blocked by unrelated apps/portal errors. Next: verify provider migrations, then lane-3.

<!-- sha256:8e541a1e31ca57cf9f2a0e639dbc6f632a7a5d38780e491cc81d35775cde1ad5 -->
**2026-06-03T20:36:11.557Z** | @validator | _Agent Trail_

Validator verdict: overall_score=0, ready_for_done_gate=false. Failures: C4-C15 pending lane-3 implementation.

**2026-06-03T20:50:00.000Z** | @dev | _Agent Trail_

Slice: lane-3 generic Git backend persistence started. Added GitHub/generic Git source adapters, auto/dockerfile build plans, deployment queue persistence, deployment logs and protected deployments router. Verification: shared build, core Prisma validate/generate, core typecheck and core test passed. Concern: C4/C5 live fixture deploy still pending; C6-C15 not implemented.

<!-- sha256:2b31fc1ac0338bf25864f9a56b7c7f8922c6abc7cca1692f9deb09745132bef3 -->
**2026-06-17T18:01:01.447Z** | @qa | _Agent Trail_

QA completed. Verdict: FAIL/Gate D blocked. Coverage: 9 covered, 13 partial, 6 missing. Issues: H-01 live fixture evidence missing; H-02 Phase 7 acceptance criteria missing; M-01 certificate vocabulary mismatch; M-02 missing Attack Surface Map; M-03 SF-04 audit actor identity open.

<!-- sha256:61348951dbf33105879c1ed1a5dacf14daf7029d6bd2e29973c71fe67488ffed -->
**2026-06-17T18:52:23.862Z** | @dev | _Agent Trail_

@dev applied Gate D corrections C-01..C-05 with secure-TDD evidence: retryFailed deployment API, redacted database logs API, cleanup dry-run/active-volume protection, Docker resource warnings API, and http_only certificate status vocabulary. Verification passed: shared typecheck/test/build, core typecheck/build, Prisma validate MySQL/Postgres, Prisma generate, and targeted 69 core tests. C-06 live fixtures remain host-blocked; SF-04 and Attack Surface Map remain architect/analyst-owned.

<!-- sha256:e285d2a7b835eea6e62d9dd01e6a13b7c483156f292165f03e8c0315c7e8737f -->
**2026-06-17T18:53:31.418Z** | @dev | _Agent Trail_

Final verification for Gate D corrections: full core suite passed (423 tests, 7 skipped), full shared suite passed (20 tests), and feature sweep returned pending=[] archived=[].

<!-- sha256:0f4592daa34a88ec8be5147f75bf385b629bd223b44bd75d8de0e1afab553f0c -->
**2026-07-03T02:30:52.646Z** | @product | _Agent Trail_

Avaliação completa do projeto: fundação Phases 1-6 qa_approved; dokploy-inspired-paas backend completo mas Gate D blocked aguardando @qa re-verify C-01..C-05; gaps identificados: UI PaaS no painel e site padrão (PRD novo futuro)

<!-- sha256:b3fe54b18e210772f3307e968f40eca598bb89e9b51821b0f77d6a4334a22709 -->
**2026-07-03T02:37:26.747Z** | @qa | _Agent Trail_

QA re-verification 2026-07-02. C-01..C-05 verified fixed (423 core + 20 shared tests pass, fresh run). Gate D still blocked: C-06 live evidence (no Docker on host) + C-07 new (AC-to-test annotations missing, ac:test-audit BLOCKED). SF-04 remains open despite artifact status. Verdict: blocked.

<!-- sha256:3d102edf602cc7a800c5cb3c2e93e36ee6350ced8f68081e1a2aa813bbc3c05a -->
**2026-07-03T02:48:26.933Z** | @dev | _Agent Trail_

C-07 applied 2026-07-02: AC annotations in 10 test files + 2 new tests (AC-dip-023 orphan-route guard, AC-dip-005 backfill contract x6). ac:test-audit 35/36; AC-dip-009 routed to @tester (live fixture matrix). Core 430/shared 20 tests PASS. Next: @qa re-verify.

<!-- sha256:36ffc0077c8723e831c5221d0c8a1727f8a9dcafcea5949ce44528c8bffde50f -->
**2026-07-03T02:48:28.169Z** | @dev | _Agent Trail_

C-07: AC-test annotations + 2 new tests; ac:test-audit 35/36 (AC-dip-009 live-only); 430+20 tests PASS

<!-- sha256:e93ef7f5dacb88542c2ef13dbec43d2a242611fdba505ed904ec6dd068c61642 -->
**2026-07-03T02:49:55.746Z** | @qa | _Agent Trail_

QA re-verify 2026-07-02 (2nd): C-07 VERIFIED FIXED first-hand (ac:test-audit 35/36; AC-dip-023 + AC-dip-005 tests pass; 430+20 tests PASS). Gate D blocked only on C-06 live evidence (incl. AC-dip-009 via @tester). Verdict: blocked (environment-bound only).

<!-- sha256:b5c3ab8f3ede3bb3186231b090b8e8197eca77a7fbecb2e6498c9da461cef1d0 -->
**2026-07-03T02:49:56.399Z** | @qa | _Agent Trail_

Re-verified C-07: fixed. ac:test-audit 35/36. Gate D blocked only on C-06 live evidence

<!-- sha256:9c10d2d890342f8f71e39a502c10ae87ced6b45db19c820da0f5b7e4c5d91bb2 -->
**2026-07-03T03:15:49.155Z** | @architect | _Agent Trail_

SF-04 decidido 2026-07-03: ctx.actor derivado do transporte (x-actor-user via sessao no client central do painel; kind panel/cli/system/webhook server-side). Schemas PaaS dropam actorUserId; mutations PaaS rejeitam sem atribuicao; audit ganha actor_kind/actor_transport. Implementacao: @dev (Docker-free). architecture.md atualizado.

<!-- sha256:20e16c351cf4c8f3fbe69d684bd092756a4408e3f05295583cbc028f58ef16c0 -->
**2026-07-03T03:15:49.926Z** | @architect | _Agent Trail_

SF-04 resolvido: actor provenance por transporte, header de sessao x-actor-user, schemas PaaS sem actorUserId

<!-- sha256:8c0c4a13bdcc3492c756d4e6129a43173ab1376534dc640ec7f2cd90dcd9e539 -->
**2026-07-03T03:45:22.793Z** | @dev | _Agent Trail_

2026-07-03: SF-04 implementado (ctx.actor, x-actor-user, schemas PaaS sem actorUserId, 2 regressoes; 432 testes PASS). Boot API corrigido (server-boot.ts; systemd era no-op). Runtime local real: 13 migrations MySQL aplicadas (2 bugs live corrigidos), painel dev-login end-to-end, portal SSO na 3100. Next: @qa re-verify SF-04.

<!-- sha256:5838a1320126f017a51d13a7ef160690a8ee59a0228265110965cf6e3e0a6b21 -->
**2026-07-03T03:45:23.521Z** | @dev | _Agent Trail_

SF-04 implementado + boot API + runtime local MySQL/painel/portal verificados; 432 testes PASS

<!-- sha256:38f404530f6e33583c554b525c36b38b99a92de76ad432b97cac20cf174e1822 -->
**2026-07-03T04:28:14.791Z** | @qa | _Agent Trail_

QA 2026-07-03: SF-04 re-verificado e FECHADO (regressoes passam, forja descartada, rejeicao sem atribuicao). Gate D agora bloqueado APENAS por C-06 live (Docker host) + Attack Surface Map (@analyst). Commit 88971d7.

<!-- sha256:1a82093ae043c2cf19e5bd916cff5e625de1c05513418acb022c4b92bb8ece3b -->
**2026-07-03T04:28:15.626Z** | @qa | _Agent Trail_

SF-04 fixed e QA-validated; restam C-06 live + ASM

<!-- sha256:24586229c5a9b7810499f5d0915d3b421c0b82a19c20b946354c610c4df2b75f -->
**2026-07-03T04:35:56.115Z** | @dev | _Agent Trail_

Slice: UI PaaS 1/4 (area Projects) — pagina /projects + createProjectAction + nav + i18n + 5 testes; smoke real com projeto demo-loja no MySQL local. Next: Create Service (app GitHub/Git + DB gerenciado).

<!-- sha256:d54fd9539066d6c7c53f4fc1e15c5807186f972f670c554203c6e1af92b79c71 -->
**2026-07-03T04:35:57.961Z** | @dev | _Agent Trail_

UI PaaS slice 1: /projects live com dados reais; 69 testes panel PASS

## Revision Requests

_(vazio — populado a partir da Phase 2)_
do a partir da Phase 2)_
