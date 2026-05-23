---
slug: app-auth-embedded
title: "App Auth Embedded — install standalone para apps com aioson-auth scaffolded"
classification: MEDIUM
created_by: product
created_at: 2026-05-22
status: draft
parent_feature: aioson-play-online
depends_on:
  - "aioson-auth/sdk: prd-jetstream-sdk-onda-1.md (Onda 1)"
---

# PRD — App Auth Embedded

## Vision
O instalador do `aioson-play-online` reconhece apps publicados que vieram com `@aioson/auth-sdk` instalado via scaffolder (Jetstream-style), roda as migrations completas de auth na VPS e sobe o app no PM2 com auth standalone funcionando — sem etapa extra, sem configuração adicional. Cliente publica um CRM, o site abre em produção com login funcionando e User table local, igual qualquer Laravel + Jetstream.

## Problem
A Phase 4 do PRD principal (`prd-aioson-play-online.md`) já documenta "SDK dual-mode Jetstream-style" como decisão, mas falta o **fluxo concreto do instalador online detectando, ativando e validando o auth standalone**. Sem isso, o cliente publica app e descobre que auth não funciona online (porque `AIOSON_PLAY_HOST` que era injetado no Play desktop não existe na VPS, mas migrations da User table podem não ter rodado, ou rotas de signup estão escondidas por config residual).

## Users
- **Dono de VPS instalando app via `aioson-play-online`** — quer que app publicado "simplesmente funcione" com auth, igual qualquer Laravel + Jetstream.
- **Dev que criou app no Play e está publicando** — quer garantia que o que funcionava local com SSO via Play vai funcionar online com auth próprio.
- **Usuário final do app publicado** — abre `crm.minhaempresa.com`, vê signup/login, cria conta, usa o app. Não sabe nem precisa saber do AIOSON.

## MVP scope

### Must-have 🔴
- **Detecção de auth no manifest do app** — `manifest.json` (canon em `aioson-com`) ganha `auth: { provider: "aioson-auth", version: ">=1.0.0", embedded: true }`. Instalador online lê esse campo no boot do wizard.
- **Migration phase do auth no install wizard** — quando `auth.embedded === true`:
  - Step "Database setup" valida `DATABASE_URL` aceita pelo Prisma.
  - Roda `prisma migrate deploy` (não `migrate dev`); migrations do auth (`aioson_auth_*`) aplicadas junto com as do app.
  - Falha em migration aborta install com rollback completo + erro claro.
- **`AIOSON_PLAY_HOST` NÃO é injetado no env do PM2** — explícito: supervisor PM2 passa `DATABASE_URL`, `JWT_SECRET` (gerado único por app), `PORT`, env vars declaradas no `manifest.json`. **Não** passa `AIOSON_PLAY_HOST`. Resultado: SDK detecta ausência → modo standalone automático.
- **Geração de `JWT_SECRET` único por install** — 256-bit cryptographically random por app, armazenado encriptado AES-256-GCM dentro do data dir do app na VPS, injetado como env no PM2 spawn. Nunca em texto plano, nunca logged.
- **Health check do auth pós-install** — após `pm2 start`, instalador faz HTTP GET em `http://localhost:{port}/api/auth/health`; espera 200 com payload `{ mode: "standalone", db: "connected" }`. Falha → install marcado `degraded`, erro no painel.
- **First-user signup como admin** — primeiro `/signup` num app recém-publicado cria user com `role: 'admin'` automaticamente (vinculado a `installation_state.first_admin_user_id`); signups subsequentes são `role: 'user'` default.

### Should-have 🟡
- **Reset admin password via painel online** — se admin esquecer senha, dono do painel `aioson-play-online` reseta via comando (SDK precisa expor `/api/auth/admin-reset` que aceita JWT do online).
- **Backup do auth state no backup geral do app** — `aioson-play-online` já faz backup do data dir; users table fica incluída por extensão. Documentar comportamento.
- **Audit log de installs com auth** — registrar quando install ativou modo standalone vs install de app sem auth, pra métricas e troubleshooting.

## Out of scope
- **SSO entre apps no mesmo VPS** — cada app online tem User table separada. Cliente que quer SSO instala IdP externo (Keycloak, Authelia).
- **Migração de users do Play desktop pro app online** — sem export/import automático no v1. App online começa zerado.
- **Update do SDK em app já publicado** — SDK v1.1 sai → app precisa redeploy completo. Hot patch fica pra v2.
- **Multi-region / multi-VPS** — cada install é single-VPS.
- **Configuração de SMTP transacional no install** — Onda 1 do SDK não tem email; signup ativa direto sem confirmação. SMTP entra com Onda 2 do SDK.

## User flows

### Fluxo 1 — Install limpo de app com auth
1. Dono de VPS abre painel `aioson-play-online`, clica "Instalar app" → cola código do app `meu-crm`.
2. Wizard step "Detect" lê manifest: vê `auth.embedded: true` → exibe seção "Este app usa autenticação local" com check ✓.
3. Step "Database" pede `DATABASE_URL`; valida conexão.
4. Step "Configure" pede env vars adicionais (`STRIPE_KEY`, etc.); gera `JWT_SECRET` automaticamente (cliente vê notificação "JWT_SECRET único gerado e armazenado seguramente").
5. Step "Install": clone repo + `pnpm install` + `prisma migrate deploy` (auth migrations incluídas) + PM2 start + Caddy proxy + Cloudflare hint.
6. Step "Verify": health check em `/api/auth/health` retorna 200 standalone. Install `healthy`.
7. Painel mostra URL: `https://meu-crm.minhaempresa.com` com badge "Auth: local (Jetstream-style)".

### Fluxo 2 — First-user signup como admin
1. Dono abre `https://meu-crm.minhaempresa.com` → vê tela de signup (renderizada pela UI kit do SDK).
2. Cria conta com email `dono@minhaempresa.com` + senha.
3. SDK detecta `users` table vazia → marca este user como `role: 'admin'`; `installation_state.first_admin_user_id` é setado.
4. Login bem-sucedido; dashboard do app abre.
5. Dono convida colega via fluxo de invite do app (se app tem isso) ou pelo painel online via reset/create direto.

### Fluxo 3 — Migration falha no install
1. Wizard step "Install" tenta `prisma migrate deploy`; migration crítica falha (ex: DB indisponível mid-install).
2. Instalador aborta: rollback do clone, remove entry de `apps` table, libera porta.
3. Painel mostra erro: "Migration `aioson_auth_0001_init` falhou. Verifique `DATABASE_URL`." + botão "Retentar".
4. Cliente corrige DB → retenta install do zero.

## Acceptance criteria

| AC | Descrição |
|---|---|
| AC-AAE-01 | Manifest do app suporta campo `auth: { provider, version, embedded }`; instalador lê e exibe no wizard "Detect". |
| AC-AAE-02 | Wizard roda `prisma migrate deploy` automaticamente quando `auth.embedded: true`; migrations `aioson_auth_*` são aplicadas. |
| AC-AAE-03 | `JWT_SECRET` gerado random 256-bit por app; armazenado encriptado AES-256-GCM no data dir; injetado no PM2 env. |
| AC-AAE-04 | PM2 env de apps com `auth.embedded: true` **não** contém `AIOSON_PLAY_HOST` (verificável via `pm2 env <app>`). |
| AC-AAE-05 | Health check `/api/auth/health` retorna `{ mode: "standalone", db: "connected" }` pós-install bem-sucedido. |
| AC-AAE-06 | Primeiro user criado via `/signup` num app recém-instalado tem `role: 'admin'`; subsequentes são `role: 'user'`. |
| AC-AAE-07 | Falha em migration de auth aborta install com rollback completo (arquivos removidos, porta liberada, entry de apps removida); painel mostra erro claro. |
| AC-AAE-08 | App sem `auth.embedded` (legacy ou sem auth) continua instalável normalmente sem mudança no fluxo. |

## Success metrics
- **% de apps publicados com auth funcionando no primeiro install:** ≥95%.
- **Tempo médio install end-to-end** (clone → health check verde) para apps com auth: ≤15min em VPS 2GB.
- **Zero `JWT_SECRET`s expostos** em logs ou backups inspecionáveis externamente.
- **% de installs com `auth.embedded: true` ativando modo standalone corretamente:** 100% (zero tolerância pra modo cliente acidentalmente ativado online).

## Open questions
- **Sintaxe exata do `manifest.json`** — coordenar com `aioson-com` (canon) e `aioson-play` (consumidor desktop). Sugestão: `auth: { provider: "aioson-auth", version: "^1.0.0", embedded: true }`. Decisão @architect cross-repo.
- **Storage exato do `JWT_SECRET` na VPS** — sugestão: `{data_dir}/{app_slug}/secrets.enc` com chave master derivada de `installation_state.machine_id` + KDF. Decisão @architect.
- **Migration concorrente** — 2 installs simultâneos do mesmo app race no `prisma migrate deploy`? Lock por slug (já existe pro port allocator); estender. Decisão @architect.
- **Painel admin do online vê users do app?** — Sugestão: não no v1; admin gerencia install, não users. Reset de senha admin é exceção pontual. Decisão de produto.
- **Email/SMTP no signup** — Onda 1 do SDK não tem email transacional. v1 sem confirmação (signup ativa direto); Onda 2 SDK trará SMTP. Decisão de UX.

## Visual identity

### Design skill
Skill do `aioson-play-online` (já registrada — Vercel/Railway-inspired, light mode default + dark toggle).

### Aesthetic direction
Wizard de install reusa primitivas já desenhadas em `ui-spec-aioson-play-online.md` (`WizardProgressIndicator`, `EnvFormGenerator`, `LiveLogPane`, `AppStatusCard`). Sem componentes novos.

### Color & theme
- Campo `auth: embedded` no wizard usa badge `--bridge-connected` (consistência com "external/integrated" do desktop skill).
- Health check verde: `--app-running`.
- JWT secret gerado: callout neutro com ícone de cadeado; valor **nunca exibido**, só fato de geração.

### Typography
Sem mudanças vs `ui-spec-aioson-play-online.md`.

### Motion & interactions
- Mensagem "Auth configurado automaticamente" aparece como callout não-intrusivo no Step "Detect".
- Health check failure no Step "Verify": banner vermelho com expansão accordeon mostrando log relevante.

### Component style
Reusa `AppStatusCard` para mostrar "Auth: local (Jetstream-style)" como bullet de status na lista de apps.

### Quality bar
Auth funcionar no primeiro acesso pós-install (signup → login → dashboard) é hard requirement. Qualquer falha aqui invalida o produto online.

## Next step
Classification: **MEDIUM** (3 users, 3 integrações [Prisma, PM2, aioson-auth SDK], regras complexas [JWT_SECRET secrets, env exclusion, first-admin role, ambient-detection contract]).

Próximo agente: `@sheldon` para enriquecer:
- Validar contrato de `manifest.json` cross-repo (com `aioson-com` + `aioson-play`).
- Decidir formato de storage de `JWT_SECRET` na VPS.
- Coordenar com Phase 4 (`install-wizard`) do PRD principal — esta feature é refinamento dessa phase.
- Mapear riscos (migration race, secret leak, admin lockout).

Action: `/sheldon`
