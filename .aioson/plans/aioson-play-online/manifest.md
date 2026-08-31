---
target_prd: .aioson/context/prd-aioson-play-online.md
sheldon_version: 2026-05-21
created: 2026-05-21
status: active
sizing_score: 21
sizing_decision: phased-plan
classification: MEDIUM
---

# Plano fasado — AIOSON Play Online

## Overview

Plano fasado de entrega para o PRD `prd-aioson-play-online.md`. Sizing score = 21 (Path B obrigatório, threshold ≥ 7). 7 fases independentes, algumas paralelizáveis. Cada fase entrega valor verificável de forma autônoma — não é um waterfall, é uma decomposição modular.

Briefing fonte consumido: `.aioson/briefings/aioson-play-online/briefings.md`.

## Phase table

| # | Slug | Escopo resumido | Pré-req | Paralelizável | Status | Owner downstream |
|---|---|---|---|---|---|---|
| 1 | `runtime-core` | PortAllocator-Node + PM2 wrapper + DB schema interno + CLI lifecycle (sem UI) | — | Com 5 | qa_approved 2026-05-22 | @analyst → @architect → @dev |
| 2 | `caddy-proxy` | Caddy admin API + Let's Encrypt + TLS fallback HTTP-only com retry | 1 | — | qa_approved 2026-05-23 | @architect → @dev |
| 3 | `panel-ui-core` | Next.js painel + Bearer aioson.com auth + dashboard + per-app actions | 1 (HTTP API) | Com 2 | qa_approved 2026-05-23 | @ux-ui → @dev |
| 4 | `install-wizard` | Wizard 4-step + form gen de `.env.example` + DNS validation + cancel-install | 2, 3 | — | qa_approved 2026-05-25 | @ux-ui → @dev |
| 5 | `manifest-evolution` | Campos novos (`targets`, `vps_partial`, `supports_subpath`, `requires_auth_embedded`, `manifest_schema_version`) + PR em `aioson-com` | — | Com 1 | qa_approved 2026-05-25 | @analyst → @dev (×2 repos) |
| 6 | `sdk-embedded-auth` | `@aioson/auth-sdk` ganha `EMBEDDED=true` + backend interno + migrations + 1ª conta admin + recovery sem SMTP | 5 (manifest fields) | — | qa_approved 2026-06-01 | @architect → @dev (repo `aioson-auth`) |
| 7 | `hostinger-homologation` | Research + adequação + submissão no Hostinger Apps Catalog | 1-4 estáveis | External-blocked, spike paralelo | pending | @product follow-up + @dev |

## Pre-made decisions (Sheldon — finais)

Estas decisões são pré-fechadas no enriquecimento. Downstream agents respeitam. Cada uma resolve um gap crítico do gap analysis.

1. **Path B (phased plan externo)** — score 21 obriga. PRD não é tocado em forma; deltas aplicados via este plano.
2. **Caddy admin API** (porta 2019 bind 127.0.0.1) sobre Caddyfile fragments — elimina race condition documentada como Risk 3 no briefing. Trade-off aceito: porta extra interna não exposta.
3. **Schema embedded auth com prefixo `aioson_auth_*`** — isolamento de migrations no DB do próprio app. Sem schema separado (alguns ORMs/DBs não suportam well multi-schema).
4. **JWT_SECRET único por app**, gerado pelo wizard de instalação, salvo no `.env` do app. Sem rotação automática no v1 — owner pode forçar rotação manual via painel (re-emite todas as sessões).
5. **Plan B HTTPS fail = vhost HTTP-only com retry async** em background até 24h; install **não aborta** por causa de TLS. Owner vê warning no painel + log; pode reagendar manualmente.
6. **Manifest schema versioning explícito**: campo `manifest_schema_version: "2.0"` quando o app declara qualquer dos 4 campos VPS novos. Ausente = `"1.0"` retro-compat (`targets: ["desktop"]`).
7. **Hostinger 1-click REMOVIDO do P0 do v1** — vira spike paralelo (Phase 7) com timeline external-blocked. V1 entrega script standalone como caminho garantido. Hostinger é P1+ dependente de resposta deles. O PRD será amendado via nota no enrichment, não reescrita.
8. **TTP métrica revisada**: de "≤ 15 min" para **"≤ 30 min do `curl … | sh` até primeiro app rodando com HTTPS"**. DNS propagation + Let's Encrypt cold-start dificilmente cabem em 15min real.
9. **Postgres alternativa = mesmo Prisma DATABASE_URL** — Phase 1 prevê config dual via env. CI roda em MariaDB (default); migrations testadas em ambos. Sem gate de "quando subir pra Postgres" — owner escolhe livre.
10. **Logs PM2 com `pm2-logrotate`** plugin oficial; retenção default 7 dias / 100MB por app; configurável.
11. **Crash loop = 5 restarts em 60s** marca status `error`. Owner reativa via painel manualmente.
12. **Resource limits PM2 default**: 512MB memory soft restart (`--max-memory-restart 512M`); sem CPU cap. Configurável por app via override no `.env`.
13. **Cookies SameSite=Lax + Domain=<host-exato>** (sem dot prefix) — evita vazamento entre `appA.cliente.com` e `appB.cliente.com` no mesmo apex.
14. **Recovery de senha sem SMTP no v1** — owner aciona reset via painel; sistema gera token TTL 15min + URL pra dar pro operador out-of-band. Slice futura: integração SMTP opt-in.

## Deferred decisions (para agentes específicos)

| Decisão | Quem decide | Quando | Por quê deferred |
|---|---|---|---|
| Modelo conceitual completo de entidades (ER, FKs, índices) | @analyst | Próximo passo | Cada fase declara entities; @analyst consolida em `requirements-aioson-play-online.md` |
| Pacote `@aioson/play-core` npm vs embedded no repo `aioson-play-online` | @architect | Pós-@analyst | Boundary técnica — afeta reuso futuro mas não bloqueia design |
| Compat matrix Play Online ↔ Play desktop ↔ manifest version | @architect | Pós-@analyst | Política de versionamento; depende de spec atual `software-update-compatibility.md` |
| DNS provider matrix concreta pra DNS-01 (lista exata de providers suportados v1) | @architect | Phase 2 design | Decisão técnica baseada em popularidade + Caddy plugin disponibilidade |
| Design final UX painel + adaptação light mode do `aioson-play-os-ui` | @ux-ui | Pós-@architect | Skill desktop é dark-first; precisa derivada light pra painel |
| Quotas hard de apps por VPS (limite) | @product follow-up | Antes do v1 release | Decisão de negócio; não bloqueia desenvolvimento técnico |
| CAPTCHA/rate-limit do painel admin + 2FA opcional | @architect (input @product) | Phase 3 design | Risk 7 do briefing; severidade alta mas implementação tem opções |
| Backup automático do DB interno do painel | @product follow-up | Pós-v1 | Out-of-scope MVP; v1 só avisa owner pra criar snapshot |
| Pricing/business model dos apps `targets: vps` no marketplace | @product follow-up | Antes do v1 release | Decisão comercial; não afeta runtime |
| Auditoria de quais apps existentes do marketplace conseguem virar `vps` sem mudança | @analyst | Pós-Phase 5 | Caso a caso, depois que o campo `targets` existir |

## Reference sources

### Cache `researchs/` consultado

| Slug | Verdict | Por quê relevante |
|---|---|---|
| `selfhosted-installer-pattern-2026` | has-alternatives | Prior art direto: `zdunecki/selfhosted` faz wizard + native wrapper + 1-click. Vale estudo arquitetural antes do design final do wizard (Phase 4). Concorrentes ativos 2026: Coolify, Caprover, Umbrel, Railway templates |
| `webview2-youtube-embed-2026` | has-alternatives | Confirma decisão de `vps_partial: true` pra apps com YouTube/loopback. YouTube origin policy não-documentada — apps com legenda do YouTube não funcionam fora de `localhost` |
| `laravel-herd-helper-windows-2026` | has-alternatives | Princípio "fallback sempre" aplicado em Phase 2 (TLS fail = HTTP-only não aborta) e Phase 4 (install fail = cleanup parcial) |

### Briefings + docs internos canônicos

- `.aioson/briefings/aioson-play-online/briefings.md` — fonte do PRD
- `.aioson/docs/integrations/platform-architecture.md` — mapa cross-cutting (Play + Auth + Apps + aioson.com)
- `.aioson/docs/integrations/port-management.md` — lógica de PortAllocator a reescrever em Node
- `.aioson/docs/integrations/ai-app-integration.md` — contrato manifest/`.env`/`/api/aioson-play` que NÃO muda
- `.aioson/docs/integrations/app-database-choice.md` — política `DATABASE_URL` que apps já usam
- `.aioson/docs/integrations/aioson-endpoint-protocol.md` — `/api/aioson-play` capabilities (mantido)

## Diferenciação competitiva (do gap "evitar genérico")

Play Online não é "mais um Coolify". Pontos diferenciadores embutidos no plano:

1. **Manifest portável desktop↔vps** (Phase 5) — mesmo manifest serve os dois ambientes. Coolify/Caprover não têm equivalente.
2. **Catálogo curado de AI tools AIOSON** — não generalista de "qualquer Node app".
3. **SDK auth dual-mode (Phase 6)** — `EMBEDDED=true` resolve auth sem orquestrar service separado. Pattern Jetstream aplicado a auth-as-library.
4. **UX pt-BR/B2B Brasil-first** — texto, suporte, integração Hostinger (canal Brasil dominante).

## Notas pro @analyst (próximo agente)

- Cada `plan-{phase-slug}.md` declara entities + ACs verificáveis. Use como input pra `requirements-aioson-play-online.md`.
- Os campos `aioson_play_id`, `binding_id`, `permissions[]` já existem no ecossistema desktop e devem ser preservados.
- Tabelas com prefixo `aioson_auth_*` no DB do app são canon — não renomear.
- Manifest fields novos têm validação cruzada (`vps_partial` exige `targets ⊇ ["vps"]`, etc.) — modelar como regras.

## Notas pro @product (follow-up posterior)

3 decisões precisam de você antes do v1 release, mas NÃO bloqueiam @analyst/@architect/@dev:
1. **Quotas hard por VPS** (limite de N apps)
2. **Pricing** dos apps `targets: vps` no marketplace
3. **Backup automático** do DB interno do painel — auto-snapshot ou manual?

Pode resolver via slice curta de @product após Phase 1 funcionar em smoke.
