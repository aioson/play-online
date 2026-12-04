---
slug: vps-app-databases
created_at: 2026-12-01
updated_at: 2026-12-01
source_plans: ["plans/vps-app-databases-briefing-prompt.md", "researchs/play-online-vps-contract-2026-11-29/play-online-vps-contract.md"]
---

# Briefing — Bancos dos apps na VPS

## Context

Em 01/12/2026 o dono testou a cadeia inteira numa VPS real: Locaweb de 1 GB, Ubuntu 24.04, Play Online
v0.1.0-rc.3 no motor Docker, instalado pelo Play Desktop. O app de teste "Teste CRUD" (Node + Express +
React + Prisma/PostgreSQL) foi publicado pelo canal "Do Play" e abre em `https://teste.aioson.com`. O app
grava no banco, mas o dono não tem nenhum jeito de ver esse banco (SRC-001, "De onde vem").

Duas features anteriores tocam o assunto e explicam por que a lacuna existe:

- `bancos-gerenciados` (em andamento) entregou a **Bancada** do painel (Dados › Bancada) para bancos
  do servidor do Play, de servidores instalados pelo painel (`apt` + `systemd`) e de contêineres
  antigos com porta publicada. Ela foi desenhada antes do motor Docker.
- `play-desktop-vps-bridge` (em andamento) virou a mesa: o Docker passou a ser o único motor numa VPS
  (RULE-pdvb-18, `.aioson/context/prd-play-desktop-vps-bridge.md:273`), cada banco de app nasce num
  contêiner próprio (D1, `:52`) e nada além do proxy escuta fora de `127.0.0.1` (RULE-pdvb-01, `:256`).
  Os bancos do sistema (`apt` + `systemd`) da `bancos-gerenciados` deixaram de nascer numa VPS (`:88`).

O resultado é que a Bancada e a página Serviços continuam falando do mundo anterior, e os bancos que o
motor Docker cria não aparecem em lugar nenhum.

### O que existe hoje (conferido no código em 01/12/2026)

**O banco do app no motor Docker**

- O contêiner `aioson-app-<slug>-db` roda só na rede `aioson-app-<slug>`, sem `-p`
  (`apps/core/src/docker/app-backing-services.ts:108-121`; o cabeçalho diz "never published on a
  port", `:9-10`). Motores: PostgreSQL 14 a 17 e MySQL 8.0/8.4, imagem fixada por digest
  (`apps/core/src/docker/image-lock.ts:14-28`).
- A senha é `randomBytes(24)` (`app-backing-services.ts:64`), passa ao `docker run` pelo ambiente do
  processo, nunca por argumento (`:119`), e fica só no `.env` do app como `DATABASE_URL`, em texto,
  modo `0600` (`apps/core/src/lifecycle/runners/env-writer.ts:15`). Nas publicações seguintes é relida
  por `docker inspect` (`app-backing-services.ts:95`).
- **PostgreSQL:** o usuário do app é o `POSTGRES_USER` da imagem oficial, ou seja, o superusuário
  daquele contêiner (`:102`). **MySQL:** `MYSQL_USER` limitado ao banco, com a senha de root aleatória
  e nunca guardada (`MYSQL_RANDOM_ROOT_PASSWORD=yes`, `:103`).
- Os contêineres de banco e de Redis não têm limite de memória; só o do app tem 512 MB
  (`apps/core/src/docker/app-engine.ts:28,176,183-184`).
- A publicação grava `app_databases` com `kind: 'container'`, host = nome do contêiner, sem senha
  (`apps/core/src/play-channel/publish.ts:294-298`).
- O core roda com `--network host` (`scripts/vps/install-docker-engine.sh:556`) e não está na rede do
  app: não resolve `aioson-app-<slug>-db` pelo nome. Ele só alcançaria o contêiner pelo IP.

**A Bancada**

- Foi desenhada para abrir cada banco com uma credencial limitada àquele banco
  (`apps/core/src/sql-workbench/connection-resolver.ts:14-25`).
- **O catálogo descarta o banco do canal Play.** `recordEntry` devolve `null` para qualquer `kind`
  que não seja `play_server`, `installed_server` ou `external`
  (`apps/core/src/sql-workbench/database-catalog.ts:208`). O `container` gravado pela publicação cai
  fora, e `findForApp` não volta para outro caminho quando a linha existe (`:168-170`).
- A origem `container` do catálogo é outra coisa: linhas antigas de `database_services`
  (`:91-94,120-122`). Para elas, o resolvedor exige uma porta publicada em `127.0.0.1`; sem ela, cai em
  `container_unpublished` (`connection-resolver.ts:113-115`).
- Os usuários `aioson_wb_*` (`apps/core/src/sql-workbench/workbench-users.ts:23,55-57`) só sabem
  nascer no servidor do próprio Play (`serverKey='play'` fixo, cliente admin do `DATABASE_URL` do core).
  Não alcançam um contêiner de app.
- O lacre de escrita de 10 minutos (`write-grants.ts:5-18`) não depende do motor e serve para qualquer
  chave do catálogo. Os limites de resultado (`result-limits.ts:1-8`) também.
- Cada comando abre uma conexão e fecha (`drivers/session.ts:4-7`). Não há proxy nem processo
  residente da Bancada.

**Cópias**

- O serviço de dumps grava em `<installRoot>/dumps` (pasta `0700`, arquivos `0600`), guarda 7 dias e
  abre download por 15 minutos (`apps/core/src/dumps/dump-service.ts:11-21,141-148`; rota
  `apps/core/src/dumps/download-route.ts:8-12`; painel `apps/panel/app/api/dumps/download/route.ts:30`).
- **Defeito:** para uma linha `app_databases` que não seja `external` nem `installed_server`, o
  `dumpTargets` manda o dump para o servidor do Play (`apps/core/src/app-database/app-database-service.ts:779`).
  No motor Docker, "Baixar dump" tentaria um `mysqldump` de um banco com esse nome no MariaDB da
  plataforma, não no contêiner do app.
- **Outro defeito do mesmo tipo:** o cartão do banco no app trata `container` como `play_server`, com
  a chave `app:<slug>` que o catálogo não conhece (`app-database-service.ts:969,973`).
- Remover um app pelo motor Docker já copia o banco por `docker exec … pg_dump`/`mysqldump` para
  `<stateDir>/backups/<slug>-<data>/` e devolve `backup_path` (`apps/core/src/play-channel/remove.ts:62-73,106-114`;
  `apps/core/src/play-api/routes/apps.ts:44-47`). Esse arquivo não tem rota de download.
- **Restaurar não existe** em nenhum dos dois repositórios: nem no painel (só comentários em
  `apps/core/src/dumps/sql-dump.ts:14,17`), nem no gerenciador de bancos do Play Desktop.

**A página Serviços numa VPS Docker**

- Mostra a seção de servidores de banco (`apt` + `systemd`, lidos por `systemctl`,
  `apps/core/src/db-servers/systemd.ts:14-17,37`) e o cartão do Auth
  (`apps/panel/app/(panel)/services/page.tsx:22-39`).
- A frase "Este VPS foi instalado antes dos servidores de banco: rode o install.sh de novo" é
  `services.servers.form.legacy` (`apps/panel/i18n/messages/pt-BR.json:731`). Aparece quando
  `installForm` vale `legacy_vps` (`apps/panel/components/features/services/DatabaseServersSection.tsx:56-58`).
  Isso acontece porque o instalador Docker não define `PLAY_INSTALL_FORM` nem monta o socket do
  auxiliar de bancos (`apps/core/src/db-servers/install-form.ts:13-16`). Numa VPS Docker o conselho
  está errado: rodar o `install.sh` de novo não instala servidor nenhum.
- O motor é conhecido pelo código: `AIOSON_RUNTIME_ENGINE=docker` (`scripts/vps/install-docker-engine.sh:506`;
  `apps/core/src/cli/config.ts:66,81-85`; `apps/core/src/api/installation-health.ts:70,87`). Só a página
  Serviços não usa essa informação.
- O banco da plataforma é o contêiner `aioson-db` (MariaDB), na rede do host, em `127.0.0.1:3306`
  (`install-docker-engine.sh:504,594-597`). O Auth e o portal são os contêineres `aioson-auth` (3001) e
  `aioson-portal` (3100), ligados sob demanda (`apps/core/src/caddy/platform-addresses.ts:11-20,32-35`).
- O status do Auth vem de `/health` e `/ready`, com `systemctl` só como reserva
  (`apps/core/src/auth-service/monitor.ts:179-200,294`). No teste a tela mostrou "Parado / sem domínio";
  a OBS-9b9a78 do `aioson-play` registra que o endereço do Auth falha por espera curta.

**A API do túnel e o Play Desktop**

- A API escuta em `127.0.0.1:3004`, prefixo `/api/play-desktop/v1`, com Bearer comparado por hash
  (`apps/core/src/play-api/server.ts:25-27,50-54`; `play-api/credential.ts:10,18-25`).
- `GET /data` devolve só `{kind, name, app_id}` (`apps/core/src/play-channel/apps-view.ts:30-34,102-113`).
  Nenhuma rota de banco existe para o Play Desktop.
- No Play Desktop (`C:\dev\aioson-play`):
  - O túnel abre **dois** encaminhamentos fixos, API 3004 e painel 3003
    (`src-tauri/src/vps/tunnel.rs:31-32,74-79`). A lista é fixada quando o `ssh` nasce (`:182`).
  - Não há ControlMaster nem `-O forward` (busca vazia em `src-tauri/src`).
  - Sair da tela da VPS fecha todos os túneis (`src/hooks/useVpsStatus.ts:72-76`; `tunnel.rs:115-121`).
  - A tela "Bancos e dados" (AC-vps-48) é uma lista sem botões (`src/shell/components/vps/vps-data.tsx:34-49`).
  - O gerenciador de bancos fala PostgreSQL e MySQL (`src-tauri/src/database/driver.rs:17-23`).
    Guarda as senhas no cofre do sistema (`vault.rs:4-9,69-72`) e nunca as manda à interface
    (`database/mod.rs:3-5`).
  - Para abrir um banco de fora, ele só aceita três tipos de alvo: `managed`, `profile` e
    `managedServer` (`src/types/database-manager.ts:8-13`). Também não tem cópia nem restauração.
- **O contrato proíbe hoje o que o pedido quer.** O §7 do contrato diz que "senhas de banco e de
  Redis dos apps" nunca aparecem em registro, relato **nem resposta da API** (SRC-002 `:256-264`;
  original no `aioson-play` `:271-279`). O §3 diz que segredo só viaja pela sessão do terminal
  (original `:127-128`).
- **A cópia do contrato não está versionada aqui.** O arquivo
  `.aioson/docs/integrations/play-online-vps-contract.md` não existe neste repositório. A cópia mais
  nova daqui (`researchs/play-online-vps-contract-2026-11-29/`) fica numa pasta ignorada pelo git
  (`.gitignore:87`) e já está atrás do original, que ganhou a regra de kernel em 30/11 (commit
  `d6eda7d6` do `aioson-play`).

## Problem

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

## Proposed solution

O dono fixou o resultado: três portas para o mesmo banco, a página Serviços dizendo a verdade, e as
regras que não mudam. Os caminhos foram decididos na rodada 1 do @refiner (F1 a F14). Comparação em
`solution-options.md`. Esboço das telas em `telas.md`. Mudança proposta no contrato em `contrato.md`.

### Recomendação (aceita pelo dono na rodada 1)

1. **Como se chega ao banco: sem publicar porta nenhuma.**
   - O core alcança o contêiner pelo IP dele na rede do app. O core roda na rede do host, e o host
     alcança as redes de ponte do Docker. O IP é consultado com `docker inspect` a cada abertura,
     porque muda quando o contêiner reinicia.
   - O Play Desktop recebe pela API o endereço interno (IP do contêiner e porta 5432/3306) e abre um
     `ssh -L 127.0.0.1:<local>:<ip>:<porta>` só para aquele banco. Isso é a opção (b) do pedido.
   - Nada fica escutando na VPS, nada fica rodando à toa e nenhum contêiner é recriado.
   - Recusadas: a opção (a) recria o contêiner e deixa um `docker-proxy` residente por banco. A (c)
     põe um proxy no core que não resolve nada que a (b) não resolva.
   - **Decidido (F1).** Depende da prova da pergunta 8; se ela falhar, volta a (a) com o
     `userland-proxy` desligado no `daemon.json`.
2. **Qual credencial (decidido, F5): um usuário próprio por banco, leitura e escrita, para a Bancada, o Play e os programas de fora.**
   Nunca o administrador, e o do app só quando o dono pede para ver.
   - **PostgreSQL:** o Play cria dentro do contêiner um papel limitado ao banco do app, com acesso de
     leitura e escrita às tabelas. Cria pelo socket local do contêiner (`docker exec`), sem precisar
     da senha do superusuário. A senha fica cifrada como as `workbench_credentials` de hoje.
   - **Regras do papel no PostgreSQL (F11):** privilégio padrão e permissão nas sequências para as
     tabelas que as migrações do app criarem depois; a senha entra pela entrada padrão do
     `docker exec -i`, nunca no argumento; a criação é idempotente ou manda a senha já em SCRAM, para
     nada ir ao registro do contêiner.
   - **Superusuário do app no PostgreSQL (F4):** "Mostrar credencial do app" mostra com o aviso de que
     é o administrador daquele banco. Nos apps novos, a publicação separa o dono do servidor (senha
     nunca mostrada) do usuário do app; essa mudança entra neste PRD.
   - **MySQL (decidido, F3):** nos contêineres existentes, a credencial da Bancada é o usuário do
     app, já limitado ao banco; o §7 diz isso por escrito e "Trocar senha" fica desligado para eles.
     Nos novos, o Play passa a senha de root por conta própria (cifrada, sem linha no registro) e
     cria um usuário próprio da Bancada.
3. **A senha chega ao Play Desktop por uma rota nova e estreita da API do túnel.** A rota é
   `POST /databases/{key}/access`. Ela devolve o endereço interno, o usuário e a senha do usuário da
   Bancada, nunca a do app (salvo nos MySQL existentes, F3). A resposta não fica em registro, não é guardada no disco da VPS e só sai
   com o Bearer.
   - Isso abre uma exceção no §7 do contrato, que hoje proíbe senha de banco em resposta da API.
   - **Decidido (F2):** a exceção estreita entra no §7. A sessão de terminal (§3) ficou como
     alternativa recusada.
4. **Bancada no painel.**
   - Uma origem nova no catálogo, "Banco de app (contêiner)", para as linhas `app_databases` com
     `kind: 'container'`.
   - Cada banco mostra motor, versão, tamanho e app dono.
   - Tudo o que a `bancos-gerenciados` já entrega vale igual: árvore, consultas, edição de células,
     lacre de escrita com confirmação, consultas salvas e limites de resultado.
   - O banco da plataforma (`aioson-db`) continua oculto, com uma linha que diz por quê.
5. **Cópia e restauração pelo serviço de dumps que já existe.**
   - Corrigir o `dumpTargets` para fazer o dump dentro do contêiner do app.
   - **Cópias de apps removidos (F6):** lista própria, guardada até o dono apagar, com tamanho e
     "Apagar"; baixável pelo painel e pelo túnel; sem restaurar, porque o app não existe mais.
   - Baixar pelo painel (link de 15 minutos, que já existe) e pela API do túnel.
   - Restaurar só a partir de uma cópia que o próprio Play fez, com uma cópia automática antes,
     confirmação forte e o app parado durante a restauração. **Só o dono restaura (F7);** o
     co-administrador vê e baixa cópias.
   - **Auditoria (F13):** cada pedido de acesso, download de cópia e restauração deixa uma linha
     (quem, quando, qual banco, por qual porta de entrada), sem nenhum segredo.
6. **Página Serviços com uma visão própria do motor Docker**, escolhida por `AIOSON_RUNTIME_ENGINE`.
   - "Plataforma": proxy, painel, core, Auth, portal e banco da plataforma, cada um com estado e
     memória.
   - "Apps": cada app com o contêiner dele, o banco e o Redis, cada um com estado, memória e link
     para a Bancada.
   - Uma frase explica que o banco da plataforma guarda o painel e o Auth e não tem credencial para
     o dono.
   - A visão atual (`systemd`) fica para a instância hospedada e a imagem de release, onde ainda vale.
   - **Decidido (F8, F10):** visão própria do Docker; o Redis de cada app aparece com estado e
     memória, e abri-lo pela Bancada de Redis fica para uma feature futura.
7. **Contrato com o Play Desktop**, documentado nos dois repositórios:
   - `GET /data` ganha campos opcionais: `key`, `engine_version`, `size_bytes`, `state`, `can_open` (F12).
   - Duas rotas novas: pedir acesso e baixar cópia.
   - Uma regra de ciclo de vida: o acesso vale enquanto o Play estiver aberto.
   - Os códigos de erro novos.
   - O limite de acessos simultâneos por banco, ou a declaração de que não há limite (F13).
   - Cada critério de aceite leva `target_repo` (este repositório ou `C:\dev\aioson-play`).
   - A implementação no Play Desktop vira feature própria no `aioson-play`.
8. **Entrega (decidido, F9):** uma feature só, em três fatias nessa ordem: (1) Bancada para bancos
   de app, os dois defeitos de cópia, credencial, contrato e API; (2) Serviços no Docker; (3) restauração.

### Alternatives considered (fora da recomendação)

- **Ensinar o dono a usar o túnel SSH do próprio DBeaver.** O DBeaver e o TablePlus sabem abrir
  túnel SSH sozinhos. Mas a chave SSH do Play é cifrada com uma frase que só o cofre do sistema
  conhece (`src-tauri/src/vps/keys.rs:5-9`). Copiar essa chave para outro programa quebraria a
  garantia, e o leigo não sabe montar um túnel.
- **Abrir a porta do banco para a internet**, como faz a "porta externa" do Dokploy. Fere a regra
  "banco nunca aberto na internet".

## Themes

1. **Alcance:** como a Bancada (core) e o Play Desktop (túnel) chegam a um banco que não publica porta.
2. **Credencial:** qual usuário cada porta de entrada usa. Como a senha nasce, é guardada, é mostrada
   (com confirmação) e é entregue ao Play Desktop sem ferir os §3 e §7 do contrato.
3. **Bancada para bancos de app em contêiner:** catálogo, resolvedor, tamanho, versão, app dono.
   Reaproveita tudo da `bancos-gerenciados`.
4. **Cópia e restauração:** onde ficam, espaço em disco, download pelo painel e pelo Play,
   restauração segura. Inclui os dois defeitos achados (`dumpTargets` e cartão do banco).
5. **Serviços no motor Docker:** o que roda, onde, quanto de memória, o que é da plataforma.
6. **Contrato aditivo com o Play Desktop:** campos e rotas novos, ciclo de vida do acesso, códigos de
   erro, cópia versionada nos dois repositórios.
7. **Telas** (`telas.md`): Bancada com bancos de app, revelar credencial, cópias, Serviços no Docker, e
   como referência os botões de "Bancos e dados" no Play Desktop. O protótipo em HTML é do @refiner.

## Risks

| ID | Risco | Tipo | Efeito | Mitigação a considerar |
|---|---|---|---|---|
| R1 | O host não alcançar o IP do contêiner por regra de firewall do Docker ou do instalador (Ubuntu 24.04, `nftables`) | viabilidade | A opção recomendada não funciona; volta para (a) ou (c) | Provar na bancada `docker/dev-vps` e na VPS Locaweb antes do PRD fechar a opção (pergunta 8) |
| R2 | O IP do contêiner muda quando ele reinicia (atualização do app, queda) | usabilidade | O acesso aberto no Play ou no DBeaver para de responder | O acesso é consultado de novo a cada abertura; o Play refaz o encaminhamento com o código `database_moved`; a tela diz "reconectar" |
| R3 | O superusuário do PostgreSQL do app virar "a credencial do app" que o dono vê e cola num programa | segurança | O superusuário pode rodar comando no contêiner (`COPY … TO PROGRAM`), e o contêiner fica na rede do app; fere "a do administrador nunca sai" | Usuário próprio da Bancada; para apps novos, separar o dono do servidor (nunca mostrado) do usuário do app (pergunta 6) |
| R4 | Abrir exceção no §7 do contrato | segurança, contrato | A senha passa a trafegar numa resposta HTTP, mesmo que só dentro do túnel | Rota só com Bearer, sem registro, sem cache; nunca a senha do app nem a do administrador; senha só em memória no Play; alternativa pelo §3 (pergunta 3) |
| R5 | Bancada e cópias pesando numa VPS de 1 GB sem limite de memória nos contêineres de banco | operação | Uma consulta grande ou um `pg_dump` empurra a VPS para o swap e derruba o app; no teste já eram ~640 MB + swap | Limites de resultado que já existem; uma cópia de cada vez (`operation_busy`); conferir memória antes de copiar; o limite de memória dos bancos fica fora do escopo e foi registrado como observação |
| R6 | Cópias enchendo o disco | operação | A VPS para de gravar e o app cai | Conferir espaço antes (`disk_low`); 7 dias de retenção, que já existem; mostrar o tamanho de cada cópia e o espaço livre |
| R7 | Restauração destruir dados bons | valor, segurança | Perda de dados de produção | Só a partir de cópia feita pelo Play; cópia automática antes; digitar o nome do banco + 2FA/senha; app parado durante a restauração; mensagem com o arquivo da cópia anterior |
| R8 | Acesso pelo Play "valendo enquanto o Play estiver aberto" contra o túnel de hoje, que fecha ao sair da tela da VPS | usabilidade | O DBeaver perde a conexão quando o dono muda de tela no Play | O Play mantém o encaminhamento do banco num processo `ssh` próprio, com ciclo de vida separado (feature do `aioson-play`) |
| R9 | O contrato divergir entre os dois repositórios | contrato | Um lado manda o que o outro recusa | Versionar a cópia aqui em `.aioson/docs/integrations/`, igual byte a byte, e conferir o hash nos dois QAs (pergunta 9) |
| R10 | Escopo grande demais para uma feature (Bancada + cópia + restauração + Serviços + contrato) | entrega | O primeiro app real fica mais tempo sem acesso aos dados | Fatiar: primeiro Bancada + defeitos de cópia + contrato; depois Serviços; restauração por último (pergunta 10) |

## Identified gaps

| Lacuna | Hoje | Desejado | Evidência |
|---|---|---|---|
| Catálogo da Bancada | Descarta `app_databases.kind='container'` | Lista o banco de cada app do motor Docker com motor, versão, tamanho e app dono | `database-catalog.ts:208` |
| Alcance do core | Core na rede do host, banco só na rede do app, sem porta | Core abre o banco pelo IP do contêiner, sem publicar porta | `install-docker-engine.sh:556`; `app-backing-services.ts:108-121` |
| Credencial da Bancada | `aioson_wb_*` só no servidor do Play | Usuário limitado por banco dentro do contêiner (PostgreSQL); regra para MySQL | `workbench-users.ts:23,55-57`; `app-backing-services.ts:102-103` |
| Credencial do app para o dono | Só no `.env` do app, em texto | "Mostrar credencial" com 2FA/senha, uma vez, copiar | `apps/panel/components/features/workbench/ReauthDialog.tsx`, `apps/panel/components/features/workbench/ServerUsersPanel.tsx:345-384` (padrões reaproveitáveis) |
| "Baixar dump" | Vai para o servidor do Play (defeito) | Dump dentro do contêiner do app | `app-database-service.ts:779` |
| Cartão do banco no app | Chama `container` de `play_server` (defeito) | Origem certa e link para a Bancada | `app-database-service.ts:969,973` |
| Cópia da remoção | Presa em `<stateDir>/backups`, sem download | Na lista de cópias, baixável | `play-channel/remove.ts:62-73,106-114` |
| Restauração | Não existe em nenhum dos dois repositórios | Restaurar de uma cópia do Play com proteções | `dumps/sql-dump.ts:14,17` |
| Serviços | Visão `systemd` e conselho errado no Docker | Visão do motor Docker: plataforma e apps | `DatabaseServersSection.tsx:56-58`; `install-form.ts:13-16` |
| API do túnel | `GET /data` só com nome; nenhuma rota de banco | Campos opcionais + pedir acesso + baixar cópia | `apps-view.ts:30-34`; `play-api/routes/apps.ts:49` |
| Contrato | §7 proíbe senha em resposta; cópia daqui não versionada e desatualizada | Regra decidida pelo dono; cópia versionada nos dois repositórios | SRC-002 `:256-264`; `.gitignore:87` |
| Play Desktop | Lista sem botões; túnel com 2 encaminhamentos fixos; alvo de banco sem tipo "VPS" | "Abrir no Bancos" e "Usar em outro programa" | `vps-data.tsx:34-49`; `tunnel.rs:74-79,182`; `database-manager.ts:8-13` (feature do `aioson-play`) |

## Sources

Pesquisa web: nenhuma nesta sessão. As afirmações sobre Docker (o host alcança a rede de ponte; o
`docker-proxy` fica por porta publicada) são conhecimento geral e viraram as perguntas 8 e 11, para
prova na bancada.

Código lido em 01/12/2026, nos dois repositórios, com arquivo:linha em `## Context`: este repositório
em `98a5af2` + árvore de trabalho, e `C:\dev\aioson-play` em `d6eda7d6`.

Também consultados:

- `.aioson/context/prd-bancos-gerenciados.md`
- `.aioson/context/prd-play-desktop-vps-bridge.md`
- `.aioson/context/features.md`
- `.aioson/context/done/MANIFEST.md`
- `researchs/dokploy/docs/05-gaps-adicionais.md`
- `researchs/play-desktop-bancos-gerenciados/summary.md`
- as observações OBS-865cb1 e OBS-9b9a78 do `aioson-play`, que estão guardadas cortadas, só com o
  título.

Nenhuma tela foi colada no chat.

### Source Inventory

| Source | Path | Type | Role | Fingerprint | Usage | Purpose |
|---|---|---|---|---|---|---|
| SRC-001 | plans/vps-app-databases-briefing-prompt.md | documentation | intent | sha256:4e5d85642c7cf44ac471f9fe7b4d20bdf36fe2ce16ff275984bf5b3666a9408b | consulted | Pedido do dono de 01/12/2026, com a evidência do teste real, o que a pessoa precisa conseguir, as regras fixas e as decisões em aberto. Arquivo solto em `plans/`; o fingerprint foi calculado com `sha256sum`, porque o `briefing:sources --json` não traz fingerprint de arquivo solto |
| SRC-002 | researchs/play-online-vps-contract-2026-11-29/play-online-vps-contract.md | documentation | contract | sha256:c70a5df302729c756986c78f43b69a6dc161ab321a5cbb57ccd0d4658242ed4b | consulted | Cópia de 29/11 do contrato com o Play Desktop (§3 segredos, §4 API, §6 erros, §7 o que nunca aparece). O original em `C:/dev/aioson-play/.aioson/docs/integrations/play-online-vps-contract.md` (sha256 `58879e3b402ecf71643a3f2d4043ecc3d4c92095fc138cfcacb61ebf6476e5b0`, commit `d6eda7d6`) só difere no §1, na regra de kernel; os §3, §4, §6 e §7 citados aqui são iguais. Fingerprint calculado com `sha256sum` |

### Source Promise Map

| PROM | Source | Locator | Approved intent | State |
|---|---|---|---|---|
| PROM-01 | SRC-001 | "O que a pessoa precisa conseguir", item 1 | No painel: ver os bancos de cada app (motor, versão, tamanho, app dono) | required |
| PROM-02 | SRC-001 | "O que a pessoa precisa conseguir", item 1 | No painel: abrir tabelas e registros e rodar consultas | required |
| PROM-03 | SRC-001 | "O que a pessoa precisa conseguir", item 1 | No painel: fazer e restaurar cópia | required |
| PROM-04 | SRC-001 | "O que a pessoa precisa conseguir", item 1 | No painel: ver a credencial do app quando pedir, com confirmação | required |
| PROM-05 | SRC-001 | "O que a pessoa precisa conseguir", item 2 | Play Desktop: "Abrir no Bancos" (o banco da VPS no gerenciador de bancos do Play, pelo túnel). Aqui: o contrato e a API que sustentam isso | required |
| PROM-06 | SRC-001 | "O que a pessoa precisa conseguir", item 2 | Play Desktop: "Usar em outro programa" (127.0.0.1:porta, usuário e senha para Workbench/DBeaver, valendo enquanto o Play estiver aberto). Aqui: o contrato e a API | required |
| PROM-07 | SRC-001 | "Fora deste briefing", item 2 | A implementação dos botões no Play Desktop vira feature própria no `aioson-play` depois do contrato aprovado | deferred |
| PROM-08 | SRC-001 | "O que a pessoa precisa conseguir", item 3 | Uma página Serviços que diga a verdade numa VPS Docker: o que roda, onde, e o que é da plataforma | required |
| PROM-09 | SRC-001 | "O que o teste mostrou", item 3 | O MariaDB listado é o banco da plataforma, sem credencial para o dono; isso está certo, mas a tela precisa explicar | required |
| PROM-10 | SRC-001 | "Regras que não mudam", item 1 | Banco nunca aberto na internet: nenhuma porta pública; acesso só pelo túnel SSH ou por dentro da VPS | required |
| PROM-11 | SRC-001 | "Regras que não mudam", item 2 | Credencial limitada ao banco do app; a do administrador e a do banco da plataforma nunca saem | required |
| PROM-12 | SRC-001 | "Regras que não mudam", item 3 | Segredo nunca em registro, argumento de processo, URL ou tela sem pedido explícito | required |
| PROM-13 | SRC-001 | "Regras que não mudam", item 4 | VPS de 1 GB: nada que fique rodando sem necessidade | required |
| PROM-14 | SRC-001 | "Regras que não mudam", item 5 | Textos em pt-BR e en, linguagem simples, sem sigla inventada; rotas em inglês | required |
| PROM-15 | SRC-001 | "Regras que não mudam", item 6; SRC-002 linhas 4-6 e 272 | Contrato com o Play Desktop só aditivo, documentado nos dois repos | required |
| PROM-16 | SRC-001 | "Regras que não mudam", item 7 | Commit sempre na main, sem branch (regra de processo para @dev, não comportamento do produto) | not_applicable |
| PROM-17 | SRC-001 | "Decisões em aberto", item 5 | O que entra na API do túnel, com `target_repo` por critério de aceite (este repo e `C:\dev\aioson-play`) | required |
| PROM-18 | SRC-001 | "Decisões em aberto", item 6 | Protótipo: telas do painel (bancos por app, Serviços no Docker) e, como referência, os botões de "Bancos e dados" no Play Desktop | required |
| PROM-19 | SRC-001 | "Fora deste briefing", item 1 | O primeiro acesso do Auth ("Token do instalador") é do projeto `aioson-auth`, tratado à parte | not_applicable |
| PROM-20 | SRC-001 | "Entregue" | Briefing com opções e recomendação, mapa do que existe com arquivo:linha, riscos, protótipo das telas e o que muda no contrato | required |

## Open questions

1. **[resolved] Como o túnel chega ao banco.**
   - Opções: (a) publicar em `127.0.0.1:<porta>`; (b) `ssh -L` direto para o IP do contêiner, com a
     Bancada pelo mesmo IP; (c) proxy no core.
   - Recomendação: **(b)**. Não publica nada, não recria contêiner e não deixa processo rodando.
     Depende da prova da pergunta 8. Detalhe em `solution-options.md`.
   - **Decidido (F1): (b).**
2. **[resolved] Qual credencial cada porta de entrada usa.**
   - Recomendação: um usuário próprio por banco (leitura e escrita naquele banco) para a Bancada, o
     Play Desktop e os programas de fora.
   - A credencial do app só aparece quando o dono pede "Mostrar credencial do app", com 2FA/senha.
   - **Decidido (F5):** como recomendado.
3. **[resolved] Como a senha chega ao Play Desktop, dado que o §7 do contrato proíbe senha
   de banco em resposta da API.**
   - Opção A (recomendada): exceção estreita no §7 para `POST /databases/{key}/access`. Só a
     credencial da Bancada, nunca a do app nem a do administrador, sem registro, só em memória no
     Play.
   - Opção B: o Play lê a credencial pela sessão de terminal (§3), rodando um comando do Play Online
     na VPS.
   - Opção C: o Play nunca recebe senha, e "Usar em outro programa" fica fora.
   - **Decidido (F2): Opção A.** A exceção entra no §7 do contrato.
4. **[resolved] MySQL: usar o usuário do app como credencial da Bancada, ou passar a guardar
   (cifrada) a senha de root dos contêineres MySQL novos para criar um usuário próprio.**
   - A imagem provavelmente imprime o root gerado no registro (`journald`); provar na bancada (OBS-86e8cb).
   - **Decidido (F3):** usuário do app nos existentes, com "Trocar senha" desligado e o caso escrito
     no §7; root cifrado e usuário próprio da Bancada nos novos.
5. **[resolved] Restauração.**
   - De onde: só de cópias feitas pelo Play (recomendado), ou também de um arquivo enviado pelo dono.
   - O app fica parado durante a restauração (recomendado) ou não.
   - Quem pode restaurar: só o dono, ou também o co-administrador.
   - **Decidido (F7):** só cópias do Play, app parado, só o dono.
6. **[resolved] O superusuário do PostgreSQL do app.**
   - Hoje o `DATABASE_URL` do app usa o superusuário do contêiner. Mostrá-lo como "credencial do app"
     fere "a do administrador nunca sai"?
   - Recomendação: mostrar com aviso nos apps existentes. Nos apps novos, separar o dono do servidor
     (senha nunca mostrada) do usuário do app.
   - **Decidido (F4):** como recomendado; a mudança da publicação entra neste PRD.
7. **[resolved] Serviços: visão própria do motor Docker escolhida por `AIOSON_RUNTIME_ENGINE`
   (recomendado), ou refazer a página única para todos os motores.**
   - A visão `systemd` ainda vale na instância hospedada e na imagem de release.
   - **Decidido (F8):** visão própria do Docker.
8. **[testable] O host da VPS (e o `sshd`) alcança o IP do contêiner na rede `aioson-app-<slug>`?**
   - Precisa valer com o Docker e o firewall que o instalador põe, no Ubuntu 24.04 e no Debian.
   - Provar na bancada `docker/dev-vps` e na VPS Locaweb. Se falhar, a recomendação passa para (a).
9. **[resolved] Onde mora a cópia versionada do contrato neste repositório.**
   - **Decidido (F14):** `.aioson/docs/integrations/play-online-vps-contract.md`, igual byte a byte ao
     original, com o hash conferido no QA dos dois lados.
   - Hoje só existe uma cópia antiga em `researchs/`, ignorada pelo git.
10. **[resolved] Fatiamento.**
    - Recomendação: fatia 1 = Bancada para bancos de app + os dois defeitos de cópia + credencial +
      contrato e API.
    - Fatia 2 = Serviços no Docker.
    - Fatia 3 = restauração.
    - **Decidido (F9):** uma feature, três fatias nessa ordem.
11. **[testable] Quanto de memória custa um `docker-proxy` por banco publicado.**
    - Só importa se a pergunta 8 falhar e a opção (a) voltar.
    - Medir na VPS de 1 GB.
12. **[research-able] O OpenSSH do Windows aceita só um `ssh` por encaminhamento (sem ControlMaster)?**
    - Isso define se o Play abre um processo `ssh -N` por banco aberto.
    - Fica para a feature do `aioson-play`, mas o contrato deve dizer (F13) quantos acessos simultâneos a
      VPS aceita.
13. **[resolved] Redis dos apps entra?**
    - Os contêineres `aioson-app-<slug>-redis` existem e o Play Desktop tem tela de Redis.
    - **Decidido (F10):** listar com estado e memória em Serviços; abrir pela Bancada de Redis fica
      para depois.
14. **[out-of-scope] Limite de memória nos contêineres de banco e de Redis** (hoje sem `--memory`).
    Afeta o risco R5, mas é do motor Docker. Registrado como observação.
15. **[out-of-scope] SQLite dos apps (tipo `sqlite`/`folder` em `GET /data`).** O gerenciador do Play
    Desktop não fala SQLite. Fica fora.
16. **[out-of-scope] Primeiro acesso do Auth ("Token do instalador")**, que é do `aioson-auth`. O
    status "Parado" do Auth em Serviços, porém, entra na pergunta 7, porque a página precisa dizer a
    verdade.

## Additional files

- `solution-options.md`: as três formas de alcançar o banco e as duas de entregar a credencial, com
  comparação e recomendação.
- `telas.md`: esboço em texto das telas do painel (Bancada com bancos de app, mostrar credencial,
  cópias, Serviços no Docker) e, como referência para o `aioson-play`, os botões em "Bancos e dados".
  O protótipo em HTML é do @refiner.
- `contrato.md`: o que muda no contrato com o Play Desktop (campos, rotas, códigos de erro, ciclo de
  vida, `target_repo`). É a fonte quando os anexos divergem (F12): `database_moved` não é código do
  contrato (o Play pede acesso de novo; "reconectando…" é texto da tela), e `GET /data` inclui `state`.
