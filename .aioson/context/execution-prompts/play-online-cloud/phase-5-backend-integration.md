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

# Unit contract — play-online-cloud / phase-5-backend-integration

- Feature: play-online-cloud
- Lane: backend (write paths: apps/core/**, apps/hosting/**, docker/**, scripts/**, .github/**, .aioson/plans/play-online-cloud/**, .aioson/qa/walkthroughs/play-online-cloud/**, tests: apps/core/tests/**, apps/hosting/tests/**)
- Phase: 5-backend-integration — wave 9 of 9
- Depends on: phase-4-backend-hosting-core (after its review), phase-4-frontend-quota (after its review), phase-4-backend-hosting-provisioner (after its review), phase-4-backend-hosting-api (after its review), phase-4-backend-hosting-cli (after its review) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-entitlement-download, CAP-cloud-hosting-provision
- Capabilities: CAP-cloud-entitlement-download, CAP-cloud-hosting-provision
- Acceptance criteria: AC-cloud-01, AC-cloud-02, AC-cloud-09, AC-cloud-10, AC-cloud-11, AC-cloud-15
- Allowed files (create/modify ONLY these):
  - .aioson/plans/play-online-cloud/harness-contract.json
  - .aioson/qa/walkthroughs/play-online-cloud/catalog-entitlement-states.json
  - .aioson/qa/walkthroughs/play-online-cloud/hosted-play-first-app.json
- Done when: `aioson harness:check . --slug=play-online-cloud` válido; os dois roteiros verdes via `aioson browser:run` na simulação; `pnpm typecheck && pnpm build && pnpm test` e `npm test` no `aioson-com` verdes
- Verification:
  - pnpm --filter @aioson-play-online/core test` (marketplace-client, install-runner e apps-update-entitlement citando AC-cloud-01) + `pnpm --filter @aioson-play-online/panel test` (entitlement-states citando AC-cloud-02) + smoke no `docker/dev-vps` com o marketplace simulado em `paid_missing`, `identity_rejected`, `dead` e `paid_expired`: instalação e atualização mostram os quatro estados e nada é baixado (CAP-cloud-entitlement-download)
  - pnpm --filter @aioson-play-online/hosting test` (provisioner, edge-routes, reconciler, api-server citando AC-cloud-09/11/15) + `pnpm typecheck` + smoke na simulação (`docker/hosting` + marketplace do `docker/dev-vps`, domínio base `*.127-0-0-1.sslip.io`): `play-hosting tenant-create` → `https://<slug>.<base>` abre o painel v1 com o mesmo login, app FREE responde em `https://<app>.<slug>.<base>`; host desconhecido → "Play não encontrado"; `docker stop hosting-api` → tenant segue servindo; suspend/resume/remove pela CLI; suíte lifecycle PM2/Caddy existente citando AC-cloud-10 (CAP-cloud-hosting-provision)

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-cloud-01 | CAP-cloud-entitlement-download | O download e a atualização de builds enviam a identidade do dono; com assinatura ativa o build PAID é entregue com checksum e a instalação segue; sem assinatura o aioson.com recusa por direito e o painel não baixa nada nem decide por conta própria (RULE-cloud-01). `target_repo: aioson-play-online` (envio e tratamento) e `aioson-com` (recusa no endpoint de download) | testes focados do `marketplace-client` com servidor simulado cobrindo entrega e recusa; smoke no `docker/dev-vps` com o marketplace simulado exigindo identidade |
| AC-cloud-02 | CAP-cloud-entitlement-download | Quatro estados textualmente distintos na instalação e na atualização: sem assinatura deste app (com saída para assinar), identidade não aceita (com reautenticação), aioson.com indisponível (com tentar de novo), assinatura vencida (sem "Atualizar"); nenhum deles aparece como falha genérica nem como catálogo vazio (RULE-cloud-09) | testes focados das actions do painel para os quatro estados; smoke visual no painel real |
| AC-cloud-09 | CAP-cloud-hosting-provision | "Criar meu Play" provisiona uma instância isolada por cliente a partir da imagem da release; uma conta tem no máximo um Play hospedado por operador nesta fatia, e um segundo "Criar meu Play" leva ao Play existente em vez de criar outro (RULE-cloud-12); a instância nasce com `aioson_play_id`, banco e processos próprios (RULE-cloud-05), registrada no aioson.com em nome do cliente; todo dado do tenant vive na própria instância, e o diretório de tenants guarda só referências (RULE-cloud-08); falha em qualquer passo faz rollback sem instância fantasma e mostra o motivo; com o modo hospedagem parado, as instâncias existentes continuam servindo (RULE-cloud-07) e ao voltar o diretório é reconciliado | testes do provisionador com falha injetada em cada passo; teste de integração Docker ou skip documentado; smoke: parar o modo hospedagem e verificar os apps no ar |
| AC-cloud-10 | CAP-cloud-hosting-provision | O cliente entra em `cliente.play.aioson.com` com o mesmo login aioson.com e encontra o painel v1 idêntico ao de VPS, sem tela exclusiva de tenant; instala um app FREE do mesmo build publicado, com o contrato do app inalterado (RULE-cloud-11), e o app responde em `app.cliente.play.aioson.com` com HTTPS | smoke no painel real via borda; suíte lifecycle PM2/Caddy existente citando este AC |
| AC-cloud-11 | CAP-cloud-hosting-provision | A borda roteia por host para a instância certa com TLS: subdomínio padrão e domínio próprio por CNAME com certificado sob demanda emitido apenas para hosts que um tenant registrou (RULE-cloud-13); host desconhecido devolve "Play não encontrado" sem revelar outros tenants e sem emitir certificado; falha de TLS cai em HTTP-only visível com retry | testes do roteamento por host (conhecido, desconhecido, CNAME); smoke manual com domínio real |
| AC-cloud-15 | CAP-cloud-hosting-provision | O operador suspende, retoma e remove uma instância; suspender durante uma instalação de app espera o pipeline terminar ou fazer rollback, sem estado parcial (BR-cloud-17); suspensa, ela devolve página de bloqueio com motivo em vez do painel, renderizada nos dois temas do painel com a identidade do projeto; removida, o diretório e a borda deixam de conhecê-la e os dados são descartados só após confirmação explícita do operador (modal do sistema de design, `status-change-confirmation`) | testes do ciclo de vida no provisionador; smoke na simulação |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-cloud-entitlement-download | 1, 5 | apps/core/src/install-wizard/marketplace-client.ts, apps/core/tests/install-wizard/marketplace-client.test.ts, apps/core/src/install-wizard/install-runner.ts, apps/core/tests/install-wizard/install-runner.test.ts, apps/core/src/install-wizard/wizard-router.ts, apps/core/src/api/routers/apps.ts, apps/core/tests/api/apps-update-entitlement.test.ts, apps/panel/lib/wizard-actions.ts, apps/panel/lib/app-actions.ts, apps/panel/tests/lib/app-actions.test.ts, apps/panel/components/features/wizard/InstallWizardFlow.tsx, apps/panel/components/features/UpdateAppButton.tsx, apps/panel/lib/update-availability.ts, apps/panel/tests/lib/entitlement-states.test.ts, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, docker/dev-vps/marketplace/server.mjs, .aioson/qa/walkthroughs/play-online-cloud/catalog-entitlement-states.json | pnpm --filter @aioson-play-online/core test` (marketplace-client, install-runner e apps-update-entitlement citando AC-cloud-01) + `pnpm --filter @aioson-play-online/panel test` (entitlement-states citando AC-cloud-02) + smoke no `docker/dev-vps` com o marketplace simulado em `paid_missing`, `identity_rejected`, `dead` e `paid_expired`: instalação e atualização mostram os quatro estados e nada é baixado |
| CAP-cloud-hosting-provision | 4, 5 | apps/hosting/package.json, apps/hosting/tsconfig.json, apps/hosting/vitest.config.ts, apps/hosting/prisma/schema.prisma, apps/hosting/prisma/migrations/0001_tenant_directory/migration.sql, apps/hosting/src/tenant-directory.ts, apps/hosting/src/aioson-com-client.ts, apps/hosting/src/provisioner.ts, apps/hosting/src/edge/routes.ts, apps/hosting/src/edge/pages.ts, apps/hosting/src/reconciler.ts, apps/hosting/src/api/server.ts, apps/hosting/src/api/server-boot.ts, apps/hosting/src/cli/index.ts, apps/hosting/src/cli/base.ts, apps/hosting/src/cli/commands/tenant-create.ts, apps/hosting/src/cli/commands/tenant-suspend.ts, apps/hosting/src/cli/commands/tenant-resume.ts, apps/hosting/src/cli/commands/tenant-remove.ts, apps/hosting/src/cli/commands/tenant-list.ts, apps/hosting/src/cli/commands/reconcile.ts, apps/hosting/tests/provisioner.test.ts, apps/hosting/tests/edge-routes.test.ts, apps/hosting/tests/reconciler.test.ts, apps/hosting/tests/api-server.test.ts, apps/core/src/index.ts, docker/hosting/docker-compose.yml, docker/hosting/edge.json, docker/hosting/.env.example, docker/hosting/README.md, .aioson/plans/play-online-cloud/harness-contract.json, .aioson/qa/walkthroughs/play-online-cloud/hosted-play-first-app.json | pnpm --filter @aioson-play-online/hosting test` (provisioner, edge-routes, reconciler, api-server citando AC-cloud-09/11/15) + `pnpm typecheck` + smoke na simulação (`docker/hosting` + marketplace do `docker/dev-vps`, domínio base `*.127-0-0-1.sslip.io`): `play-hosting tenant-create` → `https://<slug>.<base>` abre o painel v1 com o mesmo login, app FREE responde em `https://<app>.<slug>.<base>`; host desconhecido → "Play não encontrado"; `docker stop hosting-api` → tenant segue servindo; suspend/resume/remove pela CLI; suíte lifecycle PM2/Caddy existente citando AC-cloud-10 |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-cloud-entitlement-download | modify | apps/core/src/install-wizard/marketplace-client.ts | Opção `bearer` obrigatória no header `authorization`; caminho `/api/aioson-play/apps/{slug}/versions/{version}/download`; razões `unauthenticated` (401), `entitlement_required` (403 com `code` do corpo: `app_subscription_required`/`app_subscription_expired`), `unavailable` (rede e demais status); `checksum_mismatch` e `too_large` intactos |
| CAP-cloud-entitlement-download | modify | apps/core/tests/install-wizard/marketplace-client.test.ts | Casos: header viaja; 401; 403 com cada código; rede; caminho novo |
| CAP-cloud-entitlement-download | modify | apps/core/src/install-wizard/install-runner.ts | prepareWizardSession(deps, sessionId, ownerBearer)` passa o Bearer ao download e mapeia a razão para o erro da sessão sem persistir o Bearer |
| CAP-cloud-entitlement-download | modify | apps/core/tests/install-wizard/install-runner.test.ts | Casos: Bearer no header; 401/403/rede viram erros distintos da sessão; a sessão gravada não contém o Bearer |
| CAP-cloud-entitlement-download | modify | apps/core/src/install-wizard/wizard-router.ts | Input `prepare` += `ownerBearer`; devolve resultado tipado por razão em vez de erro genérico |
| CAP-cloud-entitlement-download | modify | apps/core/src/api/routers/apps.ts | Input += `ownerBearer`; resultado `{ ok:false, reason }` para as razões novas; `checksum_mismatch` continua BAD_REQUEST |
| CAP-cloud-entitlement-download | create | apps/core/tests/api/apps-update-entitlement.test.ts | 401/403/rede/sucesso no `apps.updateFromMarketplace` com fetch simulado |
| CAP-cloud-entitlement-download | modify | apps/panel/lib/wizard-actions.ts | Resolve `resolveOwnerBearer()` e passa `ownerBearer`; devolve os quatro estados (`no_subscription`, `identity_rejected`, `aioson_unavailable`, `subscription_expired`) com a saída de cada um |
| CAP-cloud-entitlement-download | modify | apps/panel/lib/app-actions.ts | Passa `ownerBearer`; mapeia as razões para os quatro estados |
| CAP-cloud-entitlement-download | modify | apps/panel/tests/lib/app-actions.test.ts | Um caso por estado + Bearer enviado |
| CAP-cloud-entitlement-download | modify | apps/panel/components/features/wizard/InstallWizardFlow.tsx | Renderiza os quatro estados textualmente distintos: sem assinatura (link para assinar no aioson.com), identidade não aceita (reautenticar), indisponível (tentar de novo), vencida |
| CAP-cloud-entitlement-download | modify | apps/panel/components/features/UpdateAppButton.tsx | Estado `subscription_expired`: texto "assinatura vencida", sem "Atualizar" nem "Reinstalar"; a página do detalhe passa o `entitlement` da linha do catálogo ao botão (o validador do plano não aceita o caminho com colchetes, por isso a página é citada aqui e não como linha própria) |
| CAP-cloud-entitlement-download | modify | apps/panel/lib/update-availability.ts | Input += `entitlement`; saída `subscription_expired` quando `expired`/`missing` num app PAID |
| CAP-cloud-entitlement-download | create | apps/panel/tests/lib/entitlement-states.test.ts | Os quatro estados de AC-cloud-02 nas duas actions, `subscription_expired` em `update-availability`, paridade de chaves e ausência do Bearer nas mensagens |
| CAP-cloud-entitlement-download | modify | apps/panel/i18n/messages/pt-BR.json | Chaves dos quatro estados e da assinatura vencida |
| CAP-cloud-entitlement-download | modify | apps/panel/i18n/messages/en.json | idem pt-BR |
| CAP-cloud-entitlement-download | modify | docker/dev-vps/marketplace/server.mjs | Rota de download sob `/api/aioson-play/...` exigindo Bearer; modos `paid_missing`, `paid_expired`, `identity_rejected` respondendo 403/401 com `code |
| CAP-cloud-entitlement-download | create | .aioson/qa/walkthroughs/play-online-cloud/catalog-entitlement-states.json | Fase 5: Catálogo com conta gratuita, os quatro estados de direito na instalação e na atualização, nada baixado sem direito (AC-cloud-01, AC-cloud-02, AC-cloud-04) |
| CAP-cloud-hosting-provision | create | apps/hosting/package.json | @aioson-play-online/hosting`: `bin` `play-hosting` (oclif), scripts `build`/`typecheck`/`test`/`prisma:*`, deps `@aioson-play-online/core`, `@oclif/core`, `@prisma/client`, `fastify`, `pino`, `zod |
| CAP-cloud-hosting-provision | create | apps/hosting/tsconfig.json | Mesma base de `apps/core |
| CAP-cloud-hosting-provision | create | apps/hosting/vitest.config.ts | Mesma configuração |
| CAP-cloud-hosting-provision | create | apps/hosting/prisma/schema.prisma | Tenant` (`id`, `accountId` UNIQUE, `accountEmail`, `slug` UNIQUE, `status` `provisioning`\|`active`\|`suspended`\|`removing`\|`failed`, `aiosonPlayId`, `containerRef`, `dbContainerRef`, `dataVolume`, `dbVolume`, `probeTokenHash`, `lastError`, `lastReconciledAt`, timestamps) e `TenantHost` (`tenantId`, `hostname` UNIQUE, `kind` `subdomain`\|`custom`) — só referências (RULE-cloud-08) |
| CAP-cloud-hosting-provision | create | apps/hosting/prisma/migrations/0001_tenant_directory/migration.sql | DDL inicial (MariaDB; Postgres do hosting fica fora desta fatia) |
| CAP-cloud-hosting-provision | create | apps/hosting/src/tenant-directory.ts | PrismaTenantDirectory`: `findByAccount`, `findBySlug`, `createProvisioning` (transação; devolve existente por conta), `markActive`, `markSuspended`, `markFailed`, `remove`, `replaceHosts`, `listActive |
| CAP-cloud-hosting-provision | create | apps/hosting/src/aioson-com-client.ts | issueProvisioningToken(operatorBearer, { customerEmail, projectId? })` → `POST /api/aioson-play/provisioning-tokens`; resultado tipado (ok, conta inexistente, credencial recusada, indisponível) |
| CAP-cloud-hosting-provision | create | apps/hosting/src/provisioner.ts | TenantProvisioner.create({ accountId, accountEmail, projectId? })`: idempotente por conta; passos com rollback: linha `provisioning` → token → volume + container `aioson-tenant-<slug>-db` (`mariadb:11`) → volume + container `aioson-tenant-<slug>` (imagem da release, label `aioson.tenant=<slug>`, envs `PLAY_*` incl. `PLAY_CHANNELS=catalog`, `PLAY_EDGE_TARGET`, `PLAY_FREE_APP_QUOTA`, `PLAY_PROVISION_TOKEN`, `PLAY_PROBE_TOKEN`, `INTERNAL_API_SECRET` gerado) → espera `GET /api/health` do tenant → rotas na borda → `active` com `aiosonPlayId` da sonda; `suspend` espera `busy:false` (até 10 min), `docker stop`, rota de bloqueio; `resume` inverte; `remove({ confirm: slug })` para, remove containers, volumes, rotas e a linha |
| CAP-cloud-hosting-provision | create | apps/hosting/src/edge/routes.ts | Rotas por tenant (`@id hosting-tenant-<slug>`: hosts `<slug>.<base>`, `*.<slug>.<base>` e hosts `custom` → `aioson-tenant-<slug>:80`), rota de bloqueio (→ `hosting-api` `/blocked/<slug>`), fallback terminal (→ `/not-found`); `isHostAllowed(directory, host)` para o `ask` (RULE-cloud-13) |
| CAP-cloud-hosting-provision | create | apps/hosting/src/edge/pages.ts | HTML de "Play não encontrado" e "instância suspensa (motivo)" com os slots de tinta e porcelana via `prefers-color-scheme`, sem revelar outros tenants |
| CAP-cloud-hosting-provision | create | apps/hosting/src/reconciler.ts | No boot e a cada 60 s: `docker ps --filter label=aioson.tenant` × diretório (container ausente → `failed` + `lastError`; órfão → log), sonda `GET /api/health` de cada `active` para atualizar `hostnames` (→ `TenantHost`) e republicar rotas por `@id |
| CAP-cloud-hosting-provision | create | apps/hosting/src/api/server.ts | x-hosting-api-key` obrigatório (`timingSafeEqual`) em `POST /tenants`, `GET /tenants/:slug`, `POST /tenants/:slug/suspend`, `POST /tenants/:slug/resume`, `DELETE /tenants/:slug` (`{ confirm }`); sem chave: `GET /edge/ask?domain=` (200/404), `GET /blocked/:slug`, `GET /not-found`, `GET /health`; handlers finos delegando ao provisionador |
| CAP-cloud-hosting-provision | create | apps/hosting/src/api/server-boot.ts | Carrega config, Prisma, `DockerClient`, cliente admin da borda, sobe API em `0.0.0.0:5191` e o reconciliador |
| CAP-cloud-hosting-provision | create | apps/hosting/src/cli/index.ts | Entrada `play-hosting |
| CAP-cloud-hosting-provision | create | apps/hosting/src/cli/base.ts | Flags `--env-file`, `--json`; serviços lazy |
| CAP-cloud-hosting-provision | create | apps/hosting/src/cli/commands/tenant-create.ts | --account-email`, `--project-id`; imprime URL e estado |
| CAP-cloud-hosting-provision | create | apps/hosting/src/cli/commands/tenant-suspend.ts | --reason`; espera o pipeline em curso terminar antes de parar (BR-cloud-17) |
| CAP-cloud-hosting-provision | create | apps/hosting/src/cli/commands/tenant-resume.ts | Reinicia o container e restaura a rota do tenant na borda |
| CAP-cloud-hosting-provision | create | apps/hosting/src/cli/commands/tenant-remove.ts | Exige `--confirm=<slug>` digitado; explica que os dados serão descartados; sem confirmação não age |
| CAP-cloud-hosting-provision | create | apps/hosting/src/cli/commands/tenant-list.ts | Tabela slug/conta/status/hosts/versão |
| CAP-cloud-hosting-provision | create | apps/hosting/src/cli/commands/reconcile.ts | Uma passada do reconciliador |
| CAP-cloud-hosting-provision | create | apps/hosting/tests/provisioner.test.ts | Falha injetada em cada passo → rollback completo sem linha fantasma; segundo create por conta → existente (BR-cloud-16); suspend espera `busy`; remove exige confirm; envs injetadas corretas |
| CAP-cloud-hosting-provision | create | apps/hosting/tests/edge-routes.test.ts | Host conhecido, `*.<slug>`, custom, desconhecido (404 sem lista), tenant suspenso → bloqueio; as duas páginas trazem as duas paletas |
| CAP-cloud-hosting-provision | create | apps/hosting/tests/reconciler.test.ts | Container sumido, órfão, hosts novos da sonda, rota republicada |
| CAP-cloud-hosting-provision | create | apps/hosting/tests/api-server.test.ts | Sem chave 401; endpoints delegam; `ask` 200/404 |
| CAP-cloud-hosting-provision | modify | apps/core/src/index.ts | export * as caddy from './caddy/index.js' |
| CAP-cloud-hosting-provision | create | docker/hosting/docker-compose.yml | edge` (`caddy:2.7.6`, `:80/:443`, admin `edge:2019` na rede, config `edge.json`), `hosting-api` (imagem da release, `command: node apps/hosting/dist/api/server-boot.js`, socket Docker montado), `hosting-db` (`mariadb:11`); rede externa `aioson-play-online |
| CAP-cloud-hosting-provision | create | docker/hosting/edge.json | automation.on_demand.ask = http://hosting-api:5191/edge/ask`, política com `on_demand: true`, `srv0` `:80/:443`, rota fallback terminal para `/not-found |
| CAP-cloud-hosting-provision | create | docker/hosting/.env.example | Variáveis do operador com comentários; a edição oficial é este arquivo preenchido pela AIOSON |
| CAP-cloud-hosting-provision | create | docker/hosting/README.md | Subir o modo hospedagem, criar/suspender/remover tenant pela CLI, apontar `*.<base>` para a borda, simular com o marketplace do `docker/dev-vps |
| CAP-cloud-hosting-provision | create | .aioson/plans/play-online-cloud/harness-contract.json | Fase 5: `RG-build`, `RG-test`, `RG-migrate` (0020/0021 + hosting 0001 do zero), `RG-smoke` (estados de direito, provisionamento headless, sonda, imagem sozinha, tenant hospedado até o app FREE com HTTPS); seed por `aioson harness:init . --slug=play-online-cloud |
| CAP-cloud-hosting-provision | create | .aioson/qa/walkthroughs/play-online-cloud/hosted-play-first-app.json | Fase 5: "Criar meu Play" simulado → login no tenant → app FREE com HTTPS pela borda → host desconhecido → suspend/resume (AC-cloud-09, AC-cloud-10, AC-cloud-11, AC-cloud-15) |

## Plan section for this phase (from the plan)

## Phase 5 — Integração produção-path e regressão

- CAP/AC: RULE-cloud-03 e RULE-cloud-06 (feature-wide), métricas do PRD; nenhuma CAP nova.
- User-visible outcome: as duas formas de operar provadas no mesmo stack real — VPS próprio (simulação `vps`) com conta gratuita e Play hospedado (`docker/hosting` + imagem) — com suíte inteira verde e nenhuma capacidade fora do repositório público.
- Implementation: (1) DEV autora `.aioson/plans/play-online-cloud/harness-contract.json` (seed: `aioson harness:init . --slug=play-online-cloud`) com `RG-build`, `RG-test`, `RG-migrate` (0020/0021 + `apps/hosting` 0001 do zero) e `RG-smoke` cobrindo os quatro estados de direito no painel real, o provisionamento headless, a sonda autenticada, a imagem subindo sozinha e um tenant hospedado do "Criar meu Play" ao app FREE com HTTPS; (2) roteiros replayáveis `.aioson/qa/walkthroughs/play-online-cloud/catalog-entitlement-states.json` e `.aioson/qa/walkthroughs/play-online-cloud/hosted-play-first-app.json` gravados via `aioson browser:run . --script=<roteiro> --url=<painel> --slug=play-online-cloud`; (3) regressão completa (`pnpm typecheck && pnpm build && pnpm test`, `npm test` no `aioson-com`) e medição do tempo "Criar meu Play" → primeiro app FREE com HTTPS (meta ≤ 10 min).
- Create/modify/reuse/retire: nenhum arquivo de produto novo; artefatos de execução: o contrato de harness e os dois roteiros acima (linhas `create` das CAPs `entitlement-download` e `hosting-provision` no Implementation Delta, fases `1, 5` e `4, 5`).
- Verification: `pnpm typecheck && pnpm build && pnpm test` (workspace inteiro) + `npm test` em `C:/dev/aioson-com` + `aioson harness:check . --slug=play-online-cloud` + os dois roteiros verdes na simulação.
- Done when: os `RG-*` passam no stack real; os roteiros passam; o tempo medido é registrado; nenhuma referência a código fora deste repositório e do `aioson-com`.

## Context contract

- Plan: .aioson/context/implementation-plan-play-online-cloud.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-online-cloud.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=.aioson/plans/play-online-cloud/harness-contract.json,.aioson/qa/walkthroughs/play-online-cloud/catalog-entitlement-states.json,.aioson/qa/walkthroughs/play-online-cloud/hosted-play-first-app.json --task="unit phase-5-backend-integration of play-online-cloud"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
