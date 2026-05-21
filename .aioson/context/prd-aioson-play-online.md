---
briefing_source: aioson-play-online
classification: MEDIUM
---

# PRD — AIOSON Play Online

## Vision

Painel admin web, opensource, single-tenant por VPS, que permite **publicar como sites online os mesmos apps construídos para o AIOSON Play desktop sem reescrever o app** — usando PM2 + Caddy para gerenciar processos, portas e domínios. Cada app vira sua própria URL pública (domínio dedicado ou subdomínio) com HTTPS automático e, quando precisar, auth embarcada no próprio app via SDK dual-mode.

## Problem

Apps construídos no AIOSON Play desktop hoje rodam apenas em webview Tauri sobre `127.0.0.1`. Quando o cliente precisa acessar de mobile, equipe externa, parceiros, ou de qualquer lugar pela internet, não há caminho factível: o webview é Tauri-nativo, ProductBridge (`:5180`) é loopback-only, identidade é single-machine, e contratos do app assumem `localhost`. Dev do app não tem como entregar uma versão "web" sem reescrever a integração. Resultado: o ecossistema fica preso ao desktop e perde casos de uso B2B onde web é obrigatório (compartilhar com equipe, mobile, dar acesso temporário a parceiro, integração com webhooks externos).

## Users

- **Dono do app (developer)** — constrói app no Play desktop e quer publicá-lo como site online sem reescrever; declara `targets: ["desktop","vps"]` no manifest e o mesmo build serve os dois ambientes
- **Dono do VPS (owner)** — contrata VPS (Hostinger, Hetzner, DigitalOcean, etc.), instala Play Online, escolhe apps do marketplace `aioson.com`, configura domínios + envs no wizard, e gerencia start/stop/logs/update pelo painel
- **Operador do app publicado** — usuário final que abre `cliente.com` ou `app.cliente.com` no browser; faz login no próprio app via auth embedded (cada app é silo de auth); **não** passa pelo painel Play Online
- **Visitante público** — quando o app expõe rotas anônimas (landing, listings públicas); chega direto na URL do app
- **`aioson.com` (sistema)** — serve catálogo com badges `targets` por app, valida Bearer do owner, contabiliza licenças/limites por instalação

## MVP scope

### Must-have 🔴

- **Script de instalação standalone do Play Online** — `curl https://get.aioson.dev/play-online | sh` em VPS Linux genérico (Ubuntu/Debian). Instala Node 22, PM2, Caddy v2, MariaDB/MySQL (ou liga a um existente), e o Play Online em `/opt/aioson/play-online`. Sem isso, sem entrega.
- **Painel admin web minimalista** — lista de apps instalados; instalar do marketplace; start/stop/restart/uninstall; ver logs (stdout+stderr via PM2); editar `.env`; ver status do vhost e cert TLS. Único usuário do painel = owner.
- **Auth do painel = Bearer aioson.com (single-owner)** — owner faz login com a mesma conta usada no Play desktop; reusa o fluxo `installation_state` + Bearer existente; tela FirstRun na primeira instalação; consistência com desktop e validação de licença/limites do marketplace.
- **Marketplace `aioson.com` ganha flag `targets`** — DB de apps publicados recebe coluna `targets: ("desktop"|"vps")[]` (default `["desktop"]` retro-compat); badges visíveis na UI; filtro por target. PR separado no repo `C:\dev\aioson-com`.
- **Wizard de instalação de app** — 4 steps: (1) URL (domínio dedicado ou subdomínio + validação de DNS), (2) envs (form dinâmico gerado de `.env.example` + `app-config.yaml::data_bindings`), (3) auth embedded (provisiona tabelas no DB do app se `requires_auth_embedded: true`), (4) revisão. Grava `.env` antes do primeiro `pm2 start`. Valores sensíveis criptografados em repouso no DB do painel.
- **PortAllocator-Node interno** — reescrita em Node do `port_allocator.rs` Rust; aloca portas internas pros apps (faixa 3300+); persistência em DB; locking pra install concorrente; bind-check antes de aceitar porta livre.
- **PM2 spawn dos apps** — `npm ci && npm run build && pm2 start` por app; PM2 cuida de respawn, logs persistentes, status. Substitui Tauri spawn.
- **Caddy vhost auto-gerado** — fragmento de Caddyfile por app (`dominio → 127.0.0.1:porta`); HTTPS automático via Let's Encrypt (HTTP-01 default); `caddy reload` sem downtime; file-lock pra evitar race em install concorrente; rollback do fragment se reload falhar.
- **Manifest evolution** — campos novos `targets: ("desktop"|"vps")[]`, `vps_partial: boolean` (funcionalidade reduzida online, ex: app YouTube sem extração de legenda), `supports_subpath: boolean` (best-effort), `requires_auth_embedded: boolean`. Default retro-compat: ausente = `["desktop"]`.
- **`@aioson/auth-sdk` dual-mode (Jetstream-style)** — mesmo pacote, dois modos via env: `AIOSON_AUTH_EMBEDDED=true` faz o SDK rodar backend de auth interno (tabelas `users`/`roles`/`permissions`/`revocations` provisionadas no DB do próprio app via migrations Prisma rodadas pelo install); ausente = modo legacy (chama Play Service externo igual hoje). Mesmo código do app desktop e VPS. Sem orquestração de service compartilhado no VPS no v1.
- **Banco interno do Play Online** — MariaDB/MySQL default (universalmente disponível em hospedagens; Hostinger oferece nativo); Postgres como alternativa via env var. Schema via Prisma. Tabelas: `installations`, `apps`, `app_ports`, `app_domains`, `owner_sessions`, `install_audit_log`, `env_secrets_encrypted`.
- **1-click install Hostinger** — homologação no catálogo de apps Hostinger (ou Hostinger Builder/n8n-style se for o caminho factível). Cliente clica no painel Hostinger e o Play Online é provisionado automaticamente com URL pronta. Canal de aquisição central — owner não precisa SSH.

### Should-have 🟡

- **Múltiplos domínios via wildcard cert** — DNS-01 challenge com API key de provedor DNS (Cloudflare, Route53, etc.) configurada pelo owner; painel mostra estado da resolução antes de tentar emitir cert
- **Update de app** — painel mostra "última versão disponível"; botão Update faz `pm2 stop` → backup `.env` + DB → `git pull`/tarball novo → `npm ci && npm run build` → migrations → `pm2 start`; rollback automático se health check falhar em 60s
- **Backup/export do Play Online** — botão gera tarball com `.env`s + banco interno + Caddyfile fragments; usado pra migrar de VPS
- **Logs paginados com filtro de nível** (info/warn/error) — base PM2 + parse opcional de JSON logs
- **Subpasta (`site.com/<slug>`)** — best-effort para apps com `supports_subpath: true`; painel deixa explícito que é experimental
- **Modo dark/light no painel** — toggle no header; light mode default

## Out of scope

- **`requires_services` no VPS no v1** — Play Online v1 só instala apps com `requires_services: []` OU apps cuja auth é resolvida via auth embedded. Apps que dependem de `aioson-auth` Play Service compartilhado ficam `targets: ["desktop"]` até v2 (quando definirmos o modelo de service compartilhado no VPS)
- **SSO automático entre apps do mesmo VPS** — cada app é silo de auth (consequência do embedded); login em `appA.cliente.com` não passa pra `appB.cliente.com`; quem quer SSO usa IdP externo (Auth0/Clerk/Google) que os apps já podem integrar individualmente
- **Painel multi-user** — único usuário do painel = owner do VPS; operadores vivem dentro de cada app, não no painel
- **Sync offline-first desktop ↔ online** — desktop SQLite ↔ VPS MySQL com merge/CRDT; tema rico que merece briefing próprio; já marcado out-of-scope no briefing fonte
- **Failover / backup automático do VPS** — responsabilidade do dono do VPS (snapshot Hostinger, etc.)
- **CloudPanel/cPanel integration** — Play Online roda standalone; coexistência OK mas sem integração formal no v1
- **Marketplace clonado/embedded no painel Play Online** — v1 puxa via API do `aioson.com`, sem cópia local
- **Apps desktop-only no marketplace VPS** — apps que dependem de OS APIs (filesystem do usuário, OS keyring, native dialogs, integrações loopback obrigatórias como YouTube legendas) ficam `targets: ["desktop"]`
- **i18n completo do painel** — v1 nasce em pt-BR + en (paridade com Play desktop); locales adicionais ficam pra v2

## Delivery plan _(@pm)_

Refere `.aioson/plans/aioson-play-online/manifest.md` pra detalhe completo. Resumo sequenciado:

### Phase 1 — Launch (`runtime-core` + `manifest-evolution` em paralelo)
1. **`runtime-core`** — fundação: PortAllocator-Node + PM2 wrapper + Prisma schema + CLI lifecycle. Sem isso nada existe. **12 slices** detalhados em `plan-runtime-core.md`.
2. **`manifest-evolution`** (paralelo) — campos `targets`/`vps_partial`/`supports_subpath`/`requires_auth_embedded` no manifest + PR coordenado em `aioson-com`. Não bloqueia Phase 1 dev mas precisa estar pronto antes de marketplace listar apps `vps`.

### Phase 2 — Network surface (`caddy-proxy` + `panel-ui-core`)
3. **`caddy-proxy`** — depende de Phase 1. Caddy admin API + cert TLS automático + plan B HTTP-only fallback.
4. **`panel-ui-core`** (paralelo a `caddy-proxy`) — Next.js painel + Bearer aioson.com auth + dashboard per-app actions. Consome tRPC da Phase 1.

### Phase 3 — Onboarding (`install-wizard` + `sdk-embedded-auth`)
5. **`install-wizard`** — depende de `caddy-proxy` + `panel-ui-core`. Wizard 4-step + SSE logs + cancel-install.
6. **`sdk-embedded-auth`** (paralelo, repo `aioson-auth/sdk`) — modo `EMBEDDED=true` no SDK + bootstrap 1ª conta + recovery sem SMTP.

### Phase 4 — Distribution (`hostinger-homologation` — external-blocked, spike paralelo)
7. **`hostinger-homologation`** — research + submissão Hostinger Apps Catalog. Roda em paralelo desde que Phases 1-4 estejam estáveis em VPS genérico.

### Follow-up (pós-v1, fora deste delivery)
- Sync offline-first desktop ↔ online (briefing futuro)
- Quotas + pricing model (@product follow-up)
- Backup automático do DB interno (@product follow-up)
- 2FA + CAPTCHA painel (slice futura)

## User flows

### Flow 1 — Owner instala Play Online (Hostinger 1-click)

1. Owner contrata VPS na Hostinger → catálogo de apps → clica "AIOSON Play Online" → "Instalar"
2. Hostinger provisiona VPS + executa script de instalação automaticamente
3. Owner recebe email com URL temporária (`https://<vps-id>.aioson-play.host`) ou link mágico
4. Owner abre painel → tela FirstRun pede login Bearer aioson.com
5. Owner loga com conta `aioson.com` → vira owner permanente daquela instalação Play Online (registro `AiosonPlayInstallation` no aioson.com)
6. Painel renderiza dashboard vazio: "Você ainda não instalou nenhum app — escolha um do marketplace"

### Flow 2 — Owner instala Play Online (VPS genérico via script)

1. Owner contrata VPS Linux genérico (Hetzner, DigitalOcean, Hostinger sem 1-click, OVH, etc.)
2. Conecta via SSH → roda `curl https://get.aioson.dev/play-online | sh`
3. Script instala Node 22, PM2, Caddy v2, MariaDB (ou liga existente), Play Online em `/opt/aioson/play-online`
4. Script imprime URL temporária `https://<vps-ip>.nip.io` ou orienta owner a apontar `play.dominio-do-cliente.com` → IP do VPS
5. Owner acessa painel → FirstRun → mesmo flow do Hostinger

### Flow 3 — Owner instala um app do marketplace

1. Painel → "Instalar do marketplace" → lista apps filtrada por `targets: vps` puxada do `aioson.com`
2. Owner escolhe app → wizard de 4 steps abre
3. **Step 1 (URL):** owner escolhe domínio dedicado (`atendimento.com.br`) ou subdomínio (`atendimento.play.cliente.com`); painel valida resolução DNS atual antes de aceitar (lookup A-record)
4. **Step 2 (envs):** painel lê `.env.example` do app + `app-config.yaml::data_bindings` → gera form dinâmico (DATABASE_URL, API keys, webhook URLs, etc.); valores secretos marcados como sensíveis e cifrados antes de gravar no DB do painel
5. **Step 3 (auth embedded):** se manifest tem `requires_auth_embedded: true`, painel pergunta se deve provisionar tabelas de auth no DB do app (yes default); gera `JWT_SECRET`; seta `AIOSON_AUTH_EMBEDDED=true` no `.env`; primeira conta admin do app é criada com email do owner aioson.com
6. **Step 4 (revisão):** mostra resumo + estimativa de recursos
7. Owner confirma → painel: aloca porta interna → clona/baixa tarball do app → `npm ci && npm run build` → roda Prisma migrations no DB do app → grava `.env` → `pm2 start` → gera Caddyfile fragment → `caddy reload` → aguarda cert TLS Let's Encrypt
8. Painel mostra logs em tempo real durante install
9. App responde no port interno + TLS ativo → card vira verde → owner clica e abre URL pública

### Flow 4 — Operador faz login num app publicado

1. Operador acessa `atendimento.cliente.com` no browser
2. App detecta `AIOSON_AUTH_EMBEDDED=true` → SDK renderiza tela de login própria (sem chamar service externo)
3. Operador digita email/senha → SDK chama `/auth/login` interno do mesmo app
4. Backend valida via Prisma + tabelas locais (do DB do app) → emite JWT com `permissions[]` no payload (mesmo formato do desktop pós-Slice A)
5. SDK persiste JWT em localStorage → operador usa o app
6. Cada app é silo de auth — `relatorios.cliente.com` não compartilha sessão com `atendimento.cliente.com`

### Flow 5 — Owner atualiza um app

1. Painel mostra badge "atualização disponível" no card; owner clica "Atualizar"
2. Painel checa compat (manifest version increment, breaking changes declaradas em `compat`)
3. Owner confirma → `pm2 stop` → backup `.env` + dump do DB do app → `git pull`/tarball novo → `npm ci && npm run build` → migrations Prisma → `pm2 start`
4. Health check (HTTP probe na rota `/api/health` ou `/api/aioson-play`) em até 60s → success ou rollback automático
5. Caddy não é tocado durante update (HTTPS estável)

## Success metrics

- **Adoption** — ≥ 10 instalações Play Online ativas com ≥ 1 app rodando cada, em 3 meses pós-launch
- **Time-to-publish (TTP)** — ≤ 15 minutos do "Play Online instalado" até "primeiro app rodando em URL pública com HTTPS" para apps sem `data_bindings` externos
- **Marketplace coverage** — ≥ 30% dos apps oficiais publicados em `aioson.com` declaram `targets: ["desktop","vps"]` em 6 meses
- **Install reliability** — ≥ 95% das instalações de app completam sem erro de provisionamento (porta + vhost + cert)
- **Hostinger homologation** — Play Online aprovado no catálogo 1-click em ≤ 6 meses pós-v1
- **Opensource health** — repo público (provável `aioson-play-online` em GitHub) com ≥ 50 stars em 6 meses e ≥ 3 contribuidores externos

## Open questions

- **TLS strategy detalhada** — cert por subdomínio (HTTP-01, simples mas rate limit Let's Encrypt 50/sem por raiz) vs wildcard via DNS-01 (mais robusto, exige API DNS provider). Definir matriz com defaults e quando subir de tier — `[decision-required, @architect]`
- **Reescrita `port_allocator.rs` + `app_process_manager.rs` em Node** — módulo standalone (`@aioson/play-core` npm package) reaproveitável vs embedded no repo `aioson-play-online`. Standalone permite outras runtimes futuras compartilhar o contrato — `[decision-required, @architect]`
- **Compat matrix Play Online ↔ Play desktop ↔ manifest version** — seguir `software-update-compatibility.md` existente ou política nova específica pro VPS — `[decision-required, @analyst]`
- **Hostinger 1-click homologation process** — requisitos técnicos do catálogo, formato de submissão (Hostinger Apps vs Hostinger Builder), prazo, eventual custo. Sem isso, P0 fica em risco — `[research-able]`
- **`@aioson/auth-sdk` modo embedded — design detalhado** — schema das tabelas no DB do app, migrations idempotentes, coexistência com migrations próprias do app, fluxo de recovery de senha sem service externo, política de coexistência com outras tabelas Prisma do app — `[research-able + decision-required, @architect]`
- **Wizard de domínio** — UX de validação DNS antes de provisionar (quanto tempo aguardar propagação, mensagens de erro, fallback se cliente ainda não apontou) — `[testable, @ux-ui]`
- **Política de quotas por VPS** — limite hard de apps por instalação Play Online ou cabe quanto o owner aguentar? — `[decision-required, @product follow-up]`
- **Pricing / business model** — Play Online é opensource grátis. Mas catálogo `aioson.com`: apps publicados com `targets: ["vps"]` têm licença diferente? Mesma? Cobra por instalação ativa? — `[decision-required, @product follow-up]`
- **Auditoria de apps existentes** — quais apps publicados no marketplace hoje conseguem virar `targets: ["vps"]` sem mudança? Auditoria caso a caso depois que o campo for adicionado em `aioson.com` — `[research-able, @analyst]`
- **Logs structured** — PM2 captura stdout/stderr puros; painel quer parse JSON logs com filtro por nível ou começa com texto plain? — `[decision-required, @ux-ui follow-up]`
- **Backup do banco interno do Play Online** — auto-snapshot incremental ou só export manual via botão no v1? — `[decision-required]`
- **CAPTCHA / rate-limit do painel admin** — porta exposta é alvo. Login Bearer aioson.com + 2FA? IP allowlist opcional? — `[decision-required, @architect]`
- **Naming do repo opensource** — `aioson-play-online` confirmado no briefing, mas vale revisar antes de criar repo público (SEO, distinção clara do desktop) — `[decision-required]`

## Acceptance criteria _(@pm)_

Critérios de release v1 do Play Online. Referenciam ACs detalhadas em `plan-{phase}.md` e no `harness-contract.json` (URGENT, 15 binary criteria). Fonte oficial pra `@qa` automation lê o harness contract; tabela abaixo é a versão PRD-level orientada a feature.

| AC | Phase | Descrição | Verifica |
|---|---|---|---|
| AC-apo-01 | runtime-core | `PortAllocator-Node` aloca portas únicas sob concorrência (5 paralelos = 5 portas distintas com file-lock) | @qa via `harness-contract C1` |
| AC-apo-02 | runtime-core | CLI `play-online install <fonte>` executa lifecycle completo end-to-end sem orphan state | C2 |
| AC-apo-03 | runtime-core | Crash loop policy: 5 restarts/60s marca `crash_state=crash_loop` + para tentativas | C14 |
| AC-apo-04 | runtime-core | Script standalone instala stack completa em Ubuntu 22.04 limpo (Node+PM2+Caddy+MariaDB+Play Online) | C15 |
| AC-apo-05 | caddy-proxy | Caddy admin API bind funcional + cert TLS Let's Encrypt automático em ≤ 90s | C3 |
| AC-apo-06 | caddy-proxy | Plan B HTTPS fail → vhost HTTP-only criado + CertJob retry async até 24h; install **não aborta** | C4 |
| AC-apo-07 | panel-ui-core | Auth Bearer aioson.com + modo degradado quando aioson.com inacessível (não trava painel) | C5 |
| AC-apo-08 | install-wizard | Wizard 4-step end-to-end com SSE logs em tempo real até URL pública acessível com TLS | C6 |
| AC-apo-09 | install-wizard | Cancel-install: pré-confirm = zero side-effects; pós-confirm = cleanup best-effort verificado | C7 |
| AC-apo-10 | manifest-evolution | Validation cross-field rejeita 3 fixtures inválidas (vps+requires_services, requires_auth_embedded sem vps, vps_partial sem notes) | C8 |
| AC-apo-11 | manifest-evolution | Retro-compat: manifest v2.0 carrega no parser desktop sem erro (ignora campos `vps_*`) | C9 |
| AC-apo-12 | sdk-embedded-auth | Migrations Prisma idempotentes + bootstrap 1ª conta admin (rodáveis 2× sem erro) | C10 |
| AC-apo-13 | sdk-embedded-auth | Isolamento cookies entre apps no mesmo apex (`Domain=<host-exato>` sem dot prefix) | C11 |
| AC-apo-14 | sdk-embedded-auth | JWT shape idêntico modo embedded vs service-mode (`binding_id` + `permissions[]`) | C12 |
| AC-apo-15 | sdk-embedded-auth | Performance: `requireAuth` middleware p99 ≤ 5ms com cache warm | C13 |

> **QA automation source-of-truth:** `.aioson/plans/aioson-play-online/harness-contract.json` (`contract_mode: URGENT`).
> **Mapping:** AC-apo-N → criterion `C{N}` no harness contract.

## Visual identity

### Design skill

`aioson-play-os-ui` (registrado em `project.context.md`; localização real: `.aioson/installed-skills/aioson-play-os-ui/SKILL.md`). **Reuso parcial confirmado pelo @ux-ui** — ver `.aioson/context/ui-spec-aioson-play-online.md` § "Design skill activation":

**Herdado verbatim:** token contract completo (cores dark + light, lifecycle 6-step, tipografia Inter/JetBrains Mono, spacing 4px-base, radius, semantic), componentes-base (badges, buttons, cards, callouts, tables, code blocks, status dots), discipline de bordas (1px solid `--border`).

**NÃO usado** (decisão consciente — produto SaaS dashboard, não OS-shell): primitives de OS-shell (`app-window` chrome + traffic lights, `dock`, `taskbar`, `app-switcher`, `tray`, `command-palette`, multi-window snap zones, padrão `os-shell` page composition).

**Adicionado** (9 componentes novos especificados em `ui-spec-aioson-play-online.md`): `ShellLayout` (sidebar+topbar SaaS), `Sidebar`, `Topbar`, `UserMenu`, `LocaleSwitcher`, `ThemeToggle`, `AppStatusCard` (signature element), `WizardProgressIndicator`, `EnvFormGenerator`, `DnsValidationFeedback`, `LiveLogPane`.

**Skill NÃO precisa modificação** — light mode já é suportado nativamente via `data-theme="light"`. O ui-spec apenas declara light como **default** do painel (B2B dev-facing) com dark opt-in.

**Design direction confirmada pelo @ux-ui (2026-05-21):** `Precision & Density` (do design-execution.md) + Light default + Dark toggle. Compact, borders-only, cool slate. Sem cores quentes (esse é Warmth & Approachability — wrong direction pra B2B admin).

### Aesthetic direction

Limpo, profissional, B2B SaaS. Referências mentais: **Vercel Dashboard**, **Railway**, **Coolify**, **Fly.io Dashboard**, **Hetzner Cloud Console**. Distância proposital da estética OS-like do Play desktop — produto diferente, audiência diferente (sysadmin/dev de empresa, não usuário final de OS).

### Color & theme

- **Light mode** (default) e **dark mode** (toggle no header)
- Cores principais herdadas do skill: navy primary, green accent, neutrals balanceados pra light/dark
- Estados bem definidos: success (verde forte), warning (âmbar), error (vermelho), info (azul). Aplicáveis a status de app, vhost, cert TLS

### Typography

Confirmado pelo @ux-ui: **Inter** (UI) + **JetBrains Mono** (code/tokens/shortcuts), herdado verbatim do skill (`design-tokens.md`). Anchor: 13px body / 14px card title. Tipografia scale de 6 steps documentada no skill é reusada sem ajuste.

### Motion & interactions

Sutil. Loading states durante install, transições entre estados do app (installing → running → error), toast notifications para ações async (cert emitido, vhost recarregado, install concluído). Sem animações decorativas — produto B2B.

### Component style

- **shadcn/ui** como base (consistente com Next.js + Tailwind ecosystem)
- Variantes próprias do `aioson-play-os-ui` quando necessário
- Acessibilidade WCAG AA mínimo

### Quality bar

"Vercel dashboard quality". Não é o produto carro-chefe visual do ecossistema AIOSON, mas precisa transmitir **confiança e domínio do problema**. Owner está confiando dados do negócio dele aqui — não pode parecer hobby project. Foco em clareza informacional > rebuscamento visual.
