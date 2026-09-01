---
feature: play-online-refoundation
status: approved
source_prd: .aioson/context/prd-play-online-refoundation.md
source_briefing: .aioson/briefings/play-online-refoundation/briefings.md
sheldon_review: required
prototype: null
prototype_status: none
prototype_feature: null
execution: single
---

# Implementation Plan — play-online-refoundation

## Objective

O painel do Play Online apresenta e opera exatamente dois canais de publicação nomeados — "Instalar do Catálogo" e "Conectar Repositório" — com guia assistido de domínio, login com rate-limit + 2FA TOTP opcional e banco gerenciado exposto no detalhe do app, sem nenhuma superfície PaaS genérica acessível.

## Repository evidence

- Production entry point: VPS `/opt/aioson/play-online/` — PM2 roda a API interna (`apps/core/src/api/server.ts`, `127.0.0.1:5181`, shared-secret) + painel Next.js (`apps/panel`, dev local `pnpm dev:panel` porta 3003). CLI `play-online` (oclif).
- Existing patterns to reuse:
  - Canal Catálogo (backend completo, QA-approved): `apps/core/src/install-wizard/` (wizard-router `create/advance/get/logs/cancel`, orchestrator, `marketplace-client.ts` download + SHA-256), `apps/core/src/lifecycle/install.ts`/`update.ts` (rollback), `apps.update` tRPC (`apps/core/src/api/routers/apps.ts:379`). Panel: `apps/panel/lib/wizard-actions.ts` (órfão — sem UI chamadora), componentes `apps/panel/components/features/wizard/*` (WizardStepper, DnsStatusBadge, InstallTerminal, ErrorRecoveryCard), `apps/panel/app/(panel)/install/stream/page.tsx` (SSE installing).
  - Canal Repositório (verde): fluxo GitHub completo hoje em `apps/panel/app/(panel)/install/page.tsx` + `lib/github-client.ts`/`github-actions.ts`/`install-actions.ts`/`deploy-actions.ts`, routers `deploy`/`deployments`, `DeployLog` com rollback.
  - Domínio/TLS: `probeDns` (`apps/core/src/install-wizard/dns-probe.ts` — testado, sem uso em produção), `proxy.bind/unbind/status` (`apps/core/src/api/routers/proxy.ts`), `certs.refresh` (`apps/core/src/api/routers/certs.ts:67`), estados `AppDomain.certStatus` incl. `http_only_fallback` + retry 24h (`apps/core/src/cert-jobs/`).
  - Banco gerenciado (H-01 re-verificado): `apps/core/src/database-services/provisioner.ts` (container + volume + rollback; rede Docker interna `aioson-play-online`, `publicPort: null`), router `databases` (`create/connectApplication/logs/cleanupVolumes/destructiveAction/backup`), `secret-crypto.ts`; bind-check de porta em `apps/core/src/port-allocator/bind-check.ts`.
  - Auth do painel: `apps/panel/lib/auth-actions.ts` (server actions, CSRF via origin-check), `session-store.ts`, `crypto.ts` (encryptBearer AES-GCM — reusar para segredo TOTP), `AuthForm.tsx` (useActionState). Grep independente confirma ausência total de rate-limit/TOTP (Settings linha 19: "Out-of-scope v1: ... CAPTCHA / 2FA").
  - Manifest v2: `packages/shared/src/manifest/schema-v2.ts` (`targets`, `vps_partial`, `vps_partial_notes`) + validator com mensagens pt-BR.
  - Padrões panel: `lib/*-actions.ts` server actions com `getOwnerUserId`, `internal-api.ts` (`queryCall`/`mutationCall`), i18n `apps/panel/i18n/messages/{pt-BR,en}.json`, confirmação destrutiva `UninstallConfirm.tsx`.
- Test runner: `pnpm test` na raiz (recursivo; `aioson detect:test-runner` resolve `npm test` → mesmo script). Focado: `pnpm --filter @aioson-play-online/core test` (vitest, 61 files/432 tests verdes em 01/set) e `pnpm --filter @aioson-play-online/panel test` (vitest node env, `tests/lib/*`). Migrations: `prisma migrate dev` em `apps/core/prisma/migrations/NNNN_*`. QA reusa os mesmos comandos.

## Review decision trace (binding — refinement round 1)

Archive verificado: `refinement-feedback.applied-round1.json` (slug/round/source_hash conferem; conteúdo aplicado presente no briefings.md atual; Sheldon PASS hash-bound 01/set 06:40 sela a cadeia). Decisões aceitas carregadas: **F1** (âncora Option E — todo o plano), **F2** (absorver bancos gerenciados → Fase 4; retirar superfícies PaaS → Fase 1; congelamento de código é operacional via @committer, fora das fases), **F4** (guia assistido primeiro → Fase 2; sem API Cloudflare), **F5** (rate-limit + 2FA TOTP opcional → Fase 3; sem CAPTCHA/allowlist), **F8** (prototype not_applicable — baseline = painel v1), **F9** (suíte completa verde registrada — PRD OQ1). **F3/F10** (fase 2 agência→cliente) e **F6** (studio draft) permanecem fora deste plano.

**Pré-implementação (operacional, fora de CAP):** rotear a árvore suja ao @committer com o congelamento F2 (branch/tag documentado) antes da Fase 1. Nenhuma migração de dados (produto pré-release).

## Engineering Controls

| Concern | Evidence / trigger | Planned control | Verification | Recovery |
|---|---|---|---|---|
| compatibility | RULE-refound-01/02: `apps/core/src/lifecycle/*` e manifest contract são consumidos pelos apps publicados; canais reusam esse acervo | Nenhuma alteração em `lifecycle/*`, `manifest/*` (exceto shared/paas aditivo); suíte core roda em toda fase | `pnpm --filter @aioson-play-online/core test` verde em cada fase | reverter delta de UI/routers; lifecycle intocado |
| data/schema & recovery | Fases 3–4 adicionam migrations (0011, 0012) sobre MariaDB + schema Postgres gerado | DDL apenas aditivo (colunas nullable, tabelas novas, valores de enum novos); regenerar schema Postgres (`prisma:gen-postgres`) | `pnpm --filter @aioson-play-online/core prisma:migrate:dev` + suíte `apps/core/tests/migrations/` + typecheck | migrations aditivas: reverter código + `prisma migrate resolve`; sem DDL destrutivo |
| authorization | Novas server actions (domain/totp/database) mudam estado do VPS; padrão existente `getOwnerUserId` (wizard-actions.ts:11) | Toda action nova exige sessão owner ativa antes de chamar a API interna; API interna permanece atrás de shared-secret | testes panel assertando rejeição sem sessão (`apps/panel/tests/lib/*.test.ts`) | negado por default; nada a reverter |
| validation | Hostname/engine/código TOTP entram por formulário | Reusar regexes do router proxy (slug/hostname) e enums zod de `packages/shared/src/paas/schema.ts`; TOTP 6 dígitos + janela ±1 | testes unitários das actions/libs novas | inputs rejeitados não persistem |
| concurrency/idempotency | Porta loopback do banco pode colidir; tentativas de login paralelas | Bind-check imediatamente antes do `docker run` (reuso `port-allocator/bind-check.ts`); rate-limit conta por janela em tabela dedicada (única fonte) | `apps/core/tests/database-services/provisioner.test.ts` (porta ocupada) + `apps/panel/tests/lib/rate-limit.test.ts` | rollback H-01 existente remove container+volume em falha |
| failure/retry | BR-refound-01/02/03/04/06 já têm mecanismos testados (cert retry 24h, rollback install/update/deploy, rollback H-01) | Superfícies novas apenas exibem/acionam os mecanismos existentes (`certs.refresh`, `restored: true`, erro de checksum) | suítes existentes citando AC-refound-02/03/04/06 + smoke | mecanismos existentes; sem estado novo |
| observability | Login rejeitado já audita (`panel_login_rejected`); ações novas mudam segurança/estado | Novos valores de enum `AuditAction` (2FA enroll/disable, db create/remove por app) na migration 0011/0012; emissão via emitters existentes | asserts de auditoria nos testes de actions | trilha append-only; sem recovery |
| dependency risk | 2FA exige TOTP/QR (nenhuma lib no repo); catálogo depende de `GET /api/marketplace/apps?targets=vps` (contrato entregue — AC-ME-13, Phase 5 QA-approved) | Adicionar `otplib` + `qrcode` pinadas (puro JS) só no panel; catálogo com estado de erro gracioso e `AIOSON_COM_URL` configurável; detecção de IP público sem serviço externo (interfaces + override `VPS_PUBLIC_IP`, fallback manual BR-refound-08) | `apps/panel/tests/lib/totp.test.ts` + `aioson-com-client.test.ts` (fetch mockado) + `apps/core/tests/install-wizard/public-ip.test.ts` | remover deps/rota; sem estado persistente |

Sem gatilho material para performance (single-tenant, volumes mínimos) e sem i18n novo além do padrão next-intl já obrigatório — fronteiras inspecionadas: `apps/panel/i18n/messages/*`, páginas do route group `(panel)`.

## Implementation Delta

| CAP | Action | Existing evidence | Exact paths | Required change |
|---|---|---|---|---|
| CAP-refound-two-channel-ui | modify | `Sidebar.tsx` lista 5 itens incl. `/projects` | apps/panel/components/features/Sidebar.tsx | Consumir `nav-items.ts`; remover entrada Projects |
| CAP-refound-two-channel-ui | create | Itens de nav hoje inline no componente | apps/panel/lib/nav-items.ts | Constante tipada da nav curada (Apps, Domínios, Configurações, Logs) — testável |
| CAP-refound-two-channel-ui | create | Sem teste de curadoria | apps/panel/tests/lib/two-channel-curation.test.ts | Assertar nav sem Projects, ausência das rotas/libs PaaS retiradas e alvos dos dois CTAs |
| CAP-refound-two-channel-ui | modify | `apps/page.tsx` tem CTA único "Instalar app" → `/install` | apps/panel/app/(panel)/apps/page.tsx | Duas entradas nomeadas ("Instalar do Catálogo" → `/install`; "Conectar Repositório" → `/repository`) no header e como CTAs primários do estado vazio; grid de apps segue focal (rule `management-home-widgets`) |
| CAP-refound-two-channel-ui | retire | Área PaaS genérica commitada (a9fc1b2) | apps/panel/app/(panel)/projects/page.tsx | Remover a rota — `/projects` responde 404 |
| CAP-refound-two-channel-ui | retire | Server actions PaaS | apps/panel/lib/paas-actions.ts | Remover |
| CAP-refound-two-channel-ui | retire | Data helpers PaaS | apps/panel/lib/paas-data.ts | Remover |
| CAP-refound-two-channel-ui | retire | Teste das actions PaaS | apps/panel/tests/lib/paas-actions.test.ts | Remover |
| CAP-refound-two-channel-ui | create | AC-refound-07: paridade create-edit wizard/env editor | apps/panel/tests/lib/wizard-form-parity.test.ts | Form-driving no nível das actions: criar via `advanceWizardStep('envs')` e editar env de app específico via env-actions, assertando o registro correto |
| CAP-refound-two-channel-ui | modify | Chaves `projects.*`/`shell.nav.projects` existem | apps/panel/i18n/messages/pt-BR.json | Vocabulário canônico ("Catálogo", "Repositório", "Domínios", "Banco gerenciado"); remover chaves projects |
| CAP-refound-two-channel-ui | modify | idem en | apps/panel/i18n/messages/en.json | idem pt-BR |
| CAP-refound-git-channel | create | Fluxo GitHub completo vive em `/install` (Phase 8 sobrescreveu a entrada do Catálogo) | apps/panel/app/(panel)/repository/page.tsx | Re-alojar o fluxo GitHub (conexões, repo list, installFromGitHub) como canal "Conectar Repositório", conteúdo movido de install/page.tsx sem mudança de comportamento |
| CAP-refound-marketplace-channel | modify | `/install` hoje é o fluxo GitHub; `createWizardSession` órfão; contrato `GET /api/marketplace/apps?targets=vps` entregue (AC-ME-13) | apps/panel/app/(panel)/install/page.tsx | Tornar-se a entrada do Catálogo: lista apps `targets: vps` via `fetchMarketplaceCatalog` (badge + aviso `vps_partial`), "Instalar" → `createWizardSession` → `/install/wizard` |
| CAP-refound-marketplace-channel | create | WizardStepper/DnsStatusBadge/wizard-actions prontos; só `/install/stream` existe | apps/panel/app/(panel)/install/wizard/page.tsx | Página dos steps url→envs→auth→review dirigindo `advanceWizardStep`/`getWizardSession`; `start_install` → redirect `/install/stream` (hostname coletado no step url; validação de propagação pertence ao guia de domínio) |
| CAP-refound-marketplace-channel | modify | Client aioson.com sem listagem de catálogo | apps/panel/lib/aioson-com-client.ts | `fetchMarketplaceCatalog()` → `GET {AIOSON_COM_URL}/api/marketplace/apps?targets=vps` (name/slug/version/vps_partial/vps_partial_notes/requires_auth_embedded) |
| CAP-refound-marketplace-channel | modify | Testes do client existem | apps/panel/tests/lib/aioson-com-client.test.ts | Casos do catálogo (ok, erro HTTP, shape inválido) |
| CAP-refound-marketplace-channel | modify | `app-actions.ts` só tem start/stop/restart/uninstall; `apps.update` existe no core | apps/panel/lib/app-actions.ts | `updateAppAction(slug, version)` via `mutationCall('apps.update')` |
| CAP-refound-marketplace-channel | modify | Testes de app-actions existem | apps/panel/tests/lib/app-actions.test.ts | Casos do update (sucesso, falha com `restored: true`) |
| CAP-refound-marketplace-channel | create | Detalhe do app (AppActionsMenu/DeploySection) não expõe update; `apps.update` existe no core | apps/panel/components/features/UpdateAppButton.tsx, apps/panel/app/(panel)/apps/[slug]/page.tsx | Criar botão "Atualizar" (apps `installSource: marketplace`, versão-alvo do catálogo, estado pending) e renderizá-lo no detalhe do app (histórico com `restored: true` visível) |
| CAP-refound-dns-onboarding | create | Nenhuma detecção de IP público no repo (grep) | apps/core/src/install-wizard/public-ip.ts | `detectPublicIp()`: override `VPS_PUBLIC_IP` → primeira IPv4 não-interna de `os.networkInterfaces()` → null (BR-refound-08) |
| CAP-refound-dns-onboarding | create | Sem teste | apps/core/tests/install-wizard/public-ip.test.ts | Casos: override, interface pública, só privadas/nenhuma → null |
| CAP-refound-dns-onboarding | modify | Barrel exporta probeDns | apps/core/src/install-wizard/index.ts | Exportar detectPublicIp |
| CAP-refound-dns-onboarding | modify | Router `domains` só tem `bindDocker` (PaaS); probeDns sem uso em produção | apps/core/src/api/routers/domains.ts | Queries `publicIp` (detectPublicIp) e `probe` (probeDns hostname×IP esperado) — handlers finos |
| CAP-refound-dns-onboarding | create | `tests/api/` sem cobertura desses handlers | apps/core/tests/api/domains-onboarding.test.ts | publicIp/probe (resolved, wrong_ip, unresolved, timeout) |
| CAP-refound-dns-onboarding | create | Sem actions de domínio no panel (bind era CLI) | apps/panel/lib/domain-actions.ts | Actions: getPublicIp, probeHostname, bindDomain (`proxy.bind` com porta do app), retryCert (`certs.refresh`) — sessão owner obrigatória |
| CAP-refound-dns-onboarding | create | `apps/panel/tests/lib/` cobre actions por módulo (auth/app/paas); nenhum arquivo cobre domínio | apps/panel/tests/lib/domain-actions.test.ts | Auth negada, probe até verde, bind ok/conflito, retry |
| CAP-refound-dns-onboarding | create | DnsStatusBadge pronto e sem uso | apps/panel/components/features/DomainConnectFlow.tsx | Client flow 3 passos: IP (copiar + campo manual quando detecção falha) → revalidar propagação até verde → HTTPS (aviso `http_only_fallback` + "tentar agora") |
| CAP-refound-dns-onboarding | create | Domains é overview read-only | apps/panel/app/(panel)/domains/connect/page.tsx | Página do guia (seleção de app com porta + DomainConnectFlow) |
| CAP-refound-dns-onboarding | modify | Header sugere CLI `domain-add` | apps/panel/app/(panel)/domains/page.tsx | CTA primário "Conectar domínio" → `/domains/connect` (estado vazio incluso) |
| CAP-refound-dns-onboarding | modify | Namespace `domains.*` atual só tem overview/empty/cert (sem chaves de guia) | apps/panel/i18n/messages/pt-BR.json | Chaves do guia de conexão |
| CAP-refound-dns-onboarding | modify | idem no locale en | apps/panel/i18n/messages/en.json | idem pt-BR |
| CAP-refound-panel-security | modify | Installation sem campos 2FA; sem modelo de tentativas | apps/core/prisma/schema.prisma | Installation += `totpSecretEncrypted/totpSecretIv/totpSecretAuthTag/totpEnabledAt` (nullable); modelos `PanelLoginAttempt` (identifier, ip, success, attemptedAt, index) e `PanelRecoveryCode` (codeHash, usedAt); enum AuditAction += `panel_2fa_enrolled`/`panel_2fa_disabled` |
| CAP-refound-panel-security | create | migrations 0001–0013 existentes; 0014 repara o drift das colunas de display dos apps (Fase 1) | apps/core/prisma/migrations/0015_panel_security/migration.sql | Aditiva, espelhada em `migrations-mysql/` e `migrations-postgresql/` |
| CAP-refound-panel-security | create | Nenhum rate-limit (grep) | apps/panel/lib/rate-limit.ts | Janela deslizante sobre PanelLoginAttempt: N falhas/janela por IP e por email → bloqueio temporário com retryAfter (BR-refound-05: nunca permanente); limites via env com default 5/15min |
| CAP-refound-panel-security | create | `apps/panel/tests/lib/` sem teste de rate-limit (capacidade inexistente — grep confirma) | apps/panel/tests/lib/rate-limit.test.ts | Abaixo/no limite/expiração de janela; por-IP e por-email |
| CAP-refound-panel-security | create | Nenhuma lib TOTP no repo | apps/panel/lib/totp.ts | Wrapper otplib (secret, otpauth URL, verify ±1 janela) + geração/hash sha256 de recovery codes; segredo cifrado com padrão `crypto.ts` |
| CAP-refound-panel-security | create | Nenhuma referência TOTP no repo (grep em apps/panel e apps/core) | apps/panel/tests/lib/totp.test.ts | Verify válido/inválido/janela; recovery code single-use |
| CAP-refound-panel-security | modify | loginAction/firstRunAction sem limite; fluxo sem 2FA | apps/panel/lib/auth-actions.ts | Checar rate-limit antes do exchange + registrar tentativa; com 2FA habilitado retornar `totp_required` e validar código TOTP/recovery no re-submit antes de `createSession` (sem 2FA, fluxo inalterado) |
| CAP-refound-panel-security | modify | Suíte de auth existe | apps/panel/tests/lib/auth-actions.test.ts | Branches: bloqueio 429, totp_required, código válido/inválido, recovery, fluxo sem 2FA intacto |
| CAP-refound-panel-security | create | Sem actions de enrolamento | apps/panel/lib/totp-actions.ts | enroll (secret+QR dataURL via qrcode), confirm (primeiro código → totpEnabledAt + recovery codes exibidos uma vez), disable (exige código; modal de confirmação) — sessão owner + auditoria |
| CAP-refound-panel-security | create | Settings sem card de segurança | apps/panel/components/features/TwoFactorCard.tsx | Card Segurança: enrolar QR, confirmar, recovery codes, desabilitar com modal do design system |
| CAP-refound-panel-security | modify | Form email+senha fixo | apps/panel/components/features/AuthForm.tsx | Campo de código TOTP exibido quando `reason === 'totp_required'` (preservando credenciais no re-submit) |
| CAP-refound-panel-security | modify | Comentário "Out-of-scope v1: CAPTCHA / 2FA" | apps/panel/app/(panel)/settings/page.tsx | Renderizar TwoFactorCard; atualizar comentário de escopo |
| CAP-refound-panel-security | modify | Sem deps TOTP/QR | apps/panel/package.json | += `otplib`, `qrcode` (pinadas) + types dev |
| CAP-refound-panel-security | modify | Namespaces `settings.*`/login atuais sem chaves de segurança/2FA | apps/panel/i18n/messages/pt-BR.json | Chaves login 2FA + card Segurança |
| CAP-refound-panel-security | modify | idem no locale en | apps/panel/i18n/messages/en.json | idem pt-BR |
| CAP-refound-managed-db | modify | DatabaseService ancora só em Service (PaaS) | apps/core/prisma/schema.prisma | `DatabaseService.appId BigInt?` + relação App + index (aditivo) |
| CAP-refound-managed-db | create | `apps/core/prisma/migrations/` termina em 0013_dokploy_database_ops; 0014 (drift) e 0015 (segurança) vêm antes | apps/core/prisma/migrations/0016_managed_db_app_link/migration.sql | Aditiva com `ON DELETE SET NULL` (cascade órfanaria container e volume), espelhada nos três conjuntos de migrations |
| CAP-refound-managed-db | modify | Provisioner cria container só na rede interna (`publicPort: null`); apps v1 rodam em PM2 no host e não alcançam alias Docker | apps/core/src/database-services/provisioner.ts | Input opcional `appId` (âncora interna find-or-create Project/Environment `aioson-apps-internal`/`production`) + publish loopback `-p 127.0.0.1:<porta>:<internalPort>` com bind-check (porta persistida em `publicPort`, sempre loopback — RULE-refound-05); rollback H-01 preservado |
| CAP-refound-managed-db | modify | Suíte do provisioner existe (H-01) | apps/core/tests/database-services/provisioner.test.ts | Casos: âncora por appId, args docker com `127.0.0.1:` (nunca 0.0.0.0), porta ocupada, rollback intacto |
| CAP-refound-managed-db | modify | Schemas de input PaaS | packages/shared/src/paas/schema.ts | `createManagedDatabaseForAppInputSchema` (appSlug, engine, databaseName, username) |
| CAP-refound-managed-db | modify | DTOs PaaS | packages/shared/src/paas/dto.ts | DTO de criação por app com credencial exibida uma única vez + connection string loopback |
| CAP-refound-managed-db | modify | Router databases orientado a environmentId | apps/core/src/api/routers/databases.ts | Procedures `createForApp` e `listByApp` (reusam provisioner/serializers; remove/logs existentes servem os registros) |
| CAP-refound-managed-db | modify | `paas-routers.test.ts` cobre o router | apps/core/tests/api/paas-routers.test.ts | Casos createForApp/listByApp (app inexistente, sucesso, credencial única) |
| CAP-refound-managed-db | create | Sem actions de banco no panel | apps/panel/lib/database-actions.ts | Actions: createDatabaseForApp, listDatabasesForApp, removeDatabase (`databases.destructiveAction`), injectEnvVar via boundary env existente — sessão owner |
| CAP-refound-managed-db | create | `apps/panel/tests/lib/paas-actions.test.ts` cobria o boundary PaaS retirado; nada cobre banco por app | apps/panel/tests/lib/database-actions.test.ts | Auth negada, create com credencial única, remove exige confirmação, inject |
| CAP-refound-managed-db | create | Detalhe do app sem superfície de banco; padrão UninstallConfirm existe para destrutivo | apps/panel/components/features/ManagedDatabaseCard.tsx, apps/panel/app/(panel)/apps/[slug]/page.tsx | Criar card (engine, credenciais/connection string exibidas uma vez + copiar + injetar no `.env`, remoção com modal do design system — RULE-refound-06) e renderizá-lo no detalhe do app (dois canais: qualquer App) |
| CAP-refound-managed-db | modify | Mensagens atuais sem chaves de banco no detalhe do app (namespace `apps.detail.*`) | apps/panel/i18n/messages/pt-BR.json | Chaves do banco gerenciado |
| CAP-refound-managed-db | modify | idem no locale en | apps/panel/i18n/messages/en.json | idem pt-BR |

Reuso sem mudança (não listado acima por dispensar delta): `apps/panel/lib/github-client.ts`, `apps/panel/lib/github-actions.ts`, `apps/panel/lib/install-actions.ts`, `apps/panel/lib/deploy-actions.ts`, `apps/panel/lib/wizard-actions.ts`, `apps/panel/components/features/GitHub*.tsx`, `apps/panel/components/features/DeploySection.tsx`, `apps/panel/components/features/wizard/*.tsx`, `apps/core/src/api/routers/{deploy,deployments,proxy,certs}.ts`, `apps/core/src/lifecycle/*`, `apps/core/src/cert-jobs/*`, `apps/core/src/install-wizard/{dns-probe,marketplace-client,orchestrator,wizard-router}.ts`, `packages/shared/src/manifest/*`. Routers PaaS core (`projects/services/runtimes`) permanecem no código (congelamento é ato do @committer); a AC-refound-01 é satisfeita pela retirada das superfícies do painel.

## Capability Delivery Plan

> **Nota técnica (DEV, execução):** a numeração das migrations foi corrigida
> contra a árvore real. O plano assumia que o conjunto terminava em `0010`, mas
> `apps/core/prisma/migrations/` já ia até `0013_dokploy_database_ops`. Além
> disso, a Fase 1 precisou de `0014_app_display_columns` para reparar drift
> pré-existente: o `schema.prisma` declarava cinco colunas de `apps`
> (`is_site_app`, `widget_enabled`, `display_order`, `display_icon`,
> `display_color`) que nenhuma migration criava, e todo painel montado a partir
> das migrations commitadas quebrava com P2022. As migrations desta feature são,
> portanto, **0014**, **0015_panel_security** e **0016_managed_db_app_link**, as
> três espelhadas em `migrations/`, `migrations-mysql/` e
> `migrations-postgresql/` (a alternativa Postgres é suportada e o conjunto
> default sozinho a quebraria). Capacidades e arquivos são os mesmos do plano.


| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-refound-two-channel-ui | 1 | apps/panel/components/features/Sidebar.tsx, apps/panel/lib/nav-items.ts, apps/panel/tests/lib/two-channel-curation.test.ts, apps/panel/app/(panel)/apps/page.tsx, apps/panel/app/(panel)/projects/page.tsx, apps/panel/lib/paas-actions.ts, apps/panel/lib/paas-data.ts, apps/panel/tests/lib/paas-actions.test.ts, apps/panel/tests/lib/wizard-form-parity.test.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | `pnpm --filter @aioson-play-online/panel test` + smoke painel real (duas entradas, `/projects` 404, banco gerenciado acessível na Fase 4) |
| CAP-refound-git-channel | 1 | apps/panel/app/(panel)/repository/page.tsx | testes de deploy existentes citando AC-refound-03 (`pnpm --filter @aioson-play-online/core test`) + smoke `/repository` conectar→deploy→DeployLog |
| CAP-refound-marketplace-channel | 1 | apps/panel/app/(panel)/install/page.tsx, apps/panel/app/(panel)/install/wizard/page.tsx, apps/panel/lib/aioson-com-client.ts, apps/panel/tests/lib/aioson-com-client.test.ts, apps/panel/lib/app-actions.ts, apps/panel/tests/lib/app-actions.test.ts, apps/panel/components/features/UpdateAppButton.tsx, apps/panel/app/(panel)/apps/[slug]/page.tsx | suíte core lifecycle/marketplace citando AC-refound-02/08 + panel tests + smoke catálogo→wizard→`running` em URL própria e update preservando porta |
| CAP-refound-dns-onboarding | 2 | apps/core/src/install-wizard/public-ip.ts, apps/core/tests/install-wizard/public-ip.test.ts, apps/core/src/install-wizard/index.ts, apps/core/src/api/routers/domains.ts, apps/core/tests/api/domains-onboarding.test.ts, apps/panel/lib/domain-actions.ts, apps/panel/tests/lib/domain-actions.test.ts, apps/panel/components/features/DomainConnectFlow.tsx, apps/panel/app/(panel)/domains/connect/page.tsx, apps/panel/app/(panel)/domains/page.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | `pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` + smoke manual com domínio real (DNS externo é inerentemente manual — AC-refound-04) |
| CAP-refound-panel-security | 3 | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0015_panel_security/migration.sql, apps/panel/lib/rate-limit.ts, apps/panel/tests/lib/rate-limit.test.ts, apps/panel/lib/totp.ts, apps/panel/tests/lib/totp.test.ts, apps/panel/lib/auth-actions.ts, apps/panel/tests/lib/auth-actions.test.ts, apps/panel/lib/totp-actions.ts, apps/panel/components/features/TwoFactorCard.tsx, apps/panel/components/features/AuthForm.tsx, apps/panel/app/(panel)/settings/page.tsx, apps/panel/package.json, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | `pnpm --filter @aioson-play-online/panel test` (rate-limit + TOTP citando AC-refound-05) + migrate dev aplicada + smoke login (bloqueio temporário, enrolar/verificar 2FA) |
| CAP-refound-managed-db | 4 | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0016_managed_db_app_link/migration.sql, apps/core/src/database-services/provisioner.ts, apps/core/tests/database-services/provisioner.test.ts, packages/shared/src/paas/schema.ts, packages/shared/src/paas/dto.ts, apps/core/src/api/routers/databases.ts, apps/core/tests/api/paas-routers.test.ts, apps/panel/lib/database-actions.ts, apps/panel/tests/lib/database-actions.test.ts, apps/panel/components/features/ManagedDatabaseCard.tsx, apps/panel/app/(panel)/apps/[slug]/page.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | testes provisioner/router citando AC-refound-06 + Docker integration test ou skip documentado + smoke criar/remover banco no detalhe do app |

CAPs deferidas (CAP-refound-agency-publish, CAP-refound-auth-online) não entram neste plano — fase própria com PRD próprio (F1/F3 binding).

## Phase 1 — Painel com exatamente dois canais operáveis

- CAP/AC: CAP-refound-two-channel-ui (AC-refound-01, AC-refound-07), CAP-refound-marketplace-channel (AC-refound-02, AC-refound-08), CAP-refound-git-channel (AC-refound-03)
- User-visible outcome: no painel real, o dashboard mostra exatamente "Instalar do Catálogo" e "Conectar Repositório" (CTAs primários no estado vazio); `/install` lista o catálogo `targets: vps` e instala via wizard até `running` em URL própria; `/repository` conecta GitHub e deploya como hoje; app do Catálogo tem "Atualizar" preservando porta; `/projects` responde 404.
- Implementation: (1) mover fluxo GitHub para `/repository`; (2) `/install` vira lista do catálogo (`fetchMarketplaceCatalog`, badge/aviso `vps_partial`) iniciando `createWizardSession`; (3) criar `/install/wizard` com steps url→envs→auth→review sobre wizard-actions + componentes wizard existentes, terminando no `/install/stream`; (4) `updateAppAction` + UpdateAppButton no detalhe; (5) curadoria: nav-items, dashboard, retirar rota/libs/teste PaaS, i18n; (6) passe visual com o design skill `aioson-play-os-ui` (tokens/primitivos; light default + dark).
- Create/modify/reuse/retire: conforme linhas Phase 1 do Capability Delivery Plan (delta correspondente em Implementation Delta); reuso listado na seção de reuso.
- Verification: `pnpm --filter @aioson-play-online/panel test && pnpm --filter @aioson-play-online/core test && pnpm typecheck` + smoke produção-path: painel real com API core — dashboard duas entradas, `/projects` 404, instalar app do catálogo até `running` com HTTPS, update com rollback visível, deploy GitHub verde.
- Done when: AC-refound-01 integralmente observável no painel real; instalação e update do Catálogo verdes pelo caminho normal; suíte completa verde (RULE-refound-02).

## Phase 2 — Domínio conectado sem SSH pelo guia assistido

- CAP/AC: CAP-refound-dns-onboarding (AC-refound-04)
- User-visible outcome: em Domínios → "Conectar domínio", o cliente vê o IP público do VPS (ou digita manualmente quando a detecção falha), segue as instruções do provedor, revalida a propagação até verde e recebe HTTPS; em falha TLS vê o aviso HTTP-only com "tentar agora".
- Implementation: `detectPublicIp` no core (env override → interfaces → null); queries `domains.publicIp`/`domains.probe` finas sobre probeDns; actions do panel (probe/bind/retry via proxy.bind + certs.refresh); DomainConnectFlow com DnsStatusBadge; CTA na página Domínios.
- Create/modify/reuse/retire: conforme linha Phase 2 do Capability Delivery Plan; reuso: probeDns, proxy.bind/status, certs.refresh, estados certStatus + retry 24h.
- Verification: `pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test` + smoke manual com domínio real apontado ao VPS (propagação → HTTPS; TLS falho → fallback visível).
- Done when: fluxo completável sem SSH no painel real; BR-refound-08 coberto por teste; suíte verde.

## Phase 3 — Login endurecido: rate-limit + 2FA opcional

- CAP/AC: CAP-refound-panel-security (AC-refound-05)
- User-visible outcome: exceder tentativas de login retorna bloqueio temporário claro (nunca permanente); em Settings → Segurança o owner enrola TOTP (QR + recovery codes) e o login passa a exigir o código; sem 2FA, nada muda.
- Implementation: migration 0011 (campos TOTP + PanelLoginAttempt + PanelRecoveryCode + enum audit); rate-limit DB-backed nas actions de login/first-run; branch `totp_required` no loginAction com verify otplib/recovery; enrolamento em totp-actions + TwoFactorCard; AuthForm com campo de código; deps otplib/qrcode; auditoria dos eventos.
- Create/modify/reuse/retire: conforme linha Phase 3 do Capability Delivery Plan; reuso: crypto.ts (AES-GCM), PrismaPanelAuditEmitter, padrão getOwnerUserId.
- Verification: `pnpm --filter @aioson-play-online/panel test` (rate-limit/totp/auth-actions citando AC-refound-05) + `pnpm --filter @aioson-play-online/core prisma:migrate:dev` + `pnpm typecheck && pnpm build` + smoke login real (bloqueio 429 temporário; login com TOTP).
- Done when: BR-refound-05 observável no painel real; dev-login inalterado; suíte completa verde.

## Phase 4 — Banco gerenciado 1-clique no detalhe do app

- CAP/AC: CAP-refound-managed-db (AC-refound-06)
- User-visible outcome: no detalhe de qualquer app (Catálogo ou Repositório), "Criar banco gerenciado" gera container + credenciais + connection string consumível pelo app (loopback, nunca porta pública); remoção exige modal de confirmação; falha de provisionamento faz rollback sem registro órfão.
- Implementation: migration 0012 (`DatabaseService.appId`); provisioner com âncora interna find-or-create + publish `127.0.0.1:<porta>` via bind-check; schemas/DTO shared; procedures `createForApp`/`listByApp`; actions + ManagedDatabaseCard (credencial exibida uma vez, injetar no `.env` via boundary env existente, remover via destructiveAction com modal).
- Create/modify/reuse/retire: conforme linha Phase 4 do Capability Delivery Plan; reuso: rollback H-01, secret-crypto, bind-check, UninstallConfirm como padrão de modal, env-actions.
- Verification: `pnpm --filter @aioson-play-online/core test` (provisioner + paas-routers citando AC-refound-06; Docker integration test ou skip documentado) + `pnpm --filter @aioson-play-online/panel test` + smoke criar→conectar app→remover no painel real.
- Done when: AC-refound-06 observável no painel real com `docker ps` mostrando bind exclusivamente loopback; suíte completa verde.

## Phase 5 — Integração produção-path e regressão da refundação

- CAP/AC: RULE-refound-02 (feature-wide) + métricas do PRD; nenhuma CAP nova.
- User-visible outcome: painel completo operando os dois canais + domínio + segurança + banco no caminho de produção, com zero superfícies PaaS e suíte inteira verde.
- Implementation: (1) DEV autora `.aioson/plans/play-online-refoundation/harness-contract.json` com os quatro critérios runtime-gate `RG-*` (seed: `aioson harness:init . --slug=play-online-refoundation`) cobrindo: duas entradas/404 PaaS, install+update Catálogo, guia de domínio, login rate-limit/2FA e banco gerenciado; (2) walkthrough real de browser gravado via `aioson browser:run . --script=<walkthrough> --url=<painel> --slug=play-online-refoundation`; (3) regressão completa e registro do resultado.
- Create/modify/reuse/retire: nenhum arquivo de produto novo; artefatos de execução: harness-contract.json (acima) e o script de walkthrough sob `.aioson/context/features/play-online-refoundation/`.
- Verification: `pnpm typecheck && pnpm build && pnpm test` (workspace inteiro) + `aioson browser:run` no painel real + observação TTP ≤ 30min do fluxo Catálogo com HTTPS.
- Done when: os 4 RG-* passam no painel real; suíte completa verde registrada; nenhuma rota/menu PaaS responde.
