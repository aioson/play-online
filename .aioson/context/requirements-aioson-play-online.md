---
feature: aioson-play-online
phase_scope: [1, 2, 3, 4, 5]
phase_slug: [runtime-core, caddy-proxy, panel-ui-core, install-wizard, manifest-evolution]
generated_by: analyst
generated_at: 2026-05-21
last_extended_at: 2026-05-25
last_extended_phase: 5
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

# Phase 3 (`panel-ui-core`) — Extension — 2026-05-23

> Esta seção estende o documento original (Phase 1 + Phase 2 acima) com requirements de Phase 3 (`panel-ui-core`). Phases 1 + 2 permanecem **canônicas** — não foram alteradas. Dependências cross-fase: Phase 3 depende de Phase 1 (consome `/api/internal/*` tRPC) e referencia Phase 2 contracts (proxy/certs routers) quando relevante. Esta rodada do `@analyst` foi acionada após Phase 2 receber QA-approval (slice 26, 2026-05-23).

## Feature summary (Phase 3)

Painel admin web Next.js 15 (App Router) com FirstRun + Bearer aioson.com auth + dashboard de apps + per-app actions + logs view + edit `.env`. Phase 3 entrega o **CORE** UX-side; install wizard fica para Phase 4 (depende de Caddy estável da Phase 2). 15 ACs binárias (AC-PUC-01..15) listadas em `plan-panel-ui-core.md`.

## New entities and fields (Phase 3)

### `owner_sessions`

Persiste sessões authenticadas do owner — uma row por login no painel. Bearer aioson.com é cifrado **at rest** (AES-256-GCM) com chave derivada de `INTERNAL_API_SECRET` + nonce per session.

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment |
| `session_id` | VARCHAR(64) | não | **UNIQUE**; identifier no cookie httpOnly Secure SameSite=Lax (base64url 32 bytes) |
| `owner_user_id` | VARCHAR(64) | não | ID do usuário no aioson.com (deve casar com `installations.owner_user_id` — singleton guard BR-PUC-02) |
| `bearer_encrypted` | TEXT | não | Bearer aioson.com cifrado AES-256-GCM (base64); decifrado server-side a cada request via key derivation HKDF(INTERNAL_API_SECRET, iv) |
| `bearer_iv` | VARCHAR(32) | não | nonce AES-GCM (12 bytes = 16 chars base64) — random per session |
| `bearer_auth_tag` | VARCHAR(32) | não | GCM authentication tag (16 bytes = 24 chars base64) |
| `expires_at` | TIMESTAMPTZ | não | UTC; copiado do `exp` claim do Bearer aioson.com — usado pra session expiry server-side antes de chamar aioson.com |
| `last_seen` | TIMESTAMPTZ | sim | UTC; última request recebida nesta sessão (atualizado throttled — ver BR-PUC-08) |
| `revoked_at` | TIMESTAMPTZ | sim | UTC; soft-delete via logout. Row ainda existe pra audit history (mesmo padrão de `app_domains.removed_at`) |
| `user_agent` | VARCHAR(255) | sim | UA do cliente (debug/audit; truncado a 255) |
| `ip_address` | VARCHAR(45) | sim | IPv4/IPv6 do cliente no login inicial (audit only — sessions NÃO são bound to IP pois operadores trocam de rede) |
| `created_at` | TIMESTAMPTZ | não | UTC; default CURRENT_TIMESTAMP |
| `updated_at` | TIMESTAMPTZ | não | UTC; auto-update |

## Changes to existing entities (Phase 3)

### `installations` — sem novos campos

`Installation` singleton (Phase 1) já tem `owner_user_id`, `owner_email`, `aioson_play_id`. Phase 3 reuses sem mudança.

### `install_audit_log` — enum `action` expandido (5 novos valores)

Novos valores adicionados ao enum `AuditAction`:
- `panel_first_run` — Installation criada via FirstRun no painel
- `panel_login` — sessão criada com sucesso
- `panel_login_rejected` — login rejeitado (OwnershipRejection ou Bearer invalid)
- `panel_logout` — session revoked manualmente
- `panel_session_expired` — session revoked automaticamente por expiry/cleanup

> **Migration impact:** MariaDB requer `ALTER TABLE install_audit_log MODIFY action ENUM(...)` adicionando 5 valores; Postgres requer `ALTER TYPE "AuditAction" ADD VALUE ...` × 5 (cada um em statement separado). Cross-DB CI matrix continua igual Phase 1 + 2 (BR-RC-13).

## Relationships (Phase 3 delta)

```
installations (singleton, Phase 1)
  └─ (Phase 3) 1:N owner_sessions  (implícito via owner_user_id match — sem FK explícito porque installations é singleton; constraint enforced em app layer)

owner_sessions
  └─ (sem FK direto a outras tabelas; identidade vem de aioson.com cached)
```

**Cardinalidade:**
- `installations → owner_sessions`: 1 installation → N sessions histórica (uma por login bem-sucedido). Active sessions filtradas via `revoked_at IS NULL AND expires_at > NOW()`. Tipicamente 1-3 active simultâneas (multi-tab/multi-device same owner).

## Migration order (Phase 3)

9. `owner_sessions` (sem FK; constraint owner_user_id match enforced em app layer)
10. `install_audit_log` — `ALTER` action enum (5 valores novos)

**Indexes obrigatórios:**
- `owner_sessions`:
  - `UNIQUE INDEX (session_id)` — lookup primário a cada request
  - `INDEX (owner_user_id)` — query "find active sessions by owner"
  - `INDEX (expires_at)` — cleanup cron job filter
  - **Partial INDEX** `(revoked_at)` WHERE `revoked_at IS NOT NULL` (Postgres native; MariaDB via generated column + plain index — padrão app_domains da Phase 2)

## Business rules (Phase 3)

### BR-PUC-01 — FirstRun cria Installation singleton

A primeira chamada bem-sucedida a `aioson.com /api/app-auth/token` no painel **cria** a `Installation` row com:
- `aioson_play_id` UUID v7 gerado server-side
- `owner_user_id` + `owner_email` copiados do Bearer payload
- `vps_hostname` = `os.hostname()`
- `installed_at` / `updated_at` = NOW

Tentativa de criar **segunda** Installation row é rejeitada (PK = 1 hardcoded + UNIQUE constraint). Race condition entre 2 FirstRuns concorrentes resolve via SQL constraint catch + segundo retorna erro "another owner just claimed this installation".

### BR-PUC-02 — OwnershipRejection cross-owner

Tentar logar com `owner_user_id` ≠ `installations.owner_user_id` mostra página `OwnershipRejection`:
- Layout espelho do Play desktop (consistência visual brand)
- Mensagem clara: "Este Play Online já foi reivindicado por outro owner ({email_partial}). Cada VPS é single-tenant. Contacte o owner registrado ou reinstale o Play Online com `--reset` (destrói dados)."
- Audit `panel_login_rejected` com `metadata.reason='ownership_mismatch'`
- Cookie NÃO setado; sessão NÃO criada no DB

### BR-PUC-03 — Bearer encryption at rest (AES-256-GCM)

Bearer aioson.com **nunca** é gravado em plaintext no DB:
- Key derivation: HKDF-SHA256(`INTERNAL_API_SECRET`, salt=`bearer_iv`, info="aioson-play-online/owner-session") → 32-byte AES key
- Cipher: AES-256-GCM
- IV: 12 bytes random per session (`bearer_iv` campo)
- Auth tag: 16 bytes (`bearer_auth_tag` campo)
- Ciphertext: `bearer_encrypted` campo (base64)

Decryption server-side a cada request que chama aioson.com (logout, refresh, marketplace queries). DB dump não vaza Bearer (atacante precisaria também do `INTERNAL_API_SECRET` em `.env` mode 0600).

### BR-PUC-04 — Session expiry + transparent re-login

`owner_sessions.expires_at` copia o `exp` claim do Bearer aioson.com no login. Server-side check ANTES de cada request a aioson.com — se expirado, marca `revoked_at=NOW()`, audit `panel_session_expired`, cliente recebe 401.

Frontend handler global de 401:
1. Captura 401 em qualquer Server Action / fetch
2. Preserva URL atual em `?next=<encoded>` query param
3. Redireciona pra `/login?next=...`
4. Após re-login bem-sucedido, restaura URL via `next` param
5. Se aioson.com inacessível durante re-login → modal degradado (BR-PUC-05)

### BR-PUC-05 — Modo degradado aioson.com offline

**Definição "offline":** `aioson.com /api/app-auth/token` retorna status 5xx OU timeout > 30s OU connection refused.

Comportamento:
- **Owner já logado** (session válida non-revoked, expires_at no futuro): **continua navegando dashboard normalmente**. Bearer cached é usado pra autenticar requests à API interna; aioson.com não é consultado per-request (Phase 3 não tem cross-call obrigatória além de login/refresh).
- **Owner tentando login**: `/login` mostra mensagem "aioson.com indisponível — tente novamente em alguns minutos". Form de login disabled. Banner persistente até reconexão.
- **Owner com session expirando**: handler 401 detecta aioson.com offline → modal "Sua sessão está expirando. Tentamos renovar mas aioson.com está fora. Reconnect em N seconds." Auto-retry com exponential backoff (1m, 5m, 15m).

Circuit breaker em `lib/aioson-com-client.ts` (Phase 3 architecture): após 3 falhas consecutivas, abre por 60s; durante open, requests retornam imediato `{ ok: false, reason: 'aioson_com_unavailable' }`.

### BR-PUC-06 — Logout

`POST /api/logout` (Server Action):
1. Lookup `owner_sessions` por `session_id` do cookie
2. `UPDATE owner_sessions SET revoked_at=NOW() WHERE id=...`
3. Clear cookie via `Set-Cookie: ${cookieName}=; Max-Age=0`
4. Audit `panel_logout`
5. Redirect 302 → `/login`

`Installation` row **NÃO** é destruída — owner pode logar de novo no mesmo Installation. Pra destroy Installation precisa `play-online reset` (CLI, fora-de-escopo Phase 3).

### BR-PUC-07 — Per-app actions exigem sessão válida

Toda Server Action ou Route Handler que executa per-app action (start, stop, restart, view logs, edit env, uninstall) faz auth gate em ordem:
1. Read `session_id` do cookie
2. Lookup `owner_sessions` WHERE `session_id=? AND revoked_at IS NULL AND expires_at > NOW()`
3. Se null → 401 (handler global redirect /login)
4. Se ok → forward request com `X-Internal-Auth` header pra API interna (Phase 1 tRPC)

API interna NÃO precisa duplicar a session check — shared secret é suficiente (loopback 127.0.0.1).

### BR-PUC-08 — Session cleanup retention

Cron diário 03:00 UTC (mesmo cron de `RetentionCron` Phase 1) limpa sessões obsoletas:
- `DELETE FROM owner_sessions WHERE revoked_at < NOW() - INTERVAL 90 DAY` (revoked > 90 dias)
- `DELETE FROM owner_sessions WHERE expires_at < NOW() - INTERVAL 30 DAY` (expired > 30 dias, mesmo sem revoke explícito)

`last_seen` é atualizado **throttled** — só após > 60s desde último update da row (evita write storm em alta-frequência de polling).

### BR-PUC-09 — Multi-tab / multi-device

Cookie é browser-scoped, então cada device/browser gera seu próprio `session_id`. Multi-tab mesmo browser compartilha cookie → mesmo session_id → mesma row no DB. Revoke em uma tab afeta todas (próximo request 401).

Multi-device: cada device tem seu próprio `owner_sessions` row. Owner pode ter N sessions simultâneas. Logout em um device não revoga os outros (gerenciamento via `play-online sessions list` CLI fica fora-de-escopo Phase 3).

### BR-PUC-10 — Internal API não-exposta

Painel chama `/api/internal/*` (Phase 1 tRPC em 127.0.0.1:5181) via:
- **Server Components** (RSC) → fetch direto loopback
- **Server Actions** → mesma coisa
- **Client Components** → **NUNCA** direto; sempre via Server Action

CORS strict: API interna verifica `Origin` header e rejeita se diferente do hostname Caddy serve. `X-Internal-Auth` header com `INTERNAL_API_SECRET` é mandatório.

### BR-PUC-11 — i18n pt-BR + en

- pt-BR é default (B2B Brasil-first per PRD § Visual identity)
- en é segundo locale obrigatório (paridade desktop)
- Locale switcher no header (user menu)
- Persistência: cookie `aioson_locale` + localStorage backup
- Routing: Next.js i18n routing OU `react-i18next` (decisão @architect)
- Keys: replica estrutura `src/i18n/messages/{locale}.json` do Play desktop (paridade key-by-key)

### BR-PUC-12 — Theme light default + dark toggle

- Light default (PRD § Visual identity — derivada do skill `aioson-play-os-ui` que é dark-first)
- Toggle no header user menu
- Persistência: cookie `aioson_theme` (SSR) + localStorage backup
- **Sem flash** de tema errado: SSR lê cookie e applica `data-theme` no `<html>` antes de hidration
- `next-themes` library (defacto Next.js, suporta cookie-based SSR)

## Edge cases (Phase 3)

- **aioson.com timeout 30s durante login** — formularion mostra "aioson.com indisponível — tente novamente em alguns minutos"; navegação dentro do painel (se já logado) NÃO trava (BR-PUC-05 modo degradado)
- **Bearer expirado mid-action** (ex: clicar Stop num app, mas session acabou de expirar) — handler global 401 captura, força re-login transparente; após re-login, retry da action automático (com `?next=<original-action-url>` query param preserved)
- **2 owners diferentes tentam logar concorrente** — primeiro vence (cria Installation); segundo recebe OwnershipRejection (BR-PUC-02)
- **Session válida mas DB row deletada out-of-band** (admin SQL direto, ou DB restore from snapshot pré-session) — próximo request: lookup retorna null → 401 → cookie cleared → redirect /login. **Sem erro 500** ou crash.
- **Locale switch durante session** — sessão preservada; cookie `aioson_locale` atualizado; reload page com novo locale; URL state preservada
- **Theme toggle durante action em progresso** — sessão preservada; cookie `aioson_theme` atualizado; UI re-renderiza sem perder action state (action é Server Action async, theme é client-side)
- **Multi-tab logout** — usuário clica Logout em tab A → cookie cleared globalmente → tab B próximo request recebe 401 + redirect /login (eventual consistency, NÃO instant)
- **Race condition: 2 FirstRun concorrentes** — primeiro vence INSERT; segundo recebe DB constraint error → app traduz pra "another owner just claimed this installation" → redirect /login
- **0 apps installed (empty state)** — `/apps` mostra empty state card com CTA pro `/install` (wizard Phase 4). Sem dados vazios ou erro.
- **App em status `installing` ou `uninstalling` mid-action** — UI mostra spinner/disabled state; per-app actions ficam disabled (server-side state validation rejeita early)
- **Bearer revogado em aioson.com out-of-band** (owner trocou senha) — próximo refresh attempt falha 401 from aioson.com → painel marca session revoked + redirect /login
- **DB connection lost** — Server Components mostram error boundary "Erro interno — recarregar"; Server Actions retornam 500 com mensagem genérica (sem stack trace exposed)
- **Phantom session** (cookie session_id que não existe no DB — ex: cookie sobrevive a DB drop) — lookup null → 401 + cookie cleared + redirect /login

## Out of scope para Phase 3

Movidos para fases posteriores ou v1.x:
- **Wizard de instalação** (4-step) — Phase 4
- **2FA / TOTP** — deferred (decisão @architect/@product pré-release v1)
- **CAPTCHA no login** — deferred (mesma razão; Caddy rate_limit cobre brute-force básico)
- **Per-app log streaming SSE** — Phase 3 ships polling 5s (acceptable v1; SSE upgrade v1.1)
- **Backup automático DB** do painel — out-of-scope v1 (owner manual via dump)
- **Settings page** completa (DNS providers, retention overrides, etc.) — partial v1 (read-only); full edit v1.1
- **Marketplace browse embedded** — link externo pra aioson.com/marketplace; embedded fica v1.1
- **Sessions list** (CLI `play-online sessions list/revoke`) — out-of-scope v1
- **Audit log viewer** UI — read API exists (Phase 1 tRPC `audit.query`); UI viewer fica v1.1
- **Edit `.env` em app rodando** com restart automático — v1 entrega; mas warning explícito antes do restart
- **i18n locales adicionais** (es, fr, de) — apenas pt-BR + en v1; community pode adicionar

## Dependências externas (Phase 3)

- **aioson.com `/api/app-auth/token`** (POST): retorna Bearer JWT com `exp`, `user_id`, `email` no payload. Painel verifica `exp` mas NÃO faz JWT signature validation (trust aioson.com, no public key fetch — simplificação aceita v1).
- **Next.js 15** App Router + Server Components + Server Actions
- **shadcn/ui** + Tailwind 4
- **`iron-session`** ou `next-cookie-session` pra cookie management (decisão @architect)
- **`next-themes`** pra theme management
- **`next-i18next`** ou Next.js built-in i18n (decisão @architect)
- **Prisma client** (mesma DB da Phase 1)

## Notes for @architect (próximo agente)

3 decisões técnicas críticas precisam fechar antes do @dev arrancar:

1. **Session storage details**: cookie carrega só `session_id`? OU carrega session_id + signed CSRF token? OU iron-session encrypted payload?
2. **i18n library**: Next.js built-in i18n routing (path-based `/pt-BR/apps`) vs `next-i18next` (cookie-based, URL não muda)?
3. **Logs streaming**: polling 5s padrão; SSE como progressive enhancement opt-in? OU 100% polling v1 + SSE v1.1?

Plus decisões secundárias:
- AES-GCM key derivation HKDF params (salt source, info field)
- Theme cookie + localStorage sync strategy (zero-flash SSR)
- Empty state UX (single card vs multi-CTA)
- 401 handler retry budget (1x retry only? exponential backoff?)

## Notes for @ux-ui (Phase 3 design pass)

- **Skill `aioson-play-os-ui`** precisa **derivada light** — hoje é dark-first navy+green. Light variant:
  - Background: white/off-white (preservar OS-shell texture sutil)
  - Accent: navy escuro vira primary; green mantém como success
  - Cards/borders: light gray tokens
  - Tipografia: preservar (Inter ou equivalente OS-like)
- **9 componentes novos** já especificados (UI spec @ux-ui slice 1):
  - ShellLayout, Sidebar, Topbar, UserMenu, LocaleSwitcher, ThemeToggle, AppStatusCard, EnvFormGenerator, LiveLogPane
- **Empty states**: 0 apps, 0 logs, primeira instalação, aioson.com offline
- **Anti-generic**: AppStatusCard integra process+URL+cert em 1 componente (diferenciador Coolify/Caprover)
- **Referências mentais**: Vercel Dashboard, Railway, Coolify, Fly.io, Hetzner Cloud Console (B2B SaaS, não OS-like)

## Notes for @dev (depois do @architect)

- **Server Components first**: dashboard `/apps` é RSC com `revalidate=5`; ações são Server Actions (não Route Handlers)
- **Logs paginated**: polling 5s padrão; SSE upgrade decidido pelo @architect
- **i18n keys**: replicar estrutura `src/i18n/messages/{locale}.json` do desktop pra reuso futuro (paridade key-by-key)
- **Theme toggle**: `next-themes` com cookie-based SSR pra evitar flash
- **Empty state**: card grande quando 0 apps, com CTA pro wizard `/install` (Phase 4)
- **Error boundary**: cada `app/route/page.tsx` precisa um `error.tsx` próprio (Next.js convention)

## Notes for @qa (Phase 3)

- **aioson.com mocked down** (timeout 30s OR status 5xx): navegação dentro do painel não-trava; login form bloqueado com mensagem clara
- **Bearer expirado mid-action**: handler global 401 captura e força re-login transparente sem perder estado da página (URL preservada)
- **2 owners diferentes na mesma installation**: segundo bloqueado com OwnershipRejection
- **i18n paridade**: todos keys presentes em ambos pt-BR + en (script de check)
- **Light/dark toggle**: persiste após reload; sem flash de tema errado (SSR cookie-based)
- **Per-app actions**: start/stop/restart refletem status real do PM2 em ≤ 5s (polling 5s + auto-refresh)
- **Uninstall typed confirm**: previne acidente — owner deve digitar slug exato pra confirmar
- **Empty state**: 0 apps → card grande com CTA; não estado vazio confuso
- **Session cleanup cron**: mock cron + DB pré-populado com sessions revoked > 90d → DELETE atinge target; expired > 30d também
- **AES-GCM encryption**: round-trip Bearer encrypt → store → fetch → decrypt deve produzir Bearer idêntico; chave errada (INTERNAL_API_SECRET mudou) → decrypt falha graceful

## Cross-references (Phase 3)

- `.aioson/plans/aioson-play-online/plan-panel-ui-core.md` — Phase 3 detalhada (AC-PUC-01..15)
- `.aioson/plans/aioson-play-online/manifest.md` § Pre-made decisions (auth Bearer + Hostinger removido P0)
- `.aioson/installed-skills/aioson-play-os-ui/SKILL.md` — design skill (precisa derivada light @ux-ui)
- Next.js 15 App Router docs: https://nextjs.org/docs/app
- iron-session docs: https://github.com/vvo/iron-session
- next-themes docs: https://github.com/pacocoursey/next-themes

## Harness contract C5 (Phase 3 binary criterion)

`harness-contract.json` já lista C5 (`Painel auth Bearer aioson.com + modo degradado`) como `pending_phase_3`. Esta especificação fornece os campos e regras necessários pra esse teste E2E existir. `@architect` e `@dev` devem mapear ACs Phase 3 → tests E2E correspondentes durante implementação. Test gated por `E2E_PANEL=1` provavelmente; mock aioson.com via MSW (Mock Service Worker) durante CI.

## Attack Surface Map

> Adicionado durante Phase 3 QA Round 2 corrections (C-04 do plano
> `corrections-phase3-2026-05-23.md`). Lista canônica das superfícies
> públicas/internas pra que `aioson security:audit` e `@validator`
> verifiquem ownership/IDOR (SEC-SBD-03) mecanicamente. Owner do patch:
> `@analyst` (aplicado por `@dev` por ser documentação).

| Surface | Public? | Auth boundary | Per-resource owner | SEC-SBD-03 mode |
|---|---|---|---|---|
| `aioson.com` Bearer login (panel) | Yes (HTTPS via Caddy) | external IdP | single-tenant Installation | N/A (single-owner) |
| Internal tRPC `/trpc/*` API | No (loopback 127.0.0.1:5181) | `X-Internal-Auth` constant-time | single-tenant | N/A (loopback) |
| CLI `play-online <cmd>` | No (filesystem-local) | aioson user via sudo / pm2 | single-tenant | N/A (sysadmin) |
| Public app URLs `<hostname>` | Yes (HTTPS via Caddy) | per-app (`@aioson/auth-sdk` if `requires_auth_embedded=true`) | per-app session | covered by Phase 6 |
| Caddy admin API `:2019` | No (loopback) | network isolation | N/A | N/A |
| PM2 daemon socket | No (filesystem) | aioson user | N/A | N/A |

**Notas:**

- Single-tenant single-owner per installation (BR-PUC-01) — `Installation`
  table tem PK=1 constraint; toda sessão autenticada do painel é "o
  owner". A boundary ownership/IDOR é binária (sessão é do owner ou não),
  não per-resource (user A vs user B).
- Phase 6 (`sdk-embedded-auth`) introduz auth per-app dentro do app
  publicado — surface "Public app URLs" sai do escopo single-tenant e
  ganha sua própria avaliação SEC-SBD-03 quando wired.
- Surfaces "loopback" (tRPC, Caddy admin) confiam no perímetro de rede
  do VPS (127.0.0.1 bind + firewall padrão fechando portas internas);
  qualquer compromisso filesystem-level já bypassou TLS/Caddy.

---

## Feature summary (Phase 4)

`install-wizard` é o wizard web de 4 steps que instala um app do marketplace aioson.com via painel. Gera form dinâmico lendo `.env.example` + `app-config.yaml::data_bindings`, valida DNS, executa install pipeline (Phase 1) com Caddy bind (Phase 2), e streama logs em tempo real via SSE. Cobre edge cases críticos: DNS não propagado, `npm ci` fail, cancel-install, cert TLS fail. É a primeira UI que o owner interage pra instalar apps — antes desta phase, install era CLI-only.

Dependências diretas: Phase 1 (runtime lifecycle pipeline) + Phase 2 (Caddy proxy bind) + Phase 3 (panel shell layout + auth flow).

## New entities and fields (Phase 4)

### `install_sessions` (state machine transiente do wizard)

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment |
| `session_id` | VARCHAR(64) | não | UNIQUE; UUID v7 gerado ao criar; identifica o wizard flow |
| `app_slug` | VARCHAR(64) | não | slug do app do marketplace sendo instalado |
| `manifest_version` | VARCHAR(32) | não | version do manifest do app |
| `step` | ENUM | não | `url`, `envs`, `auth`, `review`, `installing`, `done`, `cancelled`, `error` |
| `hostname` | VARCHAR(253) | sim | hostname escolhido no step 1 (null até step 1 completar) |
| `dns_status` | ENUM | sim | `resolved`, `wrong_ip`, `unresolved`; resultado do probe DNS step 1 |
| `form_data_encrypted` | TEXT | sim | JSON cifrado AES-256-GCM com dados do form (envs + auth config); null até step 2 |
| `form_data_iv` | VARCHAR(32) | sim | IV do form_data_encrypted |
| `form_data_auth_tag` | VARCHAR(32) | sim | auth tag do form_data_encrypted |
| `requires_auth_embedded` | BOOLEAN | não | flag do manifest; determina se step 3 é mostrado |
| `resource_estimate` | JSON | sim | `{ ram_mb, cores, disk_mb }` calculado na revisão |
| `owner_user_id` | VARCHAR(64) | não | FK lógica → OwnerSession.ownerUserId; quem iniciou o wizard |
| `tarball_path` | VARCHAR(512) | sim | path do tarball baixado; null até download completar |
| `tarball_checksum` | VARCHAR(128) | sim | SHA-256 hex do tarball; null até download |
| `error_message` | TEXT | sim | última mensagem de erro (npm ci fail, migrate fail, etc.) |
| `error_step` | VARCHAR(32) | sim | step do pipeline onde falhou (`download`, `npm`, `build`, etc.) |
| `app_id` | BIGINT | sim | FK → apps.id; set após install success; null durante wizard |
| `started_at` | TIMESTAMPTZ | não | UTC; momento da criação do wizard session |
| `completed_at` | TIMESTAMPTZ | sim | UTC; momento do done/cancelled/error final |
| `updated_at` | TIMESTAMPTZ | não | UTC; auto-update |

**Indexes:**
- UNIQUE(`session_id`)
- INDEX(`owner_user_id`)
- INDEX(`app_slug`, `step`) — lookup de sessions ativas por slug
- INDEX(`step`) WHERE `step NOT IN ('done', 'cancelled', 'error')` — partial (Postgres) ou generated column (MySQL) para sessions ativas

### `install_session_logs` (SSE events persistidos para resume)

| Campo | Tipo | Nulável | Restrições |
|---|---|---|---|
| `id` | BIGINT | não | PK auto-increment |
| `session_id` | VARCHAR(64) | não | FK → install_sessions.session_id ON DELETE CASCADE |
| `seq` | INT | não | sequence number monotônica por session (offset para resume) |
| `step` | VARCHAR(32) | não | `download`, `checksum`, `extract`, `npm`, `build`, `migrate`, `env_write`, `pm2_start`, `proxy_bind`, `health_check` |
| `status` | ENUM | não | `progress`, `done`, `error`, `warning` |
| `message` | TEXT | não | conteúdo da mensagem (stdout line, error message, etc.) |
| `emitted_at` | TIMESTAMPTZ | não | UTC; timestamp do evento |

**Indexes:**
- INDEX(`session_id`, `seq`) — resume a partir do último seq visto
- FK(`session_id`) → `install_sessions.session_id` ON DELETE CASCADE

## Changes to existing entities (Phase 4)

### `apps` — sem mudança de schema

Apps criados pelo wizard usam o mesmo pipeline `LifecycleInstall.install()` de Phase 1. Nenhum campo novo necessário.

### `AuditAction` enum — +3 valores

- `wizard_started` — owner iniciou wizard
- `wizard_completed` — install via wizard concluído com sucesso
- `wizard_cancelled` — owner cancelou (com ou sem side-effects)

### Attack Surface Map — +1 surface

| Surface | Public? | Auth boundary | Per-resource owner | SEC-SBD-03 mode |
|---|---|---|---|---|
| Wizard SSE `/api/install/stream` | No (panel-internal, session-gated) | OwnerSession cookie + session_id match | single-tenant | N/A (session-scoped) |

## Relationships (Phase 4 delta)

- `install_sessions` → `apps` : **0..1 hasOne** (set quando install completa; null durante wizard e em cancelled/error)
- `install_sessions` → `install_session_logs` : **1:N hasMany** (cascade delete)
- `install_sessions.owner_user_id` correlaciona com `OwnerSession.ownerUserId` (não FK direta — wizard pode sobreviver logout/re-login)
- `install_sessions.app_slug` é candidato a FK → `apps.slug`, mas NÃO é FK real: session existe antes do app ser criado no DB

## Migration order (Phase 4)

1. `ALTER TABLE` — adicionar 3 valores ao enum `AuditAction` (wizard_started, wizard_completed, wizard_cancelled)
2. `CREATE TABLE install_sessions` — com indexes
3. `CREATE TABLE install_session_logs` — com FK cascade + index

Pattern: migration `0004_phase4_install_wizard/migration.sql` em ambos os sets (mysql + postgresql).

## Business rules (Phase 4)

### BR-IW-01 — State machine do wizard

Transições permitidas:
```
[start] → url → envs → auth (se requires_auth_embedded) → review → installing → done
                                                                    ↳ error
[any pre-installing step] → cancelled (zero side-effects)
[installing] → cancelled (best-effort cleanup)
[installing] → error (retry ou rollback disponíveis)
```

`step` é imutável uma vez em `done`/`cancelled`/`error` (estados terminais). Só `error` permite retry (volta pra `installing`).

### BR-IW-02 — DNS validation (Step 1)

- Lookup A/AAAA record do hostname via `dns.resolve4` / `dns.resolve6` (Node stdlib).
- Comparar resultado com IP público do VPS (detectado via `https://ifconfig.me/ip` ou `process.env.VPS_PUBLIC_IP` pré-configurado por install.sh).
- Resultado: `resolved` (match), `wrong_ip` (diverge), `unresolved` (NXDOMAIN ou timeout 10s).
- `wrong_ip` = bloqueante (não avança).
- `unresolved` = warning não-bloqueante — owner pode avançar; cert TLS será tentado em background.

### BR-IW-03 — Collision check hostname

- Antes de aceitar hostname no step 1: `SELECT 1 FROM app_domains WHERE hostname = ? AND removed_at IS NULL`.
- Se existir: rejeitar com mensagem "hostname já em uso pelo app {slug}".
- Case-insensitive (lowercase no lookup).

### BR-IW-04 — Form generator (Step 2)

Parsing de `.env.example`:
- Cada linha `KEY=default_value` vira um campo no form.
- Linhas com comentário `# SECRET` precedendo → campo `type=password`, valor cifrado antes de persistir.
- Linhas com `# === Section Name ===` → agrupador visual no form.
- Linhas com `# Description text` precedendo uma key → tooltip/help text.
- Campos com `required` no comentário → validação client-side antes de avançar.
- `DATABASE_URL` presente → oferecer preset "banco compartilhado" (cria DB novo no MariaDB/Postgres do Play Online) OU "conexão externa" (string literal).

### BR-IW-05 — Cifragem de form data

- Form data (JSON com todas as keys/values) cifrado AES-256-GCM antes de gravar em `install_sessions.form_data_encrypted`.
- Chave derivada: HKDF-SHA256(INTERNAL_API_SECRET, salt=iv, info="aioson-play-online/install-session/v1").
- Pattern idêntico ao `lib/crypto.ts` (session Bearer encryption) — reutilizar módulo.
- Decifrado apenas no momento do install pipeline (server-side, nunca exposto ao browser).

### BR-IW-06 — Auth embedded setup (Step 3)

- Se `manifest.requires_auth_embedded === true`: step 3 visível.
- Wizard preenche: email do primeiro admin (default = ownerEmail), role (default `admin`).
- Gera `JWT_SECRET` (32 bytes base64url via `crypto.randomBytes`).
- Seta no `.env` final: `AIOSON_AUTH_EMBEDDED=true`, `AIOSON_AUTH_FIRST_ADMIN_EMAIL=<email>`, `JWT_SECRET=<generated>`.
- Se `requires_auth_embedded` é `false` ou ausente: step 3 é skipped (UI salta direto de envs → review).

### BR-IW-07 — Resource estimation (Step 4)

Heurística:
- Base: 512MB RAM.
- +128MB × N processos declarados no manifest (field `processes` ou default 1).
- +256MB se `requires_auth_embedded: true`.
- Disco: 500MB base.
- CPU: 1 core (informativo).
- Output é apenas informativo (não-bloqueante). Nunca recusa install por resource estimate.

### BR-IW-08 — Tarball download + checksum

- Download do tarball via marketplace API: `GET aioson.com/api/marketplace/apps/{slug}/versions/{version}/download`.
- Response inclui header `X-Checksum-SHA256` (hex).
- Verificar: `SHA256(downloaded_file) === header_checksum`.
- Mismatch = fatal. Audit `wizard_cancelled` com `metadata.reason = checksum_mismatch`.
- Phase 5 adiciona HMAC signature verification — Phase 4 faz apenas SHA-256 checksum.

### BR-IW-09 — SSE streaming

- Endpoint: Next.js Route Handler `/api/install/stream?sessionId=<id>` (Server-Sent Events).
- Auth: validar OwnerSession cookie + `install_sessions.owner_user_id` match.
- Cada step do pipeline emite: `{ step, status, message, seq }`.
- Client reconecta via `Last-Event-ID: <seq>` → server resume a partir de `install_session_logs WHERE seq > last_seq`.
- Backpressure: máximo 100 events/segundo no stream; agrupar linhas stdout rápidas em batch de 500ms.
- Timeout: SSE connection timeout 10 minutos; client reconecta automaticamente.

### BR-IW-10 — Cancel pré-confirm

- Steps `url`, `envs`, `auth`, `review`: cancel = `install_sessions.step = cancelled`, `completed_at = now()`.
- **Zero side-effects**: nenhum arquivo criado, nenhuma porta alocada, nenhum vhost criado.
- Tarball baixado (se preview existir) pode ser mantido no cache (não é side-effect perigoso).

### BR-IW-11 — Cancel pós-confirm (during `installing`)

- Seta flag `install_sessions.step = cancelled`.
- Backend detecta flag entre steps do pipeline e executa rollback parcial:
  - PM2 stop/remove se startou
  - rm install_dir se criado
  - port release
  - Caddy unbind se bindou
  - Delete app row (CASCADE limpa ports/runtime)
- Rollback é **best-effort** (mesmo padrão Phase 1 `LifecycleInstall` rollback stack).
- Audit: `wizard_cancelled` com `metadata.cleanup_result = full | partial | none`.

### BR-IW-12 — Error recovery

Quando `step = error`:
- UI mostra 3 opções: **(a) Retry** (re-executa a partir do step que falhou), **(b) Rollback** (cleanup completo), **(c) SSH hint** (mostra comando `ssh aioson@<host>`).
- Retry é idempotente: cada step do pipeline verifica se já executou antes de re-executar (e.g., `npm ci` skipa se `node_modules/.package-lock.json` timestamp > tarball extract time).
- Retry limit: 3 tentativas por step; após 3, força opção (b) ou (c).

### BR-IW-13 — Health check pós-install

- Probe `GET /api/health` E `GET /api/aioson-play` (ambos; qualquer 2xx = healthy).
- Polling: 2s interval, timeout total 120s.
- Se healthy: `install_sessions.step = done`.
- Se timeout: `install_sessions.step = done` com warning no SSE (`status: warning`, message: "app started but health endpoint not responding within 120s").
- App permanece `status = running` independente do health check outcome.

### BR-IW-14 — Idempotência do wizard

- Reload da página recupera `install_sessions` pelo `session_id` (cookie ou query param).
- Steps já preenchidos mantêm valores.
- Owner pode fechar browser e voltar: session persiste até 24h (após 24h sem conclusão, step → `cancelled` automaticamente via cleanup job).

### BR-IW-15 — Concorrência de wizards

- Múltiplos wizards podem rodar simultâneos (slugs diferentes → sessions independentes).
- Mesmo slug + owner: `install_sessions` com `app_slug` + `step NOT IN ('done','cancelled','error')` → rejeitar nova session com "já existe uma instalação em andamento para {slug}".
- Após cancel/error, owner pode iniciar nova session.

### BR-IW-16 — Database provisioning (preset "banco compartilhado")

- Owner escolhe preset no step 2 → wizard:
  1. Cria DB novo: `CREATE DATABASE aioson_app_<slug>` no mesmo servidor MariaDB/Postgres.
  2. Cria user com permissão apenas nesse DB: `GRANT ALL ON aioson_app_<slug>.* TO 'aioson_app_<slug>'@'localhost'`.
  3. Gera password 24 chars aleatório.
  4. Seta `DATABASE_URL=mysql://aioson_app_<slug>:<password>@localhost/aioson_app_<slug>` no `.env`.
- Cleanup: uninstall do app remove o DB e user (se criado por este wizard — flag `managed_db: true` no app metadata/manifest_snapshot).

## Edge cases (Phase 4)

- **DNS propagation lag**: owner avança com `unresolved` → install prossegue sem cert → `http-only-fallback` badge; CertJob background retenta (Phase 2 policy).
- **Tarball > 500MB**: impor hard limit de 1GB; rejeitar com mensagem clara.
- **Tarball corrompido (checksum OK mas extract falha)**: step `extract` emite error; retry não resolve; opção rollback ou SSH.
- **npm ci timeout**: default timeout 5min; step emite progress a cada 10s (npm install logs); timeout emite error + retry.
- **Prisma migrate fail**: erro do prisma vai completo pro SSE (developer do app precisa ver o SQL que falhou).
- **Port exhaustion**: `PortPoolExhaustedError` durante install → error com mensagem "sem portas disponíveis; desinstale um app ou expanda o range".
- **SSE disconnect durante install**: backend continua (não depende do stream); client reconecta via `Last-Event-ID` e recebe eventos perdidos.
- **Browser crash mid-wizard**: session persiste; owner reabre → volta ao último step válido.
- **Concurrent FirstRun + wizard**: FirstRun cria Installation; wizard precisa de Installation existente → redirect `/firstrun` se absent.
- **Owner different from session**: wizard valida `owner_user_id` match com OwnerSession ativa — rejeita session stale.

## Out of scope para Phase 4

- Marketplace search/browse UI dentro do painel (link externo para aioson.com).
- HMAC signature verification do tarball (Phase 5 — SHA-256 checksum é suficiente v1).
- Auto-scaling ou resource enforcement (apenas estimativa informativa).
- Multi-instance install (mesmo slug, múltiplas instances — v2+).
- Backup automático pré-update via wizard (operator manual).
- WebSocket para logs (SSE é suficiente v1; WS é upgrade futuro).
- `app-config.yaml::data_bindings` parsing completo (v1 reconhece apenas `database` type; outros types viram text input genérico).

## Dependências externas (Phase 4)

| Dep | Tipo | Provedor |
|---|---|---|
| Phase 1 `LifecycleInstall` | código interno | `apps/core/src/lifecycle/install.ts` |
| Phase 2 `CaddyProxy.bind` | código interno | `apps/core/src/caddy/proxy.ts` |
| Phase 3 `ShellLayout + auth` | código interno | `apps/panel/` |
| `aioson.com` marketplace API | HTTP | `GET /api/marketplace/apps/{slug}/versions/{version}/download` |
| `dns` (Node stdlib) | runtime | Node 22 |
| `yaml` npm package | parse | `app-config.yaml` |
| `node:crypto` | runtime | AES-256-GCM cifragem form data |

## Notes for @architect (próximo agente)

Decisões técnicas pendentes Phase 4:

1. **SSE via Next.js Route Handler vs Fastify endpoint:** painel é Next.js mas logs originam do core (Fastify). Opções: (a) Next.js Route Handler que faz proxy do core event stream, (b) panel chama core tRPC subscription (tRPC v11 suporta SSE), (c) client browser chama core diretamente (requer expor porta ou path no Caddy). Recomendação: (a) proxy via Route Handler — mantém INTERNAL_API_SECRET server-side.
2. **State machine library:** XState vs hand-rolled enum + transition map. XState é overhead se transitions são simples (linear + cancel). Sugestão: hand-rolled com `canTransition()` puro (pattern já usado em `lifecycle/state-machine.ts`).
3. **Session ID storage no client:** cookie dedicado vs query param vs iron-session payload extension. Iron-session já existe — adicionar `installSessionId?: string` ao payload é zero-overhead.
4. **Database provisioning isolation:** CREATE DATABASE no mesmo server vs Docker container separado. Sugestão: mesmo server (simplicidade v1, operator controla backups). Docker é Phase 7 territory.

## Notes for @ux-ui (Phase 4 design pass)

- **Progress stepper:** 4 steps visíveis no topo; step 3 skippable (collapsado quando absent).
- **DNS status feedback:** 3 estados visuais com ícone + cor (green check, red X, amber clock).
- **Form generator:** fields agrupados por seção; secret fields com eye toggle; DATABASE_URL com radio "shared/external".
- **SSE terminal:** dark background, monospace, auto-scroll; copy line button; pause/resume como LiveLogPane.
- **Cancel button:** sempre visível; cores diferentes pré/pós-confirm (neutro vs danger).
- **Error recovery card:** 3 options as clickable cards; SSH command copiável com 1 click.

## Notes for @dev (depois do @architect)

- Reutilizar `lib/crypto.ts` (encryptBearer/decryptBearer) para form data — mesmo pattern AES-GCM+HKDF.
- SSE: `ReadableStream` + `TextEncoder` no Next.js Route Handler; `res.write` no Fastify side.
- Rollback: `LifecycleInstall` já tem `RollbackStack` — wizard embrulha com steps extras (caddy unbind etc.).
- `install_session_logs` é append-only durante install; read-heavy no resume (SELECT WHERE seq > X ORDER seq).
- DNS probe: `dns.resolve4(hostname)` retorna array ou throws `ENOTFOUND`/`ETIMEOUT`.

## Notes for @qa (Phase 4)

- **DNS mocked**: apontar hostname pra IP errado → step 1 bloqueia.
- **npm ci bomb**: fixture com `package.json` inválido → SSE emite error; 3 opções aparecem.
- **Cancel mid-install**: cancelar durante pm2 start → rollback limpa port + dir + app row.
- **Concurrent wizards**: 2 sessions mesmo slug → segunda rejeitada.
- **Reconnect SSE**: simular disconnect mid-stream → resume com `Last-Event-ID`.
- **Session expiry 24h**: session abandonada → cron marca cancelled.
- **Health check ausente**: app sem `/api/health` → done com warning.
- **Checksum mismatch**: mock response com checksum errado → fatal error.

## Cross-references (Phase 4)

- Harness contract C6 (`Wizard 4-step instala app end-to-end com SSE logs`): test `tests/e2e/install-wizard.test.ts`
- Harness contract C7 (`Cancel-install limpa estado parcial`): test `tests/e2e/install-cancel.test.ts`
- PRD source: `.aioson/context/prd-aioson-play-online.md` § Flow 3 (instalar app)
- Plan file: `.aioson/plans/aioson-play-online/plan-install-wizard.md`
- Architecture decisions (pending): architect Phase 4 round

---

## Feature summary (Phase 5)

`manifest-evolution` evolui o contrato `manifest.json` com campos VPS (`targets`, `vps_partial`, `requires_auth_embedded`, etc.) + JSON Schema v2.0 + validator cross-field. Escopo cross-cutting: este repo (`aioson-play-online`) recebe parser + validator; repo `aioson-com` recebe PR com migration DB + UI marketplace + filter API. Phase 5 não tem UI no painel — é puro contrato + validação.

## New entities and fields (Phase 5)

### `manifest.json` schema v2.0 (contrato, não DB — vive em `packages/shared`)

| Campo | Tipo | Obrigatório | Default (se ausente) | Restrições |
|---|---|---|---|---|
| `manifest_schema_version` | string | não | `"1.0"` | `"1.0"` ou `"2.0"` |
| `slug` | string | sim | — | kebab-case, 2-64 chars |
| `version` | string | sim | — | SemVer |
| `name` | string | sim | — | display name 1-128 chars |
| `targets` | string[] | não | `["desktop"]` | subset de `["desktop", "vps"]`; ≥1 item |
| `vps_partial` | boolean | não | `false` | — |
| `vps_partial_notes` | string | condicional | — | obrigatório se `vps_partial: true`; max 1000 chars |
| `supports_subpath` | boolean | não | `false` | — |
| `requires_auth_embedded` | boolean | não | `false` | — |
| `disable_hsts` | boolean | não | `false` | — |
| `processes` | number | não | `1` | ≥1, inteiro |
| `requires_services` | string[] | não | `[]` | nomes de services externos |

Campos existentes do v1.0 (`slug`, `version`, `name`, `description`, etc.) permanecem inalterados. `passthrough()` no Zod preserva campos desconhecidos no snapshot.

### Tarball integrity (protocolo, não DB local)

| Campo (header HTTP response aioson.com) | Tipo | Descrição |
|---|---|---|
| `X-Checksum-SHA256` | hex string 64 chars | SHA-256 do tarball; Play Online verifica pós-download |
| `X-Signature-HMAC` | hex string 128 chars | HMAC-SHA256 com `MARKETPLACE_HMAC_KEY` compartilhada; Play Online verifica opcionalmente (v1: apenas checksum; HMAC é Phase 5 stretch) |

### `aioson.com` DB (PR separado — fora do escopo direto deste repo)

8 colunas novas na tabela `apps` do `aioson-com`. Documentadas no plan file `plan-manifest-evolution.md` § Entities. @dev do `aioson-com` consome como spec.

## Changes to existing entities (Phase 5)

### `apps.manifest_snapshot` (JSON) — sem schema change

O snapshot JSON já aceita qualquer shape (Prisma `Json` type + Zod `passthrough`). Campos v2.0 aparecem automaticamente no snapshot quando o manifest é v2.0. Parser Phase 1 (`lifecycle/manifest.ts`) é estendido pra validar v2.0 fields.

### `apps.manifest_schema_version` (VARCHAR 8) — já existe

Campo criado na Phase 1 (slice 2). Valor `"1.0"` ou `"2.0"` vem do manifest parsed. Sem migration.

## Relationships (Phase 5 delta)

Nenhuma FK nova. Phase 5 é contrato (manifest JSON) + validação (Zod schemas) + docs. Não cria tabelas.

## Migration order (Phase 5)

Nenhuma migration neste repo. A migration vive no repo `aioson-com` (PR separado).

## Business rules (Phase 5)

### BR-ME-01 — Schema version detection

- `manifest_schema_version` ausente → tratar como `"1.0"`.
- `manifest_schema_version: "1.0"` → campos `targets`, `vps_partial`, etc. ignorados mesmo se presentes (retro-compat).
- `manifest_schema_version: "2.0"` → todos os campos v2.0 são validados.

### BR-ME-02 — Play Online recusa manifest v1.0

- Manifest `"1.0"` (ou ausente) implica `targets: ["desktop"]`.
- Play Online RECUSA instalar apps sem `"vps"` no `targets` array.
- Mensagem clara: "Este app foi publicado para desktop apenas. Peça ao dev pra atualizar o manifest pra v2.0 com `targets: ['vps']`."

### BR-ME-03 — Cross-field: vps + requires_services + !requires_auth_embedded

- `targets ⊇ ["vps"]` E `requires_services` não-vazio E `requires_auth_embedded: false` → REJEITADO.
- Razão: services externos não são suportados no v1 VPS sem auth embedded como ponte.
- Mensagem: "App `targets: vps` que requer services não suportados no v1; habilite `requires_auth_embedded` ou remova `requires_services`."

### BR-ME-04 — Cross-field: requires_auth_embedded exige targets vps

- `requires_auth_embedded: true` exige `targets ⊇ ["vps"]`.
- Auth embedded é VPS-only no v1; desktop continua usando `aioson-auth` Service mode.

### BR-ME-05 — Cross-field: vps_partial exige vps_partial_notes

- `vps_partial: true` exige `vps_partial_notes` não-vazio (max 1000 chars).
- Forçar dev a declarar explicitamente o que está reduzido.

### BR-ME-06 — JSON Schema publicado

- Schema vive em `https://aioson.com/schemas/manifest-v2.json`.
- Gerado via `zod-to-json-schema` a partir dos Zod schemas em `packages/shared`.
- Play Online e Play desktop podem consumir pra validação offline.

### BR-ME-07 — Retro-compat desktop

- Play desktop atualizado pra reconhecer `manifest_schema_version: "2.0"` sem quebrar.
- Campos `vps_*` são ignorados silenciosamente (Zod `passthrough` ou strip).
- Apps v2.0 continuam instalando no desktop normalmente (desde que `targets ⊇ ["desktop"]`).

### BR-ME-08 — Tarball checksum verification

- Download do marketplace retorna header `X-Checksum-SHA256`.
- Play Online calcula SHA-256 do arquivo baixado e compara.
- Mismatch é fatal: install aborta com audit `wizard_cancelled` + `metadata.reason = checksum_mismatch`.
- Já implementado na Phase 4 (`marketplace-client.ts`) — Phase 5 formaliza o protocolo server-side.

### BR-ME-09 — HMAC signature (stretch goal v1)

- Header `X-Signature-HMAC` contém HMAC-SHA256 do tarball com `MARKETPLACE_HMAC_KEY`.
- Play Online verifica se `MARKETPLACE_HMAC_KEY` está configurada no `.env`; se ausente, skip verification (graceful degrade).
- Rotação da key requer coordenação cross-repo.

### BR-ME-10 — Feature flag targets_v2_enabled

- Flag no `aioson.com` controla exposição dos campos v2.0 na API e UI.
- Play Online v1 consome campos v2.0 incondicionalmente — a flag é server-side `aioson.com` only.
- Quando flag OFF: API retorna `targets: ["desktop"]` pra todos os apps (default safe).

## Edge cases (Phase 5)

- **Manifest v1.0 sem `targets`**: tratado como `["desktop"]`; Play Online recusa instalar com mensagem clara.
- **Manifest v2.0 com `targets: ["desktop"]` only**: Play Online recusa (não tem `vps`).
- **Manifest v2.0 com `targets: ["vps"]` only**: instala OK; Play desktop ignora (sem `desktop` no targets, não lista).
- **Manifest v2.0 com `targets: ["desktop", "vps"]`**: aceito em ambos os ambientes.
- **`vps_partial: true` sem `vps_partial_notes`**: rejeitado pelo validator.
- **Manifest v2.0 com campo desconhecido futuro (`v3_field`)**: aceito via `passthrough()` — forward-compat.
- **JSON Schema indisponível em `aioson.com`**: validação local via Zod schema embeddado continua funcionando — JSON Schema é conveniência, não gate.
- **HMAC key ausente no Play Online**: skip HMAC verification, checksum-only (degrade, não block).
- **App republicado com `targets` alterado**: webhook notifica Play Online instances ativas — informativo, não bloqueia app já rodando.

## Out of scope para Phase 5

- Implementação do `requires_auth_embedded` runtime (Phase 6).
- Auditoria de quais apps existentes do marketplace podem virar `vps` (deferred @analyst pós-fase).
- UI no painel Play Online pra visualizar campos v2.0 (marketplace link externo é suficiente v1).
- Multi-version manifest coexistence (v1 e v2 do mesmo app em diferentes Play Online instances).
- Tarball signature rotation automation (manual coordination v1).

## Dependências externas (Phase 5)

| Dep | Tipo | Provedor |
|---|---|---|
| `zod` | npm | validação runtime |
| `zod-to-json-schema` | npm | geração JSON Schema |
| Repo `aioson-com` | PR separado | migration DB + API + UI marketplace |
| `aioson-play` desktop | PR separado | retro-compat parser update |

## Notes for @architect (próximo agente)

Decisões técnicas pendentes Phase 5:

1. **Package boundary**: `@aioson/manifest-validator` npm package publicado vs embedded em `packages/shared`. Recomendação analyst: embedded v1 (publicar quando estabilizar cross-repo).
2. **Compat matrix concreta**: usar `software-update-compatibility.md` como base pra definir o que acontece quando Play Online v1.0 tenta consumir manifest v2.1 (future-proof policy).
3. **JSON Schema hosting**: static file no `aioson.com` CDN vs endpoint dinâmico. Recomendação: static (cache-friendly, versionado por path).
4. **HMAC key distribution**: env var `MARKETPLACE_HMAC_KEY` no `.env` do Play Online via install.sh. Rotação = re-run install.sh + update no `aioson.com` admin.

## Notes for @dev (depois do @architect)

- Estender `packages/shared/src/` com `manifest/schema-v1.ts` + `schema-v2.ts` + `validator.ts`.
- Atualizar `apps/core/src/lifecycle/manifest.ts` pra consumir o validator de `packages/shared`.
- `zod-to-json-schema` roda build-time e exporta `.json` pra deploy estático.
- PR `aioson-com` é repo separado — coordenar com dev do marketplace.

## Notes for @qa (Phase 5)

- Manifest v1.0 → recusa com mensagem clara.
- Manifest v2.0 válido → parse OK.
- Manifest v2.0 inválido (5 cross-field rules) → rejeitado com erro específico.
- Retro-compat desktop: v2.0 com campos `vps_*` → desktop não quebra.
- Checksum: download + SHA-256 verify (já coberto Phase 4 tests; validar protocolo end-to-end).
- HMAC: key presente → verify; key ausente → skip graceful.

## Cross-references (Phase 5)

- Harness contract C8 (`Manifest v2.0 validation cross-field`): test `tests/unit/manifest-validator.test.ts`
- Harness contract C9 (`Manifest v1.0 retro-compat`): test `tests/unit/manifest-parser-desktop.test.ts`
- PRD source: `.aioson/context/prd-aioson-play-online.md` § Manifest evolution
- Plan file: `.aioson/plans/aioson-play-online/plan-manifest-evolution.md`
