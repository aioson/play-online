---
phase: 2
slug: caddy-proxy
status: qa_approved
started: 2026-05-22
ready_for_qa_at: 2026-05-23
qa_approved_at: 2026-05-23
depends_on: [runtime-core]
slices_completed: [14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26]
slices_total: 13
---

# Phase 2 — `caddy-proxy`

## Scope

Caddy v2 como reverse proxy single-source-of-truth. **Caddy admin API** (decisão pré-fechada) sobre Caddyfile fragments — elimina race condition documentada como Risk 3 do briefing. Plan B pra TLS fail (HTTP-only com retry async) também pré-fechado.

**Inclui:**
- Caddy v2 instalado e gerenciado como systemd service
- Cliente Node pra Caddy admin API (POST/PUT/DELETE routes)
- Emissão automática de cert TLS via Let's Encrypt (HTTP-01 default)
- DNS-01 opt-in via credenciais DNS API (Cloudflare/Route53/Hetzner como matriz inicial)
- Fallback HTTPS fail → vhost HTTP-only com retry background até 24h
- Security headers default (HSTS, X-Frame-Options, X-Content-Type-Options)

**Não inclui:**
- UI de configuração de domínio → Phase 3
- Wizard de DNS validation → Phase 4

## Entities (novas)

| Entity | Propósito | Campos críticos |
|---|---|---|
| `AppDomain` | Mapping app → hostname público | `app_id`, `hostname`, `scheme: https\|http`, `caddy_route_id`, `cert_status: pending\|issued\|failed\|http-only-fallback`, `last_renew_at`, `expires_at` |
| `CertJob` | Tarefas async de cert (retry) | `app_id`, `hostname`, `status: pending\|issued\|failed\|abandoned`, `attempts`, `last_attempt_at`, `next_retry_at`, `last_error` |

## User flows cobertos (do PRD)

- Flow 3 step 7 (Caddy reload no install) — toda a parte de proxy
- Flow 4 (operador acessa app via URL pública) — TLS + routing

## Acceptance criteria (binários)

- **AC-CP-01:** Caddy v2.7+ é instalado pelo script do Play Online; roda como systemd service `caddy.service`; admin API bind em `127.0.0.1:2019` (NÃO exposta externamente).
- **AC-CP-02:** `proxy.bind(slug, hostname, internalPort)` chama Caddy admin POST `/config/apps/http/servers/<srv>/routes`; persiste em `AppDomain` com `caddy_route_id` retornado.
- **AC-CP-03:** Cert TLS via Let's Encrypt emitido automaticamente em ≤ 90s para hostname com DNS já apontando pro VPS; estado `issued` no `AppDomain`.
- **AC-CP-04:** Se cert falha em 90s (rate limit, DNS não propagou, etc.): vhost permanece criado servindo HTTP only; `cert_status: http-only-fallback`; `CertJob` enfileirada com retry exponencial (1min, 5min, 30min, 1h, 6h, 24h); abandono após 24h com flag pra owner reagendar manualmente.
- **AC-CP-05:** `proxy.unbind(slug)` remove route via Caddy admin DELETE + marca `AppDomain` como `removed` (não deleta row — audit history); revoke cert via Let's Encrypt é best-effort.
- **AC-CP-06:** HSTS header `Strict-Transport-Security: max-age=31536000; includeSubDomains` aplicado por default em todos vhosts HTTPS; opt-out por app via flag `manifest.disable_hsts: true`.
- **AC-CP-07:** Security headers default: `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
- **AC-CP-08:** DNS-01 challenge: owner cadastra credenciais DNS provider via Settings (Phase 3) ou env var; quando ativo, próximas instalações sob apex configurado tentam wildcard cert primeiro, HTTP-01 fallback.
- **AC-CP-09:** Matriz inicial de DNS providers suportados v1: **Cloudflare** (primário, mercado dominante), **Route53**, **Hetzner DNS**. Outros via Caddy plugins documentados.
- **AC-CP-10:** Build Caddy customizado com plugins DNS embutidos via `xcaddy build` no script standalone — versão pré-buildada distribuída como artefato Github Release.
- **AC-CP-11:** `proxy.status(slug)` retorna `{ route_active, cert_status, expires_at, last_renew_at, next_retry_at? }`.
- **AC-CP-12:** Race condition teste: 10 `bind()` concorrentes não corrompem config nem perdem routes — Caddy admin API serializa internally mas validamos via E2E.
- **AC-CP-13:** Conflito de porta 80/443 detectado pelo script standalone na instalação inicial; se conflito, install aborta com mensagem clara: "Porta 80/443 já em uso — pare o serviço antes (`systemctl stop apache2` etc.) ou use Caddy em portas alternativas".
- **AC-CP-14:** Renovação automática de cert via Caddy nativa (Caddy faz isso sem intervenção) — `last_renew_at` atualizado no DB via webhook/poll.

## Implementation sequence

1. xcaddy custom build script (Caddy + plugins DNS providers da matriz inicial)
2. systemd unit para Caddy
3. Cliente Node pra Caddy admin API
4. `bind`/`unbind`/`status` no `@aioson/play-core` (consumido por Phase 3 e 4)
5. CertJob queue + retry exponencial (BullMQ ou similar)
6. Security headers middleware (config Caddy global)
7. DNS-01 opt-in flow + provider matrix
8. Smoke: bind hostname público real (staging Let's Encrypt) → cert emitido em ≤ 90s

## External dependencies

- Caddy v2.7+ com plugins DNS providers
- Let's Encrypt ACME (staging pra CI, prod pra release)
- DNS provider APIs (Cloudflare, Route53, Hetzner — credenciais por owner)
- `xcaddy` pra custom builds
- BullMQ (ou alternativa) pra retry queue

## Notes for @architect

- Caddy admin API security: porta 2019 bind 127.0.0.1 — owner com SSH no VPS pode bater nela; aceitar como modelo (mesma confiança do PM2 socket).
- Retry queue: vale pacote standalone (`@aioson/play-cert-jobs`) ou embedded no `play-core`?
- DNS provider matrix: confirmar 3 providers iniciais ou expandir? Critério: top 5 do mercado VPS Brasil/EUA.

## Notes for @dev

- Caddy admin API docs: https://caddyserver.com/docs/api
- Caddy DNS plugins: https://github.com/caddy-dns
- HTTP-only fallback NÃO é genérico: vhost continua mapeado pro port interno, só sem TLS. Owner consegue acessar app (em HTTP) durante retry.
- Cert renovação: Caddy automatiza; ainda assim, painel deve mostrar `expires_at` pra debug.

## Notes for @qa

- **Smoke:** Bind hostname real (test-aioson-1.<dominio-controlado>) → cert emitido em staging Let's Encrypt.
- **Fallback:** Bloquear porta 80 outbound durante install → HTTP-only fallback ativa; CertJob retry funciona quando outbound desbloqueado.
- **Race:** 10 binds simultâneos → todas routes ativas, sem perda.
- **DNS-01:** Provisionar wildcard cert via Cloudflare API → 1 cert serve N subdomínios.
- **Renovação:** Mock Caddy reiniciado → certs próximos do vencimento renovam automaticamente.
- **Conflito 80/443:** Apache2 rodando antes do install → script aborta com mensagem clara.

## Reference sources (phase-specific)

- `.aioson/briefings/aioson-play-online/briefings.md` Risk 3 (Caddy reload race) + Risk 4 (Custo TLS)
- Caddy docs: https://caddyserver.com/docs/
- Let's Encrypt rate limits: https://letsencrypt.org/docs/rate-limits/
