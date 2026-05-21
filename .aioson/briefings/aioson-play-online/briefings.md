---
slug: aioson-play-online
created_at: 2026-05-21
updated_at: 2026-05-21
source_plans: ["conversational"]
---

# Briefing — AIOSON Play Online (VPS Host)

## Context

O AIOSON Play hoje é um runtime desktop (Tauri 2) que vive em `C:\dev\aioson-play`. Apps instalados rodam como processos filhos locais, expostos via webview embedado em `127.0.0.1:<porta-dinâmica>`. Identidade é single-owner (Bearer aioson.com no OS keyring, ADR-02 / ADR-05) e o catálogo é puxado de `aioson.com`.

**Trigger atual:** existe um cliente real que construiu uma integração com Mercado Livre dentro do Play desktop e precisa acessá-la de mobile, da equipe, de outros lugares remotamente. Hoje a única forma é abrir o Play na máquina dele — não há caminho "abre no navegador" porque o webview é Tauri-nativo e os contratos assumem `localhost`.

A ideia é criar um projeto separado — **opensource** — chamado `aioson-play-online`, que funciona como **painel admin de hospedagem de apps AIOSON em um VPS** (foco em Hostinger, com app instalável 1-click + script standalone pra qualquer VPS Linux). O Play Online não tenta ser um "OS no browser": ele é um installer + gerenciador, e os apps em si rodam **cada um em sua própria URL pública** (domínio dedicado ou subdomínio). O painel é estilo cPanel/Vercel-dashboard, não dock+taskbar.

## Problem

**JTBD do dono do app:** *"Quando construo um app no Play desktop e meu cliente precisa acessá-lo de mobile, equipe, ou de qualquer lugar pela internet, quero publicá-lo como site online sem reescrever o app — para que o mesmo manifest e o mesmo build valham tanto para desktop quanto para VPS."*

**Quem sente a dor:**
- **Dono do app** (dev no Play): hoje só consegue entregar o app pra o cliente como instalação desktop, perdendo casos de uso onde web é obrigatório (compartilhar com equipe, acessar de mobile, dar acesso temporário a parceiro).
- **Cliente que contratou o app**: depende de máquina específica com Play instalado; sem ubiquidade.
- **Hostinger/VPS user (terciário):** quer "1-click install" igual já existe pra WordPress, mas pro ecossistema AIOSON.

**O que não funciona hoje (concreto, não genérico):**
- Webview Tauri assume `<iframe src="http://127.0.0.1:3301">` — não existe equivalente browser-friendly público
- `process_manager.rs`, `app_process_manager.rs`, `draft_process.rs`, `port_allocator.rs`, `http_server.rs` (ProductBridge `:5180`) são todos Rust — não rodam em VPS Linux sem cross-compilar Tauri ou reescrever em Node
- OS keyring + `%LOCALAPPDATA%\com.aioson.play\` são single-machine
- Apps assumem same-origin via Vite proxy (`port-management.md` §8, limitação #2) — quebra em cross-origin público
- Sem multi-tenant entre clientes do mesmo serviço (cada owner = uma máquina)

## Proposed solution

**Resumo:** `aioson-play-online` é um **projeto separado**, opensource, instalado em um VPS por cliente (single-tenant por VPS — sem multi-tenant entre clientes diferentes). Os apps publicados no marketplace `aioson.com` ganham declaração `targets: ["desktop", "vps"]` no manifest; o Play Online lista do marketplace só os apps com badge `vps`, oferece wizard de instalação que aloca porta interna, gera `.env`, monta vhost no reverse proxy (Caddy) e sobe o processo via PM2 numa URL pública (domínio dedicado ou subdomínio escolhido pelo dono do VPS).

**Princípios:**

1. **Mesmo contrato, runtime diferente.** Apps continuam sendo Node processes com `npm start`, lendo `process.env.PORT` e expondo `/api/aioson-play`. Tudo que hoje é Rust no Play (spawn, port allocator, ProductBridge `:5180`) é reescrito em Node no Play Online. O **app não muda** — muda só quem o spawna e como ele é exposto ao mundo.

2. **Sem shell-OS no browser.** O painel admin do Play Online é cPanel-like (lista de apps instalados, botão "Instalar", logs, restart, config). Apps abrem em URLs próprias, não dentro de janelas-dentro-do-Play. Visitantes do app **não passam pelo painel** — vão direto pra `cliente.com` ou `mercadolivre.cliente.com`.

3. **URL = domínio dedicado ou subdomínio. Subpasta é best-effort.** Cada app é um sistema, não uma página de site. Quem quer site multi-página usa AIOSON dentro de um projeto maior. Padrão: domínio próprio ou `<slug>.cliente.com`. Subpasta exige `supports_subpath: true` no manifest e o dev se responsabiliza por `BASE_PATH`, cookies, assets, OAuth callbacks.

4. **Banco a cargo do dono do VPS.** Reutiliza o modelo atual (`app-database-choice.md`): cada app tem seu `DATABASE_URL`. No Play Online o wizard pergunta a conexão na instalação e grava no `.env` do app. Owner pode apontar todos pro mesmo banco (schemas separados) ou banco-por-app, ou misturar — decisão dele.

5. **Auth do painel admin = dono do VPS.** Single-owner por instância. Modelo provável: login com credenciais do `aioson.com` (Bearer reusa o que já existe) ou senha local. Cada app instalado mantém sua auth interna via `@aioson/auth-sdk` se precisar.

6. **Compatibilidade declarada no manifest e refletida no marketplace.** Campo novo `targets` em `manifest.json` (ex.: `["desktop"]`, `["vps"]`, `["desktop","vps"]`). Marketplace `aioson.com` mostra badges e filtra. Apps `vps_partial: true` declaram funcionalidades reduzidas online (ex.: app YouTube só visualizador, sem extração de legenda).

**Stack provável:**

| Componente | Tecnologia |
|---|---|
| Reverse proxy | Caddy (HTTPS automático via Let's Encrypt, config reload sem downtime) |
| Process manager | PM2 (`pm2 start`, `pm2 logs`, `pm2 restart`, persistência via `pm2 startup`) |
| Painel admin | Node + Express (substitui ProductBridge) + React (reusa o frontend do desktop com `services/` reescrito pra HTTP em vez de `invoke()` Tauri) |
| Persistência interna | SQLite no VPS (instalações, mapeamento app → domínio → porta) |
| Distribuição | App Hostinger 1-click (homologação) + script `curl https://get.aioson.dev/play-online | sh` standalone |

**Fluxo de instalação de um app (Play Online):**

```
1. Owner abre painel admin → escolhe app do marketplace (badge vps)
2. Wizard pede: domínio/subdomínio + DATABASE_URL + outras envs declaradas em app-config.yaml data_bindings
3. Play Online:
   a. clona/baixa o app pra /opt/aioson/apps/<slug>
   b. roda npm ci + npm run build (se necessário)
   c. aloca porta interna (PortAllocator-Node)
   d. grava .env com a config do wizard + PORT alocada
   e. inicia via pm2 start com nome <slug>
   f. gera vhost Caddy mapeando dominio→127.0.0.1:porta
   g. recarrega Caddy (caddy reload — sem downtime)
4. App fica acessível em https://<dominio>
```

## Themes

### Theme 1 — Manifest `targets` + marketplace `aioson-com`

Campo novo `targets: ("desktop"|"vps")[]` em `manifest.json`. Campo `vps_partial: boolean` opcional pra declarar funcionalidade reduzida online. Campo `supports_subpath: boolean` opcional. `aioson.com` (`C:\dev\aioson-com`) ganha colunas no DB de apps publicados, badges na UI do marketplace, filtro por target. Apps existentes ganham default `targets: ["desktop"]` retro — não quebra nada.

### Theme 2 — Runtime VPS (PM2 + Caddy + PortAllocator-Node)

Reescrever em Node a camada que hoje é Rust:
- `port_allocator.rs` → módulo Node com TcpListener bind-test + persistência SQLite (mapping `app_slug → port`)
- `app_process_manager.rs` → wrapper em cima do PM2 (PM2 já cuida de respawn, logs, status)
- `http_server.rs` (ProductBridge `:5180`) → Express servindo `/api/registry`, `/api/mcp/execute`, etc., escutando só na interface local
- Caddy gerenciado via geração de fragmentos de Caddyfile + `caddy reload`

### Theme 3 — Painel admin (Play Online UI)

Estilo cPanel/Vercel-dashboard: lista de apps instalados, botão "Install from marketplace", per-app status/logs/restart, config de domínio, wizard `.env`. **Não** reusar shell + dock + taskbar do desktop (over-engineered pro caso de uso). Mas pode reusar:
- Catálogo de design (`aioson-play-os-ui` skill) pra consistência visual
- Componentes de cards/listas
- Telas de Settings (Auth, Connectors) adaptadas

Camada `services/` do frontend desktop chama `invoke()` Tauri; reescrever pra fetch HTTP no painel.

### Theme 4 — Wizard de instalação por app

O wizard lê `app-config.yaml` do app (campo `data_bindings`) + variáveis `.env.example` do app e gera form dinâmico. Owner preenche, Play Online grava no `.env` do app antes do `pm2 start`. Suporta tipos comuns: `database_url`, `api_key`, `webhook_url`, etc. Resolve a UX do "como conecto meu banco?" sem editar arquivo manual.

### Theme 5 — Auth single-tenant per-VPS

Painel admin tem **um** owner (dono do VPS). Modelo recomendado: login via Bearer aioson.com (reusa identity provider que já existe). Alternativa: senha local. Apps instalados continuam usando `@aioson/auth-sdk` pra operadores próprios — esse SDK já é HTTP-puro, deve funcionar com pequenos ajustes (CORS, cookie SameSite, base URL).

### Theme 6 — Distribuição (1-click + standalone)

Dois caminhos paralelos:
- **App Hostinger 1-click:** homologar Play Online no catálogo Hostinger (pesquisar processo). Cliente clica "instalar" no painel Hostinger e tudo é provisionado.
- **Script standalone:** `curl https://get.aioson.dev/play-online | sh` — instala Node + PM2 + Caddy + Play Online em VPS Linux genérico. Cliente técnico ou qualquer hospedagem.

Opensource desde dia 1 (LICENSE MIT ou Apache 2.0 — decisão fora deste briefing).

### Theme 7 — (Futuro, fora do MVP) Sync offline-first ↔ online

Desktop usa SQLite local, VPS usa Postgres/MySQL. Apps offline-first podem sincronizar quando online. Esse é um **tema separado** que merece briefing próprio. **Não entra no MVP** — exigiria definir CRDT/last-write-wins, conflito, latência, e cada app teria que opt-in. Fica como Open Question `[out-of-scope]`.

## Risks

1. **YouTube/OAuth-loopback breakage.** Apps que dependem de `localhost` no callback (YouTube API pra legendas, OAuth providers com restrição loopback-only, Google APIs com lista de origins) **não funcionam** no VPS. Mitigação: declarar `vps_partial: true` no manifest e o marketplace mostra "funcionalidade reduzida online". Memória `feedback_localhost_required_for_youtube` confirma isso pra YouTube.

2. **Same-origin → cross-origin breakage.** `port-management.md` §8 limitação #2 explícita: apps split-stack hoje usam Vite proxy pra ficar same-origin. No VPS com subdomínios cada app vira cross-origin — quebra CORS, cookies SameSite, autenticação por cookie. Apps precisam ter sido escritos respeitando Authorization Bearer header (já existe SDK), não cookies de sessão. **Risco alto se algum app legacy depende de cookie.**

3. **Caddy reload race.** Instalações concorrentes ou rápidas (install/uninstall em sequência) podem disparar `caddy reload` em paralelo. Caddy aguenta mas a janela entre escrita do Caddyfile e reload tem race possível. Mitigação: file lock no painel pra serializar mutations de proxy.

4. **Custo TLS por app.** Let's Encrypt tem rate limit de 50 certs/semana por domínio raiz. Se um cliente tem 30 apps em subdomínios de `cliente.com`, hit no limite é possível. Mitigação: wildcard cert via DNS-01 challenge (exige DNS API), ou educar cliente a usar wildcard único.

5. **Apps com `requires_services` exigem orquestração extra.** Se app declara `requires_services: ["aioson-auth"]`, Play Online precisa instalar e gerenciar o `aioson-auth` no mesmo VPS antes de instalar o app. Isso multiplica complexidade: dependência transitiva, ordem de boot, healthcheck.

6. **Conflito de porta + race condition em install simultâneo.** PortAllocator-Node precisa locking. Sem isso, 2 instalações simultâneas podem alocar a mesma porta e o segundo `pm2 start` falha com EADDRINUSE.

7. **Painel admin = alvo de ataque.** Porta exposta = superfície de ataque. Auth fraca = VPS comprometido. Recomendação: Bearer aioson.com + 2FA + rate limit + IP allowlist opcional.

8. **Apps com `npm run dev` em vez de `npm start`.** No desktop, dev-link spawna `npm run dev`. No VPS isso não faz sentido (sem hot-reload, sem watch). Apps com targets `vps` **devem** ter `npm run build` + `npm start` estáveis. Pré-requisito do badge vps no marketplace.

9. **Reescrita do `aioson-play` Rust em Node = surface duplo.** A partir do dia 1, dois codebases independentes implementam o mesmo contrato. Bug fix em um precisa ser portado pro outro. **Maior risco de longo prazo**. Mitigação: extrair `PortAllocator`, `AppProcessManager` e ProductBridge em pacotes npm/crates compartilhados onde possível, ou contratos versionados rígidos.

10. **`@aioson/auth-sdk` em apps cloud.** SDK foi desenhado pra single-machine. Slice C já trouxe CORS env-driven. Mas cookies cross-subdomain, refresh token storage, e logout cross-tab em apps publicados podem precisar revisão. Listar como research-able.

## Identified gaps

- **Não sabemos como Hostinger homologa apps 1-click.** Processo, requisitos, tempo. Precisa research direto com Hostinger.
- **Não há definição de schema da tabela interna do Play Online** (apps instalados, domínios, ports, status). Vai sair no PRD.
- **Não há mapeamento de quais apps existentes do marketplace conseguem virar `vps` sem mudança.** Precisa auditoria caso a caso (cada app dono decide).
- **Não há decisão de tecnologia entre Caddy / Nginx / Traefik.** Caddy é o palpite por HTTPS automático + reload simples, mas precisa confirmação após research.
- **Banco interno do Play Online (SQLite ou Postgres) e onde fica fisicamente** está em aberto.
- **Versionamento entre Play Online ↔ Play desktop ↔ manifest** não está definido (compat matrix).
- **Não foi discutido failover / backup do VPS.** Cliente perde o VPS → perde tudo. Provavelmente fora do MVP, mas precisa ser dito.
- **`aioson.com` (`C:\dev\aioson-com`) precisa alteração de schema** pra suportar `targets`. Briefing aqui não muda `aioson.com` — só pede. Provavelmente vira PR separado no repo `aioson-com`.
- **Custo do projeto (tempo).** Não estimado. Vai sair no PRD após @analyst classificar tamanho.

## Sources

Docs canônicas do projeto consultadas nesta sessão:

- `.aioson/docs/integrations/README.md` — índice geral dos contratos de integração
- `.aioson/docs/integrations/platform-architecture.md` — vista de helicóptero (Play + Auth + Apps + aioson.com), componentes, contratos, ADRs
- `.aioson/docs/integrations/ai-app-integration.md` — guia AI-first de criação de apps, 4 perguntas-decisão, env vars canônicas
- `.aioson/docs/integrations/port-management.md` — faixas reservadas, PortAllocator, registry, split-stack, limitações conhecidas (especialmente §8 "Browser deve ficar same-origin")
- `.aioson/docs/integrations/app-database-choice.md` — referenciado (não lido nesta sessão, mas citado pelo dono como modelo a reusar)

Memórias consultadas:
- `feedback_localhost_required_for_youtube` — confirma que apps com YouTube exigem `localhost`, não substitutível por IP/domínio
- `feedback_architectural_decisions_open_dialogue` — preferência por texto livre vs AskUserQuestion fechada

Nenhuma busca web foi realizada nesta sessão. Pesquisas pendentes (Caddy vs Traefik, Hostinger app catalog process, Let's Encrypt rate limits práticos) ficam como Open Questions classificadas `[research-able]`.

## Open questions

1. `[decision-required]` **Auth do painel admin do Play Online: Bearer aioson.com (consistente com desktop) ou senha local (mais simples pra VPS sem aioson.com account)?** Recomendação inicial: Bearer aioson.com. Decisão final pode esperar PRD.
2. `[research-able]` **Como Hostinger homologa apps no catálogo 1-click?** Processo, requisitos, prazo, custo. Precisa contato direto.
3. `[testable]` **Caddy `caddy reload` é seguro em instalações concorrentes?** Spike de 1 dia validando race conditions e file locking.
4. `[decision-required]` **Painel admin reusa stack React do desktop (mais código compartilhado, mais peso) ou começa do zero (mais leve, sem dependências Tauri-relacionadas)?** Recomendação: reusar com `services/` HTTP. Decisão final no PRD.
5. `[research-able]` **`@aioson/auth-sdk` precisa de ajustes pra rodar em apps publicados em subdomínios?** Cookies SameSite, refresh token storage, CORS, logout cross-tab. Verificar com SDK README + Slice C.
6. `[research-able]` **Caddy vs Nginx vs Traefik?** Critério: facilidade de reload dinâmico, HTTPS automático, custo de aprender. Palpite: Caddy.
7. `[decision-required]` **Estratégia de TLS pra muitos subdomínios:** cert por subdomínio ou wildcard via DNS-01? Wildcard exige DNS API integration.
8. `[decision-required]` **Reescrita de `port_allocator.rs` + `app_process_manager.rs` em Node: módulo standalone (pacote npm) ou parte do monorepo `aioson-play-online`?** Extrair como pacote permite share futuro com outros runtimes; embedar é mais rápido.
9. `[out-of-scope]` **Sync offline-first ↔ online (desktop SQLite ↔ VPS Postgres).** Tema rico, exige briefing próprio. Não entra no MVP.
10. `[out-of-scope]` **Failover / backup automático do VPS.** Responsabilidade do dono do VPS no MVP.
11. `[decision-required]` **Versionamento entre Play Online ↔ Play desktop ↔ manifest:** compat matrix igual `software-update-compatibility.md` ou política nova?
12. `[research-able]` **Quais apps do marketplace atual conseguem virar `vps` sem mudança?** Auditoria caso a caso depois de definir o campo `targets`.
