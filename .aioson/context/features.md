# Features

| slug | status | started | completed |
|------|--------|---------|-----------|
| aioson-play-online | paused | 2026-05-21 | — |
| app-auth-embedded | paused | 2026-05-22 | — |
| dokploy-inspired-paas | paused | 2026-06-03 | — |
| play-online-refoundation | in_progress | 2026-09-01 | — |
| project-deploy-channel | qa_failed | 2026-09-02 | 2026-09-03 |
| painel-peles | in_progress | 2026-09-03 | — |
| auth-servico-embarcado | in_progress | 2026-09-04 | — |
| panel-login-config | done | 2026-09-07 | 2026-09-07 |
| play-online-cloud | done | 2026-09-07 | 2026-09-08 |

> Esta feature é o **projeto inteiro** (umbrella). Phases são sub-features dentro:
> Phase 1 `runtime-core`, Phase 2 `caddy-proxy`, ..., Phase 7 `hostinger-homologation`.
>
> Quando uma phase entregar, marcar progresso em `.aioson/plans/aioson-play-online/manifest.md`
> (status da phase) e atualizar `spec-aioson-play-online.md`.
>
> **`app-auth-embedded`**: refinamento da Phase 4 (`install-wizard`) — adiciona detecção
> de `auth.embedded` no manifest e ativação automática do modo standalone do
> `@aioson/auth-sdk@1.0`. Depende de `jetstream-sdk-onda-1` (repo aioson-auth).
