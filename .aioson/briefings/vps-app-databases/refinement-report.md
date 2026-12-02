# Refinement Report — vps-app-databases

- Source briefing: .aioson/briefings/vps-app-databases/briefings.md
- Feedback: .aioson/briefings/vps-app-databases/refinement-feedback.applied-round1.json
- Source hash: 75890856508c6926adf1911e9f57201d870495d121bf1c47a7c8c37189846225
- Applied hash: 96fcbda46537301694f4c1a299236a124e2a8954030cfa8fb5fd571ac32f86ad
- Status: applied
- Round: 1
- Confirmation: saved page, clean round
- Next action: build_prototype
- Approved review authority: binding

## Approved Review Decisions

- F1 [structured_selection] proposed-solution: reach-container-ip — Pelo endereço interno do contêiner (B)
- F2 [structured_selection] open-questions: secret-api-exception — Rota da API com exceção estreita no §7
- F3 [structured_selection] open-questions: mysql-app-user-legacy-root-new — Usuário do app nos existentes, usuário próprio nos novos
- F4 [structured_selection] open-questions: pg-show-with-warning-split-new — Mostrar com aviso; separar nos apps novos
- F5 [structured_selection] open-questions: cred-own-user-rw — Um usuário próprio por banco, leitura e escrita
- F6 [structured_selection] proposed-solution: removed-own-list-keep — Lista própria, guardada até o dono apagar
- F7 [structured_selection] open-questions: restore-safe-owner — Só cópias do Play, app parado, só o dono
- F8 [structured_selection] open-questions: services-engine-view — Visão própria do Docker, escolhida pelo motor
- F9 [structured_selection] open-questions: slices-one-feature — Uma feature, três fatias em ordem
- F10 [structured_selection] open-questions: redis-list-only — Listar em Serviços; abrir fica para depois
- F11 [legacy_recommendation] proposed-solution: legacy-recommendation — Registrar em Proposed solution, item 2, três regras: privilégios padrão e permissões nas sequências para as tabelas que o app criar depois; senha pela entrada padrão do `docker exec -i`, nunca no argumento; criação idempotente ou com a senha já em SCRAM, para nada ir ao registro do contêiner.
- F12 [legacy_recommendation] additional-files: legacy-recommendation — Tratar o `contrato.md` como fonte. Tirar `database_moved` como código do contrato: o Play pede acesso de novo e recebe o endereço novo, e "reconectando…" é só texto da tela do Play. Alinhar o item 7 da recomendação para incluir `state`.
- F13 [legacy_recommendation] proposed-solution: legacy-recommendation — Cada pedido de acesso, download de cópia e restauração deixa uma linha na auditoria (quem, quando, qual banco, por qual porta de entrada), sem nenhum segredo. O contrato diz o limite de acessos simultâneos por banco, ou declara que não há limite.
- F14 [legacy_recommendation] open-questions: legacy-recommendation — Versionar o original, byte a byte, em `.aioson/docs/integrations/play-online-vps-contract.md`, e conferir o sha256 nos dois QAs. Fechar a pergunta 9 como resolvida.

## Approved Source References

- PROM-10
- PROM-13
- .aioson/briefings/vps-app-databases/solution-options.md
- apps/core/src/docker/app-engine.ts:169
- scripts/vps/install-docker-engine.sh:556
- PROM-05
- PROM-06
- PROM-12
- PROM-15
- SRC-002
- .aioson/briefings/vps-app-databases/contrato.md
- PROM-11
- apps/core/src/docker/app-backing-services.ts:103
- PROM-04
- apps/core/src/docker/app-backing-services.ts:102
- PROM-02
- apps/core/src/sql-workbench/workbench-users.ts:23
- apps/core/src/sql-workbench/write-grants.ts:5-18
- PROM-03
- apps/core/src/play-channel/remove.ts:63
- .aioson/briefings/vps-app-databases/telas.md
- PROM-08
- PROM-09
- apps/core/src/cli/config.ts:66
- apps/panel/components/features/services/DatabaseServersSection.tsx:56-58
- apps/core/src/docker/app-backing-services.ts:102,114-115,119
- apps/core/src/audit/types.ts
- PROM-17
- .gitignore:87

## Findings

- F1 [pending-decision/high/blocking] (accepted) proposed-solution: Como o painel e o Play Desktop chegam a um banco que não publica porta (perguntas 1, 8 e 11). Conferido no código: a rede do app nasce como ponte comum, sem `--internal` (`apps/core/src/docker/app-engine.ts:169`), e os scripts do instalador não restringem o encaminhamento do SSH (nenhum `PermitOpen` ou `AllowTcpForwarding` em `scripts/`), então um `ssh -L` para o IP do contêiner não é barrado pela configuração do `sshd`. O que falta provar é o firewall: as versões novas do Docker descartam pacotes de fora da máquina para portas não publicadas, mas o tráfego que nasce na própria VPS (o `sshd` e o core em `--network host`) não passa por essa regra. Isso precisa de prova na bancada `docker/dev-vps` e na VPS Locaweb antes de o PRD fechar a opção.
- F2 [pending-decision/high/blocking] (accepted) open-questions: Pergunta 3: o §7 do contrato proíbe senha de banco dos apps em resposta da API (SRC-002 `:256-264`). Abrir uma exceção muda uma regra, não é só acréscimo, e por isso o contrato precisa da palavra do dono. A forma B usa a sessão de terminal, que o §3 já permite, mas essa sessão é um terminal com shell de login e a saída passa pelo vigia do terminal do Play (`src-tauri/src/remote/session.rs:176,192-204` no `aioson-play`).
- F3 [risk/high/blocking] (accepted) open-questions: A recomendação para MySQL (pergunta 4: usar o usuário do app como credencial da Bancada) contradiz duas regras do próprio briefing. (1) A exceção do §7 diz que a rota de acesso devolve "nunca a senha do app" (`contrato.md` §5), mas num MySQL existente a credencial da Bancada seria justamente a do app. (2) "Trocar senha na Bancada" (`contrato.md` §3) trocaria a senha do app e derrubaria o `DATABASE_URL` do `.env`. E a frase "o root não é recuperável" é frágil: a imagem oficial do MySQL, com `MYSQL_RANDOM_ROOT_PASSWORD=yes`, imprime a senha gerada no próprio registro do contêiner, e o contêiner do banco registra no `journald` do host (`app-backing-services.ts:103,114-115`; `install-docker-engine.sh:482`). Se a prova na bancada confirmar, a senha de root dos bancos MySQL existentes já está num registro, o que fere PROM-12. Esse defeito do motor é registrado como observação; aqui o que importa é a regra do MySQL.
- F4 [pending-decision/high/blocking] (accepted) open-questions: Pergunta 6: no PostgreSQL, o `DATABASE_URL` do app usa o superusuário do contêiner (`app-backing-services.ts:102`). "Mostrar credencial do app" (PROM-04) entregaria ao dono uma credencial capaz de rodar comandos no contêiner, o que esbarra em PROM-11 ("a do administrador nunca sai").
- F5 [pending-decision/high/blocking] (accepted) open-questions: Pergunta 2: qual credencial cada porta de entrada usa. Hoje os usuários `aioson_wb_*` só nascem no servidor do próprio Play (`apps/core/src/sql-workbench/workbench-users.ts:23,55-57`). O lacre de escrita de 10 minutos (`write-grants.ts:5-18`) vale para qualquer chave do catálogo, mas só no painel: um programa de fora com usuário de leitura e escrita não passa pelo lacre.
- F6 [pending-decision/high/blocking] (accepted) proposed-solution: A recomendação 5 põe a cópia feita na remoção do app na mesma lista do serviço de dumps. Essa lista apaga tudo com 7 dias (`apps/core/src/dumps/dump-service.ts:14-20,150-152`). Hoje a cópia da remoção não tem prazo nenhum (`apps/core/src/play-channel/remove.ts:63`). Juntar as duas faria a única cópia de um app removido sumir em uma semana. Além disso, depois da remoção a linha `app_databases` some (decisão pré-feita: hard delete). A cópia não tem mais um banco onde aparecer, nem a chave `app:` para `GET /databases/{key}/backups`. Mesmo assim `telas.md` §3 a mostra dentro de "Cópias de Teste CRUD". E restaurar essa cópia não tem destino enquanto o app não for publicado de novo.
- F7 [pending-decision/medium/blocking] (accepted) open-questions: Pergunta 5 (restauração). O painel tem dono e co-administrador, e os dois entram na Bancada hoje (`apps/core/src/api/routers/sql-workbench.ts:15`; `app-databases.ts:11`). Restaurar é a ação de maior estrago da feature (R7).
- F8 [pending-decision/medium/blocking] (accepted) open-questions: Pergunta 7: a página Serviços numa VPS Docker. A visão `systemd` ainda vale na instância hospedada e na imagem de release. O motor já é conhecido pelo código (`AIOSON_RUNTIME_ENGINE`, `apps/core/src/cli/config.ts:66,81-85`), mas a página não o usa.
- F9 [pending-decision/medium/blocking] (accepted) open-questions: Pergunta 10 (fatiamento). Bancada, cópia, restauração, Serviços e contrato numa entrega só atrasam o primeiro acesso aos dados (R10). Fatiar dentro da mesma feature mantém PROM-03 (restaurar) obrigatório. Partir em features separadas transforma restauração e Serviços em promessas adiadas, e isso exige sua aprovação explícita.
- F10 [scope-suggestion/low] (accepted) open-questions: Pergunta 13: os contêineres `aioson-app--redis` existem e o Play Desktop tem tela de Redis. PROM-08 pede que Serviços diga o que roda, e isso inclui o Redis. Abrir o Redis pela Bancada não tem promessa no pedido.
- F11 [gap/medium] (accepted) proposed-solution: O usuário da Bancada no PostgreSQL (recomendação 2) tem três lacunas que o PRD deve fechar como regra. (1) As tabelas que as migrações do app criarem depois (Prisma, rodando como o usuário do app) ficam invisíveis para ele, a menos que haja privilégio padrão para o dono das tabelas, ou que as permissões sejam refeitas a cada abertura. O mesmo vale para as sequências, sem as quais um INSERT pela Bancada falha. (2) A senha desse usuário precisa entrar no contêiner pela entrada padrão do `docker exec -i`, nunca como `psql -c` no argumento (PROM-12), como já se faz no `docker run` (`app-backing-services.ts:119`). (3) Um `CREATE ROLE … PASSWORD` que falha (por exemplo, papel já existente) ecoa o comando inteiro no registro do contêiner, que vai para o `journald` do host (`app-backing-services.ts:114-115`). A criação deve ser idempotente, ou mandar a senha já no formato SCRAM.
- F12 [ambiguity/low] (accepted) additional-files: Os arquivos anexos divergem entre si. O código `database_moved` aparece no risco R2, em `solution-options.md` (objeto "Acesso pelo túnel") e em `telas.md` §5, mas falta na tabela de códigos de erro do `contrato.md` §4, que só diz que o Play "recebe outro" endereço. A lista de campos novos de `GET /data` também difere: o item 7 da recomendação traz `key`, `engine_version`, `size_bytes` e `can_open`; o `contrato.md` §1 acrescenta `state`.
- F13 [gap/medium] (accepted) proposed-solution: Só "Mostrar credencial" no painel tem trilha de auditoria prevista. Pedir acesso pela API do túnel, baixar uma cópia (pelo painel ou pelo túnel) e restaurar não dizem se deixam linha na auditoria. O contrato também não diz quantos acessos simultâneos a VPS aceita (pergunta 12).
- F14 [gap/low] (accepted) open-questions: Pergunta 9: hoje só existe uma cópia antiga do contrato em `researchs/`, que o git ignora (`.gitignore:87`), e ela já está atrás do original (commit `d6eda7d6` do `aioson-play`). A pergunta é marcada como decisão, mas tem uma resposta óbvia e baseada em evidência.

## Applied Changes

- proposed-solution: text changed
- open-questions: text changed
- additional-files: text changed

## Skipped Changes

- None

## Unresolved Comments

- None

## Blocking Items

- None
