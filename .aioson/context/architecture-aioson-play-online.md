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
