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
