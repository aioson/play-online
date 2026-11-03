---
feature: banco-do-app
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: null
prototype_status: none
prototype_feature: null
identity: .aioson/context/identity.md
identity_status: project
---

# PRD — Banco do app

## Vision

Todo app do Catálogo que precisa de banco termina a instalação funcionando: com
banco próprio, com as migrations aplicadas e sem que o dono crie, copie ou cole
nada. O banco de cada app nasce no servidor de banco que o Play Online já opera,
aparece na página do app e sai junto com ele. Nenhuma migration de app toca o
banco do próprio Play.

## Problem and users

**Dono do Play Online** (single-tenant, VPS próprio ou instância hospedada):
instala apps pelo Catálogo e espera que o assistente deixe o app pronto. Numa
instância hospedada, o Catálogo é o único canal de instalação
(`apps/hosting/src/provisioner.ts:115-116`).

**Publicador de app** (oficial ou terceiro no aioson.com): publica builds cujo
backend usa Prisma e declara `DATABASE_URL` no `.env.example`.

Hoje um app com migrations não instala direito pelo Catálogo:

- O assistente não sabe que o app precisa de banco. As etapas são URL, Envs,
  Auth e Revisão, e o `DATABASE_URL` vira um campo comum de texto.
- A instalação roda `prisma migrate deploy` antes de gravar o `.env`, com o
  ambiente do próprio core por baixo das variáveis do assistente
  (`apps/core/src/lifecycle/runners/script-runner.ts:29`). Com `DATABASE_URL`
  vazio, o passo falha e a instalação inteira é desfeita. Sem `DATABASE_URL`
  declarado, o migrate herda o endereço do banco do próprio Play.
- Para um app do Catálogo, o único jeito de criar um banco é o card "Banco
  gerenciado" da página do app. Ele exige o app já instalado, cria um container
  que depende de Docker (que nem o instalador nem a imagem de release trazem) e
  não aplica migrations. Mesmo depois de "Injetar", o dono ainda precisa de
  "Reinstalar versão atual".
- Na desinstalação, o banco em container fica órfão e some da interface.
- O redeploy dos canais Repositório e Projetos já roda o migrate com o ambiente
  do core, que aponta para o banco do Play (`apps/core/src/lifecycle/deploy.ts:209-213`).

O dono esbarrou nisso ao criar um banco para o Flow Deck e procurar onde rodar
as migrations. O Flow Deck da bancada nem tem backend, mas o caminho de qualquer
app com migrations é o descrito acima. A direção dele (2026-09-11): "tanto ele
quanto todos os outros que virão irão estar listados aqui em catálogo … deverá
ter um wizard de instalação completo", com "somente uma opção de banco".

## Decisões do dono (2026-09-11)

1. O banco do app nasce no servidor de banco do próprio Play, com banco e
   usuário exclusivos do app.
2. A criação de banco na página de um app já instalado entra nesta feature e
   aplica as migrations na hora.
3. Um banco por app.
4. Uma forma só de criar o banco: sem escolher motor e sem container.
5. A conexão externa só aparece quando o Play não consegue servir o app, com o
   motivo na tela.
6. O caminho padrão vale também nas instâncias hospedadas e na imagem de
   release: o Play recebe uma credencial de administrador do servidor de banco
   da própria instância (decidido na revisão do Sheldon).

## Decisões anteriores reconciliadas

| Origem | O que dizia | Nesta feature |
|---|---|---|
| AC-IW-10 (`.aioson/plans/aioson-play-online/plan-install-wizard.md:57`) | Com `DATABASE_URL` no `.env.example`, oferecer banco no servidor do Play ou conexão externa | Preservado o banco no servidor do Play como caminho único; a conexão externa vira só a saída quando o Play não serve o app (decisão 5) |
| BR-IW-16 (`.aioson/context/requirements-aioson-play-online.md:1093-1100`) | Criar `aioson_app_<slug>` com permissão restrita, gravar `DATABASE_URL`, limpar na desinstalação | Preservados o banco e o usuário exclusivos com permissão restrita. O acesso deixa de ser fixo em `localhost`, porque o banco pode estar em outro container (AC-bda-13), e a limpeza não depende de uma marca no manifest, que a atualização sobrescreve (`apps/core/src/lifecycle/update.ts:257`) |
| D4-4 (`.aioson/context/architecture-aioson-play-online.md:957-972`) | Banco do app no mesmo servidor do Play, sem container | Preservado |
| Fluxo 2 de `play-online-refoundation` (`.aioson/context/prd-play-online-refoundation.md:109`) | Assistente com "banco opcional" | Cumprido, agora como etapa de banco |
| AC-refound-06 (`.aioson/context/prd-play-online-refoundation.md:165`) | "Criar banco gerenciado" na página do app; a escolha de motor existe só na implementação (`apps/panel/components/features/ManagedDatabaseCard.tsx:29,216-230`) | Substituído na criação: o card passa a criar no servidor do Play, sem escolha de motor. Bancos em container já criados continuam listados, utilizáveis e removíveis |
| RULE-refound-06 (`.aioson/context/prd-play-online-refoundation.md:136`) | Remover banco e desinstalar confirmam em modal do sistema de design | Aplicado: hoje as duas confirmações são painéis inline (`apps/panel/components/features/UninstallConfirm.tsx:48-93`, `apps/panel/components/features/ManagedDatabaseCard.tsx:380`) e passam a usar o modal (`apps/panel/components/ui/dialog.tsx`) |
| `.aioson/docs/integrations/app-database-choice.md:17-19,66` | Rejeita "Play oferece DB compartilhado" | Compatível: cada app tem banco e usuário próprios; o que se compartilha é o servidor que o Play já opera, como na D4-4. O documento descreve o Play desktop |

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-bda-wizard-step | O assistente do Catálogo reconhece que o app precisa de banco e mostra uma etapa "Banco de dados" que não pede escolha no caso comum | Dono instala um app pelo Catálogo | required | Sem a etapa, o `DATABASE_URL` não existe quando as migrations rodam |
| CAP-bda-provision | O Play cria um banco e um usuário exclusivos do app no próprio servidor de banco, em toda forma de instalação, e entrega o `DATABASE_URL` ao app | Instalação pelo assistente ou "Criar banco" na página do app | required | Decisões 1, 4 e 6 do dono; funciona sem Docker |
| CAP-bda-external | Quando o Play não consegue servir o app, o dono informa uma conexão externa e só avança depois de um teste de conexão bem-sucedido | Etapa de banco ou card, com o banco do Play indisponível | required | Decisão 5 do dono: nenhum app fica sem saída |
| CAP-bda-migrate | As migrations do app rodam no banco do app durante a instalação, a atualização e "Aplicar migrations"; nenhuma migration de app, em nenhum canal, roda no banco do Play; uma falha não deixa restos | Pipeline de instalação, atualização, redeploy e "Aplicar migrations" | required | É o passo que hoje derruba a instalação, o que torna o banco utilizável e o que protege o banco do Play |
| CAP-bda-settings | A página do app mostra o banco dele, cria um banco quando não há e aplica migrations sem reinstalar | Dono abre a página do app (`/apps/<slug>`) | required | Decisão 2 do dono: o fluxo que ele fez com o Flow Deck funciona de ponta a ponta |
| CAP-bda-uninstall | Desinstalar remove o banco que o Play criou para o app, depois de a confirmação nomeá-lo, e nunca apaga uma conexão externa | Dono desinstala o app pela página ou pela CLI | required | Decisão prévia "hard delete + auditoria preservada"; hoje o banco em container fica órfão |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-bda-wizard-step | `apps/core/src/install-wizard/state-machine.ts:20-29` percorre url → envs → auth → review; o indicador mostra "URL · Envs · Auth · Revisão" (`apps/panel/components/features/wizard/WizardStepper.tsx:5,16`, `apps/panel/i18n/messages/pt-BR.json:688-693`); `apps/core/src/install-wizard/install-runner.ts:316-384` já lê `manifest.json` e `.env.example` do build verificado, e `readTarballEntries` (143-170) lê qualquer arquivo do build, inclusive o schema Prisma do app; `apps/panel/components/features/wizard/InstallWizardFlow.tsx:463-470` mostra o `DATABASE_URL` como campo comum | extend | Acrescentar a etapa "Banco de dados" entre Envs e Auth quando o build precisa de banco, tirar o `DATABASE_URL` da etapa Envs nesse caso e mostrar o banco na Revisão |
| CAP-bda-provision | `apps/core/src/install-wizard/db-provisioner.ts` cria banco e usuário num servidor informado, mas não tem chamador em produção nem implementação real do executor de SQL (só `apps/core/tests/install-wizard/db-provisioner.test.ts`), cria o usuário só para `localhost` (42-43) e não limita o tamanho dos nomes (85-91); o Repositório cria `app_<slug>` e entrega ao app a credencial do próprio Play (`apps/panel/lib/install-actions.ts:347-366`); na instância hospedada, a senha de root do banco é gerada e entregue só ao container do banco (`apps/hosting/src/provisioner.ts:459,704,796-811`), e a imagem de release só recebe `DATABASE_URL` (`docker/release/entrypoint.sh:12-30,113-133`) | extend | Criar banco e usuário exclusivos do app no servidor do Play, alcançáveis de onde o app roda, em toda forma de instalação; o hosting entrega ao Play a credencial de administrador do banco da instância, e a imagem de release a aceita |
| CAP-bda-external | Nenhum teste de conexão existe; a etapa Envs só coleta texto (`apps/panel/components/features/wizard/InstallWizardFlow.tsx:425-532`), o core aceita qualquer string (`apps/core/src/install-wizard/wizard-router.ts:386-392`) e nem core nem painel têm driver MySQL ou PostgreSQL para testar uma conexão informada | new | Campo de conexão com formato validado e teste de conexão que bloqueia o avanço até o sucesso, oferecido só quando o banco do Play não serve o app |
| CAP-bda-migrate | `apps/core/src/lifecycle/install.ts:280-312` roda o migrate antes de gravar o `.env`, e a falha desfaz a instalação (187-191, 450-476); `apps/core/src/lifecycle/runners/script-runner.ts:29` herda o ambiente do core; a atualização relê o `.env` e roda o migrate (`apps/core/src/api/routers/apps.ts:647-649`, `apps/core/src/lifecycle/update.ts:201-213`); o redeploy roda o migrate sem ambiente do app (`apps/core/src/lifecycle/deploy.ts:209-213`) | extend | O migrate usa o banco do app; nenhum migrate de app herda o `DATABASE_URL` do Play, em nenhum canal; uma falha remove também o banco e o usuário criados; a atualização continua aplicando migrations novas |
| CAP-bda-settings | Na página do app, o card "Banco gerenciado" (`apps/panel/app/(panel)/apps/[slug]/page.tsx:256`; `apps/panel/components/features/ManagedDatabaseCard.tsx:29,55-72,163-169,239-296`) cria banco em container com escolha de motor e mostra a credencial uma vez; `apps/panel/lib/database-actions.ts:172-205` injeta o `DATABASE_URL` e reinicia, sem migrate; `apps/core/src/api/routers/databases.ts:69-165`; o editor de variáveis não mascara `DATABASE_URL` (`apps/core/src/lifecycle/runners/env-reader.ts:123-158`) | extend | O card passa a se chamar "Banco do app", mostra o banco de qualquer origem, cria no servidor do Play sem escolha de motor, aplica migrations ao criar e oferece "Aplicar migrations"; o editor passa a mascarar o `DATABASE_URL` |
| CAP-bda-uninstall | `apps/panel/lib/app-actions.ts:176-199` apaga `app_<slug>` no servidor do Play antes da desinstalação e engole erros; `apps/core/src/lifecycle/uninstall.ts:72-234` não trata banco, e a desinstalação pela CLI (`apps/core/src/cli/commands/uninstall.ts:21`) nem passa pelo painel; `apps/core/prisma/schema.prisma:632-635` deixa o banco em container órfão (`app_id` NULL), e o registro `<slug>-db` sobrevive (529); o aviso diz "linhas do DB serão removidos", referindo-se às linhas do próprio Play (`apps/panel/i18n/messages/pt-BR.json:259`) | extend | A confirmação vira modal e nomeia o banco; a desinstalação, pela página e pela CLI, remove o banco e o usuário que o Play criou (e o container já existente); conexão externa não é apagada |

## MVP scope

- Etapa "Banco de dados" no assistente do Catálogo para todo app que precisa de
  banco, sem escolha no caso comum.
- Banco e usuário exclusivos do app no servidor de banco do Play, com o
  `DATABASE_URL` entregue ao app, no VPS, na instância hospedada e na imagem de
  release.
- Credencial de administrador do banco para o Play nas instâncias hospedadas e
  na imagem de release.
- Conexão externa com teste, só quando o Play não consegue servir o app.
- Migrations no banco do app na instalação, na atualização, ao criar banco pela
  página do app e em "Aplicar migrations".
- Nenhuma migration de app no banco do Play, inclusive no redeploy do
  Repositório e de Projetos.
- Card "Banco do app" na página do app: mostra, cria e aplica migrations.
- Desinstalação, pela página e pela CLI, que remove o banco criado pelo Play e
  preserva o externo.
- Contrato de publicação que diz aos publicadores como declarar que o app usa
  banco e o que o Play entrega.

## Out of scope

- Mais de um banco por app (decisão 3 do dono). Pediria mudar o contrato de
  publicação no aioson.com.
- Escolha de motor e criação de banco em container (decisão 4 do dono).
- Mudar o banco ou o motor do próprio Play.
- Instalar Docker pelo instalador.
- A criação de banco do canal Repositório, que segue como hoje (ver OQ-bda-03).
  Só o migrate do redeploy passa a respeitar a RULE-bda-01.
- Tornar o Flow Deck real apto a VPS (repositório `C:\dev\playapps\flow-deck`).

## Deferred

| Ideia | Por que fica para depois |
|---|---|
| Campo de banco no manifest, incluindo um comando de migration próprio para apps sem Prisma | Muda o contrato compartilhado com aioson.com e com o desktop; o build já traz o que basta (`DATABASE_URL` e o motor do schema) |
| Caminho padrão com o servidor do Play em PostgreSQL | O papel do Play não tem `CREATEDB` nem `CREATEROLE` (`scripts/install.sh:501`) e a imagem de release recusa PostgreSQL (`docker/release/entrypoint.sh:569-577`); nesta versão vale a conexão externa (BR-bda-04) |
| Cópia de segurança do banco antes de atualizar | A atualização restaura os arquivos mas não o banco (`apps/core/src/lifecycle/update.ts`); é proteção de dados com escopo próprio |
| Seções do `.env.example` e validação de obrigatórios no servidor | Lacunas do assistente achadas na varredura, não ligadas ao banco |
| Apps com SQLite perderem dados na atualização | O diretório de instalação é trocado na atualização; é outro problema de dados |

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-bda-01 | Nenhuma instalação, atualização, redeploy, migration ou ação de banco de um app se conecta ao banco do próprio Play | invariant | feature-wide | `apps/core/src/lifecycle/runners/script-runner.ts:29` herda o `DATABASE_URL` do Play; `apps/core/src/lifecycle/deploy.ts:209-213` já migra com esse ambiente |
| RULE-bda-02 | Cada app tem no máximo um banco, e o `DATABASE_URL` que o app recebe aponta para ele | invariant | CAP-bda-provision | Decisão 3 do dono |
| RULE-bda-03 | O usuário de banco criado para um app só tem permissão no banco desse app | invariant | CAP-bda-provision | BR-IW-16 |
| RULE-bda-04 | A senha do banco nunca aparece no log da instalação, na Revisão, na auditoria, em mensagens do painel, em linha de comando de processo nem no editor de variáveis sem que o dono peça para revelar | rule | feature-wide | O editor não mascara `DATABASE_URL` hoje (`apps/core/src/lifecycle/runners/env-reader.ts:123-158`) |
| RULE-bda-05 | Uma conexão externa só avança depois de um teste de conexão bem-sucedido na mesma etapa | rule | CAP-bda-external | Decisão 5 do dono |
| RULE-bda-06 | Uma instalação ou criação de banco que falha não deixa banco, usuário de banco nem registro de app para trás | rule | CAP-bda-migrate | Rollback atual já desfaz o app (`apps/core/src/lifecycle/install.ts:450-476`) |
| RULE-bda-07 | Desinstalar remove o banco que o Play criou para o app e o usuário dele depois de a confirmação nomeá-los; uma conexão externa nunca é apagada | rule | CAP-bda-uninstall | Decisão prévia "hard delete + auditoria preservada" |
| RULE-bda-08 | A conexão externa só é oferecida quando o banco do Play não consegue servir o app | rule | CAP-bda-external | Decisão 5 do dono |
| RULE-bda-09 | Criar banco, aplicar migrations, testar conexão e remover banco exigem uma sessão ativa do painel, como as demais ações de app (dono ou co-administrador) | rule | CAP-bda-settings, CAP-bda-external | `apps/panel/lib/database-actions.ts:17-23` |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-bda-01 | O build declara `DATABASE_URL` no `.env.example` ou traz um schema Prisma com motor de servidor (MySQL/MariaDB ou PostgreSQL) | O assistente mostra a etapa "Banco de dados" e não pede `DATABASE_URL` na etapa Envs | AC-bda-01 |
| BR-bda-02 | O build não declara `DATABASE_URL` nem traz schema Prisma, o schema usa SQLite, ou o valor padrão do `DATABASE_URL` é um arquivo (`file:`) | O assistente segue as etapas de hoje, sem etapa de banco | AC-bda-02 |
| BR-bda-03 | O motor do app é MySQL (pelo schema Prisma ou pelo esquema do `DATABASE_URL` padrão) ou não é indicado, e o servidor do Play é MariaDB/MySQL e o Play pode criar bancos nele | A etapa informa que um banco novo será criado no servidor do Play, nomeando o motor, e não pede escolha | AC-bda-01, AC-bda-03 |
| BR-bda-04 | O app usa PostgreSQL, o servidor do Play é PostgreSQL, ou o Play não pode criar bancos (ex.: imagem de release sem a credencial de administrador) | A etapa diz o motivo e oferece só a conexão externa | AC-bda-05 |
| BR-bda-05 | O teste da conexão externa falha | O motivo aparece junto ao campo e "Continuar" fica desabilitado | AC-bda-06 |
| BR-bda-06 | A criação do banco ou uma migration falha durante a instalação | O log nomeia o passo e o erro sem a senha; o rollback remove app, banco e usuário | AC-bda-07 |
| BR-bda-07 | A criação de banco pela página do app falha nas migrations | Banco e usuário criados são removidos, o `.env` e o app voltam ao estado anterior e o card mostra o erro | AC-bda-10 |
| BR-bda-08 | O app já tem banco e o build traz schema Prisma com migrations | O card oferece "Aplicar migrations" | AC-bda-11 |
| BR-bda-09 | Desinstalar um app com banco criado pelo Play (servidor ou container) | A confirmação nomeia o banco e a desinstalação o remove | AC-bda-12 |
| BR-bda-10 | Desinstalar um app com conexão externa | A confirmação diz que o banco externo não será apagado e ele não é tocado | AC-bda-12 |
| BR-bda-11 | Já existe no servidor um banco ou usuário com o nome que o Play daria ao app | A instalação ou a criação para antes de criar qualquer coisa e mostra o nome em conflito; nada é reaproveitado nem apagado | AC-bda-03 |
| BR-bda-12 | Atualizar para uma versão que traz migrations um app que não tem banco | A atualização para antes de trocar a versão e diz para criar o banco do app primeiro; nenhuma migration roda | AC-bda-14 |
| BR-bda-13 | O `DATABASE_URL` do app aponta para o banco do próprio Play | "Aplicar migrations" recusa e diz o motivo | AC-bda-08 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-bda-01 | CAP-bda-wizard-step | Ao instalar pelo Catálogo um app que precisa de banco (BR-bda-01), o indicador de etapas mostra "Banco de dados" entre Envs e Auth; a etapa diz que um banco novo será criado no servidor do Play e nomeia o motor, sem pedir escolha; a etapa Envs não mostra `DATABASE_URL`; a Revisão mostra "Banco: novo, no servidor do Play (<motor>)" | teste automatizado do fluxo do assistente + roteiro de navegador na bancada |
| AC-bda-02 | CAP-bda-wizard-step | Um app sem necessidade de banco, com schema SQLite ou com `DATABASE_URL` padrão em arquivo (`file:`) instala com as mesmas etapas de hoje e sem etapa de banco | teste automatizado |
| AC-bda-03 | CAP-bda-provision | Nada é criado antes de "Instalar agora", e cancelar o assistente não deixa banco nem usuário. Com o caminho padrão, a instalação cria um banco e um usuário exclusivos do app no servidor do Play antes das migrations, aplica as migrations, grava o `DATABASE_URL` no `.env` do app e termina com o app `running` e respondendo à sonda de saúde, inclusive para um app com slug de 64 caracteres; o app fica com um banco só (RULE-bda-02); se já existe no servidor um banco ou usuário com o nome que o Play daria ao app, a instalação para antes de criar qualquer coisa e mostra o nome em conflito (BR-bda-11) | teste automatizado do pipeline com schema Prisma presente + smoke na bancada com um app de teste que traz migrations |
| AC-bda-04 | CAP-bda-provision | O usuário de banco do app não consegue ler nem escrever em nenhum outro banco do servidor, inclusive o banco do Play (acesso negado) (RULE-bda-03) | teste automatizado + verificação na bancada conectando com o usuário do app |
| AC-bda-05 | CAP-bda-external | Quando o app usa PostgreSQL, o servidor do Play é PostgreSQL ou o Play não pode criar bancos, a etapa mostra o motivo em texto (ex.: "Este app usa PostgreSQL e o servidor de banco deste Play é MariaDB" ou "Este Play não tem permissão para criar bancos no servidor") e oferece só a conexão externa; quando o Play serve o app, a conexão externa não aparece (RULE-bda-08) | teste automatizado |
| AC-bda-06 | CAP-bda-external | A conexão externa tem um campo com o formato esperado (`mysql://usuário:senha@host:porta/banco` ou `postgresql://…`), mascarado por conter a senha, com botão de revelar e sem autocompletar nem correção ortográfica; um formato inválido mostra o erro junto ao campo, nomeando o formato; "Testar conexão" mostra estado de carregamento e depois sucesso (motor e host) ou a causa específica (host inalcançável, usuário ou senha recusados, banco inexistente, motor diferente do app), sem pôr a conexão em linha de comando de processo; o erro fica ligado ao campo por `aria-invalid` e `aria-describedby`; "Continuar" fica desabilitado até um teste bem-sucedido (RULE-bda-05); a Revisão mostra "Banco: conexão externa em <host>" sem a senha | teste automatizado do componente + roteiro de navegador na bancada |
| AC-bda-07 | CAP-bda-migrate | Se a criação do banco ou uma migration falha durante a instalação, o log da instalação nomeia o passo e o erro do banco sem mostrar a senha, o rollback remove o registro do app, os arquivos, o banco e o usuário criados, e começar a mesma instalação de novo pelo Catálogo conclui com sucesso (RULE-bda-06); a ação de recuperação que o cartão de erro oferece leva a uma instalação bem-sucedida, ou o cartão não a oferece e manda o dono de volta ao Catálogo | teste automatizado do pipeline + smoke na bancada com uma migration que falha |
| AC-bda-08 | CAP-bda-migrate | Nenhuma migration de app se conecta ao banco do Play: nem na instalação (inclusive quando o `.env.example` não declara `DATABASE_URL`), nem na atualização, nem no redeploy dos canais Repositório e Projetos; "Aplicar migrations" recusa e diz o motivo quando o `DATABASE_URL` do app aponta para o banco do Play (BR-bda-13); as tabelas do banco do Play ficam inalteradas (RULE-bda-01) | teste automatizado do ambiente do migrate em cada caminho + verificação na bancada |
| AC-bda-09 | CAP-bda-settings | Na página do app, o card "Banco gerenciado" passa a se chamar "Banco do app" e mostra o banco dele, sem a senha: nome, motor e onde fica ("servidor do Play", "container gerenciado" ou "conexão que o Play não criou, em <host>", quando o `.env` do app tem um `DATABASE_URL` que o Play não criou); "Criar banco" só aparece quando o app não tem nenhum desses (RULE-bda-02); remover um banco em container existente pede confirmação em modal do sistema de design com o nome digitado | teste automatizado do componente + bancada |
| AC-bda-10 | CAP-bda-settings | Num app instalado sem banco, "Criar banco" (sem escolha de motor) abre um modal de confirmação do sistema de design, com título que nomeia o app e a consequência (banco novo no servidor do Play, migrations aplicadas, app reinicia); "Cancelar" não muda nada; confirmar cria o banco no servidor do Play, grava o `DATABASE_URL` sem alterar as demais variáveis do `.env`, aplica as migrations e reinicia o app, mostrando o progresso em texto e terminando em "Banco criado e migrations aplicadas", sem precisar de Reinstalar; um segundo pedido de "Criar banco" para o mesmo app, durante ou depois do primeiro, é recusado sem criar outro banco; se as migrations falham, banco e usuário são removidos, o `.env` e o app voltam ao estado anterior e o card mostra o erro (RULE-bda-06) | teste automatizado + smoke na bancada |
| AC-bda-11 | CAP-bda-settings | Num app com banco cujo build traz schema Prisma com migrations (BR-bda-08), "Aplicar migrations" abre um modal de confirmação que diz que as migrations alteram o banco, não são desfeitas automaticamente e o app reinicia; "Cancelar" não muda nada; confirmar aplica as pendentes no banco do app, reinicia o app e mostra quantas foram aplicadas ou "Nenhuma migration pendente"; se falha, o card mostra a migration que falhou e o erro sem a senha, e o app não é reiniciado; funciona também com um banco em container criado antes desta feature | teste automatizado + smoke na bancada |
| AC-bda-12 | CAP-bda-uninstall | A confirmação da desinstalação é um modal do sistema de design, com o slug digitado, que nomeia o banco que será removido ou diz que o banco externo não será apagado; ao confirmar, pela página do app ou pela CLI `uninstall`, o banco e o usuário criados pelo Play (ou o container, o volume e o registro criados antes desta feature) são removidos e não sobra banco órfão; uma conexão externa não é tocada (RULE-bda-07); reinstalar o mesmo app depois cria o banco de novo | teste automatizado + smoke na bancada |
| AC-bda-13 | CAP-bda-provision | O caminho padrão funciona no VPS instalado pelo `install.sh` com MariaDB, numa instância hospedada (o hosting entrega ao Play a credencial de administrador do banco da instância) e na imagem de release quando essa credencial é fornecida; nos três, o app conecta com o `DATABASE_URL` que recebeu; na imagem de release sem a credencial, vale o BR-bda-04 | smoke na bancada no `vps` e no `play-image` do `docker/dev-vps` e numa instância do `docker/hosting` |
| AC-bda-14 | CAP-bda-migrate | Atualizar e "Reinstalar versão atual" mantêm o mesmo `DATABASE_URL` e aplicam as migrations novas no banco do app; atualizar para uma versão que traz migrations um app sem banco para antes de trocar a versão e diz para criar o banco do app primeiro, sem rodar migration nenhuma (BR-bda-12) | teste automatizado do pipeline de atualização + smoke na bancada com uma versão nova do app de teste |
| AC-bda-15 | CAP-bda-provision | A senha do banco não aparece no log da instalação, na Revisão, na auditoria, em mensagens do painel nem na linha de comando dos processos; no editor de variáveis, o `DATABASE_URL` aparece mascarado, com botão de revelar (RULE-bda-04); a auditoria registra criar banco, aplicar migrations e remover banco, com o app e o nome do banco | teste automatizado + busca da senha nos logs, na auditoria e na lista de processos da bancada |
| AC-bda-16 | CAP-bda-wizard-step | O contrato de publicação para VPS (`.aioson/docs/integrations/play-online-vps-catalog.md`) diz como um app declara que precisa de banco (`DATABASE_URL` no `.env.example` e o motor no schema Prisma), o que o Play entrega (banco e usuário exclusivos, `DATABASE_URL` no `.env`, migrations aplicadas na instalação, na atualização e pela página do app), que o Play só aplica migrations de apps que trazem o schema Prisma e a pasta de migrations do Prisma no build (apps com outra ferramenta aplicam as próprias ao iniciar) e quando o dono vê a conexão externa | revisão do documento (manual) |
| AC-bda-17 | CAP-bda-settings | Sem sessão ativa do painel, "Criar banco", "Aplicar migrations", "Testar conexão" e remover banco não executam e levam ao login; com sessão de dono ou de co-administrador, executam (RULE-bda-09) | teste automatizado |

## User flows

### Fluxo 1 — Instalar pelo Catálogo um app com banco

1. Catálogo → "Instalar" → URL → Envs (sem `DATABASE_URL`).
2. "Banco de dados": "Um banco novo será criado para este app no servidor do
   Play (MariaDB)." Nenhuma escolha. "Continuar".
3. Auth → Revisão com "Banco: novo, no servidor do Play (MariaDB)" → "Instalar
   agora".
4. O log mostra "criar banco" e "migrations" entre os passos → o app aparece em
   `/apps` como `running`.
5. Falha: o log nomeia o passo e o erro sem a senha; o rollback avisa o que
   desfez; "Instalar" pelo Catálogo de novo funciona.

### Fluxo 2 — O Play não serve o app

1. Na etapa "Banco de dados": "Este app usa PostgreSQL e o servidor de banco
   deste Play é MariaDB. Informe um banco externo."
2. O dono cola a conexão → "Testar conexão" → carregando → "Conectado:
   PostgreSQL 16 em db.exemplo.com" ou o motivo junto ao campo.
3. "Continuar" só habilita depois do sucesso. A Revisão mostra "Banco: conexão
   externa em db.exemplo.com". A instalação segue e aplica as migrations no
   banco externo.

### Fluxo 3 — App já instalado sem banco

1. Página do app → "Banco do app": "Este app ainda não tem banco." → "Criar
   banco" → modal "Criar banco para <app>?" com a consequência → "Criar banco"
   ou "Cancelar".
2. Progresso em texto: criando banco → aplicando migrations → reiniciando o app.
3. Sucesso: "Banco criado e migrations aplicadas" e o card mostra o banco.
4. Falha: o card mostra o erro; banco, usuário e `.env` voltam ao que eram.

### Fluxo 4 — App com banco e migrations pendentes

1. Página do app → "Banco do app" → "Aplicar migrations" → modal com a
   consequência (altera o banco, não é desfeito automaticamente, o app
   reinicia) → "Aplicar migrations" ou "Cancelar".
2. Resultado: "3 migrations aplicadas", "Nenhuma migration pendente" ou a
   migration que falhou, com o app ainda rodando como estava.

### Fluxo 5 — Desinstalar

1. "Desinstalar" → modal com o slug digitado que diz "O banco aioson_app_<slug>
   e o usuário dele serão apagados com todos os dados" ou "O banco externo em
   <host> não será apagado".
2. Confirmar → app e banco criado pelo Play removidos; nada órfão.

## Success metrics

Medidas na bancada (`docker/dev-vps` e `docker/hosting`), com um app de teste
que traz migrations; não são metas de produção.

| Métrica | Como medir | Meta |
|---|---|---|
| Alcance | Instalações pelo Catálogo de um app com banco que terminam `running` com migrations aplicadas e sem passo manual, no VPS, na imagem de release e numa instância hospedada | todas as execuções da bancada |
| Recuperação | Depois de qualquer falha de banco, a instalação seguinte do mesmo app conclui na primeira tentativa, sem banco, usuário ou registro restante | nenhum resto em todas as execuções |
| Nenhuma senha exposta | Busca da senha do banco nos logs da instalação, na auditoria, nas respostas do painel e na lista de processos | zero ocorrências |
| Banco do Play intocado | Comparação das tabelas do banco do Play antes e depois das instalações, atualizações, redeploys e migrations de apps | nenhuma alteração |

## Prototype contract

- status: none
- prototype: none
- manifest: none
- excluded historical references:
  - `.aioson/briefings/project-deploy-channel/prototype.html` → `project-deploy-channel` (qa_failed)
  - `.aioson/briefings/painel-peles/prototype.html` → `painel-peles` (in_progress)
- baseline: o assistente atual (`apps/panel/components/features/wizard/InstallWizardFlow.tsx`)
  e o card atual (`apps/panel/components/features/ManagedDatabaseCard.tsx`); a
  etapa nova e o card seguem os componentes e estados que eles já usam. Os
  modais seguem `apps/panel/components/ui/dialog.tsx`, já usado por
  `DomainRemoveControl`, `AiPlatformCard` e `DeployGateDialog`, e não os
  painéis inline de hoje.
- identity: .aioson/context/identity.md

## Visual identity

identity: .aioson/context/identity.md (project). A etapa "Banco de dados", o
card "Banco do app" e os modais seguem a identidade do projeto e as peles do
painel. A composição fica com o motor de design; o PRD só fixa estados e textos:
carregando, sucesso, erro junto ao campo e desabilitado, sempre com texto e
nunca só com cor.

## Open questions

| ID | Pergunta | Dono | Bloqueia |
|---|---|---|---|
| OQ-bda-02 | Os comandos de instalação dos apps herdam o ambiente do core (`apps/core/src/lifecycle/runners/script-runner.ts:29`), inclusive o `DATABASE_URL` do Play e outros segredos. Além disso, as variáveis de um app ficam em texto puro no arquivo de ecosystem e no dump do PM2 (`apps/core/src/pm2-wrapper/ecosystem-builder.ts:55,121-127`, `apps/core/src/pm2-wrapper/wrapper.ts:146-150`), e os dados do assistente não são descartados depois da instalação (`apps/core/src/install-wizard/session-store.ts:123-131`). A RULE-bda-01 cobre o migrate e a RULE-bda-04 as superfícies visíveis; o armazenamento é uma revisão de segurança à parte | @pentester | Não |
| OQ-bda-03 | O canal Repositório cria `app_<slug>` e grava no `.env` do app a credencial do próprio Play, que tem `GRANT ALL PRIVILEGES ON *.* … WITH GRANT OPTION` (`apps/panel/lib/install-actions.ts:124,361`, `scripts/install.sh:490`). Fora do escopo; registrado para revisão de segurança | @pentester | Não |

A antiga OQ-bda-01 (permissão para criar bancos na imagem de release e nas
instâncias hospedadas) foi resolvida pela decisão 6 do dono.
