---
target_prd: ".aioson/context/prd-dokploy-inspired-paas.md"
feature: dokploy-inspired-paas
sheldon_version: "1.0"
created_at: 2026-06-03
status: in_progress
sizing_score: 24
classification: MEDIUM
---

# Plan Manifest — Dokploy-Inspired PaaS

## Overview

Deliver an AIOSON-first hybrid PaaS layer for AIOSON Play Online. Existing PM2/Caddy app publishing must remain intact while Docker becomes the runtime for generic applications, managed databases, and future stack services.

The plan is not Dokploy parity. It is a sequenced expansion focused on the core loop:

`enable Docker runtime → create project/environment/service → create database → deploy generic app from Git → route domain/SSL → auto-deploy on push → operate with logs/status/queue/safety`.

## Phase Table

| Phase | Slug | Goal | Depends on | Status |
|---|---|---|---|---|
| 1 | `docker-runtime-foundation` | Add Docker foundation and runtime contract without breaking PM2/Caddy | none | done_with_concerns |
| 2 | `project-environment-service-model` | Introduce Project → Environment → Service model for apps and databases | Phase 1 | done_with_concerns |
| 3 | `generic-git-app-deploy` | Deploy generic apps from Git using auto-detect build and Docker fallback | Phases 1-2 | in_progress_with_unit_evidence |
| 4 | `managed-databases-networking` | Create managed databases with internal networking and secret handling | Phases 1-2 | in_progress_with_unit_evidence |
| 5 | `proxy-domains-ssl` | Route PM2 and Docker services through a unified domain/SSL contract | Phases 1-4 | in_progress_with_unit_evidence |
| 6 | `deploy-queue-logs-rollback` | Add deploy queue, logs, cancel/rollback posture, and webhook safety | Phases 3-5 | in_progress_with_unit_evidence |
| 7 | `ops-safety-backups-maintenance` | Add operational guardrails: backups, maintenance, resource limits, audit | Phases 4-6 | in_progress_with_unit_evidence |

## Premade Decisions

1. The feature remains **AIOSON-first**: the differentiator is Play Online plus generic deploy capability, not cloning Dokploy.
2. Existing PM2/Caddy publishing for AIOSON apps must remain green through every phase.
3. Docker is the runtime for generic apps and managed databases.
4. Project → Environment → Service is required before broad generic deploy UX.
5. Multi-user/RBAC, multi-server, API/CLI/MCP, cloud billing, GPU and SSO enterprise are out of first delivery scope.
6. `@analyst` must produce requirements and spec skeleton before `@architect` makes runtime/proxy/build decisions.
7. `@architect` owns Caddy-vs-Traefik, Docker posture and build system final decisions.

## Deferred Decisions

| Decision | Owner | Needed by |
|---|---|---|
| Docker install posture: optional/default/feature flag | `@architect` + product owner | Phase 1 |
| Proxy strategy: Caddy adapter vs Traefik for Docker | `@architect` | Phase 5 |
| Build system: Nixpacks, Railpack, both, staged | `@architect` + `@analyst` | Phase 3 |
| First database set: Postgres/MySQL/MariaDB vs Redis too | product owner + `@analyst` | Phase 4 |
| Backup minimum: manual-only vs backup+restore gate | product owner + `@architect` | Phase 7 |
| Terminal web ownership: PaaS vs Play Online Studio shared primitive | product owner + `@architect` | post-MVP or Phase 7 extension |

## Cross-Phase Acceptance Criteria

- C-MAN-01: Existing PM2/Caddy AIOSON app flow remains test-green after each phase.
- C-MAN-02: Every Docker service operation is owner-authenticated and audit logged.
- C-MAN-03: No managed database exposes a public port by default.
- C-MAN-04: Every deploy creates a durable DeployLog or equivalent phase-specific record.
- C-MAN-05: Every destructive operation has a confirmation and rollback/backup posture documented.

## Reference Sources

- `researchs/dokploy/summary.md`
- `researchs/dokploy/docs/01-dokploy-complete-analysis.md`
- `researchs/dokploy/docs/02-aioson-current-state.md`
- `researchs/dokploy/docs/03-gap-analysis.md`
- `researchs/dokploy/docs/04-implementation-roadmap.md`
- `researchs/dokploy/docs/05-gaps-adicionais.md`
- `researchs/dokploy/docs/06-analise-video-fonte.md`
- `.aioson/context/prd-dokploy-inspired-paas.md`
