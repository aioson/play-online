# Features

Rows only — written by `aioson feature:register` and `aioson feature:close`. Notes and decisions belong in the feature folder (`.aioson/context/features/{slug}/`), never here.

10 in progress · 3 paused · 5 done

## In progress

| slug | status | started | completed |
|------|--------|---------|-----------|
| play-online-refoundation | in_progress | 2026-09-01 | — |
| project-deploy-channel | qa_failed | 2026-09-02 | 2026-09-03 |
| painel-peles | in_progress | 2026-09-03 | — |
| auth-servico-embarcado | in_progress | 2026-09-04 | — |
| gateway-ia-central | in_progress | 2026-09-10 | — |
| play-vivo | in_progress | 2026-10-01 | — |
| bancos-gerenciados | in_progress | 2026-10-12 | — |
| canal-repositorio | in_progress | 2026-11-07 | — |
| play-desktop-vps-bridge | in_progress | 2026-11-29 | — |
| vps-github-deploy-vps | in_progress | 2026-12-03 | — |

## Paused

| slug | status | started | completed |
|------|--------|---------|-----------|
| aioson-play-online | paused | 2026-05-21 | — |
| app-auth-embedded | paused | 2026-05-22 | — |
| dokploy-inspired-paas | paused | 2026-06-03 | — |

## Done

| slug | status | started | completed |
|------|--------|---------|-----------|
| vps-app-databases | done | 2026-12-01 | 2026-12-04 |
| banco-do-app | done | 2026-09-11 | 2026-10-01 |
| licenca-por-workspace | done | 2026-09-08 | 2026-09-09 |
| play-online-cloud | done | 2026-09-07 | 2026-09-08 |
| panel-login-config | done | 2026-09-07 | 2026-09-07 |

## Legacy notes

Run `aioson feature:tidy .` to move these notes to their feature folders.

> Esta feature é o **projeto inteiro** (umbrella). Phases são sub-features dentro:
> Phase 1 `runtime-core`, Phase 2 `caddy-proxy`, ..., Phase 7 `hostinger-homologation`.
>
> Quando uma phase entregar, marcar progresso em `.aioson/plans/aioson-play-online/manifest.md`
> (status da phase) e atualizar `spec-aioson-play-online.md`.
>
> **`app-auth-embedded`**: refinamento da Phase 4 (`install-wizard`) — adiciona detecção
> de `auth.embedded` no manifest e ativação automática do modo standalone do
> `@aioson/auth-sdk@1.0`. Depende de `jetstream-sdk-onda-1` (repo aioson-auth).
