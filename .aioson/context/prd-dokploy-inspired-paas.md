---
briefing_source: dokploy-inspired-paas
classification: MEDIUM
---

# PRD — Dokploy-Inspired PaaS

## Vision

Transformar o AIOSON Play Online de um painel para publicar apps AIOSON em uma PaaS self-hosted híbrida, AIOSON-first, que permite ao dono do VPS hospedar apps AIOSON e apps genéricos com experiência simples de deploy, banco, domínio e operação.

## Specify depth

Classificação: **MEDIUM**.

Justificativa:
- User types: 3+ (`owner` do VPS, dev AIOSON, operador técnico leve, apps/sistemas externos) → 2.
- External integrations: 3+ (Docker, Git providers, DNS/SSL/proxy, bancos Docker, buildpacks/Nixpacks/Railpack, webhooks) → 2.
- Business rules: complexas (runtime híbrido, deploy queue, internal networking, backup/restore, segurança do Docker socket, coexistência PM2/Caddy) → 2.

Total: 6. Gate A, Gate B e Gate C devem ser tratados como bloqueantes. `@sheldon` deve validar escopo e sizing antes de `@analyst`.

## Problem

O Play Online atual resolve bem o caso "publicar apps AIOSON como sites", mas não resolve a dor maior do dono de VPS que quer operar vários projetos próprios ou de clientes sem configurar Docker, banco, proxy, SSL, webhooks e backups por SSH. Quando o usuário compara com Dokploy, Coolify ou Railway, a lacuna percebida é clara: o Play Online ainda parece um instalador de apps AIOSON, não uma plataforma de deploy no VPS.

## Users

- **Dono do VPS / founder técnico:** quer transformar um VPS em plataforma de deploy confiável para projetos próprios e de clientes.
- **Dev que já usa AIOSON:** quer continuar publicando apps AIOSON, mas também hospedar Next.js, Laravel/PHP, APIs Node/Python, workers e ferramentas open-source.
- **Operador técnico leve:** consegue conectar GitHub e apontar DNS, mas não quer operar Docker Compose, proxy, certificados e bancos manualmente.
- **App publicado:** precisa de runtime, domínio, variáveis, banco, logs, health checks e rede interna para funcionar em produção.
- **AIOSON ecosystem:** precisa preservar o valor dos apps AIOSON e do marketplace `aioson.com` dentro da nova superfície PaaS.

## MVP scope

### Must-have 🔴

- **Posicionamento AIOSON-first:** a primeira versão deve ser uma PaaS híbrida para apps AIOSON e apps genéricos, não uma tentativa de copiar Dokploy feature por feature.
- **Runtime Docker coexistente com PM2:** Docker deve ser adicionado como runtime paralelo para apps genéricos e bancos, enquanto PM2 continua suportando apps AIOSON existentes.
- **Modelo Project → Environment → Service:** introduzir agrupamento lógico mínimo para organizar apps, bancos e serviços sem abrir multi-user completo no MVP.
- **Deploy de app genérico a partir de GitHub/Git:** selecionar repositório, branch e build type; começar com GitHub e Git genérico, deixando GitLab/Bitbucket/Gitea como extensão se o custo subir.
- **Build auto-detectado:** suportar Nixpacks ou Railpack para stacks prioritários sem Dockerfile, com fallback para Dockerfile.
- **Bancos gerenciados em Docker:** criar e gerenciar pelo menos Postgres e MySQL/MariaDB com credenciais geradas, volumes persistentes e hostname interno.
- **Internal Docker networking:** app Docker deve conseguir acessar banco gerenciado por hostname interno sem expor porta pública por padrão.
- **Domínio + SSL por app:** cada app genérico deve receber domínio customizado e HTTPS automático, usando a camada de proxy existente ou uma abstração nova.
- **Auto-deploy via webhook:** push no Git deve disparar deploy com histórico, status e logs.
- **Fila de deploys:** deploys concorrentes devem ser serializados ou controlados para evitar race em build, proxy, portas e banco.
- **Logs operacionais básicos:** build logs, app logs, DB logs mínimos e deploy history devem estar visíveis no painel.
- **Segurança mínima para Docker:** nenhum usuário não autenticado pode acionar Docker; operações sensíveis devem gerar audit log.

### Should-have 🟡

- **Backup inicial para bancos:** backup manual para destino local ou S3-compatible; restore pode ser limitado no primeiro corte, mas precisa estar no desenho.
- **Templates 1-clique:** catálogo inicial pequeno para ferramentas comuns, como n8n, PocketBase ou apps similares, se o Docker Compose foundation estiver pronto.
- **Terminal web para container:** shell/exec no container para migrations e debug, alinhado ao briefing `play-online-studio` para evitar duplicação.
- **Preview/temp domains:** domínio temporário para testar app antes de configurar DNS definitivo.
- **Monitoramento básico:** CPU/memória/status por app e banco, sem prometer observabilidade completa no MVP.
- **Limpeza/manutenção:** prune controlado de imagens, containers parados e build cache para evitar VPS sem disco.
- **API pública futura-ready:** desenhar entidades e permissões de forma compatível com API/CLI depois, sem expor OpenAPI completa no primeiro release.

## Out of scope

- Paridade completa com Dokploy, Coolify ou Railway.
- Multi-user completo com organizations, invites, RBAC avançado, SSO/SAML e custom roles.
- Cloud hosted AIOSON Play Online, Stripe billing, planos pagos ou enterprise.
- Multi-server/cluster Swarm em produção no primeiro PRD.
- GPU support, white-label, custom enterprise security policies.
- MCP server e CLI pública completa.
- Substituir PM2/Caddy imediatamente para apps AIOSON existentes.
- Templates em escala ou marketplace genérico amplo.
- Garantia de suporte para qualquer linguagem/framework sem fixtures validadas.

## Delivery plan

### Phase 1 — Runtime foundation

1. Enable Docker as an explicit owner-controlled runtime with health checks, internal network and volume-root validation.
2. Keep PM2/Caddy regression evidence green before any generic app surface is expanded.

### Phase 2 — Data model and service taxonomy

1. Add Project → Environment → Service persistence and backfill existing AIOSON apps safely.
2. Add shared PaaS schemas and API boundaries before broad panel UI.

### Phase 3 — Generic deploy loop

1. Implement GitHub/generic Git source, Nixpacks-first auto build, Dockerfile fallback and deploy queue foundation.
2. Validate priority fixtures with actionable build/deploy errors.

### Phase 4 — Managed databases

1. Provision Postgres and MariaDB/MySQL in Docker with encrypted credentials, persistent volumes and internal hostnames.
2. Keep database public ports disabled by default.

### Phase 5 — Domains and SSL

1. Extend Caddy routing to Docker-backed services while preserving the existing PM2 route contract.
2. Surface DNS, proxy and certificate state as operational statuses.

### Phase 6 — Webhooks, logs and rollback

1. Harden per-service serialization, webhook validation, persistent deploy logs, retry and failed-deploy preservation.

### Phase 7 — Operational safety

1. Add manual DB backups, cleanup dry-run, destructive confirmations, resource warnings and audit coverage.

## Acceptance criteria

| AC | Description |
|---|---|
| AC-dip-PM-01 | Existing PM2/Caddy app lifecycle and domain tests pass after every Docker/PaaS phase; @qa can verify through the existing regression suites. |
| AC-dip-PM-02 | Owner can enable Docker runtime and inspect daemon, socket, network and volume-root health; @qa can verify healthy and unhealthy cases. |
| AC-dip-PM-03 | Project, Environment and Service records cannot be orphaned, and existing App records are backfilled without app/domain/port/runtime data loss; @qa can verify through migration tests. |
| AC-dip-PM-04 | Owner can create GitHub and generic-Git application services with `auto` or `dockerfile` build config; @qa can verify service records and fixture results. |
| AC-dip-PM-05 | Deploy jobs stream redacted logs, persist history, serialize per service, reject invalid webhooks and preserve previous healthy runtime on failed deploy; @qa can verify API/state tests. |
| AC-dip-PM-06 | Owner can create Postgres and MariaDB/MySQL database services with encrypted credentials, persistent volumes, internal hostname connectivity and no public port by default; @qa can verify Docker bindings and stored records. |
| AC-dip-PM-07 | Docker-backed services can be routed through Caddy with visible DNS/proxy/certificate state, and failed activation leaves no orphan active product state; @qa can verify route/cert adapters. |
| AC-dip-PM-08 | Manual backup, cleanup dry-run, destructive confirmation and resource-warning flows produce visible records and audit entries; @qa can verify safety and negative cases. |

## User flows

### Flow 1 — Owner habilita modo PaaS no Play Online

1. Owner abre o painel Play Online.
2. Sistema mostra opção de habilitar runtime Docker para apps genéricos.
3. Owner confirma instalação/ativação.
4. Sistema verifica Docker, rede interna, volumes, proxy, portas e saúde do runtime.
5. Owner vê uma área "Projects" pronta para criar Project → Environment → Service.

### Flow 2 — Owner cria projeto e banco gerenciado

1. Owner cria um Project, por exemplo `bookstore`.
2. Sistema cria Environment `production` por padrão.
3. Owner escolhe "Create service" → "Database".
4. Owner seleciona Postgres ou MySQL/MariaDB.
5. Sistema gera credenciais, cria volume persistente e sobe o banco na rede interna.
6. Painel exibe hostname interno, status, logs básicos e variáveis sugeridas.

### Flow 3 — Owner faz deploy de app genérico sem Dockerfile

1. Owner escolhe "Create service" → "Application".
2. Owner conecta GitHub ou informa Git URL.
3. Owner escolhe repo, branch e build type auto-detectado.
4. Sistema detecta stack via Nixpacks/Railpack ou usa Dockerfile se existir.
5. Owner configura env vars, incluindo URL interna do banco.
6. Owner define domínio ou usa domínio temporário quando disponível.
7. Sistema enfileira build/deploy, mostra logs em tempo real e publica o app com HTTPS.

### Flow 4 — Auto-deploy no push

1. Dev faz push para a branch configurada.
2. Git provider chama webhook do Play Online.
3. Sistema valida assinatura, cria deploy job e evita concorrência indevida.
4. Sistema builda nova versão, roda health check e troca para running.
5. Owner vê deploy history com status, commit e logs.

### Flow 5 — Operação e manutenção básica

1. Owner abre o app ou banco no painel.
2. Sistema mostra status, logs e ações permitidas.
3. Owner pode restartar, disparar redeploy, ver variáveis e executar manutenção segura.
4. Se disco ou build cache crescer demais, sistema recomenda cleanup controlado.

## Success metrics

- **Time-to-first-generic-deploy:** ≤ 20 minutos do runtime Docker habilitado até um app genérico com banco e HTTPS rodando.
- **Build auto-detect success:** ≥ 80% dos fixtures prioritários passam sem Dockerfile customizado.
- **Deploy reliability:** ≥ 90% dos deploys de app genérico completam ou falham com erro acionável.
- **Operational recovery:** 100% dos deploys falhos deixam logs e estado recuperável no painel.
- **AIOSON compatibility:** 0 regressões no fluxo PM2/Caddy existente para apps AIOSON.
- **Resource floor:** fluxo app + banco validado em VPS 2 vCPU/4GB; comportamento degradado documentado para 1 vCPU/2GB.

## Open questions

- Docker deve ser opcional por instalação, default em novas instalações ou habilitado por feature flag?
- Caddy continua proxy principal com adapter Docker, ou Traefik entra como proxy para serviços Docker?
- O primeiro build auto-detectado deve usar Nixpacks, Railpack ou ambos?
- Postgres + MySQL/MariaDB bastam no MVP, ou Redis precisa entrar como banco gerenciado desde o início?
- Backup de bancos é must-have bloqueante para lançar DB gerenciado?
- Project → Environment → Service deve existir sem multi-user, ou RBAC mínimo entra já no modelo?
- Terminal web será parte deste PRD ou uma capacidade compartilhada com `play-online-studio`?
- Templates 1-clique entram antes ou depois do primeiro fluxo app + banco + webhook estar estável?
- API pública/CLI/MCP são promessa do produto ou só consequência futura da arquitetura?
- Quais stacks entram na matriz oficial inicial: Next.js, Laravel/PHP, Node API, Python/FastAPI, static/Vite?

## Visual identity

### Design skill

`aioson-play-os-ui`, conforme `project.context.md`.

`@ux-ui` deve ler `.aioson/installed-skills/aioson-play-os-ui/SKILL.md` antes de qualquer trabalho visual. O uso continua parcial: tokens, componentes-base e disciplina visual; sem OS-shell para a área PaaS.

### Aesthetic direction

Dashboard B2B técnico, denso e escaneável, próximo de Vercel Dashboard, Railway, Coolify e Hetzner Cloud Console. A interface deve transmitir controle operacional e confiança, não landing page nem OS visual.

### Color & theme

Light mode default com dark toggle. Estados operacionais precisam ser mais importantes que branding: running, building, failed, queued, degraded, stopped, backup-needed e attention-required.

### Typography

Inter para UI e JetBrains Mono para logs, env vars, comandos, ports, hostnames e IDs de deploy.

### Motion & interactions

Motion mínima e funcional: transições de status, progress durante build/deploy, streaming de logs e toasts para ações assíncronas. Nada decorativo.

### Component style

Usar shadcn/ui + componentes existentes do painel. Priorizar tabelas, split panes, status badges, inline actions, logs com filtros, empty states úteis e modais de confirmação para operações destrutivas.

### Quality bar

Qualidade de painel operacional: o usuário deve entender rapidamente o que está rodando, o que falhou, quanto risco existe e qual próxima ação é segura. A UI não deve esconder falhas de infraestrutura atrás de mensagens genéricas.

## Sheldon enrichment

_(sheldon)_ Enrichment: `.aioson/context/sheldon-enrichment-dokploy-inspired-paas.md`

_(sheldon)_ Sizing: 24 → Path B, external phased plan.

_(sheldon)_ Plan: `.aioson/plans/dokploy-inspired-paas/manifest.md`

_(sheldon)_ Harness contract draft: `.aioson/plans/dokploy-inspired-paas/harness-contract.json`

_(sheldon)_ Next workflow step: `@analyst` must produce `requirements-dokploy-inspired-paas.md` and seed `spec-dokploy-inspired-paas.md` to close Gate A.
