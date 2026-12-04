# Agent Trail archive — vps-app-databases

Older entries moved from dossier.md as it grew, verbatim, oldest first.

## Agent Trail

<!-- sha256:bd97fed7f60255d624116e7f0a8cee5e2de5bd42bd7bac63802e3ad7ae0c37bd -->
**2026-12-01T05:46:10.294Z** | @briefing | _Agent Trail_

Briefing criado: 7 temas, 10 riscos, 16 perguntas (10 de decisao); opcoes em solution-options.md, telas em telas.md, contrato em contrato.md

<!-- sha256:aa41d6a186682aa33329df10d31a1cc0f67156d7057a277764549179902a07c7 -->
**2026-12-01T15:47:04.659Z** | @product | _Agent Trail_

PRD: .aioson/context/prd-vps-app-databases.md; selected outcome: three entry points (Bancada, Play tunnel API, outside programs via Play) to each app container DB with no public port and no resident process, plus copies, removed-app copies, restore and a Docker Services view; 12 required CAPs, 34 ACs, 3 slices (F9); deferred: Play Desktop screens (PROM-07), Redis in the Bancada (F10); cut: upload restore, removed-copy restore; added restore-failure rollback (BR-vad-11). Open: reach proof (OQ1, planner, slice 1 first task), contract carrier to aioson-play (OQ3, owner).

<!-- sha256:afb5ed0dd17c663194032b86aefe7c3ec6bed33ea98c8b881916fb608f6a5315 -->
**2026-12-01T15:54:06.652Z** | @sheldon | _Agent Trail_

PRD enriched in place; value delta: PG owner split keeps migrations/seed working (AC-13), restore refuses before stopping the app (BR-20), removed-app copies cover all files and old removals (AC-17), co-admin parity explicit (RULE-18), prototype empty/loading/responsive states given ACs, OQ1 fallback routed to owner; opportunity disposition: removed-copy restore on republish and Redis in Bancada kept deferred; prototype deviations: explicit (restore-failure rollback, memory_low); remaining risks: reach proof OQ1, contract carrier OQ3.

<!-- sha256:dcf2b600c869597478f7246b65e0817ecd28d2d6c39b0d232a4afefbd9004d46 -->
**2026-12-02T18:09:26.805Z** | @sheldon | _Agent Trail_

Re-review 02/12 after pdvb phases 5-7 and canal-repositorio phase 3 moved the code; briefing/prototype unchanged. PRD repaired in place: container DBs from every Docker channel (Do Play, Catalog, Repository) in catalog, PG split and MySQL root (AC-01/07/13); removal copies new shape (mkdtemp, database.sql/redis.rdb/sqlite.tar, panel removals) with both folder generations (AC-17); workers stop during restore (RULE-09, AC-19) and appear in Services with the Play API (AC-22); operation_busy names the lock holder (BR-10, AC-16); tunnel API container lacks the copy folders (fit row, planner chooses core stream or read-only mount); Auth without address offers 'Dar um endereço' (BR-17, AC-24). Opportunity disposition: none new beyond deferred F6/F10. Prototype deviations: 4 recorded. Remaining risks: OQ1 reach proof, OQ3 contract carrier; OBS-b2e55a uninstall modal (pdvb).

<!-- sha256:af28b5415560f19b6950be5238918e13948a8a3272be36e9a089829ae791d1cc -->
**2026-12-02T18:51:51.975Z** | @planner | _Code Map_

Plan: .aioson/context/implementation-plan-vps-app-databases.md (Gate C approved 02/12, execution single, commit per phase, one release after Phase 7). Production entry: aioson-core/aioson-panel/aioson-play-api containers from scripts/vps/install-docker-engine.sh; panel /workbench, /workbench/removed, /services, /apps/<slug>; tunnel API routes. Phases: 1 Bancada opens app container DB (OQ1 proof first, harness contract), 2 protected new DBs + credential tab + migration 0037, 3 copies and removed-app copies, 4 tunnel API + versioned contract, 5 Services Docker view, 6 restore, 7 production path on bench and Locaweb. Precondition: canal-repositorio and play-desktop-vps-bridge commit their uncommitted changes to shared files first. Open: OQ3 contract carrier (owner).

<!-- sha256:05bc86059ffd0bf059a61aaca3866ee68138c4618fc6d6f5a3340b5f1b23306d -->
**2026-12-02T18:55:57.578Z** | @dev | _Agent Trail_

Phase 1 not started (02/12): plan precondition unmet. services.ts, app-backing-services.ts, client.ts and apps-view.ts still carry uncommitted changes from canal-repositorio (phase 3, awaiting WSL rerun) and play-desktop-vps-bridge (phase 7). The owner chose to wait. No code edited.

<!-- sha256:60942394efae48a40eedfa7835cad1119b928f93516d5387cf80efc31a0708ea -->
**2026-12-02T19:41:55.136Z** | @dev | _Agent Trail_

Phase 1 preflight: CAP-vad-reach / AC-vad-04 and AC-vad-05; Phase 1 also covers CAP-vad-catalog, CAP-vad-workbench-user and CAP-vad-workbench-session. Gate C PASS after revision revalidation. Shared prerequisites committed on main (f3c263a, 155edb0, 3715a44), paths clean. Initial write scripts/testing/vps-databases-bench.mjs only. Focused check node --check. Production smoke node scripts/testing/vps-databases-bench.mjs --scenario=reach against the installed Plain OS bench, with UFW, the real core, SSH forwarding and no DB port bindings; if reach fails, return OQ1 to owner before product edits.

<!-- sha256:246abf48da974b886c50a9375bd0bf4730b8f0df51024dd59e820a7a2dcd3f05 -->
**2026-12-02T19:46:04.088Z** | @dev | _Agent Trail_

OQ1 passed on installed Ubuntu 24.04 Plain OS bench: node scripts/testing/vps-databases-bench.mjs --scenario=reach exit 0, all 9 checks passed on loja-pg, queue-probe (PG) and loja-mysql. Active UFW, core host networking, SSH forwarded PostgreSQL/MySQL handshake, zero published DB ports. Initial core boot retry resolved after platform DB came up. Debian 12 and Locaweb pending. OQ2: GENERATED ROOT PASSWORD marker present for loja-mysql in journald, checked without printing or persisting password. Reused local Docker Desktop Plain OS volumes for the initial proof.

<!-- sha256:2025c38ec376c5f0e079cd4c9d1eb3ac4c0a63f19bf666ff7b7c96fa3f803809 -->
**2026-12-02T20:10:55.004Z** | @dev | _Agent Trail_

Phase 1 production slice verified on the installed Ubuntu bench: C1/C2 passed, the Linux core and panel Docker targets built under the 6 GB WSL cap, RG-smoke passed with the real SQL Workbench API, and browser walkthrough bancada-app-database passed 40/40 on the served panel. PostgreSQL and legacy MySQL opened; test table created after initial access, write refusal, reauthentication, persisted grid edit, and lock worked. Core smoke verified stopped state, no new listener or resident process, and no Workbench password in the core/database journals or process arguments. Browser used the local marketplace simulator at aioson-marketplace:8080. Existing MySQL fixture was published via Do Play; all-channels coverage and production rollout remain separate planned evidence. Release build/install and the fresh migration matrix are being replayed.

<!-- sha256:b529bc7fa840b1c272104802a1a66e7a847f30a46c639046aeba986c97c8a58b -->
**2026-12-02T20:14:21.950Z** | @dev | _Agent Trail_

Release gate technical dependency: RG-build reproduced the portal-builder failure at apps/portal/tailwind.config.ts importing ../panel/lib/skins.js while docker/vps/Dockerfile copied only apps/portal. Copied the existing skins.ts into the portal build context. Core/panel target builds and runtime tests already passed; rerunning release/migrate/boot/smoke sequentially within the 6 GB WSL/Docker limit.

<!-- sha256:cfe59c7020c982ff973f020d1bf65b512ad7faf7465463320d6557c84a2a0438 -->
**2026-12-02T20:37:13.258Z** | @dev | _Agent Trail_

Phase 1 verified on clean Ubuntu 24.04: C1/C2 PASS; RG-build, RG-migrate (fresh MariaDB and PostgreSQL), RG-boot (clean six-step install), RG-smoke PASS. Installed db-probe with MySQL through Catalog via the simulator mounted from this checkout; published loja-pg through the Play API. Confirmed core and SSH reach, no published DB port, protected platform DB, password privacy, default privileges on a later table, stopped state and persisted grid edit. The browser walkthrough passed 40/40 against the clean served VPS. Raw release evidence under D:/WSL/vps-app-databases-evidence; browser report under features/vps-app-databases/browser. Debian 12 and Locaweb remain untested. Local WSL/Docker share a 6 GB limit with 4 GB swap on D:.

<!-- sha256:dab35b457756ce7f4a38302b7c5ac595f6fe07ba319c9f8eb5696289edceed21 -->
**2026-12-02T20:37:41.204Z** | @dev | _Agent Trail_

Phase 1 closed; next: phase 2. Decisions not on disk: Fase 1 concluída no commit e9f03ee. WSL 2 e Docker Desktop compartilham 6 GB de RAM, swap de 4 GB no D:. Rodar builds sequencialmente; bancada Ubuntu atual instalada, com loja-pg pelo Play e db-probe MySQL pelo Catálogo. Para o Catálogo da bancada usar http://aioson-vad-marketplace:8080 com os fixtures deste checkout; o simulador antigo serve ZIP. Próxima fase prepara credenciais e novos bancos.

<!-- sha256:9868d881288a2dbb1128b23e1c38bca31ff514a9a005e6c85e87f124ded9b360 -->
**2026-12-02T20:40:10.373Z** | @dev | _Agent Trail_

Phase 2 preflight: AC-vad-03/07/10/11/13/33, CAP-vad-pg-owner-split/workbench-user/app-credential. Escrita nas três migrações, esquemas, provisionamento Docker, remoção, serviços da Bancada, tRPC, ações, painel, traduções e testes da cápsula. Verificação por Vitest, migrate, owner-split e passeio credential no next start. Conferir isolamento de papéis, recuperação e auditoria sem valores.

<!-- sha256:955baa48ebd2b8d33211aa5f8755620f69c1f0d972e0d9801560af8ea3053a68 -->
**2026-12-02T21:27:33.938Z** | @dev | _Agent Trail_

Fase 2. A regra RULE-vad-02 também se aplica ao editor de variáveis. Dois testes falharam antes da correção em apps.env. A API agora omite o DATABASE_URL de bancos em contêiner, preserva seu valor ao salvar e recusa a escrita se a conexão existente não puder ser lida. Testes de regressão cobrem esses casos e a edição normal de URLs fornecidas pelo usuário. O teste HTTP de revelação confere Cache-Control no-store. C1 e C2 passaram com essas verificações. As duplicações indicadas por rules:check em slug, who, LOOPBACK e sameHost já existiam na base.

<!-- sha256:1ccce3538e26736a074d369cc383b3d98beaf92ffc7c7b95ea884640d165bccc -->
**2026-12-02T21:37:26.561Z** | @dev | _Agent Trail_

Fase 2 verificada na VPS Ubuntu 24.04 com imagens de produção locais. C1, C2, RG-migrate e RG-smoke passaram. A migração 0037 foi aplicada em MariaDB e PostgreSQL novos e a repetição ficou sem pendências. O cenário owner-split passou nas 34 verificações com PostgreSQL e MySQL pelos canais Play e Catálogo, incluindo migração, seed, escrita do app, papéis independentes, sigilo dos registros, leitura após rotação e exclusão da credencial na remoção. Repositório coberto nos testes de integração do ciclo Docker. No painel servido, credential passou 38/38. O autenticador de seis dígitos foi exercitado com código errado e certo, e a conta de simulação foi restaurada. Conferidos 33 eventos com ator e metadados sem credencial, o cabeçalho no-store e a privacidade dos dois relatórios de navegador. Suíte Linux final do core com 2268 testes aprovados e 47 ignorados. A suíte retorna erro por uma exceção no teste de socket de auth-service/restart-trigger, reproduzida isoladamente na base e9f03ee. Evidência bruta em D:/WSL/vps-app-databases-evidence/phase2.

<!-- sha256:741bf2763d505b7449d7c7bac22e5b138a2463cd089bbd0b8445d3d1b099faff -->
**2026-12-02T21:37:57.938Z** | @dev | _Agent Trail_

Phase 2 closed; next: phase 3. Decisions not on disk: Commit local 3cf78fe na main. Na bancada de 6 GB, executar builds sequencialmente. A VPS Ubuntu está com as imagens da fase 2 e os dois apps legados loja-pg e db-probe. O simulador de Catálogo desta árvore usa http://aioson-vad-marketplace:8080. O túnel local temporário em 13003 foi encerrado. Ao conferir a suíte completa em Linux, usar fontes LF. A exceção do teste de restart-trigger também ocorre no commit anterior.

<!-- sha256:b9af936754cd3ac8c935da053c2e846fe35cba18bd92c2bd875df1fe9e893052 -->
**2026-12-02T21:40:39.985Z** | @dev | _Agent Trail_

Phase 3 preflight. AC-vad-03/14/15/16/17/18/33, CAP-vad-copies et CAP-vad-removed-copies. Escopo da cápsula confirmado em operações, dumps, cartão, serviço de remoção, ações e Bancada. Verificar Vitest nos dois pacotes, integridade dos arquivos e permissões pela VPS Ubuntu e pelo painel servido. A medição adicional da Locaweb depende da identificação da VPS de teste.

<!-- sha256:24ccd881805b55df941933bea305bcb8e04a07359a0ed7139804c611a18bcd25 -->
**2026-12-02T22:03:05.463Z** | @dev | _Agent Trail_

Fase 3. A bancada Ubuntu mostrou picos de RSS de 8596 KiB para pg_dump e 9700 KiB para mysqldump em três execuções por motor. A reserva inicial é de 32 MiB, e o espaço é medido no sistema de arquivos do destino real. C1, C2 e as regras passaram. Os arquivos baixados abriram com pg_restore --list e gunzip -t. A trava real de image_cleanup e um tmpfs isolado de 512 KiB provocaram as recusas sem deixar arquivos parciais. Foram baixadas as cópias de remoções pelo Play e pelo Catálogo e uma pasta histórica de oito dias. Os passeios servidos passaram em 21/21 e 26/26, com login real do dono e do coadministrador no simulador da bancada. A medição OQ6 na Locaweb continua pendente de acesso ao alvo de teste.

<!-- sha256:9d3d13c5e26ae3c3c1233173f3782069170cd0f7f243460d729ada2debe082fe -->
**2026-12-02T22:18:12.797Z** | @dev | _Agent Trail_

Fase 3 verificada no fluxo de produção da bancada Ubuntu. O core (container-copies.ts, removed-copies.ts e download-grants.ts) e o painel (ManagedDatabaseCard, AppDatabaseCopies e RemovedCopiesList) entregam AC-vad-03/14/15/16/17/18/33. C1, C2 (301 testes do core e 82 do painel), RG-migrate e RG-smoke passaram. Foram 72 verificações no smoke e 21/21 e 26/26 passos de navegador com dono e coadministrador, nas imagens finais do core e do painel. O arquivo SQLite baixado abriu junto com store.db-wal e manteve o registro do seed. Conferidos Redis RDB, SQL do Catálogo, PostgreSQL com pg_restore e MySQL com gunzip, além de pasta histórica de oito dias. A auditoria registrou 19 downloads e duas exclusões, com ator e origem, e os tokens ficaram fora do journal do core e dos relatórios de navegador. A revisão de regras passou com avisos de tamanho, acoplamento e declarações herdadas, incluindo a configuração de porta já presente no antigo download numérico. Duas séries de três dumps na bancada deram máximos de 8716 KiB (PostgreSQL) e 9700 KiB (MySQL), base do limiar inicial de 32 MiB. A contraprova OQ6 continua pendente na VPS Locaweb de 1 GB por falta de alvo de teste identificado. O PRD declara essa medição não bloqueante. Evidências locais em D:/WSL/vps-app-databases-evidence/phase3.

<!-- sha256:551fc117bcc02f887c68a3c9711d5f8580aa709dfd2f7f21ef8fa528a8b93e8b -->
**2026-12-02T22:18:49.660Z** | @dev | _Agent Trail_

Phase 3 closed; next: phase 4. Decisions not on disk: Commit local ee1e5ea na main. Na bancada, o painel voltou a usar o provedor de identidade original e o túnel temporário foi encerrado. Para repetir os passeios, criar uma conta de coadministrador no simulador local e semear a cópia histórica descartável com o cenário removed. OQ6 segue aberta só para a verificação complementar da Locaweb.

<!-- sha256:6f2a9c73c9aeca56e7b9d0dad67aba3e1bea7a15c14e4e7a377db48f75af58ef -->
**2026-12-02T22:21:12.395Z** | @dev | _Agent Trail_

Pré-verificação da fase 4. CAP-vad-tunnel-api e CAP-vad-contract, AC-vad-26 a 31. Caminhos conferidos no cliente do core, rotas da API, serviços de cópias, resolvedor da Bancada e esquemas compartilhados. Verificar com Vitest, clientes SQL por encaminhamento e download pela API servida na bancada. Conferir autoria e SHA-256 do contrato do Desktop preservando a seção 9 local de outra frente. Recusas, rotação, escopo do banco e sigilo passam por testes na fronteira autenticada.

<!-- sha256:734b992233af1fc047fa5c469a0af24a0959ef36d0e464cab9c75589adaf5caa -->
**2026-12-02T22:38:51.095Z** | @dev | _Agent Trail_

Fase 4, AC-vad-26 a 29 e AC-vad-31 implementados no acesso pelo túnel, no resolvedor compartilhado da Bancada, nas cópias assíncronas e nas rotas em fluxo. A bancada servida passou nas 17 verificações do cenário tunnel. Clientes psql e mysql consultaram pelo encaminhamento SSH. Após reiniciar o PostgreSQL descartável e ocupar o antigo IP, o novo pedido retornou o IP atual. A geração antiga foi recusada após a rotação. Foi lida a linha única no arquivo baixado e novamente no SQL da cópia de remoção. Auditoria vinculada ao dono e ao túnel. Busca de senha e linha de teste nos journals do core, proxy e Play API passou. C1, C2 e regras passaram. Para o teste de restauração do arquivo baixado usar pg_restore da versão do servidor. No contrato, o original d6eda7d6 do Desktop teve SHA-256 58879e3b402ecf71643a3f2d4043ecc3d4c92095fc138cfcacb61ebf6476e5b0. O diff do Play Online tem quatro inserções. O arquivo de trabalho do Desktop já tem a seção 9 da outra frente. A paridade AC-vad-30 continua pendente da decisão OQ3. Evidências em D:/WSL/vps-app-databases-evidence/phase4.

<!-- sha256:304773d3ccc2170026dbb16fc06010cf3f17eb83be0b2a85ebdf3386ed63678d -->
**2026-12-02T22:52:04.227Z** | @dev | _Agent Trail_

Verificação final da fase 4 na imagem vad-phase4-final. C1 passou. MariaDB e PostgreSQL migraram e a repetição não encontrou migração pendente. RG-smoke passou com 85 verificações, 17 delas no túnel. Os clientes psql e mysql consultaram pelo SSH, a troca de IP e a rotação de credenciais funcionaram, e os downloads do banco ativo e do app removido preservaram a linha de controle. As auditorias foram atribuídas ao dono e os journals ficaram livres das senhas e do dado de teste. Em C2 passaram 11 testes de shared, 374 do core e 82 do painel. O teste de paridade agora detecta o checkout Desktop irmão automaticamente. Apenas essa asserção de C2 falhou, com hashes distintos. O patch desktop-contract.patch passou em git apply --check no Desktop e preserva a seção 9 em andamento naquela árvore. OQ3 segue reservada ao dono, e AC-vad-30 impede o fechamento e o commit da fase 4. Evidências e patch em D:/WSL/vps-app-databases-evidence/phase4 (harness-runtime.json e harness-contract-parity.json).

<!-- sha256:44ed9efa4905f258026398e1e63fd636c38dab71e9d0162c49aafa6b64f3452d -->
**2026-12-02T23:36:17.823Z** | @dev | _Agent Trail_

Fase 4 verificada. O dono autorizou o @dev a integrar as quatro alterações de bancos no contrato dos dois repositórios agora e a fazer o commit apenas no Play Online. OQ3 resolvida. Os 11759 bytes acrescentados pela outra frente no Desktop foram preservados. AC-vad-30 e AC-vad-31 passaram com SHA-256 9dcb9d2e332b295d62307b90585f2b3dd27b904b207f946cb3394c5ddf61279e nos dois arquivos. O Desktop fica com o contrato na árvore de trabalho para a frente responsável. C1 e C2 passaram com o checkout do Desktop explícito, sem teste pulado: 11 em shared, 375 no core e 82 no painel. RG-migrate passou nos dois motores e RG-smoke passou com 85 verificações, sendo 17 do túnel. Evidências em D:/WSL/vps-app-databases-evidence/phase4/harness-contract-resolved.json e harness-runtime.json.

<!-- sha256:261619a6212f5f4cf5676a4830d08bf902b5e66b78d4d6ee970a22cef23f135f -->
**2026-12-02T23:36:48.037Z** | @dev | _Agent Trail_

Phase 4 closed; next: phase 5. Decisions not on disk: Commit local 7173d34 na main do Play Online. O dono autorizou integrar o contrato nos dois repositórios preservando a seção 9. A cópia do Desktop ficou sem commit para a outra frente. Paridade conferida também com o blob do commit.

<!-- sha256:ab1a39dbc25f8ee9eb8dc99e044e87a2372b4cd9e96addf7ebc51d8c6929a53e -->
**2026-12-02T23:38:48.548Z** | @dev | _Agent Trail_

Pré-verificação da fase 5. CAP-vad-services-docker e AC-vad-03/22/23/24/25/34 conferidos na cápsula e na trilha. Gate C aprovado, protótipo validado em 25/25 e briefing vinculado à rodada aplicada. Escrita em serviços Docker, router interno, endereços da plataforma, tela Serviços e idiomas, testes da bancada e passeio. Verificar classificação rótulo por rótulo com docker ps --all, consumo real por docker stats e swap do host. Verificar ações autenticadas e recusa do Auth sem endereço no serviço real. A interface vem do painel servido e mantém a rota de Configurações e a Bancada existentes.

<!-- sha256:31ef5734fc60faca574073c6f948a217764b28ec242cd8644524a714eef8380b -->
**2026-12-03T00:16:20.986Z** | @dev | _Agent Trail_

Fase 5 verificada. A tela Serviços seleciona pelo motor e lê cada contêiner com os rótulos da plataforma ou do app em docker ps --all, memória por docker stats sob demanda e RAM e swap do host por procfs. Workers, banco e Redis aparecem com seu estado real. O banco aponta para a seleção correspondente na Bancada. O Auth só parte com endereço e retoma o mesmo contêiner parado. Os pedidos usam sessão autenticada e auditoria do ator. AC-vad-03/22/23/24/25/34 verificados. C1, C2, RG-migrate e RG-smoke passaram nas imagens finais do core e do painel. C2 teve 514 testes aprovados, com a paridade do contrato da fase anterior. Serviços passou nas nove verificações da bancada. Os passeios no painel servido passaram em 29/29 e 12/12, sem erros de página. A captura foi conferida contra o protótipo. O painel usou túnel em 127.0.0.1:13003 para a conta descartável. A regressão usou o simulador de Catálogo da árvore e a configuração anterior voltou ao final. Evidências em D:/WSL/vps-app-databases-evidence/phase5 e nos relatórios services-docker da feature.

<!-- sha256:222bf4aadd3260ed5d0842019506f3453575638a1847935beeb74f5005d921b0 -->
**2026-12-03T00:16:45.933Z** | @dev | _Agent Trail_

Phase 5 closed; next: phase 6. Decisions not on disk: Commit local 93705c5 na main. Imagens finais vad-phase5-final na bancada Ubuntu, com os digests em dist/bench-release/images.json. Para repetir o smoke, alinhar temporariamente AIOSON_COM_URL do core e BENCH_MARKETPLACE_INTERNAL_URL ao simulador http://aioson-vad-marketplace:8080. O passeio usa a conta descartável no painel servido pelo túnel no loopback numérico. O Auth de teste foi retirado e os apontamentos originais voltaram.

<!-- sha256:40f35820a91a9cdb2bbe898646c03a086d7c60abe9299c6274e94135e4bce8b1 -->
**2026-12-03T00:19:33.992Z** | @dev | _Agent Trail_

Phase 6 preflight: CAP-vad-restore, AC-vad-03/19/20/21/33. Caminhos da cápsula revistos na main após a fase 5. Fluxo /workbench, tRPC do core, serviços Docker e operação em disco. Verificar alcance da autorização, trava, cópia antes de parar, falhas e volta, auditoria, paridade, cenário restore e passeio no next start.

<!-- sha256:26091cbe9e66df6398fbfe17e7acde5a56b3b9ac59b399c91339b8853f887aac -->
**2026-12-03T00:49:19.819Z** | @dev | _Agent Trail_

Phase 6 implementada e ainda aberta. CAP-vad-restore, AC-vad-03/19/20/21/33: core e painel, copia preventiva, streaming, trava, quatro etapas, volta e auditoria. C1/C2 e auditoria AC passaram. Smoke inicial viu app e worker ativos e bloqueou coadmin; detectou que a chamada Docker expirava junto com a tolerancia de 10 s do worker, corrigido em worker-engine.ts e coberto em channels-docker-engine.test.ts. Walkthrough real validou quatro avisos, nome errado, reautenticacao e exibicao das etapas. Repeticao de ponta a ponta ficou bloqueada pela indisponibilidade do Docker Desktop. Evidencia em D:/WSL/vps-app-databases-evidence/phase6.

<!-- sha256:5b58be1517363b5d8310402d21025a59de4b29f1ef700321ad652aed6a5062d8 -->
**2026-12-03T01:36:54.144Z** | @dev | _Agent Trail_

Infra da fase 6: confirmado VHDX antigo do Docker Desktop em C: (115,42 GiB) com log pendente. Eh copiado para D:/WSL/docker-desktop-recovery-2026-12-02 com validacao SHA-256, antes de tocar no original. Nova bancada Docker Engine 29.1.3 e Compose na distribuicao aioson-vps-bench, cujo disco fica no D:. Registry local respondeu e build de producao iniciado. WSL salvou D: para novas distribuicoes e relatorios de falha, mantendo memoria e swap. Evidencia operacional em D:/WSL/vps-app-databases-evidence/phase6.

<!-- sha256:bff5c443ea80115b0bcde8e34804852f1571438aa77e32e5c10c6db57a5a2dc2 -->
**2026-12-03T03:09:16.258Z** | @dev | _Agent Trail_

Infra recuperada: as quatro distribuicoes estao no D:, o WSL usa esse disco para swap e novas distribuicoes, e os discos de sistema e dados do Docker Desktop ficam em D:/WSL/DockerDesktopData. SHA-256 verificado apos desligamento, VHDX sem erros e assinatura ext4 confirmada. Docker 29.7.2 iniciou com 17 conteineres, 42 imagens e 23 volumes. A remocao da copia antiga liberou 115,42 GiB, deixando o C: com 167,77 GiB livres no momento da migracao. Registro em D:/WSL/docker-desktop-recovery-2026-12-02/migration-result.json.

<!-- sha256:907ebf7cb723f55b4218dee9dca4572533d8c9fc5b0718bb594108be7bd3e5c5 -->
**2026-12-03T03:32:27.649Z** | @dev | _Agent Trail_

Phase 6 verificada. CAP-vad-restore, AC-vad-03/19/20/21/33. C1/C2 verdes (530 testes), auditoria AC 34/34, rules:check sem violacao de regra, walkthrough restore 42/42 pelo painel da bancada servidor next start. PostgreSQL confirmou parada de app e worker, quatro etapas, dados, copia preventiva, auditoria, acesso pela Bancada e volta automatica com copia truncada. O limite de espera da bancada agora mede tempo decorrido. No HD, a primeira inicializacao MySQL 8.4.13 excedeu os 120 s da publicacao; apos inicializar, repetimos a publicacao Play no mesmo fixture e na mesma chave, sem seed de primeira publicacao. As mesmas assercoes de restore MySQL passaram, incluindo observacao de app e worker parados durante a carga. Logs em D:/WSL/vps-app-databases-evidence/phase6 (restore-smoke-d-drive-retry.log, restore-mysql-resume-final.log, walk-restore-d-drive.log, harness-focus-after-migration.json).

<!-- sha256:ecb3c31549043ce78e1bd6e4f070e6e507e45ba29e56bbbf81cb2374f3a1c450 -->
**2026-12-03T03:34:08.030Z** | @dev | _Agent Trail_

Phase 6 closed; next: phase 7. Decisions not on disk: Fase 6 verificada. C1/C2 530 testes, auditoria 34/34, painel 42/42, PostgreSQL, MySQL e volta com copia danificada na bancada Docker no D:. Commit cc15368.

<!-- sha256:b8dda3c4fd965ad9e8f5186457df795467d1af640fdce8f992d4854d42dc1da6 -->
**2026-12-03T03:36:46.039Z** | @dev | _Agent Trail_

Phase 7 preflight: CAP-vad-catalog / CAP-vad-reach; AC-vad-03/04/05/32/34; write paths scripts/testing/vps-databases-bench.mjs, .aioson/plans/vps-app-databases/harness-contract.json, .aioson/qa/walkthroughs/vps-app-databases/accessibility.json; focused npm test, typecheck e auditoria de AC; smoke pelo instalador Docker, painel next start, túnel do Play e atualização Locaweb; preservar isolamento das portas, processos e identidade dos bancos, usando fixtures descartáveis na bancada.

<!-- sha256:d3295e45088b405a84bd91a555ab4a3de01a0b5268f750ba094a96923f208013 -->
**2026-12-03T04:03:25.687Z** | @dev | _Agent Trail_

Phase 7 em execução: o cenário smoke mantém a mesma linha do app entre a edição na Bancada, a leitura pelo túnel, o arquivo baixado e a restauração em PostgreSQL e MySQL, com comparação de processos e verificação de sigilo. accessibility.json cobre teclado, Esc, estados anunciados, tema e layout. C1 e C2 passaram, 530 testes focados, auditoria estrita em 34/34 e npm test com Git Bash em 4057 passados e 54 pulados. O build novo chegou à exportação da imagem do core no Docker Desktop e ficou sem avançar. O instalador 0.1.0-vad.phase7 foi montado com os digests das imagens da Fase 6 para continuar o runtime local. Evidências em D:/WSL/vps-app-databases-evidence/phase7. A prova Locaweb depende da release após o push reservado ao dono, com origin/main em 5f7eacb.

<!-- sha256:608d89ed9186f0d7dd8d95d01b9b7b6b5cd8311964b4962908517ca0b36327de -->
**2026-12-03T04:11:26.975Z** | @dev | _Agent Trail_

Checkpoint parcial da Phase 7. Docker Desktop bloqueou o mariadbd na inicialização em folio_wait_bit_common e o RG-migrate não produziu resultado. Na bancada nativa a transferência do core venceu o limite de 240 s depois de baixar as camadas, e chamadas posteriores ao serviço WSL retornaram Wsl/Service/ERROR_TIMEOUT. O harness de runtime foi interrompido para evitar disparar a instalação sobre o ambiente bloqueado. Restam RG-build, RG-migrate, RG-boot, RG-smoke, repetição dos passeios a 1280 e 390 px e atualização, ciclo no app Teste CRUD e varredura externa na Locaweb. Nenhum checkpoint de conclusão foi emitido. Logs locais em D:/WSL/vps-app-databases-evidence/phase7.

<!-- sha256:c475475b6c510414e7b2a20cc2ed30f9ed6a156d4a15c025aa5d23000de964cc -->
**2026-12-03T04:49:35.611Z** | @dev | _Agent Trail_

Runtime parcial da Phase 7: a unidade real de instalação terminou succeeded com as seis etapas em done depois do timeout do harness. O instalador remontado com os digests da Fase 6 aplicou a 0037 no MariaDB; core, painel, proxy e API subiram. No painel servido, os passeios de Serviços passaram em 1280 (13/13) e 390 com movimento reduzido (14/14), com comparação ao protótipo e rolagem contida. A Bancada anunciou o estado vazio. As tentativas adicionais de tema pararam no login durante o build do app. O primeiro smoke excedeu a espera de fixture enquanto o build real seguia em andamento. O roteiro agora espera até 25 minutos pela instalação e publicação para acompanhar a janela de build de 20 minutos do motor. Evidências em D:/WSL/vps-app-databases-evidence/phase7.

<!-- sha256:343487d9fc7716b1a0ba810dcdfebe4c622c2440a6ffe66d8342d37697382ff4 -->
**2026-12-03T04:56:15.397Z** | @dev | _Agent Trail_

Checkpoint da Phase 7: a imagem do Catálogo ficou disponível depois que a primeira espera expirou. A repetição com a espera de 25 minutos falhou em installWizard.get com ETIMEDOUT no subprocesso Docker antes de db-probe iniciar; core /health respondeu após a falha. Ficam pendentes o build novo, a migração independente nos dois motores, o smoke completo, o passeio integral da Bancada e a repetição dos demais passeios. A instalação local concluída e os passeios de Serviços constam da evidência parcial. origin/main consultado após o boot ainda aponta para 5f7eacb, anterior à implementação. A release, a atualização do Teste CRUD e a varredura externa na Locaweb aguardam o push reservado ao dono. A fase permanece aberta para retomar por dev:resume-data --phase=7 --capsule.

<!-- sha256:2450975b9ff9d5d3967e44ae4d2a4b7f1901bc14e180945978bd749d3e3a4dc1 -->
**2026-12-03T05:21:20.889Z** | @dev | _Agent Trail_

Phase 7 retomada: o smoke na bancada expôs um defeito de produção. Uma instalação que falhou deixou o volume aioson-app-<slug>-db, que tem o mesmo nome do contêiner do banco, e o exists() do DockerBackingServices usava docker inspect sem tipo, que achava o volume e quebrava no template {{.Id}} (provision_database). Correção: inspect --type container em apps/core/src/docker/app-backing-services.ts, com teste AC-vad-07 em apps/core/tests/docker/app-backing-services.test.ts (falha sem a correção, passa com ela). O roteiro da bancada tolera leituras de estado acima de 30 s dentro do prazo de 25 min. C1 e C2 passaram (530 testes); core typecheck, rules:check --changed e ac:test-audit --strict passaram. Causa ambiental das travas da Phase 7: o D: (HDD ST4000DM004, 94% cheio), onde fica o docker_data.vhdx, está 0% ocioso, com fila de 8 a 10 e cerca de 1 s por transferência. RG-build, RG-migrate, RG-boot e RG-smoke ainda pendentes; a prova Locaweb aguarda o push do dono. Logs em D:/WSL/vps-app-databases-evidence/phase7 (smoke-run3.log, smoke-run4.log, harness-c1c2-run3.json).

<!-- sha256:9ce47a73f2c2a4433cca9d85d63e10e223ac20d50c5aaf5b3eeeb012d7d8386d -->
**2026-12-03T05:25:46.557Z** | @dev | _Agent Trail_

Decisão do dono em 2026-12-03: a VPS Locaweb foi cancelada por pouca memória e o dono vai contratar outra maior. A prova em VPS real da Phase 7 (ciclo pelo Teste CRUD sem SSH e nmap -Pn -p- de fora, AC-vad-04 externo) fica pendente nessa nova VPS. O dono vai liberar o D: antes da nova rodada RG-build, RG-migrate, RG-boot e RG-smoke na bancada.

<!-- sha256:701f3b7ea291e689fd5a052eac89bc77937558347e4260729001a48f16f01a7d -->
**2026-12-03T06:53:58.936Z** | @dev | _Agent Trail_

Pausa a pedido do dono (PC desligado à noite). Rodada harness de 2026-12-03 com o D: ocioso: C1 e C2 passaram e RG-build passou (release 0.1.0-bench.1, core localhost:5000/aioson/play-online-core@sha256:777d9d688f2ccfb8633bd81008aed1914eb27d041151d81990cb36e76feb9d72, já com o inspect --type container). A rodada foi interrompida no início de RG-migrate e o contêiner bench-migrate-mariadb foi removido. Faltam RG-migrate, RG-boot, RG-smoke, accessibility.json e os passeios anteriores. A correção de app-backing-services.ts e o roteiro da bancada estão sem commit.

<!-- sha256:2be09fb22e41a4e704b840db2c621a03bebea3bcbe26354e449acbd324624024 -->
**2026-12-03T15:59:23.249Z** | @dev | _Agent Trail_

Phase 7 retomada em 2026-12-03 (tarde). RG-migrate passou (MariaDB e PostgreSQL, 37 migrações, segunda rodada sem pendência) e RG-boot passou 16/16 com o core sha256:777d9d68. O token de instalação agora sai do mesmo simulador gravado no instalador (repasse descartável aioson-vad-restore-forward em 127.0.0.1:15083, BENCH_MARKETPLACE_URL). O RG-smoke caiu na instalação do db-probe: o MySQL 8.4 do app não aceitou conexão em 120 s com o D: saturado. O prazo é do produto e ficou como está.

<!-- sha256:cc934616dacd3a1a2a22b55de4c303f25425dc39d35833be5fab15391c2a8541 -->
**2026-12-03T15:59:23.651Z** | @dev | _Agent Trail_

Defeito de produção achado na mesma falha: o rollback remove_docker_resources (DockerLifecycle.removeResources) chamava docker rm com o prazo padrão de 10 s do CLI, o rm do contêiner MySQL morto no meio da inicialização passou disso, e a limpeza parou ali; volume, rede e imagem do app ficaram, e o volume guardava um datadir meio inicializado que a próxima instalação do mesmo slug herdaria (AC-vad-07, AC-vad-13). Correção em apps/core/src/docker/lifecycle.ts: 60 s por remoção e objeto já ausente não é erro. Teste em apps/core/tests/lifecycle/channels-docker-engine.test.ts (contêiner lento e já removido), falhava antes e passa depois; tests/lifecycle, tests/docker e tests/play-channel 416/416, typecheck do core limpo. O volume órfão da bancada foi apagado à mão.

<!-- sha256:a6766e2939d9fef9a90c4caf50ceafc4c69beb970f7d32fed65c2b992eab08f9 -->
**2026-12-03T16:16:29.661Z** | @dev | _Agent Trail_

Bloqueio ambiental do RG-smoke: a segunda tentativa (build em cache) também passou de 120 s no MySQL do db-probe, e o rollback corrigido na teoria limpou tudo desta vez. Medição isolada na VPS da bancada: a primeira inicialização do MySQL 8.4 leva 149 s (98 s só criando os arquivos), com o D: 100% ocupado gravando 0,4 a 0,8 MB/s. fsync de 4 KiB pelo Windows: D: 47,7 ms, E: 41,1 ms, C: 4,2 ms (os dois HDDs são SMR, o C: é NVMe). Todo cenário do smoke instala app MySQL novo, então ele depende de disco mais rápido ou de o D: voltar ao desempenho das Fases 1 a 6. Evidência em D:/WSL/vps-app-databases-evidence/phase7 (harness-run6.json, smoke-run5.log, mysql-init-timing.log).

<!-- sha256:30edef51d7d4cec84c7e5755cb9b863f72162e8aa0a1071b659ede40bb5ae10a -->
**2026-12-03T17:09:25.735Z** | @dev | _Agent Trail_

Decisão do dono (2026-12-03): Docker no C: por ora. Os dados do Docker Desktop (vhdx de 118 GiB) foram copiados do D: para C:\WSL\DockerDesktopData (robocopy em 31 min, 66 amostras iguais) e CustomWslDistroDir aponta para lá; a cópia do D: ficou parada às 13:35 e volta a ser atualizada no fim da bancada. No C:, a primeira inicialização do MySQL 8.4 do app levou 21 s (149 s no D:). C1 e C2 passaram com a correção do rollback. Harness completo (RG-build com a correção, RG-migrate, RG-boot, RG-smoke) em andamento.

<!-- sha256:b9bb12a35acc76a778162549769f75705132603171da7abbc6b0b8c943444874 -->
**2026-12-03T17:51:59.748Z** | @dev | _Agent Trail_

Phase 7 runtime na bancada (Docker no C:): harness run8 com C1, C2, RG-build (core sha256:5d4f25f7 com a correção do rollback), RG-migrate 2/2 e RG-boot 16/16; RG-smoke passou no run9 (582 s, saída 0): Bancada edita a nota criada pelo app, o túnel do Play lê a mesma edição, a cópia baixada contém a edição e a restauração volta com app e worker, em PostgreSQL e MySQL; porta do banco sem publicação, processos, ouvintes e contêineres iguais antes e depois, senhas fora de logs. Ajuste de bancada: o primeiro platformAddresses.set baixa a imagem do Auth e passou dos 15 s do curl da bancada; as duas chamadas do Auth agora esperam 300 s, o mesmo que o fetch do painel.

<!-- sha256:0578f6fbadbb6eb62ea0487ee1f7d4027ac4d5fe07d8bdeaa04c3461269f5819 -->
**2026-12-03T17:52:02.167Z** | @dev | _Agent Trail_

Passeios no painel servido pelo túnel (relatórios em .aioson/context/features/vps-app-databases/browser/<nome>-<largura>.md): accessibility 74/74 em 1280 e 390 e 75/75 com movimento reduzido nas duas; services-docker 29/29, bancada-app-database 40/40 (1280) e 33/33 (390), copies 21/21, removed-copies 26/26 com coadministrador, restore 42/42, todos em 1280 e 390. Desvios: abaixo de 700 px a grade vira fichas só de leitura (ResultGrid desde e16adcd), então o trecho editar-celula-e-aplicar não roda em 390 e o passeio confere a nota das fichas; credential.json prova apps legados (anteriores à feature) e não se aplica a uma bancada recém-instalada, onde os dois apps já nascem com usuário próprio da Bancada; os modais de credencial de app novo estão no accessibility. Tema claro conferido depois da transição (theme-settled). Observações: OBS-38b283 (prazo de 120 s do MySQL em disco lento) e OBS-09fbc7 (painel sem favicon).

<!-- sha256:7621d807cb418f4971deaec3430a5c4a508fa78cbb3aea03b3708ed3fbea0f46 -->
**2026-12-03T18:03:59.466Z** | @dev | _Agent Trail_

Commit local 8c7cf14 na main com o trabalho da Phase 7 na bancada (correções do rollback e do inspect, roteiro da bancada, accessibility.json, relatórios dos passeios, dossiê); npm test 4060 passados e 54 pulados, rules:check sem regra quebrada, ac:test-audit --strict PASS. Decisões do dono: commit agora, push com o dono; dados do Docker ficam no C: até o @qa terminar e depois voltam ao D:. Em aberto na Phase 7: na VPS nova, o ciclo pelo Teste CRUD sem SSH e nmap -Pn -p- de fora (AC-vad-04 externo), depois do push e da release.

<!-- sha256:65fc0610d240e7de71904ca29c1e3e54f4f37f5d4d21951946cf562fb0530418 -->
**2026-12-03T18:23:25.326Z** | @dev | _Agent Trail_

O dono fez o push de 8c7cf14 na main e da tag v0.1.0-rc.4 (prerelease). O push na main só dispara o CI, que falha desde maio por causa da dupla versão do pnpm e do shellcheck (observação já registrada, sem relação com esta feature). A tag disparou release-vps.yml (run 47173190187) e release-image.yml (run 47173190225).

<!-- sha256:94dc26c2302a964876638b6948b34e9375a4afcef677f950bba0b5391aeeb901 -->
**2026-12-03T18:32:55.164Z** | @dev | _Agent Trail_

Release v0.1.0-rc.4 publicada como prerelease em aioson/play-online-releases às 18:31Z (release-vps.yml, 8 min): install.sh, install.sh.sha256, play-online-manifest.json e images.json, com o core ghcr.io/aioson/play-online-core@sha256:b89df91a. O release-image.yml (imagem de hospedagem) falhou de novo no shellcheck do entrypoint, como na rc.1 (observação já registrada); não afeta a release da VPS. Próximo: endereço da VPS nova do dono, instalar a rc.4 pelo Play, ciclo pelo Teste CRUD sem SSH e nmap -Pn -p- de fora.

<!-- sha256:141aa991eb15b944088f7a5321bde754159164e12e13fcee0a316e87df43e815 -->
**2026-12-03T19:07:53.328Z** | @dev | _Agent Trail_

Decisão do dono (2026-12-03): a prova em VPS real da Phase 7 (ciclo pelo Teste CRUD sem SSH e nmap -Pn -p- de fora, a metade externa do AC-vad-04) sai do pronto da fase e vira condição da release. A v0.1.0-rc.4 (prerelease) não vira versão pública (tag sem -) antes dessa prova passar na VPS do teste do Play, a menor que o produto promete suportar. O DEV fecha com a bancada, e o @qa verifica na bancada. A prova pode ser feita pelo Play ou pelo vps-bridge-bench.mjs --scenario=real-vps.

<!-- sha256:0fe051c0d487845161222670d3de73bafbf948e7f033ef463014f00c07ff57aa -->
**2026-12-03T19:15:42.506Z** | @sheldon | _Agent Trail_

Re-selo 03/12 (PASS sheldon-2af868c4, relatório ee9389bd): PRD sem edição (b9e6e0c9). Única autoridade alterada: aioson_version 1.87.0→1.88.0 no project.context.md, provada byte a byte contra os pacotes 630667 (1.87.0) e bc7e28b1 (1.86.0). verify:artifact prd/sources e prototype:check 25/25 limpos, MEDIUM mantido. Value delta: nenhum. Opportunity disposition: nenhuma nova. Prototype deviations: as 4 já registradas. Risco remanescente: Open questions 1/3/6 do PRD defasadas em relação ao dossiê (OQ1 Ubuntu passou, OQ3 decidida); prova em VPS real (AC-vad-04 externo) e OQ6 ficam como condição da release.

<!-- sha256:21347308df6b0a40410a1741ead9dfeb946a7043cc4cdb322c37453bc3c7582f -->
**2026-12-03T20:22:55.298Z** | @dev | _Agent Trail_

Decisão do dono (2026-12-03, depois do cancelamento da Locaweb): a prova em VPS real da release usa a VPS Inter (InterServer, 2 GB, salva no Play de produção como root@<vps-ip>). 2 GB vale como prova da condição da release; o mínimo anunciado segue 900 MB (manifest rc.4), sem prova real em 1 GB, e o registro diz em que tamanho a prova rodou. A senha root vem de um arquivo que o próprio dono escreve em D:/WSL/vps-app-databases-evidence/real-vps/vps-inter.env (VPS_IP, VPS_PASSWORD); o roteiro nunca a imprime. Imagens da rc.4 baixadas da release pública em D:/WSL/vps-app-databases-evidence/real-vps/release-rc4 (core sha256:b89df91a). Os outros servidores salvos no Play não são alvo de teste.

<!-- sha256:5e87703c00bd631a6b7c0cecbb728947f8bb494579b5a8c0cb95f8ba5ff32e91 -->
**2026-12-03T21:06:02.504Z** | @dev | _Agent Trail_

Phase 7 closed; next: QA. Decisions not on disk: Owner decisions not on disk elsewhere: rules-baseline.json accepts legacy debt (OBS-da7bec); real-VPS proof on VPS Inter 2 GB Ubuntu 26.04 counts for the release; 26.04 measured from VPS Inter.

<!-- sha256:8f5640d3b4d1642633079b6a7cc7706b91cf5026c9d1845e5db23a4881820651 -->
**2026-12-03T21:15:59.824Z** | @dev | _Agent Trail_

Phase 7 fechada e DEV concluído (2026-12-03): harness:check completo 6/6 numa execução (C1, C2 sem pulos com paridade AC-vad-30, RG-build, RG-migrate, RG-boot, RG-smoke 72/0 em 1102 s); validador isolado PASS overall_score 1 (ressalvas: smoke chama o tRPC e /copies direto, sem a camada Next do painel; marcador da senha root do MySQL só registrado; papéis com sessões sintéticas); workflow:next --complete=dev rodou o harness de novo, verde. Bloqueio intermediário: Rule-Compliance Gate em varredura completa (sem alteração de código pendente) por dívida antiga; o dono aceitou rules-baseline.json (911 entradas, 200 obrigatórias só de idioma em testes de outras frentes; OBS-da7bec). Medição do Ubuntu 26.04 na VPS Inter (InterServer KVM, 1642 MB, 1 vCPU) com as funções dk_current_* do instalador: 721 pacotes em scripts/release/measured-lists.json, + upower em allowed_services e + 68 (cliente DHCP) em allowed_listen_ports; evidência .aioson/qa/walkthroughs/vps-app-databases/real-vps/interserver-clean-baseline.json; tests/release 16/16 e tests/install 207/207. Prova em VPS real iniciada com as imagens publicadas da rc.4 (core sha256:b89df91a) e instalador remontado.

<!-- sha256:8d7781546a50910971e80dff2d83e0b624dc61b0423032543e56bf0d6a120527 -->
**2026-12-03T21:18:18.019Z** | @dev | _Agent Trail_

Prova em VPS real, tentativa 1 (VPS Inter, Ubuntu 26.04.1, 2026-12-03 21:15Z): o cenário real-vps com as imagens publicadas da rc.4 e o instalador remontado (listas com o 26.04 medido) falhou em 0,7 min no passo docker: 'no docker-ce 28.x for ubuntu resolute'. O repositório do Docker para o 26.04 começa no 29.3.1; o instalador trava DK_DOCKER_MAJOR=28 (OBS-74b6b4). Estado da VPS: só 22 aberta (mais o cliente DHCP 68/udp), sem Docker, repositório apt do Docker e marca de instalação incompleta presentes, chave do Play no authorized_keys, senha root trocada pela de reserva (D:/WSL/vps-app-databases-evidence/real-vps/dados-vps-teste-reserva.md). As duas checagens de API dessa execução leram o Play API da bancada (OBS-7b6aeb), não valem como prova. O nmap não foi feito: sem plataforma instalada ele não prova nada. Medição do 26.04 em measured-lists.json segue sem commit até a decisão do dono.

<!-- sha256:16dab434405d0bf7c32ad9110c164713f32d0342756c4ea3546533819b4d84a3 -->
**2026-12-03T22:02:42.646Z** | @dev | _Agent Trail_

Decisão do dono (2026-12-03): a prova em VPS real segue com a VPS Inter reinstalada em Ubuntu 24.04 (o Docker 28.5.2 existe para o noble). O defeito do Docker 28 no 26.04 (OBS-74b6b4) fica para uma correção separada na play-desktop-vps-bridge. Próximos passos: medir a imagem 24.04 da InterServer e juntar o que for dela à lista do 24.04 (como a Locaweb e a bancada), instalar as imagens da rc.4, nmap -Pn -p- de fora. A chave de host antiga foi removida do /root/known_hosts do aioson-play-desktop e arquivada em D:/WSL/vps-app-databases-evidence/real-vps/probe/.
