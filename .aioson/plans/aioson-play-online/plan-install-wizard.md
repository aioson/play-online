---
phase: 4
slug: install-wizard
status: qa_approved
qa_approved_at: 2026-05-25
requirements_approved_at: 2026-05-25
design_approved_at: 2026-05-25
ready_for_qa_at: 2026-05-25
depends_on: [caddy-proxy, panel-ui-core]
slices_completed: [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56]
slices_total: 18
---

# Phase 4 — `install-wizard`

## Scope

Wizard web de 4 steps que instala um app do marketplace. Gera form dinâmico lendo `.env.example` + `app-config.yaml::data_bindings` do app. Cobre edge cases críticos identificados no gap analysis: DNS não propagado, `npm ci` fail, cancel-install, cert TLS fail.

**Inclui:**
- Wizard 4-step com state machine (Next.js + Server Actions)
- Form generator pra `.env`
- DNS validation antes de provisionar
- Cancel-install em qualquer step (cleanup atomic best-effort)
- Logs em tempo real durante install (SSE)
- Health check pós-install (`/api/health` OU `/api/aioson-play`)
- Heurística de estimativa de recursos

## Entities (novas)

| Entity | Propósito | Campos críticos |
|---|---|---|
| `InstallSession` | State machine transient do wizard | `app_slug`, `step: 1\|2\|3\|4\|installing\|done\|cancelled`, `form_data` (JSON cifrado), `started_at`, `current_user_id`, `last_log_offset` |
| `EnvSecret` (relação) | Valores cifrados dos campos secretos | `app_id`, `key`, `value_encrypted` (AES-256-GCM), `created_at` |

## User flows cobertos (do PRD)

- Flow 3 inteiro (instalar app do marketplace) — UI completa
- Edge cases derivados do gap analysis: DNS unresolvable, npm ci fail, cancel mid-install, cert TLS fail

## Acceptance criteria (binários)

### Step 1 — URL

- **AC-IW-01:** Owner escolhe modelo: domínio dedicado OU subdomínio sob apex existente; UI mostra exemplos.
- **AC-IW-02:** Após input do hostname, painel executa DNS lookup (A record); compara com IP detectado do VPS.
- **AC-IW-03:** Se DNS resolve pro IP correto: mostra "✅ DNS apontando corretamente"; permite avançar.
- **AC-IW-04:** Se DNS resolve pra OUTRO IP: mostra "❌ DNS aponta pra X, deveria ser Y — corrija no seu provedor"; bloqueia avanço.
- **AC-IW-05:** Se DNS NÃO resolve: mostra "⏳ DNS ainda não propagou — costuma levar até 1h. Você pode continuar mesmo assim e o cert TLS será tentado em background."; permite avançar com warning.
- **AC-IW-06:** Validação rejeita hostname já em uso por outro `AppDomain` ativo (collision check).

### Step 2 — Envs

- **AC-IW-07:** Painel lê `.env.example` do tarball baixado; gera form com inputs nomeados; agrupa por seção via comentários `# === Section Name ===`.
- **AC-IW-08:** Campos com prefixo `# SECRET` no comentário viram `type=password`; valor cifrado AES-256-GCM antes de gravar (chave derivada de `JWT_SECRET` do painel + nonce per-secret).
- **AC-IW-09:** Painel também lê `app-config.yaml::data_bindings`; pra cada slot, pergunta tipo de connector (database, REST API, webhook); UI gera fields apropriados.
- **AC-IW-10:** Campo `DATABASE_URL` (se existir em `.env.example`): wizard oferece preset "usar banco compartilhado do Play Online" (cria DB novo no mesmo MariaDB) OU "conexão externa" (string).
- **AC-IW-11:** Validation: campos required preenchidos antes de avançar.

### Step 3 — Auth embedded

- **AC-IW-12:** Se `manifest.requires_auth_embedded: true`: step 3 ativa; pergunta email do primeiro admin do app (default = email do owner aioson.com) + role inicial (default `admin`).
- **AC-IW-13:** Wizard gera `JWT_SECRET` único e seta `AIOSON_AUTH_EMBEDDED=true` + `AIOSON_AUTH_FIRST_ADMIN_EMAIL=<email>` no `.env`.
- **AC-IW-14:** Se `manifest.requires_auth_embedded: false` ou ausente: step 3 é skipped silenciosamente.

### Step 4 — Revisão + execução

- **AC-IW-15:** Step 4 mostra resumo de todos os steps anteriores + estimativa de recursos.
- **AC-IW-16:** Estimativa heurística: `512MB base + 128MB × processo (do manifest.processes) + 256MB se requires_auth_embedded`; output: "Estimado: 768MB RAM, 1 core, 500MB disco". Não-bloqueante, só informativo.
- **AC-IW-17:** Botão "Confirmar" dispara backend: download tarball → checksum verify (assinatura aioson.com) → extract → `npm ci` → build → migrate → grava `.env` (incluindo `EnvSecret` cifrados) → `pm2 start` → `proxy.bind()` (Phase 2).
- **AC-IW-18:** Logs em tempo real via SSE pro browser durante todo o install; cada step do backend emite event tipado (`step: download|extract|npm|build|migrate|start|proxy`, `status: progress|done|error`, `message: ...`).
- **AC-IW-19:** Sucesso: card vira verde no dashboard; SSE emite event final com URL pública do app; painel redireciona automaticamente.

### Cancel + edge cases

- **AC-IW-20:** Botão "Cancelar" disponível em todos os steps; em steps 1-4 antes de Confirm = `InstallSession.step = cancelled`, **zero side-effects** no filesystem/DB/PM2/Caddy.
- **AC-IW-21:** Cancelar APÓS Confirm: best-effort cleanup — para o backend, executa rollback parcial (PM2 stop se startou, libera porta, remove `install_dir` se foi criado, remove vhost se foi criado, remove `App` row); audit log marca `partial-cleanup`. Sem garantia de atomicidade — owner pode precisar limpar manualmente em casos extremos.
- **AC-IW-22:** Se `npm ci` falha durante install: SSE emite evento `error` com stderr; painel mostra opções: **(a) Retry com cache limpo** (`rm -rf node_modules && npm ci`), **(b) Rollback completo** (cancela install), **(c) Abrir SSH** (mostra comando pra owner debugar manualmente).
- **AC-IW-23:** Se Prisma migrate falha: mesmo modelo de opções (retry / rollback / SSH).
- **AC-IW-24:** Se cert TLS falha: install **NÃO aborta** (per pre-made decision); vhost cria HTTP-only com `cert_status: http-only-fallback`; SSE emite warning não-bloqueante; install completa com flag de warning na card.
- **AC-IW-25:** Health check pós-install: probe `GET /api/health` OU `GET /api/aioson-play` (qualquer um); loop até 120s; se timeout, marca install com `warning: app started but health endpoint not responding`; mesmo assim deixa app rodando.
- **AC-IW-26:** Form save é idempotente: reload da página do wizard recupera `InstallSession` estado anterior; owner pode continuar de onde parou.
- **AC-IW-27:** Apps `vps` SEM `/api/health` E SEM `/api/aioson-play`: install **completa com warning** + sugestão pro dev do app adicionar pelo menos um dos dois.

## Implementation sequence

1. State machine `InstallSession` + persistência
2. UI wizard 4-step + navegação + cancel
3. Backend `download + checksum verify` (separado pra teste)
4. Form generator (parse `.env.example` + `app-config.yaml`)
5. AES-256-GCM cifragem dos secrets
6. SSE streaming backend → frontend
7. Rollback orquestrador (cleanup partial)
8. Heurística de estimativa
9. Health check pós-install
10. Smoke: instalar `aioson-atendimento` end-to-end pelo wizard

## External dependencies

- Phase 2 (`proxy.bind/unbind`) — proxy.
- Phase 1 (`apps.install/uninstall/start`) — runtime
- Marketplace API `aioson.com` (download tarball + checksum)
- `yaml` (npm) pra parse `app-config.yaml`
- `dotenv` parser custom pra `.env.example` (lib `dotenv` não exporta comments)

## Notes for @ux-ui

- **Wizard pattern**: usar progress indicator no topo (Step 1 of 4); navegação via "Voltar" / "Avançar"; cancel sempre disponível.
- **DNS validation feedback**: três estados visuais distintos (success/warning/error) — não usar só texto.
- **Form generator UX**: agrupar fields por seção; ajuda contextual via tooltip pro `.env.example` comments; preview JSON do `.env` final no step 4.
- **SSE logs durante install**: terminal-like UI; scroll automático opt-in; copy button por linha.
- **Error UX**: cada falha mostra 3 opções claras (retry/rollback/SSH) — owner não fica preso.

## Notes for @architect

- **Checksum verification**: marketplace `aioson.com` precisa expor checksum SHA-256 + assinatura HMAC do tarball; protocolo definido na Phase 5 (manifest evolution).
- **State machine**: pode ser representada como XState ou rolada à mão; preferência por XState pra clareza visual.
- **Idempotência**: cada step do backend é idempotente (retry sem corromper) — design crítico pra UX.

## Notes for @dev

- **`.env.example` parsing**: implementar parser próprio (npm `dotenv` não preserva comments). Reconhecer formato: `# SECRET KEY=description`, `# === Section Name ===`, etc.
- **AES-256-GCM**: usar `node:crypto` nativo; chave derivada via PBKDF2 do JWT_SECRET do painel + nonce per-secret salvo junto.
- **SSE backpressure**: limitar 1000 events/sec; agrupar logs verbosos antes de enviar.
- **Rollback**: cada step do install registra "undo handler"; cleanup invoca undo na ordem reversa.

## Notes for @qa

- **DNS unresolvable**: usar hostname inválido (`test-fake-1234.invalid`) → step 1 bloqueia com mensagem clara.
- **npm install bombs**: app com `package.json` propositalmente quebrado → SSE emite erro; 3 opções aparecem; rollback funciona.
- **Cancel meio-install**: cancelar durante extract → nada permanece. Cancelar durante PM2 start → cleanup funciona.
- **Concurrent installs**: 3 wizards abertos simultaneamente → cada um tem session isolada; sem corrupção.
- **Health check ausente**: app sem `/api/health` nem `/api/aioson-play` → install completa com warning.
- **Cert fail**: bloquear porta 80 outbound → install completa com `http-only-fallback`; URL pública acessível em HTTP.

## Reference sources (phase-specific)

- `researchs/selfhosted-installer-pattern-2026/summary.md` — estudar UX do `zdunecki/selfhosted`
- `.aioson/docs/integrations/app-database-choice.md` — modelo `DATABASE_URL`
- `.aioson/docs/integrations/ai-app-integration.md` § 4 — env vars canônicas
