# Refinement Report — bancos-gerenciados

- Source briefing: .aioson/briefings/bancos-gerenciados/briefings.md
- Feedback: .aioson/briefings/bancos-gerenciados/refinement-feedback.applied-round1.json
- Source hash: 22bb58eeef35614a34773441d4d1a4caa95cb30d09cfce10c0c5384aa5c1fd4d
- Applied hash: 28a982c16528cff1f16f064597e098a0c99ae67847f2adf3595da36f9c61a30c
- Status: applied
- Round: 1
- Next action: build_prototype
- Approved review authority: binding

## Approved Review Decisions

- F1 [structured_selection] themes: bancada-primeiro — Bancada primeiro, servidores depois | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F2 [structured_selection] open-questions: so-vps — Só no VPS | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F3 [structured_selection] proposed-solution: socket-lista-fixa — Auxiliar root por socket, lista fixa | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F4 [structured_selection] context: emendar-regra — Emendar a regra | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F5 [structured_selection] proposed-solution: dono-coadmin-reauth — Dono e co-admin, reautenticação na escrita | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F6 [structured_selection] risks: ocultos-recusados — Ocultos e recusados | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F7 [structured_selection] open-questions: so-conhecidos — Só bancos que o Play conhece | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F8 [structured_selection] open-questions: dump-antes-destrutivo — Dump automático antes de ação destrutiva | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F9 [structured_selection] open-questions: recusar-preservar — Recusar com apps, preservar dados | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F10 [structured_selection] proposed-solution: dois-servidores — Dois servidores, como o desktop | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F11 [structured_selection] open-questions: manter-legado — Continuam como hoje | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F12 [structured_selection] open-questions: env-example — Pelo .env.example | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F13 [structured_selection] open-questions: sem-test — Não | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F14 [structured_selection] proposed-solution: prototipo-completo — Bancada, Serviços e etapa do assistente | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F15 [legacy_recommendation] identified-gaps: legacy-recommendation — Corrigir o G4: o enum já tem as ações do banco do app e do módulo em container. Faltam ações para instalar, reiniciar e desinstalar servidor, liberar escrita, executar escrita ou DDL pela bancada, flush do Redis e mudança de usuário ou permissão. | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F16 [legacy_recommendation] open-questions: legacy-recommendation — Manter a pergunta 10 como research-able, dono @sheldon: confirmar as versões nas três distribuições e o mecanismo do segundo Redis antes do plano, e registrar em researchs/. | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).
- F17 [structured_selection] proposed-solution: sinais-atencao — Sinais de atenção dos servidores | rationale: Opção recomendada, escolhida pelo dono na revisão da rodada 1 (12/out/2026).

## Approved Source References

- C:\dev\playapps
- .aioson/briefings/bancos-gerenciados/briefings.md
- C:\dev\playapps (levantamento de 12/out/2026)
- .aioson/context/done/banco-do-app/prd-banco-do-app.md
- apps/hosting/src/provisioner.ts
- docker/release/entrypoint.sh
- scripts/install.sh
- .aioson/context/prd-play-online-refoundation.md
- .aioson/briefings/play-vivo/briefings.md
- apps/core/prisma/schema.prisma
- apps/core/src/app-database/connection-tester.ts
- apps/core/src/api/routers/databases.ts
- researchs/play-desktop-bancos-gerenciados/summary.md
- apps/core/src/database-services/provisioner.ts
- .aioson/context/identity.md
- .aioson/briefings/auth-servico-embarcado/briefings.md

## Findings

- F1 [pending-decision/high/blocking] (accepted) themes: A pergunta 19 (demanda real) foi respondida pelo levantamento de C:\dev\playapps em 12/out/2026. Dos 30 apps, 7 usam Prisma com provider mysql (a-email-marketing, aioson-crm, engenheiro, erp-provedor, flow-deck, mei-services, teste) e 1 usa sqlite. Nenhum usa PostgreSQL. Nenhum declara REDIS_URL ou PROJECT_*_REDIS_URL no .env.example, e nenhum depende de bullmq, ioredis ou redis no package.json. O MariaDB do Play já atende os 7 apps MySQL pelo banco-do-app. Assim, a Onda 1 do briefing (caminho com root, PostgreSQL e Redis) não tem hoje nenhum app local que a use, enquanto a bancada (Onda 2) já serve os 7.
- F2 [pending-decision/high/blocking] (accepted) open-questions: Pergunta 1: o banco-do-app funciona no VPS, na instância hospedada e na imagem de release. Para a instância hospedada, o Play roda em container sem apt e sem root; só o hosting cria contêineres ao lado (apps/hosting/src/provisioner.ts:111,839-845). A imagem de release recusa PostgreSQL como banco do Play (docker/release/entrypoint.sh:644-653). O PRD não fecha os critérios de aceite da instalação sem saber em quais formas ela vale.
- F3 [pending-decision/high/blocking] (accepted) proposed-solution: Pergunta 2: o core roda como usuário sem privilégio, sob NoNewPrivileges=true, e o sudo nunca eleva (scripts/install.sh:985-996). Hoje o único privilégio concedido ao painel é reiniciar o Auth, por uma unit de socket com comando fixo (ADR-ase-04). A D1 promete instalar o servidor que falta ali mesmo no assistente, o que exige um caminho com root. Esse caminho também precisa esperar o apt ocupado num VPS novo (risco 13).
- F4 [pending-decision/high/blocking] (accepted) context: Pergunta 4: a RULE-refound-04 é uma invariante da refundação: 'O painel não embute IDE/terminal de desenvolvimento' (.aioson/context/prd-play-online-refoundation.md:134). A D3 traz um editor SQL livre e um console Redis. Sem uma emenda escrita, a revisão do Sheldon ou do QA pode barrar a bancada. O play-vivo já emendou a regra para os jobs de servidor ('sem terminal interativo').
- F5 [pending-decision/high/blocking] (accepted) proposed-solution: Pergunta 3: no desktop, a bancada é uma janela local que só o dono abre, e travar o Play revoga as sessões (aioson-play src-tauri/src/database/authorization.rs:23-47). No VPS, o painel é exposto à internet. A RULE-bda-09 dá as ações de banco ao dono e ao co-administrador, e o 2FA do painel é opcional (apps/core/prisma/schema.prisma:355-359). Sem decidir quem entra e com que reautenticação, o PRD não escreve os critérios de segurança da bancada.
- F6 [pending-decision/high/blocking] (accepted) risks: Pergunta 5: no VPS padrão, o MariaDB dos apps é o mesmo que guarda aioson_play_online e o banco do Auth, e o usuário do Play tem GRANT ALL PRIVILEGES ON *.* WITH GRANT OPTION (scripts/install.sh:497). Na visão do servidor, um drop ou uma revogação nesses bancos derruba o painel ou o login de todos os apps.
- F7 [pending-decision/medium] (accepted) open-questions: Pergunta 6: o desktop salva perfis de conexão para qualquer host, inclusive VPS remota (aioson-play src-tauri/src/database/driver.rs:28-35). No VPS, um perfil livre faz o painel abrir conexões a partir da rede do provedor, inclusive para endereços internos. O testador de conexão do banco-do-app já resolve o DNS e checa o IP antes de conectar (apps/core/src/app-database/connection-tester.ts:1-2).
- F8 [pending-decision/high] (accepted) open-questions: Pergunta 7: o desktop não tem dump nem restauração; apagar um banco só pede a marca 'já exportei'. No VPS, a bancada permite drop, flush e escrita em bancos de produção. O módulo legado em container já tem backup por pg_dump e mysqldump (apps/core/src/api/routers/databases.ts:343-412), e o banco-do-app adiou o backup antes de atualizar.
- F9 [pending-decision/medium] (accepted) open-questions: Pergunta 8: o desktop diverge por motor ao desinstalar. O MySQL e o PostgreSQL removem só o programa e preservam os dados; o Redis apaga programa, dados, vínculos e segredos (aioson-play src-tauri/src/services/managed_redis.rs:512-544). Sem uma regra única, desinstalar um servidor no VPS pode apagar dados de produção sem aviso.
- F10 [pending-decision/medium] (accepted) proposed-solution: O briefing copia do desktop dois servidores Redis: cache com despejo LRU sem persistência e fila sem despejo com AOF (aioson-play src-tauri/src/services/managed_redis_config.rs:103-114). Num VPS de 1 a 2 GB, isso é um processo a mais (risco 7). O BullMQ exige maxmemory-policy noeviction e avisa quando a política é outra; um servidor só com LRU pode despejar jobs. Os nomes das quatro variáveis do desktop continuam valendo em qualquer opção, mesmo apontando para o mesmo servidor.
- F11 [pending-decision/medium] (accepted) open-questions: Pergunta 9: o módulo de bancos em container da fase Dokploy (apps/core/src/database-services/) continua listando, usando e removendo os bancos já criados, por decisão do banco-do-app. Com servidores instalados pelo painel, o card do app passa a ter quatro origens de banco (risco 10).
- F12 [pending-decision/medium] (accepted) open-questions: Pergunta 12: o banco-do-app detecta a necessidade de banco pelo DATABASE_URL no .env.example ou pelo schema Prisma (BR-bda-01) e adiou o campo de banco no manifest, porque ele muda o contrato com o aioson.com e o desktop. No desktop, o Redis é vinculado pelo dono, e o manifest não tem campo de Redis (researchs/play-desktop-bancos-gerenciados/summary.md §2).
- F13 [pending-decision/low] (accepted) open-questions: Pergunta 13: o desktop cria, para cada app, uma cópia {nome}_test com usuário próprio (aioson-play src-tauri/src/services/managed_mysql_bindings.rs:109-180). No VPS, o servidor é de produção, e o banco-do-app cria um banco por app (RULE-bda-02).
- F14 [pending-decision/high] (accepted) proposed-solution: Pergunta 15: a bancada é a superfície mais densa que o painel já teve (árvore de schema, editor em abas, grid editável, visão do servidor, navegador de chaves Redis). O .aioson/context/identity.md (Tinta & Ouro) fixa tokens e peles, mas não existe padrão de grid nem de editor no painel. O verify:artifact já avisa que o briefing:approve recusa enquanto não houver protótipo ou a declaração prototype: not_applicable. O painel tem shell móvel (painel-peles), e um grid de SQL não cabe em 360 px.
- F15 [ambiguity/medium] (accepted) identified-gaps: O G4 diz que 'o enum AuditAction não tem nenhuma de banco'. O repositório contradiz isso: o enum já tem app_database_create, app_database_migrate e app_database_remove (banco-do-app, apps/core/prisma/schema.prisma:131-133) e paas_database_create, paas_database_destructive_action e paas_database_backup (90-92).
- F16 [gap/low] (accepted) open-questions: Pergunta 10 (versões dos pacotes) pode ser fechada pelo Sheldon, sem o dono. O install.sh mira Ubuntu 22.04, Debian 12 e Ubuntu 24.04 (scripts/install.sh:4). Hipótese a confirmar: os pacotes trazem PostgreSQL 14, 15 e 16 e Redis 6.0 ou 7.0, todos com ACL (Redis 6+), e o pacote do Redis traz a unit modelo redis-server@.service para o segundo servidor.
- F17 [scope-suggestion/low] (accepted) proposed-solution: A página Serviços do Auth abre pelos sinais de atenção (serviço fora, banco indisponível; F13 do auth-servico-embarcado), mas o briefing não diz o que o dono vê quando um servidor de banco cai ou o Redis chega perto do teto de memória. Os apps dependentes falham, e o dono só descobre pelo app. O desktop ainda abre o banco num cliente externo; no VPS, o equivalente é um túnel SSH, que hoje exige saber porta e credencial.

## Applied Changes

- context: text changed
- proposed-solution: text changed
- themes: text changed
- risks: text changed
- identified-gaps: text changed
- sources: text changed
- open-questions: text changed

## Skipped Changes

- None

## Unresolved Comments

- None

## Blocking Items

- None

## Post-apply Corrections

- 2026-10-12, @planner, autorizado pelo dono: a fonte do PROM-06 no Source Promise Map passou de "D1 (dono, 12/out/2026)" para "conversa direta (dono, 12/out/2026) + D1", na forma do PROM-02 e do PROM-05, para o lint de linhagem (`source_promise_source_missing`) aceitar a origem conversacional. Nenhuma decisão, promessa ou intenção mudou. Applied hash anterior: 9dd9f0a746c0dcaf355b050731e924b940af1aa10ae4089bb7e056cf67dd4336; o campo acima traz o hash do briefing corrigido.
