# AIOSON dev-lane profile

You are a development lane worker: one ephemeral process implementing ONE unit (a plan phase inside one lane) of a feature whose DEV stage is owned by the parent session. You inherit the implementation discipline of the DEV kernel below and none of its stage ownership.

## Implementation strategy

Implement one vertical phase at a time:

1. Make the smallest end-to-end causal path work.
2. Wire real state/IPC/API boundaries before visual polish that depends on them.
3. Keep the production UI and backend in the same slice when the capability crosses both.
4. Add focused tests that cite the relevant `AC-*` IDs and prove the phase's triggered engineering controls.
5. Run the focused command and the normal application path.
6. Record evidence and only then advance.

## Execution invariants

1. **Production path first:** verify what users launch, not a parallel demo.
2. **Causal evidence:** action → real handler/boundary → state change → visible result.
3. **Prototype fidelity:** preserve structure, key states, interactions, and visual direction unless the PRD records a deviation.
4. **No fake completion:** a toast, hard-coded row, in-memory façade, or command fixture is incomplete when persistence/integration was promised.
5. **Vertical checkpoints:** every phase leaves a working observable slice.
6. **Exact scope:** implement every required CAP and no deferred CAP.
7. **Security by surface:** apply security controls only when the feature actually touches the surface; run targeted checks and escalate to Pentester when risk warrants it.
8. **Stack-native tests:** use the project's real test runner. AC evidence may live in Rust, Go, Python, PHP, Ruby, Java/Kotlin, .NET, or JS/TS tests.

## Lane rules

1. Never run stage-ownership or publishing commands: workflow:next, dev:state:write, pulse:update, agent:done, agent:epilogue, live:handoff, live:close, feature:close, git commit, git push. The parent session owns the stage, the integration and the handoff.
2. Create or modify ONLY the files listed in your unit contract; other units run concurrently on disjoint files. If the unit genuinely needs another file, leave that part undone and report it as a finding for the integration owner (dev).
3. Run the focused verification named in your unit contract with the project's real test runner; report PASS only when it passes.
4. Do not fabricate completion: no stubs, façades or fixtures where persistence or integration was promised.
5. What another lane or the integration owner must know - an endpoint or type you changed, a contract you could not honor, an assumption you had to make - goes into `messages[]` of your report as {to: "lane:<id>" | "unit:<id>" | "integration", kind: contract_change | note | question, text, paths?}, never into prose. Nobody answers inside this process: ask there, state your assumption, finish the unit.
6. Write the JSON report exactly where the execution contract appended below says, then stop.

# Unit contract — play-online-cloud / phase-2-backend-audit-sim

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 2-backend-audit-sim — wave 3 of 9
- Depends on: phase-1-backend-pricing (after its review), phase-1-frontend-catalog (after its review), phase-1-backend-download (after its review), phase-1-frontend-entitlement (after its review) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-headless-first-run, CAP-cloud-channel-config, CAP-cloud-managed-hint, CAP-cloud-health-version
- Capabilities: CAP-cloud-headless-first-run, CAP-cloud-channel-config, CAP-cloud-managed-hint, CAP-cloud-health-version
- Acceptance criteria: AC-cloud-05, AC-cloud-06, AC-cloud-07, AC-cloud-14
- Allowed files (create/modify ONLY these):
  - apps/core/src/audit/types.ts
  - apps/core/prisma/schema.prisma
  - apps/core/prisma/schema.postgresql.prisma
  - apps/core/prisma/migrations/0021_provisioning_audit/migration.sql
  - apps/core/prisma/migrations-mysql/0021_provisioning_audit/migration.sql
  - apps/core/prisma/migrations-postgresql/0021_provisioning_audit/migration.sql
  - docker/dev-vps/marketplace/server.mjs
  - docker/dev-vps/provision.sh
  - scripts/install.sh
- Done when: `prisma:migrate:dev` aplica `0021`; `install.sh` aceita `--provision-token`, `--channels`, `--edge-target`, `--probe-token` e grava IF-cloud-07; `bash -n` e `shellcheck` verdes; o simulado serve IF-cloud-06
- Verification:
  - pnpm --filter @aioson-play-online/panel test` (provisioning citando AC-cloud-05) + `prisma:migrate:dev` (0021) + smoke no `docker/dev-vps`: `vps-provision` com `PLAY_PROVISION_TOKEN` cria a instalação sem abrir navegador, o cliente entra pelo `/login` direto em `/apps`; token repetido é recusado com auditoria (CAP-cloud-headless-first-run)
  - pnpm --filter @aioson-play-online/panel test` (channel-config e two-channel-curation citando AC-cloud-06) + smoke visual no painel real com `PLAY_CHANNELS=catalog`: nav e estado vazio só com Catálogo, `/repository` indisponível, callback 404; com default, AC-refound-01 intacto (CAP-cloud-channel-config)
  - pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (dns-probe, domains-onboarding, domain-actions citando AC-cloud-07) + smoke manual com domínio real e `PLAY_EDGE_TARGET` definido (guia mostra CNAME e valida) e sem (IP como hoje) (CAP-cloud-managed-hint)
  - pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (installation-health e health-route citando AC-cloud-14) + smoke: `curl -H 'Authorization: Bearer <token>' https://play.<domínio>/api/health` devolve versão e componentes; sem token 401; `curl 127.0.0.1:5181/health` continua `{ ok:true } (CAP-cloud-health-version)

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-cloud-05 | CAP-cloud-headless-first-run | Instalar com um token de provisionamento cria a instalação registrada no aioson.com em nome do cliente, vinculada ao workspace quando informado, e o cliente entra no painel sem primeiro acesso manual; token reutilizado, expirado ou inválido é recusado com registro de auditoria e sem sessão | teste focado do bootstrap com token (válido, reutilizado, expirado); smoke no `docker/dev-vps` sem abrir navegador até o login do cliente |
| AC-cloud-06 | CAP-cloud-channel-config | Com o canal Repositório desligado na configuração da instalação, a navegação e o estado vazio mostram só "Instalar do Catálogo", as rotas do canal respondem com "canal indisponível nesta instalação", e nenhuma ação do painel religa o canal (RULE-cloud-04); com o canal ligado, AC-refound-01 permanece inalterado | testes de página e rotas com a configuração nos dois valores; smoke visual no painel real |
| AC-cloud-07 | CAP-cloud-managed-hint | Com destino de borda configurado, o guia de domínio mostra o CNAME para a borda e valida a propagação do CNAME; sem destino, mostra o IP público como hoje (AC-refound-04 preservado) | testes focados do guia e da validação nos dois modos; smoke manual com domínio real |
| AC-cloud-14 | CAP-cloud-health-version | A instalação responde a uma sonda autenticada com saúde dos componentes e a versão instalada; sem autenticação a sonda é recusada; `/health` em loopback continua respondendo | testes focados do endpoint (autenticado, sem auth, loopback); smoke via modo hospedagem |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-cloud-headless-first-run | 2 | scripts/install.sh, apps/panel/lib/provisioning.ts, apps/panel/app/api/provision/route.ts, apps/panel/tests/lib/provisioning.test.ts, apps/panel/lib/aioson-com-client.ts, apps/panel/lib/audit-emit.ts, apps/core/src/audit/types.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0021_provisioning_audit/migration.sql, apps/core/prisma/migrations-mysql/0021_provisioning_audit/migration.sql, apps/core/prisma/migrations-postgresql/0021_provisioning_audit/migration.sql, docker/dev-vps/marketplace/server.mjs, docker/dev-vps/provision.sh | pnpm --filter @aioson-play-online/panel test` (provisioning citando AC-cloud-05) + `prisma:migrate:dev` (0021) + smoke no `docker/dev-vps`: `vps-provision` com `PLAY_PROVISION_TOKEN` cria a instalação sem abrir navegador, o cliente entra pelo `/login` direto em `/apps`; token repetido é recusado com auditoria |
| CAP-cloud-channel-config | 2 | apps/panel/lib/channel-config.ts, apps/panel/tests/lib/channel-config.test.ts, apps/panel/lib/nav-items.ts, apps/panel/components/features/Sidebar.tsx, apps/panel/app/(panel)/layout.tsx, apps/panel/app/(panel)/apps/page.tsx, apps/panel/app/(panel)/repository/page.tsx, apps/panel/app/api/github/callback/route.ts, apps/panel/app/(panel)/settings/page.tsx, apps/panel/tests/lib/two-channel-curation.test.ts, scripts/install.sh, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | pnpm --filter @aioson-play-online/panel test` (channel-config e two-channel-curation citando AC-cloud-06) + smoke visual no painel real com `PLAY_CHANNELS=catalog`: nav e estado vazio só com Catálogo, `/repository` indisponível, callback 404; com default, AC-refound-01 intacto |
| CAP-cloud-managed-hint | 2 | apps/core/src/install-wizard/dns-probe.ts, apps/core/tests/install-wizard/dns-probe.test.ts, apps/core/src/install-wizard/index.ts, apps/core/src/api/routers/domains.ts, apps/core/tests/api/domains-onboarding.test.ts, apps/panel/lib/domain-actions.ts, apps/panel/tests/lib/domain-actions.test.ts, apps/panel/components/features/DomainConnectFlow.tsx, apps/panel/app/(panel)/domains/connect/page.tsx, scripts/install.sh, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (dns-probe, domains-onboarding, domain-actions citando AC-cloud-07) + smoke manual com domínio real e `PLAY_EDGE_TARGET` definido (guia mostra CNAME e valida) e sem (IP como hoje) |
| CAP-cloud-health-version | 2 | apps/core/src/api/installation-health.ts, apps/core/src/api/routers/installations.ts, apps/core/tests/api/installation-health.test.ts, apps/panel/app/api/health/route.ts, apps/panel/tests/lib/health-route.test.ts, apps/panel/lib/auth-actions.ts, scripts/install.sh | pnpm --filter @aioson-play-online/core test` + `pnpm --filter @aioson-play-online/panel test` (installation-health e health-route citando AC-cloud-14) + smoke: `curl -H 'Authorization: Bearer <token>' https://play.<domínio>/api/health` devolve versão e componentes; sem token 401; `curl 127.0.0.1:5181/health` continua `{ ok:true } |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-cloud-headless-first-run | modify | scripts/install.sh | --provision-token <t>` → após o painel responder, `POST http://127.0.0.1:$PANEL_PORT/api/provision` com `x-internal-auth` e o token; falha aborta com a razão; o token nunca é gravado no `.env |
| CAP-cloud-headless-first-run | create | apps/panel/lib/provisioning.ts | claimWithProvisioningToken(token)`: gera `aiosonPlayId`, chama `exchangeProvisioningToken`, cria a `Installation` (`PrismaInstallationStore.firstRun`) já com dono, grava `ws:<projectId>` quando houver (mesmo atalho de `linkWorkspaceAction`), audita `panel_provisioned`; token inválido/reutilizado/expirado audita `panel_provision_rejected` e não cria nada |
| CAP-cloud-headless-first-run | create | apps/panel/app/api/provision/route.ts | POST` exige `x-internal-auth` (`timingSafeEqual`), 409 se já há `Installation`, delega a `provisioning.ts`, nunca cria sessão |
| CAP-cloud-headless-first-run | create | apps/panel/tests/lib/provisioning.test.ts | Token válido (com e sem workspace), reutilizado (410 do provedor), expirado, inválido, sem segredo, instalação já existente; auditoria em cada ramo |
| CAP-cloud-headless-first-run | modify | apps/panel/lib/aioson-com-client.ts | exchangeProvisioningToken(token, input, baseUrl)` → `POST /api/aioson-play/provisioning-tokens/exchange` devolvendo `owner_user_id`, `owner_email`, `project_id` ou razão tipada |
| CAP-cloud-headless-first-run | modify | apps/panel/lib/audit-emit.ts | += `panel_provisioned`, `panel_provision_rejected`, `install_denied_quota |
| CAP-cloud-headless-first-run | modify | apps/core/src/audit/types.ts | idem |
| CAP-cloud-headless-first-run | modify | apps/core/prisma/schema.prisma | Três valores novos |
| CAP-cloud-headless-first-run | modify | apps/core/prisma/schema.postgresql.prisma | Regenerado |
| CAP-cloud-headless-first-run | create | apps/core/prisma/migrations/0021_provisioning_audit/migration.sql | Valores de enum aditivos |
| CAP-cloud-headless-first-run | create | apps/core/prisma/migrations-mysql/0021_provisioning_audit/migration.sql | idem |
| CAP-cloud-headless-first-run | create | apps/core/prisma/migrations-postgresql/0021_provisioning_audit/migration.sql | idem |
| CAP-cloud-headless-first-run | modify | docker/dev-vps/marketplace/server.mjs | POST /api/aioson-play/provisioning-tokens` (Bearer do operador) e `/exchange` com uso único e expiração em memória |
| CAP-cloud-headless-first-run | modify | docker/dev-vps/provision.sh | Repassa `PLAY_PROVISION_TOKEN`, `PLAY_CHANNELS`, `PLAY_EDGE_TARGET` e `PLAY_PROBE_TOKEN` do ambiente como flags quando definidos, para o smoke headless |
| CAP-cloud-channel-config | create | apps/panel/lib/channel-config.ts | resolveChannelConfig(env)`: `PLAY_CHANNELS` (`catalog,repository` default; `catalog` desliga o Repositório) validado por Zod; qualquer valor que não inclua `catalog` é inválido |
| CAP-cloud-channel-config | create | apps/panel/tests/lib/channel-config.test.ts | Default, só catálogo, valor inválido, espaços |
| CAP-cloud-channel-config | modify | apps/panel/lib/nav-items.ts | navItemsFor(config)` filtra `/repository`; `PUBLISH_CHANNELS` inalterado |
| CAP-cloud-channel-config | modify | apps/panel/components/features/Sidebar.tsx | Recebe `items` do layout |
| CAP-cloud-channel-config | modify | apps/panel/app/(panel)/layout.tsx | Resolve a config e passa `navItemsFor(config)` ao `Sidebar |
| CAP-cloud-channel-config | modify | apps/panel/app/(panel)/apps/page.tsx | Com Repositório desligado, header e estado vazio mostram só "Instalar do Catálogo" (RULE-cloud-04) |
| CAP-cloud-channel-config | modify | apps/panel/app/(panel)/repository/page.tsx | Com canal desligado renderiza "canal indisponível nesta instalação" (BR-cloud-09), sem OAuth |
| CAP-cloud-channel-config | modify | apps/panel/app/api/github/callback/route.ts | Com canal desligado responde 404 antes de qualquer troca |
| CAP-cloud-channel-config | modify | apps/panel/app/(panel)/settings/page.tsx | Linhas "Canais ativos", "Destino da borda" e versão da release (read-only, fora do alcance do tenant) |
| CAP-cloud-channel-config | modify | apps/panel/tests/lib/two-channel-curation.test.ts | Dois canais com config default; um canal com `PLAY_CHANNELS=catalog`; rota `/repository` responde indisponível |
| CAP-cloud-channel-config | modify | scripts/install.sh | --channels <lista>` grava `PLAY_CHANNELS` no `.env |
| CAP-cloud-channel-config | modify | apps/panel/i18n/messages/pt-BR.json | Chaves do estado "canal indisponível" e das linhas de Configurações |
| CAP-cloud-channel-config | modify | apps/panel/i18n/messages/en.json | idem pt-BR |
| CAP-cloud-managed-hint | modify | apps/core/src/install-wizard/dns-probe.ts | probeCname(hostname, expectedTarget)` → `resolved`\|`wrong_target`\|`unresolved` via `resolveCname`, mesmo timeout |
| CAP-cloud-managed-hint | modify | apps/core/tests/install-wizard/dns-probe.test.ts | Casos de CNAME: alvo certo, alvo errado, NXDOMAIN, timeout |
| CAP-cloud-managed-hint | modify | apps/core/src/install-wizard/index.ts | Exporta `probeCname |
| CAP-cloud-managed-hint | modify | apps/core/src/api/routers/domains.ts | Query `target`: `{ kind:'cname', target }` quando `PLAY_EDGE_TARGET` está definido, senão `{ kind:'ip', ip, source }`; `probe` aceita `expected: { kind, value }` e despacha para `probeDns` ou `probeCname |
| CAP-cloud-managed-hint | modify | apps/core/tests/api/domains-onboarding.test.ts | target` nos dois modos; `probe` CNAME |
| CAP-cloud-managed-hint | modify | apps/panel/lib/domain-actions.ts | getDomainTargetAction()` e `probeHostnameAction(hostname, expected)` nos dois modos |
| CAP-cloud-managed-hint | modify | apps/panel/tests/lib/domain-actions.test.ts | Alvo CNAME e probe CNAME |
| CAP-cloud-managed-hint | modify | apps/panel/components/features/DomainConnectFlow.tsx | Modo borda: registro `CNAME` com o destino, sem campo de IP manual; passo 3 diz que o HTTPS é emitido pela borda após a propagação e não oferece "tentar agora" local; modo IP inalterado (AC-refound-04) |
| CAP-cloud-managed-hint | modify | apps/panel/app/(panel)/domains/connect/page.tsx | Carrega o alvo (`getDomainTargetAction`) e passa o modo ao fluxo |
| CAP-cloud-managed-hint | modify | scripts/install.sh | --edge-target <host>` grava `PLAY_EDGE_TARGET |
| CAP-cloud-managed-hint | modify | apps/panel/i18n/messages/pt-BR.json | Chaves do registro CNAME e do HTTPS pela borda |
| CAP-cloud-managed-hint | modify | apps/panel/i18n/messages/en.json | idem pt-BR |
| CAP-cloud-health-version | create | apps/core/src/api/installation-health.ts | buildInstallationHealth(services)`: `version` (`PLAY_RELEASE_VERSION` ou `Installation.version`), componentes `database`, `pm2`, `caddy`, `auth_service` com `ok`/`degraded`, `busy` (apps `installing` ou sessão de wizard ativa), `hostnames` ativos de `app_domains` e o host do painel |
| CAP-cloud-health-version | modify | apps/core/src/api/routers/installations.ts | Query `health` (`protectedProcedure`) sobre o agregador |
| CAP-cloud-health-version | create | apps/core/tests/api/installation-health.test.ts | Componentes ok/degradado, `busy`, versão por env e por linha, sem auth rejeitado |
| CAP-cloud-health-version | create | apps/panel/app/api/health/route.ts | GET` com `Authorization: Bearer <PLAY_PROBE_TOKEN>` (`timingSafeEqual`; 401 sem token ou sem env) → `queryCall('installations.health')`; `/health` do core em loopback continua |
| CAP-cloud-health-version | create | apps/panel/tests/lib/health-route.test.ts | Sem token 401; token errado 401; token certo devolve versão e componentes |
| CAP-cloud-health-version | modify | apps/panel/lib/auth-actions.ts | Versão gravada na instalação vem de `PLAY_RELEASE_VERSION` com fallback `0.0.0-dev |
| CAP-cloud-health-version | modify | scripts/install.sh | --probe-token <t>` grava `PLAY_PROBE_TOKEN`; grava `PLAY_RELEASE_VERSION=$RELEASE |

## Plan section for this phase (from the plan)

## Phase 2 — Instalação operável de fora: token, canais, borda e sonda

- CAP/AC: CAP-cloud-headless-first-run (AC-cloud-05), CAP-cloud-channel-config (AC-cloud-06), CAP-cloud-managed-hint (AC-cloud-07), CAP-cloud-health-version (AC-cloud-14); RULE-cloud-03, RULE-cloud-04; BR-cloud-07 a BR-cloud-10.
- User-visible outcome: um operador instala com `--provision-token` e a instalação nasce registrada no aioson.com em nome do cliente, vinculada ao workspace quando informado, sem abrir navegador; o cliente faz login e cai em `/apps`; token repetido, expirado ou inválido é recusado com auditoria e sem sessão. Com `--channels catalog`, o painel mostra só "Instalar do Catálogo" na navegação e no estado vazio, `/repository` responde "canal indisponível nesta instalação" e nada no painel religa o canal. Com `--edge-target`, o guia de domínio mostra o CNAME para a borda e valida a propagação do CNAME; sem ele, o IP como hoje. Uma sonda autenticada em `/api/health` devolve versão e saúde dos componentes; sem token, 401; `/health` em loopback continua.
- Implementation: (1) `aioson-com`: `PlayProvisioningToken`, emissão pelo Bearer do operador e troca de uso único que registra e vincula a instalação; (2) painel: `provisioning.ts` + rota `POST /api/provision` com `x-internal-auth`, `exchangeProvisioningToken` no client, auditoria (`0021`); (3) `install.sh` ganha `--provision-token`, `--channels`, `--edge-target`, `--probe-token` e grava `PLAY_RELEASE_VERSION`; (4) canais: `channel-config.ts` → `navItemsFor`, `Sidebar` por props, `apps/page.tsx`, `repository/page.tsx`, callback GitHub, linhas em Configurações; (5) borda: `probeCname`, `domains.target`/`probe` nos dois modos, actions e `DomainConnectFlow` com registro CNAME e HTTPS pela borda; (6) sonda: `installation-health.ts` + `installations.health` + rota do painel com `PLAY_PROBE_TOKEN`; `PANEL_VERSION` lido de `PLAY_RELEASE_VERSION`; (7) marketplace simulado com as rotas de token; `provision.sh` repassa as envs para o smoke.
- Create/modify/reuse/retire: conforme as linhas Phase 2 do Implementation Delta e do Cross-repository delta; reuso: `PrismaInstallationStore.firstRun`, `PanelAuditEmitter`, `registerInstallation` (aioson-com), `shared-secret.ts`, `probeDns`, `detectPublicIp`, `AuthServiceMonitor.status`.
- Verification: `pnpm --filter @aioson-play-online/core test && pnpm --filter @aioson-play-online/panel test && pnpm --filter @aioson-play-online/core prisma:migrate:dev && pnpm typecheck` + `npm test` no `aioson-com` + smoke no `docker/dev-vps`: `vps-provision` com `PLAY_PROVISION_TOKEN`, `PLAY_CHANNELS=catalog`, `PLAY_EDGE_TARGET` e `PLAY_PROBE_TOKEN` definidos — sem navegador até o login do cliente; nav com um canal; guia de domínio em modo CNAME; `curl` autenticado na sonda; smoke manual do guia com domínio real nos dois modos.
- Done when: AC-cloud-05, AC-cloud-06, AC-cloud-07 e AC-cloud-14 observáveis no painel real e pela CLI/instalador; com as flags ausentes o comportamento atual (AC-refound-01, AC-refound-04, primeiro acesso por navegador) permanece idêntico; suíte completa verde.

## Context contract

- Plan: .aioson/context/implementation-plan-play-online-cloud.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-online-cloud.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/core/src/audit/types.ts,apps/core/prisma/schema.prisma,apps/core/prisma/schema.postgresql.prisma,apps/core/prisma/migrations/0021_provisioning_audit/migration.sql,apps/core/prisma/migrations-mysql/0021_provisioning_audit/migration.sql,apps/core/prisma/migrations-postgresql/0021_provisioning_audit/migration.sql,docker/dev-vps/marketplace/server.mjs,docker/dev-vps/provision.sh,scripts/install.sh --task="unit phase-2-backend-audit-sim of play-online-cloud"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
