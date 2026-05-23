---
phase: 1
slug: runtime-core
status: qa_approved
qa_approved_at: 2026-05-22
parallelizable_with: [5]
---

# Phase 1 — `runtime-core`

## Scope

Reescrita em Node das peças que hoje são Rust no Play desktop. Entrega: CLI standalone capaz de instalar, rodar e gerenciar apps via PM2 em um VPS Linux, sem UI ainda. Esta fase é o **fundamento** — todas as outras dependem do contrato HTTP exposto aqui.

**Inclui:**
- `PortAllocator-Node` (file-locked, faixa apps 3300+)
- PM2 wrapper (start/stop/restart/uninstall + logs + status + crash policy)
- Schema interno via Prisma (MariaDB default + Postgres alternativa)
- CLI `play-online <cmd>` operável via SSH
- API HTTP interna (`/api/internal/*`) consumida pelo painel (Phase 3) e wizard (Phase 4)

**Não inclui:**
- Reverse proxy / Caddy → Phase 2
- UI web → Phase 3
- Wizard → Phase 4

## Entities (novas)

| Entity | Propósito | Campos críticos |
|---|---|---|
| `Installation` | Singleton da configuração do Play Online no VPS | `aioson_play_id` (UUID, gerado no FirstRun, compat com desktop), `owner_user_id` (referência aioson.com), `vps_hostname`, `installed_at`, `version` |
| `App` | 1 row por app instalado | `slug`, `version`, `install_dir`, `manifest_snapshot` (JSON), `installed_at`, `last_started_at`, `status: idle\|installing\|running\|error\|uninstalling` |
| `AppPort` | 1 row por processo do app (split-stack tem múltiplos) | `app_id`, `process_name` (default `"default"` ou nome do `manifest.processes`), `port`, `kind: marketplace\|draft\|service`, `bound_at` |
| `AppRuntime` | Estado live do PM2 process | `app_id`, `pm2_process_id`, `last_seen`, `restart_count_60s`, `crash_state: ok\|crash_loop\|stopped` |
| `InstallAuditLog` | Trail de ações | `app_id?` (null pra ações no Play Online em si), `action: install\|uninstall\|start\|stop\|update\|env_change`, `actor_user_id`, `result: success\|partial\|fail`, `error_message?`, `timestamp` |

## User flows cobertos (do PRD)

- Flow 2 (instalação Play Online via script) — backend de tudo
- Flow 3 steps 7-9 (clone/build/start app) — `play-online install` CLI
- Flow 5 (update app) — `play-online update <slug>` CLI
- Flow 1 (Hostinger 1-click) — script é o mesmo, Hostinger só dispara

## Acceptance criteria (binários, harness-ready)

- **AC-RC-01:** `PortAllocator.allocate(pool="apps")` retorna porta livre na faixa 3300+; pré-condicionada por `TcpListener::bind` (bind-test); persiste em `AppPort`.
- **AC-RC-02:** 5 chamadas concorrentes ao allocator (via 5 processos paralelos) retornam 5 portas DIFERENTES — file-lock funciona; teste E2E em CI.
- **AC-RC-03:** `Installation` row é criada no primeiro boot com `aioson_play_id` UUID v7 (consistente com formato desktop).
- **AC-RC-04:** PM2 wrapper `apps.start(slug)` retorna sucesso quando app responde HTTP/TCP na porta alocada em ≤ 30s; timeout → marca `error` + audit log.
- **AC-RC-05:** PM2 wrapper detecta crash loop: se app reinicia ≥ 5 vezes em 60s, marca `AppRuntime.crash_state = crash_loop` + para tentativas + audit log com último stderr.
- **AC-RC-06:** Resource limit default aplicado via `pm2 start --max-memory-restart 512M`; override por app lido do `.env` (`AIOSON_PM2_MAX_MEMORY=...`).
- **AC-RC-07:** Logs persistidos em `/opt/aioson/play-online/logs/<slug>/{stdout,stderr}.log` com `pm2-logrotate` configurado (retain 7 days, 100MB/file, compress).
- **AC-RC-08:** CLI `play-online install <tarball-path-or-marketplace-slug>` executa lifecycle: download (se slug) → checksum verify → extract → `npm ci` → `npm run build` (skip se script ausente) → `npx prisma migrate deploy` (skip se schema ausente) → grava `.env` (input via flags ou arquivo) → `apps.start(slug)`. Cada step gera audit log.
- **AC-RC-09:** CLI `play-online uninstall <slug>` executa: PM2 stop + remove `install_dir` + libera porta (cleanup `AppPort`) + audit log. Sem opção de "soft uninstall" — uninstall é destrutivo (DB do app também).
- **AC-RC-10:** Prisma schema do Play Online com migrations idempotentes; CI testa em MariaDB 10.11 e Postgres 15.
- **AC-RC-11:** API HTTP interna `/api/internal/apps` (GET) retorna lista; `/api/internal/apps/<slug>` (GET/POST/DELETE) per-app actions. Bind 127.0.0.1:5181 (porta diferente do ProductBridge desktop pra evitar confusão).
- **AC-RC-12:** Auth da API interna: shared secret rotacionável (32 bytes random no install). Painel (Phase 3) carrega secret do `.env`; sem painel = `curl` direto ao localhost com header `X-Internal-Auth`.
- **AC-RC-13:** Apps que NÃO têm script `build` no `package.json` saltam o build silenciosamente (não falha).
- **AC-RC-14:** Apps que requerem Node version específica (campo `engines.node` no `package.json`) são logged com warning se version atual diverge — não bloqueia (decisão de owner).
- **AC-RC-15:** `play-online resurrect` (CLI) restora todos apps após VPS reboot via `pm2 resurrect`; chamado por systemd unit no boot.

## Implementation sequence

1. Prisma schema + migrations (MariaDB + Postgres CI)
2. PortAllocator-Node (port-management.md §3 como referência)
3. PM2 wrapper + log handling + crash policy
4. CLI scaffolding (`oclif` ou `cac`)
5. Lifecycle commands (install, uninstall, start, stop, update)
6. API HTTP interna (Express ou Fastify)
7. systemd unit pra boot resurrection
8. Smoke: instalar app trivial (`aioson-atendimento` skeleton) end-to-end

## External dependencies

- Node 22 LTS
- PM2 5+ com plugin `pm2-logrotate`
- MariaDB 10.11+ ou Postgres 15+
- Prisma 5+
- npm packages: `proper-lockfile` (file-lock), `oclif` (CLI), `express`/`fastify` (API interna)
- systemd (Linux init)

## Notes for @architect

- Decisão a fechar: **pacote npm standalone `@aioson/play-core`** vs **embedded no repo `aioson-play-online`**. Standalone permite outros runtimes (Caprover plugin? Coolify integration?) compartilhar a lógica. Embedded é mais rápido pro MVP.
- Sugestão: começa embedded; extrai pra pacote em v2 quando boundary estiver estabilizada.
- ProductBridge equivalente (`/api/registry`, `/api/mcp/execute`) — decidir se Play Online v1 expõe ou se apps fazem direto. Recomendado: expor `/api/registry` (apps que descobrem outros apps) + DEIXAR FORA `/api/mcp/execute` (Global Connectors v2 pra VPS).

## Notes for @dev

- Reusar lógica conceitual de `src-tauri/src/port_allocator.rs` — pools, cursor, bind-check. NÃO copiar Rust; reimplementar em TS.
- File-lock: usar `proper-lockfile` (npm) sobre arquivo `/var/lock/play-online-port-allocator.lock`.
- PM2 ecosystem files gerados dinamicamente em `/opt/aioson/play-online/ecosystem/<slug>.config.js` (cada app tem o seu).
- Audit log: pode ser tabela DB OU rotated JSON file — preferência: DB pra queryability.
- Resource limit override no `.env` é convenção: prefixo `AIOSON_PM2_*` reservado.

## Notes for @qa

- **Smoke:** alocar 100 portas em loop, verificar 0 colisões via `ss -tlnp`.
- **Stress:** 10 installs concorrentes (5 marketplace + 5 dev-link simulados) — todos completam ou falham limpos (sem orphan state).
- **Recovery:** VPS reboot simulado → `pm2 resurrect` traz todos apps de volta com mesmas portas.
- **Crash policy:** app rigged pra crashar a cada start → após 5 restarts em 60s marca `crash_loop`, para tentar.
- **Resource limit:** app que aloca 800MB de memory é reiniciado pelo PM2.
- **Logs:** rotacionam após 100MB; arquivo antigo comprimido.
- **DB compat:** suite roda em MariaDB E Postgres, mesmas migrations.

## Reference sources (phase-specific)

- `.aioson/docs/integrations/port-management.md` — lógica de pools e bind-check a portar
- `.aioson/docs/integrations/platform-architecture.md` §3.1 (boot de app instalado) — flow a replicar
- PM2 docs: https://pm2.keymetrics.io/docs/usage/process-management/
- `pm2-logrotate`: https://github.com/keymetrics/pm2-logrotate
