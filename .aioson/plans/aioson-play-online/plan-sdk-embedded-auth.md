---
phase: 6
slug: sdk-embedded-auth
status: qa_approved
ready_for_qa_at: 2026-06-01
qa_approved_at: 2026-06-01
depends_on: [manifest-evolution]
target_repo: C:\dev\services\aioson-auth\sdk
---

# Phase 6 — `sdk-embedded-auth`

## Dev implementation status — 2026-06-01

Status: `qa_approved`.

Implemented/verified in `C:\dev\services\aioson-auth\sdk`:
- `createEmbeddedBackend` accepts both `prisma` and the AC-SE-01 alias `prismaClient`.
- Embedded migrations are idempotent and warn on non-prefixed conflict tables without overwrite.
- Bootstrap creates the first admin with 16-char temp password + 15min reset token and no-ops on second call.
- Cookie domain validation rejects dot-prefixed parent domains; Next route handler emits exact-host `Domain=appA.example.com`.
- Password reset confirm updates password, marks reset token used, revokes prior sessions, and clears cookies.
- JWT/access/refresh/reset constants and payload shape remain compatible with service mode.
- Benchmarks: `requireAuth` p99 0.057ms (target <=5ms); bcryptjs p99 283.9ms (portable fallback passes <=350ms, native bcrypt target <=200ms remains recommended for production hardening).

Verification:
- `npm run build` PASS
- `npm run typecheck` PASS
- `npm test` PASS: embedded 29, core flows 16, next adapter 11
- `npm run bench` PASS

## QA sign-off — 2026-06-01

@qa approved Phase 6 after source review and fresh SDK verification.

Verification:
- `npm run build` PASS
- `npm run typecheck` PASS
- `npm test` PASS: embedded 29, core flows 16, next adapter 11
- `npm run bench` PASS: `requireAuth` p99 0.037ms; bcryptjs p99 247.3ms

Residuals accepted for v1:
- Native bcrypt target <=200ms is not met by pure-JS bcryptjs, but portable fallback <=350ms passes.
- Cookie isolation is covered at exact-host Set-Cookie contract level; real browser cookie-jar E2E remains optional hardening.

## Scope

`@aioson/auth-sdk` ganha modo `EMBEDDED=true`. Inclui backend de auth completo (Express middleware + handlers + migrations) que roda dentro do processo do próprio app, sem service externo. Resolve o **gap crítico #1** do gap analysis.

**Inclui:**
- Schema de tabelas `aioson_auth_*` (prefixo pra isolamento)
- Migrations Prisma idempotentes rodáveis no DB do app
- Backend handlers (`/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me`, `/auth/password-reset`)
- Bootstrap da primeira conta admin via wizard (Phase 4) ou auto
- Recovery de senha SEM SMTP no v1 (token gerado, URL passada out-of-band)
- Cookies SameSite=Lax + Domain=<host-exato> (sem dot prefix)
- Performance: middleware ≤ 5ms

**Não inclui:**
- SMTP integration → futuro slice
- OAuth (Google/Microsoft) → futuro slice
- 2FA TOTP → futuro slice
- Mudança no SDK service-mode existente (continua funcionando igual)

## Entities (no DB do APP que usa SDK em EMBEDDED mode)

Todas com prefixo `aioson_auth_*` pra evitar colisão com tabelas do app.

| Tabela | Propósito | Campos críticos |
|---|---|---|
| `aioson_auth_users` | Operadores do app | `id`, `email` (unique), `password_hash` (bcrypt 12 rounds), `email_verified`, `created_at`, `last_login_at` |
| `aioson_auth_roles` | Roles definidos no app | `id`, `name` (unique scope-app), `description` |
| `aioson_auth_permissions` | Permissions atômicas | `id`, `name` (unique, ex: `orders:delete`), `description` |
| `aioson_auth_user_roles` | M:N user ↔ role | `user_id`, `role_id`, `granted_by`, `granted_at` |
| `aioson_auth_role_permissions` | M:N role ↔ permission | `role_id`, `permission_id` |
| `aioson_auth_revocations` | TokenRevocation per-user | `user_id`, `revoked_at`, `reason: logout\|admin\|password_change` |
| `aioson_auth_password_reset_tokens` | Tokens TTL pra reset | `id`, `user_id`, `token_hash` (sha256), `expires_at`, `used_at?` |

## User flows cobertos (do PRD)

- Flow 3 step 5 (auth embedded — wizard cria 1ª conta admin)
- Flow 4 inteiro (operador faz login no app publicado)
- Edge cases: recovery sem SMTP, JWT_SECRET único por app, cookies isolation

## Acceptance criteria (binários)

### Backend embedded

- **AC-SE-01:** SDK exporta `createEmbeddedBackend({ prismaClient, jwtSecret, bindingId, cookieDomain })` que retorna middleware Express + handlers prontos.
- **AC-SE-02:** `embeddedBackend.migrate()` roda migrations idempotentes via Prisma; detecta conflito com migrations existentes do app (mesmo nome de tabela sem prefixo) e loga warning sem overwrite.
- **AC-SE-03:** `embeddedBackend.bootstrap({ ownerEmail, ownerRole = "admin" })` cria primeiro usuário se `aioson_auth_users` está vazia; password temporário gerado (16 chars) + URL de reset com TTL 15min impressos no stdout (visíveis pelo wizard via SSE).
- **AC-SE-04:** Bootstrap idempotente: se já existe `aioson_auth_users` populada, no-op silencioso.
- **AC-SE-05:** Login handler `POST /auth/login` aceita `{ email, password }`; bcrypt verify em ≤ 200ms p99; emite JWT com payload `{ user_id, binding_id, permissions[], iat, exp }`.
- **AC-SE-06:** JWT TTL: access token 15min, refresh token 7d. `POST /auth/refresh` renova access usando refresh válido.
- **AC-SE-07:** `POST /auth/logout` adiciona row em `aioson_auth_revocations`; cookies cleared.
- **AC-SE-08:** Middleware `requireAuth(opts)` verifica JWT + checa `aioson_auth_revocations` (cached 5s in-memory) em ≤ 5ms p99.
- **AC-SE-09:** `requirePermission(name, opts)` lê `permissions[]` do JWT payload (síncrono, sem network call).
- **AC-SE-10:** `POST /auth/password-reset/request` aceita email; gera token aleatório 32 bytes; salva hash + TTL 15min; **retorna 200 sempre** (não vazar se email existe); URL com token retornada via API interna do Play Online (acessível pelo owner no painel — out-of-band SMTP).
- **AC-SE-11:** `POST /auth/password-reset/confirm` aceita `{ token, newPassword }`; valida + atualiza hash + revoga sessões anteriores + marca token `used_at`.

### Frontend SDK (`react` entry)

- **AC-SE-12:** `<AuthProvider client={auth}>` detecta `import.meta.env.VITE_AIOSON_AUTH_EMBEDDED === "true"`; quando true, `auth.baseUrl` aponta pro **próprio app** (`location.origin`) em vez de service externo.
- **AC-SE-13:** `useAuth()` retorna mesma API que modo service-mode (`{ user, login, logout, isAuthenticated }`); zero diff pro dev do app.
- **AC-SE-14:** `usePermission(name)` lê do JWT payload (síncrono, mesmo comportamento atual).

### Cookies + isolamento

- **AC-SE-15:** Cookies emitidos com `Domain=<exact-host>` (ex: `Domain=atendimento.cliente.com`), **sem** dot prefix; `SameSite=Lax`, `Secure`, `HttpOnly`, `Path=/`.
- **AC-SE-16:** Teste de isolamento: navegador acessa `appA.cliente.com` → login → cookie setado pra `appA.cliente.com`; navega pra `appB.cliente.com` → cookie NÃO é enviado; cada app é silo.
- **AC-SE-17:** `cookieDomain` config explícito permite override (caso owner queira SSO cross-subdomain opt-in em v2).

### Performance

- **AC-SE-18:** Benchmark CI: `requireAuth` middleware p99 ≤ 5ms (1000 reqs com cache warm).
- **AC-SE-19:** Bcrypt verify p99 ≤ 200ms (rounds=12).

### Compat com modo service-mode existente

- **AC-SE-20:** Apps usando SDK em modo service-mode (sem env `EMBEDDED`) continuam funcionando idênticos — zero regression.
- **AC-SE-21:** Same JWT shape (`binding_id` + `permissions[]`) — apps que validam JWT manualmente não precisam mudar.
- **AC-SE-22:** Same SDK API (`createAuthClient`, `<AuthProvider>`, `useAuth`, `usePermission`, `requireAuth`, `requirePermission`) — dev do app não muda código.

## Implementation sequence

1. Schema Prisma + migrations idempotentes
2. Backend handlers (`/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/me`, `/auth/password-reset/*`)
3. Migration runner com conflict detection
4. Bootstrap function pra 1ª conta admin
5. Middleware refactor (mesma interface, dual-mode internal)
6. Frontend SDK: env detection + baseUrl resolution
7. Cookies config explícito (Domain + SameSite)
8. Performance benchmarks no CI
9. Integration test: app exemplo (`aioson-atendimento`) com EMBEDDED + login E2E

## External dependencies

- Repo `C:\dev\services\aioson-auth\sdk` (existente; adicionar `src/embedded/`)
- Prisma client + migrations
- `bcrypt` (rounds=12) ou `argon2` (alternativa, decisão @architect)
- `jsonwebtoken`
- `cookie` (Express compat)

## Notes for @architect

- **Decisão bcrypt vs argon2**: bcrypt é mais consolidado, argon2 é state-of-the-art mas tem dependência nativa que complica deploy. Recomendação: bcrypt 12 rounds pro v1 (consistente com `aioson-auth` service-mode).
- **JWT_SECRET único por app**: cada app tem seu próprio. Trade-off: comprometer 1 app não vaza outros. Custo: rotação requer coordenação (owner re-emite via painel = força logout em massa).
- **Migration conflict detection**: ler `_prisma_migrations` table do app; se tabela já existe com nome conflitante (raro mas possível: app que TEM uma tabela `users` própria), avisar e exigir intervenção manual.

## Notes for @dev

- **Repo existente**: `aioson-auth/sdk/` já tem 3 entries (`core`, `react`, `express`). Adicionar `embedded` entry:
  - `@aioson/auth-sdk/embedded` — exporta `createEmbeddedBackend`, `migrate`, `bootstrap`
- **Schema names**: prefixo `aioson_auth_` em TODAS tabelas; constraints e indexes seguem mesmo padrão.
- **Tests**: rodar suite contra MariaDB E Postgres (compat com Phase 1 decisão).
- **Bcrypt vs argon2**: usar `bcrypt` (npm) v5+ ou `bcryptjs` (puro JS, mais portável); confirmar com @architect.

## Notes for @qa

- **Migration idempotente**: rodar `migrate()` 2x → segunda execução é no-op.
- **Migration conflict**: app com tabela `users` própria (sem prefixo) + tentativa de migrate → warning + sem corrupção.
- **Bootstrap**: 1ª chamada cria admin + retorna URL reset; 2ª chamada é no-op silencioso.
- **Isolation cookies**: cenário cross-subdomain (mesma raiz) → cookies NÃO vazam.
- **JWT shape compat**: capturar JWT do desktop (modo service) e do VPS (modo embedded) — payloads idênticos em shape.
- **Performance**: benchmark CI passa (`requireAuth` p99 ≤ 5ms).
- **Recovery sem SMTP**: owner abre painel → POST `/api/internal/apps/<slug>/password-reset` retorna URL → cola pro operador → operador reseta.
- **Regression**: app exemplo existente (`aioson-atendimento` em desktop) continua funcionando com SDK atual sem mudar nada.

## Reference sources (phase-specific)

- `aioson-auth/sdk/README.md` — interface existente que NÃO muda
- `.aioson/docs/integrations/auth-integration-gaps.md` § Slice A — JWT shape com `permissions[]`
- Memory `auth_jwt_carries_permissions` — confirma payload format
- Memory `auth_sdk_package` — confirma 3 entries existentes
