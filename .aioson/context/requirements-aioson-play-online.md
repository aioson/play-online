---
feature: aioson-play-online
phase_scope: 1
phase_slug: runtime-core
generated_by: analyst
generated_at: 2026-05-21
classification: MEDIUM
score: 6
plan_path: .aioson/plans/aioson-play-online/
prd_source: prd-aioson-play-online.md
briefing_source: aioson-play-online
---

# Requirements — AIOSON Play Online (Phase 1: runtime-core)

> **Escopo desta versão:** apenas Phase 1 (`runtime-core`) do plano fasado. Phases 2-7 entram em rodadas futuras do @analyst (uma por fase quando entrar em implementação) e estendem este arquivo. Esta scoping decision foi tomada pelo sheldon enrichment via `plan_path` frontmatter.

## Feature summary

`runtime-core` é o **fundamento** do AIOSON Play Online: reescrita em Node das peças de processo (PortAllocator, PM2 wrapper, schema DB interno, CLI lifecycle) que hoje são Rust no Play desktop. Entrega valor isolado — CLI standalone capaz de instalar, rodar e gerenciar apps via PM2 em um VPS Linux, sem UI ainda. Todas as outras fases dependem do contrato HTTP exposto aqui (`/api/internal/*`).

Dependência cross-fase: Phase 5 (`manifest-evolution`) pode rodar em paralelo — entrega contrato de manifest novo que Phase 1 consome via parser.

## Classification result

Score do feature inteiro (`aioson-play-online`):
- **User types: 2** — Dono do VPS (owner), Dono do app (developer), Operador, Visitante público = 4 = `2 pts`
- **External integrations: 2** — PM2, Caddy, Let's Encrypt, aioson.com, Hostinger, MariaDB/MySQL/Postgres, Prisma, Node/npm = 8+ = `2 pts`
- **Business rule complexity: 2** — complex (manifest validation cross-field, port allocation, crash loop, embedded auth, multi-phase compat) = `2 pts`

**Total: 6 → MEDIUM**

## New entities and fields (Phase 1)

### `installations` (singleton — exatamente 1 row em produção)

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment; constraint `CHECK (id = 1)` no Postgres ou unique on constant column no MariaDB |
| `aioson_play_id` | UUID | não | UUID v7 gerado no FirstRun; permanente; compat formato desktop |
| `owner_user_id` | VARCHAR(64) | não | ID do usuário no aioson.com (mesmo formato do desktop) |
| `owner_email` | VARCHAR(320) | não | email do owner cached pra UI sem chamar aioson.com toda vez |
| `vps_hostname` | VARCHAR(255) | não | hostname pelo qual o painel é acessível (`play.cliente.com` ou IP-fallback) |
| `version` | VARCHAR(32) | não | versão do Play Online instalada (SemVer) |
| `installed_at` | TIMESTAMPTZ | não | UTC; immutable após criação |
| `updated_at` | TIMESTAMPTZ | não | UTC; auto-update |

### `apps`

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment |
| `slug` | VARCHAR(64) | não | **UNIQUE**; kebab-case (regex `^[a-z][a-z0-9-]{1,62}[a-z0-9]$`) |
| `version` | VARCHAR(32) | não | SemVer do manifest no momento da instalação |
| `manifest_schema_version` | VARCHAR(8) | não | `"1.0"` ou `"2.0"`; lido do manifest do app |
| `install_dir` | VARCHAR(512) | não | path absoluto: `/opt/aioson/play-online/apps/<slug>` |
| `manifest_snapshot` | JSON | não | snapshot completo do `manifest.json` no momento do install |
| `status` | ENUM | não | `installing` (default), `running`, `stopped`, `error`, `uninstalling` |
| `installed_at` | TIMESTAMPTZ | não | UTC; immutable |
| `last_started_at` | TIMESTAMPTZ | sim | UTC; atualiza a cada `pm2 start` |
| `updated_at` | TIMESTAMPTZ | não | UTC; auto-update |

### `app_ports` (split-stack apps têm múltiplas rows; v1 single-process geralmente 1)

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment |
| `app_id` | BIGINT | não | FK → `apps(id)` ON DELETE CASCADE |
| `process_name` | VARCHAR(64) | não | default `"default"` (single-process); ou nome de `manifest.processes` (split-stack: `"frontend"`, `"backend"`) |
| `port` | INT | não | range válido 3300–49151; **UNIQUE** entre rows ativas |
| `kind` | ENUM | não | apenas `marketplace` no v1 (reservado pra futuro: `bridge`, `service`) |
| `bound_at` | TIMESTAMPTZ | não | UTC; quando porta foi alocada |

### `app_runtimes` (estado live do processo via PM2)

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment |
| `app_id` | BIGINT | não | FK → `apps(id)` ON DELETE CASCADE |
| `pm2_process_id` | VARCHAR(64) | sim | PM2 internal id (string); null se PM2 não iniciado ainda |
| `last_seen` | TIMESTAMPTZ | sim | UTC; última heartbeat do PM2 |
| `restart_count_60s` | INT | não | default 0; janela rolling de 60s |
| `crash_state` | ENUM | não | `ok` (default), `crash_loop`, `stopped` |
| `last_crash_error` | TEXT | sim | último stderr capturado quando crash_state mudou |
| `updated_at` | TIMESTAMPTZ | não | UTC; auto-update |

### `install_audit_log`

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment |
| `app_id` | BIGINT | sim | FK → `apps(id)` ON DELETE SET NULL; null após hard delete do app (preserva log) |
| `app_slug` | VARCHAR(64) | não | snapshot denormalizado do slug — preservado mesmo após app ser deletada |
| `action` | ENUM | não | `install`, `uninstall`, `start`, `stop`, `restart`, `update`, `env_change`, `status_change`, `crash_loop_triggered` |
| `actor_user_id` | VARCHAR(64) | não | owner que disparou a ação (sempre = `installations.owner_user_id` no v1 — single owner) |
| `result` | ENUM | não | `success`, `partial`, `fail` |
| `error_message` | TEXT | sim | preenchido quando `result != success` |
| `metadata` | JSON | sim | contexto extra: porta alocada, versão instalada, env keys mudadas (sem valores), etc. |
| `timestamp` | TIMESTAMPTZ | não | UTC |

## Changes to existing entities

Nenhuma. `aioson-play-online` é projeto novo (repo separado). As entidades do Play desktop em `discovery.md` deste repo NÃO são modificadas e NÃO são referenciadas em runtime — só conceitualmente (formato `aioson_play_id` UUID v7 mantido pra compat de identidade entre instalações).

## Relationships

```
installations  (singleton, sem FK out)

apps
  ├─ 1:N app_ports         (ON DELETE CASCADE)
  ├─ 1:1 app_runtimes      (ON DELETE CASCADE)
  └─ 1:N install_audit_log (ON DELETE SET NULL — preserva audit)
```

**Cardinalidade:**
- `apps → app_ports`: 1 app → 1 ou N ports (1 pra single-process, N pra split-stack)
- `apps → app_runtimes`: 1 app → exatamente 1 runtime (1:1 strict, mesmo durante installing)
- `apps → install_audit_log`: 1 app → muitas entries (forever durante 90d retention)

## Migration order (Prisma)

1. `installations`
2. `apps`
3. `app_ports` (FK → apps)
4. `app_runtimes` (FK → apps)
5. `install_audit_log` (FK → apps, nullable)

**Indexes obrigatórios:**
- `installations`: nenhum extra (singleton)
- `apps`: `UNIQUE(slug)`, `INDEX(status)`, `INDEX(updated_at DESC)`
- `app_ports`: `UNIQUE(app_id, process_name)`, `UNIQUE(port)` (entre rows ativas), `INDEX(kind)`
- `app_runtimes`: `UNIQUE(app_id)`, `INDEX(crash_state)` (pra alertas)
- `install_audit_log`: `INDEX(app_id)`, `INDEX(timestamp DESC)`, `INDEX(action, timestamp DESC)` (queries comuns: "últimos installs", "todos eventos de app X"), `INDEX(app_slug, timestamp DESC)` (pra recuperar histórico após hard delete)

## Business rules

### BR-RC-01 — Singleton installation
Tabela `installations` aceita exatamente 1 row em produção. Tentativa de inserir segunda row falha com erro (CHECK constraint ou unique constant column). Criada na primeira chamada bem-sucedida ao `/api/app-auth/token` do aioson.com no FirstRun.

### BR-RC-02 — Slug uniqueness
`apps.slug` é UNIQUE. 1 slug = 1 deploy por VPS. Tentativa de instalar slug já existente retorna erro claro: `"App '<slug>' já está instalado neste VPS. Desinstale primeiro ou escolha outro slug."`. Multi-instance do mesmo app é fora de escopo v1.

### BR-RC-03 — App status state machine
Transições válidas:
```
(initial) → installing
installing → running | error | uninstalling
running → stopped | error | uninstalling
stopped → running | error | uninstalling
error → installing (retry) | uninstalling
uninstalling → (hard deleted; row removida)
```
Transição inválida loga warning + rejeita atualização.

### BR-RC-04 — Hard delete no uninstall
`uninstalling` → hard delete da row `apps`. CASCADE remove `app_ports` e `app_runtimes` da mesma app. `install_audit_log` rows são preservadas com `app_id = NULL` e `app_slug` mantido como snapshot pra forensics.

### BR-RC-05 — Crash loop detection
Quando `app_runtimes.restart_count_60s >= 5` em uma janela rolling de 60s:
1. Atualizar `crash_state = 'crash_loop'`
2. Capturar último stderr em `last_crash_error`
3. PM2 wrapper para tentativas de restart
4. Inserir row em `install_audit_log` com `action = 'crash_loop_triggered'`, `result = 'fail'`
5. Status do app vai pra `error`

### BR-RC-06 — Resource limit default
Todo app inicia com `pm2 start --max-memory-restart 512M`. Override por app via env var `AIOSON_PM2_MAX_MEMORY=<value>` no `.env` do app — lida pelo PM2 wrapper no spawn.

### BR-RC-07 — Port allocation rules
- Pool: 3300–3499 (200 portas) pro `kind = 'marketplace'` no v1
- File-lock em `/var/lock/play-online-port-allocator.lock` garante atomicidade entre processos concorrentes
- Bind-test (`TcpListener` no port escolhido) antes de aceitar e gravar em `app_ports`
- Cursor avança a cada alocação dentro da mesma sessão
- Bind-test fail → tentar próxima do cursor

### BR-RC-08 — Port release imediato pós-uninstall
Hard delete de `apps` → CASCADE remove `app_ports` → porta volta pro pool. Próximo install pode pegar a mesma porta imediatamente (sem cooldown). Conflitos de cache DNS/cookies do cliente são responsabilidade do navegador, não do servidor.

### BR-RC-09 — Audit log retention 90 dias rolling
Job interno do Play Online (cron diário às 03:00 UTC) executa:
```sql
DELETE FROM install_audit_log WHERE timestamp < NOW() - INTERVAL '90 days'
```
Sem opção configurável no v1. Owner que quer mais histórico usa export manual via API interna antes do job rodar.

### BR-RC-10 — Timestamps sempre em UTC
DB usa `TIMESTAMPTZ` no Postgres ou `DATETIME` armazenado como UTC no MariaDB. UI faz tradução pra timezone do owner. Nenhum código backend lê `NOW()` em timezone local — sempre UTC explícito.

### BR-RC-11 — `aioson_play_id` UUID v7 permanente
Gerado **uma única vez** no FirstRun via `crypto.randomUUID()` (Node 19+ suporta v4) + ajuste pra v7 timestamp-prefixed (lib `uuid` v9+). Persistido em `installations.aioson_play_id`. Permanente — mesmo reinstall do Play Online preserva via backup do DB; reset exige confirmação destrutiva explícita.

### BR-RC-12 — Node engine warning não-bloqueante
Apps com `package.json` field `engines.node` divergente do Node instalado no VPS:
- Loga warning no stdout durante install
- Insere row em `install_audit_log` com `action = 'install'`, `result = 'partial'`, `metadata.engine_mismatch: true`
- Não bloqueia install (owner decide)

### BR-RC-13 — Migration idempotente cross-DB
Prisma migrations geradas no codebase devem rodar sem erro em **MariaDB 10.11+ E Postgres 15+**. CI bloqueia merge se migration quebrar em qualquer um dos dois. Diferenças sintáticas (JSON vs JSONB, ENUM diff) tratadas via raw SQL guard quando necessário.

### BR-RC-14 — CLI lifecycle é transacional best-effort
`play-online install <fonte>` executa em ordem:
1. Validate manifest (parser strict; rejeita malformed)
2. Allocate port (BR-RC-07)
3. Create `apps` row com status `installing`
4. Create `app_runtimes` row com `crash_state = ok`
5. Download/extract tarball
6. `npm ci` (se `package.json` existe)
7. `npm run build` (skip se script ausente)
8. `npx prisma migrate deploy` (skip se schema ausente)
9. Grava `.env`
10. PM2 start
11. Update `apps.status = running` se PM2 healthcheck passou em 30s
12. Audit log success

Falha em qualquer step 5-11 → rollback: PM2 stop → remove `install_dir` → CASCADE delete `apps` → audit log com `result = partial`, step específico marcado em `metadata`.

### BR-RC-15 — API interna `/api/internal/*` autenticada por shared secret
- Bind 127.0.0.1:5181 (porta diferente do ProductBridge desktop)
- Header `X-Internal-Auth: <32-byte-random-base64>` obrigatório
- Secret gerado no install do Play Online + persistido em `/opt/aioson/play-online/.env`
- Rotação manual via CLI: `play-online rotate-secret` — invalida sessions anteriores do painel

## Edge cases

- **Multiple installs concorrentes do mesmo slug** — segundo bloqueia com violação UNIQUE; CLI retorna erro claro; audit log do segundo registra `action = 'install'`, `result = 'fail'`.
- **Install bombing após porta alocada mas antes de PM2 start** — orphan `app_ports` detectado e limpo pelo audit job diário (cron); painel UI mostra `error` no card; owner pode forçar uninstall.
- **VPS reboot enquanto app em `installing`** — `pm2 resurrect` no boot não revive (app não estava com PM2 stable yet); status fica `error`; owner refaz install via CLI ou painel (UI Phase 3).
- **DB connection lost durante write de audit log** — fail silently no audit (não bloqueia operação principal); erro reportado via stderr do PM2 logs do Play Online.
- **Migration Prisma falha em MariaDB mas funciona em Postgres** — bloqueia upgrade do Play Online; release notes mandatórias documentando diff; CI bloqueia merge se diff aparece.
- **Postgres com `?schema=...` (multi-schema)** — suportado mas com warning no log; migrations idempotência menos garantida; recomendação default é schema `public`.
- **Disk full no install** — PM2 spawn falha; cleanup parcial via rollback (BR-RC-14); audit log `result = fail` com `metadata.disk_full: true`.
- **App com `package.json` corrompido** — `npm ci` falha; rollback executa; audit log captura stderr completo (truncated em 4KB).
- **`pm2 resurrect` no boot encontra apps com `status = installing` (estado intermediário)** — atualiza pra `status = error`; audit log registra `action = 'status_change'` com `metadata.boot_reconciliation: true`.
- **Owner reset destrutivo** (futuro, fora v1) — CLI `play-online reset` exige `--confirm` + senha. Trunca todas as tabelas; perde `aioson_play_id` permanente. Apenas pra debug/test.

## Out of scope para Phase 1 (não estes requirements)

- **Caddy reverse proxy + cert TLS** → Phase 2 (requirements futuros)
- **UI web do painel admin** → Phase 3 (requirements futuros)
- **Wizard de instalação visual** → Phase 4 (requirements futuros)
- **Manifest evolution (campos `targets`, `vps_partial`, etc.)** → Phase 5 (entra em paralelo; requirements futuros)
- **SDK `@aioson/auth-sdk` modo embedded** → Phase 6 (requirements futuros)
- **Hostinger 1-click homologation** → Phase 7 (spike paralelo)
- **Multi-instance do mesmo slug** → futuro (fora do v1)
- **Soft delete + restore de apps** → futuro
- **Audit log retention configurável** → futuro (default 90d fixo no v1)
- **API interna externa** (path multi-host) — `/api/internal/*` é apenas 127.0.0.1 v1
- **Auto-update do Play Online** — owner reinstala via script v1 manualmente

## Dependências externas (Phase 1)

| Dependência | Versão | Uso | Crítica? |
|---|---|---|---|
| Node | 22 LTS | runtime principal | sim |
| PM2 | 5+ | process manager | sim |
| `pm2-logrotate` | latest | log rotation built-in | sim |
| MariaDB | 10.11+ | DB default | sim (ou alternativa Postgres) |
| Postgres | 15+ | DB alternativa | sim (CI testa em ambos) |
| Prisma | 5+ | ORM + migrations | sim |
| `proper-lockfile` | npm | file-lock pra PortAllocator | sim |
| `oclif` ou `cac` | npm | CLI scaffolding | sim |
| Express ou Fastify | latest | API interna `/api/internal/*` | sim |
| `uuid` | v9+ | UUID v7 generator | sim |
| systemd | OS-level | boot resurrection | sim (Linux) |

## Notes for @architect (próximo agente)

1. **Decisão de pacote boundary** (deferida no manifest sheldon): `@aioson/play-core` npm package standalone vs embedded no repo. Pesa: standalone facilita reuso futuro (outras integrações), embedded é mais rápido pra v1. **Sugestão @analyst:** começar embedded; extrair em v2 quando boundary estabilizada e demanda concreta aparecer.
2. **Schema Prisma cross-DB** — usar `provider = "mysql"` ou `provider = "postgresql"` via env? Prisma suporta multi-provider mas migrations divergem; geralmente exige 2 conjuntos de migrations. Investigar `prisma-multi-tenant` ou usar SQL raw em casos divergentes.
3. **API interna serialization** — protobuf, JSON simples, ou tRPC? Painel (Phase 3) é Next.js TS; usar tRPC daria type-safety end-to-end. Trade-off: lock-in.
4. **PM2 process_id encoding** — string ou int? PM2 docs dizem `pm_id` é int internal, mas `name` é string. Use ambos em runtime, persiste o que faz sentido pra reconciliação.
5. **`pm2 resurrect` startup hook** — qual systemd unit ordering? Need to wait DB up.

## Notes for @qa

- **Smoke validável**: alocar 100 portas em loop em 5 processos paralelos → 500 portas únicas; nenhuma colisão em `netstat`/`ss`.
- **Cross-DB**: full suite roda em MariaDB E Postgres; CI marca falha se diferge.
- **Crash policy**: app rigged → após 5 restarts em 60s, `crash_state = crash_loop`, PM2 para.
- **Resource limit**: app aloca 800MB → PM2 reinicia.
- **Audit log**: cada lifecycle operation cria row; retention job remove entries > 90d.
- **Boot resurrection**: VPS reboot → `pm2 resurrect` traz apps; entries `status = installing` no boot são reconciliadas pra `error`.
- **Hard delete**: uninstall remove app + cascades; audit entries preservados com `app_id = NULL` e `app_slug` mantido.

## Referências cruzadas

- `.aioson/context/prd-aioson-play-online.md` — PRD fonte (MEDIUM)
- `.aioson/plans/aioson-play-online/manifest.md` — overview fasado + decisões pre-made
- `.aioson/plans/aioson-play-online/plan-runtime-core.md` — Phase 1 detalhada
- `.aioson/plans/aioson-play-online/harness-contract.json` — 15 binary criteria pro @validator
- `.aioson/context/sheldon-enrichment-aioson-play-online.md` — gaps analysis + path B decision
- `.aioson/briefings/aioson-play-online/briefings.md` — briefing fonte
- `.aioson/docs/integrations/port-management.md` — lógica conceitual a portar pra Node
- `.aioson/docs/integrations/platform-architecture.md` § 3.1 — boot de app instalado (flow desktop a replicar conceitualmente)
