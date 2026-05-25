---
feature: aioson-play-online
generated_by: architect
generated_at: 2026-05-21
last_extended_at: 2026-05-22
last_extended_phase: 2
classification: MEDIUM
phase_scope: all
plan_path: .aioson/plans/aioson-play-online/
prd_source: prd-aioson-play-online.md
requirements_source: requirements-aioson-play-online.md
---

# Architecture — AIOSON Play Online

## Architecture overview

Monorepo pnpm com 2 apps Node executáveis (`apps/core` — CLI + API interna; `apps/panel` — Next.js painel admin) + 1 pacote compartilhado (`packages/shared` — schemas tRPC + tipos). Comunicação painel ↔ core via tRPC sobre HTTP 127.0.0.1:5181. PM2 gerencia processos dos apps instalados. Caddy v2 (admin API) faz reverse proxy + TLS. MariaDB/MySQL é DB default, Postgres alternativa via env. Cross-DB suportado via single schema Prisma + migrations duplicadas por provider.

> **Repo destino:** `C:\dev\aioson-play-online` (a ser criado). Este architecture.md vive em `aioson-play` durante a fase de planejamento; migra junto com PRD/requirements/plans quando o repo novo for inicializado pelo @dev.

## Tech stack consolidated

| Camada | Tech | Versão | Onde |
|---|---|---|---|
| Runtime | Node | 22 LTS | core + panel |
| Package manager | pnpm | 9+ | monorepo workspaces |
| ORM | Prisma | 5+ | core (DB interno) |
| DB | MariaDB / MySQL | 10.11+ / 8+ | default; Postgres 15+ alternativa |
| Process manager | PM2 | 5+ + pm2-logrotate | gerencia apps instalados |
| Reverse proxy | Caddy v2 | 2.7+ (xcaddy custom) | TLS + vhost dinâmico |
| API protocol | tRPC | 10+ | painel ↔ core |
| CLI framework | oclif | 4+ | core CLI |
| API server (core) | Fastify | 4+ | mais rápido que Express; tRPC adapter oficial |
| Frontend | Next.js | 15 (App Router) | panel |
| UI library | shadcn/ui + Tailwind | latest + 4 | panel |
| Auth (painel) | iron-session + Bearer aioson.com | latest | panel |
| Auth (apps) | `@aioson/auth-sdk` modo EMBEDDED | (Phase 6) | dentro do app |
| Validation | Zod | 3+ | schemas compartilhados |
| File lock | proper-lockfile | latest | port allocator |
| init system | systemd | OS-level | boot resurrection |
| TLS | Let's Encrypt (HTTP-01 default, DNS-01 opt-in) | — | via Caddy nativo |
| DNS providers (DNS-01) | Cloudflare, Route53, Hetzner DNS | v1 matrix | xcaddy plugins |
| Queue (cert retry) | Node setInterval simples → BullMQ se complexidade aumentar | — | iniciar simples |

## Folder/module structure

```
aioson-play-online/                             # repo novo (a criar)
├── apps/
│   ├── core/                                   # Phase 1 + 2 + 5 (server side)
│   │   ├── src/
│   │   │   ├── cli/                            # oclif commands
│   │   │   │   ├── commands/
│   │   │   │   │   ├── install.ts              # play-online install
│   │   │   │   │   ├── uninstall.ts
│   │   │   │   │   ├── start.ts / stop.ts / restart.ts / update.ts
│   │   │   │   │   ├── list.ts / logs.ts / status.ts
│   │   │   │   │   ├── resurrect.ts
│   │   │   │   │   └── rotate-secret.ts
│   │   │   │   └── base.ts                     # Base command class
│   │   │   ├── api/                            # tRPC server (Fastify adapter)
│   │   │   │   ├── server.ts                   # Fastify + tRPC mount 127.0.0.1:5181
│   │   │   │   ├── context.ts                  # tRPC context (auth, db)
│   │   │   │   ├── middleware/
│   │   │   │   │   └── shared-secret.ts        # X-Internal-Auth header check
│   │   │   │   └── routers/
│   │   │   │       ├── apps.ts                 # CRUD apps
│   │   │   │       ├── ports.ts                # query ports
│   │   │   │       ├── runtimes.ts             # PM2 status
│   │   │   │       ├── audit.ts                # audit log queries
│   │   │   │       ├── installations.ts        # singleton management
│   │   │   │       ├── proxy.ts                # Phase 2: Caddy bind/unbind
│   │   │   │       ├── certs.ts                # Phase 2: cert status
│   │   │   │       └── _root.ts                # appRouter merger
│   │   │   ├── port-allocator/                 # Phase 1 core lib
│   │   │   │   ├── index.ts
│   │   │   │   ├── allocator.ts                # PortAllocator class + file-lock
│   │   │   │   ├── pools.ts                    # PoolKind enum + ranges
│   │   │   │   └── bind-check.ts               # TCP listener probe
│   │   │   ├── pm2-wrapper/                    # Phase 1
│   │   │   │   ├── index.ts
│   │   │   │   ├── client.ts                   # PM2 API node-pm2 wrapper
│   │   │   │   ├── ecosystem-builder.ts        # generate .config.js per app
│   │   │   │   ├── crash-policy.ts             # 5/60s detection
│   │   │   │   └── resurrect.ts                # boot recovery
│   │   │   ├── lifecycle/                      # Phase 1
│   │   │   │   ├── install.ts                  # orchestrator (15 steps)
│   │   │   │   ├── uninstall.ts                # hard delete + cleanup
│   │   │   │   ├── update.ts                   # Phase 4 update flow
│   │   │   │   ├── rollback.ts                 # transactional best-effort
│   │   │   │   └── healthcheck.ts              # /api/health probe
│   │   │   ├── caddy/                          # Phase 2
│   │   │   │   ├── admin-client.ts             # Caddy admin API HTTP client
│   │   │   │   ├── vhost-builder.ts            # route config generator
│   │   │   │   ├── cert-jobs.ts                # retry queue
│   │   │   │   └── dns-providers/              # provider abstraction
│   │   │   │       ├── cloudflare.ts
│   │   │   │       ├── route53.ts
│   │   │   │       └── hetzner.ts
│   │   │   ├── audit/                          # Phase 1
│   │   │   │   ├── logger.ts                   # fire-and-forget audit writer
│   │   │   │   └── retention-cron.ts           # daily 03:00 UTC cleanup
│   │   │   ├── manifest/                       # Phase 5
│   │   │   │   ├── parser.ts                   # detect schema_version + parse
│   │   │   │   ├── validator.ts                # Zod + cross-field rules
│   │   │   │   └── snapshot.ts                 # save to apps.manifest_snapshot
│   │   │   ├── marketplace/                    # Phase 5 client
│   │   │   │   ├── client.ts                   # aioson.com /api/marketplace/*
│   │   │   │   ├── checksum.ts                 # SHA-256 + HMAC verify
│   │   │   │   └── tarball-downloader.ts
│   │   │   ├── db/                             # Phase 1
│   │   │   │   └── prisma-client.ts            # singleton, env-driven provider
│   │   │   ├── auth/                           # Phase 3 server-side helpers
│   │   │   │   ├── aioson-com-client.ts        # POST /api/app-auth/token
│   │   │   │   └── session-encrypt.ts          # AES-256-GCM
│   │   │   ├── env-secrets/                    # Phase 4
│   │   │   │   ├── encryption.ts               # AES-256-GCM per-secret
│   │   │   │   └── env-writer.ts               # serialize to .env file
│   │   │   ├── config.ts                       # /opt/aioson/play-online/.env reader
│   │   │   └── index.ts                        # bootstrap (API + cron + resurrect)
│   │   ├── prisma/
│   │   │   ├── schema.prisma                   # provider = env("DATABASE_PROVIDER")
│   │   │   ├── migrations-mysql/
│   │   │   └── migrations-postgresql/
│   │   ├── tests/
│   │   │   ├── unit/
│   │   │   ├── integration/                    # contra MariaDB + Postgres containerizado
│   │   │   └── e2e/                            # smoke install/uninstall full lifecycle
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── README.md
│   │
│   └── panel/                                  # Phase 3 + 4
│       ├── app/
│       │   ├── (public)/
│       │   │   ├── firstrun/page.tsx
│       │   │   ├── login/page.tsx
│       │   │   └── ownership-rejection/page.tsx
│       │   ├── (auth)/
│       │   │   ├── layout.tsx                  # sidebar + topbar
│       │   │   ├── apps/                       # Phase 3 dashboard
│       │   │   │   ├── page.tsx                # list
│       │   │   │   └── [slug]/
│       │   │   │       ├── page.tsx            # detail
│       │   │   │       ├── logs/page.tsx
│       │   │   │       ├── env/page.tsx        # edit .env
│       │   │   │       └── settings/page.tsx
│       │   │   ├── install/                    # Phase 4 wizard
│       │   │   │   └── [marketplace-slug]/
│       │   │   │       ├── step-1/page.tsx     # URL
│       │   │   │       ├── step-2/page.tsx     # envs
│       │   │   │       ├── step-3/page.tsx     # auth embedded
│       │   │   │       └── step-4/page.tsx     # review + run
│       │   │   └── settings/
│       │   │       ├── general/page.tsx
│       │   │       ├── dns-providers/page.tsx  # Phase 2 wildcard config
│       │   │       └── security/page.tsx       # 2FA/CAPTCHA placeholder
│       │   └── api/
│       │       ├── stream/install/[id]/route.ts    # SSE wizard logs
│       │       └── auth/login/route.ts             # FirstRun handler
│       ├── components/
│       │   ├── ui/                             # shadcn primitives
│       │   └── features/
│       │       ├── apps/                       # AppCard, AppActionsMenu, LogsView
│       │       ├── wizard/                     # WizardStep, FormGenerator
│       │       └── shell/                      # Sidebar, Topbar
│       ├── lib/
│       │   ├── trpc/
│       │   │   ├── client.ts                   # @trpc/next createTRPCNext
│       │   │   └── server.ts                   # server-side caller
│       │   ├── session.ts                      # iron-session config
│       │   └── i18n/
│       │       └── messages/{pt-BR,en}.json
│       ├── public/
│       ├── next.config.js
│       ├── tailwind.config.ts
│       ├── package.json
│       └── tsconfig.json
│
├── packages/
│   ├── shared/                                 # types + schemas Zod compartilhados
│   │   ├── src/
│   │   │   ├── manifest/
│   │   │   │   ├── schema-v1.ts
│   │   │   │   ├── schema-v2.ts                # Phase 5 fields novos
│   │   │   │   └── validator.ts                # cross-field rules
│   │   │   ├── trpc/
│   │   │   │   └── types.ts                    # AppRouter type export
│   │   │   ├── audit-actions.ts                # enum union
│   │   │   ├── app-status.ts                   # state machine literal types
│   │   │   └── index.ts
│   │   └── package.json
│   └── caddy-build/                            # Phase 2 helper
│       └── build.sh                            # xcaddy + DNS plugins
│
├── scripts/
│   ├── install.sh                              # curl ... | sh entry point
│   ├── uninstall.sh                            # full removal
│   └── systemd/
│       ├── aioson-play-online.service          # Node API service
│       └── pm2-aioson-play.service.template    # generated by pm2 startup
│
├── docs/
│   ├── installation.md
│   ├── api-internal.md                         # tRPC endpoints
│   ├── manifest-v2-migration.md                # Phase 5 dev guide
│   └── hostinger-homologation.md               # Phase 7 spike output
│
├── .github/
│   └── workflows/
│       ├── ci-mariadb.yml                      # cross-DB test matrix
│       ├── ci-postgres.yml
│       └── release.yml
│
├── package.json                                # workspace root + scripts
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.base.json                          # shared config
├── .gitignore
├── LICENSE                                     # MIT ou Apache 2.0 (decisão @product follow-up)
└── README.md
```

## Phase 1 — `runtime-core` architecture

### Concerns desta fase
- CLI lifecycle + API interna (tRPC) + PM2 wrapper + PortAllocator + Audit + Prisma schema

### Module mapping (entities → modules)

| Entity (do requirements) | Owner module | Responsabilidades |
|---|---|---|
| `installations` (singleton) | `src/api/routers/installations.ts` + `src/cli/commands/firstrun.ts` | criar no FirstRun, validar singleton, UUID v7 gen |
| `apps` | `src/lifecycle/{install,uninstall,update}.ts` + `src/api/routers/apps.ts` | CRUD + state machine + manifest snapshot |
| `app_ports` | `src/port-allocator/*` | allocate (file-lock + bind-check) + release on uninstall |
| `app_runtimes` | `src/pm2-wrapper/*` | sync com PM2 daemon + crash policy + restart counter |
| `install_audit_log` | `src/audit/logger.ts` + `src/audit/retention-cron.ts` | fire-and-forget write + daily cleanup 03:00 UTC |

### Service boundaries Phase 1

```
[CLI process oclif]
       │
       │ subcomandos via TS imports diretos
       ▼
[lifecycle orchestrator] ─→ [port-allocator] ─→ Prisma → DB
       │                  ─→ [pm2-wrapper]    ─→ PM2 daemon (IPC)
       │                  ─→ [audit/logger]   ─→ Prisma → DB
       │                  ─→ [marketplace]    ─→ aioson.com HTTPS
       │                  ─→ [manifest]       ─→ snapshot in DB

[Fastify HTTP server :5181 (127.0.0.1 only)]
       │
       │ tRPC routers
       ▼
   [middleware shared-secret]  ─→  [routers/*]  ─→  [lifecycle / port-allocator / audit / pm2]
                                                            ▲
                                                            │ shared
                                                            │ orchestrator (mesma instância)
[panel Next.js HTTP :3000] ──tRPC over HTTP──┘
```

### Decisões Phase 1

- **Pacote boundary**: monorepo embedded. `@aioson/play-core` standalone fica como evolução v2 se demanda real aparecer (outras runtimes, plugins de terceiros).
- **API protocol**: tRPC 10+ com Fastify adapter. Endpoint: `127.0.0.1:5181/trpc/<router>.<procedure>`. Tipos exportados via `packages/shared/trpc/types.ts` consumidos pelo painel.
- **PM2 client**: usar pacote `pm2` npm oficial (API IPC nativa). NÃO chamar `pm2` via shell — overhead + parsing.
- **Prisma cross-DB**: schema.prisma com `datasource db { provider = env("DATABASE_PROVIDER") }`; 2 pastas de migrations (`migrations-mysql/`, `migrations-postgresql/`); CI matrix testa ambos. Diferenças sintáticas: JSON vs JSONB tratado via `@db.JsonB` no Postgres + fallback string MariaDB; ENUMs via Prisma enums (suporte universal).
- **`pm2_process_id` semantics**: persistir o `name` PM2 (== slug do app). Reconciliação no resurrect cross-references `name`. Field rename pra `pm2_process_name` é nice-to-have mas não-bloqueante (compat com @analyst).
- **File lock**: `/var/lock/play-online-port-allocator.lock` via `proper-lockfile`. Stale lock detection: 30s threshold.
- **API interna shared secret**: gerado no install (`crypto.randomBytes(32).toString('base64url')`); persistido em `/opt/aioson/play-online/.env` como `INTERNAL_API_SECRET`. Painel lê env no boot. Rotação: `play-online rotate-secret` regenera + força re-login painel.

### Diretórios runtime (filesystem layout)

```
/opt/aioson/play-online/
├── apps/<slug>/                # install dir per app
├── ecosystem/<slug>.config.js  # PM2 ecosystem file per app
├── logs/<slug>/                # pm2-logrotate gerencia
│   ├── stdout.log
│   └── stderr.log
├── tarballs/                   # downloads em curso + cache
├── locks/
│   └── port-allocator.lock
├── play-online.db              # SQLite fallback se Mariadb não disponível (futuro v1.1; v1 = sempre Mariadb/Postgres)
└── .env                        # INTERNAL_API_SECRET, DATABASE_URL, DATABASE_PROVIDER, etc.

/var/log/aioson-play-online/    # logs do próprio Play Online (não dos apps)
└── core.log
```

## Phase 2 — `caddy-proxy` architecture

### Concerns
- Caddy admin API client + vhost generation + cert TLS lifecycle + retry queue

### Module mapping

| Entity | Module |
|---|---|
| `AppDomain` (Phase 2 nova) | `src/caddy/vhost-builder.ts` + Prisma model |
| `CertJob` (Phase 2 nova) | `src/caddy/cert-jobs.ts` (retry queue) |

### Service boundaries

```
[lifecycle orchestrator] ──→ [caddy/admin-client] ──HTTP POST──→ Caddy admin :2019
                         ──→ [caddy/cert-jobs]
                                 │
                                 ▼
                          [retry scheduler] ─loop→ admin-client (re-trigger cert)
```

### Decisões Phase 2

- **Caddy admin API** (não fragments Caddyfile) — pre-made sheldon. Bind 127.0.0.1:2019 (default Caddy), nunca exposto externamente.
- **xcaddy custom build**: artefato Github Release contém binário Caddy + plugins DNS (Cloudflare, Route53, Hetzner). Script `install.sh` baixa do release, não builda no VPS.
- **Cert retry queue**: implementação inicial simples com `setInterval` (1min, 5min, 30min, 1h, 6h, 24h, abandon). Promover pra BullMQ + Redis se >100 apps no VPS começarem a ser comum (v2).
- **HSTS + security headers**: aplicados via Caddy `header` directive no template do vhost. Opt-out via `manifest.disable_hsts: true`.
- **DNS-01 wildcard**: provider matrix v1 = Cloudflare + Route53 + Hetzner DNS. Credenciais cadastradas via painel Settings (Phase 3) cifradas com AES-256-GCM no DB.
- **Conflito porta 80/443**: detectado no `install.sh` standalone com `ss -tlnp | grep -E ':80|:443'`; aborta com mensagem clara se algo já escuta. **Não tenta** mover Caddy pra porta alternativa (decisão consciente — fora-do-padrão é confusing).

### Caddy admin API workflow

1. **bind(slug, hostname, port)**:
   - `POST /config/apps/http/servers/srv0/routes` com handler `reverse_proxy → 127.0.0.1:<port>`
   - Caddy auto-emite cert Let's Encrypt
   - Persiste `AppDomain` row com `caddy_route_id` (Caddy retorna)
2. **unbind(slug)**: DELETE da route via Caddy admin
3. **status(slug)**: GET config + check cert validity

---

## Phase 2 — `caddy-proxy` architecture (round 2 refinement — 2026-05-22)

> Consome `requirements-aioson-play-online.md § Phase 2 extension` (2026-05-22 @analyst round). Phase 1 está QA-aprovada (slice 13). Esta seção **estende** a anterior — fecha 3 deferred decisions, adiciona detalhamento module-level, e enumera slices pro @dev.

### Deferred decisions — fechadas

| # | Decisão | Resolução | Razão |
|---|---|---|---|
| D2-1 | Pacote retry queue (`@aioson/play-cert-jobs` standalone npm vs embedded) | **Embedded em `apps/core/src/cert-jobs/`** | Aligned com Phase 1: `@aioson/play-core` ficou embedded; sem contract stability pra extrair v1. Refactor pra pacote npm fica v2 se Caprover/Coolify plugin ecosystem materializar. |
| D2-2 | DNS provider matrix v1 (3 inicial vs expansão) | **3 providers v1.0 (Cloudflare + Route53 + Hetzner). 2 reservas v1.x condicional: DigitalOcean (top mercado VPS BR/EU) + Hostinger DNS (alinha Phase 7).** | Cobre ~80% do mercado real. Owner com tail provider roda `xcaddy build` próprio (documentado). Evita explosão da matrix de release binary. |
| D2-3 | Cert renewal detection: polling 6h vs Caddy events API webhook | **v1 = polling 6h** via `/config/apps/tls/certificates`. v1.1 migra pra `events` API se: (a) cert renewal frequency justificar sub-6h detection, ou (b) Caddy events API estabilizar (ainda novo em v2.7). | 6h é aceitável porque alertas de expiry rodam D-30. Operator pode forçar via `certs.refresh()` tRPC. Events API exige UDS/long-poll + restart-safe state — overhead pra benefício marginal v1. |

### Module structure (Phase 2 delta)

```
apps/core/src/
├── caddy/                                    # novo (Phase 2)
│   ├── admin-client.ts                       # Caddy admin API HTTP client (fetch nativo Node 22)
│   ├── route-builder.ts                      # Caddy route JSON builder (reverse_proxy + headers)
│   ├── headers.ts                            # security headers config (HSTS, XFO, XCTO, Referrer-Policy)
│   ├── proxy.ts                              # CaddyProxy orchestrator: bind/unbind/status (consome admin-client + builders)
│   ├── prisma-adapter.ts                     # AppDomain CRUD (soft remove via removed_at)
│   ├── hostname-lock.ts                      # file-lock per hostname (BR-CP-10)
│   └── index.ts
├── cert-jobs/                                # novo (Phase 2)
│   ├── policy.ts                             # backoff puro (1min, 5min, 30min, 1h, 6h, 24h) — testável s/ I/O
│   ├── scheduler.ts                          # worker polling SQL queue (in-process, 30s default)
│   ├── cert-watcher.ts                       # 6h polling pra detectar Caddy auto-renew (mesma shape do RetentionCron)
│   ├── prisma-adapter.ts                     # CertJob CRUD (UPDATE ... WHERE status='pending' row-lock)
│   └── index.ts
├── api/
│   ├── routers/
│   │   ├── proxy.ts                          # tRPC: bind/unbind/status/listDomains
│   │   └── certs.ts                          # tRPC: status/retry/abandon/refresh
│   └── services.ts                           # ganha CaddyProxy + CertJobScheduler + CertWatcher
└── cli/commands/
    ├── domain-add.ts                         # play-online domain-add <slug> <hostname>
    └── domain-rm.ts                          # play-online domain-rm <hostname>

apps/core/prisma/schema.prisma                # +2 models (AppDomain, CertJob); +6 enums em AuditAction
apps/core/prisma/migrations-mysql/            # +1 init pra Phase 2 (008_phase2_caddy)
apps/core/prisma/migrations-postgresql/       # +1 init pra Phase 2 (008_phase2_caddy)

scripts/
├── caddy-build/build.sh                      # xcaddy + plugins DNS (Cloudflare, Route53, Hetzner)
└── systemd/caddy.service                     # systemd unit pra Caddy daemon (ExecStart $CADDY_BIN run)

.github/workflows/
└── caddy-release.yml                         # build Caddy binário + DNS plugins em release tag
```

### Entity → Module mapping (round 2)

| Entity (analyst Phase 2) | Persistence module | Domain logic | tRPC router | CLI |
|---|---|---|---|---|
| `app_domains` (13 fields, soft-remove) | `caddy/prisma-adapter.ts` | `caddy/proxy.ts` (bind/unbind/status) | `api/routers/proxy.ts` | `domain-add`/`domain-rm` |
| `cert_jobs` (12 fields, retry queue) | `cert-jobs/prisma-adapter.ts` | `cert-jobs/policy.ts` + `scheduler.ts` | `api/routers/certs.ts` | — (worker autônomo) |
| `install_audit_log` enum +6 | (reuso Phase 1) | `audit/types.ts` ganha actions | (reuso Phase 1 `audit.query`) | — |

### Service boundaries (round 2)

```
[lifecycle/install.ts (Phase 1)] ──→ [CaddyProxy.bind] ──→ [admin-client] ──HTTP─→ Caddy :2019
                                                       │
                                                       └─→ [hostname-lock] (proper-lockfile)
                                                       │
                                                       └─→ [prisma-adapter] INSERT app_domains

[CaddyProxy.bind] ──(on cert timeout 90s)──→ [cert-jobs/prisma-adapter] INSERT cert_jobs
                                                       │
                                                       ▼
[Fastify boot (api/server.ts)] ──→ [CertJobScheduler] polls every 30s
                                       │
                                       ├─→ SELECT pending jobs WHERE next_retry_at <= NOW()
                                       ├─→ UPDATE status='running' (row-lock via Prisma updateMany + count)
                                       ├─→ [admin-client] re-bind route (triggers Caddy re-issue)
                                       ├─→ on success: UPDATE app_domains.cert_status='issued', audit cert_issued
                                       └─→ on fail: increment attempts, recompute next_retry_at via policy
                                       
[Fastify boot] ──→ [CertWatcher] polls every 6h ── /config/apps/tls/certificates
                                       │
                                       └─→ detect renewals → UPDATE last_renew_at + expires_at + audit cert_renewed
```

### Module contracts (signatures)

```ts
// caddy/admin-client.ts
interface CaddyAdminClient {
  postRoute(route: CaddyRoute): Promise<{ routeId: string }>;
  deleteRoute(routeId: string): Promise<void>;
  getRoute(routeId: string): Promise<CaddyRoute | null>;
  listCertificates(): Promise<Array<{ subjects: string[]; notAfter: Date; issuer: string }>>;
  reloadConfig(): Promise<void>;
}

// caddy/proxy.ts
interface CaddyProxy {
  bind(input: { slug: string; hostname: string; port: number; scheme?: 'https'|'http' }): Promise<BindResult>;
  unbind(input: { slug: string; hostname: string; actorUserId: string }): Promise<UnbindResult>;
  status(slug: string): Promise<DomainStatus[]>;
}
type BindResult = { ok: true; appDomainId: bigint; certStatus: 'issued'|'http-only-fallback' }
                | { ok: false; reason: 'hostname_taken'|'caddy_unreachable'|'invalid_hostname'; errorMessage: string };

// cert-jobs/policy.ts (pura — sem I/O)
interface RetryPolicy {
  nextDelay(attempts: number): { delayMs: number; abandon: boolean };
  // [1min, 5min, 30min, 1h, 6h, 24h]; abandon=true após attempts >= 6
}

// cert-jobs/scheduler.ts
interface CertJobScheduler {
  start(): void;       // setTimeout pra próximo poll, depois setInterval(30s)
  stop(): void;
  runNow(): Promise<void>;
}
```

### Race condition (BR-CP-10) — design

- **`hostname-lock.ts`**: usa `proper-lockfile` contra `/var/lock/play-online-caddy-<sha256(hostname)[0..12]>.lock`. SHA-256 prefix (12 chars) é cross-platform e file-system safe.
- Held durante toda a sequência `validate → admin-client.postRoute → prisma INSERT → audit log`.
- Diferentes hostnames = diferentes locks = paralelismo nativo do Caddy preservado.
- Stale lock = 30s (mesmo padrão port-allocator).

### Caddy daemon lifecycle

- **Boot:** systemd unit `caddy.service` (`After=network-online.target`, `Before=aioson-play-online.service`)
- **Config:** in-memory only via admin API. **NÃO** usa Caddyfile em disco. install.sh escreve um stub `caddy.json` mínimo apenas pra subir admin API; toda config subsequente vem via HTTP POST do core.
- **Persistence:** Caddy state (`/var/lib/caddy/`) preserva certs entre reboots — não tocar.

### Migration strategy (Phase 2)

- Schema delta segue padrão Phase 1: source-of-truth MySQL, codegen Postgres via `gen-postgres-schema.mjs`.
- Migration `008_phase2_caddy/` para cada provider (2 sets).
- Enum expansion (`AuditAction +6`): MariaDB `ALTER TABLE install_audit_log MODIFY action ENUM(...)`; Postgres `ALTER TYPE "AuditAction" ADD VALUE 'X'` × 6 (cada um commit separado por design Postgres — Prisma `migrate diff --script` faz certo).
- Partial UNIQUE em `app_domains(hostname)` WHERE `removed_at IS NULL`:
  - **Postgres:** `CREATE UNIQUE INDEX idx_app_domains_hostname_active ON app_domains(hostname) WHERE removed_at IS NULL;` (nativo)
  - **MariaDB:** Generated column `hostname_active VARCHAR(253) AS (CASE WHEN removed_at IS NULL THEN hostname ELSE NULL END) STORED` + `UNIQUE INDEX (hostname_active)`. Documentar em comentário SQL.

### Implementation sequence pro @dev (Phase 2 slices)

1. **Slice 14 — Caddy admin client** (`caddy/admin-client.ts` + tests com mock fetch + 1 contract test contra real Caddy se disponível)
2. **Slice 15 — Route builder + security headers** (`caddy/route-builder.ts` + `caddy/headers.ts` + tests snapshot)
3. **Slice 16 — Prisma schema delta** (`prisma/schema.prisma` +2 models + enum expansion; CI ganha jobs para Phase 2 migrations cross-DB; verificar idempotência)
4. **Slice 17 — CaddyProxy + hostname-lock** (`caddy/proxy.ts` + `caddy/hostname-lock.ts` + `caddy/prisma-adapter.ts`; tests com FakePrisma + mock admin-client)
5. **Slice 18 — CertJobs policy + scheduler** (`cert-jobs/policy.ts` + `cert-jobs/scheduler.ts` + `cert-jobs/prisma-adapter.ts` + tests com Clock injetável; integra no `api/services.ts`)
6. **Slice 19 — CertWatcher** (`cert-jobs/cert-watcher.ts` 6h polling + tests com Caddy admin mock)
7. **Slice 20 — tRPC routers + CLI** (`api/routers/proxy.ts` + `api/routers/certs.ts` + `cli/commands/domain-add.ts` + `domain-rm.ts` + auth tests)
8. **Slice 21 — Lifecycle integration** (Phase 1 `lifecycle/install.ts` agora chama `CaddyProxy.bind` no step 13.5 entre `pm2_start` e `finalize`; rollback handler `caddy_unbind`)
9. **Slice 22 — xcaddy build + install.sh integration** (`scripts/caddy-build/build.sh` + GitHub Actions release pipeline; `install.sh` baixa binário pré-buildado em vez de `apt install caddy`)
10. **Slice 23 — systemd unit Caddy + port conflict detection** (`scripts/systemd/caddy.service` + install.sh `ss -tlnp` pre-check + abort message)
11. **Slice 24 — E2E binary tests C3 + C4** (`tests/e2e/caddy-bind.test.ts` contra Let's Encrypt **staging** + `tests/e2e/caddy-fallback.test.ts` com outbound block simulation; ambos gated por `E2E_CADDY=1`)
12. **Slice 25 — Phase 2 dossier + harness contract update** (update `phase_2_summary` igual fizemos pra Phase 1)

> @dev pode rodar slices 14-15 em paralelo (independentes); 16 destrava 17; 17 destrava 18; 18 destrava 19. 20-21 são sequenciais. 22-23 podem rodar em paralelo com 14-21 (são ops/infra). 24 é a última.

### Cross-cutting concerns (Phase 2 additions)

- **Auth:** tRPC routers Phase 2 herdam `protectedProcedure` (X-Internal-Auth) do Phase 1. Nada novo.
- **Observability:** mesma stack — audit log para todos os bind/unbind/cert_* + Caddy stdout/stderr capturado via journald (systemd unit).
- **Error handling:** novos error codes na `AppError` enum: `hostname_taken`, `caddy_unreachable`, `cert_issuance_timeout`, `dns_provider_misconfigured`, `port_80_443_conflict`.
- **Rate limiting:** Caddy admin API local não precisa rate limit (loopback). Public-facing rate limiting fica em Phase 3 (Caddy `rate_limit` directive global).

### Harness contract impact (Phase 2)

Após implementação Phase 2, atualizar `harness-contract.json`:
- `phase_2_summary` block (igual `phase_1_summary`)
- C3 → `green` quando slice 24 `caddy-bind.test.ts` passar em CI (Let's Encrypt staging)
- C4 → `green` quando `caddy-fallback.test.ts` passar
- C15 → `green` (era `documented`) — install.sh agora cobre Caddy também, satisfazendo "Node+PM2+Caddy+MariaDB+Play Online sem erro"

### Gate B (Phase 2) — status

> **Gate B (Phase 2):** Architecture aprovada. @ux-ui pode pular (Phase 2 backend-only — Phase 3 será o próximo design pass). **@dev pode arrancar slice 14 imediatamente.**

## Phase 3 — `panel-ui-core` architecture

### Concerns
- Next.js painel + Bearer aioson.com auth + dashboard + per-app actions + logs view + edit `.env`

### Module mapping

| Entity | Module |
|---|---|
| `OwnerSession` (Phase 3 nova) | `apps/panel/lib/session.ts` (iron-session + DB persistence) |

### Service boundaries

```
[browser]
   │
   ▼
[Next.js panel :3000]
   │
   ├─ (auth middleware) ─→ iron-session cookie ─→ OwnerSession DB → Bearer aioson.com
   │
   ├─ (RSC / Server Actions) ─→ tRPC server caller ──127.0.0.1:5181──→ core API
   │
   └─ (SSE Route Handler) ─→ pipeOnce → wizard logs from core lifecycle

[aioson.com] ←─── HTTPS Bearer ──── panel (login + Bearer refresh)
```

### Decisões Phase 3

- **Stack**: Next.js 15 App Router + RSC + Server Actions + shadcn/ui + Tailwind 4. SEM client-side state management (Redux/Zustand) — RSC + tRPC + URL state cobrem 95%.
- **Session storage**: iron-session cookie httpOnly Secure SameSite=Lax armazena só `session_id`. Bearer aioson.com cifrado AES-256-GCM no DB (`owner_sessions.bearer_encrypted`). Key derivada de `INTERNAL_API_SECRET` + nonce.
- **Modo degradado aioson.com offline**: handler em `lib/aioson-com-client.ts` com timeout 30s e circuit breaker. Owner já logado continua acessando dashboard (Bearer cached não-expirado); novos logins mostram mensagem.
- **Theme**: `next-themes` (defacto). Skill `aioson-play-os-ui` precisa **derivada light** (deferida pra @ux-ui — Phase 3 design pass).
- **i18n**: `next-intl` (App Router compatível) ou Next.js native — escolher conforme stability em Next.js 15. Estrutura `lib/i18n/messages/{pt-BR,en}.json` espelhando desktop.
- **Logs streaming**: SSE via `app/api/stream/logs/[slug]/route.ts`. Backpressure: throttle 100 events/sec. Fallback long-polling se SSE falhar.

## Phase 3 — `panel-ui-core` architecture (round 2 refinement — 2026-05-23)

> Consome `requirements-aioson-play-online.md § Phase 3 extension` (2026-05-23 @analyst round). Phase 2 está QA-aprovada (slice 26). Esta seção **estende** a anterior — fecha as 3 deferred decisions principais + 4 secundárias, adiciona detalhamento module-level, e enumera slices pro @dev.

### Deferred decisions — fechadas

| # | Decisão | Resolução | Razão |
|---|---|---|---|
| D3-1 | Session storage carrying mode (cookie payload) | **iron-session signed cookie carregando APENAS `{ session_id }`. Bearer fica DB-side cifrado AES-256-GCM.** | Cookie 4KB limit não comporta Bearer JWT robusto (esp. multi-claim). iron-session signature default cobre CSRF basic; Next.js Server Actions têm CSRF protection nativa via origin check. Sem token CSRF separado. |
| D3-2 | i18n library + routing strategy | **`next-intl` cookie-based** (locale via cookie `aioson_locale`, URL NÃO muda — `/apps` para ambos pt-BR e en). | Path-based routing (`/pt-BR/apps`) bloqueia shareable URLs entre operadores em devices diferentes. Cookie-based preserva URL semantics + permite SSR seamless. `next-intl` é o defacto para Next.js 15 (replaced `next-i18next` deprecated). |
| D3-3 | Logs streaming strategy | **Polling 5s default + feature flag `PANEL_LOG_STREAMING=sse` opt-in.** SSE upgrade real (com backpressure + auto-reconnect) fica v1.1 — out-of-scope Phase 3. | Polling é simpler, robusto, sem long-lived connections. 5s lag aceito (logs view não é tail -f real-time crítico). SSE flag prepara o terreno; impl real virá quando demand for justificar. |
| D3-4 | AES-GCM key derivation params | **HKDF-SHA256(`INTERNAL_API_SECRET`, salt=`bearer_iv`, info=`"aioson-play-online/owner-session/v1"`)**. Salt = per-session 12-byte IV (já existe pro GCM nonce — reuso). | HKDF requer salt + info pra binding; reusar IV como salt evita armazenar 3 campos cripto separados. Versionado via "v1" prefix em info — futuro key rotation troca pra "v2" sem ambiguidade. |
| D3-5 | Theme zero-flash strategy | **Server Component layout lê `cookies()` antes do render + injeta `data-theme={theme}` no `<html>`. `next-themes` provider client-side faz sync mas não causa flash porque server já enviou HTML correto.** | Single source of truth (cookie). `next-themes` standalone tem flicker em Next.js App Router; cookie-SSR combo é a solução documented oficial. |
| D3-6 | Empty state UX (`/apps` quando 0 apps) | **Single centered card: ícone + heading + body text + primary CTA `Install your first app` (link pra wizard Phase 4) + secondary link `Browse marketplace` (link externo aioson.com).** | Anti-pattern: dashboard vazia com zero affordance. Single CTA forte > 3 CTAs fracos. Browse marketplace é safety valve pra owner discovery. |
| D3-7 | 401 handler retry budget | **1 retry only, sem backoff.** Se retry falha → modal "sessão expirada — recarregue a página" (preserva URL em `?next=encoded`). | Auth não deveria ser flaky. Exponential backoff em 401 mascara bug real. Modal degradado dá agência ao operator. |

### Module structure (Phase 3 delta)

```
apps/panel/                                          # Phase 3 + 4
├── app/                                             # Next.js 15 App Router
│   ├── layout.tsx                                   # root: HTML + data-theme SSR + ThemeProvider + i18n provider
│   ├── page.tsx                                     # / — redirect AC-PUC-01 (firstrun/login/apps)
│   ├── error.tsx                                    # global error boundary (no stack trace)
│   ├── not-found.tsx                                # 404 page
│   ├── firstrun/page.tsx                            # /firstrun (AC-PUC-02)
│   ├── login/page.tsx                               # /login (AC-PUC-04)
│   ├── login/ownership-rejection/page.tsx           # /login/ownership-rejection (AC-PUC-03)
│   ├── (panel)/                                     # auth-gated layout group
│   │   ├── layout.tsx                               # session check + ShellLayout (sidebar+header)
│   │   ├── error.tsx                                # panel-scoped error boundary
│   │   ├── apps/
│   │   │   ├── page.tsx                             # /apps dashboard (AC-PUC-06)
│   │   │   ├── [slug]/
│   │   │   │   ├── page.tsx                         # /apps/:slug detail + per-app actions (AC-PUC-07)
│   │   │   │   ├── logs/page.tsx                    # /apps/:slug/logs (AC-PUC-08)
│   │   │   │   └── env/page.tsx                     # /apps/:slug/env (AC-PUC-09)
│   │   ├── settings/page.tsx                        # /settings (read-only v1)
│   │   └── domains/page.tsx                         # /domains (Phase 2 surface — list AppDomain)
│   └── api/                                         # Route Handlers (não tRPC)
│       ├── auth/
│       │   ├── firstrun/route.ts                    # POST FirstRun → Installation + OwnerSession
│       │   ├── login/route.ts                       # POST login → OwnerSession
│       │   └── logout/route.ts                      # POST logout → revoke + clear cookie
│       └── logs/[slug]/route.ts                     # GET logs (polling default; SSE opt-in via flag)
├── components/
│   ├── ui/                                          # shadcn primitives (Button, Input, Card, etc.)
│   └── features/                                    # domain-specific
│       ├── ShellLayout.tsx                          # outer shell (sidebar + topbar + main slot)
│       ├── Sidebar.tsx                              # left nav (Apps, Settings, Domains, Logs)
│       ├── Topbar.tsx                               # hostname + UserMenu + LocaleSwitcher + ThemeToggle
│       ├── UserMenu.tsx                             # dropdown owner email + logout + theme + locale
│       ├── LocaleSwitcher.tsx                       # pt-BR ↔ en toggle
│       ├── ThemeToggle.tsx                          # light ↔ dark toggle
│       ├── AppStatusCard.tsx                        # main UX differentiator — process+URL+cert in 1 card
│       ├── AppActionsMenu.tsx                       # per-app dropdown (start/stop/restart/logs/env/uninstall)
│       ├── UninstallConfirm.tsx                     # typed-confirm modal (AC-PUC-07)
│       ├── LiveLogPane.tsx                          # log viewer (polling 5s; virtual scroll; filter; download)
│       ├── EnvFormGenerator.tsx                     # .env editor with secret mask + reveal toggle
│       ├── EmptyState.tsx                           # 0 apps state card
│       ├── DegradedBanner.tsx                       # aioson.com offline banner persistente
│       └── OwnershipRejection.tsx                   # rejection page layout
├── lib/                                             # Server-side helpers (NÃO bundle pro client)
│   ├── session.ts                                   # iron-session config (cookie name, password, ttl)
│   ├── session-store.ts                             # DB CRUD owner_sessions (Prisma) + cleanup helper
│   ├── crypto.ts                                    # AES-256-GCM encrypt/decrypt Bearer + HKDF helper
│   ├── aioson-com-client.ts                         # POST /api/app-auth/token + circuit breaker stateful
│   ├── internal-api.ts                              # fetch client → 127.0.0.1:5181/trpc + X-Internal-Auth
│   ├── trpc-types.ts                                # re-export AppRouter type from apps/core (type-only)
│   ├── auth-actions.ts                              # Server Actions: firstRun, login, logout
│   ├── app-actions.ts                               # Server Actions: start/stop/restart/uninstall/saveEnv
│   ├── theme.ts                                     # theme cookie read/write helpers
│   ├── logs-poller.ts                               # client-side polling hook (use client)
│   └── env-mask.ts                                  # secret detection (regex KEY=value heuristic)
├── i18n/
│   ├── messages/
│   │   ├── pt-BR.json                               # default — paridade com Play desktop keys
│   │   └── en.json
│   ├── routing.ts                                   # next-intl config (cookie strategy, no path prefix)
│   └── request.ts                                   # next-intl server-side config
├── middleware.ts                                    # Next.js middleware: locale resolution only (session check em RSC layout)
├── next.config.ts
├── tailwind.config.ts
├── postcss.config.js
├── tsconfig.json
└── package.json                                     # Phase 1 slice 1 já scaffolded
```

### Entity → Module mapping (round 2)

| Entity (analyst Phase 3) | Persistence module | Domain logic | Route Handler | UI consumer |
|---|---|---|---|---|
| `owner_sessions` (13 fields, soft-remove via revoked_at) | `lib/session-store.ts` (Prisma direct — sem repository pattern; MEDIUM ainda não justifica) | `lib/session.ts` + `lib/crypto.ts` (AES-GCM/HKDF) + `lib/auth-actions.ts` | `app/api/auth/{firstrun,login,logout}/route.ts` | `app/firstrun/page.tsx`, `app/login/page.tsx`, `(panel)/layout.tsx` |
| `install_audit_log` (+5 actions Phase 3) | (reuso Phase 1 — via tRPC `audit.query`) | `lib/internal-api.ts` chamando audit router | — | `(panel)/settings/page.tsx` (futuro v1.1 viewer) |

### Service boundaries (round 2)

```
[browser]
   │ cookie aioson_session (signed { session_id })
   ▼
[Next.js panel :3000 — Caddy reverse proxy]
   │
   ├─→ (RSC layout (panel)/layout.tsx) — server-side session check
   │   ├─→ [lib/session.ts getSession()] reads cookie via iron-session
   │   ├─→ [lib/session-store.ts findActiveBySessionId(id)] Prisma query
   │   ├─→ if null OR expired/revoked → redirect /login
   │   └─→ pass session to children RSC
   │
   ├─→ (Server Actions lib/app-actions.ts) — per-app start/stop/restart/uninstall/saveEnv
   │   ├─→ session check (mesma chain)
   │   ├─→ [lib/internal-api.ts] fetch http://127.0.0.1:5181/trpc/apps.{action}
   │   │      headers: X-Internal-Auth: ${INTERNAL_API_SECRET}
   │   └─→ revalidatePath('/apps')
   │
   ├─→ (Server Actions lib/auth-actions.ts) — firstRun/login/logout
   │   ├─→ [lib/aioson-com-client.ts] POST aioson.com /api/app-auth/token
   │   │      timeout 30s + circuit breaker (3 falhas/60s open)
   │   ├─→ [lib/crypto.ts] encrypt(Bearer, INTERNAL_API_SECRET, bearer_iv)
   │   ├─→ [lib/session-store.ts] create OwnerSession row
   │   ├─→ [iron-session] set cookie { session_id }
   │   └─→ audit panel_login via lib/internal-api.ts → audit router
   │
   └─→ (Client polling lib/logs-poller.ts → app/api/logs/[slug]/route.ts)
       ├─→ session check (route handler middleware)
       ├─→ Phase 1 CLI/lib lê pm2-logrotate files
       └─→ JSON { lines: [...], cursor }

[aioson.com] ←──── HTTPS POST Bearer ──── [lib/aioson-com-client.ts] (login + refresh)
                                          circuit breaker em-memory (process restart resets)
```

### Module contracts (signatures)

```ts
// lib/session.ts
interface SessionData { session_id: string }
export const sessionOptions: IronSessionOptions = {
  cookieName: 'aioson_session',
  password: process.env.INTERNAL_API_SECRET!,  // reuses 32-byte secret
  cookieOptions: { secure: true, sameSite: 'lax', httpOnly: true },
};
export async function getSession(): Promise<IronSession<SessionData>>;
export async function requireSession(): Promise<OwnerSessionRecord>;  // throws redirect /login

// lib/session-store.ts
interface OwnerSessionStore {
  create(input: { ownerUserId: string; bearerEncrypted: string; bearerIv: string; bearerAuthTag: string; expiresAt: Date; userAgent?: string; ipAddress?: string }): Promise<OwnerSessionRecord>;
  findActiveBySessionId(sessionId: string): Promise<OwnerSessionRecord | null>;
  revoke(id: bigint): Promise<void>;
  touchLastSeen(id: bigint): Promise<void>;  // throttled 60s
  cleanup(now: Date): Promise<{ revokedDeleted: number; expiredDeleted: number }>;
}

// lib/crypto.ts
export function encryptBearer(plaintext: string, secret: string): {
  ciphertext: string;  // base64
  iv: string;          // base64 (12 bytes)
  authTag: string;     // base64 (16 bytes)
};
export function decryptBearer(input: { ciphertext: string; iv: string; authTag: string }, secret: string): string;
// HKDF-SHA256 derivation internally: key = HKDF(secret, iv, "aioson-play-online/owner-session/v1")

// lib/aioson-com-client.ts
interface AiosonComClient {
  exchangeCredentials(email: string, password: string): Promise<{ ok: true; bearer: string; payload: BearerPayload } | { ok: false; reason: 'invalid_credentials' | 'aioson_com_unavailable' | 'unknown'; errorMessage: string }>;
  refreshBearer(bearer: string): Promise<{ ok: true; bearer: string; payload: BearerPayload } | { ok: false; reason: 'expired' | 'aioson_com_unavailable'; errorMessage: string }>;
  health(): { isOpen: boolean; failures: number };  // circuit breaker state inspector
}

// lib/internal-api.ts
export async function tRPC<T>(procedure: string, input: unknown): Promise<T>;
// fetch http://127.0.0.1:5181/trpc/${procedure} + X-Internal-Auth

// lib/auth-actions.ts (Server Actions)
'use server';
export async function firstRunAction(formData: FormData): Promise<{ ok: true } | { ok: false; reason: string; errorMessage: string }>;
export async function loginAction(formData: FormData): Promise<{ ok: true; redirect: string } | { ok: false; ... }>;
export async function logoutAction(): Promise<void>;  // always redirects /login

// lib/app-actions.ts (Server Actions)
'use server';
export async function startAppAction(slug: string): Promise<{ ok: true; status: AppStatus } | { ok: false; ... }>;
// ... stop/restart/uninstall/saveEnv
```

### Auth middleware vs RSC layout — decisão

`middleware.ts` em Next.js 15 roda em Edge runtime — **Prisma client não funciona** (Edge não suporta TCP DB connections sem driver adapter). 

**Decisão:** session check fica no **RSC layout `(panel)/layout.tsx`** (Node.js runtime, Prisma OK). `middleware.ts` é apenas pra **locale resolution** (`next-intl` requirement). Trade-off aceito: RSC re-query DB a cada navegação (cacheable via React `cache()` helper).

### Theme zero-flash strategy

```tsx
// app/layout.tsx (Server Component)
import { cookies } from 'next/headers';
export default async function RootLayout({ children }) {
  const theme = (await cookies()).get('aioson_theme')?.value ?? 'light';
  return (
    <html lang="pt-BR" data-theme={theme} suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="data-theme" defaultTheme={theme}>
          <NextIntlClientProvider locale={...} messages={...}>
            {children}
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
```

`data-theme` attribute é setado server-side ANTES da hidration. `next-themes` ThemeProvider apenas sincroniza state client-side. Sem flash possível porque o tema correto está no HTML inicial.

### i18n cookie-based — sem URL prefix

```ts
// i18n/routing.ts
import { defineRouting } from 'next-intl/routing';
export const routing = defineRouting({
  locales: ['pt-BR', 'en'],
  defaultLocale: 'pt-BR',
  localePrefix: 'never',  // URL fica /apps, não /pt-BR/apps
  localeCookie: { name: 'aioson_locale' },
});

// middleware.ts
export default createMiddleware(routing);  // resolve locale via cookie, sem redirect
```

### Cross-cutting concerns

| Concern | Approach |
|---|---|
| Auth gate | RSC layout `(panel)/layout.tsx` chama `requireSession()` — redirect /login se falha. Re-query DB a cada navegação (cacheable via `cache()`). |
| CSRF | Next.js Server Actions têm origin check nativo. iron-session signed cookie. Sem token CSRF separado. |
| Bearer encryption | AES-256-GCM via Node `crypto.createCipheriv('aes-256-gcm', ...)`. HKDF via `crypto.hkdfSync`. Versioned via info field. |
| Modo degradado | `lib/aioson-com-client.ts` circuit breaker (`opossum`-like custom impl — sem dep extra; ~30 LOC). State em-memory, reset on process restart. |
| Internal API exposure | API interna NÃO bundleada no Next.js. Painel chama via `fetch('http://127.0.0.1:5181/trpc/...')` em Server-only code (lib/internal-api.ts). Client Components NUNCA chamam direto. |
| Logs streaming | Polling 5s padrão. Route handler `/api/logs/[slug]` lê pm2-logrotate files via lib/internal-api → audit log query. SSE opt-in flag stub (404 v1). |
| Theme zero-flash | RSC layout reads cookie → `data-theme` no `<html>` (SSR). ThemeProvider client-side sync. |
| i18n | next-intl cookie-based, sem URL prefix. Server Components usam `getTranslations()`. Client Components usam `useTranslations()`. |
| Error boundaries | `app/error.tsx` global. `(panel)/error.tsx` panel-scoped. Genérico — sem stack trace exposed. |
| Empty states | `<EmptyState />` component reusável. /apps zero-state primary CTA + secondary marketplace link. |
| 401 retry | 1 retry only (não backoff). Modal "sessão expirada — recarregue" preservando URL em `?next=`. |
| Session cleanup | `RetentionCron` (Phase 1) ganha 1 hook adicional: `OwnerSessionStore.cleanup()` no mesmo tick 03:00 UTC. |
| Audit emit | Server Actions chamam `tRPC('audit.create')` para emitir panel_* events (Phase 1 audit router já existe). |

### Migration strategy (Phase 3)

- Schema delta segue padrão Phase 1+2: source-of-truth MySQL, codegen Postgres via `gen-postgres-schema.mjs`.
- Migration `0003_phase3_panel/` para cada provider (2 sets).
- Enum expansion (`AuditAction +5`): MariaDB MODIFY com lista full; Postgres ALTER TYPE ADD VALUE × 5 (statements separados).
- Partial UNIQUE em `owner_sessions(revoked_at)` WHERE NOT NULL = não-essencial (rows revoked são raras); usar plain INDEX nos dois providers — simpler.

### Implementation sequence pro @dev (Phase 3 slices)

11 slices planejadas (27-37). Ordem respeitando dependencies; algumas paralelizáveis.

1. **Slice 27 — UX shell** (`app/layout.tsx` + `(panel)/layout.tsx` + ShellLayout + Sidebar + Topbar + UserMenu + LocaleSwitcher + ThemeToggle + theme cookie SSR + i18n routing). Sem auth ainda — stubs. Tests: snapshot do shell + theme cookie round-trip.
2. **Slice 28 — Crypto + Session lib** (`lib/crypto.ts` AES-GCM/HKDF + `lib/session.ts` iron-session config + `lib/session-store.ts` Prisma CRUD + Prisma schema delta `owner_sessions` + migrations `0003_phase3_panel/`). Tests: crypto round-trip + session store CRUD + cleanup retention.
3. **Slice 29 — aioson-com client** (`lib/aioson-com-client.ts` fetch + circuit breaker + tests; mock aioson.com via MSW ou stub).
4. **Slice 30 — Auth flow FirstRun + Login** (`app/firstrun/page.tsx` + `app/login/page.tsx` + `lib/auth-actions.ts` + `app/api/auth/{firstrun,login,logout}/route.ts` + `OwnershipRejection`). Tests: happy path FirstRun + Login + Ownership rejection + degraded mode + AC-PUC-01..05.
5. **Slice 31 — Dashboard `/apps`** (`(panel)/apps/page.tsx` RSC + AppStatusCard + AppActionsMenu + EmptyState + auto-refresh 5s polling + AC-PUC-06,15).
6. **Slice 32 — Per-app actions** (`lib/app-actions.ts` Server Actions start/stop/restart/uninstall + UninstallConfirm typed modal + AC-PUC-07).
7. **Slice 33 — Logs view** (`(panel)/apps/[slug]/logs/page.tsx` + `LiveLogPane` + `lib/logs-poller.ts` + Route Handler `/api/logs/[slug]` polling 5s + SSE feature flag stub + AC-PUC-08).
8. **Slice 34 — Edit .env** (`(panel)/apps/[slug]/env/page.tsx` + `EnvFormGenerator` + secret mask/reveal + Server Action saveEnv + restart warning + AC-PUC-09).
9. **Slice 35 — Settings + Domains read-only** (`(panel)/settings/page.tsx` + `(panel)/domains/page.tsx` — Phase 2 surface read view).
10. **Slice 36 — i18n keys complete** (paridade pt-BR + en com Play desktop key-by-key + script de check).
11. **Slice 37 — Phase 3 closing** (`harness-contract.json phase_3_summary.status=ready_for_qa` + dossier consolidation + spec slice 37 entry).

> @dev pode rodar slice 27 (shell) + slice 28 (crypto/session) em paralelo (independentes). 29 depende de 28 (lib infra). 30-34 sequenciais (cada um precisa do anterior). 35-36 paralelos com 33-34. 37 é o último.

### Notes for @ux-ui (Phase 3 design pass — light variant)

@ux-ui slice 1 já especificou 11 telas + 9 componentes + tokens light. Falta:
- **`aioson-play-os-ui` skill — derivada light propriamente dita** (tokens.json + components.json + patterns.md). Slice paralela com @dev iniciando 27-29 (@dev usa tokens stub até skill light pronta).
- **AppStatusCard mock** com states issued/pending/failed/http_only_fallback/installing/error/stopped (8 states × 2 themes = 16 visual variants).
- **EmptyState card** mockup (light + dark).
- **DegradedBanner** state visual.

@ux-ui handoff: produzir `.aioson/installed-skills/aioson-play-os-ui/themes/light/{tokens,components,patterns}.json`. @dev consome via Tailwind config + CSS variables.

### Non-goals Phase 3 (explicit)

- ❌ Install wizard — Phase 4
- ❌ 2FA / TOTP — deferred pré-release
- ❌ CAPTCHA login — deferred (Caddy `rate_limit` cobre brute-force básico v1)
- ❌ Per-app log streaming SSE real — polling 5s v1; SSE upgrade v1.1
- ❌ Backup automático DB painel — operator manual v1
- ❌ Marketplace browse embedded — link externo aioson.com v1
- ❌ Sessions list CLI — out-of-scope
- ❌ Audit log UI viewer — read API exists (Phase 1 audit.query); UI viewer v1.1
- ❌ i18n locales adicionais — apenas pt-BR + en v1
- ❌ Multi-user painel — owner-only v1 (single-tenant per VPS)

> **Gate B (Phase 3):** Architecture approved. @ux-ui pode produzir light variant em paralelo. **@dev pode arrancar slice 27 imediatamente** (shell layout NÃO depende de light variant — tokens são CSS variables substituíveis).

## Phase 4 — `install-wizard` architecture

### Concerns
- Multi-step state machine + form generator + DNS validation + cancel-install + SSE wizard logs

### Module mapping

| Entity | Module |
|---|---|
| `InstallSession` (Phase 4 nova) | `src/api/routers/install-session.ts` (core) + `apps/panel/components/features/wizard/*` (UI) |
| `EnvSecret` (Phase 4 nova) | `src/env-secrets/encryption.ts` (cifra) + Prisma model |

### Service boundaries

```
[panel wizard UI]
   │ navega entre steps via URL params + Server Actions
   ▼
[InstallSession router (tRPC)] ──→ [lifecycle/install orchestrator]
   │                                       │
   │ SSE events back                       │
   │                                       ▼
   │                              [marketplace client] ─→ aioson.com
   │                              [npm ci + build + migrate + grava .env + PM2 start + Caddy bind]
   │                                       │
   │                                       │ each step emits SSE event
   │                                       ▼
   └────────────────────────────────  [SSE channel via Fastify SSE plugin]
```

### Decisões Phase 4

- **State machine**: lib `xstate` v5 com persistence em DB (`install_sessions` table). Estado inclui `step`, `form_data` (JSON cifrado pra campos sensíveis), `cleanup_handlers` stack.
- **`.env.example` parser**: implementação própria — reconhece `# SECRET KEY=description`, `# === Section ===`, `# Comment`. Não usar `dotenv` (não preserva comments).
- **AES-256-GCM per-secret**: key derivada via PBKDF2 do `INTERNAL_API_SECRET` + nonce per-secret salvo junto.
- **DNS validation**: `dns.promises.resolve4(hostname)` → compara com IP do VPS. 3 estados (success/warning/error) com UX explícita.
- **Cancel-install**: cada step do orchestrator registra "undo handler"; cleanup invoca em ordem reversa. Cancel pré-confirm = zero side-effects (xstate cancela sem invocar handlers); cancel pós-confirm = best-effort.
- **Health check pós-install**: probe `GET /api/health` OU `/api/aioson-play` em loop até 120s. Timeout = install com `warning`, mas não falha.
- **SSE**: Fastify SSE plugin (`fastify-sse-v2`). Painel consome via `EventSource` browser nativa.

## Phase 4 — `install-wizard` architecture (round 2 refinement — 2026-05-25)

> Resolve 4 decisões pendentes flagadas pelo @analyst após requirements Phase 4. Corrige alinhamento cripto. Supersede decisões genéricas da seção anterior quando conflitam.

### D4-1 — SSE routing: Next.js Route Handler proxy

**Decision:** SSE streama via Next.js Route Handler (`app/api/install/stream/route.ts`), que atua como proxy do endpoint core Fastify (`/trpc/install.stream` subscription ou SSE endpoint dedicado em `/install/events/:sessionId`).

**Rationale:**
- `INTERNAL_API_SECRET` permanece server-side (browser NUNCA fala com :5181 diretamente) — pattern consistente com `lib/internal-api.ts`.
- Route Handler usa `ReadableStream` + `TextEncoder` para pipe de eventos; overhead mínimo (apenas forward).
- Auth: Route Handler valida OwnerSession cookie + `install_sessions.owner_user_id` match ANTES de abrir o pipe ao core.
- Reconnect: client envia `Last-Event-ID` header → Route Handler repassa ao core → core faz `SELECT FROM install_session_logs WHERE seq > ?`.

**Core side:** endpoint Fastify dedicado `GET /install/events/:sessionId` (fora do tRPC umbrella — SSE não é query/mutation; tRPC v11 subscriptions são WebSocket-only). Protected por `X-Internal-Auth`. Fastify `reply.raw.write()` + `text/event-stream` content-type.

**Panel side:** `EventSource` browser nativa apontando para `/api/install/stream?sessionId=<id>`. Sem library extra.

### D4-2 — State machine: hand-rolled enum + transition map

**Decision:** NÃO usar XState. Implementar com `canTransition(current, action)` + transition map puro — mesmo pattern de `apps/core/src/lifecycle/state-machine.ts` (Phase 1 slice 13).

**Rationale:**
- Wizard é essencialmente linear (url → envs → auth? → review → installing → done/error/cancelled).
- Única branch não-trivial é cancel (qualquer step → cancelled).
- XState v5 = ~30KB bundle + learning curve + persistence adapter. Overkill para 8 estados e ~12 transições.
- Pattern já testado e aprovado pelo QA em Phase 1.

**Implementation:**
```typescript
// apps/core/src/install-wizard/state-machine.ts
type WizardStep = 'url' | 'envs' | 'auth' | 'review' | 'installing' | 'done' | 'cancelled' | 'error';
type WizardAction = 'advance' | 'cancel' | 'start_install' | 'complete' | 'fail' | 'retry';

const TRANSITIONS: Record<WizardStep, Partial<Record<WizardAction, WizardStep>>> = {
  url:        { advance: 'envs', cancel: 'cancelled' },
  envs:       { advance: 'auth', cancel: 'cancelled' },  // auth ou review depende de requires_auth_embedded
  auth:       { advance: 'review', cancel: 'cancelled' },
  review:     { start_install: 'installing', cancel: 'cancelled' },
  installing: { complete: 'done', fail: 'error', cancel: 'cancelled' },
  error:      { retry: 'installing', cancel: 'cancelled' },
  done:       {},
  cancelled:  {},
};
```

`envs.advance` resolve pra `review` quando `requires_auth_embedded === false` (runtime check, não na tabela estática).

### D4-3 — Session ID storage: iron-session payload extension

**Decision:** Estender `PanelSessionData` com `installSessionId?: string`. Cookie iron-session já existe; adicionar um campo opcional é zero-overhead.

**Rationale:**
- Cookie já é signed + httpOnly + SameSite=lax — seguro contra tamper.
- Auto-expires com a sessão (não precisa de cleanup dedicado).
- Nenhum cookie extra, nenhum query param persistente (URL limpa).
- Wizard resume: `getSession().installSessionId` → lookup `install_sessions`.

**Interface:**
```typescript
// apps/panel/lib/session.ts (extend)
export interface PanelSessionData {
  sessionId?: string;
  installSessionId?: string;  // D4-3: wizard session tracking
}
```

Clear do `installSessionId` quando wizard finaliza (done/cancelled/error) via Server Action `completeWizardAction`.

### D4-4 — Database provisioning: same server, scoped grants

**Decision:** Wizard cria DB + user no mesmo MariaDB/Postgres que hospeda o Play Online. Sem Docker container separado.

**Rationale:**
- Simplicidade v1: `CREATE DATABASE` + `CREATE USER` + `GRANT ALL ON db.* TO user` é atômico e reversível (`DROP DATABASE`, `DROP USER`).
- Operator já gerencia backups do servidor inteiro — DB do app vive ao lado do DB do Play Online.
- Docker/container isolation é escalação de complexidade que pertence à Phase 7 (Hostinger homologation).
- Cleanup no uninstall: `DROP DATABASE aioson_app_<slug>` + `DROP USER aioson_app_<slug>` (se `managed_db: true` no manifest_snapshot metadata).

**Naming convention:**
- DB: `aioson_app_<slug>` (underscores no slug hyphen: `my-app` → `aioson_app_my_app`)
- User: `aioson_app_<slug>` (mesmo)
- Password: 24 chars `crypto.randomBytes(18).toString('base64url')`

**Implementation location:** `apps/core/src/install-wizard/db-provisioner.ts` — módulo isolado com interface `DbProvisionerLike` para testes com stub.

### D4-5 — Crypto alignment: HKDF-SHA256 (corrige PBKDF2 anterior)

**Decision:** Form data encryption usa HKDF-SHA256 (mesmo padrão de `apps/panel/lib/crypto.ts` Phase 3), NÃO PBKDF2 como mencionado na architecture anterior.

**Rationale:**
- Phase 3 já implementou e testou AES-256-GCM + HKDF-SHA256 com 10 unit tests.
- Reutilizar `encryptBearer`/`decryptBearer` diretamente (renomear não necessário — a API é genérica o suficiente).
- HKDF info tag versionada: `"aioson-play-online/install-session/v1"` (distinta da session tag `"aioson-play-online/owner-session/v1"`).
- Consistência interna > performance teórica marginal de PBKDF2 em cenários que não se aplicam aqui (não há brute-force contra form data cifrado at-rest).

### Módulos novos Phase 4 (concrete tree)

```
apps/core/src/install-wizard/
├── state-machine.ts          — D4-2: canTransition + types
├── session-store.ts          — CRUD install_sessions (Prisma)
├── log-emitter.ts            — append to install_session_logs + SSE event shape
├── dns-probe.ts              — BR-IW-02: dns.resolve4 + IP comparison
├── env-example-parser.ts     — BR-IW-04: parse .env.example with sections/secrets/comments
├── db-provisioner.ts         — D4-4: CREATE DATABASE/USER, DROP on cleanup
├── resource-estimator.ts     — BR-IW-07: heuristic RAM/disk/CPU
├── marketplace-client.ts     — BR-IW-08: download tarball + checksum verify
├── orchestrator.ts           — main pipeline: download → checksum → extract → npm → build → migrate → env → pm2 → caddy → health
└── index.ts                  — re-exports

apps/core/src/api/routers/
└── install-wizard.ts         — tRPC router: create/advance/cancel/retry + GET events SSE endpoint

apps/panel/
├── app/api/install/stream/route.ts    — D4-1: SSE proxy Route Handler
├── app/(panel)/install/
│   ├── page.tsx                       — wizard entry (redirect if no active session)
│   ├── [step]/page.tsx                — dynamic step pages (url/envs/auth/review/installing)
│   └── layout.tsx                     — wizard chrome (progress stepper + cancel button)
├── components/features/wizard/
│   ├── WizardStepper.tsx              — progress indicator (4 steps)
│   ├── DnsStatusBadge.tsx             — 3-state visual feedback
│   ├── EnvFormGenerator.tsx           — reuse existing + extend with sections/secrets
│   ├── AuthEmbeddedForm.tsx           — step 3 form
│   ├── ReviewSummary.tsx              — step 4 summary
│   ├── InstallTerminal.tsx            — SSE log viewer (reuse LiveLogPane pattern)
│   └── ErrorRecoveryCard.tsx          — retry/rollback/ssh options
├── lib/
│   ├── wizard-actions.ts              — Server Actions (createSession, advanceStep, cancel, retry)
│   └── wizard-sse.ts                  — EventSource hook + reconnect logic
```

### Implementation sequence (slices sugeridas para @dev)

1. **Schema delta** — Prisma model `InstallSession` + `InstallSessionLog` + migration 0004 + AuditAction +3
2. **State machine** — `install-wizard/state-machine.ts` + tests
3. **Session store** — `install-wizard/session-store.ts` + CRUD tests
4. **DNS probe** — `install-wizard/dns-probe.ts` + tests (mock dns.resolve4)
5. **Env example parser** — `install-wizard/env-example-parser.ts` + tests (fixtures com sections/secrets/comments)
6. **Marketplace client** — `install-wizard/marketplace-client.ts` (download + SHA-256 checksum verify) + tests
7. **DB provisioner** — `install-wizard/db-provisioner.ts` + interface + tests
8. **Resource estimator** — `install-wizard/resource-estimator.ts` + tests
9. **Log emitter** — `install-wizard/log-emitter.ts` (append DB + SSE event shape) + tests
10. **Orchestrator** — `install-wizard/orchestrator.ts` (pipeline steps + rollback + SSE emit) + integration tests
11. **tRPC router** — `api/routers/install-wizard.ts` (create/advance/cancel/retry) + router tests
12. **SSE Fastify endpoint** — `GET /install/events/:sessionId` + handler
13. **Panel Route Handler** — `app/api/install/stream/route.ts` (D4-1 proxy)
14. **Panel wizard pages** — step pages + layout + stepper + forms
15. **Panel wizard actions** — Server Actions + session extension (D4-3)
16. **Panel SSE client** — EventSource hook + InstallTerminal component
17. **Error recovery UX** — ErrorRecoveryCard + retry/rollback/ssh
18. **i18n** — wizard keys pt-BR/en parity
19. **Closing** — harness contract C6+C7 readiness; ready_for_qa

### Decisions from prior architecture section that remain valid

- `.env.example` parser: custom impl (confirmed — `dotenv` npm doesn't preserve comments)
- DNS validation: `dns.promises.resolve4` + VPS IP comparison (confirmed)
- Cancel pre-confirm: zero side-effects (confirmed)
- Health check: `/api/health` OR `/api/aioson-play`, 120s timeout, non-blocking warning (confirmed)

### Decisions overridden

| Prior | Now | Reason |
|---|---|---|
| XState v5 | Hand-rolled enum+map (D4-2) | Overkill for linear wizard; consistency with Phase 1 |
| PBKDF2 key derivation | HKDF-SHA256 (D4-5) | Consistency with Phase 3 `lib/crypto.ts` already in prod |
| Fastify SSE direct to browser | Next.js Route Handler proxy (D4-1) | INTERNAL_API_SECRET stays server-side |

> **Gate B:** Phase 4 architecture approved — @dev can proceed after @ux-ui produces wizard visual spec.

## Phase 5 — `manifest-evolution` architecture

### Concerns
- Manifest schema v2.0 + validator cross-field + parser retro-compat + PR coordenado em `aioson-com`

### Module mapping

| Concern | Module |
|---|---|
| Schema v1/v2 types | `packages/shared/manifest/schema-v1.ts` + `schema-v2.ts` |
| Validator | `packages/shared/manifest/validator.ts` (Zod + cross-field) |
| Parser no core | `src/manifest/parser.ts` (detect `manifest_schema_version`) |
| `aioson.com` API client | `src/marketplace/client.ts` |

### Decisões Phase 5

- **Validation lib**: Zod 3+. Schemas exportados de `packages/shared/manifest/` consumidos por core E pelo `aioson.com` (se compartilhar pacote npm OU duplicar definição). Recomendação: publicar `@aioson/manifest-validator` npm package quando estabilizado.
- **JSON Schema**: gerado via `zod-to-json-schema` + publicado em `https://aioson.com/schemas/manifest-v2.json`. Editores (VSCode, etc.) podem autocompletar.
- **Cross-field rules** (validation Zod refinements):
  1. `vps_partial: true` exige `vps_partial_notes` não-vazio
  2. `requires_auth_embedded: true` exige `targets ⊇ ["vps"]`
  3. `targets: ["vps"]` + `requires_services` não-vazio + `requires_auth_embedded: false` → rejeita
- **PR em `aioson-com`** (fora deste repo): coordenar via feature flag `targets_v2_enabled`; rollout em staging primeiro.
- **Tarball signature**: HMAC SHA-256 com key compartilhada `MARKETPLACE_HMAC_KEY` (env do `aioson.com` + env do Play Online); rotação requer coordenação cross-repo.

## Phase 5 — `manifest-evolution` architecture (round 2 refinement — 2026-05-25)

> Resolve 4 decisões pendentes flagadas pelo @analyst. Phase 5 é lightweight (sem UI, sem migration neste repo) — puro contrato Zod + validator + parser update.

### D5-1 — Package boundary: embedded in `packages/shared`

**Decision:** Zod schemas + validator ficam em `packages/shared/src/manifest/`. NÃO publicar `@aioson/manifest-validator` como npm package separado no v1.

**Rationale:**
- Monorepo workspace reference (`@aioson-play-online/shared`) já resolve. Publicar npm package adiciona release pipeline + versioning overhead sem consumidor externo real (aioson-com duplica as regras server-side de qualquer forma — schemas Zod são referência canônica, não runtime compartilhado cross-repo).
- Quando estabilizar e o `aioson-com` quiser consumir diretamente, extrair é trivial (`pnpm publish --filter shared`).

### D5-2 — Compat matrix: strict version, passthrough unknowns

**Decision:** Play Online v1 aceita `manifest_schema_version: "1.0"` e `"2.0"`. Qualquer outro valor (e.g. `"3.0"`) é rejeitado com mensagem clara: "manifest version {v} not supported by this Play Online version — update Play Online or downgrade the manifest."

**Rationale:**
- Forward-compat via `passthrough()` cobre campos desconhecidos dentro de v2.0 sem quebrar. Mas uma versão major nova (`"3.0"`) pode ter semântica breaking (e.g. `targets` vira objeto em vez de array) — rejeitar é mais seguro que tentar ignorar.
- Desktop Play segue a mesma política: aceita v1 e v2; rejeita unknown version.

### D5-3 — JSON Schema hosting: static file on CDN path

**Decision:** JSON Schema gerado build-time (`pnpm build:schema`) → output `packages/shared/dist/manifest-v2.schema.json`. Deploy no `aioson.com` como static file em `/schemas/manifest-v2.json` (CDN path, cache 24h, versionado por path não query string).

**Rationale:**
- Static file = cache-friendly, zero runtime overhead, não precisa de endpoint dinâmico.
- Path versionado (`/schemas/manifest-v2.json`, não `/schemas/manifest.json?v=2`) — URLs estáveis pra `$schema` em JSON files.
- Build script: `zod-to-json-schema` + `writeFileSync` no `packages/shared/scripts/gen-json-schema.mjs`.

### D5-4 — HMAC key distribution: env var via install.sh

**Decision:** `MARKETPLACE_HMAC_KEY` setada no `.env` do Play Online pelo `install.sh`. Key gerada e distribuída pelo admin do `aioson.com` (out-of-band). Rotação = re-run install.sh com novo valor + update no `aioson.com` admin panel.

**Rationale:**
- Simplicidade v1. Key sharing via env var é o mesmo pattern de `INTERNAL_API_SECRET`.
- Play Online verifica HMAC apenas se `MARKETPLACE_HMAC_KEY` está presente no env; ausente = skip (graceful degrade, checksum-only).
- Rotação manual é aceitável v1 (key changes são raras; marketplace é single-party).

### Módulos Phase 5 (concrete tree)

```
packages/shared/src/manifest/
├── schema-v1.ts        — Zod schema v1.0 (slug, version, name + passthrough)
├── schema-v2.ts        — Zod schema v2.0 (extends v1 + targets, vps_partial, etc.)
├── validator.ts         — detectSchemaVersion() + validateManifest() + cross-field refinements
├── types.ts             — ManifestV1, ManifestV2 exported types
└── index.ts             — re-exports

packages/shared/scripts/
└── gen-json-schema.mjs  — build-time: zod-to-json-schema → dist/manifest-v2.schema.json

apps/core/src/lifecycle/
└── manifest.ts          — UPDATE: consume validator from packages/shared instead of inline Zod
```

### Implementation sequence (slices sugeridas para @dev)

1. **Zod schemas v1 + v2** — `packages/shared/src/manifest/{schema-v1,schema-v2,types}.ts` + tests
2. **Validator + cross-field refinements** — `validator.ts` + tests (BR-ME-03/04/05)
3. **JSON Schema gen script** — `gen-json-schema.mjs` + build integration
4. **Core parser update** — `apps/core/src/lifecycle/manifest.ts` consumes shared validator; BR-ME-01/02
5. **HMAC verification helper** — `packages/shared/src/manifest/hmac.ts` (optional, consumed by marketplace-client)
6. **Closing** — harness C8+C9 readiness, ready_for_qa

> **Gate B:** Phase 5 architecture approved — @dev can proceed.

## Phase 6 — `sdk-embedded-auth` architecture

> **Repo target:** `C:\dev\services\aioson-auth\sdk\` (existente, fora deste repo Play Online). Esta arquitetura referencia mas não detalha — design completo vai em `architecture-aioson-auth-embedded.md` (criado quando Phase 6 entrar em implementação, via @architect rodada futura naquele repo).

### Concerns
- SDK ganha `embedded` entry (`@aioson/auth-sdk/embedded`)
- Backend handlers Express middleware + migrations Prisma idempotentes + bootstrap 1ª conta

### Decisões Phase 6 (referências cruzadas pra repo aioson-auth)

- **Entry novo**: `@aioson/auth-sdk/embedded` com exports `createEmbeddedBackend`, `migrate`, `bootstrap`.
- **Schema prefixo `aioson_auth_*`** (pre-made sheldon).
- **Migration conflict detection**: ler `_prisma_migrations` do app; warning se tabela conflitante existe.
- **Bcrypt 12 rounds** (consistente com service-mode existente). Alternativa argon2 fica deferida.
- **JWT shape idêntico** ao service-mode (`binding_id` + `permissions[]`).
- **Cookies `Domain=<exact-host>`** (sem dot prefix) + `SameSite=Lax`.
- **Performance gate**: middleware `requireAuth` p99 ≤ 5ms via revocations cache 5s in-memory.
- **Password recovery sem SMTP v1**: token gerado por API; owner aciona via painel Play Online (`/api/internal/apps/:slug/password-reset`), retorna URL pra dar pro operador out-of-band.

## Phase 7 — `hostinger-homologation` architecture

### Concerns
- Adequação script standalone pra constraints Hostinger
- Submissão formal Hostinger Apps Catalog
- Documentação outputs

### Decisões Phase 7

- **Não há módulo de código novo** — phase é predominantemente research + ops + docs.
- **Script adaptations**: `scripts/install.sh` ganha flag `--hostinger-mode` se a homologação exigir customização (path canônico diferente, branding tag, etc.).
- **Branding**: Play Online mantém identidade; tag "Powered by AIOSON" no post-install screen se exigido.
- **Plan B documentado**: se rejeitado, foco em Hostinger Builder, KingHost, Locaweb, ou marketing direto pra usuários DigitalOcean/Hetzner.

## Cross-cutting concerns

### Authentication

3 modelos distintos (não confundir):
1. **Painel admin** = Bearer aioson.com (Phase 3). 1 owner per VPS. iron-session cookie + Bearer cifrado AES-256-GCM em DB.
2. **Apps publicados** = embedded auth via SDK (Phase 6). Cada app é silo; cookies `Domain=<host-exato>`.
3. **API interna `/api/internal/*`** (entre painel e core) = shared secret 32-byte (header `X-Internal-Auth`). Painel lê secret do env; rotacionável.

2FA do painel: deferido. Design quando demanda concreta aparecer.

### Validation

- **Zod everywhere**: schemas compartilhados em `packages/shared` consumidos por tRPC routers (core) + Server Actions (panel) + manifest parser. Type-safe end-to-end.
- **Manifest validation**: Zod refinements pra cross-field rules (Phase 5).
- **Form inputs no wizard**: Zod schemas dinâmicos gerados a partir do `.env.example` parsed (Phase 4).

### Logging & observability

- **Core**: stdout/stderr capturados pelo systemd journal. Logs estruturados JSON via `pino`. Level configurável via env `LOG_LEVEL`.
- **Apps instalados**: stdout/stderr via PM2 → `pm2-logrotate` (7d/100MB, configurável).
- **Audit log DB**: estruturado em `install_audit_log`. 90d rolling.
- **Métricas**: fora do v1 (sem Prometheus/Grafana built-in). Owner adiciona se quiser via PM2 monitoring tools.

### Error handling

- **Core API**: tRPC error formatter standardizado. Erros tipados (`AppError` enum: `not_found`, `port_exhausted`, `migration_failed`, `health_check_timeout`, `caddy_admin_unreachable`, etc.).
- **CLI**: erros formatados pra terminal (cores, sugestões de retry, links de docs).
- **Painel UI**: ErrorBoundary RSC + tRPC error handler global → toast notifications. Página `/error` pra falhas de boot.
- **Rollback**: cada lifecycle step registra undo handler (Phase 4 detail). Rollback é best-effort, não atomic.
- **Audit log degrades silently**: se DB cair durante write de audit, fail silently (não bloqueia operação principal); erro vai pro stderr.

### Security

- **API interna**: bind 127.0.0.1 only; shared secret 32 bytes rotacionável.
- **Caddy admin API**: bind 127.0.0.1:2019 only.
- **Painel exposto** (rede pública): TLS via Caddy; Bearer aioson.com obrigatório; rate limit (Caddy `rate_limit` plugin se necessário); CAPTCHA/2FA deferido.
- **Secrets em repouso**: AES-256-GCM (key derivada de `INTERNAL_API_SECRET`).
- **Tarball verification**: SHA-256 checksum + HMAC signature do `aioson.com` antes de extrair.
- **NÃO commit secrets**: `.env`, `play-online.db` em `.gitignore`. Backup é responsabilidade do owner.

### Compat matrix

| Componente | Versão | Consome | Produz |
|---|---|---|---|
| Play Online v1.0+ | manifest v1.0 (`targets` ausente = `["desktop"]`) | recusa instalar (mensagem clara) | — |
| Play Online v1.0+ | manifest v2.0 (`targets: ["vps", ...]`) | instala se compat | — |
| Manifest v2.0 | — | — | exige Play Online ≥ v1.0 + manifest validator v2 |
| aioson.com marketplace | API `/api/marketplace/apps?targets=vps` | retorna apps elegíveis pra Play Online | — |
| `@aioson/auth-sdk` (qualquer versão) | env `AIOSON_AUTH_EMBEDDED=true` | embedded mode (Phase 6 entrega) | — |

Política de versionamento: SemVer estrito. Breaking change em manifest → bump major (v3.0 hipotético). Play Online suporta N-1 majors de manifest.

## Implementation sequence pra @dev

### Sequência de slices recomendada (Phase 1)

> Slices independentes e verificáveis. Cada um entrega valor demonstrável.

| Ordem | Slice | Deliverable |
|---|---|---|
| 1 | Monorepo skeleton | `pnpm-workspace.yaml`, root `package.json`, `apps/core/` + `apps/panel/` + `packages/shared/` scaffolded. CI básico (lint + tsc). |
| 2 | Prisma schema + 2 migration sets | `schema.prisma` com 5 entities; `migrations-mysql/0001_init/`; `migrations-postgresql/0001_init/`; CI matrix testa ambos rodam. |
| 3 | PortAllocator-Node + file-lock | Module com bind-check + cursor + file-lock; tests unit + integration (5 processos paralelos). |
| 4 | PM2 wrapper básico | Module com `start/stop/restart/uninstall` + ecosystem builder + crash policy (5/60s). Tests com PM2 daemon real (test container). |
| 5 | Audit logger + retention cron | Fire-and-forget writer + daily cron 03:00 UTC + cross-DB tests. |
| 6 | Lifecycle install orchestrator | 15-step `install.ts` com rollback handlers; integration tests com app fixture. |
| 7 | Lifecycle uninstall + update | Hard delete + cascades; update com health check + rollback automático. |
| 8 | tRPC server + routers básicos | Fastify + tRPC mount :5181; routers `apps`, `installations`, `audit`. Auth middleware shared-secret. |
| 9 | CLI oclif | Subcomandos: `install`, `uninstall`, `start`, `stop`, `restart`, `list`, `logs`, `status`, `resurrect`, `rotate-secret`. |
| 10 | systemd units + boot resurrect | Unit files + `pm2 startup`; smoke pós-reboot. |
| 11 | Script standalone `install.sh` | curl-pipe ready; instala Node + PM2 + MariaDB + Play Online + systemd. |
| 12 | E2E smoke Phase 1 | Container Ubuntu 22.04 limpo → `curl ... | sh` → instalar app fixture → start/stop/uninstall lifecycle completo (harness criteria C1-C2, C14-C15). |

### Ordem das fases globais

```
Phase 1 (slices 1-12) ───────────┐
                                 │ depende
Phase 2 (caddy-proxy) ←──────────┤   (slices 13-20)
                                 │
Phase 5 (manifest-evolution)  ←──┤   PR aioson-com em paralelo
                                 │
Phase 3 (panel-ui-core) ←────────┤   (slices 21-30) — usa tRPC da Phase 1
                                 │
Phase 4 (install-wizard) ←───────┤   depende de Phase 2 + 3 (slices 31-38)
                                 │
Phase 6 (sdk-embedded-auth) ←────┤   repo separado aioson-auth/sdk (paralelo após Phase 5)
                                 │
Phase 7 (hostinger-homologation)─┘   external-blocked, paralelo
```

## Handoff section pra @ux-ui

> Não bloqueia @dev de Phase 1 (que não tem UI). Esta seção entra em jogo antes da Phase 3.

### Key screens (Phase 3 + 4)

| Tela | Phase | Função |
|---|---|---|
| `/firstrun` | 3 | Tela boas-vindas + botão "Login com aioson.com" |
| `/login` | 3 | Form email/senha aioson.com + handling degraded mode |
| `/ownership-rejection` | 3 | Mensagem clara quando outro owner já reivindicou installation |
| `/apps` | 3 | Lista cards + status live + actions (start/stop/restart/logs/uninstall) |
| `/apps/[slug]` | 3 | Detail page + tabs (overview/logs/env/settings) |
| `/install/[marketplace-slug]/step-1..4` | 4 | Wizard 4-step com progress indicator |
| `/install/[id]/stream` | 4 | Live logs durante install (SSE terminal-like) |
| `/settings/dns-providers` | 2/3 | Cadastro de credenciais DNS API |
| `/settings/security` | 3 | Placeholder pra 2FA/CAPTCHA (deferido) |

### Component library constraints

- **shadcn/ui** como base. Adaptar tokens visuais pro skill `aioson-play-os-ui` (variant light + dark).
- **Skill `aioson-play-os-ui` precisa derivada light** — hoje é dark-first. @ux-ui owns essa adaptação antes da Phase 3 começar implementação.
- **Estilo target**: Vercel Dashboard / Railway / Coolify / Fly.io / Hetzner Cloud Console (B2B SaaS, NÃO OS-like).
- **NÃO reusar** shell/dock/taskbar/janelas do desktop — metáforas erradas pra painel admin.
- **Empty states explicit** — produto B2B tem muitos momentos zero (zero apps, zero logs, primeiro install).

### UX risks to mitigate

1. **Wizard step abandonment** — `InstallSession.step` persiste; ao reabrir, oferece "Continuar onde parou".
2. **DNS validation feedback** — 3 estados visuais distintos (não só texto): ✅ DNS ok, ⏳ propagando, ❌ aponta pra outro IP.
3. **Live logs durante install** — terminal-like, auto-scroll opt-in, search/filter, copy line button.
4. **Error states com 3 opções claras** (retry / rollback / SSH) — owner não fica preso.
5. **Modo degradado aioson.com offline** — não trava UI; mensagens claras; owner já logado continua.
6. **Mobile responsive** — owner pode estar usando mobile pra acessar painel; layout colapsa sidebar; touch-friendly actions.

## Explicit non-goals / deferred items

### Out of scope deste architecture.md (delegado)

- **Detalhes UX/design tokens** (light mode adaptation skill) → @ux-ui Phase 3 design pass
- **Stories executáveis por slice** → @pm
- **Orchestration concreta de paralelismo entre phases** → @orchestrator
- **Implementação code-level** → @dev

### Deferred decisions (com timing futuro)

| Decisão | Quem | Quando |
|---|---|---|
| Extrair `@aioson/play-core` standalone npm | @architect rodada v2 | Quando demanda real (outras runtimes) aparecer |
| BullMQ + Redis pro cert retry queue | @architect | Quando >100 apps no VPS comum |
| CAPTCHA + 2FA painel | @architect + @product | Antes do v1 release (Phase 3 design pass) |
| Quotas hard de apps por VPS | @product follow-up | Antes do v1 release |
| Pricing apps `targets: vps` | @product follow-up | Antes do v1 release |
| Backup automático DB interno | @product follow-up | Pós-v1 |
| Métricas/Prometheus | Comunidade opensource | Pós-v1 |

### Não-objetivos explícitos

- **NÃO implementar SSO entre apps** — silo per-app é decisão consciente.
- **NÃO implementar service mode compartilhado** (Play Services no VPS) — auth embedded resolve no v1; service mode futuro v2 se demanda concreta.
- **NÃO implementar offline-first sync** — briefing separado futuro.
- **NÃO implementar editor visual de manifest** — fora de escopo; dev edita JSON na mão.
- **NÃO implementar multi-instance do mesmo slug** — slug UNIQUE no v1; futuro v2 se demanda.

---

> **Gate B:** Architecture approved — @ux-ui can proceed (para Phase 3 + 4 design pass); @dev pode começar Phase 1 (slices 1-12) em paralelo com @ux-ui já que Phase 1 não tem UI dependency.

## Reference sources

- `.aioson/context/prd-aioson-play-online.md`
- `.aioson/context/requirements-aioson-play-online.md`
- `.aioson/plans/aioson-play-online/manifest.md` (pre-made decisions não-negociáveis)
- `.aioson/plans/aioson-play-online/plan-{phase}.md` (7 phase files)
- `.aioson/plans/aioson-play-online/harness-contract.json` (15 binary criteria)
- `.aioson/context/sheldon-enrichment-aioson-play-online.md`
- `.aioson/briefings/aioson-play-online/briefings.md`
- `.aioson/docs/integrations/{platform-architecture,port-management,ai-app-integration,app-database-choice}.md`
- `researchs/{selfhosted-installer-pattern-2026,webview2-youtube-embed-2026,laravel-herd-helper-windows-2026}/summary.md`
