---
feature_slug: panel-login-config
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-09-07T03:59:32.075Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-09-07T03:59:32.075Z
---
## Why

_(preencher manualmente — PRD não encontrado ou sem seção de Vision/Problem)_

## What

_(preencher manualmente — PRD não encontrado ou sem seção de Escopo)_

## Code Map

```yaml
files: []
modules: []
patterns: []
```

## Rules & Design-Docs aplicáveis

_(vazio — populado a partir da Phase 2)_

## Agent Trail

_(vazio — populado a partir da Phase 2)_

<!-- sha256:bf26cef3db7854944fd46d4cd16976ac3730307c5746da44592054e5445d7000 -->
**2026-09-07T03:59:43.585Z** | @dev | _Agent Trail_

Phase 1 preflight: CAP-plc-configurable-base / AC-plc-01, AC-plc-02; write paths apps/panel/lib/auth-actions.ts + apps/panel/tests/lib/auth-actions.test.ts; focused check vitest; smoke: login real no dev-vps contra o mock.

<!-- sha256:e1f0f3ee39dc516390aa92367a080a8ad908e140a8efa1eeee886c74b4a93ab7 -->
**2026-09-07T03:59:55.479Z** | @dev | _Agent Trail_

Phase 1 done. CAP-plc-configurable-base, AC-plc-01 e AC-plc-02. aiosonClient() passa baseURL de AIOSON_COM_URL; sem a env cai em DEFAULT_BASE_URL, producao inalterada. Verificacao: vitest 436/436, tsc limpo, e o mutante (linha revertida) reprova BR-plc-01. Smoke no dev-vps: raiz manda ao /firstrun, credencial dono@simulacao.test troca no mock, claim e sessao criados, /apps abre, Sair volta ao /login, mesma credencial entra de novo em /apps. Walkthrough 21 de 21 PASS. Audit panel_first_run, panel_logout e panel_login success com actor local-778d4532ca32. Deviations: none.

<!-- sha256:c6288c5b951b70e94610cb91b55a8df73cd836af407d3fd1c989e9366e40d8f8 -->
**2026-09-07T04:00:17.750Z** | @dev | _Agent Trail_

Phase 2 preflight: CAP-plc-retire-dev-login, AC-plc-03 e AC-plc-04. Write paths do plano: apps/panel/app/dev-login/route.ts (retire), apps/panel/tests/lib/dev-login-gate.test.ts (retire), docker/dev-vps/simulate.sh, docker/dev-vps/README.md. Drift medido fora do plano, mesmo CAP: docker/dev-vps/walkthrough-flow-deck.json entra por /dev-login e quebraria; comentarios obsoletos em docker/dev-vps/marketplace/server.mjs e apps/panel/app/api/deliveries/route.ts. Focused check: vitest sem o gate, mais um teste novo que trava a ausencia da rota no padrao do next-config.test.ts (SF-10). Smoke: build de producao sincronizado e GET /dev-login devolvendo 404.

<!-- sha256:80c602f446a1f09f480d3ccaa3a9493ee7735ec3c536c7ef40c5683ec00532bf -->
**2026-09-07T04:15:35.025Z** | @dev | _Agent Trail_

Phase 2 done. CAP-plc-retire-dev-login, AC-plc-03 e AC-plc-04. Removidos apps/panel/app/dev-login/route.ts e o teste do gate; no lugar dele entrou apps/panel/tests/lib/dev-login-absent.test.ts, que trava a ausencia da rota e proibe qualquer caminho de sessao gateado por PANEL_DEV_LOGIN (padrao do next-config.test.ts, SF-10) e reprova com a rota replantada. simulate.sh deixou de gravar a chave e agora a remove de um .env antigo; README do dev-vps documenta a porta real, inclusive o reset de um claim antigo do dev-login. Verificacao: pnpm -r test verde (shared 20, panel 434, core 607) e pnpm -r typecheck limpo. Bundle de producao: /dev-login fora da tabela de rotas do next build, fora de app-paths-manifest.json e sem diretorio no standalone servido. Smoke: GET /dev-login devolve a pagina 404 do painel, sem redirect e sem sessao; vps-simulate rodou e reportou PANEL_DEV_LOGIN removido; a raiz continua levando ao login real. Deviations: none.

<!-- sha256:e7f9bef91c9b8731c104cef21cc60dd48a206f3150a0cde8d0754e3dd3d3d022 -->
**2026-09-07T04:15:44.153Z** | @dev | _Agent Trail_

Drift fora do plano, corrigido no mesmo CAP: remover a rota quebrava todos os roteiros de browser replayaveis que entravam por ela. Migrados 36 roteiros (docker/dev-vps/walkthrough-flow-deck.json, 5 de auth-servico-embarcado, 5 de painel-peles, 15 de painel-peles-qa, 2 de play-online-refoundation, 8 de project-deploy-channel) com a mesma transformacao: o goto /dev-login vira raiz mais formulario de login real com dono@simulacao.test, seguido de goto /apps, que vale tanto para FirstRun quanto para login recorrente. Formatacao original de cada arquivo preservada (cirurgia textual, nao redump). Decisao do dono nesta sessao. Os 36 nao foram reexecutados: pertencem a features fechadas e cada um exige estado proprio do ambiente. Tambem saiu o export PANEL_DEV_LOGIN=1 do boot-stack.sh e os comentarios obsoletos em marketplace/server.mjs e app/api/deliveries/route.ts.

<!-- sha256:488a16a798f06810bca30a4b906a394393074c4ede37b4ffe4d5b90d464cd0bc -->
**2026-09-07T04:30:54.311Z** | @qa | _Agent Trail_

QA verdict: PASS. CAP/AC 4/4 com evidencia propria: AC-plc-01 provado por mutante (revertida a linha baseURL, BR-plc-01 reprova; restaurada, 23/23 verde) medindo a URL que o cliente real bate; AC-plc-02 por roteiro proprio qa-porta-de-entrada (14/14, boundary POST /login 303) mais a impressao digital do emissor no install_audit_log (actor local-778d4532ca32 = local-+sha256(dono@simulacao.test)[0:12], que so o mock produz); AC-plc-03 pela ausencia no bundle de producao SERVIDO (zero ocorrencias de dev-login em .next/server, .next/static e nos dois route manifests) mais GET /dev-login 404 sem sessao (o /apps seguinte devolve ao /login); AC-plc-04 pelo README do dev-vps e pela raiz levando ao /login. Producao smoke: entry https://play.127-0-0-1.sslip.io/, trigger login real, boundary POST /login 303, state panel_login success persistido, visible /apps apos reload. Regressao: panel 434/434, typecheck limpo nos 4 projetos, rules:check RULES=OK (1 MED pre-existente em loginAction, 91 linhas no HEAD e agora). Migracao dos 36 roteiros: auditoria estrutural dos 39 e replay real de painel-peles-qa/qa-recon 10/10. Seguranca: SF-aioson-play-online-16 adjudicado fixed (reproducao reexecutada; PANEL_DEV_LOGIN sem leitor no bundle servido). Blockers: nenhum.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
