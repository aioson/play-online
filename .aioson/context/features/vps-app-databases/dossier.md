---
feature_slug: vps-app-databases
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-12-01T05:46:10.285Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-12-01T05:46:10.285Z
---
## Why


**Quem:** a pessoa dona da VPS, leiga, que publica apps pelo Play Desktop. Também quem dá suporte a
ela, e o próprio dono do produto ao testar.

**JTBD:** quando meu app está no ar e algo parece errado nos dados (um cadastro sumiu, um campo veio
vazio, quero conferir o que o app gravou), quero ver e corrigir o banco desse app do jeito que eu já
sei. Pode ser pelo painel, pelo gerenciador de bancos do Play ou pelo programa que eu uso
(DBeaver, Workbench, TablePlus). Assim não dependo de SSH, de linha de comando nem de alguém que
entenda de Docker.

**Dor observada (01/12/2026):**

1. O banco do app existe e funciona, mas nenhuma das três portas de entrada chega nele:
   - a Bancada nem o lista;
   - o Play Desktop só mostra o nome;
   - um programa externo não tem porta nem senha.
2. Os atalhos que existem enganam:
   - "Baixar dump" aponta para o banco errado;
   - a página Serviços manda rodar um instalador que não resolve nada;
   - a página mostra o MariaDB da plataforma sem explicar que ele não é do dono.
3. Não existe restauração em lugar nenhum. A cópia que a remoção de um app faz fica presa no disco da
   VPS, sem jeito de baixar.

**Contorno atual:** nenhum que um leigo consiga fazer. O caminho exigiria entrar por SSH como root,
descobrir o contêiner e rodar `docker exec … psql`, ou ler a senha no `.env` do app.

**Custo de não fazer:**

- O primeiro app real em produção fica sem nenhum meio de suporte aos dados.
- A promessa do PRD da ponte ("como no Dokploy") falha no ponto em que o Dokploy é mais usado: o
  Dokploy expõe porta externa de banco (`researchs/dokploy/docs/05-gaps-adicionais.md:308`), e aqui não
  há nem a Bancada.

## What


O dono fixou o resultado: três portas para o mesmo banco, a página Serviços dizendo a verdade, e as
regras que não mudam. Os caminhos ainda estão em aberto. Comparação completa em
`solution-options.md`. Esboço das telas em `telas.md`. Mudança proposta no contrato em `contrato.md`.

### Recomendação (para o @product pesar)

1. **Como se chega ao banco: sem publicar porta nenhuma.**
   - O core alcança o contêiner pelo IP dele na rede do app. O core roda na rede do host, e o host
     alcança as redes de ponte do Docker. O IP é consultado com `docker inspect` a cada abertura,
     porque muda quando o contêiner reinicia.
   - O Play Desktop recebe pela API o endereço interno (IP do contêiner e porta 5432/3306) e abre um
     `ssh -L 127.0.0.1:<local>:<ip>:<porta>` só para aquele banco. Isso é a opção (b) do pedido.
   - Nada fica escutando na VPS, nada fica rodando à toa e nenhum contêiner é recriado.
   - Recusadas: a opção (a) recria o contêiner e deixa um `docker-proxy` residente por banco. A (c)
     põe um proxy no core que não resolve nada que a (b) não resolva.
2. **Qual credencial: um usuário próprio por banco para a Bancada, o Play e os programas de fora.**
   Nunca o administrador, e o do app só quando o dono pede para ver.
   - **PostgreSQL:** o Play cria dentro do contêiner um papel limitado ao banco do app, com acesso de
     leitura e escrita às tabelas. Cria pelo socket local do contêiner (`docker exec`), sem precisar
     da senha do superusuário. A senha fica cifrada como as `workbench_credentials` de hoje.
   - **MySQL:** o usuário do app já é limitado ao banco, e o root não é guardado. A recomendação é
     usar o próprio usuário do app como credencial da Bancada nos contêineres existentes. Ver a
     pergunta 4.
3. **A senha chega ao Play Desktop por uma rota nova e estreita da API do túnel.** A rota é
   `POST /databases/{key}/access`. Ela devolve o endereço interno, o usuário e a senha do usuário da
   Bancada, nunca a do app. A resposta não fica em registro, não é guardada no disco da VPS e só sai
   com o Bearer.
   - Isso abre uma exceção no §7 do contrato, que hoje proíbe senha de banco em resposta da API.
   - Não é só acrescentar um campo: é decisão do dono (pergunta 3).
   - A alternativa é o Play buscar a senha pela sessão de terminal, que o §3 já permite.
4. **Bancada no painel.**
   - Uma origem nova no catálogo, "Banco de app (contêiner)", para as linhas `app_databases` com
     `kind: 'container'`.
   - Cada banco mostra motor, versão, tamanho e app dono.
   - Tudo o que a `bancos-gerenciados` já entrega vale igual: árvore, consultas, edição de células,
     lacre de escrita com confirmação, consultas salvas e limites de resultado.
   - O banco da plataforma (`aioson-db`) continua oculto, com uma linha que diz por quê.
5. **Cópia e restauração pelo serviço de dumps que já existe.**
   - Corrigir o `dumpTargets` para fazer o dump dentro do contêiner do app.
   - Pôr a cópia da remoção na mesma lista, para ela poder ser baixada.
   - Baixar pelo painel (link de 15 minutos, que já existe) e pela API do túnel.
   - Restaurar só a partir de uma cópia que o próprio Play fez, com uma cópia automática antes,
     confirmação forte e o app parado durante a restauração (pergunta 5).
6. **Página Serviços com uma visão própria do motor Docker**, escolhida por `AIOSON_RUNTIME_ENGINE`.
   - "Plataforma": proxy, painel, core, Auth, portal e banco da plataforma, cada um com estado e
     memória.
   - "Apps": cada app com o contêiner dele, o banco e o Redis, cada um com estado, memória e link
     para a Bancada.
   - Uma frase explica que o banco da plataforma guarda o painel e o Auth e não tem credencial para
     o dono.
   - A visão atual (`systemd`) fica para a instância hospedada e a imagem de release, onde ainda vale.
7. **Contrato com o Play Desktop**, documentado nos dois repositórios:
   - `GET /data` ganha campos opcionais: `key`, `engine_version`, `size_bytes`, `can_open`.
   - Duas rotas novas: pedir acesso e baixar cópia.
   - Uma regra de ciclo de vida: o acesso vale enquanto o Play estiver aberto.
   - Os códigos de erro novos.
   - Cada critério de aceite leva `target_repo` (este repositório ou `C:\dev\aioson-play`).
   - A implementação no Play Desktop vira feature própria no `aioson-play`.

### Alternatives considered (fora da recomendação)

- **Ensinar o dono a usar o túnel SSH do próprio DBeaver.** O DBeaver e o TablePlus sabem abrir
  túnel SSH sozinhos. Mas a chave SSH do Play é cifrada com uma frase que só o cofre do sistema
  conhece (`src-tauri/src/vps/keys.rs:5-9`). Copiar essa chave para outro programa quebraria a
  garantia, e o leigo não sabe montar um túnel.
- **Abrir a porta do banco para a internet**, como faz a "porta externa" do Dokploy. Fere a regra
  "banco nunca aberto na internet".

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

_(39 older Agent Trail entries, 2026-12-01 to 2026-12-03, are in [dossier-trail-archive.md](dossier-trail-archive.md); phases they name: 1, 2, 3, 4, 5, 6, 7. Read it for an earlier phase's evidence, verdict or decision.)_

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

## Revision Requests

_(vazio — populado a partir da Phase 2)_
