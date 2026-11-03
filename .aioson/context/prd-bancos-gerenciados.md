---
feature: bancos-gerenciados
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: .aioson/briefings/bancos-gerenciados/prototype.html
prototype_status: current
prototype_feature: bancos-gerenciados
identity: .aioson/context/identity.md
identity_status: project
---

# PRD — Bancos gerenciados

## Vision

O dono de um Play Online consegue ver e corrigir os dados de qualquer app pelo
próprio painel, sem SSH e sem estragar produção por engano. Todo banco abre só
para leitura, e escrever pede o nome do banco e a confirmação de quem está no painel (o código 2FA ou a senha). Um app que precisa de
PostgreSQL ou Redis instala pelo Catálogo e sobe funcionando. Se o servidor
desse motor ainda não existe no VPS, o Play o instala na hora, a partir do
próprio assistente. É o mesmo comportamento que o Play desktop entregou entre
setembro e outubro de 2026, reimplementado para um painel web num VPS Linux.

## Problem and users

**Dono do Play Online** (single-tenant, VPS próprio ou instância hospedada) e
**co-administrador**:

1. **Para conferir um dado de produção, o dono precisa de SSH.**
   - O card "Banco do app" mostra nome, motor, origem e migrations, e nada mais (`apps/panel/components/features/ManagedDatabaseCard.tsx`).
   - Corrigir um registro exige abrir um túnel até a porta local do MariaDB e configurar um cliente externo, com uma credencial que o painel não mostra.
   - No Play desktop, a bancada faz isso com travas contra estrago.
2. **Um app PostgreSQL não ganha banco do Play.**
   - Num VPS com MariaDB, a etapa "Banco de dados" manda para a conexão externa (BR-bda-04; `apps/panel/components/features/wizard/DatabaseStep.tsx`).
   - Num Play instalado com `--db postgres`, o papel do Play não tem `CREATEDB` nem `CREATEROLE` (`scripts/install.sh:505-516`), e todo app vai para a conexão externa.
3. **Redis não existe no Play Online.**
   - Um `REDIS_URL` no `.env.example` vira um campo de texto comum.
   - Nenhum código do core ou do painel trata Redis, e as dependências não trazem cliente Redis (`apps/core/package.json`).

**Publicador de app** (oficial ou terceiro no aioson.com): declara o banco pelo
schema Prisma ou pelo `DATABASE_URL` do `.env.example`, e passa a poder
declarar Redis pelo `.env.example`, com os mesmos nomes de variável do desktop.

**Demanda medida (F1):**
- Dos 30 apps em `C:\dev\playapps`, 7 usam MySQL (que o MariaDB do Play já atende), 1 usa SQLite e nenhum usa PostgreSQL ou Redis.
- Por isso a bancada vem primeiro: ela já serve os 7 apps.
- PostgreSQL e Redis entram na mesma feature, depois, para os apps e canais (Repositório, terceiros) que vão pedi-los.

## Decisões do dono

| ID | Decisão | Origem |
|---|---|---|
| D1 | O assistente infere o motor do app e instala o servidor que falta ali mesmo; o dono não escolhe motor no caso comum; a conexão externa fica como saída | briefing, 12/out/2026 |
| D2 | Servidores pelo pacote da distribuição (`apt` + `systemd`), uma versão por motor; MySQL só onde o servidor do Play não é MariaDB | briefing, 12/out/2026 |
| D3 | Bancada com paridade ao desktop e as mesmas travas | briefing, 12/out/2026 |
| F1 a F17 | Decisões da rodada 1 do refinamento, todas pela opção recomendada | `.aioson/briefings/bancos-gerenciados/refinement-feedback.applied-round1.json` |
| Pergunta 20 | A bancada vale em todas as formas de instalação (VPS, instância hospedada, imagem de release); só a instalação de servidores fica restrita ao VPS (F2) | resolvida por este PRD: a bancada não precisa de root e o Play já alcança o banco da instância hospedada (decisão 6 do `banco-do-app`) |

## Decisões anteriores reconciliadas

| Origem | O que dizia | Neste PRD |
|---|---|---|
| Decisão 4 do `banco-do-app` | Sem escolher motor e sem container | Mantida: o Play infere o motor e não cria container. Muda só que o Play passa a ter mais de um motor e instala o que falta |
| BR-bda-04 | App PostgreSQL ou Play em PostgreSQL vão para a conexão externa | Substituída no VPS: o Play instala o PostgreSQL ou cria banco no PostgreSQL do Play. A conexão externa fica para quando instalar não é possível (BR-bgr-03) |
| Adiamento "Caminho padrão com o servidor do Play em PostgreSQL" (`banco-do-app`) | O papel do Play não cria bancos nem roles | Entra no escopo (CAP-bgr-assistente-instala) |
| RULE-bda-02 | Um banco por app | Mantida; sem cópia `_test` (F13) |
| RULE-refound-04 | "O painel não embute IDE/terminal de desenvolvimento" | Emendada (F4): o painel não embute shell interativo do sistema; ferramentas de banco com lista de comandos permitida, limites, modo protegido e auditoria são permitidas (RULE-bgr-17) |
| RULE-refound-05 | Banco gerenciado nunca expõe porta pública por padrão | Mantida para todo servidor instalado (RULE-bgr-09) |
| RULE-refound-01 | O contrato do app não muda entre desktop e online | Mantida: as variáveis de Redis usam os nomes do desktop (RULE-bgr-13) |
| Bancos em container (`banco-do-app`) | Continuam listados, utilizáveis e removíveis | Mantido e estendido: também abrem na bancada; nenhum banco novo nasce em container (F11) |

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-bgr-bancada-sql | O dono abre qualquer banco que o Play conhece, numa árvore por origem, roda SQL em abas e lê o resultado numa grade com limites, exportável em CSV | Dono ou co-admin abre Dados › Bancada, ou "Abrir na bancada" no card do app | required | PROM-05 e PROM-07; F1 põe a bancada primeiro |
| CAP-bgr-modo-protegido | Todo banco abre só para leitura; escrever pede o nome do banco e a reautenticação, vale 10 minutos e é auditado; a grade fica editável com aplicar/descartar | Dono ou co-admin libera a escrita | required | D3, F5, F6, F15 |
| CAP-bgr-consultas-salvas | O dono guarda, abre, renomeia e apaga consultas que roda sempre | Dono ou co-admin no editor | required | Paridade com a biblioteca de consultas do desktop (PROM-07) |
| CAP-bgr-visao-servidor | O dono vê e administra bancos e usuários de cada servidor, sem alcançar os do sistema | Dono ou co-admin abre Dados › Visão do servidor e confirma a senha | required | D3 (visão do servidor do desktop), F5, F6 |
| CAP-bgr-dump | Antes das remoções de dados da F8 (apagar banco, esvaziar Redis, desinstalar servidor apagando dados, remover o banco ou o Redis de um app), o Play gera um dump e o guarda por 7 dias; o dono baixa o dump do banco de um app quando quiser | Ação destrutiva, ou "Baixar dump" no card | required | F8 |
| CAP-bgr-card-app | A página do app leva ao banco e ao Redis do app na bancada e mostra o estado real das migrations | Dono na página do app | required | Entrada da bancada pelo app (briefing, seção 3) |
| CAP-bgr-servidores | A página Serviços lista os servidores de banco do Play e deixa instalar, reiniciar, trocar senha de admin, ajustar o teto do Redis, ver o log e desinstalar, sem dar root ao painel | Dono ou co-admin em Serviços | required | PROM-01 a PROM-04; D2, F2, F3, F9, F10 |
| CAP-bgr-sinais | Serviços abre pelo que pede ação: servidor fora, Redis perto do teto, disco de dados cheio | Dono abre Serviços | required | F17 |
| CAP-bgr-assistente-instala | O assistente e o "Criar banco" instalam o servidor que falta e criam o banco do app no motor que o app usa | Dono instala um app pelo Catálogo, ou cria o banco na página do app | required | PROM-06, D1; fecha BR-bda-04 no VPS |
| CAP-bgr-redis-app | Um app que declara Redis recebe usuário próprio nos servidores de cache e fila, limitado ao prefixo dele, e as quatro variáveis do desktop | Instalação pelo Catálogo de um app com Redis no `.env.example` | required | PROM-03, F10, F12 |
| CAP-bgr-bancada-redis | O dono navega as chaves do app por prefixo, lê valores e, com a escrita liberada, muda TTL, apaga com desfazer e esvazia com dump | Dono ou co-admin abre Dados › Redis | required | PROM-05 (Redis), F1 (Onda 3) |

### Ordem de entrega (F1)

As três ondas ficam na mesma feature, nesta ordem:

1. **Onda 1:** CAP-bgr-bancada-sql, CAP-bgr-modo-protegido, CAP-bgr-consultas-salvas, CAP-bgr-visao-servidor, CAP-bgr-dump e CAP-bgr-card-app. Usa os bancos que já existem.
2. **Onda 2:** CAP-bgr-servidores, CAP-bgr-sinais, CAP-bgr-assistente-instala e CAP-bgr-redis-app.
3. **Onda 3:** CAP-bgr-bancada-redis, que depende dos servidores Redis da Onda 2.

## Source Coverage

| Promise | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| PROM-01 | required | CAP-bgr-servidores, CAP-bgr-assistente-instala / AC-bgr-20, AC-bgr-21, AC-bgr-26, AC-bgr-29 | PostgreSQL instalado pelo pacote da distribuição, com banco e role por app (D2, D1) |
| PROM-02 | required | CAP-bgr-servidores, CAP-bgr-assistente-instala / AC-bgr-20, AC-bgr-29 | Apps MySQL usam o MariaDB do Play (já entregue pelo `banco-do-app`); o MySQL só se instala num Play cujo banco é PostgreSQL (D2) |
| PROM-03 | required | CAP-bgr-servidores, CAP-bgr-redis-app / AC-bgr-20, AC-bgr-30, AC-bgr-31, AC-bgr-45 | Servidores de cache e fila, ACL por prefixo, variáveis do desktop (F10, F12) |
| PROM-04 | required | CAP-bgr-servidores, CAP-bgr-sinais / AC-bgr-22, AC-bgr-23, AC-bgr-24, AC-bgr-25, AC-bgr-42 | Estado, saúde, versão, logs, reiniciar, desinstalar, sinais de atenção |
| PROM-05 | required | CAP-bgr-bancada-sql, CAP-bgr-modo-protegido, CAP-bgr-consultas-salvas, CAP-bgr-visao-servidor, CAP-bgr-bancada-redis / AC-bgr-01 a AC-bgr-16, AC-bgr-32 a AC-bgr-35, AC-bgr-43, AC-bgr-46 | Bancada SQL e Redis com paridade e travas (D3) |
| PROM-06 | required | CAP-bgr-assistente-instala / AC-bgr-26, AC-bgr-27, AC-bgr-28 | O assistente infere o motor e instala o que falta (D1) |
| PROM-07 | required | CAP-bgr-bancada-sql, CAP-bgr-modo-protegido, CAP-bgr-consultas-salvas / AC-bgr-03, AC-bgr-07, AC-bgr-13 | O comportamento do desktop vem com os mesmos limites e travas; o código Rust/Tauri e os binários de Windows não atravessam (`researchs/play-desktop-bancos-gerenciados/summary.md` §7) |
| PROM-08 | not_applicable | — | Versões lado a lado e MySQL ao lado do MariaDB foram recusados pela D2 |

### Decisões aprovadas na revisão (rodada 1)

Fonte vinculante: `.aioson/briefings/bancos-gerenciados/refinement-report.md`
(`Status: applied`, `Approved review authority: binding`, applied hash
`9dd9f0a7…`), arquivo `refinement-feedback.applied-round1.json`.

| Decisão | Seleção | PROM | CAP / AC |
|---|---|---|---|
| F1 | `bancada-primeiro` | PROM-05, PROM-01, PROM-03, PROM-06 | Ordem de entrega acima |
| F2 | `so-vps` | PROM-01, PROM-03 | CAP-bgr-servidores / AC-bgr-27, AC-bgr-39 |
| F3 | `socket-lista-fixa` | PROM-04 | CAP-bgr-servidores / AC-bgr-23 |
| F4 | `emendar-regra` | PROM-05 | RULE-bgr-17 / AC-bgr-34 |
| F5 | `dono-coadmin-reauth` | PROM-05 | CAP-bgr-modo-protegido, CAP-bgr-visao-servidor / AC-bgr-08, AC-bgr-14, AC-bgr-36, AC-bgr-37 |
| F6 | `ocultos-recusados` | PROM-05 | RULE-bgr-01 / AC-bgr-12, AC-bgr-14 |
| F7 | `so-conhecidos` | PROM-05 | RULE-bgr-02 / AC-bgr-01 |
| F8 | `dump-antes-destrutivo` | PROM-04, PROM-05 | CAP-bgr-dump / AC-bgr-17, AC-bgr-18 |
| F9 | `recusar-preservar` | PROM-04 | CAP-bgr-servidores / AC-bgr-42 |
| F10 | `dois-servidores` | PROM-03 | CAP-bgr-servidores, CAP-bgr-redis-app / AC-bgr-20, AC-bgr-30 |
| F11 | `manter-legado` | PROM-05 | RULE-bgr-18 / AC-bgr-01 |
| F12 | `env-example` | PROM-03 | CAP-bgr-redis-app / AC-bgr-30 |
| F13 | `sem-test` | PROM-01 | RULE-bgr-16 / AC-bgr-26 |
| F14 | `prototipo-completo` | PROM-05, PROM-06 | Prototype contract |
| F15 | recomendação aceita | PROM-05 | RULE-bgr-07 / AC-bgr-11, AC-bgr-38 |
| F16 | recomendação aceita | PROM-01, PROM-03 | OQ-bgr-01, resolvida (`researchs/pacotes-banco-distros-2026/summary.md`) |
| F17 | `sinais-atencao` | PROM-04 | CAP-bgr-sinais / AC-bgr-25 |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-bgr-bancada-sql | O painel não tem ferramenta de SQL. A navegação tem Apps, Catálogo, Repositório, Domínios, Serviços, Configurações e Logs, mais o grupo de trabalho de fundo (`apps/panel/lib/nav-items.ts:41-53`). O core só tem driver `pg` no testador de conexão (`apps/core/src/app-database/connection-tester.ts:5`) e fala com o MariaDB por SQL cru do Prisma (`apps/core/src/app-database/server-provisioner.ts:20-21`). Os registros de banco que o Play conhece já existem: o banco do app no servidor do Play e a conexão externa (`apps/core/src/app-database/app-database-service.ts:74,255`) o banco em container (`DatabaseService`, `apps/core/prisma/schema.prisma:644`) e o `app_<slug>` do canal Repositório, que usa a credencial do próprio Play (`apps/core/src/app-database/unrecorded-database.ts`, `apps/panel/lib/install-actions.ts:347-366`) | new | Grupo "Dados" na navegação com a Bancada: árvore por origem montada desses registros, editor em abas com lista de comandos permitida, conexão com usuário limitado ao banco, execução e cancelamento no servidor, grade com limites e CSV |
| CAP-bgr-modo-protegido | Não há trava de escrita. As ações de banco só exigem sessão (`apps/panel/lib/database-actions.ts:12-31`). A senha do painel é a da conta aioson.com, conferida na troca de credenciais do login (`apps/panel/lib/auth-actions.ts:345`), com limite de tentativas (`apps/panel/lib/rate-limit.ts`) e 2FA TOTP opcional (`apps/core/prisma/schema.prisma:355-359`, `apps/panel/lib/totp-actions.ts`) | new | Lacre por banco: leitura em transação só de leitura desfeita no fim; liberação com nome digitado e reautenticação pelo mesmo caminho do login; prazo de 10 minutos; edição de células com aplicar e descartar; auditoria |
| CAP-bgr-consultas-salvas | Nada guarda consultas: o schema não tem modelo de consulta salva (`apps/core/prisma/schema.prisma`), e as ações de banco do painel só tratam o banco do app (`apps/panel/lib/database-actions.ts:52-119`) | new | Biblioteca de consultas no banco do Play, por instalação |
| CAP-bgr-visao-servidor | O Play cria banco e usuário de app (`apps/core/src/app-database/server-provisioner.ts:207-240`). O usuário do Play no MariaDB tem `GRANT ALL PRIVILEGES ON *.* … WITH GRANT OPTION` (`scripts/install.sh:497`), e o mesmo servidor guarda o banco do painel e o do Auth. Não há listagem de bancos nem de usuários | new | Visão do servidor atrás de reautenticação, com bancos e usuários de cada servidor e os do sistema ocultos e recusados |
| CAP-bgr-dump | Só o módulo de container faz dump, por `pg_dump`/`mysqldump` dentro do container (`apps/core/src/api/routers/databases.ts:343-412`, `BackupJob` em `apps/core/prisma/schema.prisma:781`). A desinstalação remove o banco do app sem dump (`apps/core/src/app-database/app-database-service.ts:409`) | extend | Dump no host antes de toda ação destrutiva, com retenção de 7 dias, e "Baixar dump" no card |
| CAP-bgr-card-app | O card "Banco do app" mostra o banco, cria, aplica migrations e confirma a remoção em modal (`apps/panel/components/features/ManagedDatabaseCard.tsx`, `apps/panel/components/features/AppDatabaseDialogs.tsx`, `apps/panel/app/(panel)/apps/[slug]/page.tsx:276`). Não tem atalho para a bancada nem seção de Redis | extend | "Abrir na bancada", "Baixar dump", migrations pendentes nomeadas e "Aplicar migrations" desativado sem pendência, seção "Redis do app" |
| CAP-bgr-servidores | A página Serviços mostra só o card do Auth (`apps/panel/components/features/AuthServiceCard.tsx`, rota `/services` em `apps/panel/lib/nav-items.ts:45`). Só o instalador instala servidor de banco, e só o do próprio Play (`scripts/install.sh:268-280`). O core roda sem privilégio sob `NoNewPrivileges` (`scripts/systemd/aioson-play-online.service:33`). O único privilégio do painel é reiniciar o Auth por uma unit de socket com comando fixo (`scripts/systemd/aioson-auth-restart.socket`, `apps/core/src/auth-service/restart-trigger.ts:8-39`). Nenhum modelo Prisma descreve servidores | extend | Servidores de banco em linhas na página Serviços, com ações pelo mesmo padrão de unit de socket, uma por operação e motor; registro dos servidores e da credencial de admin cifrada (`apps/core/src/database-services/secret-crypto.ts`) |
| CAP-bgr-sinais | Serviços não tem bloco de atenção; o card do Auth mostra só o estado dele (`apps/panel/components/features/AuthServiceCard.tsx`). O temporizador do marca-passo existe (`scripts/systemd/aioson-play-online-heartbeat.timer`), mas não há superfície de atenção para servidores | new | Indicadores de atenção no topo de Serviços, cada um levando à ação |
| CAP-bgr-assistente-instala | A etapa "Banco de dados" escolhe entre o servidor do Play e a conexão externa, com os motivos `app_postgresql`, `server_postgresql` e `no_privilege` (`apps/panel/components/features/wizard/DatabaseStep.tsx`, `apps/core/src/app-database/app-database-service.ts:46-49,184-208`). O papel PostgreSQL do Play não cria bancos nem roles (`scripts/install.sh:505-516`). A imagem de release recusa PostgreSQL como banco do Play (`docker/release/entrypoint.sh:644-653`) | extend | No VPS, os motivos `app_postgresql` e `server_postgresql` viram "instalar e continuar" ou "criar no servidor do Play". A conexão externa fica para a hospedada, a imagem de release, o auxiliar ausente e a falha de instalação |
| CAP-bgr-redis-app | Nenhum tratamento de Redis. O editor de variáveis mascara a lista de URLs de banco sem Redis (`apps/core/src/lifecycle/runners/env-reader.ts:119-143`). A detecção de banco lê o `.env.example` e o schema Prisma (`apps/core/src/app-database/database-requirement.ts`) | new | Detecção de Redis pelo `.env.example`, usuário ACL por app, entrega das quatro variáveis, mascaramento delas no editor, remoção na desinstalação |
| CAP-bgr-bancada-redis | Nenhuma ferramenta de Redis: nem o core nem o painel têm cliente Redis nas dependências (`apps/core/package.json`, `apps/panel/package.json`) | new | Bancada Redis por prefixo, com lacre de escrita, TTL, apagar com desfazer, esvaziar com dump, métricas e console com lista permitida |

## MVP scope

Tudo o que está nos 11 CAPs acima, entregue na ordem das três ondas:

- **Bancada SQL:** árvore de origens, abas, execução e cancelamento, limites, CSV, consultas salvas.
- **Lacre de escrita:** reautenticação, prazo de 10 minutos, edição de células e auditoria.
- **Visão do servidor:** bancos e usuários, com os do sistema ocultos e recusados.
- **Dump:** automático antes de ação destrutiva, mais "Baixar dump" no card do app.
- **Servidores na página Serviços:** MariaDB do Play, PostgreSQL, Redis cache, Redis fila e a linha do MySQL, com sinais de atenção.
- **Assistente e "Criar banco":** instalam o PostgreSQL (ou o MySQL num Play em PostgreSQL) e o Redis que faltam.
- **Play em PostgreSQL:** passa a criar bancos e roles de app.
- **Redis do app:** cache e fila, prefixo e as quatro variáveis.
- **Bancada Redis.**
- **Formas de instalação:** a bancada vale nas três; a instalação de servidores, só no VPS.

## Out of scope

- Versões lado a lado e MySQL ao lado do MariaDB (D2).
- Instalação de servidores na instância hospedada e na imagem de release (F2): ali, conexão externa com o motivo.
- Perfis de conexão livres na bancada (F7).
- Banco `_test` por app (F13).
- Migrar ou aposentar bancos em container (F11).
- Atalho de túnel SSH e URL revelada para cliente externo (não selecionado em F17).
- Mudar o banco ou o motor do próprio painel.
- Redis como fila do próprio Play (fica com o `play-vivo`).
- Modelagem ER visual.
- Shell interativo do sistema em qualquer forma (RULE-bgr-17).

## Deferred

| Ideia | Por que fica para depois |
|---|---|
| Sinais de atenção dos servidores também no "Precisa de você" do `play-vivo` | A F17 condicionou a integração à entrega dessa superfície, que ainda não existe (`play-vivo` em andamento; o painel só tem `/heartbeat` e `/runs`) |
| Restaurar um dump pela interface | O desktop também não restaura; os dumps ficam no disco para restauração por SSH |
| Backup agendado dos bancos de app | Escopo próprio de proteção de dados; o `banco-do-app` já o adiou |
| Transação explícita entre comandos (commit e rollback, como no desktop) | A sessão web pode cair com a transação aberta e travar tabelas de produção; cada comando confirma a própria transação (AC-bgr-09) |
| Dump antes de DROP TABLE e TRUNCATE | A F8 listou as remoções que geram dump; essas duas confirmam em modal com as linhas que somem |
| Desinstalar um app quando o dump falha (forçar sem dump) | A F8 manda não remover sem dump; o dono libera disco ou religa o servidor e tenta de novo |
| Reautenticação para "Baixar dump" | O download é uma leitura em massa; por ora, exige sessão e vai para a auditoria |
| Instalação de servidores na instância hospedada | Muda o provisionador do hosting e as cotas (risco 12 do briefing) |

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-bgr-01 | Os bancos e usuários do sistema nunca aparecem na bancada nem na visão do servidor, e um comando que os cite é recusado antes de chegar ao servidor. São eles: o banco do próprio painel, qualquer que seja o nome (o do `DATABASE_URL` do painel; `aioson_play_online` no VPS, `play_online` na instância hospedada); o banco do Auth; os usuários do painel e do Auth (`aioson`, `play`, `aioson_auth`); `root` e o superusuário `postgres`; e os esquemas de sistema (`mysql`, `performance_schema`, `sys`, `pg_catalog`), inclusive as tabelas de credenciais (`mysql.global_priv`, `mysql.user`, `pg_authid`, `pg_shadow`) | invariant | CAP-bgr-bancada-sql, CAP-bgr-visao-servidor | F6; `apps/hosting/src/provisioner.ts:112-113` |
| RULE-bgr-02 | A bancada só abre bancos que o Play conhece: banco de app criado pelo Play no servidor do Play ou num servidor instalado pelo Play (inclusive o `app_<slug>` do canal Repositório), banco em container e conexão externa registrada para um app pelo teste de conexão. Um `DATABASE_URL` que o Play não registrou não abre: o card do app oferece registrá-lo pelo teste de conexão do `banco-do-app`, que recusa alvos internos | rule | CAP-bgr-bancada-sql | F7; `apps/core/src/app-database/unrecorded-database.ts` |
| RULE-bgr-03 | Todo banco abre protegido. Cada consulta roda numa transação só de leitura, desfeita no fim, e um comando fora das classes de leitura da RULE-bgr-21 não é enviado | invariant | CAP-bgr-modo-protegido | D3; paridade com o desktop |
| RULE-bgr-04 | Liberar escrita (num banco ou num prefixo Redis), abrir a visão do servidor e trocar a senha de admin de um servidor exigem a reautenticação do usuário da sessão: com 2FA ativo, o código 2FA, conferido no próprio Play; sem 2FA, a senha da conta, conferida no aioson.com pelo mesmo caminho do login. As falhas contam num limite próprio, separado do login: na quinta falha em 15 minutos, novas tentativas pausam por 15 minutos, e o login não é afetado. A liberação vale 10 minutos, só para a sessão de quem liberou e só naquele banco ou prefixo, e volta ao protegido sozinha | rule | CAP-bgr-modo-protegido, CAP-bgr-visao-servidor, CAP-bgr-bancada-redis | F5 ("a senha, ou o código 2FA, se ativo"); protótipo aprovado (cinco tentativas e 15 minutos) |
| RULE-bgr-05 | O dono e o co-administrador usam a bancada, a visão do servidor e os servidores; sem sessão ativa, nada roda | rule | feature-wide | F5; RULE-bda-09 |
| RULE-bgr-06 | Limites por comando: 500 linhas, 1 MB de resultado, 64 KB por célula (célula maior mostra o tamanho e fica só leitura), 1 MB de SQL e 30 segundos de execução. Cada aba roda um comando por vez, e um texto com mais de um comando é recusado. Um comando que passa de 30 segundos é interrompido e desfeito | rule | CAP-bgr-bancada-sql | Paridade com o desktop; protótipo aprovado |
| RULE-bgr-07 | A auditoria registra quem, quando, o banco, prefixo ou servidor e o tipo da ação, nunca os valores das linhas, o texto do SQL nem senhas, para estas ações: liberação de escrita; comando que escreve; DDL; edição de célula aplicada; exportação (CSV e dump); criação e remoção de banco; criação, alteração, troca de senha e remoção de usuário; no Redis, mudança de TTL, chave apagada, comando de escrita no console e esvaziamento; e instalação, reinício, troca de senha, ajuste de teto e desinstalação de servidor. A mensagem de erro do servidor não vai para a auditoria, só a classe do erro | invariant | feature-wide | F15 |
| RULE-bgr-08 | O Play gera um dump antes de cada remoção de dados da F8: apagar banco, esvaziar prefixo ou servidor Redis, desinstalar servidor apagando dados e remover o banco ou o Redis de um app na desinstalação. Os arquivos ficam em `/opt/aioson/play-online/dumps`, legíveis só pelo usuário do serviço, por 7 dias. O formato é restaurável pelas ferramentas do motor (`psql`/`pg_restore`, `mysql`); para Redis, é um arquivo documentado restaurável por `RESTORE`. Se o dump falha, a remoção não acontece, e a mensagem diz a causa e o que fazer | rule | CAP-bgr-dump | F8 |
| RULE-bgr-09 | Todo servidor instalado pelo Play escuta só em `127.0.0.1`, e o usuário `default` do Redis fica desligado | invariant | CAP-bgr-servidores | RULE-refound-05; desktop |
| RULE-bgr-10 | Desinstalar um servidor é recusado enquanto houver app vinculado. Sem apps, confirma em modal, remove o pacote e preserva os dados, salvo a opção explícita de apagá-los, com o nome digitado e o dump. O servidor de banco do próprio painel (MariaDB ou PostgreSQL) nunca é parado nem desinstalado pelo painel. Reinstalar um servidor desinstalado com dados preservados volta a usar esses dados | rule | CAP-bgr-servidores | F9 |
| RULE-bgr-11 | Instalar servidores só existe no VPS instalado pelo `install.sh`. Na instância hospedada e na imagem de release, a etapa mostra o motivo e oferece a conexão externa, para banco e para Redis | rule | CAP-bgr-servidores, CAP-bgr-assistente-instala, CAP-bgr-redis-app | F2 |
| RULE-bgr-12 | O core nunca ganha root. Instalar, reiniciar e desinstalar servidor passam por um auxiliar root ativado por socket, uma unit por operação e motor, com comando fixo e nenhum parâmetro vindo da requisição. Trocar a senha de admin e ajustar o teto do Redis não passam pelo auxiliar: usam a conexão de administrador do próprio servidor, e o teto fica gravado na configuração dele | invariant | CAP-bgr-servidores | F3; ADR-ase-04; `apps/core/src/auth-service/restart-trigger.ts` |
| RULE-bgr-13 | O app com Redis recebe, nos dois servidores, um usuário ACL que só alcança `{slug}:*`, sem comandos administrativos. Recebe também `PROJECT_CACHE_REDIS_URL`, `PROJECT_QUEUE_REDIS_URL`, `REDIS_URL` (igual ao cache) e `PROJECT_REDIS_KEY_PREFIX`, os nomes do desktop. Usuários ACL e teto sobrevivem a reinícios | rule | CAP-bgr-redis-app | F10, F12; RULE-refound-01; `researchs/pacotes-banco-distros-2026/summary.md` |
| RULE-bgr-14 | No Redis, apagar chave, mudar TTL, esvaziar e rodar comando de escrita no console exigem a escrita liberada para aquele prefixo e servidor | rule | CAP-bgr-bancada-redis | Protótipo aprovado; REVIEW-REF-007 |
| RULE-bgr-15 | O console Redis roda com o usuário do app e uma lista permitida. Recusa CONFIG, ACL, SHUTDOWN, AUTH, HELLO, KEYS, MONITOR, SUBSCRIBE, PSUBSCRIBE, DEBUG, SCRIPT, EVAL, MODULE, MIGRATE e REPLICAOF, além de chaves fora do prefixo. FLUSHDB e FLUSHALL não rodam como o app: abrem a confirmação de esvaziar o servidor, uma ação de administrador | rule | CAP-bgr-bancada-redis | Desktop; protótipo aprovado |
| RULE-bgr-16 | Cada app tem no máximo um banco, sem cópia `_test` | invariant | CAP-bgr-assistente-instala | F13; RULE-bda-02 |
| RULE-bgr-17 | O painel não embute shell interativo do sistema. Ferramentas de banco com lista de comandos permitida (RULE-bgr-15, RULE-bgr-21), limites, modo protegido e auditoria são permitidas (emenda da RULE-refound-04) | invariant | feature-wide | F4 |
| RULE-bgr-18 | Nenhum banco novo nasce em container; os bancos em container existentes seguem utilizáveis, removíveis e abríveis na bancada | rule | CAP-bgr-bancada-sql | F11 |
| RULE-bgr-19 | Banco e usuário de app só saem pela desinstalação do app; a visão do servidor recusa apagá-los e diz o caminho | rule | CAP-bgr-visao-servidor | Protótipo aprovado |
| RULE-bgr-20 | Uma instalação de app que falha não deixa banco, usuário nem registro do app. Um servidor instalado no meio do assistente fica, porque pertence ao Play | rule | CAP-bgr-assistente-instala | Briefing; RULE-bda-06 |
| RULE-bgr-21 | O editor SQL aceita só uma lista de classes de comando. Protegido: SELECT, WITH, SHOW, EXPLAIN e DESCRIBE. Com a escrita liberada, também INSERT, UPDATE, DELETE, TRUNCATE e criar, alterar ou apagar tabela, índice ou view do próprio banco. Sempre recusados antes de chegar ao servidor: criar ou apagar banco; criar, alterar ou apagar usuário ou role; GRANT e REVOKE; comandos de servidor (SET GLOBAL, KILL, SHUTDOWN, INSTALL PLUGIN); leitura ou escrita de arquivo (LOAD DATA, LOAD_FILE, SELECT … INTO OUTFILE ou DUMPFILE, COPY … TO/FROM arquivo ou PROGRAM); chamada de procedimento; e criação de extensão. Bancos e usuários se administram só pela visão do servidor | invariant | CAP-bgr-modo-protegido | D3 (travas do desktop, `R/database/protection.rs:1-8` em `researchs/play-desktop-bancos-gerenciados/summary.md` §3); RULE-bgr-17 |
| RULE-bgr-22 | Executar um comando que escreve, com a escrita liberada, pede antes um modal que nomeia o comando, a tabela e o efeito: num UPDATE ou DELETE sem WHERE, o número de linhas atingidas; num DROP TABLE ou TRUNCATE, as linhas que somem. Aplicar edições da grade, apagar consulta salva, apagar usuário, reiniciar e desinstalar servidor também confirmam em modal | rule | CAP-bgr-modo-protegido, CAP-bgr-servidores | `.aioson/rules/status-change-confirmation.md` |
| RULE-bgr-23 | Uma instalação de servidor por motor por vez: um segundo pedido acompanha o progresso da que já roda. O estado da instalação fica gravado. Recarregar a página ou fechar o navegador não a cancela, e uma instalação interrompida por reinício do core aparece como interrompida, com "Tentar de novo" | rule | CAP-bgr-servidores, CAP-bgr-assistente-instala | Revisão do @sheldon (passada 2) |
| RULE-bgr-24 | Nomes reservados para banco e usuário criados pela visão do servidor: os que começam com `aioson`, `app_` ou `play`, e `mysql`, `information_schema`, `performance_schema`, `sys`, `postgres`, `template0`, `template1` e `root` | rule | CAP-bgr-visao-servidor | `apps/core/src/app-database/server-provisioner.ts:67-68`; canal Repositório |
| RULE-bgr-25 | Usuários criados pela visão do servidor entram pelo mesmo caminho dos usuários de app daquela instalação (`127.0.0.1` e `localhost` no VPS; a rede interna da instância na hospedada) e só no banco escolhido | rule | CAP-bgr-visao-servidor | `apps/core/src/app-database/server-provisioner.ts:141-143` |
| RULE-bgr-26 | A bancada nunca usa a credencial de administrador do servidor nem a do próprio painel para abrir o banco de um app. Conecta com um usuário limitado àquele banco: o do app, quando o Play o criou só para ele; um usuário próprio da bancada, limitado ao banco, quando o app usa a credencial do Play (canal Repositório); e a credencial registrada, na conexão externa. A credencial de administrador serve só às ações fixas da visão do servidor e de Serviços | invariant | CAP-bgr-bancada-sql, CAP-bgr-modo-protegido | `scripts/install.sh:497`; OQ-bda-03 do `banco-do-app` |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-bgr-01 | O servidor do motor do app está instalado e o Play pode criar bancos nele | A etapa diz que um banco novo será criado nele, sem pedir escolha | AC-bgr-26 |
| BR-bgr-02 | O servidor do motor falta, a instalação é o VPS e o auxiliar existe | A etapa oferece "Instalar <motor> e continuar" | AC-bgr-26 |
| BR-bgr-03 | Instalar não é possível: instância hospedada, imagem de release ou VPS antigo sem as units do auxiliar | A etapa mostra o motivo (no VPS antigo, "rode o install.sh de novo") e oferece a conexão externa com teste | AC-bgr-27 |
| BR-bgr-04 | O `apt` está ocupado | O progresso diz que espera outra instalação e tenta de novo por até 5 minutos; depois, falha com o motivo | AC-bgr-21 |
| BR-bgr-05 | A instalação do servidor falha | O motivo aparece, com "Tentar de novo" e "Usar uma conexão externa"; nenhum banco é criado | AC-bgr-27 |
| BR-bgr-06 | App MySQL e Play em MariaDB | O MariaDB do Play serve o app, como hoje | AC-bgr-29 |
| BR-bgr-07 | App MySQL e Play em PostgreSQL | A etapa oferece instalar o motor MySQL que a distribuição traz: MySQL 8.0 no Ubuntu, MariaDB no Debian 12 (que não tem `mysql-server`). Serviços e a etapa nomeiam o motor de fato instalado | AC-bgr-29 |
| BR-bgr-08 | O `.env.example` declara `REDIS_URL` ou `PROJECT_*_REDIS_URL` | O app ganha o Redis próprio; o Redis que falta se instala na etapa; com a fila a 85% do teto ou mais, a etapa avisa | AC-bgr-30 |
| BR-bgr-09 | Reautenticação sem 2FA e o aioson.com não responde | É recusada com o motivo e a sugestão de ativar o 2FA; o banco continua protegido. Com 2FA ativo, o código basta | AC-bgr-36 |
| BR-bgr-10 | Um comando que escreve com o banco protegido | É recusado sem chegar ao servidor, com "Liberar escrita" ao lado | AC-bgr-07 |
| BR-bgr-11 | Um comando cita banco, usuário ou tabela do sistema | É recusado sem chegar ao servidor | AC-bgr-12 |
| BR-bgr-12 | O prazo de escrita acaba | O lacre volta ao protegido, as alterações pendentes da grade são descartadas e um aviso diz isso | AC-bgr-08 |
| BR-bgr-13 | Apagar banco ou usuário de app pela visão do servidor | Recusado, com o caminho: desinstalar o app | AC-bgr-15, AC-bgr-16 |
| BR-bgr-14 | Desinstalar servidor com app vinculado | Recusado, listando os apps | AC-bgr-42 |
| BR-bgr-15 | O dump antes de uma remoção falha | Nada é removido, e a mensagem diz por quê | AC-bgr-17 |
| BR-bgr-16 | Servidor fora, Redis a 90% do teto ou mais, ou disco do diretório de dados a 85% ou mais | Um indicador em "Pede atenção" leva à ação | AC-bgr-25 |
| BR-bgr-17 | O resultado passa de um limite | A grade corta e o cabeçalho diz qual limite cortou | AC-bgr-03 |
| BR-bgr-18 | O Play não conhece nenhum banco | A bancada mostra o estado vazio com "Instalar do Catálogo" e "Ver servidores" | AC-bgr-05 |
| BR-bgr-19 | O servidor do banco aberto não responde | A bancada mostra o erro com host, porta e hora, "Tentar de novo" e o link para Serviços | AC-bgr-05 |
| BR-bgr-20 | A instalação não tem Redis | Dados › Redis mostra o estado vazio com o motivo | AC-bgr-35 |
| BR-bgr-21 | Play instalado com `--db postgres` antes desta feature (papel sem `CREATEDB` e `CREATEROLE`) | A etapa diz "rode o install.sh de novo" e oferece a conexão externa; depois do `install.sh`, o Play cria bancos e roles | AC-bgr-29 |
| BR-bgr-22 | O app declara Redis e instalar não é possível (hospedada, imagem de release, VPS antigo) | A etapa pede a URL de um Redis externo, com o formato validado junto ao campo, e o app recebe as quatro variáveis com essa URL | AC-bgr-45 |
| BR-bgr-23 | A linha editada na grade mudou ou sumiu desde a leitura | A aplicação para, nenhuma linha muda, e o resultado nomeia as linhas em conflito com "Recarregar" | AC-bgr-10 |
| BR-bgr-24 | Um comando de classe proibida pela RULE-bgr-21 | É recusado antes do servidor, nomeando a classe e o caminho (visão do servidor, quando houver) | AC-bgr-46 |
| BR-bgr-25 | Um segundo pedido de instalação do mesmo motor | Acompanha o progresso da instalação que já roda | AC-bgr-21 |
| BR-bgr-26 | O prazo de escrita acaba com um comando de escrita rodando | O comando termina; os seguintes são recusados | AC-bgr-08 |
| BR-bgr-27 | O dump do banco de um app falha na desinstalação do app | A desinstalação para antes de remover qualquer coisa e diz a causa (disco cheio, servidor fora) | AC-bgr-17 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-bgr-01 | CAP-bgr-bancada-sql | Dados › Bancada lista os bancos que o Play conhece (RULE-bgr-02), agrupados por origem: servidor do Play (com motor e versão), servidor instalado pelo Play, container criado antes dos servidores e conexão externa (com o host). Cada banco mostra o app ou "avulso, sem app" e o estado do lacre. O rodapé diz quais bancos do sistema estão ocultos. Com o conteúdo abaixo de 980 px de largura, a árvore vira um seletor. Interação do protótipo: `abrir-banco-na-arvore` | teste automatizado do componente + smoke com roteiro de navegador na bancada `docker/dev-vps` |
| AC-bgr-02 | CAP-bgr-bancada-sql | O editor tem abas: "+" abre uma aba e o "×" fecha (com mais de uma). Cada aba guarda o banco e o SQL e roda um comando por vez; "Executar" fica desativado enquanto ela roda. "Executar" ou Ctrl+Enter envia o comando, e um texto com dois comandos é recusado sem envio. "Cancelar" interrompe o comando no servidor, o resultado diz "Consulta cancelada" e um comando de escrita cancelado é desfeito. Interação do protótipo: `executar-sql`, `cancelar-consulta` | teste automatizado contra MariaDB e PostgreSQL da bancada |
| AC-bgr-03 | CAP-bgr-bancada-sql | O resultado mostra linhas, tempo e tabela. Valem os limites da RULE-bgr-06; ao cortar, o cabeçalho diz qual limite cortou. Um comando que passa de 30 segundos é interrompido com "O comando passou de 30 s e foi interrompido; nada foi alterado". Um erro do servidor aparece junto ao resultado, com a mensagem dele, sem tomar a tela. Uma consulta sem linhas mostra "A consulta não trouxe linhas" | teste automatizado contra MariaDB e PostgreSQL |
| AC-bgr-04 | CAP-bgr-bancada-sql | "Exportar CSV" baixa o resultado carregado: cabeçalho e linhas, valores com vírgula, aspas ou quebra escapados e NULL vazio. O arquivo leva o nome da tabela, e a exportação vai para a auditoria (RULE-bgr-07). Interação do protótipo: `exportar-csv` | teste automatizado |
| AC-bgr-05 | CAP-bgr-bancada-sql | Estados da bancada: conectando (carregando); nenhum banco (estado vazio com "Instalar do Catálogo" e "Ver servidores"); servidor sem resposta (erro com host, porta, hora, "Tentar de novo" e o link para Serviços) | teste automatizado do componente |
| AC-bgr-06 | CAP-bgr-bancada-sql | "Abrir na bancada", no card do app, abre a bancada com o banco do app selecionado e expandido. Uma aba desse banco é reaproveitada, se existir; senão, abre uma aba com a primeira tabela. Interação do protótipo: `abrir-na-bancada-pelo-app` | smoke com roteiro de navegador (`aioson browser:run`) na bancada |
| AC-bgr-07 | CAP-bgr-modo-protegido | Todo banco abre com o lacre "Protegido · só leitura". Um comando fora das classes de leitura da RULE-bgr-21 não chega ao servidor, e o resultado diz "<comando> recusado: o banco está protegido", com "Liberar escrita". Contar as linhas antes e depois prova que nada mudou. Uma leitura roda numa transação só de leitura, desfeita no fim (RULE-bgr-03). Interação do protótipo: `recusar-escrita-protegida` | teste automatizado com espião do driver, que prova que nada foi enviado, contra MariaDB e PostgreSQL da bancada |
| AC-bgr-08 | CAP-bgr-modo-protegido | "Liberar escrita" abre um modal do sistema de design com borda em ouro. Ele pede o nome do banco digitado e a reautenticação (RULE-bgr-04): o código 2FA, quando ativo, ou a senha. Nome ou credencial errados mostram o erro junto ao campo, e o banco continua protegido. Certos, o lacre vira "Escrita liberada" com o prazo de 10:00 contando, só na sessão de quem liberou: outra sessão, inclusive de outro administrador, segue protegida naquele banco. "Voltar ao protegido" encerra na hora. No fim do prazo, o lacre volta sozinho, as alterações pendentes da grade são descartadas e um aviso diz isso; um comando de escrita que já rodava termina. Interação do protótipo: `liberar-escrita`, `devolver-protegido` | teste automatizado + smoke com roteiro de navegador |
| AC-bgr-09 | CAP-bgr-modo-protegido | Com a escrita liberada, executar um comando que escreve abre antes o modal da RULE-bgr-22 (num UPDATE ou DELETE sem WHERE, com o número de linhas atingidas; num DROP TABLE ou TRUNCATE, com as linhas que somem). "Cancelar" no modal não envia nada. Confirmar roda o comando numa transação própria, confirmada ao terminar, e o resultado diz quantas linhas mudaram e que a auditoria registrou | teste automatizado contra MariaDB e PostgreSQL |
| AC-bgr-10 | CAP-bgr-modo-protegido | Com a escrita liberada e o resultado vindo de uma tabela com chave primária de uma coluna, dois cliques ou Enter editam a célula. A alteração fica marcada e pendente até "Aplicar alterações", que confirma em modal e aplica numa transação. Se uma linha mudou ou sumiu desde a leitura, nada é aplicado, e o resultado nomeia as linhas em conflito, com "Recarregar" (BR-bgr-23). "Descartar" desfaz sem tocar o banco. Com o banco protegido, editar avisa que é preciso liberar a escrita. Abaixo de 700 px, a grade vira fichas só de leitura. Interação do protótipo: `editar-celula-e-aplicar` | teste automatizado + smoke com roteiro de navegador |
| AC-bgr-11 | CAP-bgr-modo-protegido | A auditoria registra a liberação de escrita, cada comando que escreve, o DDL e a edição aplicada (tabela, colunas e quantidade), com quem e quando, sem valores, sem o texto do SQL e sem a mensagem de erro do servidor | teste automatizado sobre a tabela de auditoria |
| AC-bgr-12 | CAP-bgr-modo-protegido | Um comando que cita um banco, usuário ou esquema do sistema da RULE-bgr-01 é recusado sem chegar ao servidor, com a faixa "Banco do sistema", no VPS e na instância hospedada. Nenhum deles aparece na árvore. Interação do protótipo: `recusar-banco-do-sistema` | teste automatizado com espião do driver, que prova que nada foi enviado, contra MariaDB e PostgreSQL da bancada |
| AC-bgr-13 | CAP-bgr-consultas-salvas | "Salvar consulta" pede um nome obrigatório, de até 60 caracteres e único, e mostra o erro junto ao campo. A gaveta "Consultas salvas" lista nome, banco e SQL, com: Abrir (nova aba com o banco e o SQL, sem executar), Renomear (mesma validação) e Apagar (modal). Salvar numa aba aberta de uma consulta salva oferece "Atualizar <nome>" (troca o SQL e o banco guardados) ou "Salvar como nova". Biblioteca vazia mostra o estado vazio. As consultas ficam no banco do Play e sobrevivem a recarregar. Interação do protótipo: `salvar-consulta`, `abrir-consulta-salva`, `apagar-consulta-salva` | teste automatizado que cria, abre, atualiza, renomeia e apaga |
| AC-bgr-14 | CAP-bgr-visao-servidor | Dados › Visão do servidor pede a reautenticação antes de listar qualquer banco ou usuário e diz quantos há, sem listá-los. A confirmação vale 10 minutos, com contador. Há abas por servidor (o do painel e os instalados pelo Play) e por seção (Bancos e Usuários), expostas como abas para leitores de tela. Sem a confirmação, a tela fica no estado de permissão negada (permission-denied), só com o pedido de reautenticação. Bancos e usuários do sistema não aparecem. Interação do protótipo: `reautenticar-visao-servidor` | teste automatizado + smoke com roteiro de navegador |
| AC-bgr-15 | CAP-bgr-visao-servidor | Bancos lista nome, app, tamanho e tabelas. "Criar banco" valida o nome junto ao campo: minúsculas, números e `_`, começando com letra, até 64 caracteres, fora dos reservados da RULE-bgr-24 e único. Apagar um banco de app é recusado com o caminho para a página do app (RULE-bgr-19). Apagar um banco avulso pede o nome digitado, gera o dump (RULE-bgr-08) e só então apaga. Interação do protótipo: `criar-banco`, `apagar-banco-com-dump` | teste automatizado contra MariaDB e PostgreSQL |
| AC-bgr-16 | CAP-bgr-visao-servidor | Usuários lista uma linha por usuário, com os caminhos por onde entra, o acesso (leitura ou total) e o banco. "Criar usuário" valida o nome (3 a 32 caracteres, mesmas regras e reservados), pede o banco e o acesso e mostra a senha gerada uma vez, com revelar e copiar. O usuário criado entra só pelos caminhos da RULE-bgr-25 e só no banco escolhido. "Trocar senha" de um usuário avulso gera outra e a mostra uma vez. "Alterar acesso" não deixa um usuário de app virar leitura. Apagar pede modal, e apagar um usuário de app é recusado. Interação do protótipo: `criar-usuario`, `alterar-acesso-usuario`, `apagar-usuario` | teste automatizado contra MariaDB e PostgreSQL |
| AC-bgr-17 | CAP-bgr-dump | Antes de cada remoção da RULE-bgr-08, o Play gera o dump em `/opt/aioson/play-online/dumps`, legível só pelo usuário do serviço, com o nome do banco ou prefixo e o carimbo de hora, num formato que a ferramenta do motor restaura. Mantém 7 dias e apaga os mais velhos. A mensagem final nomeia o arquivo. Se o dump falha, nada é removido, e a mensagem diz a causa e o que fazer (BR-bgr-15, BR-bgr-27) | teste automatizado + smoke na bancada `docker/dev-vps` com restauração do dump |
| AC-bgr-18 | CAP-bgr-dump | "Baixar dump" no card do app gera e baixa o dump do banco do app, em toda origem que a RULE-bgr-02 abre. A senha não aparece em linha de comando de processo nem no log, e o download vai para a auditoria. Interação do protótipo: `baixar-dump` | smoke na bancada |
| AC-bgr-19 | CAP-bgr-card-app | O card "Banco do app" ganha "Abrir na bancada" e "Baixar dump". As migrations mostram quantas foram aplicadas e nomeiam as pendentes; sem pendência, "Aplicar migrations" fica desativado com "Nenhuma migration pendente". Um `DATABASE_URL` que o Play não registrou mostra "Registrar para abrir na bancada" (RULE-bgr-02). Interação do protótipo: `aplicar-migrations` | teste automatizado do componente |
| AC-bgr-20 | CAP-bgr-servidores | Serviços lista os servidores em linhas, cada um com estado, versão lida do servidor, uso e ações. O servidor do painel (MariaDB ou PostgreSQL) mostra bancos de app e dados, sem parar nem desinstalar, com o motivo no detalhe. O PostgreSQL mostra "não instalado", sem versão, com "Instalar", ou, instalado, os apps e os dados. Redis cache e Redis fila mostram a memória usada e o teto num medidor. O MySQL mostra "não se aplica" num Play em MariaDB, com o motivo, ou "Instalar" num Play em PostgreSQL, nomeando o motor que a distribuição traz (BR-bgr-07) | teste automatizado + smoke com roteiro de navegador |
| AC-bgr-21 | CAP-bgr-servidores | "Instalar" abre um modal com o pacote, "escuta só em 127.0.0.1" e o uso de memória em repouso. O progresso mostra os passos: pedido ao auxiliar, espera do `apt` ocupado com nova tentativa, pacote, inicialização, credencial cifrada e login de prova. Termina em "<motor> <versão> instalado e no ar", com a versão que o servidor informa. Uma falha mostra o motivo e "Tentar de novo". Um segundo pedido do mesmo motor acompanha o progresso existente; recarregar não cancela; uma instalação interrompida por reinício do core aparece como interrompida (RULE-bgr-23). Interação do protótipo: `instalar-servidor` | smoke na bancada `docker/dev-vps` (vps com MariaDB e vps com `--db postgres`, Ubuntu e Debian) |
| AC-bgr-22 | CAP-bgr-servidores | O detalhe do servidor mostra pacote, escuta, diretório de dados, credencial de admin cifrada, teto (Redis), apps vinculados com link e log recente. Reiniciar pede modal, que diz que os apps reconectam sozinhos e, no Redis de cache, que ele volta vazio. Usuários ACL e teto sobrevivem ao reinício (RULE-bgr-13). Trocar a senha de admin pede reautenticação, e os apps não mudam. Ajustar o teto do Redis aceita um número inteiro de MB, maior que a memória que o servidor já usa e menor que a memória total do VPS, com o erro junto ao campo nomeando os dois limites. Interação do protótipo: `reiniciar-servidor` | teste automatizado + smoke na bancada |
| AC-bgr-23 | CAP-bgr-servidores | Todo servidor instalado escuta só em `127.0.0.1`, e o usuário `default` do Redis fica desligado. O processo do core não tem root: instalar, reiniciar e desinstalar chegam ao auxiliar por socket com comando fixo. Num VPS antigo sem as units, Serviços mostra "rode o install.sh de novo para instalar servidores" no lugar de "Instalar" (RULE-bgr-09, RULE-bgr-12) | smoke + inspeção na bancada |
| AC-bgr-24 | CAP-bgr-servidores | Rodar o `install.sh` de novo (o caminho de upgrade) preserva os servidores instalados pelo painel, as credenciais e os vínculos, e os apps seguem conectando | smoke na bancada `docker/dev-vps` |
| AC-bgr-25 | CAP-bgr-sinais | Serviços abre com "Pede atenção" (indicadores de atenção) quando um servidor está fora, nomeando os apps sem banco, com "Reiniciar" e "Ver log". Também quando um Redis está a 90% do teto ou mais, com "Ver as chaves da fila" e "Detalhes do servidor". E quando o disco do diretório de dados está a 85% ou mais. Sem nenhum, o bloco não aparece | teste automatizado |
| AC-bgr-26 | CAP-bgr-assistente-instala | Instalar pelo Catálogo um app PostgreSQL num VPS sem PostgreSQL: a etapa diz que o app usa PostgreSQL e que ele ainda não está instalado, e oferece "Instalar PostgreSQL e continuar", com o progresso da AC-bgr-21. "Continuar" fica desativado até o fim. Depois, a etapa diz "Um banco novo será criado no PostgreSQL deste Play", e a Revisão mostra "novo, no PostgreSQL deste Play (<banco>)". A instalação cria um banco e uma role exclusivos, com acesso público revogado, aplica as migrations e o app conecta. É um banco por app, sem cópia `_test` (RULE-bgr-16). Interação do protótipo: `instalar-e-continuar-no-assistente` | teste automatizado do fluxo + smoke na bancada |
| AC-bgr-27 | CAP-bgr-assistente-instala | Quando instalar não é possível (BR-bgr-03), a etapa mostra o motivo e só a conexão externa, com teste (como AC-bda-05 e AC-bda-06). Quando a instalação falha, mostra o motivo com "Tentar de novo" e "Usar uma conexão externa". Sair do assistente durante a instalação do servidor não a cancela. Cancelar o assistente depois de instalar o servidor mantém o servidor e desfaz só o que é do app (RULE-bgr-11, RULE-bgr-20). Interação do protótipo: `testar-conexao-externa` | teste automatizado |
| AC-bgr-28 | CAP-bgr-assistente-instala | "Criar banco", na página de um app sem banco, instala antes o servidor que falta, com o mesmo progresso, e então cria o banco e aplica as migrations, como no `banco-do-app` | teste automatizado + smoke |
| AC-bgr-29 | CAP-bgr-assistente-instala | Num Play instalado com `--db postgres` cujo `install.sh` já rodou nesta versão, um app PostgreSQL ganha banco e role no servidor do Play, e um app MySQL ganha a oferta de instalar o motor MySQL da distribuição (BR-bgr-07). Antes de rodar o `install.sh` de novo, a etapa diz isso e oferece a conexão externa (BR-bgr-21). Num Play em MariaDB, um app MySQL continua no MariaDB do Play | smoke na bancada `docker/dev-vps` com `--db postgres`, antes e depois de rodar o `install.sh` de novo |
| AC-bgr-30 | CAP-bgr-redis-app | Instalar um app cujo `.env.example` declara `REDIS_URL` ou `PROJECT_*_REDIS_URL`: a etapa mostra o Redis do app (usuário, prefixo e as quatro variáveis) e instala o Redis se faltar. Com a fila a 85% do teto ou mais, a etapa avisa. A etapa de variáveis não pede essas URLs, e o editor as mascara. O app recebe as quatro variáveis, e o usuário ACL dele não alcança chaves fora de `{slug}:*` (RULE-bgr-13) | teste automatizado + smoke com um app de teste BullMQ |
| AC-bgr-31 | CAP-bgr-redis-app | Desinstalar um app com Redis: a confirmação nomeia o prefixo. A desinstalação gera o dump, remove o usuário ACL nos dois servidores e apaga as chaves do prefixo | smoke na bancada |
| AC-bgr-32 | CAP-bgr-bancada-redis | Dados › Redis tem abas Cache e Fila e o seletor de prefixo. As métricas mostram: chaves, memória usada e teto, acertos no cache ou jobs BullMQ esperando e falhos na fila, e o que acontece no teto em linguagem de dono. As chaves vêm por SCAN, 200 por vez, com filtro por texto e tipo. O valor aparece por tipo, até 256 KB de texto ou 500 itens. Interação do protótipo: `navegar-chaves-redis` | teste automatizado contra Redis da bancada |
| AC-bgr-33 | CAP-bgr-bancada-redis | O lacre vale por prefixo e servidor, com o mesmo fluxo de liberação. Com a escrita liberada: editar TTL (de 1 segundo a 30 dias, erro junto ao campo); apagar chave (modal, UNLINK e "Desfazer" por 10 segundos); esvaziar o prefixo (nome digitado e dump); esvaziar o servidor inteiro (ação de administrador, nome do servidor digitado e dump). Sem a escrita liberada, esses controles ficam desativados (RULE-bgr-14). Interação do protótipo: `editar-ttl`, `apagar-chave-com-desfazer`, `esvaziar-prefixo-com-dump` | teste automatizado + smoke com roteiro de navegador |
| AC-bgr-34 | CAP-bgr-bancada-redis | O console roda leituras sempre e escritas só com o lacre aberto. Recusa os comandos da RULE-bgr-15 (KEYS sugere SCAN) e chaves fora do prefixo. FLUSHDB e FLUSHALL abrem a confirmação de esvaziar o servidor. Nada no painel abre um shell do sistema (RULE-bgr-17). Interação do protótipo: `console-redis` | teste automatizado |
| AC-bgr-35 | CAP-bgr-bancada-redis | Numa instalação sem Redis, Dados › Redis mostra o estado vazio com o motivo e o caminho (Serviços no VPS; nenhum na hospedada) | teste automatizado do componente |
| AC-bgr-36 | CAP-bgr-modo-protegido | A reautenticação é do usuário da sessão. Com 2FA ativo, pede o código e o confere no Play. Sem 2FA, pede a senha e a confere no aioson.com pelo caminho do login. Na quinta falha em 15 minutos, novas tentativas pausam por 15 minutos, com a mensagem dizendo até quando, e o login continua funcionando. Sem 2FA e com o aioson.com fora, a liberação é recusada com "Não foi possível conferir sua senha agora", a sugestão de ativar o 2FA, e nada é liberado (BR-bgr-09) | teste automatizado |
| AC-bgr-37 | CAP-bgr-modo-protegido | Bancada, visão do servidor, Redis e as ações de servidor exigem sessão do dono ou do co-administrador; sem sessão, o painel vai para o login, e nenhuma ação roda (RULE-bgr-05) | teste automatizado |
| AC-bgr-38 | CAP-bgr-servidores | A auditoria registra cada ação da RULE-bgr-07 fora da bancada SQL: instalação, reinício, troca de senha, ajuste de teto e desinstalação de servidor; criação, remoção e troca de senha de banco e de usuário; alteração de acesso; download de dump; e, no Redis, liberação, TTL, chave apagada, escrita no console e esvaziamento. Registra quem, quando e o alvo, sem senhas nem valores | teste automatizado sobre a tabela de auditoria |
| AC-bgr-39 | CAP-bgr-bancada-sql | Na instância hospedada e na imagem de release, as AC-bgr-01 a AC-bgr-18 valem sobre o banco que o Play já alcança ali. Nessas formas, Serviços mostra que instalar servidores só existe no VPS | smoke em `docker/hosting` e em `play-image` |
| AC-bgr-40 | CAP-bgr-bancada-sql | Acessibilidade e movimento: abas expostas como abas, modais com foco preso e Esc, alvos de 44 px abaixo de 900 px e contraste da identidade nos dois temas. O enchimento do lacre, a pauta do prazo, a linha que pisca e o progresso de instalação param num quadro visível sob `prefers-reduced-motion`. Interação do protótipo: `trocar-tema` | smoke com roteiro de navegador + inspeção por `verify:artifact --kind=visual --runtime` |
| AC-bgr-41 | CAP-bgr-bancada-sql | A navegação ganha o grupo "Dados", com Bancada, Visão do servidor e Redis, sempre visíveis; sem Redis, a entrada leva ao estado vazio da AC-bgr-35 | teste automatizado do componente |
| AC-bgr-42 | CAP-bgr-servidores | Desinstalar com app vinculado é recusado, listando os apps. Sem apps, um modal confirma, preserva os dados por padrão e só os apaga com a opção explícita, o nome digitado e o dump. O servidor do painel não tem "Desinstalar". Reinstalar um servidor desinstalado com dados preservados volta a usar esses dados (RULE-bgr-10). Interação do protótipo: `desinstalar-servidor` | teste automatizado + smoke na bancada |
| AC-bgr-43 | CAP-bgr-bancada-sql | Expandir uma tabela na árvore mostra as colunas (nome, tipo, nulo e padrão), a chave primária, as chaves estrangeiras e os índices. No PostgreSQL, as tabelas aparecem agrupadas por schema | teste automatizado contra MariaDB e PostgreSQL |
| AC-bgr-44 | CAP-bgr-card-app | A seção "Redis do app" mostra prefixo, usuário, chaves em cada servidor, as quatro variáveis e "Abrir no Redis", ou o estado vazio "Este app não usa Redis" | teste automatizado do componente |
| AC-bgr-45 | CAP-bgr-redis-app | Na instância hospedada, na imagem de release e no VPS antigo, um app que declara Redis recebe na etapa um campo de URL de Redis externo: mascarado, sem autocompletar, com o formato `redis://usuário:senha@host:porta` validado junto ao campo. O app recebe as quatro variáveis com essa URL e o prefixo do app (BR-bgr-22) | teste automatizado |
| AC-bgr-46 | CAP-bgr-modo-protegido | Com a escrita liberada ou não, um comando das classes sempre recusadas da RULE-bgr-21 (banco, usuário, permissão, servidor, arquivo, procedimento, extensão) não chega ao servidor. O resultado nomeia a classe e, para banco e usuário, aponta a visão do servidor. A bancada abre o banco de um app com um usuário limitado àquele banco, nunca com a credencial de administrador nem a do painel (RULE-bgr-26) | teste automatizado com espião do driver, que prova que nada foi enviado, contra MariaDB e PostgreSQL da bancada + inspeção da credencial usada em cada origem |
| AC-bgr-47 | CAP-bgr-bancada-sql | Nenhum caminho do painel ou do core cria banco em container. Os bancos em container existentes abrem na bancada e seguem removíveis pelo card (RULE-bgr-18) | inspeção do código + teste automatizado da abertura de um banco em container |

## User flows

**Fluxo 1: conferir e corrigir um dado (Onda 1).**
1. Página do CRM › "Abrir na bancada".
2. A bancada abre `aioson_app_crm` protegido, com a primeira tabela.
3. O dono roda um SELECT e acha o registro.
4. Tenta um UPDATE e vê "UPDATE recusado: o banco está protegido".
5. "Liberar escrita": digita o nome do banco e o código 2FA (ou a senha, sem 2FA), e o lacre fica em ouro com 10:00.
6. Roda o UPDATE, confirma no modal que nomeia a tabela e vê "1 linha alterada em contatos".
7. Ou edita a célula e clica em "Aplicar alterações", confirmando no modal.
8. "Voltar ao protegido".

Falhas: nome ou credencial errados (erro junto ao campo); sem 2FA e com o aioson.com fora (liberação recusada, BR-bgr-09); linha alterada por outro desde a leitura (BR-bgr-23); prazo vencido (volta sozinho, BR-bgr-12); servidor sem resposta (BR-bgr-19).

**Fluxo 2: banco avulso e usuário de leitura.**
1. Dados › Visão do servidor › código 2FA ou senha.
2. "Criar banco" `relatorios_bi`.
3. Aba Usuários › "Criar usuário" `bi_leitura` (leitura em `relatorios_bi`).
4. A senha aparece uma vez para copiar.
5. Depois, apagar `relatorios_bi`: nome digitado, dump gerado, banco apagado, com o arquivo nomeado.

Falhas: nome inválido ou reservado (erro no campo); apagar banco de app (recusado, BR-bgr-13); dump falha (nada apagado, BR-bgr-15).

**Fluxo 3: instalar um app PostgreSQL com Redis num VPS sem eles (Onda 2).**
1. Catálogo › Agenda Clínica.
2. Etapa "Banco de dados": "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play".
3. "Instalar PostgreSQL e continuar". O progresso passa pelo `apt` ocupado e termina com o servidor no ar.
4. Bloco Redis: usuário `agenda-clinica`, prefixo e as quatro variáveis, com o aviso da fila a 91%, se for o caso.
5. Revisão › Instalar: banco e role criados, 12 migrations aplicadas, app rodando.

Falhas: instância hospedada (motivo e conexão externa); falha do `apt` (motivo, "Tentar de novo" ou conexão externa).

**Fluxo 4: servidor com problema (Onda 2).**
1. Serviços abre com "Pede atenção": "Redis fila em 91% do teto".
2. "Ver as chaves da fila" leva ao Redis, onde o dono descarta os jobs falhos.
3. Ou "Detalhes do servidor" › "Ajustar teto".
4. Se o PostgreSQL cair, o indicador nomeia os apps sem banco e oferece "Reiniciar".

**Fluxo 5: Redis do app (Onda 3).**
1. Dados › Redis › Cache › prefixo `atendimento:`.
2. Abrir `sessao:8f2c1a` e ler o valor.
3. Liberar escrita para o prefixo › apagar a chave › "Desfazer" em até 10 segundos.
4. No console, `CONFIG GET` é recusado, e `TTL sessao:8f2c1a` responde.

## Success metrics

Medidos na bancada (`docker/dev-vps`, e `docker/hosting` para a AC-bgr-39),
com os apps de exemplo e um app de teste com PostgreSQL e BullMQ:

- **Do card do app ao registro na tela:** menos de 1 minuto, sem SSH nem cliente externo.
- **Escritas em modo protegido:** nenhuma chega ao servidor. Nos testes, 100% são recusadas, e a contagem de linhas não muda.
- **Remoções com dump:** 100% das remoções da RULE-bgr-08 geram um dump nomeado, ou não acontecem.
- **App PostgreSQL com Redis instalado de ponta a ponta** num VPS sem esses servidores, só pelo painel: em até 5 minutos, com o app respondendo no domínio dele.
- **Superfície visual:** precisão de operação de 60 ou mais na medição do PRD, partindo do protótipo, que mediu 100.

## Prototype contract

- status: current
- feature: bancos-gerenciados
- prototype: .aioson/briefings/bancos-gerenciados/prototype.html
- manifest: .aioson/briefings/bancos-gerenciados/prototype-manifest.md
- manifest status: approved, em 2026-10-12
- identity: .aioson/context/identity.md
- evidence: `.aioson/context/features/bancos-gerenciados/visual-evidence.json` (verdict pass, craft 4/4, precisão 100/100, 12 rotas) e `.aioson/briefings/bancos-gerenciados/browser/bancos-gerenciados-prototipo.json` (144/144 passos)

O protótipo é a referência vinculante de layout, estados e interações das telas
abaixo. Ele não prova integração com o core, o `apt`, o systemd nem servidores
reais. As interações vinculantes são as da seção `## Core interactions` do
manifest:

- **Bancada:** abrir banco na árvore, executar SQL, cancelar consulta, recusar escrita protegida, recusar banco do sistema, liberar escrita, devolver ao protegido, editar célula e aplicar, exportar CSV.
- **Consultas:** salvar, abrir e apagar consulta salva.
- **Visão do servidor:** reautenticar, criar banco, apagar banco com dump, criar usuário, alterar acesso, apagar usuário.
- **Redis:** navegar chaves, editar TTL, apagar chave com desfazer, esvaziar prefixo com dump, console.
- **Servidores:** instalar, reiniciar e desinstalar servidor.
- **Assistente:** instalar e continuar, testar a conexão externa.
- **Página do app:** abrir na bancada, baixar dump, aplicar migrations.
- **Geral:** trocar tema.

**Desvios aprovados neste PRD:**

| Item do protótipo | Neste PRD | Motivo |
|---|---|---|
| O SQL simulado entende só SELECT, UPDATE, INSERT, DELETE, DROP/TRUNCATE e SHOW TABLES | A bancada executa as classes de comando da RULE-bgr-21, no dialeto do servidor, dentro da RULE-bgr-06 | Limitação do mock; a lista de classes é a trava do desktop |
| Executar um comando de escrita roda direto | Pede antes o modal da RULE-bgr-22 | `.aioson/rules/status-change-confirmation.md` outranks o protótipo |
| A reautenticação pede a senha e, com 2FA, também o código | Com 2FA, só o código, conferido no Play; sem 2FA, a senha | Texto da F5 ("a senha, ou o código 2FA, se ativo"); tira a dependência do aioson.com de quem usa 2FA |
| "Abrir" uma consulta salva executa na hora | Abre sem executar; salvar a partir dela atualiza ou cria nova | Uma consulta de escrita não roda por um clique de abrir; paridade entre criar e editar (`.aioson/rules/crud-surface-integrity.md`) |
| O aviso de usuário criado diz "troque a senha pelo painel", sem o controle | "Trocar senha" para usuários avulsos (AC-bgr-16) | Fecha o caminho que o próprio protótipo promete |
| A árvore mostra só tabelas e contagem | Mostra também colunas, chaves e índices, e schemas no PostgreSQL (AC-bgr-43) | Promessa da seção 4 do briefing aprovado |
| A instalação do PostgreSQL é uma sequência temporizada | Os passos e textos se mantêm; a execução real passa pelo auxiliar por socket (RULE-bgr-12) | Limitação do mock |
| A faixa da fila diz "aumente o teto na página Serviços", mas o protótipo não tem esse controle | O detalhe do servidor Redis ganha "Ajustar teto" (AC-bgr-22) | Fecha o caminho de recuperação que o próprio protótipo promete |
| A navegação do protótipo tem os grupos "Publicar" e "Dados", e "Catálogo" abre direto o app de exemplo | Entra só o grupo "Dados", como o grupo de trabalho de fundo; os demais itens e o Catálogo seguem como estão | Navegação existente, fora do escopo |
| O tour e o controle "Protótipo · estados da tela" | Não existem no produto | Artefatos do protótipo |
| A grade aceita UPDATE sem WHERE sem aviso | O modal da RULE-bgr-22 diz quantas linhas o comando atinge | Fecha a OQ-bgr-04 pela regra de confirmação |

## Visual identity

identity: `.aioson/context/identity.md` (project). É o Design-DNA v1 Tinta &
Ouro, pele Aioson, e o protótipo foi construído sobre ele (F14). Fixa:
- **Papel das cores:** ouro só para marca, ação primária e gate (a liberação de escrita e os modais de decisão); cobre para o Play; pátina para o que está vivo; prata para o protegido.
- **Profundidade:** só por borda; sombra apenas no modal e na linha que levanta; sem desfoque nem camadas.
- **Vozes:** máquina em mono para nomes de banco, chaves, comandos e horários.
- **Movimento:** só retorno de estado.

A composição fica com o protótipo e o motor de design.

## Open questions

| ID | Pergunta | Dono | Bloqueia |
|---|---|---|---|
| OQ-bgr-01 | Resolvida pelo @sheldon em 12/out/2026 (`researchs/pacotes-banco-distros-2026/summary.md`): PostgreSQL 14, 15 e 16 e Redis 6.0, 7.0 e 7.0 no Ubuntu 22.04, Debian 12 e Ubuntu 24.04, todos com ACL; o segundo Redis usa a unit modelo `redis-server@.service` do pacote; o Debian 12 não traz `mysql-server`, e "instalar MySQL" ali instala o MariaDB (BR-bgr-07). A versão exibida é sempre lida do servidor | @sheldon | Não |
| OQ-bgr-02 | Resolvida pelo @sheldon: o Prisma suporta MariaDB pelo provider `mysql` (mínimo 10.0, com Migrate completo), e o MariaDB do Play é 10.11. Recurso só do MySQL 8 usado fora do Prisma não se detecta antes; o sinal é a migration falhar, e a instalação já é desfeita (RULE-bda-06) | @sheldon | Não |
| OQ-bgr-03 | Memória num VPS de 2 GB com MariaDB, PostgreSQL, dois Redis e três apps: o teto padrão de 256 MB por Redis basta? | @qa | Não |
| OQ-bgr-04 | Resolvida pela RULE-bgr-22: todo comando de escrita confirma em modal, e o modal de UPDATE ou DELETE sem WHERE diz quantas linhas atinge | @sheldon | Não |
| OQ-bgr-05 | Revisão de segurança do auxiliar root por socket e da bancada exposta à internet (risco 1 e risco 3 do briefing) | @pentester | Não |
