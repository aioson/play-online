---
target_prd: .aioson/context/prd-aioson-play-online.md
enrichment_round: 1
last_enrichment_at: 2026-05-21
plan_path: .aioson/plans/aioson-play-online/
sizing_score: 21
sizing_decision: phased-plan
---

# Sheldon Enrichment — aioson-play-online (Round 1)

## Sources used

- `.aioson/context/prd-aioson-play-online.md` (target PRD)
- `.aioson/briefings/aioson-play-online/briefings.md` (briefing fonte, via `briefing_source` frontmatter)
- `researchs/selfhosted-installer-pattern-2026/summary.md` (cache fresh, 2 dias)
- `researchs/webview2-youtube-embed-2026/summary.md` (cache fresh, 3 dias)
- `researchs/laravel-herd-helper-windows-2026/summary.md` (cache fresh, 3 dias)
- `.aioson/docs/integrations/{platform-architecture, port-management, ai-app-integration, app-database-choice}.md`

Sem fontes externas adicionais — usuário escolheu opção 2 ("analyze" só com cache + PRD + briefing).

## Sizing decision

| Critério | Score |
|---|---|
| Entidades > 3 (7: Installation, App, AppPort, AppDomain, OwnerSession, InstallAuditLog, EnvSecrets) | +4 |
| Fases > 1 (7 propostas) | +6 |
| External integrations (8: PM2, Caddy, Let's Encrypt, aioson.com, Hostinger, MariaDB/MySQL/Postgres, Prisma, Node/npm) | +8 |
| User flows > 3 (5 declarados) | +2 |
| AC complexity > 10 | +1 |
| **TOTAL** | **21** |

Threshold ≥ 7 = Path B (phased plan externo). Resultado: `.aioson/plans/aioson-play-online/` com `manifest.md` + 7 `plan-{phase}.md`.

## Improvements applied (do gap analysis — opção β)

### Críticos (7) — todos aplicados

| # | Gap | Onde resolvido |
|---|---|---|
| 1 | Schema completo do `AIOSON_AUTH_EMBEDDED=true` ausente | `plan-sdk-embedded-auth.md` — 7 tabelas `aioson_auth_*` definidas, migrations idempotentes, bootstrap 1ª conta, recovery sem SMTP |
| 2 | Decisão Caddy admin API vs fragments postergada | `plan-caddy-proxy.md` — admin API pré-fechada (pre-made decision #2 do manifest); race condition eliminada |
| 3 | Plan B quando cert TLS falha não definido | `plan-caddy-proxy.md` — fallback HTTP-only com retry async até 24h; install não aborta (pre-made decision #5) |
| 4 | Manifest schema versioning ausente | `plan-manifest-evolution.md` — campo `manifest_schema_version: "2.0"`; ausente = v1.0 retro-compat |
| 5 | `requires_auth_embedded` no Flow 3 mas ausente em "Manifest evolution" | `plan-manifest-evolution.md` — incluído na lista oficial de campos novos |
| 6 | Edge cases dos User Flows (aioson.com down, npm ci fail, DNS, cancel) | Espalhado: `plan-panel-ui-core.md` AC-PUC-04/05 (aioson.com down); `plan-install-wizard.md` AC-IW-20 a 27 (cancel, npm fail, health timeout) |
| 7 | Hostinger 1-click feasibility unknown / no P0 | `plan-hostinger-homologation.md` — vira spike paralelo; pre-made decision #7 remove do P0; v1 entrega script standalone como garantido |

### Importantes (8-16) — todos aplicados

| # | Gap | Onde resolvido |
|---|---|---|
| 8 | ACs binários explícitos por feature | Cada phase file tem seção "Acceptance criteria (binários)" com ACs numerados (`AC-RC-*`, `AC-CP-*`, etc.) — base pro harness contract |
| 9 | Resource limits PM2 per app | `plan-runtime-core.md` AC-RC-06; default 512MB; override via `AIOSON_PM2_*` env |
| 10 | Logs retention/rotation | `plan-runtime-core.md` AC-RC-07; `pm2-logrotate` 7d/100MB |
| 11 | Crash loop policy | `plan-runtime-core.md` AC-RC-05; 5 restarts em 60s = `crash_loop` |
| 12 | Cookies SameSite cross-subdomain | `plan-sdk-embedded-auth.md` AC-SE-15/16; Domain=<exact-host> sem dot |
| 13 | DNS provider matrix | `plan-caddy-proxy.md` AC-CP-09; matriz inicial Cloudflare + Route53 + Hetzner DNS |
| 14 | TTP métrica otimista | Manifest pre-made decision #8; revisada pra ≤ 30min |
| 15 | Postgres alternativa gate | Manifest pre-made decision #9; mesmo Prisma DATABASE_URL, sem gate; CI testa ambos |
| 16 | Quotas hard por VPS | Manifest deferred decisions; @product follow-up |

## Improvements discarded (Refinements 17-22)

Refinements (γ) NÃO aplicados nesta rodada por escolha de escopo. Viraram OQs delegadas:

| # | Refinement | Destino |
|---|---|---|
| 17 | Wording "i18n completo" no Out of scope | @product follow-up no PRD ou no v1 release notes |
| 18 | Estimativa de recursos heurística — detalhar | `plan-install-wizard.md` AC-IW-16 cobre baseline; refinamento futuro pelo @ux-ui |
| 19 | HSTS + security headers default no Caddy | `plan-caddy-proxy.md` AC-CP-06/07 cobre baseline |
| 20 | UX cancelar-install explícita | `plan-install-wizard.md` AC-IW-20/21 cobre baseline; refinamento UX por @ux-ui |
| 21 | Health endpoint requirement nos apps vps | `plan-install-wizard.md` AC-IW-25/27 cobre (warning, não-bloqueante) |
| 22 | Porta 80/443 colidir | `plan-caddy-proxy.md` AC-CP-13 cobre (install aborta com mensagem clara) |

## Verdict by quality lens

| Critério | Score (1-5) |
|---|---|
| Criticality (resolve gaps que de fato quebrariam @analyst/@dev) | 5 |
| Evidence strength (cache hits frescos + briefing aprovado) | 4 |
| Prioritization clarity (críticos vs importantes vs refinements separados) | 5 |
| Downstream usefulness (cada fase tem ACs verificáveis, ER claro, notes específicas) | 5 |
| Execution realism (7 fases independentes; paralelizáveis quando faz sentido) | 4 |

Nenhum score ≤ 3. Final pass aprovado.

## Pre-made decisions (resumo — full em `manifest.md`)

1. Path B obrigatório (score 21)
2. Caddy admin API > fragments
3. Schema `aioson_auth_*` prefixo
4. JWT_SECRET único por app
5. HTTPS fail = HTTP-only fallback async
6. `manifest_schema_version: "2.0"` explícito
7. Hostinger 1-click → Phase 7 spike paralelo (fora do P0)
8. TTP ≤ 30min realista
9. Postgres = mesmo Prisma config, sem gate
10. `pm2-logrotate` 7d/100MB
11. Crash loop = 5 restarts/60s
12. Resource limit 512MB default
13. Cookies Domain=<exact-host>
14. Password recovery sem SMTP no v1 (out-of-band)

## Deferred decisions (resumo — full em `manifest.md`)

Para @analyst, @architect, @ux-ui, @product follow-up. 10 decisões deferidas, todas com owner explícito e timing definido.

## Notes for @analyst (próximo agente)

- Use `manifest.md` como overview; cada `plan-{phase}.md` tem entities + ACs prontas pra modelar
- 5 regras de validation cross-field no manifest evolution precisam virar business rules formais
- Compat matrix concreta (deferred) é input pro próximo passo (@architect)
- Entities consolidadas: 9 novas distribuídas pelas fases (Installation, App, AppPort, AppRuntime, InstallAuditLog, AppDomain, CertJob, OwnerSession, InstallSession, EnvSecret + 7 `aioson_auth_*` no DB do app)

## Notes for @architect (após @analyst)

- 4 decisões críticas deferidas: pacote `@aioson/play-core` boundary, compat matrix concreta, DNS provider matrix final, CAPTCHA/2FA design
- Phases 1-2 são fundação técnica; design coerente entre runtime + proxy é critical path
- Phase 6 toca em `aioson-auth/sdk/` (repo separado) — coordenar PR

## Path forward

```
@sheldon (DONE)
  ↓
@analyst — produz requirements-aioson-play-online.md (Gate A close)
  ↓
@architect — produz architecture-aioson-play-online.md + decisões deferidas
  ↓
@ux-ui — adapta skill aioson-play-os-ui (light) + design painel + design wizard
  ↓
@pm — quebra em stories executáveis por phase
  ↓
@orchestrator — coordena execução em phase order com paralelismo declarado
  ↓
@dev (×N phases) → @qa (×N phases) → release v1
```

Phase 7 (Hostinger) roda em paralelo, external-blocked; não bloqueia v1 launch.
