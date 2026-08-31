---
slug: play-online-studio
created_at: 2026-05-28
updated_at: 2026-05-28
source_plans: ["conversational"]
---

# Briefing — Play Online Studio (desenvolvimento de sites assistido por IA no painel)

## Context

O **AIOSON Play Online** hoje é um painel admin (estilo cPanel) single-tenant por VPS Linux que **instala apps** do marketplace `aioson.com` ou de um repo GitHub como subdomínios (`app.dominio.com`). O pipeline de instalação (`git clone → npm ci → prisma migrate → npm build → PM2 → Caddy`) e o redeploy (`git pull → rebuild → restart` com rollback e histórico `DeployLog`) **já estão implementados e aprovados em QA**. Também já existem: GitHub OAuth, Caddy multi-domínio com HTTPS automático (Let's Encrypt), o `apps/portal` (`dominio.com/` + `/dashboard`), o `apps/panel` (admin), alocação de porta, audit, wizard.

O serviço de autenticação **`aioson-auth`** (`C:\dev\services\aioson-auth`) já existe, é opensource no GitHub, roda como serviço no Play desktop e tem um SDK Node consumível por qualquer projeto AIOSON. A intenção é bundlá-lo como `auth.dominio.com` dentro do produto.

**Trigger (o que mudou):** o produto entrega o painel e o serviço de auth, mas o **site principal (`dominio.com`) vem vazio**. Há uma lacuna clara — o dono do VPS (orquestrador) não tem caminho pra **desenvolver o próprio site dentro do painel**, sem IDE local nem terminal manual. O mecanismo que resolve isso **já está provado** no desktop Tauri (`C:\dev\aioson-play`): a tela Terminal → "Continuar vibe coding" de um draft executa `aioson live:start <dir> --tool=<cli> --agent=<@agent>` via PTY (`portable-pty`) e transmite stdin/stdout/resize pra um terminal **xterm.js** no webview. Funciona hoje. A oportunidade é levar esse mesmo mecanismo pra dentro do painel web.

## Problem

**JTBD do dono do VPS (orquestrador):**
> *"Quando preciso evoluir meu site principal — e eventualmente criar outros sites — na minha própria infra, quero descrever o que quero e ter um harness de IA implementando num ambiente de dev versionado dentro do VPS, testar contra banco de teste, e promover pra produção com 1 clique, sem IDE local nem terminal manual — pra que todo o ciclo desenvolver→commitar→deploy aconteça dentro do painel."*

**Analogia do dono (modelo mental do produto):** o painel é o equivalente ao **cPanel/CloudPanel**; os harnesses (Claude Code, Codex, Gemini, opencode) são **os programadores** que ele contrataria; o **AIOSON** é o framework SDD que orienta o desenvolvimento; e o VPS é "o PC dele na nuvem", de responsabilidade total dele. O produto apenas **disponibiliza** esse ambiente.

**Quem sente a dor:**
- **Dono do VPS / orquestrador (persona primária):** tem o conhecimento pra orquestrar AIOSON, hoje desenvolve no desktop ou em projetos locais e publica em `aioson.com`/GitHub. Mas o site público que acompanha o produto vem vazio e não há um caminho "desenvolvo no próprio painel do VPS".
- **(futuro) o mesmo dono querendo hospedar múltiplos sites** na mesma VPS, se o hardware aguentar.

**O que não funciona hoje (concreto, não genérico):**
- O painel instala apps prontos, mas **não permite autoria/desenvolvimento** dentro dele. Varredura no código de produto confirmou **zero** ocorrências de `claude`/`codex`/`harness`/`mcp`/`telegram`/`aioson live` fora das ferramentas AIOSON (`.aioson/`, `.claude/`). A capacidade não existe no produto.
- **Não existe conceito de ambiente dev vs prod**, banco de teste vs banco de prod, nem promoção entre eles. O schema não tem coluna de ambiente; cada app instala com **um** banco e o `.env` é escrito uma única vez.
- **Não existe "criar um site novo"** (scaffold). O que existe é "instalar um app existente" e ligar um domínio a ele via Caddy. Não há automação de **DNS Cloudflare** (o token Cloudflare hoje serve só ao challenge de cert, não à criação de registros).

## Proposed solution

Transformar o Play Online de **instalador/host de apps** em **studio de desenvolvimento + deploy assistido por IA**, reaproveitando ao máximo a espinha de deploy que já existe. A transformação não parte do zero: a metade "commit → deploy pra produção" já está construída; o que se adiciona é a **camada de autoria** em cima dela.

**Princípios:**

1. **Mesmo mecanismo provado, transporte novo.** Levar o fluxo do desktop (`aioson live:start <dir> --tool=<cli> --agent=<@agent> [--resume]`) pra rodar **server-side no VPS** com `node-pty`, streamando o terminal pro browser via **WebSocket** (no lugar dos eventos Tauri → webview nativo). Reaproveita: allowlist de CLIs/agents (equivalente ao `cli_registry.rs`), `--resume`, `aioson live:status --json`, e o tratamento de sessão órfã.

2. **Conta do próprio dono.** O harness loga na conta Claude/Codex **do dono** dentro do terminal, como se fosse a máquina local dele. Custo, credencial e responsabilidade são dele — o produto só disponibiliza o ambiente. (Isso resolve a questão de billing/credencial do harness.)

3. **Ambiente dev versionado → prod 1-clique.** O site vive em `dev.dominio.com` (com `.aioson` pré-instalado e banco de teste); o dono desenvolve via harness, commita no GitHub dele, e promove pra `dominio.com` **reusando o `DeployPipeline` existente**, escolhendo o banco de prod no momento da promoção.

4. **Single-tenant, VPS do dono.** Auth do painel = dono único (SSO já existe no produto). `auth.dominio.com` entra como **deploy do `aioson-auth` existente** (já opensource + SDK), não como código novo.

5. **Multi-site desde o design.** "Criar novo site" provisiona pasta + `.aioson` + registro do app + subdomínios dev/prod + **DNS Cloudflare automático** (reusando o token que o Caddy já usa). Best-effort no MVP, mas o modelo de dados já deve contemplar a possibilidade.

**Delta técnico central (desktop → web):**

| Desktop Tauri (já existe) | Play Online web (novo) |
|---|---|
| `portable-pty` (Rust) spawna o harness | `node-pty` no VPS spawna o harness |
| Eventos Tauri → xterm.js no webview nativo | **WebSocket/SSE** → xterm.js no browser |
| Draft em `~/.local/share/com.aioson.play/drafts/<uuid>/` | Projeto do site em `dev.dominio.com` no VPS, com `.aioson` pré-instalado |
| `cli_registry.rs` (allowlist claude/codex/gemini/opencode + agents) | Mesma allowlist reimplementada no painel |

**Recorte fasado proposto:**
- **Fase A — Terminal de harness no painel (o coração).** Spawn server-side via node-pty + stream WebSocket pro xterm.js. Select "Desenvolver com". Alvo = site vazio em `dev.dominio.com` com `.aioson` pré-instalado. Login do dono no terminal.
- **Fase B — Ambiente dev→prod.** `dev.dominio.com` (banco de teste) → promover pra `dominio.com` (banco de prod) com seleção de banco, em cima do `DeployPipeline` + Caddy.
- **Fase C — Multi-site.** "Criar novo site" → scaffold + `.aioson` + app record + subdomínios dev/prod + DNS Cloudflare automático.
- **Fase D — Futuro.** Telegram (pedir implementação remoto) + MCP expondo as capacidades do Play Online (deploy, trocar banco, ligar domínio) como ferramentas pro harness.

## Themes

### Theme 1 — Terminal de harness web (node-pty + xterm.js + WebSocket)
Reescrever a camada de transporte do desktop. No VPS, o core spawna `aioson live:start <site-dir> --tool=<cli> --agent=<@agent>` via `node-pty`; o painel renderiza xterm.js no browser e troca stdin/stdout/resize via WebSocket. É a única peça realmente grande de engenharia net-new.

### Theme 2 — "Desenvolver com": select de harness + agente
Página que abre ao desenvolver o site: select de harness (claude/codex/gemini/opencode) e, opcionalmente, agente AIOSON (@product/@deyvin/@dev/...). Reusa o conceito de allowlist do `cli_registry.rs`. Após confirmar → abre a página de manutenção (terminal).

### Theme 3 — Site vazio bundled + `.aioson` pré-instalado
O produto entrega `dev.dominio.com` já provisionado: pasta do projeto + `.aioson` instalado, pronto pro harness começar. Decidir o template/stack do "site vazio" (Next.js? estático? skeleton AIOSON?).

### Theme 4 — Ambiente dev↔prod + banco de teste/prod + promoção
Estende `DeployPipeline` + Caddy + schema com o conceito de ambiente. `dev.dominio.com` aponta pra banco de teste; promover gera deploy pra `dominio.com` com seleção do banco de prod. Cuidado especial com migrations destrutivas na promoção.

### Theme 5 — `auth.dominio.com` bundled
Deploy do serviço `aioson-auth` existente como parte do produto, exposto em `auth.dominio.com`. Não é código novo — é wiring de instalação + Caddy + integração com o SDK. Definir como entra no instalador.

### Theme 6 — Multi-site + DNS Cloudflare automático
"Criar novo site": scaffold de pasta + `.aioson` + app record + subdomínios dev/prod + criação de registro DNS via API Cloudflare (reusa token do Caddy, mas **criação de registro ≠ challenge de cert** — é capacidade nova).

### Theme 7 — Gestão de sessão de harness server-side
Lifecycle das sessões de harness (parecido com PM2, mas pra processos interativos): sessão órfã (browser fechou), reconexão, timeout, limites de recurso. O desktop já tem `existingSessionId`/`aioson live:status --json` como base reusável.

### Theme 8 — (Futuro, fora do MVP) Telegram + MCP
Bridge Telegram pra pedir implementação remotamente; MCP expondo capacidades do Play Online (deploy, trocar banco, ligar domínio, operações de arquivo escopadas ao site) como ferramentas pro harness. Padrão inspirado no plugin que o dono viu, mas adaptado ao ecossistema AIOSON.

## Risks

1. **Terminal web = shell remoto no VPS.** Um xterm dirigido pelo browser com um agente que roda comandos arbitrários é, na prática, RCE no VPS se o auth do painel falhar. Mitigação: travar à sessão do dono único autenticado (SSO existente), WSS only, escopo de diretório, e tratar o painel como superfície crítica. É o risco #1 mesmo sendo VPS do próprio dono.
2. **Isolamento dev↔prod no mesmo VPS.** O harness em dev não pode tocar o banco/arquivos de prod. Exige credenciais de banco separadas, diretórios separados e, idealmente, usuário de SO / limites de recurso distintos (PM2 já tem limite de 512MB default).
3. **Login interativo do harness via PTY web.** O fluxo de login do Claude Code/Codex (device-code / OAuth com abrir navegador) precisa funcionar através do PTY streamado — o usuário copia a URL exibida no terminal. Tecnicamente é só um TTY, mas merece um spike de validação.
4. **Sessões órfãs / long-running.** PTYs que sobrevivem ao fechamento da aba; builds longos; sessões esquecidas consumindo CPU. Exige lifecycle server-side (reusar o modelo `session_key`/`run_key` do desktop).
5. **Pressão de recurso.** Múltiplas sessões de harness + builds + vários sites num único VPS pode saturar memória/CPU. Relevante porque o multi-site é objetivo declarado.
6. **Cloudflare: criar registro DNS ≠ challenge de cert.** A automação de DNS pra novos sites é capacidade nova; precisa de escopo de token e ciclo de vida do registro (criar/remover ao criar/deletar site).
7. **Promoção dev→prod com migrations destrutivas.** Selecionar o banco de prod e rodar `prisma migrate deploy` sem salvaguarda pode destruir dados de produção. Precisa de confirmação/backup/dry-run na promoção.
8. **Paridade desktop↔web.** Mesma mecânica em dois transportes (Tauri portable-pty vs Node node-pty). Bug fix num lado precisa portar pro outro — risco de divergência de longo prazo. Mitigação: extrair a lógica de sessão pra um pacote compartilhado onde possível.

## Identified gaps

- **Transporte web-PTY indefinido** (WebSocket vs SSE; estratégia de reconexão; backpressure).
- **Modelo de dados de ambiente** indefinido: site = par dev/prod de app records? coluna `environment`? Como o schema atual (1 app = 1 banco) evolui.
- **Template do "site vazio"** indefinido: qual stack o `dev.dominio.com` traz por padrão.
- **DNS Cloudflare**: API, escopo do token, ciclo de vida do registro — sem definição.
- **Forma de bundling do `auth.dominio.com`**: o serviço existe, mas como entra no instalador do Play Online (auto-instalado no setup? opt-in?).
- **Relação draft (desktop) ↔ projeto de site (VPS)**: mesmo formato de artefato? O scaffold do site reusa o formato de draft?
- **Limites de recurso** por sessão/site não definidos.
- **Custo/tempo do projeto** não estimado — sai depois do `@analyst` classificar tamanho.
- **Recomendação pra fase de enriquecimento do `@product`:** este briefing tem decisões técnicas de peso (transporte web-PTY, isolamento dev/prod, modelo de ambiente) que provavelmente pedem `@architect` durante o PRD. Registrado aqui pro `@product` decidir quando acionar o especialista.

## Sources

Código de produto consultado nesta sessão (grounding real):
- `apps/core/src/lifecycle/deploy.ts` + `apps/core/src/api/routers/deploy.ts` — pipeline git deploy/redeploy existente
- `apps/panel/lib/github-*.ts`, `apps/panel/app/api/github/callback/route.ts`, `apps/panel/components/features/GitHub*.tsx` — GitHub OAuth + UI
- `apps/core/src/caddy/*` — bind multi-domínio + HTTPS automático
- `apps/portal/` — site público `dominio.com/` + `/dashboard`
- `apps/panel/app/(panel)/domains/page.tsx` — visão de domínios
- `.aioson/context/architecture-github-deploy.md` — arquitetura do deploy via GitHub

Protótipo desktop consultado (`C:\dev\aioson-play`):
- `src-tauri/src/maintenance.rs` — spawn PTY de `aioson live:start ... --tool ... --agent ...` + threads reader/writer/resize
- `src-tauri/src/cli_registry.rs` — allowlist de CLIs e agents
- `src/shell/components/drafts-list.tsx` — botão "Continuar vibe coding"
- `src/components/features/harness/harness-terminal.tsx` — xterm.js + FitAddon
- `src/pages/MaintenancePage.tsx`, `src/services/maintenance.ts` — wiring da sessão

Outras:
- `aioson` CLI 1.20.0 disponível no ambiente (`aioson live:start` confirmado)
- `aioson-auth` (`C:\dev\services\aioson-auth`) — opensource + SDK Node, por relato do dono (não lido nesta sessão)

Nenhuma busca web foi realizada nesta sessão.

## Open questions

1. `[decision-required]` **Transporte do terminal web: WebSocket ou SSE?** WebSocket é o natural pra stdin bidirecional + resize. Recomendação inicial: WebSocket (WSS). Decisão final no PRD/@architect.
2. `[testable]` **Login interativo do harness (Claude/Codex) funciona via PTY streamado no browser?** Spike de 1 dia validando o device-code/OAuth através do terminal web.
3. `[decision-required]` **Modelo de ambiente dev/prod:** site = par de app records (um dev, um prod) ou um app record com coluna `environment`? Impacta schema, Caddy e DeployPipeline.
4. `[decision-required]` **Stack do "site vazio" bundled** em `dev.dominio.com`: Next.js, estático, ou skeleton AIOSON genérico?
5. `[research-able]` **Cloudflare DNS:** o token usado hoje pelo Caddy (challenge de cert) tem escopo pra **criar registros**? Senão, qual escopo/credencial nova.
6. `[decision-required]` **Salvaguarda na promoção dev→prod:** confirmação obrigatória + backup automático + dry-run de migration antes de tocar o banco de prod?
7. `[decision-required]` **Bundling do `auth.dominio.com`:** auto-instalado no setup do Play Online, ou opt-in pelo dono?
8. `[research-able]` **Reuso de código entre desktop e web** pra evitar divergência: dá pra extrair a lógica de sessão de harness (`live:start` + status + órfã) num pacote compartilhado?
9. `[decision-required]` **Limites de recurso por sessão de harness e por site** (memória, CPU, timeout de sessão ociosa) — quais defaults.
10. `[out-of-scope]` **Telegram + MCP avançado** — fase D, fora do MVP; merece detalhamento próprio quando chegar a hora.
11. `[out-of-scope]` **Multi-site em escala** (muitos sites + muitos harnesses simultâneos) — o MVP contempla o modelo de dados, mas a operação em escala fica pra depois.
