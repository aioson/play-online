---
slug: bancos-gerenciados
created_at: 2026-10-12
updated_at: 2026-10-12
source_plans: ["conversational"]
methodology: jtbd
---

# Briefing — Bancos gerenciados

## Context

**Gatilho (dono, 12/out/2026):** "quero trazer para o play online as
implementações das instalação e gerenciamento dos bancos de dados Postgres e
mysql e também do redis e a opção de gerenciar o banco que foi implementado no
play em c:/dev/aioson-play".

**O que o Play desktop entregou entre 20/set e 11/out/2026.** O levantamento
completo, com arquivo e linha de cada afirmação, está em
`researchs/play-desktop-bancos-gerenciados/summary.md` (SRC-01).

- **Servidores instalados pelo próprio Play:**
  - PostgreSQL 14 a 18 e MySQL 8.0/8.4, lado a lado, cada versão na sua porta.
  - Redis em dois servidores: um de cache (LRU, sem persistência) e um de fila (sem despejo, AOF a cada segundo).
  - A instalação baixa binários portáteis com SHA-256 fixo. Só os de Windows x86_64 são validados; os outros alvos são recusados.
- **Um servidor por versão de motor, compartilhado por todos os apps:**
  - Cada app recebe banco e usuário próprios.
  - No Redis, cada app recebe um usuário ACL restrito às chaves `{slug}:`.
  - O app recebe `DATABASE_URL`. No Redis, recebe `PROJECT_CACHE_REDIS_URL`, `PROJECT_QUEUE_REDIS_URL`, `REDIS_URL` e `PROJECT_REDIS_KEY_PREFIX`.
  - O vínculo nasce em Configurações › Apps e Serviços › Banco, com escolha de motor e versão.
  - Não há etapa de banco no assistente, e o desktop nunca roda migrations de app.
- **Bancada**, a ferramenta de gerenciar o banco, feita em código próprio (sem Adminer nem pgAdmin):
  - explorar schemas, tabelas, colunas, chaves e índices;
  - SQL em abas, com cancelar e commit/rollback;
  - editar linhas no grid, exportar o resultado em CSV e salvar consultas;
  - perfis de conexão externos;
  - visão do servidor: bancos, usuários e permissões de leitura ou total.
- **Bancada do Redis:**
  - navegador de chaves por prefixo;
  - edição de TTL;
  - exclusão com desfazer (`DUMP`/`RESTORE`);
  - flush do prefixo ou do servidor;
  - estatísticas, inclusive contagem de jobs BullMQ;
  - console que recusa `CONFIG`, `ACL`, `SHUTDOWN`, `AUTH` e `HELLO`.
- **Travas da bancada:**
  - O banco operacional abre em modo protegido: uma transação `READ ONLY` é aberta antes do SQL do usuário e sempre desfeita.
  - Liberar escrita exige digitar o nome do banco e o ambiente.
  - O resultado é limitado a 500 linhas, 1 MB no total e 64 KB por célula.
  - As senhas ficam no cofre do sistema operacional e nunca chegam à interface.
- **Não há backup, dump nem restauração.**

**O que o Play Online tem hoje.**

- **O próprio Play roda sobre um servidor de banco** instalado pelo `scripts/install.sh`: MariaDB por padrão ou PostgreSQL com `--db postgres`, via `apt` e `systemd` (`scripts/install.sh:268-280`).
  - No MariaDB, o usuário do Play tem `GRANT ALL PRIVILEGES ON *.* … WITH GRANT OPTION` (`scripts/install.sh:497`).
  - No PostgreSQL, o papel do Play não tem `CREATEDB` nem `CREATEROLE` (`scripts/install.sh:505-516`).
- **A feature `banco-do-app` foi entregue em 01/out** (`.aioson/context/done/banco-do-app/prd-banco-do-app.md`).
  - O que ela faz: etapa "Banco de dados" no assistente do Catálogo, banco e usuário exclusivos do app no servidor do Play, migrations Prisma na instalação, na atualização e pelo card "Banco do app", e remoção do banco na desinstalação.
  - Decisão 4 do dono naquela feature: "Uma forma só de criar o banco: sem escolher motor e sem container".
  - O caminho com PostgreSQL ficou adiado. Um app PostgreSQL, ou um Play que roda em PostgreSQL, vai para a conexão externa (BR-bda-04).
- **Ainda existe um módulo de bancos em container (Docker)**, herdado da fase Dokploy, em `apps/core/src/database-services/`.
  - Cobre PostgreSQL, MySQL e MariaDB, com credenciais cifradas (`secret-crypto.ts`), logs e backup por `pg_dump`/`mysqldump` (`apps/core/src/api/routers/databases.ts:343-412`).
  - Não tem Redis. O instalador, a imagem de release e as instâncias hospedadas não trazem Docker.
  - Pelo `banco-do-app`, os bancos em container já criados continuam listados, utilizáveis e removíveis.
- **A página Serviços (`/services`)** é a superfície de serviços de plataforma e hoje mostra só o Auth embarcado, com estado, ações e "abrir gerenciador" (`apps/panel/app/(panel)/services/page.tsx`).
- **O core roda como usuário sem privilégio, sob `NoNewPrivileges=true`.**
  - Por isso o `sudo` nunca eleva.
  - O único privilégio concedido ao painel hoje é reiniciar o Auth, por uma unit de socket do systemd com comando fixo (ADR-ase-04, `scripts/install.sh:985-1018`).
- **Formas de instalação além do VPS:**
  - Uma instância hospedada roda o Play em container, com um MariaDB 11 ao lado criado pelo hosting (`apps/hosting/src/provisioner.ts:111,839-845`).
  - A imagem de release recusa PostgreSQL como banco do próprio Play (`docker/release/entrypoint.sh:644-653`).
- **Drivers no core:**
  - Existe `pg` (usado pelo testador de conexão, `apps/core/src/app-database/connection-tester.ts:5`).
  - O MariaDB é acessado por SQL cru do Prisma (`apps/core/src/app-database/server-provisioner.ts:20-21`).
  - Não há cliente Redis nas dependências do core nem do painel.

**Decisões do dono nesta sessão (12/out/2026):**

| ID | Pergunta | Resposta |
|---|---|---|
| D1 | Como o assistente trata o motor do banco | **O Play infere e instala.** O assistente lê o motor do app. Se o servidor desse motor ainda não existe no Play, oferece instalá-lo ali mesmo. O dono não escolhe motor no caso comum, e a conexão externa continua só como saída. |
| D2 | Como o Play instala os servidores no VPS | **Pacote do sistema** (`apt` + `systemd`, como o instalador já faz), uma versão por motor. O MySQL só entra onde não há MariaDB, porque os pacotes conflitam; apps MySQL usam o MariaDB do Play. |
| D3 | Escopo da bancada no navegador no v1 | **Paridade com o desktop, com as travas**: explorar, editor SQL, editar linhas, CSV, consultas salvas, visão do servidor e Redis com console. Produção abre só para leitura, a escrita exige digitar o nome, os resultados têm limites e tudo é auditado. |
| D4 | Slug | `bancos-gerenciados` |

**Decisões da rodada 1 do refinamento (dono, 12/out/2026), todas pela opção recomendada:**

| Achado | Decisão |
|---|---|
| F1 | Bancada primeiro, servidores depois, na mesma feature. Nenhum dos 30 apps em `C:\dev\playapps` usa PostgreSQL ou Redis, e 7 usam MySQL. PROM-01, PROM-03 e PROM-06 continuam required. |
| F2 | A instalação de PostgreSQL e Redis vale só no VPS do `install.sh` no v1. Na instância hospedada e na imagem de release, a etapa mostra o motivo e oferece a conexão externa (BR-bda-04). |
| F3 | Auxiliar root por unit de socket, uma por operação e motor, com comando fixo e nenhum parâmetro vindo da requisição (padrão do ADR-ase-04). |
| F4 | RULE-refound-04 emendada: sem shell interativo do sistema; ferramentas de banco com lista de comandos permitida, limites, modo protegido e auditoria são permitidas. |
| F5 | Dono e co-administrador usam a bancada. Liberar escrita e abrir a visão do servidor pedem a senha (ou o código 2FA, se ativo) de novo, valendo por alguns minutos. |
| F6 | Bancos e usuários do Play e do Auth ficam ocultos na bancada, e o servidor recusa qualquer comando que os cite, mesmo digitado no editor SQL. |
| F7 | A bancada abre só bancos que o Play conhece: servidores instalados, bancos em container e conexões externas registradas para apps. Sem perfil livre. |
| F8 | Dump automático antes de drop de banco, flush, desinstalação de servidor e remoção de banco de app, guardado no VPS por um prazo, e "Baixar dump" no card do app. |
| F9 | Desinstalar um servidor é recusado enquanto houver app vinculado. Sem apps, remove o pacote e preserva os dados, salvo opção explícita de apagar com o nome digitado. |
| F10 | Dois servidores Redis, como o desktop: cache (LRU, sem persistência) e fila (noeviction, AOF), cada um com teto de memória. |
| F11 | Bancos em container já criados continuam como hoje e abrem na bancada. Nenhum banco novo nasce em container. |
| F12 | O Redis do app é ativado por `REDIS_URL` ou `PROJECT_*_REDIS_URL` no `.env.example`; o manifest não muda. |
| F13 | Um banco por app, sem cópia `_test` (RULE-bda-02). |
| F14 | Protótipo antes do Product: bancada SQL e Redis, cards de servidor na página Serviços e etapa "Banco de dados" com "Instalar e continuar", com estados e largura de celular. |
| F15 | Correção do G4: o enum de auditoria já tem ações de banco. |
| F16 | Versões dos pacotes e mecanismo do segundo Redis ficam com o @sheldon (pergunta 10). |
| F17 | Sinais de atenção dos servidores na página Serviços. O atalho para cliente externo não entrou. |

**Reconciliação com decisões anteriores:**

| Origem | O que dizia | Com D1 a D3 |
|---|---|---|
| Decisão 4 do `banco-do-app` | Sem escolher motor e sem container | **"Sem escolher motor" fica**: o Play infere. **"Sem container" fica**: D2 usa pacote do sistema. O que muda é que o Play passa a ter mais de um motor e instala o que falta. |
| BR-bda-04 / AC-bda-05 | App PostgreSQL → só conexão externa | Passa a oferecer a instalação do PostgreSQL no Play. A conexão externa fica para quando instalar não é possível. |
| Adiamento "Caminho padrão com o servidor do Play em PostgreSQL" | O papel do Play não cria bancos nem roles | Volta ao escopo (lacuna G2) |
| RULE-refound-04 | "O painel não embute IDE/terminal de desenvolvimento" | Emendada na rodada 1 (F4): sem shell interativo do sistema; ferramentas de banco com lista de comandos permitida, limites, modo protegido e auditoria são permitidas. O @product escreve a emenda no PRD. |
| RULE-refound-05 | Banco gerenciado nunca expõe porta pública por padrão | Preservada: todo servidor instalado escuta só em `127.0.0.1` |
| RULE-refound-01 | O contrato do app não muda entre desktop e online | Os nomes das variáveis de Redis seguem os do desktop |
| `.aioson/docs/integrations/app-database-choice.md` (desktop, 21/mai) | "O Play não hospeda banco compartilhado" | Já superado no desktop (`play-managed-services`) e no online (`banco-do-app`). O que se compartilha é o servidor; banco e usuário continuam exclusivos do app. |

## Problem

**Quando** instalo pelo Catálogo, no meu Play Online, um app cujo backend usa
PostgreSQL ou Redis, **quero** que o Play prepare esse servidor e entregue ao app
um banco só dele, **para** o app subir funcionando sem que eu contrate ou monte um
banco em outro lugar. **E quando** um app em produção mostra um dado errado, **quero**
olhar e corrigir o banco dele pelo painel, **para** não precisar abrir um túnel SSH
e configurar um cliente de banco no meu computador.

**Como está hoje:**

1. **Um app PostgreSQL não instala com banco do Play.**
   - Num VPS com MariaDB (o padrão), a etapa "Banco de dados" diz que o servidor é MariaDB e pede uma conexão externa (BR-bda-04).
   - O dono precisa contratar um PostgreSQL gerenciado ou instalar um por SSH, criar banco, usuário e permissões à mão e colar a URL.
   - No desktop, o mesmo app ganha banco com um clique.
2. **Um Play instalado com `--db postgres` não cria banco para app nenhum.** O papel do Play não tem `CREATEDB` nem `CREATEROLE`, e toda instalação com banco cai na conexão externa.
3. **Redis não existe no Play Online.**
   - Um `REDIS_URL` no `.env.example` vira um campo de texto comum na etapa Envs, porque nenhum código do core ou do painel trata Redis.
   - Um app que usa BullMQ ou cache não tem onde apontar sem infraestrutura externa.
4. **Não há como ver ou corrigir os dados de um app pelo painel.**
   - O card "Banco do app" mostra nome, motor e onde o banco fica, e aplica migrations. Nada além disso.
   - Para conferir um registro, o dono abre um túnel SSH até a porta local do MariaDB e usa DBeaver ou TablePlus com uma credencial que o painel não mostra.
   - No desktop, a bancada faz isso com travas contra estrago acidental.
5. **O mesmo app se comporta diferente nos dois Plays.** Um app publicado que roda no desktop com PostgreSQL e Redis gerenciados não roda no VPS sem trabalho manual. Isso contraria a promessa de que o contrato do app é o mesmo nos dois (RULE-refound-01).

**Custo de não fazer:** os apps do Catálogo que pedem PostgreSQL ou Redis ficam
fora do caminho "instalou, funcionou" que o `banco-do-app` estabeleceu para o
MariaDB. Diagnosticar dados em produção continua exigindo SSH, o que exclui o
dono não técnico que o painel quer atender.

## Proposed solution

A direção foi fixada pelo dono (D1 a D3): trazer para o Play Online o
**comportamento** do desktop, não o código. O desktop é Rust e Tauri, guarda as
senhas no cofre do Windows e usa binários só validados no Windows; nada disso roda
no VPS. Por isso as formas alternativas aparecem só como "alternativas
consideradas" no fim desta seção.

### 1. Servidores de banco na página Serviços

A página Serviços ganha um card por servidor de banco, ao lado do Auth:

- **MariaDB (ou MySQL), o servidor do próprio Play.**
  - Sempre presente, com estado, versão e saúde. Não pode ser parado nem desinstalado pelo painel, porque derrubaria o próprio Play.
  - Mostra quantos apps têm banco nele.
- **PostgreSQL.**
  - "Instalar" quando ausente: instala o pacote da distribuição, inicializa o cluster, gera e guarda cifrada a credencial de administrador e confirma a prontidão com um login.
  - Depois de instalado: estado, versão, saúde, apps vinculados, logs recentes, reiniciar e desinstalar.
- **Redis, em dois servidores: cache e fila.**
  - Mesmas ações do PostgreSQL. A configuração de cada um segue o desktop: o cache despeja por LRU e não persiste; a fila não despeja e persiste por AOF. Cada um tem teto de memória (F10).
  - O usuário `default` fica desligado e cada app recebe um usuário ACL restrito ao seu prefixo.
- **MySQL** só aparece para instalar onde o servidor do Play não é MariaDB, por exemplo num Play instalado com `--db postgres` (D2). Num VPS com MariaDB, apps MySQL usam o MariaDB.
- **Sinais de atenção (F17).** A página Serviços abre pelo que pede ação: servidor fora, Redis acima de 90% do teto de memória e disco do diretório de dados acima de 85%, cada sinal apontando para o card do servidor.

Todos os servidores escutam só em `127.0.0.1` (RULE-refound-05). As credenciais
seguem o padrão cifrado que o core já usa (`secret-crypto.ts`). Instalar,
reiniciar e desinstalar passam por um auxiliar root ativado por socket, uma unit
por operação e motor, com comando fixo e nenhum parâmetro vindo da requisição, no
padrão do ADR-ase-04 (F3). O auxiliar espera o `apt` ocupado e diz o motivo na
tela (risco 13).

### 2. O assistente infere e instala (estende o `banco-do-app`)

- **Banco SQL.** A etapa "Banco de dados" continua sem pedir escolha. O motor vem do schema Prisma ou do `DATABASE_URL` padrão (BR-bda-01). Muda o que acontece quando o servidor do motor não está pronto:
  - **Servidor instalado:** cria banco e usuário exclusivos, como hoje com o MariaDB. Um banco por app, sem cópia `_test` (F13).
  - **Servidor ausente e instalável:** a etapa diz "Este app usa PostgreSQL. O PostgreSQL ainda não está instalado neste Play." e oferece "Instalar PostgreSQL e continuar", com progresso em texto. Ao terminar, segue para a criação do banco.
  - **Instalar não é possível** (forma de instalação sem suporte, falta de privilégio ou falha na instalação): a etapa mostra o motivo e oferece só a conexão externa, como no BR-bda-04.
  - **Proposta:** se o assistente for cancelado ou falhar depois de instalar o servidor, o servidor fica, porque pertence ao Play e não ao app. Só o banco e o usuário do app são desfeitos (RULE-bda-06).
- **Redis.** Um app cujo `.env.example` declara `REDIS_URL` ou as variáveis `PROJECT_*_REDIS_URL` do desktop ganha o mesmo tratamento:
  - instala o Redis se faltar;
  - cria o usuário ACL do app com prefixo `{slug}:`;
  - entrega as quatro variáveis com os nomes do desktop.
  - A detecção pelo `.env.example` foi decidida na rodada 1 (F12); o manifest não muda.
- **Desinstalar o app** remove o banco, o usuário SQL e o usuário ACL do Redis que o Play criou, depois de a confirmação nomeá-los, e apaga as chaves do prefixo (RULE-bda-07 estendida ao Redis).

### 3. Card "Banco do app" e entrada na bancada

- O card da página do app passa a mostrar também o Redis do app (prefixo, servidores e chaves em uso).
- Ganha "Abrir na bancada", que abre o banco ou o Redis daquele app.
- "Criar banco" e "Aplicar migrations" seguem como no `banco-do-app`. "Criar banco" ganha o mesmo "instalar se faltar" do assistente.
- Ganha "Baixar dump" do banco do app (F8).
- Bancos em container já criados continuam como hoje e também abrem na bancada; nenhum banco novo nasce em container (F11).

### 4. Bancada no navegador (paridade com o desktop, com travas, D3)

Uma área do painel, com rota própria, para:

- **SQL** (PostgreSQL e MariaDB/MySQL):
  - árvore de schemas, tabelas, colunas, chaves e índices;
  - SQL em abas, com cancelar;
  - grid de resultado com edição de linhas;
  - exportar o resultado em CSV;
  - consultas salvas no banco do Play.
- **Visão do servidor:** listar bancos e usuários; criar e apagar banco; criar, alterar e apagar usuário; conceder acesso de leitura ou total.
- **Redis:** navegador de chaves por prefixo com filtro por tipo, valor por tipo, TTL, apagar com desfazer, flush do prefixo ou do servidor com confirmação, estatísticas (inclusive BullMQ) e console com lista de comandos permitidos.
- **Travas herdadas do desktop:**
  - modo protegido por transação `READ ONLY` no banco operacional;
  - escrita só depois de digitar o nome do banco;
  - limites de 500 linhas, 1 MB por resultado, 64 KB por célula e 1 MB de SQL;
  - senhas que nunca chegam ao navegador;
  - flush e drop sempre com confirmação nomeada.
- **Travas que o navegador acrescenta** (o desktop era uma janela local, o painel é exposto à internet):
  - sessão ativa do painel;
  - auditoria de toda escrita, DDL, flush e mudança de permissão, sem o conteúdo das linhas;
  - tempo máximo por comando;
  - bancos e usuários do próprio Play e do Auth ocultos, e o servidor da bancada recusa comandos que os citem (F6);
  - só bancos que o Play conhece: servidores instalados, bancos em container e conexões externas registradas para apps, sem perfil livre (F7);
  - dump automático antes de drop de banco, flush, desinstalação de servidor e remoção de banco de app, guardado no VPS por um prazo (F8);
  - dono e co-administrador usam a bancada; liberar escrita e abrir a visão do servidor pedem a senha (ou o código 2FA, se ativo) de novo, valendo por alguns minutos (F5).
- **Emenda da RULE-refound-04 (F4):** sem shell interativo do sistema; ferramentas de banco com lista de comandos permitida, limites, modo protegido e auditoria são permitidas.

### 5. Protótipo antes do Product (F14)

O @refiner prototipa a bancada SQL e Redis, os cards de servidor na página
Serviços e a etapa "Banco de dados" com "Instalar e continuar", no sistema Tinta &
Ouro. O protótipo mostra os estados vazio, carregando, erro, modo protegido e
escrita liberada, e a largura de celular.

### Mapa dos objetos geridos

| Objeto | Dono / pai | Criar | Listar / abrir | Editar | Remover | Superfície | Vazio / erro |
|---|---|---|---|---|---|---|---|
| Servidor de banco (PostgreSQL, Redis cache, Redis fila, MySQL) | Instalação do Play | "Instalar" no card ou no assistente | Página Serviços | Reiniciar; trocar senha de admin | "Desinstalar" com confirmação nomeada; recusado enquanto houver app vinculado; sem apps, remove o pacote e preserva os dados, salvo opção de apagar com o nome digitado (F9) | Serviços | Não instalado → "Instalar"; falha → motivo e log; fora → reiniciar |
| Servidor do Play (MariaDB/MySQL ou PostgreSQL) | Instalação do Play | Instalador | Serviços | — | Nunca pelo painel | Serviços | Fora → o painel nem sobe; o estado vem do core |
| Banco do app (SQL) | App | Assistente ou "Criar banco" | Card "Banco do app"; bancada | Aplicar migrations; dados pela bancada | Na desinstalação do app | Página do app; bancada | Sem banco → "Criar banco"; migration falha → rollback (RULE-bda-06) |
| Usuário Redis do app (ACL + prefixo) | App | Assistente ou "Criar Redis" no card | Card; bancada | — | Na desinstalação do app, com as chaves do prefixo | Página do app; bancada | Redis ausente → "Instalar"; prefixo vazio → "Nenhuma chave" |
| Banco ou usuário avulso no servidor | Servidor | Visão do servidor | Visão do servidor | Permissões leitura/total | Drop com nome digitado | Bancada › Servidor | Banco do Play ou do Auth → oculto e recusado (F6) |
| Consulta salva | Dono do painel | Salvar no editor | Biblioteca | Renomear e editar | Apagar | Bancada | "Nenhuma consulta salva" |
| Perfil de conexão externo | — | Fora do v1 (F7): a bancada abre só os bancos que o Play conhece | — | — | — | — | — |

### Alternativas consideradas

| Alternativa | Por que não é a direção |
|---|---|
| Containers Docker, reaproveitando o módulo da fase Dokploy | D2: exige instalar Docker, que nenhuma forma de instalação traz, e reverte o "sem container" do `banco-do-app` |
| Binários oficiais por versão, lado a lado como no desktop | D2: mais código e manutenção de versões e hashes. Os binários do desktop são validados só no Windows, então nada se reaproveita. |
| Embutir Adminer, pgweb ou RedisInsight no lugar da bancada | O desktop adiou o Adminer. Seriam uma dependência PHP ou um processo à parte, com autenticação própria, sem o modo protegido nem a auditoria do painel. D3 pede paridade com a bancada. |
| Só um link de conexão para cliente externo | D3: o dono quer gerenciar pelo painel |

## Themes

Ordem decidida na rodada 1 (F1): a bancada vem primeiro, porque já serve os 7
apps MySQL do portfólio local; os servidores novos vêm depois, na mesma feature.
Cada onda pode virar feature própria.

### Onda 1 — Bancada SQL sobre os bancos que já existem

- Explorar, editor em abas, grid com edição, CSV e consultas salvas.
- Bancos alcançáveis (F7): o MariaDB do Play, os bancos em container e as conexões externas registradas para apps.
- Modo protegido e liberação de escrita com reautenticação (F5).
- Visão do servidor com bancos e usuários, sem os bancos e usuários do Play e do Auth (F6).
- Dump automático antes de ação destrutiva e "Baixar dump" no card do app (F8).
- Auditoria.
- "Abrir na bancada" no card do app.

Cobre PROM-05 para SQL e PROM-07.

### Onda 2 — Servidores e assistente (servidor que falta, instalado na hora)

- Cards de servidor na página Serviços, com sinais de atenção (F17).
- Caminho privilegiado por units de socket com comando fixo (F3).
- PostgreSQL e dois servidores Redis por pacote do sistema (F10).
- MySQL onde não há MariaDB.
- O assistente e o "Criar banco" instalam o que falta.
- O Play em PostgreSQL passa a criar bancos e roles.
- Redis entregue ao app com ACL por prefixo, detectado pelo `.env.example` (F12).
- A desinstalação do app limpa o que o Play criou; a desinstalação de servidor segue a F9.

Cobre PROM-01, PROM-02, PROM-03, PROM-04 e PROM-06.

### Onda 3 — Bancada Redis

- Navegador de chaves, TTL, apagar com desfazer, flush, estatísticas e console com lista permitida.
- Depende dos servidores Redis da Onda 2.

Cobre PROM-05 para Redis.

### Transversal — Segurança da bancada exposta à internet

Decidido na rodada 1 e válido desde a Onda 1: reautenticação para escrita e
visão do servidor (F5), bancos do Play e do Auth fora de alcance (F6), só bancos
que o Play conhece (F7) e a emenda da RULE-refound-04 (F4).

### Transversal — Formas de instalação

A instalação de servidores vale só no VPS do `install.sh` no v1 (F2). Na
instância hospedada e na imagem de release, a etapa mostra o motivo e oferece a
conexão externa (BR-bda-04). O alcance da bancada nessas formas é a pergunta 20.

## Risks

1. **[Security] Instalar pacotes como root a partir de um painel web.**
   - Hoje o core não eleva privilégio, por desenho (`NoNewPrivileges`, RULE-ase-14).
   - Instalar pelo painel (D1, "ali mesmo") exige um auxiliar com privilégio de root. Uma sessão de painel comprometida passaria a instalar e remover serviços.
   - Mitigação decidida na rodada 1 (F3): unit de socket com lista fixa de operações por motor (o padrão do ADR-ase-04), sem nenhum parâmetro vindo da requisição.
2. **[Security] A visão do servidor opera sobre o servidor que guarda o próprio Play.**
   - No VPS padrão, o MariaDB dos apps é o mesmo que guarda `aioson_play_online` e o banco do Auth.
   - O usuário do Play tem `GRANT ALL … WITH GRANT OPTION`. Um drop ou uma mudança de permissão errada derruba o painel ou o Auth.
   - Mitigação decidida na rodada 1 (F6): os bancos e usuários do Play e do Auth ficam ocultos na bancada, e o servidor recusa comandos que os citem.
3. **[Security] Console SQL e console Redis num painel exposto à internet.**
   - No desktop, a bancada é uma janela local do dono. No VPS, uma sessão roubada lê e apaga os dados de todos os apps.
   - O 2FA do painel é opcional (`apps/core/prisma/schema.prisma:355-359`).
   - Mitigação decidida na rodada 1 (F5): liberar escrita e abrir a visão do servidor pedem a senha ou o código 2FA de novo.
4. **[Viability] Conflito com a RULE-refound-04** ("o painel não embute IDE/terminal de desenvolvimento"). Sem uma leitura explícita, a Onda 2 pode ser barrada na revisão. O `play-vivo` já emendou a regra para "sem terminal interativo" no caso dos jobs de servidor.
   - Resolvido na rodada 1 (F4): a regra é emendada para "sem shell interativo do sistema", e o @product escreve a emenda no PRD.
5. **[Feasibility] MySQL contra MariaDB.**
   - Pela D2, apps com provider `mysql` rodam no MariaDB.
   - Um app que depende de recurso só do MySQL 8 falha na migration ou em tempo de execução, e o assistente não tem como saber antes.
6. **[Feasibility] Versão vem da distribuição.**
   - A versão do PostgreSQL e do Redis muda conforme a distribuição suportada pelo instalador.
   - Um app que exige uma versão mais nova não tem caminho na D2.
   - O ACL do Redis exige Redis 6 ou mais novo (pergunta 10).
7. **[Feasibility] Memória num VPS pequeno.** MariaDB, PostgreSQL, dois Redis e os apps (limite padrão de 512 MB cada) disputam a RAM de um VPS de 1 a 2 GB. O desktop limita cada Redis a 256 MB.
   - Decidido na rodada 1 (F10): dois servidores Redis, cada um com teto de memória; os valores saem da medição da pergunta 14.
8. **[Value] Perda de dados ao desinstalar um servidor.**
   - O desktop diverge por motor: o MySQL dá drop ao remover vínculo, o PostgreSQL preserva os dados e o Redis apaga tudo.
   - Sem uma regra única, o dono perde dados de produção sem aviso.
   - Mitigação decidida na rodada 1 (F9): desinstalar é recusado enquanto houver app vinculado, e os dados são preservados salvo opção explícita.
9. **[Value] Sem backup num servidor de produção.** A bancada permite escrita, drop e flush, e o desktop não tem dump. O `banco-do-app` já adiou o backup antes de atualizar.
   - Mitigação decidida na rodada 1 (F8): dump automático antes de ação destrutiva e "Baixar dump" no card do app.
10. **[Usability] Quatro origens de banco na mesma tela:** servidor do Play, servidor instalado pelo painel, container legado e conexão externa. Sem uma linguagem clara no card, o dono não sabe o que remover nem o que é apagado.
11. **[Feasibility] Atualizações da distribuição.**
    - `unattended-upgrades` pode reiniciar o PostgreSQL ou o Redis e derrubar apps por alguns segundos.
    - Uma troca de versão maior do PostgreSQL (`pg_upgradecluster`) não tem caminho no painel.
12. **[Feasibility] Instância hospedada e imagem de release.**
    - A instância hospedada roda o Play em container, sem `apt`, sem root e sem acesso ao Docker; só o hosting cria contêineres ao lado.
    - Levar PostgreSQL e Redis até lá muda o provisionador do hosting e as cotas.
   - Decidido na rodada 1 (F2): a instalação de servidores vale só no VPS no v1.
13. **[Feasibility] O `apt` ocupado num VPS recém-criado.**
    - Nas primeiras horas de um VPS novo, o `unattended-upgrades` costuma segurar a trava do `dpkg`.
    - Instalar pelo assistente nesse momento falha ou espera sem prazo, a menos que o caminho privilegiado trate a espera e diga o motivo na tela.
14. **[Feasibility] Rodar o `install.sh` de novo, que é o caminho documentado de upgrade.**
    - O instalador reinstala units e configurações a cada execução (`scripts/install.sh:985-1018`).
    - Os servidores que o painel instalou, suas credenciais e os vínculos com apps precisam sobreviver a isso e às atualizações do Play.
15. **[Viability] Duas bancadas para manter.**
    - A bancada do desktop (Rust) e a do online (TypeScript) implementam as mesmas travas em linguagens diferentes.
    - Sem um contrato comum de comportamento (limites, lista de comandos Redis permitidos, regras do modo protegido), as duas divergem a cada mudança.

## Identified gaps

### G1 — Instalação de servidores pelo painel
- **Hoje:** só o `install.sh` instala servidor de banco, e só o do próprio Play.
- **Desejado:** PostgreSQL, Redis e, onde couber, MySQL instalados, reiniciados e desinstalados pela página Serviços e de dentro do assistente.
- **Delta:**
  - caminho privilegiado (pergunta 2);
  - registro dos servidores no Prisma;
  - credencial de admin cifrada;
  - leitura de saúde e versão;
  - logs;
  - cards na página Serviços.

### G2 — PostgreSQL como destino de app
- **Hoje:** BR-bda-04 manda para a conexão externa. Num Play em PostgreSQL, o papel não cria bancos nem roles, e a imagem de release recusa PostgreSQL.
- **Desejado:** um app PostgreSQL ganha banco e role exclusivos, com acesso público revogado, como no desktop.
- **Delta:**
  - credencial de administrador do PostgreSQL para o Play;
  - criação de role e banco a partir de `template0`;
  - `pg_hba` restrito;
  - migrations Prisma contra PostgreSQL.

### G3 — Redis para apps
- **Hoje:** nada.
- **Desejado:** os dois servidores, ACL por app e as quatro variáveis do desktop.
- **Delta:**
  - cliente Redis no core;
  - detecção da necessidade (pergunta 12);
  - criação e remoção do usuário ACL;
  - limpeza das chaves do prefixo na desinstalação.

### G4 — Bancada
- **Hoje:** nenhuma.
- **Desejado:** paridade com o desktop (D3).
- **Delta:**
  - drivers no core para MariaDB/MySQL (hoje só SQL cru do Prisma) e Redis;
  - sessões de bancada no servidor;
  - modo protegido;
  - limites de resultado;
  - novas ações de auditoria: o enum `AuditAction` já tem `app_database_create`, `app_database_migrate`, `app_database_remove` e as `paas_database_*` (`apps/core/prisma/schema.prisma:90-92,131-133`); faltam instalar, reiniciar e desinstalar servidor, liberar escrita, escrita ou DDL pela bancada, flush do Redis e mudança de usuário ou permissão (F15);
  - nova rota no painel.

### G5 — Autoridade visual da bancada
- **Hoje:** `.aioson/context/identity.md` (Tinta & Ouro) define tokens e peles, mas não existe padrão de grid editável, editor SQL em abas nem árvore de schema no painel.
- **Desejado:** uma direção visual aprovada antes do PRD da Onda 2.
- **Delta:** protótipo próprio antes do Product, decidido na rodada 1 (F14): bancada SQL e Redis, cards de servidor em Serviços e a etapa do assistente, com estados e largura de celular.
- **Também em aberto:** comportamento em largura de celular. O painel tem shell móvel (`painel-peles`), e um grid de SQL não cabe em 360 px.

### G6 — Formas de instalação
- **Hoje:** o `banco-do-app` funciona no VPS, na instância hospedada e na imagem de release, só para MariaDB.
- **Desejado (F2):** só o VPS no v1. Na instância hospedada e na imagem de release, a etapa mostra o motivo e oferece a conexão externa.
- **Delta (depois do v1):** no hosting, contêineres de PostgreSQL e Redis ao lado da instância, sob demanda; na imagem de release, cliente Prisma por provedor.

### G7 — Backup
- **Hoje:** o módulo legado em container tem `BackupJob` com `pg_dump`/`mysqldump`; os servidores do Play não têm nada.
- **Desejado (F8):** dump automático antes de drop de banco, flush, desinstalação de servidor e remoção de banco de app, guardado no VPS por um prazo, e "Baixar dump" no card do app.
- **Delta:** dump no host (`pg_dump`/`mysqldump` fora do container), com prazo de retenção e limpeza.

## Sources

Artefatos consultados nesta sessão (leitura dirigida):

- **Código do `aioson-play` desktop** (levantamento delegado, somente leitura, consolidado em SRC-01). Conferidos no disco: `src-tauri/src/services/managed_mysql.rs:570-585`, `src-tauri/src/database/protection.rs:1-10`, `src-tauri/src/database/result.rs:13-16` e a lista de `.aioson/context/done/`.
- **Código do `aioson-play-online`:**
  - `scripts/install.sh` (268-280, 486-516, 985-1018);
  - `docker/release/entrypoint.sh` (640-653);
  - `apps/hosting/src/provisioner.ts` (106-131, 839-845, 940);
  - `apps/core/prisma/schema.prisma` (enums `DatabaseEngine` e `AuditAction`, modelos `DatabaseService` e `DatabaseCredential`, 2FA do painel);
  - `apps/core/src/api/routers/databases.ts`;
  - `apps/core/src/app-database/{app-database-service,server-provisioner,connection-tester}.ts`;
  - `apps/core/package.json`, `apps/panel/package.json`;
  - `apps/panel/app/(panel)/services/page.tsx`, `apps/panel/app/(panel)/apps/[slug]/page.tsx`;
  - `apps/panel/lib/nav-items.ts`.
- **Planejamento deste repositório:**
  - `.aioson/context/done/banco-do-app/prd-banco-do-app.md` (decisões do dono, escopo, fora de escopo, adiados, RULE-bda-*, BR-bda-*);
  - `.aioson/context/prd-play-online-refoundation.md` (RULE-refound-01, 04, 05);
  - `.aioson/briefings/auth-servico-embarcado/briefings.md` (página Serviços e runtime systemd);
  - `.aioson/briefings/play-vivo/briefings.md` (Redis com BullMQ como alternativa da fila e emenda da RULE-refound-04);
  - `.aioson/docs/integrations/app-database-choice.md` (contrato antigo do desktop);
  - `.aioson/context/features.md`, `.aioson/context/done/MANIFEST.md`.
- **Portfólio local de apps** (`C:\dev\playapps`, 30 apps, levantado pelo @refiner em 12/out/2026): provider do schema Prisma, variáveis de Redis no `.env.example` e dependências de Redis no `package.json` (achado F1).
- **Sem pesquisa web nesta sessão.** As versões de pacote das distribuições ficam como pergunta 10.

### Source Inventory

Nenhum pack de `plans/` foi usado (`source_plans` é só a conversa). O SHA-256
abaixo foi calculado com `sha256sum` sobre o arquivo no disco em 12/out/2026.

| SRC | Path | Type | Role | Fingerprint | Purpose | Usage |
|---|---|---|---|---|---|---|
| SRC-01 | researchs/play-desktop-bancos-gerenciados/summary.md | research | baseline de paridade | sha256:ee1dc155983b4a829213d71250f94653f1a9ddab126b45fa547f7fa615323935 | o que o desktop faz em servidores, vínculos, bancada, Redis, segurança e o que não atravessa para Linux; alimenta Context, Proposed solution, Risks e Gaps | consulted |

### Source Promise Map

| PROM | Resumo | Source | Locator | Intent | State |
|---|---|---|---|---|---|
| PROM-01 | O Play Online instala e gerencia PostgreSQL | conversa direta (dono, 12/out/2026) | mensagem de ativação, "instalação e gerenciamento dos bancos de dados Postgres" | servidor PostgreSQL por pacote do sistema na página Serviços, banco e role por app (Onda 2) | required |
| PROM-02 | O Play Online instala e gerencia MySQL | conversa direta (dono, 12/out/2026) + D2 | mensagem de ativação, "e mysql"; resposta "Mecanismo" | apps MySQL no MariaDB do Play; MySQL instalado só onde não há MariaDB (Onda 2) | required |
| PROM-03 | O Play Online instala e gerencia Redis | conversa direta (dono, 12/out/2026) | mensagem de ativação, "e também do redis" | servidores de cache e fila, ACL por prefixo, variáveis do desktop (Onda 2) | required |
| PROM-04 | Gerenciar o ciclo de vida dos servidores | conversa direta (dono, 12/out/2026) | mensagem de ativação, "instalação e gerenciamento" | estado, saúde, versão, logs, reiniciar, desinstalar na página Serviços (Onda 2) | required |
| PROM-05 | A opção de gerenciar o banco implementada no desktop | conversa direta (dono, 12/out/2026) + D3 | mensagem de ativação, "a opção de gerenciar o banco que foi implementado no play"; resposta "Bancada" | bancada SQL e Redis com paridade e travas (Ondas 1 e 3) | required |
| PROM-06 | O assistente infere o motor e instala o servidor que falta | conversa direta (dono, 12/out/2026) + D1 | resposta "Assistente" | etapa "Banco de dados" estendida; conexão externa só como saída (Onda 2) | required |
| PROM-07 | Trazer "as implementações" do desktop | conversa direta (dono, 12/out/2026) | mensagem de ativação, "trazer para o play online as implementações" | o comportamento vem; o código Rust/Tauri e os binários de Windows não atravessam (SRC-01 §7) | required |
| PROM-08 | Versões lado a lado e MySQL ao lado do MariaDB | SRC-01 | §1 "Versões lado a lado" | recusado pela D2 nesta feature | not_applicable |

## Open questions

1. **[decision-required] Formas de instalação no v1.** Só o VPS do `install.sh`, ou também a instância hospedada e a imagem de release?
   - Proposta: VPS no v1. Na hospedada e na imagem de release, a etapa mantém o comportamento do BR-bda-04, com o motivo na tela.
   - Dono: o dono.
   - Resolvida na rodada 1 (F2): só o VPS no v1.
2. **[decision-required] Caminho com privilégio para instalar, reiniciar e desinstalar.** Opções:
   - (a) auxiliar root ativado por socket, com lista fixa de operações por motor (padrão do ADR-ase-04);
   - (b) o instalador já instala todos os motores e o painel só liga e desliga;
   - (c) o painel mostra o comando para rodar por SSH.

   A D1 ("ali mesmo") pede (a) ou (b). Dono: @sheldon, com o dono.
   - Resolvida na rodada 1 (F3): opção (a), auxiliar root por socket com comando fixo.
3. **[decision-required] Quem usa a bancada e com que reautenticação.** Só o dono, ou também co-administradores? Liberar escrita exige senha ou código 2FA de novo?
   - Proposta: dono e co-administrador, como na RULE-bda-09, com reautenticação para liberar escrita e para a visão do servidor.
   - Dono: o dono.
   - Resolvida na rodada 1 (F5): como a proposta.
4. **[decision-required] Leitura da RULE-refound-04.** O editor SQL e o console Redis cabem em "o painel não embute IDE/terminal de desenvolvimento"?
   - Proposta: emenda "sem shell interativo; consoles de banco com lista de comandos permitida, limites e auditoria são permitidos".
   - Dono: @product, que escreve a emenda.
   - Resolvida na rodada 1 (F4): emendar; o @product escreve a emenda no PRD.
5. **[decision-required] Bancos do Play e do Auth na bancada e na visão do servidor.** Ocultos, visíveis só para leitura ou fora de alcance?
   - Proposta: ocultos e recusados pelo servidor da bancada. O usuário do Play e o do Auth também não podem ser alterados.
   - Dono: o dono.
   - Resolvida na rodada 1 (F6): como a proposta.
6. **[decision-required] Perfis de conexão externos.** A bancada conecta a qualquer host a partir do VPS, como o desktop faz com perfis? Isso transforma o painel num ponto de acesso à rede interna do provedor.
   - Proposta: no v1, só os bancos que o Play conhece (servidores instalados e conexões externas já registradas para apps).
   - Dono: o dono.
   - Resolvida na rodada 1 (F7): só bancos que o Play conhece, incluindo os bancos em container.
7. **[decision-required] Backup.** v1 sem backup (paridade com o desktop), ou "Baixar dump" sob demanda e dump automático antes de drop, flush ou desinstalação?
   - Dono: o dono.
   - Resolvida na rodada 1 (F8): dump automático antes de ação destrutiva e "Baixar dump" no card do app.
8. **[decision-required] Desinstalar um servidor.** O que acontece com os apps vinculados e com os dados?
   - Proposta: recusar enquanto houver app vinculado. Ao desinstalar, os dados ficam, salvo uma opção explícita de apagar com o nome digitado.
   - Dono: o dono.
   - Resolvida na rodada 1 (F9): como a proposta.
9. **[decision-required] Bancos em container legados (fase Dokploy).** Continuam como hoje, migram para o servidor instalado ou se aposentam com aviso?
   - Dono: @product.
   - Resolvida na rodada 1 (F11): continuam como hoje e abrem na bancada.
10. **[research-able] Versões de PostgreSQL e Redis nos pacotes das distribuições** que o `install.sh` suporta. Também a confirmar:
    - se Redis 6 ou mais novo (ACL) está garantido em todas;
    - como rodar o segundo Redis (fila) pelo pacote (unit modelo do systemd ou configuração própria);
    - como o painel lê a versão.
    - Dono: @sheldon, antes do plano, com registro em `researchs/` (F16).
11. **[research-able] Compatibilidade dos apps Prisma `mysql` com MariaDB** nos recursos que os apps do Catálogo usam, e um sinal para detectar um app que exige MySQL 8 de verdade.
12. **[decision-required] Como o Play sabe que o app precisa de Redis.**
    - Opções: `REDIS_URL` ou `PROJECT_*_REDIS_URL` no `.env.example` (heurística, como a BR-bda-01), ou um campo no manifest. O campo muda o contrato com o aioson.com e o desktop e foi adiado no `banco-do-app`.
    - Proposta: o `.env.example`.
    - Dono: @product.
    - Resolvida na rodada 1 (F12): pelo `.env.example`.
13. **[decision-required] Cópia `_test` por app.** O desktop cria `{nome}_test`. O online também cria?
    - Proposta: não, porque o servidor é produção.
    - Dono: o dono.
    - Resolvida na rodada 1 (F13): não.
14. **[testable] Memória.** VPS de 2 GB com MariaDB, PostgreSQL, dois Redis e três apps: limites padrão por servidor (Redis a 256 MB como no desktop?), medidos na bancada `docker/dev-vps`.
15. **[decision-required] Direção visual da bancada.** Protótipo próprio antes do Product, extração dos padrões da bancada do desktop, ou origem pela intenção com antiobjetivos declarados? E o que a bancada faz em largura de celular (só leitura, aviso ou nada)?
    - Dono: @refiner.
    - Resolvida na rodada 1 (F14): protótipo próprio da bancada, dos cards de servidor e da etapa do assistente, com estados e largura de celular. O comportamento em celular sai do protótipo.
16. **[out-of-scope] Redis como fila do próprio Play.** O `play-vivo` mantém a fila no banco; Redis com BullMQ segue lá como alternativa, não aqui.
17. **[out-of-scope] Versões lado a lado e MySQL ao lado do MariaDB** (D2).
18. **[out-of-scope] Modelagem ER visual** (`database-modeling` e `db-model-sync` do desktop).
19. **[research-able] Demanda real.** Quantos apps elegíveis a VPS no Catálogo usam PostgreSQL (provider do schema Prisma) ou declaram Redis no `.env.example`?
    - Resolvida na rodada 1 (F1) pelo portfólio local: dos 30 apps em `C:\dev\playapps`, 7 usam MySQL, 1 usa SQLite e nenhum usa PostgreSQL ou Redis. A bancada passa a vir primeiro. Apps de terceiros no Catálogo não foram contados.
    - Dono: @refiner, pelo Catálogo do aioson.com ou pelos builds em `C:\dev\playapps`.
20. **[decision-required] Bancada nas outras formas de instalação.** A F2 restringe a instalação de servidores ao VPS. A bancada (Onda 1) também abre os bancos que o Play já alcança na instância hospedada e na imagem de release?
    - Dono: @product.
