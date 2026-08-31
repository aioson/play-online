---
slug: dokploy-inspired-paas
created_at: 2026-06-03
updated_at: 2026-06-03
source_plans: ["researchs/dokploy/summary.md", "researchs/dokploy/docs/01-dokploy-complete-analysis.md", "researchs/dokploy/docs/02-aioson-current-state.md", "researchs/dokploy/docs/03-gap-analysis.md", "researchs/dokploy/docs/04-implementation-roadmap.md", "researchs/dokploy/docs/05-gaps-adicionais.md", "researchs/dokploy/docs/06-analise-video-fonte.md"]
methodology: cagan-discovery
---

# Briefing — Dokploy-Inspired PaaS para AIOSON Play Online

## Context

O **AIOSON Play Online** nasceu como painel single-tenant por VPS para publicar apps AIOSON do ecossistema desktop como sites online. O PRD implementado define uma stack bare-metal: Node 22, Fastify + tRPC, Next.js panel, Prisma, PM2 para processos e Caddy para proxy/HTTPS. O estado atual registrado em `researchs/dokploy/docs/02-aioson-current-state.md` aponta que as Phases 1-6 já passaram por QA: runtime core, Caddy proxy, painel, install wizard, manifest evolution e embedded auth.

A pesquisa em `researchs/dokploy/` muda o horizonte. Dokploy aparece como referência de PaaS self-hostable: instalação por um comando, Docker Swarm, Traefik, Postgres, Redis, builds por Nixpacks/Railpack/Dockerfile, bancos gerenciados, deploy via Git, templates, preview deployments, monitoramento, backups, notificações, API pública, CLI e MCP. A análise do vídeo-fonte reforça que o valor percebido pelo usuário não está na quantidade de knobs, mas na sensação de "Vercel/Netlify no meu VPS": conectar Git, criar banco, auto-detectar build, apontar domínio, fazer push e ver o deploy acontecer.

**Trigger:** depois de o Play Online provar o caminho "apps AIOSON online", surgiu a ambição de resolver um problema mais amplo: hospedar e operar **qualquer app** no VPS do dono, sem obrigar o usuário a dominar Docker, proxy, banco, certificado, webhook e backup manualmente.

Este briefing não substitui o PRD `aioson-play-online` e não se confunde com o briefing `play-online-studio`. O primeiro é a base PM2+Caddy para apps AIOSON. O segundo trata de desenvolvimento assistido por IA dentro do painel. Este briefing trata da evolução do Play Online para uma **PaaS híbrida inspirada no Dokploy**.

## Problem

**JTBD do dono do VPS / dev independente:**

> Quando meus projetos deixam de ser um app AIOSON isolado e passam a exigir apps genéricos, banco, preview, deploy por Git, logs, backups e manutenção, quero um painel self-hosted que transforme meu VPS em uma plataforma de deploy simples, para eu ter autonomia parecida com Vercel/Netlify/Hostinger sem pagar uma plataforma fechada ou passar horas configurando infra manualmente.

**Quem sente a dor:**

- **Dono do VPS / founder técnico:** quer hospedar vários projetos próprios e de clientes no mesmo VPS, com menos atrito operacional.
- **Dev que já usa AIOSON:** começa com apps AIOSON, mas precisa publicar também sites Next.js, apps Laravel, APIs, bancos, n8n, ferramentas internas e templates open-source.
- **Operador técnico leve:** sabe apontar DNS e conectar GitHub, mas não quer manter Docker Compose, Traefik/Caddy, backups, logs e certificados por SSH.

**O que não funciona hoje:**

- O Play Online atual instala apps AIOSON e alguns fluxos GitHub, mas não é uma plataforma genérica de deploy.
- Não há runtime Docker, bancos gerenciados, queue Redis, deploy por build auto-detectado, Docker Compose, previews, templates, backups, monitoramento, notificações, API pública ou multi-server.
- O modelo mental atual é "instalador/host de apps AIOSON"; o modelo mental desejado é "painel PaaS no VPS do dono".

## Proposed solution

Evoluir o Play Online para uma **PaaS híbrida**:

- **PM2 + Caddy continuam válidos para apps AIOSON existentes**, preservando o investimento já implementado.
- **Docker entra como runtime paralelo para apps genéricos, bancos e stacks**, com uma abstração de runtime em torno de operações comuns: deploy, stop, start, restart, status, logs e metrics.
- **A experiência inicial prioriza simplicidade**, não paridade completa com Dokploy: instalação por um comando, conexão GitHub/Git, Project → Environment → Service, deploy sem Dockerfile via Nixpacks/Railpack, banco gerenciado 1-clique, domínio por app e auto-deploy por webhook.
- **Caddy vs Traefik fica como decisão de arquitetura**, não como premissa já fechada. Caddy está implementado e funciona bem no Play Online; Traefik tem vantagem em Docker/Swarm e é a escolha do Dokploy.
- **A paridade com Dokploy é inspiração, não contrato.** O briefing deve ajudar `@product` a decidir quais capacidades entram no primeiro PRD e quais ficam como follow-up.

Hipótese de recorte inicial para PRD:

1. Fundação Docker opcional/coexistente.
2. Modelo Project → Environment → Service.
3. Git provider + build auto-detectado para apps genéricos.
4. Bancos gerenciados em Docker.
5. Internal Docker networking entre app e banco.
6. Domínio + SSL por app.
7. Auto-deploy via webhook.
8. Logs e deploy history suficientes para debug.

Backups, monitoramento, templates, terminal web, preview domains, multi-server, API pública, CLI e MCP são fortes, mas precisam ser ordenados por valor, risco e dependência.

## Themes

### Theme 1 — Runtime híbrido PM2 + Docker

O Play Online já tem PM2, Caddy, PortAllocator, lifecycle handlers e InstallWizard aprovados. A proposta é adicionar Docker sem quebrar esse caminho. A abstração `RuntimeProvider` sugerida no roadmap é uma boa direção, mas precisa ser endurecida: quais operações são comuns, quais são específicas de Docker, e quais capacidades PM2 nunca terá.

### Theme 2 — Experiência PaaS para apps genéricos

O núcleo de valor percebido vem do fluxo: conectar Git → escolher repo → auto-detectar build → configurar envs/domínio → deploy → auto-deploy no push. A pesquisa indica que Railpack/Nixpacks e templates 1-clique são percebidos como "mágica" porque removem Dockerfile e configuração manual.

### Theme 3 — Bancos gerenciados e internal networking

Dokploy trata bancos como serviços first-class: Postgres, MySQL, MariaDB, MongoDB, Redis e libsql. Para Play Online, o primeiro salto de valor é criar banco 1-clique com credenciais geradas e hostname interno acessível pelo app Docker. Isso muda o produto de "host de app" para "ambiente de aplicação".

### Theme 4 — Domínios, SSL e proxy

Play Online já tem Caddy e HTTPS automático. Dokploy usa Traefik, labels Docker, File Provider, middlewares, redirects, custom certs e proxy UI. O tema real não é "trocar por Traefik", mas definir um contrato de proxy que suporte app PM2, container Docker, banco exposto quando necessário, redirects, path routing e debug sem expor complexidade demais.

### Theme 5 — Operação: fila, logs, rollback, manutenção

Dokploy tem Redis queue, cancel deployment, kill build, deployment history, cleanup, self-update, Docker prune e manutenção. Play Online tem `DeployLog` e lifecycle básico. A lacuna crítica é tornar deploys concorrentes, longos e falhos operáveis sem SSH.

### Theme 6 — Templates, previews e terminal web

O vídeo-fonte destaca templates, preview/temp domains e terminal web como diferenciais fortes. Eles não precisam ser Fase 0, mas devem entrar cedo o suficiente para o produto não parecer apenas "um Dokku com UI". Terminal web também cruza com o briefing `play-online-studio`, então `@product` precisa decidir se será uma capacidade comum ou separada.

### Theme 7 — Multi-tenancy, API, CLI e MCP

Dokploy tem Organization → Project → Environment → Service, API OpenAPI 3.1, CLI com centenas de comandos e MCP. Para Play Online, multi-user completo conflita com o PRD original single-owner. Talvez o primeiro passo seja Project → Environment → Service sem times; API/CLI/MCP podem vir como superfície de automação depois do domínio do modelo.

## Risks

1. **[Value] Perder foco do diferencial AIOSON.** Se o objetivo virar "copiar Dokploy", o Play Online entra em competição direta com uma ferramenta madura. O valor precisa ser "PaaS simples no VPS do dono, integrada ao ecossistema AIOSON", não paridade por checklist.
2. **[Value] Apps AIOSON podem virar minoria no próprio produto.** O usuário quer apps genéricos, mas o produto nasceu para publicar apps AIOSON. `@product` precisa decidir se isso é evolução natural ou mudança de posicionamento.
3. **[Usability] Superfície de configuração pode ficar pesada.** Dokploy tem muitas features. Reproduzir tudo cedo pode gerar painel denso demais para o usuário que só quer deploy simples.
4. **[Usability] Docker, proxy, build, banco e DNS são domínios diferentes.** O fluxo precisa esconder complexidade sem impedir debug quando algo quebra.
5. **[Feasibility] Runtime híbrido duplica caminhos críticos.** PM2+Caddy e Docker/Traefik-or-Caddy terão lifecycle, logs, health checks, rollback, portas e domínio. Sem contratos claros, vira duas plataformas dentro de uma.
6. **[Feasibility] Docker socket é superfície crítica.** Um painel com acesso ao Docker socket pode controlar o host inteiro. O modelo de auth, permissões, auditoria e isolamento precisa subir de rigor.
7. **[Feasibility] Build auto-detectado traz matriz grande.** Nixpacks/Railpack cobrem várias stacks, mas cada linguagem tem edge cases. O PRD precisa começar com matriz limitada e fixtures reais.
8. **[Feasibility] Bancos gerenciados elevam o custo de suporte.** Criar DB é fácil; backup, restore, upgrade, volume, corrupção, senha, exposição de porta e migração são a parte cara.
9. **[Viability] Suporte operacional pode explodir.** Um produto open-source que gerencia VPS, Docker, DNS, banco e SSL vira ponto de culpa para falhas de infra do usuário.
10. **[Viability] Multi-tenancy e billing podem conflitar com open-source self-hosted.** Dokploy separa core OSS, cloud e enterprise. Play Online precisa decidir cedo se haverá cloud, marketplace monetizado, limits ou apenas self-hosted.
11. **Risk of NOT doing it:** Play Online pode ficar preso ao nicho "instalador de apps AIOSON", enquanto usuários esperam um painel mais completo para operar seus projetos no VPS. A comparação com Dokploy/Coolify/Railway torna essa lacuna visível.

## Identified gaps

### Gap: Posicionamento
- Current state: Play Online é um painel single-tenant para apps AIOSON online.
- Desired state: painel PaaS self-hosted capaz de operar apps AIOSON e apps genéricos.
- Delta: decisão de produto sobre foco, promessa e público primário.

### Gap: Runtime
- Current state: PM2 + Caddy bare-metal, sem Docker.
- Desired state: runtime Docker opcional/coexistente para apps genéricos, bancos e compose.
- Delta: abstração de runtime, instalação Docker, lifecycle, logs, status e rollback.

### Gap: Modelo de produto
- Current state: `App` instalado, domínio, porta, envs e owner single-user.
- Desired state: Project → Environment → Service, com apps, bancos e stacks agrupados.
- Delta: nova taxonomia, schema e UX sem necessariamente virar multi-user completo.

### Gap: Build/deploy
- Current state: install/redeploy de apps AIOSON e GitHub parcial.
- Desired state: GitHub/GitLab/Bitbucket/Gitea/Git genérico, Nixpacks/Railpack/Dockerfile/static, webhook auto-deploy e cancel/kill build.
- Delta: build pipeline genérico, fila, provider abstraction, webhook security.

### Gap: Dados e persistência
- Current state: banco interno do Play Online e envs dos apps; sem DB-as-service.
- Desired state: bancos Docker gerenciados, credentials, volumes, backups e restore.
- Delta: provisionamento, secret handling, volume lifecycle, backup/restore path.

### Gap: Operabilidade
- Current state: logs PM2 e `DeployLog`, sem métricas, sem backups, sem notificações.
- Desired state: logs de build/app/db/proxy, métricas básicas, alerts, backups S3, cleanup e manutenção.
- Delta: observabilidade e rotinas de manutenção priorizadas por risco.

### Gap: Automação externa
- Current state: tRPC interno e CLI oclif de operação local.
- Desired state: API pública, CLI npm e eventualmente MCP.
- Delta: auth por API key, OpenAPI, rate limits, versionamento e suporte.

## Sources

- `researchs/dokploy/summary.md` — resumo consolidado da pesquisa.
- `researchs/dokploy/docs/01-dokploy-complete-analysis.md` — análise de arquitetura, stack, features, modelo de dados, API/CLI/MCP e comparação.
- `researchs/dokploy/docs/02-aioson-current-state.md` — estado atual do AIOSON Play Online e limitações.
- `researchs/dokploy/docs/03-gap-analysis.md` — matriz principal de gaps Dokploy vs Play Online.
- `researchs/dokploy/docs/04-implementation-roadmap.md` — hipótese de roadmap em 14 fases com coexistência PM2 + Docker.
- `researchs/dokploy/docs/05-gaps-adicionais.md` — reanálise por OpenAPI, install script e docs, com 60 gaps adicionais.
- `researchs/dokploy/docs/06-analise-video-fonte.md` — dor do usuário, fluxo ideal e priorização por valor percebido.
- `.aioson/context/prd-aioson-play-online.md` — PRD vigente do produto atual.
- `.aioson/briefings/play-online-studio/briefings.md` — briefing relacionado, mas distinto, sobre desenvolvimento assistido por IA no painel.

No web search conducted in this session; reused cached research created on 2026-06-03.

## Open questions

1. `[decision-required]` O objetivo é **PaaS híbrida AIOSON-first** ou **paridade progressiva com Dokploy/Coolify**?
   - Owner: founder/product. Path: escolher posicionamento antes do PRD.
2. `[decision-required]` Docker será **opcional/coexistente** ou o caminho default de novas instalações?
   - Owner: product + architecture. Path: trade-off entre compatibilidade PM2 e simplicidade operacional.
3. `[decision-required]` Caddy continua como proxy principal com adapter Docker, ou Traefik entra como proxy Docker-first?
   - Owner: architecture. Path: comparar reload, service discovery, SSL, labels, File Provider e manutenção.
4. `[decision-required]` O primeiro recorte inclui Project → Environment → Service sem multi-user, ou já inclui Organizations/roles?
   - Owner: product. Path: evitar inflar escopo com RBAC antes de provar PaaS single-owner.
5. `[testable]` Nixpacks/Railpack atende aos stacks prioritários do público AIOSON?
   - Owner: product + dev. Path: spike com 5 fixtures: Next.js, Laravel/PHP, Node API, static/Vite, Python/FastAPI.
6. `[testable]` Um fluxo app + banco gerenciado + internal hostname pode ser instalado em VPS pequeno sem saturar recursos?
   - Owner: dev/qa. Path: spike em VPS 2 vCPU/4GB e limite 1 vCPU/2GB.
7. `[decision-required]` Quais bancos entram no primeiro PRD: Postgres + MySQL/MariaDB apenas, ou Redis/Mongo também?
   - Owner: product. Path: priorizar pelo tipo de app real que será hospedado.
8. `[decision-required]` Backups entram como must-have do primeiro recorte de bancos?
   - Owner: product + architecture. Path: decidir se DB gerenciado sem backup é aceitável.
9. `[research-able]` Railpack vs Nixpacks: qual está mais maduro e adequado para adoção no Play Online em 2026?
   - Owner: product/architecture. Path: pesquisa curta antes do PRD técnico.
10. `[research-able]` Coolify, CapRover e Dokku oferecem atalhos melhores para o posicionamento do Play Online?
   - Owner: product. Path: benchmark focado em escopo, não feature checklist.
11. `[decision-required]` Templates 1-clique entram no MVP da PaaS ou ficam para uma fase após build auto-detectado?
   - Owner: product. Path: pesar valor percebido alto vs dependência de Docker Compose/catalog.
12. `[decision-required]` Terminal web pertence a este PRD de PaaS ou deve ser compartilhado com o briefing `play-online-studio`?
   - Owner: product + architecture. Path: definir capacidade comum de terminal/container exec vs harness AI.
13. `[decision-required]` API pública/CLI/MCP são promessa do produto ou apenas follow-up depois do painel?
   - Owner: product. Path: decidir se automação externa é core para devs ou luxo.
14. `[out-of-scope]` Stripe billing/cloud hosted AIOSON Play Online.
   - Owner: product. Path: estacionar até existir decisão de negócio sobre cloud/enterprise.
15. `[out-of-scope]` GPU support, SSO enterprise, custom roles e white-label.
   - Owner: product. Path: registrar como paridade distante, não bloquear PRD.
