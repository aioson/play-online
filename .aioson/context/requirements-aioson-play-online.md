---
feature: aioson-play-online
phase_scope: [1, 2]
phase_slug: [runtime-core, caddy-proxy]
generated_by: analyst
generated_at: 2026-05-21
last_extended_at: 2026-05-22
last_extended_phase: 2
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
- `.aioson/plans/aioson-play-online/plan-caddy-proxy.md` — Phase 2 detalhada
- `.aioson/plans/aioson-play-online/harness-contract.json` — 15 binary criteria pro @validator
- `.aioson/context/sheldon-enrichment-aioson-play-online.md` — gaps analysis + path B decision
- `.aioson/briefings/aioson-play-online/briefings.md` — briefing fonte
- `.aioson/docs/integrations/port-management.md` — lógica conceitual a portar pra Node
- `.aioson/docs/integrations/platform-architecture.md` § 3.1 — boot de app instalado (flow desktop a replicar conceitualmente)

---

# Phase 2 (`caddy-proxy`) — Extension — 2026-05-22

> Esta seção estende o documento original (Phase 1) com requirements de Phase 2 (`caddy-proxy`). Phase 1 acima permanece **canônica** — não foi alterada. Dependências cross-fase: Phase 2 depende de Phase 1 (runtime-core); Phase 3 (panel-ui-core) consome o contrato HTTP `/proxy` exposto aqui. Esta rodada do `@analyst` foi acionada após Phase 1 receber QA-approval (slice 13, 2026-05-22).

## Feature summary (Phase 2)

`caddy-proxy` adiciona Caddy v2 como **reverse proxy single-source-of-truth** ao Play Online. Toda comunicação HTTP pública entra pelo Caddy, é roteada via **Caddy admin API** (decisão pré-fechada — elimina race condition dos Caddyfile fragments) pro port interno do app (alocado por Phase 1). HTTPS automático via Let's Encrypt; HTTP-01 default; DNS-01 opt-in pra wildcard cert e domínios atrás de Cloudflare proxy. Quando emissão de cert falha, vhost continua HTTP-only e uma `CertJob` async tenta de novo com retry exponencial até 24h (decisão pré-fechada — install nunca aborta por causa de TLS).

## New entities and fields (Phase 2)

### `app_domains`

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment |
| `app_id` | BIGINT | não | FK → `apps(id)` ON DELETE CASCADE |
| `hostname` | VARCHAR(253) | não | **UNIQUE** entre rows com `removed_at IS NULL`; FQDN válido (RFC 1035) regex `^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$` (lowercase) |
| `scheme` | ENUM | não | `https`, `http` — `https` default; `http` apenas em fallback explícito |
| `caddy_route_id` | VARCHAR(64) | sim | ID retornado pela Caddy admin API ao criar a route; null antes do bind ou depois do unbind |
| `cert_status` | ENUM | não | `pending` (default), `issued`, `failed`, `http-only-fallback`, `removed` |
| `cert_issuer` | VARCHAR(64) | sim | `lets-encrypt`, `lets-encrypt-staging`, `internal-ca` (futuro) |
| `cert_challenge` | ENUM | sim | `http-01`, `dns-01` — null antes de tentativa |
| `last_renew_at` | TIMESTAMPTZ | sim | UTC; atualizado quando Caddy renova (poll via admin API `/config/apps/tls/certificates`) |
| `expires_at` | TIMESTAMPTZ | sim | UTC; do cert emitido — usado pra alerts no painel |
| `bound_at` | TIMESTAMPTZ | não | UTC; quando a route foi criada |
| `removed_at` | TIMESTAMPTZ | sim | UTC; soft-remove preserva histórico (AC-CP-05); row aparece como `cert_status=removed` |
| `updated_at` | TIMESTAMPTZ | não | UTC; auto-update |

### `cert_jobs`

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment |
| `app_id` | BIGINT | sim | FK → `apps(id)` ON DELETE SET NULL (preserva histórico após uninstall) |
| `app_domain_id` | BIGINT | sim | FK → `app_domains(id)` ON DELETE SET NULL |
| `hostname` | VARCHAR(253) | não | snapshot do hostname (preservado mesmo após CASCADE) |
| `status` | ENUM | não | `pending` (default), `running`, `issued`, `failed`, `abandoned` |
| `challenge` | ENUM | não | `http-01`, `dns-01` |
| `attempts` | INT | não | default 0; incremento a cada tentativa |
| `max_attempts` | INT | não | default 6 (1min, 5min, 30min, 1h, 6h, 24h por BR-CP-04) |
| `last_attempt_at` | TIMESTAMPTZ | sim | UTC |
| `next_retry_at` | TIMESTAMPTZ | sim | UTC; calculado por backoff |
| `last_error` | TEXT | sim | stderr da última tentativa, truncado em 4KB |
| `created_at` | TIMESTAMPTZ | não | UTC |
| `updated_at` | TIMESTAMPTZ | não | UTC; auto-update |

## Changes to existing entities (Phase 2)

### `apps` — 1 row gains a relation
Sem novos campos no model `apps`. Apenas relação inversa nova:
- `App` → `AppDomain[]` 1:N (CASCADE on delete)
- `App` → `CertJob[]` 1:N (SET NULL on delete — preserva histórico)

### `install_audit_log` — enum `action` expandido
Novos valores adicionados ao enum `AuditAction`:
- `domain_bind` — emitido por `proxy.bind(slug, hostname)`
- `domain_unbind` — emitido por `proxy.unbind(slug)`
- `cert_issued` — Caddy emitiu cert pra hostname
- `cert_failed` — tentativa falhou (CertJob registra detalhes)
- `cert_renewed` — Caddy renovou cert automaticamente
- `cert_abandoned` — 24h sem sucesso, jobs marcado `abandoned`

> **Migration impact:** MariaDB requer `ALTER TABLE ... MODIFY column action ENUM(...)` adicionando 6 valores; Postgres requer `ALTER TYPE AuditAction ADD VALUE ...` × 6 (cada um em transação separada por design Postgres). Cross-DB CI matrix deve rodar 2x igual Phase 1 (BR-RC-13).

## Relationships (Phase 2 delta)

```
apps
  ├─ (Phase 1) 1:N app_ports          (CASCADE)
  ├─ (Phase 1) 1:1 app_runtimes       (CASCADE)
  ├─ (Phase 1) 1:N install_audit_log  (SET NULL)
  ├─ (Phase 2) 1:N app_domains        (CASCADE)   ← novo
  └─ (Phase 2) 1:N cert_jobs          (SET NULL)  ← novo

app_domains
  └─ (Phase 2) 1:N cert_jobs          (SET NULL — via app_domain_id)
```

**Cardinalidade:**
- `apps → app_domains`: 1 app → 1 ou N domains. v1 modela 1:N (apex+www futuro) mas painel/wizard v1 só expõe 1 hostname por app (Phase 4). UNIQUE constraint é `(hostname) WHERE removed_at IS NULL`.
- `apps → cert_jobs`: 1 app → muitas jobs (1 por tentativa de emissão; cert renewal não cria job, é Caddy-native).

## Migration order (Phase 2)

6. `app_domains` (FK → apps)
7. `cert_jobs` (FK → apps, FK → app_domains)
8. `install_audit_log` — `ALTER` action enum (6 valores novos)

**Indexes obrigatórios:**
- `app_domains`:
  - **Partial UNIQUE** `(hostname) WHERE removed_at IS NULL` (MariaDB: `UNIQUE INDEX` em coluna virtual ou via trigger; Postgres: `CREATE UNIQUE INDEX ... WHERE removed_at IS NULL`)
  - `INDEX(app_id)`
  - `INDEX(cert_status)` (pra alertas painel)
  - `INDEX(expires_at)` (pra alertas de cert próximo do vencimento)
- `cert_jobs`:
  - `INDEX(status, next_retry_at)` (queue worker: `WHERE status='pending' AND next_retry_at <= NOW()`)
  - `INDEX(app_id)`
  - `INDEX(app_domain_id)`
  - `INDEX(created_at DESC)`

## Business rules (Phase 2)

### BR-CP-01 — Caddy admin API bind 127.0.0.1:2019
Admin API NUNCA exposta externamente. Bind explícito `127.0.0.1:2019` no Caddyfile mínimo gerado pelo install.sh. Tentativa de conexão externa nega no nível TCP (não Caddy-side). Confiança equivalente ao socket PM2 — quem tem SSH no VPS tem ambos.

### BR-CP-02 — Hostname UNIQUE por VPS (entre routes ativas)
1 hostname → 1 route → 1 app. Tentativa de `proxy.bind(slug_B, hostname_já_usado)` falha com erro claro: `"Hostname '<host>' já está mapeado pra app '<slug_A>'. Desfaça o bind anterior primeiro ou escolha outro hostname."`. UNIQUE constraint enforced no DB via partial index (rows com `removed_at IS NULL`). Reuso pós-unbind é imediato (sem cooldown — alinhado com BR-RC-08 de port).

### BR-CP-03 — HTTPS fail NUNCA aborta install (pre-made #5)
Sequência de `proxy.bind(slug, hostname)`:
1. Cria route Caddy → port interno
2. Solicita cert (HTTP-01 padrão; DNS-01 se credenciais configuradas e hostname casa apex configurado)
3. **Espera ≤ 90s** pra cert emitir
4. Cert emitido → `cert_status='issued'`, scheme=https, audit `cert_issued`
5. **Falhou em 90s** → `cert_status='http-only-fallback'`, scheme=http, route HTTP-only criada e funcional, audit `cert_failed`, `CertJob` enfileirada com `attempts=0`, `next_retry_at=now()+1min`

Install do app NÃO aborta por causa de TLS. Owner vê warning no painel + log; pode rerodar cert via UI quando DNS propagar.

### BR-CP-04 — Retry exponencial de cert (máximo 24h)
`CertJob` retry schedule: **1min, 5min, 30min, 1h, 6h, 24h** (6 tentativas total = `max_attempts=6`). Após 24h sem sucesso (job acumula > 6 tentativas) → `status='abandoned'`, audit `cert_abandoned`, owner notificado via painel pra reagendar manualmente (botão "tentar novamente" reseta `attempts=0` e re-enfileira).

Worker da queue:
- Polling SQL: `SELECT * FROM cert_jobs WHERE status='pending' AND next_retry_at <= NOW() ORDER BY next_retry_at ASC LIMIT 1`
- Marca `status='running'` antes de tentar (row-level lock pra evitar double-execute em multi-worker — single-worker v1 mas defensivo)
- Sucesso → `status='issued'`, atualiza `AppDomain.cert_status='issued'` + `expires_at` + audit `cert_issued`
- Falha → incrementa `attempts`, recalcula `next_retry_at` via tabela acima, `status='pending'` de novo
- Após `attempts >= max_attempts` → `status='abandoned'` + audit `cert_abandoned`

### BR-CP-05 — Soft remove em unbind (preserva histórico)
`proxy.unbind(slug)`:
1. DELETE route via Caddy admin → cleared upstream
2. UPDATE `app_domains` SET `removed_at=NOW()`, `cert_status='removed'`, `caddy_route_id=NULL`
3. Audit `domain_unbind`
4. CertJob ativa pra esse domain → `status='abandoned'` (worker honra)
5. Revoke cert no Let's Encrypt = best-effort (pode falhar; não bloqueia unbind)

Rows ficam pra histórico forensics — retention futura (não v1).

### BR-CP-06 — Security headers default em todos vhosts HTTPS
Aplicados via Caddy global config:
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (HSTS — AC-CP-06)
- `X-Frame-Options: SAMEORIGIN`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`

**Opt-out por app:** flag `manifest.disable_hsts: true` (apenas HSTS — outros 3 são sempre on). Esse campo entra em Phase 5 (manifest evolution); no v1 Phase 2 default é "always on, sem opt-out" — ajusta quando Phase 5 entrega flag.

### BR-CP-07 — DNS-01 opt-in
- Default: HTTP-01 (port 80 outbound + DNS A apontando pro VPS)
- Opt-in: owner configura credentials DNS provider via `.env` do Play Online (env vars `CADDY_DNS_PROVIDER=cloudflare`, `CADDY_DNS_API_TOKEN=...`); Phase 3 (painel) expõe form Settings pra editar — mas storage canonical é `.env`
- DNS-01 ativo + hostname casa apex configurado → tenta wildcard cert (`*.cliente.com`); HTTP-01 fallback se DNS-01 falhar
- Matriz inicial v1 (AC-CP-09): **Cloudflare** (primário), **Route53** (AWS), **Hetzner DNS**. Outros providers via Caddy plugins documentados — exigem custom xcaddy build no operator-side

### BR-CP-08 — Cert auto-renewal via Caddy nativo
Caddy renova certs automaticamente quando ≤ 30 dias do vencimento. Play Online **polla** Caddy admin API `/config/apps/tls/certificates` a cada 6h pra detectar renewals e atualiza `app_domains.last_renew_at` + `expires_at`. Emite audit `cert_renewed` na mudança. Sem job/cron customizado — só polling.

### BR-CP-09 — Conflito de porta 80/443 (AC-CP-13)
Detectado pelo `install.sh` durante setup do Caddy. Pre-check via `ss -tlnp | grep -E ':(80|443)\s'`. Se ocupado:
- Mostra processo responsável (apache2, nginx, etc.)
- Aborta install com mensagem: `"Porta {80|443} já em uso pelo processo '<pname>'. Pare antes (systemctl stop <pname>) ou re-rode com --caddy-port-http=<N> --caddy-port-https=<M> pra usar portas alternativas."`
- v1: install ABORTA. Não escolhe porta alternativa automaticamente (operator decide consciente).

### BR-CP-10 — Race condition no bind/unbind concorrente
Caddy admin API serializa requests internally. Vários `bind()` concorrentes do Play Online não corrompem config — Caddy resolve. Defensivo no nosso lado: file-lock por hostname (`/var/lock/play-online-caddy.lock`) durante a sequência `route create → audit log` pra evitar 2 binds simultaneos do mesmo hostname (UNIQUE constraint catch + erro claro pra owner). Para hostnames diferentes, sem lock — paralelismo nativo do Caddy.

### BR-CP-11 — Audit retention 90d aplicada (BR-RC-09 extension)
Novos audit actions (`domain_bind/unbind`, `cert_*`) seguem mesmo retention rolling 90d do Phase 1. Cron job já existente em `audit/retention-cron.ts` cobre — sem mudança de implementação.

### BR-CP-12 — `xcaddy` custom build com plugins DNS (AC-CP-10)
v1: Play Online distribui binário Caddy **pré-buildado** como artefato GitHub Release (incluí plugins DNS Cloudflare + Route53 + Hetzner). Install.sh baixa binário oficial pré-buildado em vez de instalar Caddy via apt. Operadores que querem outros DNS providers rodam `xcaddy build` localmente e substituem o binário (documentado).

## Edge cases (Phase 2)

- **Hostname duplicado em outro app** — segundo `bind` rejeitado por UNIQUE partial index; mensagem clara (BR-CP-02); audit `domain_bind` com `result=fail`
- **DNS não propagou ainda** — HTTP-01 falha; CertJob enfileirada; vhost HTTP-only ativo; owner espera DNS e reroda manualmente OU aguarda retry automático
- **Cloudflare proxy ativo (laranja)** — HTTP-01 não funciona porque Cloudflare termina TLS; owner DEVE configurar DNS-01 (Cloudflare token) ou desligar proxy (cinza)
- **Let's Encrypt rate limit** (50 certs/semana por domain registrável) — CertJob captura erro `429 rateLimited` em `last_error`; status=`failed`; owner alertado; abandono se rate limit não destrava em 24h
- **Cert expira durante VPS offline** — Caddy renova no boot quando volta; polling detecta + atualiza `last_renew_at` + audit
- **Apex domain sem subdomain** — funciona normal (cert pro apex via HTTP-01); apenas wildcard cert exige DNS-01
- **IPv6-only VPS** — fora de escopo v1 (HTTP-01 exige IPv4 pra Let's Encrypt); documentar
- **Caddy admin API offline** durante bind (Caddy daemon down) — bind falha imediatamente com erro técnico; rollback no Play Online é a tentativa de novo; sem rollback de estado intermediário (route não foi criada)
- **Hostname com caractere inválido** — Zod schema valida no input do `proxy.bind()`; FQDN regex rejeita IDN punycode (out-of-scope v1) e uppercase
- **DNS-01 com token expirado** — Caddy plugin retorna erro auth; CertJob captura; owner notificado pra atualizar `.env`
- **Caddy crash mid-renewal** — Caddy reinicia via systemd; estado em disco preserva certs; polling do Play Online re-sincroniza na próxima ciclo de 6h

## Out of scope para Phase 2

- **UI de configuração de domínio** → Phase 3 (painel) consome o contrato `/proxy/*` exposto aqui
- **Wizard de DNS validation** → Phase 4 (instalação de app)
- **DNS providers além de Cloudflare/Route53/Hetzner v1** → owner rodar xcaddy custom é o caminho
- **Multi-domain por app** (apex + www + custom) — schema permite 1:N mas painel v1 expõe só 1 hostname; backend permite N pra futura UI sem migration
- **Soft delete retention** — rows `removed_at` ficam pra histórico forever v1
- **Cert revocation por compliance/breach** — operação manual via `certbot revoke` v1
- **Wildcard com Sub-Sans** (1 cert múltiplos subdomains) — Caddy faz automático quando DNS-01 + wildcard; documentar mas sem UI explícita
- **HSTS preload submission** — owner decide manual no `hstspreload.org`
- **Origem extra** (Cloudflare Argo Tunnel, Tailscale Funnel, etc.) — apenas Caddy direto v1
- **Multi-tenant routes** (mesma URL serve apps diferentes por header/path) — fora de escopo (single-tenant per VPS)

## Dependências externas (Phase 2)

| Dependência | Versão | Uso | Crítica? |
|---|---|---|---|
| Caddy | v2.7+ | Reverse proxy + cert TLS | sim |
| `xcaddy` | latest | Custom build com DNS plugins | sim (operator-side) |
| Caddy plugin `caddy-dns/cloudflare` | latest | DNS-01 challenge Cloudflare | sim (DNS-01) |
| Caddy plugin `caddy-dns/route53` | latest | DNS-01 challenge Route53 | sim (DNS-01) |
| Caddy plugin `caddy-dns/hetzner` | latest | DNS-01 challenge Hetzner | sim (DNS-01) |
| Let's Encrypt ACME | — | Cert authority (prod + staging) | sim |
| `node-fetch` ou Node 22 `fetch` global | built-in | HTTP client pra Caddy admin API | sim |

> **Sem `BullMQ` no v1.** Worker simples polling SQL (BR-CP-04) — alinhado com decisão runtime-core de evitar deps extras (`node-cron` rejeitado em Phase 1 slice 5 por mesmo motivo). Architect pode reverter se justificar.

## Notes for @architect (próximo agente)

3 decisões técnicas pendentes (deferidas pelo plano de Phase 2):

1. **Pacote retry queue**: standalone (`@aioson/play-cert-jobs`) ou embedded em `apps/core/src/cert-jobs/`? Sugestão @analyst: embedded v1 (alinhado com decisão "pacote `@aioson/play-core` embedded" do Phase 1).
2. **DNS provider matrix expansion v1.x**: 3 providers iniciais suficientes ou ampliar? Critério sugerido: top 5 do mercado VPS Brasil/EUA. Hostinger DNS é candidato Phase 7 (homologation flow).
3. **Caddy admin API polling vs webhook**: polling 6h é simples mas detecção tardia. Alternativa: Caddy `events` API (v2.7+) pra cert lifecycle. Architect decide trade-off.

Também:
- **Concorrência multi-worker**: v1 single-worker assumido pra CertJob queue (BR-CP-04). Migração pra multi-worker futura requer só remover assumption (row-level lock já implementado).
- **TLS cert storage path**: Caddy default `/var/lib/caddy/.local/share/caddy/`. Owner pode querer custom path. v1: usar default; documentar.

## Notes for @dev (depois do @architect)

- **Path canônico Caddy**: binário em `/usr/local/bin/caddy` (install.sh baixa pré-buildado), config in-memory via admin API (NÃO Caddyfile em disco), state em `/var/lib/caddy/`
- **Admin API base URL**: `http://127.0.0.1:2019` — usar `fetch` nativo do Node 22, sem deps extras
- **Cliente Node em `apps/core/src/caddy/`**: módulos `client.ts` (admin API wrapper), `routes.ts` (bind/unbind/status), `cert-jobs/` (worker + scheduler), `headers.ts` (security headers config)
- **CertJob worker**: rodar como parte do mesmo processo Fastify (cron-style — não fork). Polling SQL a cada 30s default. Use `app_runtimes.last_seen` style mas pra cert_jobs (futuro)
- **Audit log expansion**: enum migration em `apps/core/prisma/schema.prisma` + 2 migration files (mysql + postgresql) seguindo o padrão Phase 1 (codegen via `gen-postgres-schema.mjs`)

## Notes for @qa (Phase 2)

- **Smoke crítico:** bind hostname controlado real → cert Let's Encrypt staging emitido em ≤ 90s; `cert_status='issued'` no DB; `curl https://...` retorna 2xx
- **Fallback test:** simular falha de cert (bloqueio outbound 80 ou DNS errado) → `cert_status='http-only-fallback'`; route HTTP funcional; `CertJob` enfileirada; quando obstáculo removido + retry automático → cert emitido + status migra
- **Race test:** 10 binds simultâneos de hostnames diferentes → todas routes ativas, sem perda (AC-CP-12)
- **Conflict test:** apache2 rodando antes do install → `install.sh` aborta com mensagem clara contendo nome do processo
- **DNS-01 test:** Cloudflare token configurado → wildcard cert emitido pra `*.<apex>`; HTTP-01 fallback se DNS-01 falhar
- **Renewal test:** mock cert expira em ≤ 30d → Caddy renova automaticamente → polling do Play Online detecta + audit `cert_renewed`
- **Security headers test:** `curl -I https://...` retorna HSTS + XFO + XCTO + Referrer-Policy
- **Unbind soft test:** `proxy.unbind(slug)` → row preserved com `removed_at` e `cert_status='removed'`; hostname imediatamente reusável

## Cross-references (Phase 2)

- `.aioson/plans/aioson-play-online/plan-caddy-proxy.md` — Phase 2 detalhada (AC-CP-01..14)
- `.aioson/plans/aioson-play-online/manifest.md` § Pre-made decisions #2, #5 (Caddy admin API + HTTPS fallback async)
- `.aioson/briefings/aioson-play-online/briefings.md` Risk 3 (Caddy reload race) + Risk 4 (TLS cost)
- Caddy admin API docs: https://caddyserver.com/docs/api
- Let's Encrypt rate limits: https://letsencrypt.org/docs/rate-limits/

## Harness contract C3 + C4 (Phase 2 binary criteria)

`harness-contract.json` já lista C3 (`Caddy admin API bind + cert TLS automático`) e C4 (`Fallback HTTPS fail → HTTP-only com retry async`) como `pending_phase_2`. Esta especificação fornece os campos e regras necessários pra esses testes existirem. @architect e @dev devem mapear ACs Phase 2 → tests E2E correspondentes durante implementação.
