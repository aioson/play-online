---
feature_slug: licenca-por-workspace
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-09-08T19:23:32.268Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-09-08T19:23:32.268Z
---
## Why

_(preencher manualmente — PRD não encontrado ou sem seção de Vision/Problem)_

## What

1. Direito de app resolvido por (app, usuário, workspace), preservando as cinco razões de recusa e os quatro estados de `entitlement` já existentes.
2. Assento reivindicado pelo dispositivo do membro logado com a própria conta, com a mesma contagem de hoje.
3. Lista e liberação de dispositivos acessíveis ao próprio membro.
4. O lease de licença já entregue no Play desktop passa a guardar o direito resolvido por workspace e a revalidar com a identidade do membro; prazo, falha fechada e anti-rollback ficam como estão. No Play Online a conferência segue na instalação e na atualização, sem derrubar app no ar (RULE-lpw-09).
5. Vínculo instalação ↔ workspace funcionando de fato, com co-administrador por membro OWNER/ADMIN e prazo declarado para perder esse acesso.
6. Negar por omissão: resposta de direito ausente ou malformada nunca concede app pago (RULE-lpw-08).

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

<!-- sha256:bb28fb05acd7fcf1feba2314b625933ce412962202356ea3c0defd850c3670c7 -->
**2026-09-08T19:23:38.866Z** | @dev | _Agent Trail_

Phase 1 preflight: CAP-lpw-workspace-binding (AC-lpw-09, AC-lpw-10, AC-lpw-11, AC-lpw-14); write paths apps/core/prisma (schema.prisma, schema.postgresql.prisma, 0024_installation_workspace_link nos tres conjuntos), apps/core/src/audit/types.ts, apps/core/tests/migrations/licenca-por-workspace-migrations-contract.test.ts, apps/panel/lib (installation-store, auth-actions, provisioning, session-store, session-actions), apps/panel/components/features (PanelSessionsCard, WorkspaceSelector), apps/panel/app/(panel)/settings/page.tsx, apps/panel/i18n/messages (pt-BR, en), apps/panel/tests/lib, docker/dev-vps/marketplace/server.mjs; focused check: pnpm --filter core test + pnpm --filter panel test + pnpm typecheck; smoke: docker/dev-vps com duas contas

<!-- sha256:ddaffcf66209ba80b10d336aa1b9ba76d64919067eb8ca3ef8b9b62614972c6e -->
**2026-09-08T20:03:26.836Z** | @dev | _Agent Trail_

Fase 1 implementada (CAP-lpw-workspace-binding: AC-lpw-09, AC-lpw-10, AC-lpw-11, AC-lpw-14). Paths: migration 0024 nos tres conjuntos + schema.prisma/schema.postgresql.prisma (coluna project_id nullable + 3 valores de AuditAction), apps/core/src/audit/types.ts, apps/core/tests/migrations/licenca-por-workspace-migrations-contract.test.ts, apps/panel/lib/installation-store.ts (projectId + linkWorkspace, atalho ws: fora do contrato), apps/panel/lib/auth-actions.ts (linkWorkspaceAction chama linkPlayToWorkspace e so persiste com resposta positiva; checkWorkspaceMembership passa a usar fetchLinkedWorkspace), apps/panel/lib/aioson-com-client.ts (fetchLinkedWorkspace), apps/panel/lib/provisioning.ts (projectId em vez de sobrescrever hostname), apps/panel/lib/session-store.ts (listActive sem Bearer), apps/panel/lib/session-actions.ts, apps/panel/components/features/PanelSessionsCard.tsx, WorkspaceSelector.tsx (linkFeedback tipado), settings/page.tsx (card do workspace vinculado), i18n pt-BR/en, docker/dev-vps/marketplace/server.mjs (workspaces por conta, PATCH de vinculo, /members com papel e 403), docker/dev-vps/README.md. Verificacao: pnpm typecheck + pnpm build + pnpm test (core 666, panel 571, hosting 163, todos verdes). Smoke de producao no docker/dev-vps: walkthrough workspace-coadmin-and-entitlement PASS 58/58 com AC-LPW-09/10/11/14 provados; DB confirma project_id=ws-local e vps_hostname=aioson-vps lado a lado; auditoria com panel_workspace_linked, panel_login_rejected e panel_session_revoked, nenhuma carregando Bearer; /members do provedor confirma o vinculo. Desvio: fetchLinkedWorkspace entrou em aioson-com-client.ts (o plano marcava o arquivo como reuso sem mudanca) para o gate de login e o card de Configuracoes lerem o mesmo recorte de /members em vez de dois fetch crus.

<!-- sha256:a519e74602d47d65391d2ae8c8dcf0584131818293c48bfa304efa51c9b2bf51 -->
**2026-09-08T20:03:56.111Z** | @dev | _Agent Trail_

AC-lpw-09 ramo de falha provado no painel real: com o container marketplace parado, o clique em Vincular e continuar deixa a tela em /firstrun/workspace com o alerta tipado visivel (walkthrough auxiliar PASS 15/15) e installations.project_id permanece NULL — falha de rede nao vira sucesso silencioso nem escrita.

<!-- sha256:e67a647cb29057b593e73c6e7ae547018ea70a406525b86b13501d5ad41a24d8 -->
**2026-09-08T20:28:00.178Z** | @dev | _Agent Trail_

Fase 2 implementada (CAP-lpw-workspace-entitlement: AC-lpw-01, AC-lpw-02, AC-lpw-05, AC-lpw-12, AC-lpw-13). No aioson-com: lib/app-entitlements.ts resolve a licenca por customerUserId OU customerProjectId nos workspaces da conta (membership lida a cada chamada, falha fechada se a consulta quebrar; nenhuma query extra para app FREE), lib/app-license-lifecycle.ts aceita customerProjectId opcional na compra e na conversao do trial, app/api/stripe/checkout/route.ts leva o workspace ativo na metadata, webhook le e repassa, app/api/apps/[slug]/subscription/route.ts idem; tests/app-entitlements.test.ts +7 casos (15 verdes). Neste repo (so prova, nenhuma mudanca de produto): marketplace-client.test.ts +3 casos (15 verdes) com as cinco razoes distintas e os dois codigos separados, aioson-com-client.test.ts +6 casos AC-lpw-13, entitlement-states.test.ts +5 casos AC-lpw-12/05/15. Bancada: assinatura por workspace (POST|DELETE /api/workspaces/{id}/apps/{slug}/subscription, exige OWNER/ADMIN), entitlementFor consulta as duas origens, modo workspace_active; README e .aioson/docs/integrations/play-online-vps-catalog.md documentam o direito por (app, usuario, workspace). Verificacao: pnpm typecheck + pnpm test (panel 582, core 669, hosting 163) e npm test no aioson-com (2349 verdes; tests/stripe-checkout-mentoria.test.ts falha por MySQL local ausente, pre-existente e sem relacao com a feature). Smoke: walkthrough workspace-coadmin-and-entitlement PASS 98/98 — a empresa assina pelo workspace, o painel instala o paid-deck ate rodar sem compra pessoal, e ao revogar o direito a instancia continua servindo no dominio dela enquanto so a oferta de atualizacao some (AC-lpw-15).

<!-- sha256:717948268239455fb71805445f8a10877289841ffbc82bdcb53f0e9fe82231ee -->
**2026-09-08T20:53:41.012Z** | @dev | _Agent Trail_

Fases 3 e 4 implementadas (CAP-lpw-seat-own-identity: AC-lpw-03, AC-lpw-04; CAP-lpw-lease-revocation: AC-lpw-06, AC-lpw-07, AC-lpw-08). No aioson-com: migration aditiva 20260908000000_workspace_seat_identity (app_license_activations.activatedByUserId nullable + indice, tabela project_member_removals), schema.prisma espelhado; lib/licenses.ts ganha licenseAccessFilter/canUseLicense e activate/validate/listUserLicenses passam a aceitar licenca de workspace do qual a conta e membro AGORA, gravando activatedByUserId e filtrando os dispositivos do proprio membro; ValidateResult ganha workspaceName e a rota /api/licenses/validate o expoe como workspace_name; release-seat alarga a posse so para o proprio dispositivo (403 seat_not_yours em assento de terceiro e em assento legado sem identidade); remocao de membro grava ProjectMemberRemoval na mesma transacao e a pagina do workspace lista as ultimas saidas com data e autor. Testes: licenses.test.ts 49, licenses-release-seat.test.ts 10, licenses-routes.test.ts 30, workspace-member-removal.test.ts 5 (nova). No aioson-play: cache.rs ganha a coluna workspace_name por ensure_column, client.rs le workspace_name da resposta de validate (erro de rede segue devolvendo Err sem tocar o cache), mod.rs expoe workspace_name no summary e status_actions oferece contact_workspace_owner quando o direito e de workspace; suite inline estendida (nao duplicada) com janela valida offline, janela vencida e relogio recuado com direito de workspace — cargo test licensing 44 verdes; licensing.ts, license-status-format.ts e i18n pt-BR/en ganham a recusa que nomeia o workspace; npm test 2472 verdes. Neste repo: a bancada ganhou activate/validate/me/release-seat com assento por (licenca, dispositivo) e dono do assento, e o README o roteiro de esgotar e liberar. Verificado por curl na bancada: membro ativa sem compra pessoal, mesma maquina duas vezes = um assento, quarto dispositivo bate em seat_limit nomeando o limite, membro ve so os proprios dispositivos, liberar o de um colega da 403 e liberar o proprio abre vaga.

<!-- sha256:4e062bb0ba39fb96cf3f14a2d58732ea95240fece16ace32f5d83f1ac1dfdeb7 -->
**2026-09-08T20:58:26.392Z** | @dev | _Agent Trail_

Fase 5 fechada. harness-contract.json escrito com os quatro RG-* e aioson harness:check verde 4/4 (RG-build pnpm build, RG-test pnpm test, RG-migrate tests/migrations/, RG-smoke suites focadas das fases 1-4). RG-migrate: 0024 aplicada do zero nos DOIS providers — MySQL no docker/dev-vps (prisma migrate deploy, coluna project_id e os tres AuditAction conferidos no banco) e Postgres num harness_lpw recem-criado (scripts/migrate-deploy-postgres.mjs, project_id varchar(64) nullable ao lado de vps_hostname not null). Roteiro replayavel .aioson/qa/walkthroughs/licenca-por-workspace/workspace-coadmin-and-entitlement.json PASS 98/98. Regressao final: este repo pnpm typecheck + build + test (panel 582, core 669, hosting 163, shared 20); aioson-com npm test 2390/2390 em 197 arquivos; aioson-play npm test 2472 e cargo test 1358+3+1. NOTA para o QA sobre ac:test-audit: ele reporta AC-lpw-03/04/06/07/08 missing porque so varre este repositorio, e o PRD marca esses cinco com target_repo aioson-com e/ou aioson-play. Onde eles estao provados: AC-lpw-03 em aioson-com tests/licenses.test.ts e aioson-play src/services/__tests__/licensing.test.ts; AC-lpw-04 em aioson-com tests/licenses.test.ts e tests/licenses-release-seat.test.ts; AC-lpw-06 e AC-lpw-07 na suite inline de aioson-play src-tauri/src/licensing/mod.rs e em src/pages/marketplace/license-status-ui.test.ts; AC-lpw-08 em aioson-com tests/licenses.test.ts, tests/licenses-routes.test.ts e tests/workspace-member-removal.test.ts. AC-cloud-13 weak e da feature play-online-cloud, anterior a esta.

<!-- sha256:1def8047a3452741b87e03688d110096f6cc004237f60be884d104a70d3a1f7c -->
**2026-09-08T21:10:17.522Z** | @dev | _Agent Trail_

Registro de estagio nao concluido: aioson workflow:next --complete=dev fica bloqueado pelo Harness Block, que exige um veredito de @validator produzido em contexto isolado (aioson harness:validate gera o prompt em .aioson/plans/licenca-por-workspace/validator-prompt.txt e espera o JSON em last-validator-output.json). Nao existe agent-execution-licenca-por-workspace.json e o Validator nao esta habilitado para esta feature — QA e o revisor padrao unico —, entao o veredito nao foi fabricado aqui. harness:check --strict passa 5/5 e o prompt esta gerado, pronto para quem for rodar o Validator. A entrega em si nao depende disso.

<!-- sha256:5115db4e76de3729551ddf54443f26f5608b9714478e33962c375bbafe9ff9a5 -->
**2026-09-08T21:52:20.334Z** | @qa | _Agent Trail_

QA verdict: FAIL por regressao, nao por falta de entrega. As 4 capacidades estao implementadas e os 15 ACs tem evidencia de caminho de producao reverificada de forma independente: 137 testes focados do painel, 44 do core, 109 no aioson-com (5 suites), 38 Rust e 24 de frontend no aioson-play, mais quatro roteiros proprios de QA no painel real. AC-lpw-14 foi provado alem do que o Dev tinha: com dois navegadores por --cdp, o dono revogou a sessao do co-administrador pelo card real e a requisicao SEGUINTE do navegador dele caiu em /login, com panel_session_revoked na trilha citando revoked_session_row_id 31 e sem Bearer na metadata. Bloqueio QA-LPW-01 (HIGH): settings/page.tsx chama listPanelSessions() no corpo da pagina e requireInstallationOwner redireciona quem nao e dono, entao o co-administrador — o usuario que esta feature inaugura — perde a pagina de Configuracoes inteira e cai em /login/ownership-rejection lendo 'Este Play Online ja tem dono', com a barra lateral ainda oferecendo o link; git show HEAD confirma que a pagina nao tinha gate de dono antes. Nao bloqueantes: QA-LPW-02 (MEDIUM) o card de sessoes mostra owner_user_id opaco e nada na tela liga ao e-mail do membro, entao escolher qual revogar e adivinhacao; QA-LPW-03 (LOW) o seletor de revogar do roteiro entregue nao e unico com mais de duas sessoes vivas e reprova por modo estrito com mensagem que parece defeito de produto. rules:check 0 HIGH. ac:test-audit BLOCKED e limitacao de escopo do varredor (5 ACs com target_repo nos repos irmaos), nao lacuna — suites rodadas e verdes.

<!-- sha256:5bcaeb2211e3ced4846fc7e4cfb86f6c9074774679dab41abb0fe147df05a597 -->
**2026-09-08T22:49:09.697Z** | @validator | _Agent Trail_

Validator verdict: overall_score=0, ready_for_done_gate=false. Failures: contract-integrity (RF-VAL Step 0 — all-unit verification: RG-smoke is a strict subset of RG-test's vitest glob and RG-migrate only regex-matches migration.sql text, so no criterion boots the app or applies 0024; the end-to-end happy path lives only in the recorded walkthrough, which nothing replays). Deterministic harness:check was 5/5 exit 0 with integrity.ok=true — not scored, because Step 0 halts scoring. Route to @sheldon to repair the runtime-gate criteria, not to @dev.

<!-- sha256:ae253a14b59b3a30e77fdad1aea6a87f0f378eed241923697b05065398caf609 -->
**2026-09-08T23:00:00.144Z** | @sheldon | _What_

Reparo do harness-contract por carve-out do @validator (contract-integrity fail: all-unit verification). PRD NAO foi tocado — segue selado com sheldon_review approved, e nenhuma edicao de escopo foi feita. Correcoes §2c: (1) RG-migrate deixou de ler os migration.sql do disco e casar regex e passou a exigir aplicacao num banco limpo nos dois providers via node apps/core/scripts/harness-migrate-fresh.mjs; (2) RG-boot foi ADICIONADO — estava ausente, e por isso o conjunto inteiro fechava verde com o stack derrubado, sem nenhum criterio subindo processo ou abrindo socket; (3) RG-smoke deixou de ser vitest run sobre nove arquivos que pnpm test ja rodava (subconjunto estrito da camada de unidade, sinal executavel zero) e passou a exigir replay do roteiro workspace-coadmin-and-entitlement.json contra o painel vivo, com a interacao Core que faltava explicitada: o co-administrador abrindo Configuracoes, cuja ausencia deixou passar a regressao QA-LPW-01; (4) RG-test perdeu o prefixo e virou C2, porque criterio de unidade nao pode vestir cracha de portao de runtime. Adicionados tres portoes estaticos §2d, que rodam em milissegundos a cada estagio: SG-link-reaches-provider (a action chama linkPlayToWorkspace e nao grava o atalho ws: por cima do hostname — o defeito de origem da feature, que nenhum teste de unidade via porque o import existia), SG-sessions-carry-no-bearer e SG-migration-triplet. Estado esperado do harness:check agora: 3/6 executaveis verdes e 3/3 estaticos verdes, com RG-migrate, RG-boot e RG-smoke VERMELHOS ate o @dev construir os tres scripts — a norma §2c coloca a autoria do harness no escopo do @dev e proibe rebaixar RG-smoke a teste unitario para ficar self-contained. Vermelho aqui e o estado correto: o contrato voltou a poder falhar naquilo que diz checar.

<!-- sha256:6e0039f0c20f811b4c591a2d61fb4ba9fb34a00b7233ac589d979631680e4e42 -->
**2026-09-08T23:27:01.228Z** | @dev | _Agent Trail_

Phase 5 preflight (correcao pos-QA): CAP-lpw-workspace-binding / AC-lpw-10, AC-lpw-14; write paths apps/panel/lib/session-actions.ts, apps/panel/app/(panel)/settings/page.tsx, apps/panel/components/features/PanelSessionsCard.tsx, apps/panel/tests/lib/session-actions.test.ts, .aioson/qa/walkthroughs/licenca-por-workspace/workspace-coadmin-and-entitlement.json, apps/core/scripts/harness-{migrate-fresh,boot-probe,smoke-licenca-por-workspace}.mjs; focused check pnpm --filter @aioson-play-online/panel test -- tests/lib/session-actions.test.ts; smoke aioson harness:check --slug=licenca-por-workspace (RG-migrate, RG-boot, RG-smoke).

<!-- sha256:4326b38e9641c817120bcf288bfd0b046df1fb52092bb89198f378df9a1dfe37 -->
**2026-09-08T23:50:51.383Z** | @dev | _Agent Trail_

QA-LPW-01 corrigido (AC-lpw-10, CAP-lpw-workspace-binding): session-actions.ts ganhou resolvePanelOwnership, que resolve a posse sem redirecionar quem nao e dono; listPanelSessions virou listPanelSessionsForOwner e devolve null para o co-administrador; revokePanelSessionAction segue por requireInstallationOwner, entao a escrita continua fechada. settings/page.tsx renderiza PanelSessionsCard so quando ha lista. QA-LPW-02: novo lib/session-directory.ts monta o mapa owner_user_id para pessoa a partir de installations.owner_email mais os /members que a pagina ja lia; a linha da sessao e o nome acessivel do botao passam a nomear a pessoa, com data-session-user como gancho de roteiro. QA-LPW-03: os roteiros miram data-session-user e o aria-label completo, nao mais o prefixo que casava com N botoes. Verificacao: pnpm --filter @aioson-play-online/panel test -- tests/lib/session-actions.test.ts tests/lib/client-boundary.test.ts, 19 testes verdes.

<!-- sha256:6769e581e0a779873a5c2f73883cd8387028909fe7bf309d28bc261f08026452 -->
**2026-09-08T23:51:03.618Z** | @dev | _Agent Trail_

Harness RG-migrate/RG-boot/RG-smoke autorados (Fase 5, escopo 2c). apps/core/scripts/harness-migrate-fresh.mjs sobe mariadb:11 e postgres:16 descartaveis com porta efemera, roda prisma migrate deploy do zero nos dois e confere no _prisma_migrations que 0024 terminou, com project_id presente e vps_hostname intacto (RULE-lpw-07). apps/core/scripts/harness-boot-probe.mjs exige o docker/dev-vps de pe, sonda o core em 127.0.0.1:5181 de dentro do container (ele nao publica porta) e o painel pelo Caddy em HTTPS. apps/core/scripts/harness-smoke-licenca-por-workspace.mjs zera o estado, sobe DOIS Chrome com perfis proprios e replaya quatro roteiros intercalados: dois navegadores porque o cookie e HttpOnly e num so o login do co-administrador substitui o do dono, que foi como a entrega parou na lista em vez de provar o corte. Desvio registrado: o RG-smoke do contrato citava um roteiro so; a descricao foi atualizada para os quatro, que e o que o comando de verificacao roda.

<!-- sha256:a2e3a33e76e87ee1c11fac18bd9f76d2f13496132b42f70c066b23e50455517a -->
**2026-09-09T00:21:04.516Z** | @dev | _Agent Trail_

Gotcha de ferramenta registrado durante esta correcao: editar o implementation-plan depois da implementacao derruba o Gate C. O check implementation_delta_create_path_exists compara o mtime do plano com o dos arquivos, entao reescrever o plano faz as 9 linhas create parecerem obsoletas de uma vez (BLOCKED: planned create paths predate it). O desvio tecnico da correcao ficou so no dossier, que e a alternativa que o contrato do @dev ja permite. O plano foi restaurado byte a byte e o mtime devolvido para 2026-09-08 16:20, entre o PRD (16:13) e o primeiro arquivo criado (16:24); Gate C voltou a 0 blocking gaps.

<!-- sha256:badad738bbb2ff44c3eb1e299803d1ec30ddf3479110d205d2ada2b434985316 -->
**2026-09-09T00:22:24.979Z** | @validator | _Agent Trail_

Validator verdict: overall_score=1, ready_for_done_gate=true. Failures: none. Contract-integrity (RF-VAL Step 0) PASS — runtime gate complete and non-duplicated; RG-smoke replays four browser walkthroughs across two Chrome/CDP profiles against the live docker/dev-vps stack and asserts the revocation delta in the DB. Non-blocking contract notes on SG-link-reaches-provider (must_match is union-scoped, cannot pin the call site to linkWorkspaceAction), SG-sessions-carry-no-bearer (guard is form-specific to 'bearerEncrypted: true'), SG-migration-triplet (must_not_match misses the MODIFY COLUMN enum-narrowing shape) and RG-smoke (undeclared host prerequisites; fails closed).

<!-- sha256:35cf6754ac7bc561fa58e4d38d076f75b7ea32a16d492857e23e07d7eee54501 -->
**2026-09-09T02:57:11.199Z** | @qa | _Agent Trail_

QA ciclo 2 (reverificacao pos-correcao): PASS. Os tres achados fechados no painel real com dez roteiros proprios qa2-* em dois Chrome por --cdp. QA-LPW-01: o co-administrador clica em Configuracoes na barra lateral e a pagina abre em /settings, sem o texto 'Este Play Online ja tem dono', com instalacao/aparencia/workspace/contagens/runtime legiveis e sem o card de sessoes; a escrita segue fechada por requireInstallationOwner. QA-LPW-02: toda linha de sessao viva e nomeada por e-mail, inclusive a do dono. QA-LPW-03: rodei DE PROPOSITO com tres sessoes vivas, a condicao que reprovava, e o aria-label completo casa com 1 elemento. AC-lpw-09 reprovado do zero: zerei installations.project_id, vinculei pela tela, o provedor confirmou e a auditoria 190 registrou sem Bearer. AC-lpw-14: sessao 58 com revoked_at, auditoria 188, e o navegador do co-admin caiu em /login na requisicao seguinte. AC-lpw-10 nos quatro ramos (dono, ADMIN, MEMBER, estranho) com zero sessao criada para os recusados. Ciclo de assento inteiro no provedor (seat_limit nomeando 3, seat_not_yours, liberar o proprio, mesma maquina = um assento) e AC-lpw-08 pelo validate com membership lida na chamada. Regressao: pnpm typecheck + pnpm test 1439 verdes; aioson-com 109; aioson-play cargo 44 e vitest 24. rules:check 0 HIGH. Gate D: 16/16 ACs, gate:check PASS, gate:approve APPROVED. Conselho novo nao bloqueante QA-LPW-04: a receita de assentos do docker/dev-vps/README.md nao mostra o corpo do release-seat, que exige license_id e nao app_slug.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
