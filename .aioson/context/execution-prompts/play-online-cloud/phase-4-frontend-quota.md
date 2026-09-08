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

# Unit contract — play-online-cloud / phase-4-frontend-quota

- Feature: play-online-cloud
- Lane: frontend (write paths: apps/panel/**, tests: apps/panel/tests/**)
- Phase: 4-frontend-quota — wave 6 of 9
- Depends on: phase-2-backend-audit-sim (after its review), phase-2-backend-domains-health (after its review), phase-2-frontend-provision-health (after its review), phase-2-frontend-channels (after its review), phase-2-frontend-domains (after its review) — their files are done work you build on, never files you edit
- Scope: CAP-cloud-free-quota
- Capabilities: CAP-cloud-free-quota
- Acceptance criteria: AC-cloud-13
- Allowed files (create/modify ONLY these):
  - apps/panel/lib/free-app-quota.ts
  - apps/panel/tests/lib/free-app-quota.test.ts
  - apps/panel/lib/wizard-actions.ts
  - apps/panel/components/features/CatalogAppCard.tsx
  - apps/panel/app/(panel)/install/page.tsx
  - apps/panel/i18n/messages/pt-BR.json
  - apps/panel/i18n/messages/en.json
- Done when: `pnpm --filter @aioson-play-online/panel test` verde: quota via IF-cloud-07, negação antes de `installWizard.create`, auditoria `install_denied_quota`; AC-cloud-13 citado
- Verification:
  - pnpm --filter @aioson-play-online/panel test` (free-app-quota citando AC-cloud-13) + smoke num tenant hospedado com `PLAY_FREE_APP_QUOTA=1`: segundo app FREE negado antes do download com explicação; PAID com assinatura instala; nenhuma sessão de wizard criada (CAP-cloud-free-quota)

## Acceptance criteria (from the PRD)

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-cloud-13 | CAP-cloud-free-quota | Num Play hospedado, instalar app FREE além do limite da conta é negado antes de qualquer download, com explicação e saída (assinar um app PAID ou remover um FREE), sem estado parcial (RULE-cloud-10); apps PAID com assinatura não contam na quota | testes focados do pré-passo de instalação; smoke no painel real |

## Capability delivery (from the plan)

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-cloud-free-quota | 4 | apps/panel/lib/free-app-quota.ts, apps/panel/tests/lib/free-app-quota.test.ts, apps/panel/lib/wizard-actions.ts, apps/panel/components/features/CatalogAppCard.tsx, apps/panel/app/(panel)/install/page.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | pnpm --filter @aioson-play-online/panel test` (free-app-quota citando AC-cloud-13) + smoke num tenant hospedado com `PLAY_FREE_APP_QUOTA=1`: segundo app FREE negado antes do download com explicação; PAID com assinatura instala; nenhuma sessão de wizard criada |

## Implementation delta (from the plan)

| CAP | Action | Exact paths | Required change |
|---|---|---|---|
| CAP-cloud-free-quota | create | apps/panel/lib/free-app-quota.ts | resolveFreeAppQuota(env, installedFreeCount)` → `unlimited` \| `{ limit, used, allowed }`; `PLAY_FREE_APP_QUOTA` ausente = sem limite; apps PAID não contam |
| CAP-cloud-free-quota | create | apps/panel/tests/lib/free-app-quota.test.ts | Sem env, abaixo, no limite, acima, valor inválido |
| CAP-cloud-free-quota | modify | apps/panel/lib/wizard-actions.ts | Antes de `installWizard.create`, para app FREE conta `App.catalogPricing = 'free'` e aplica a quota; excedida devolve `quota_exceeded` com `limit`/`used` e audita `install_denied_quota`, sem criar sessão (RULE-cloud-10) |
| CAP-cloud-free-quota | modify | apps/panel/components/features/CatalogAppCard.tsx | Estado `quota_exceeded`: explica o limite e as saídas (assinar PAID ou remover FREE) |
| CAP-cloud-free-quota | modify | apps/panel/app/(panel)/install/page.tsx | Linha "N de M apps gratuitos" quando há quota |
| CAP-cloud-free-quota | modify | apps/panel/i18n/messages/pt-BR.json | Chaves da quota |
| CAP-cloud-free-quota | modify | apps/panel/i18n/messages/en.json | idem pt-BR |

## Plan section for this phase (from the plan)

## Phase 4 — "Criar meu Play": modo hospedagem mínimo num host

- CAP/AC: CAP-cloud-hosting-provision (AC-cloud-09, AC-cloud-10, AC-cloud-11, AC-cloud-15), CAP-cloud-operator-config (AC-cloud-12), CAP-cloud-free-quota (AC-cloud-13); RULE-cloud-05 a RULE-cloud-08, RULE-cloud-10, RULE-cloud-12, RULE-cloud-13; BR-cloud-11 a BR-cloud-17.
- User-visible outcome: na conta aioson.com, "Criar meu Play" mostra "provisionando" e depois "Abrir meu Play" em `https://<cliente>.play.aioson.com` (ou no domínio base de qualquer operador terceiro); o cliente entra com o mesmo login e encontra o painel v1 só com o Catálogo, instala um app FREE que responde em `https://<app>.<cliente>.<base>` com HTTPS da borda, e aponta um domínio próprio por CNAME que recebe certificado sob demanda; um segundo "Criar meu Play" leva ao Play existente; host desconhecido devolve "Play não encontrado"; o operador suspende (página de bloqueio com motivo, nos dois temas), retoma e remove pela CLI com confirmação digitada; com o modo hospedagem parado, painéis e apps seguem no ar e ao voltar o diretório reconcilia; instalar app FREE além da quota é negado antes de qualquer download com explicação.
- Implementation: (1) workspace `apps/hosting` (config Zod por operador, diretório Prisma de referências, provisionador com `RollbackStack`, rotas e páginas da borda, reconciliador, API Fastify com chave, CLI oclif); (2) `docker/hosting` (borda `caddy:2.7.6` com on-demand TLS via `ask`, `hosting-api` a partir da imagem da release, `hosting-db`); (3) `apps/core/src/index.ts` exporta o namespace `caddy`; (4) `aioson-com`: `HostedPlay`, `lib/hosted-plays.ts`, rota e botão "Criar meu Play"; (5) painel: `free-app-quota.ts` no pré-passo de `startCatalogInstall`, estado no card e indicador na página; (6) o provisionador injeta `PLAY_CHANNELS=catalog`, `PLAY_EDGE_TARGET`, `PLAY_FREE_APP_QUOTA`, `PLAY_PROVISION_TOKEN` e `PLAY_PROBE_TOKEN` — as capacidades das Fases 2 e 3 são o único contrato entre o modo hospedagem e a instância (RULE-cloud-03).
- Create/modify/reuse/retire: conforme as linhas Phase 4 do Implementation Delta e do Cross-repository delta; reuso: `DockerClient`, `RollbackStack`, `HttpCaddyAdminClient`, `buildDockerReverseProxyRoute`, `ensureDockerNetwork`, o marketplace simulado, `getRequestUser` e `lib/dev-auth.ts` como precedentes no `aioson-com`.
- Verification: `pnpm --filter @aioson-play-online/hosting test && pnpm --filter @aioson-play-online/panel test && pnpm typecheck && pnpm build` + `npm test` no `aioson-com` + smoke na simulação: `docker/hosting` com `.env` da edição oficial simulada apontando para o marketplace do `docker/dev-vps` e domínio base `*.127-0-0-1.sslip.io` — `play-hosting tenant-create --account-email` (e `POST /tenants` pelo dashboard simulado), login no painel do tenant, app FREE com HTTPS pela borda, CNAME de um segundo domínio de teste, host desconhecido, `docker stop hosting-api` com o app no ar, suspend durante uma instalação (espera), resume, remove com `--confirm`; segundo `.env` de operador com outro domínio base (AC-cloud-12); tenant com `PLAY_FREE_APP_QUOTA=1` negando o segundo FREE (AC-cloud-13).
- Done when: AC-cloud-09 a AC-cloud-13 e AC-cloud-15 observáveis na simulação pelo caminho normal; o diretório de tenants contém só referências; nenhuma tabela do painel ganhou coluna de tenant (RULE-cloud-05); suíte completa dos quatro workspaces verde.

## Context contract

- Plan: .aioson/context/implementation-plan-play-online-cloud.md — your phase section and table rows are embedded above; open the whole plan only for a cross-reference.
- PRD: .aioson/context/prd-play-online-cloud.md — the acceptance criteria of your capabilities are embedded above; open it only for a business rule they cite.
- Rules: run `aioson context:brief . --agent=dev --mode=executing --paths=apps/panel/lib/free-app-quota.ts,apps/panel/tests/lib/free-app-quota.test.ts,apps/panel/lib/wizard-actions.ts,apps/panel/components/features/CatalogAppCard.tsx,apps/panel/app/(panel)/install/page.tsx,apps/panel/i18n/messages/pt-BR.json,apps/panel/i18n/messages/en.json --task="unit phase-4-frontend-quota of play-online-cloud"` and load only what it selects (`must_load` is binding); never read `.aioson/rules/` wholesale.
- Everything else (other phases, other lanes, the briefing) is out of your context on purpose: what you need from another unit arrives as messages appended below, and what another unit needs from you goes into `messages[]` of your report.
