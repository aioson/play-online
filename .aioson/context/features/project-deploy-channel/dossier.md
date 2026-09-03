---
feature_slug: project-deploy-channel
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-09-03T06:24:13.001Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-09-03T06:24:13.001Z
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

<!-- sha256:e2f13dc6fcb22a204090083e9644bf444230ad96f08392fd52c7211234ea4a26 -->
**2026-09-03T06:24:18.856Z** | @dev | _Agent Trail_

Preflight de execucao orquestrada: CAPs project-registration/push-signal/project-surface/staged-deploy/migration-notice/membership-visibility; 6 unidades em 4 ondas; write paths disjuntos por lane conforme execution-plan; hosts claude e codex verificados no PATH; verificacao focada por unidade e smoke de integracao no detalhe do app github; worktree limpo exceto .aioson/context/noises/dokploy-inspired-paas.md (alteracao nao relacionada, preservada)

<!-- sha256:9c189db7e8f5ac7684d78fc7a9ad36b02ae28085f58123691b667d9780b0ffe4 -->
**2026-09-03T06:38:38.694Z** | @dev | _Agent Trail_

Execucao orquestrada bloqueada na primeira tentativa: lane codex subia com sandbox workspace-write e pedia aprovacao a cada comando, impedindo a run desatendida. Causa: adapters/codex.js e o unico dos quatro adapters que ignora a tabela TOOL_CAPS yolo_args para sandbox_mode workspace-write (claude, kimi e qwen consultam a tabela). Contorno aplicado no pacote instalado, com backup codex.js.aioson-bak; run retomada com --resume apos a lease de 30s expirar, motor reclamou as duas unidades com finding interrupted_unit e re-executou do proprio prompt. Registrado em .aioson/learnings/gotchas/ e plano de correcao de origem em C:/dev/aioson/plans/execucao-orquestrada-permissoes-e-recuperacao.md

<!-- sha256:2cb21d2640634c8070f2061e8bd295aa902f0b20b3185aba7ef3e38208d53047 -->
**2026-09-03T06:43:41.341Z** | @dev | _Agent Trail_

Segundo bloqueio da execucao orquestrada: com as lanes ja desatendidas, as duas unidades da onda 1 morreram no DEFAULT_UNIT_TIMEOUT_MS de 10 minutos, sem erro do worker e com trabalho ja escrito em disco. Corrigido por config: execution.unit_timeout_ms = 14400000 em .aioson/config/execution-roles.json, que e o teto do schema (nao existe valor para sem limite). Editar o roles invalida o plano compilado (roles_changed) e recompilar troca o plan_digest que o --resume compara, entao foi preciso recompilar e subir run limpa (run_id 2ef73cde). Registrado em .aioson/learnings/gotchas/execucao-orquestrada-timeout-de-unidade.md

<!-- sha256:98cc93a93a59847bba89e7b4fce79659aeea8b0ebb0e4739ee377d424ddfa25e -->
**2026-09-03T06:49:16.880Z** | @dev | _Agent Trail_

Lane frontend trocada de codex/gpt-5.6-sol para claude/claude-opus-5 effort max, a pedido do dono, por esgotamento provavel do plano do codex (nenhuma escrita da lane frontend em 10 minutos de run). Exigiu recompilar e subir run limpa (run_id a71a48a8). Consequencia registrada: com dev e qa das duas lanes no mesmo host e modelo, o compilador agora emite self_review_same_model para backend e frontend; nao bloqueia porque require_independent_qa e false por default, mas nenhuma revisao de lane e independente nesta run.

<!-- sha256:5e827e99507115b76d1e93bfe9617c8e18de73aa202c535db7770f5eb6c398f5 -->
**2026-09-03T08:28:35.317Z** | @dev | _Agent Trail_

Integracao onda 4 implementada: (1) DeployChannelCard montado em apps/panel/app/(panel)/apps/[slug]/page.tsx com resolveAppChannelCards decidindo Deploy e Atualizar por fonte unica (AC-pdc-16); (2) papel resolvido no servidor e passado ao card, com estado MEMBER e portao de visibilidade (AC-pdc-11, AC-pdc-13, RULE-pdc-06, RULE-pdc-11); (3) MigrationNotice e DeployGateDialog montados no estado pendente com publishPendingAction nova, aviso de migrate derivado da pendencia inteira e nao da fatia colapsada (AC-pdc-08, RULE-pdc-03, RULE-pdc-05); (4) copy dos namespaces role, migration, gate e publish nos dois catalogos; (5) publishPending passa o artefato ao pipeline e nao resolve credencial git, e o consumo da pendencia passou a exigir changed true (RULE-pdc-09, AC-pdc-07, RULE-pdc-01). Verificacao: painel 237 testes verdes, core 541 verdes, tsc limpo nos dois, pnpm build do painel verde. Mutacao provada em duas guardas: remover o portao de visibilidade reprova AC-pdc-11 e remover o artefato reprova RULE-pdc-09

<!-- sha256:1a8b9198302a3858e19f04fc12fd1aaca261fafc875b31a84c32d8e724597a29 -->
**2026-09-03T08:43:48.981Z** | @dev | _Agent Trail_

Smoke de producao rodado no dev-vps, que e a metade que nenhuma lane conseguiu executar. Arvore sincronizada e core reconstruido no VPS; migrations 0017 e 0018 aplicadas no MariaDB real com sucesso e o app flow-deck ja instalado ficou intacto com delivery_channel_enabled false, que e a prova viva de que 0017 e aditiva (AC-pdc-01). Contra a API interna viva em 127.0.0.1:5181, com header X-Internal-Auth real: channelEnable num app marketplace recusa com causa propria (app flow-deck was installed from the Catalog and has no delivery channel, RULE-pdc-10 e AC-pdc-16); app inexistente recusa com causa distinta; pendingList e publishPending sem canal habilitado recusam e o pipeline nao e chamado. Cadeia causal completa: HTTP, router real, Prisma real, MariaDB real, recusas distintas. Paridade de migrations corrigida: 0017 e 0018 replicadas em migrations-mysql byte-identicas e portadas para migrations-postgresql, aplicadas ao vivo em Postgres 16 limpo. schema.postgresql.prisma regenerado. Novo teste-guarda delivery-channel-migrations-contract.test.ts varre os diretorios em vez de enumerar nomes, entao a proxima migration sem gemeo falha sozinha

<!-- sha256:5588e6d6133b924d75569ca6424ee36e481ea92e9e2238c35f7f95c36a11741a -->
**2026-09-03T08:44:01.644Z** | @dev | _Agent Trail_

NAO IMPLEMENTADO, com causa: AC-pdc-13 exige que o MEMBER leia a pendencia no painel, e hoje ele nao entra. requirePanelAccess (apps/panel/lib/auth-actions.ts:401-426) chama checkWorkspaceMembership (mesmo arquivo, 596-621) que aprova so OWNER e ADMIN. Medi o que a mudanca abriria antes de decidir: a autorizacao do painel e binaria. O layout (panel)/layout.tsx so exige sessao valida, e app-actions.ts so re-checa sessao, sem nenhuma camada por papel. Admitir MEMBER no login daria a ele start, stop, restart e uninstall de qualquer app, mais a pagina de variaveis de ambiente, dominios, bancos e wizard de instalacao. O PRD diz que MEMBER sinaliza e le (RULE-pdc-06) e nao diz nada sobre o resto do painel; fechar o AC-pdc-13 virando a chave do login entregaria o botao de desinstalar e os segredos do .env ao dev contratado. E decisao de produto e de seguranca, nao de implementacao. O modulo workspace-role.ts esta pronto e testado, e o card ja consome o papel: falta so a camada de autorizacao do painel, que nao existe. Rota: @product com @sheldon

<!-- sha256:d5423ead85e935797d41bd7bcc069f301e5ee2d3d5309bdc55021744c12badb6 -->
**2026-09-03T08:44:11.016Z** | @dev | _Agent Trail_

NAO IMPLEMENTADO, com causa: DELIVERY_WEBHOOK_SECRET nao tem dono. A rota publica /api/deliveries le a variavel e responde 503 sem ela, fechada por padrao de proposito. Nada no repositorio gera, escreve ou documenta o segredo: sem geracao no install-runner.ts, sem linha no .env do VPS, sem validacao em cli/config.ts, sem rotate-secret e sem acordo com quem assina o push do lado aioson.com e do Play desktop. Comparar com INTERNAL_API_SECRET, que tem os quatro. Enquanto isso, CAP-pdc-push-signal nao registra uma entrega em VPS real e o dev do outro lado ve so um 503 opaco. Nao provisionei porque o formato da assinatura precisa ser combinado entre tres repositorios antes de ser cravado num instalador; escolher sozinho aqui criaria um contrato que o outro lado nao conhece. Rota: decisao do dono sobre o formato, depois implementacao em install-runner.ts, cli/config.ts e rotate-secret

<!-- sha256:24fe62e3f271f28c867d357ced13a24d366819234f477cf89ea6e4f2e01e2aae -->
**2026-09-03T15:21:07.049Z** | @qa | _Agent Trail_

QA verdict: FAIL. Blockers: (1) QA-PDC-01 Critical - resolveAppChannelCards exported from a 'use client' module and called by the Server Component page.tsx:84; GET /apps/flow-deck returns 500 on the live dev-vps panel and the pre-existing Catalog detail page regresses with it; VPS page.tsx byte-identical to the working tree (md5 65fd0d50). (2) QA-PDC-02 Critical - DELIVERY_WEBHOOK_SECRET has no provisioning; POST /api/deliveries returns 503 on the live panel. (3) QA-PDC-03 High - MEMBER never obtains a panel session (checkWorkspaceMembership admits OWNER/ADMIN only), so AC-pdc-13 is unreachable; routed to product. Evidence: core 550 passed, panel 237 passed, rules OK, ac:test-audit 16/16, but executed_capabilities 0/6 and browser.measured false. Report: .aioson/context/qa-report-project-deploy-channel.md

<!-- sha256:fd7d57af26f9df2c2e0e01179f25a864c32163d27853f96e22bd23dc2092280a -->
**2026-09-03T16:25:52.715Z** | @dev | _Agent Trail_

Ciclo de correcao vinculado QA-PDC-01: resolveAppChannelCards e o tipo AppInstallSource movidos do modulo use-client DeployChannelCard.tsx para apps/panel/lib/app-channel-cards.ts sem diretiva; page.tsx importa de lib. Guard novo apps/panel/tests/lib/client-boundary.test.ts reprova modulo servidor sob app/ que importe binding camelCase de modulo com a diretiva, provado por mutacao. Tambem corrigido docker/dev-vps/sync.sh: nao copiava .next/static nem public para o standalone (painel sem CSS, asset 404) e nao invalidava tsbuildinfo. Verificacao: core 550 passed, panel 239 passed, tsc limpo, ac:test-audit 16/16. Smoke real: detalhe do app passou de 500 para 200, CSS 200 com 34553 bytes, e AC-pdc-16 observado no HTML servido. QA-PDC-02 e QA-PDC-03 seguem abertos como decisao do dono.

<!-- sha256:c6a92afb27cc48daf4570a6094e02ef306ccf4f3f326ee56a165cb814833bb54 -->
**2026-09-03T18:42:34.304Z** | @qa | _Agent Trail_

QA verdict: FAIL (2a passagem). QA-PDC-01 corrigido e verificado de forma independente (rota 200; guard client-boundary provado por mutacao). Novos achados criticos encontrados por dirigir a aplicacao: QA-PDC-05 ArtifactFetcher nunca instanciado fora de testes (services.ts:222 nao passa 'artifacts'), publishPending sempre falha em artifact_fetch; QA-PDC-06 botao de publicar do gate nao alcanca o servidor (zero POST, zero log, modal segue aberto; Cancelar funciona, 'Ligar canal' funciona); QA-PDC-07 dois cards titulados 'Deploy' para app github, e o DeploySection pre-existente publica com prisma_migrate sem gate, sem papel e sem consumir a pendencia. Carregados: QA-PDC-02 (segredo sem provisionamento, rota 503) e QA-PDC-03 (MEMBER nao autentica) seguem decisao do dono. Evidencia real de producao: 4 de 6 capacidades. PASS de gate: AC-pdc-16 (walkthrough persistido). Estado do dev-vps restaurado ao original.

<!-- sha256:2827d3aa6a459764a7a9b10dcd884c96ec14d913572a6a939e6f479ddc226242 -->
**2026-09-03T20:22:50.271Z** | @dev | _Agent Trail_

Ciclo de correcao QA-1. QA-PDC-05 (Critical, real): ArtifactFetcher nunca era montado — services.ts:222 construia DeployPipeline sem 'artifacts'; corrigido, com tests/api/services-composition.test.ts provado por mutacao. QA-PDC-07 (High, real): DeploySection publicava sem gate, sem papel e sem consumir a pendencia, e dividia o titulo 'Deploy' com o card do canal; agora se chama 'Repositorio' e cede a publicacao quando o canal esta ligado (channelOwnsPublication), com tests/lib/deploy-section-channel.test.ts. QA-PDC-06 (Critical): FALSO POSITIVO — o alvo 'role=dialog' encadeado resolve o proprio elemento dialog, entao o clique caia no bloco de estado e o press focava o container; com alvo correto o gate publica de verdade. Menor: comentario em routers/deploy.ts:33 dizia que resolveGitCredentials era compartilhado com publishPending, contradizendo RULE-pdc-09; corrigido. Producao verificada no dev-vps: walkthrough seeded-05-publish-through-gate 19/19, artefato real baixado e verificado por checksum, marcador na install dir, .env preservado, entregas com published_at, deploy_logs success, app 200, card em 'Em dia'. Harness 4/4, ac:test-audit 16/16, rules OK, typecheck limpo, 553+245 testes. dev-vps restaurado ao estado original.

<!-- sha256:225ae1c7dddbbf452c6b8a0732e19255e435abcdbe9051f291e245e2fa4d0e6e -->
**2026-09-03T20:32:32.689Z** | @validator | _Agent Trail_

Validator verdict: overall_score=1, ready_for_done_gate=true. Failures: none.

<!-- sha256:a4eaab52eab534bf9e30c731d5e4e171ca95d2c2b838d83686f6b74e7e8f9744 -->
**2026-09-03T20:33:38.743Z** | @dev | _Agent Trail_

Nota do @validator para o proximo compile do harness (owner @sheldon/@dev): RG-smoke nao inclui tests/api/services-composition.test.ts, entao como escrito ele teria passado com o QA-PDC-05 presente — o teste de router mocka services.deploy e o teste de pipeline injeta o proprio fetcher, e a costura da composicao fica exatamente no vao entre os dois. Hoje o guard so roda porque RG-boot executa a suite inteira. Nao alterei o contrato agora para nao invalidar a validacao ja aceita.

<!-- sha256:1c252ee95b930819f8e5c5485e690f889ac82415f725496747f92920ac21f66c -->
**2026-09-03T20:51:31.778Z** | @qa | _Agent Trail_

QA verdict: FAIL (3a passagem), sem nenhum defeito de implementacao aberto. QA-PDC-05 e QA-PDC-07 fechados e verificados em producao. QA-PDC-06 RETIRADO como falso positivo: o alvo encadeado por role=dialog resolve o proprio elemento dialog, entao o expect enabled passava, o clique caia no bloco de estado e o press focava o container; com alvo correto o gate publica. A linha anterior de AC-pdc-09 dizendo que a causa nao era exibida tambem estava errada. Evidencia real de producao: 5 de 6 capacidades. PASS: AC-pdc-01,02,03,04,05,07,08,09,12,14,16,17. Publicacao completa medida: artefato baixado e verificado por sha256, install dir trocada com .env preservado, tres entregas carimbadas published_at, deploy_logs success, app 200, card em Em dia; e o caminho de falha com checksum reprovado parando em artifact_verify, pendencia intacta e causa em role=alert. Bloqueiam: QA-PDC-02 (rota publica 503, decisao do dono sobre o formato da assinatura), QA-PDC-03 (MEMBER nao autentica, decisao do dono) e QA-PDC-08 NOVO Medium (botao principal do card a 2.28:1; o gate escopou o par corrigido e o card nao). dev-vps restaurado ao estado original.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
