---
feature: project-deploy-channel
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: .aioson/briefings/project-deploy-channel/prototype.html
prototype_status: current
prototype_feature: project-deploy-channel
identity: .aioson/context/identity.md
identity_status: project
---

# PRD — Canal Projetos

## Visão

O Play Online publica app de duas origens: o Catálogo do aioson.com e um
repositório GitHub conectado. Falta a terceira, que é a que o cliente paga: o
app que ele mandou desenvolver e que não vai para catálogo nenhum.

**O canal atende só app instalado pelo Repositório** (`installSource: github`).
App de Catálogo continua com o card Atualizar e não recebe este canal: quem
publica lá versiona por release congelada, não por push num branch.

Hoje, entre o dev dar push e o cliente publicar, não existe produto. Existe
mensagem de WhatsApp. O canal Projetos põe esse trecho dentro do painel, usando
o workspace que o cliente já tem no aioson.com como o lugar onde projeto, dev e
instalação se encontram.

## Problema e usuários

O dev termina uma entrega e avisa por fora. O cliente publica sem saber o que
mudou, ou não publica porque não soube que havia o que publicar. Quando a
entrega exige `migrate`, o aviso é uma frase numa conversa, e o custo de perdê-la
é o app quebrado em produção.

| Usuário | O que faz | O que hoje não consegue |
|---|---|---|
| Cliente / dono do negócio | Tem o Play Online e o workspace. Decide o que vai para produção. | Ver que há entrega nova, o que ela contém, e publicá-la com segurança |
| Dev do projeto | Trabalha no AIOSON Play desktop, dá commit e push. Sabe se a entrega exige migrate. | Sinalizar a entrega e o pré-requisito dela pelo produto |

O dev do projeto **não é necessariamente o dono do workspace**. Um dev
contratado para implementar o projeto de um terceiro precisa operar o canal
naquele projeto, e é essa a razão de CAP-pdc-membership-visibility existir no
MVP em vez de depois.

**Uma instalação, um workspace.** `AiosonPlayInstallation.projectId` é singular
e opcional no aioson-com (schema Prisma linha 1046), com papel `master` ou
`satellite` por instalação. O painel de um cliente nunca lista workspaces de
vários clientes. O que a associação resolve não é enxergar vários workspaces
dentro de um painel, e sim o dev contratado ser aceito **naquele** painel por ser
membro do workspace ao qual a instalação está vinculada. O que ele opera são os
apps daquele workspace, no detalhe de cada um.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-pdc-project-registration | O dono habilita o canal para um app instalado pelo Repositório, vinculando-o ao workspace da instalação; quem trabalha nele são os membros daquele workspace | dono / painel | required | Cadastrar é ato deliberado de quem tem o workspace. Nascer como efeito colateral de um push abriria uma superfície de autorização sem dono: nada validaria que quem empurrou pode escrever naquele workspace |
| CAP-pdc-push-signal | O push chega ao Play Online da instalação vinculada ao workspace como trabalho pendente de publicação, e pushes sucessivos se acumulam em vez de se substituírem | dev / push | required | Um sinal que substitui o anterior apaga a entrega que o cliente ainda não viu |
| CAP-pdc-project-surface | O detalhe do app habilitado mostra o que está esperando publicação e permite publicar, no mesmo ponto da tela em que o app de Catálogo mostra Atualizar | cliente / painel | required | Quem decide publicar é o cliente; decidir sem ver o que entrou é publicar no escuro. E o lugar de decidir sobre um app é o detalhe dele, não uma seção paralela |
| CAP-pdc-staged-deploy | O cliente publica a entrega pendente em produção, atrás do gate, e a publicação consome a pendência | cliente / ação de deploy | required | A publicação é o ato que resolve a pendência. Sem ambiente de teste no MVP, o gate deixa de ser a segunda barreira e passa a ser a única, o que aumenta a exigência sobre ele em vez de diminuí-la |
| CAP-pdc-migration-notice | O dev declara junto do push se a entrega exige migrate, e o cliente lê a declaração antes de escolher o ambiente | dev / push · cliente / painel | required | Quem sabe é o dev. Hoje o aviso viaja fora do produto, e o custo de perdê-lo é produção quebrada |
| CAP-pdc-membership-visibility | Quem é membro do workspace vinculado à instalação opera o canal nos projetos daquele workspace, sem ser dono dele | dev contratado / painel e dashboard | required | É a condição para o dev contratado operar o canal no projeto de um terceiro, que é o caso de uso que motiva a feature |

## Source Coverage

Origem das promessas: `.aioson/briefings/project-deploy-channel/briefings.md`,
aprovado em 2026-09-03.

**Nota de autoridade, porque o @sheldon vai reabrir o relatório e encontrar o
contrário.** O `refinement-report.md` corrente descreve o **round 2** e declara
`Approved review authority: nonbinding`, com zero decisões aprovadas — o round 2
foi um reparo de formatação cuja finding F7 ficou `pending`. As seis decisões de
escopo vieram do **round 1**, cujo arquivo
`refinement-feedback.applied-round1.json` está estruturalmente válido (F1 a F6,
todas `accepted`, `single`, uma seleção cada) e foi **aplicado ao `briefings.md`
por um apply confirmado**, que o dono depois aprovou. O mapeamento abaixo lê o
briefing aprovado, que é a fonte canônica de produto, e não o relatório de
review. O round 2 é explicitamente excluído: não contribui escopo nenhum.

| Promise | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| PROM-pdc-01 | required | CAP-pdc-project-surface; AC-pdc-05 | O histórico desde a última publicação em produção é o que sustenta a decisão |
| PROM-pdc-02 | required | CAP-pdc-migration-notice; AC-pdc-08 | A exigência aparece antes da escolha de ambiente, não no log depois |
| PROM-pdc-03 | required | CAP-pdc-migration-notice; AC-pdc-08 | Paridade com o gate do desktop, fixada em RULE-pdc-08 |
| PROM-pdc-04 | deferred | — | A promessa nomeia duas ações com consequências distintas. Com o ambiente de teste fora do MVP, a distinção fica sem o segundo termo: só existe publicar em produção, e ela consome (RULE-pdc-01, AC-pdc-07). Deferida por **decisão do usuário** em 2026-09-03, tomada quando o planejamento mostrou que o ambiente de teste exige segunda instância e colide com `CLAUDE.md:58`. O dono escolheu tirar o teste do MVP em vez de reabrir a decisão de multi-instância. A volta depende de reabri-la de propósito |
| PROM-pdc-05 | required | CAP-pdc-membership-visibility; AC-pdc-13 | `MEMBER` publica em teste e sinaliza; produção é de OWNER e ADMIN (RULE-pdc-06) |
| PROM-pdc-06 | required | CAP-pdc-project-surface; AC-pdc-12 | A promessa tem duas metades. **App em dia** está coberta: o card permanece com apresentação própria e não some (RULE-pdc-12, AC-pdc-12). **Workspace sem projeto** ficou sem superfície onde acontecer: a forma escolhida no round 1 é um card no detalhe de cada app, e não há listagem do canal onde um workspace vazio pudesse se apresentar. Deferida, não perdida, e rastreada por OQ-pdc-7 e pela lacuna 4 do briefing, que já registra a visão de conjunto como ausência consciente. A decisão fica `required` porque o vocabulário admite um valor só e a promessa **é** exigida; o que está deferido é a segunda metade da superfície, dita aqui e rastreada, não a promessa |
| PROM-pdc-07 | required | CAP-pdc-staged-deploy; AC-pdc-09, AC-pdc-14 | Falha de deploy e de checksum preservam a pendência inteira |
| PROM-pdc-08 | not_applicable | — | A forma "página com duas abas" foi descartada no round 1 (F1), não adiada. Nenhum `AC-*` cita abas, então nenhuma promessa de escopo se perde: o que sai é uma descrição de interação que a prosa tinha adiantado sem decisão por trás |
| PROM-pdc-09 | required | CAP-pdc-project-surface; AC-pdc-15 | A promessa de o protótipo não herdar a dívida do design system foi cumprida e **medida** (tokens 100%, zero fora da grade, zero reprovação de contraste). Virou `AC-pdc-15` para que a implementação sustente o mesmo piso, em vez de a promessa morrer no protótipo |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-pdc-project-registration | `apps/panel/lib/aioson-com-client.ts:296` (`fetchWorkspaces`) resolve os workspaces do dono e `:313` (`linkPlayToWorkspace`) vincula a instalação a um deles. O app instalado pelo Repositório já guarda a origem: `App.installSource`, `gitRepoUrl` e `gitBranch` (`apps/core/prisma/schema.prisma:347-356`), gravados em `apps/panel/lib/install-actions.ts:135`. No `aioson-com`, `ProjectInvite` (schema Prisma linha 390) já cobre convidar quem vai trabalhar | extend | Preservar o vínculo instalação↔workspace e o convite, e acrescentar o ato do dono que habilita o canal para um app já instalado. Nada precisa inventar identidade de repositório: `gitRepoUrl` e `gitBranch` já casam o push com o app |
| CAP-pdc-push-signal | `apps/core/prisma/schema.prisma:637` e `:652` (`WebhookEndpoint`, `WebhookEvent`) recebem e deduplicam entrega por `deliveryId`; `DeploymentJob` (`:491`) guarda `commitSha` indexado. Para o artefato, o repositório externo `aioson-com` já armazena build por release em `SystemVersionArtifact`, com `sha256`, `storagePath` e um artefato por tipo por release | extend | Preservar a fila e a deduplicação, e acrescentar o estado acumulado de pendência por projeto. Os modelos registram entregas recebidas e deploys feitos; nenhum registra entrega feita e ainda não publicada. Duas ausências ficam no delta: a rota pública que recebe o push (item P3 de `.aioson/context/remediation-play-online-vps.md`) e a entrega do artefato do canal Projetos ao VPS, que o precedente de armazenamento não cobre |
| CAP-pdc-project-surface | `apps/panel/app/(panel)/apps/[slug]/page.tsx` já compõe cards no detalhe do app e já renderiza um card condicionado ao canal, ainda que por caminho indireto: a linha 69 calcula `updateAvailability` somente quando `app.installSource === 'marketplace'`, e o card **Atualizar** renderiza em `{updateAvailability && (`. O card Deploy pode condicionar direto em `installSource`, porque não depende de consulta externa. O controle desse card é `apps/panel/components/features/UpdateAppButton.tsx`, e os primitivos disponíveis são `apps/panel/components/ui/card.tsx` e `apps/panel/components/ui/button.tsx`. O que falta é o card irmão para `github`, e o conceito de entrega pendente, que nenhum modelo carrega | extend | Um card Deploy exibido só para `installSource: github`, na posição simétrica ao card Atualizar. Não é superfície nova nem entrada de navegação nova: é o padrão existente aplicado ao outro canal |
| CAP-pdc-staged-deploy | `EnvironmentKind` já é `production`, `staging`, `development`, `custom` (`apps/core/prisma/schema.prisma:164`) e `Environment` pertence a `Project` (`:402`), mas **o schema está desabitado para este uso**: o único `Project` que existe em produção é criado por `apps/core/src/database-services/provisioner.ts:167` com o nome `Apps do Play (interno)` e a descrição `Âncora interna dos bancos gerenciados dos apps. Não aparece no painel.`. `deployments.createFromGitHub` existe no core e o painel nunca o chama; `apps/core/src/deploy-queue/queue.ts:52` cria `Service` sem `appId`, deixando a ponte `Service.appId` (`:432`, `@unique`) sempre nula | extend | Terceira leitura, e a que resiste. As duas anteriores olharam para a camada PaaS (`Environment`, `Service`, `DeploymentJob`), que está declarada e desabitada. **A fronteira real é outra e já roda**: `deploy.trigger` (`apps/core/src/api/routers/deploy.ts:5`) chama `apps/core/src/lifecycle/deploy.ts:56`, cujo pipeline é `git_pull → npm_ci → prisma_migrate → npm_build → pm2_restart → healthcheck`, e `deploy.history` (`:32`) já lê `DeployLog` com `commitHash` e `commitMsg`. Publicar um app do canal é esse caminho, não um paralelo. O delta é a regra de consumo da pendência e o gate antes de disparar. A camada PaaS **não** é habitada por esta feature: seguir por lá construiria um segundo caminho de deploy ao lado do que funciona |
| CAP-pdc-migration-notice | Neste repo nada carrega pré-requisito de entrega: em `apps/core/prisma/schema.prisma:491` o `DeploymentJob` tem `trigger`, `commitSha` e `status` e nenhum campo de pré-requisito, e `DeployLog` (`apps/core/prisma/schema.prisma:917`) é registro pós-fato. Porém o conceito **já existe no produto**: o repositório externo `aioson-play` (desktop) tem `DeployGate` no serviço de deploy remoto, com `statusOutput`, `backup` (comando e artefato), `backupChecked` e classificação, e `DeployStep.irreversible` por passo | extend | Trazer o conceito de gate do desktop para o painel, não inventar uma confirmação própria e mais pobre. O dono pediu explicitamente que o botão do Play Online tenha a mesma operação do desktop. O que é novo aqui é a declaração viajar **com o push** e ser lida antes da escolha de ambiente |
| CAP-pdc-membership-visibility | Do lado consumidor, `apps/panel/lib/aioson-com-client.ts:296` já lê a lista de workspaces sob o Bearer do dono e é o único ponto do painel que a consome. No repositório externo `aioson-com`, `ProjectMember` existe com `WorkspaceRole` e índice `[userId, joinedAt]` (schema Prisma linha 376), `ProjectInvite` cobre o convite (linha 390), e a rota de membros por instalação já é usada para checar co-admin. Porém a consulta que serve a lista filtra por `ownerUserId` e ignora `ProjectMember` | extend | A consulta passa a incluir projetos por associação, e o painel passa a distinguir projeto próprio de projeto associado. Modelo, papel e índice já existem; o delta é a cláusula que os usa |

## MVP scope

As seis capacidades acima, para **apps instalados pelo Repositório**
(`installSource: github`), com um sinal de pendência acumulado por app e uma
única publicação: produção, atrás do gate.

**Ambiente de teste saiu do MVP em 2026-09-03**, por contradição encontrada no
planejamento. Publicar em teste exige um segundo processo servindo, com porta e
subdomínio próprios, o que é uma segunda instância — e `CLAUDE.md:58` traz como
decisão pré-fechada e não-negociável *"App.slug UNIQUE (sem multi-instance v1)"*,
imposta em `apps/core/prisma/schema.prisma:349`. A alternativa literal, publicar
em teste na mesma instância, não testa nada: trocaria o que os usuários já veem
e deixaria "produção" como um marcador. O valor central do canal sobrevive
inteiro sem ela.

O canal atende apps privados do cliente. Nada neste MVP publica em catálogo, e
nenhum app de Catálogo recebe o canal.

**O canal atravessa três repositórios, e o PRD não pode fingir que é um.**
`aioson-play` (desktop) origina o sinal e a declaração de migrate; `aioson-com`
recebe o artefato e serve a lista por associação; este repo cadastra, mostra e
publica. CAP-pdc-migration-notice **não fecha** só com entrega daqui, e a metade
de `CAP-pdc-membership-visibility` que consulta por associação também não. O Planner precisa tratar a parte externa como
dependência declarada, não como trabalho local.

## Out of scope

| Fora | Por quê | Rota |
|---|---|---|
| Visibilidade por canal e categorias do Catálogo | Outra feature, hoje independente: o provedor VPS do aioson.com já entregou `vpsEligible` e a rota do Catálogo | Feature `catalog-publication-model`, ainda não escrita |
| Publicação de apps pagos por terceiros e comissão | Depende da anterior e de modelo de cobrança | Feature própria, depois |
| Catálogo oferecer "Instalar" em app já instalado | Defeito independente deste canal, já caracterizado | Item novo em `.aioson/context/remediation-play-online-vps.md` |
| Rollback de deploy e aprovação por mais de uma pessoa | Não pedido; cada um muda o modelo de permissão | Reabrir com evidência de uso |
| Ambientes além de teste e produção | `EnvironmentKind` já suporta, mas o produto não precisa deles para fechar o fluxo | Aditivo depois, sem migration |
| Ambiente de teste | Exige segundo processo servindo, com porta e subdomínio próprios, o que é segunda instância. `CLAUDE.md:58` fixa `App.slug UNIQUE (sem multi-instance v1)` como decisão não-negociável, imposta em `apps/core/prisma/schema.prisma:349` | Feature própria, depois de a decisão de multi-instância ser reaberta de propósito |
| Desabilitar o canal depois de habilitado | Nenhuma decisão de produto foi tomada sobre o que acontece com a pendência acumulada ao desligar. Habilitar sem desabilitar é armadilha conhecida: quem habilitar no app errado fica sem saída pelo painel | OQ-pdc-8 |
| App de Catálogo receber o canal | RULE-pdc-10: quem publica lá versiona por release congelada, não por push num branch | Não previsto |
| Corrigir os tokens de contraste do painel | Muda o produto inteiro, não esta feature. Medido e registrado em `.aioson/context/identity.md` | Item para `.aioson/context/remediation-play-online-vps.md`, ao lado do P6 |
| Visão de conjunto dos apps que esperam decisão | A forma escolhida resolve um app por vez; registrado como ausência consciente | OQ-pdc-7 |

## User flows

**Habilitação, pelo dono.** No detalhe de um app instalado pelo Repositório, o
dono habilita o canal. O app passa a valer como projeto do workspace ao qual a
instalação está vinculada, e quem vai trabalhar nele é convidado ao workspace.
*Falha:* app de Catálogo não oferece a habilitação, e a razão é o canal, não uma
permissão faltando.

**Entrega do dev.** O dev dá commit e push no AIOSON Play desktop e declara se a
entrega exige migrate. O sinal chega ao Play Online da instalação, casado ao app
pelo repositório e branch que a instalação já gravou, e vira pendência.
*Falha:* push aceito no git mas não sinalizado deixa o app sem pendência nova, e
o card mostra a última pendência conhecida com a data dela, nunca um estado que
finge estar em dia. Push de um repositório sem canal habilitado não cria nada.

**Decisão do cliente.** O cliente abre o detalhe do app e lê no card Deploy o que
entrou desde a última publicação em produção, se a entrega exige migrate, e
publica em teste ou em produção.
*Falha:* deploy que falha mantém a pendência intacta e mostra a causa; o app não
passa a "publicado" porque uma tentativa aconteceu.

**Dev contratado.** Convidado ao workspace do cliente, ele alcança o painel
daquela instalação e opera o canal conforme o papel.
*Falha:* usuário sem associação não vê o app e não recebe pista de que ele
existe.

**Estados vazios.** App sem pendência mantém o card visível, dizendo que está em
dia e quando foi a última publicação. Sumir tornaria a ausência ambígua: o dono
não distinguiria "nada esperando" de "este app não é do canal". Nenhum estado
vazio é apresentado como erro.

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-pdc-01 | A publicação em produção é o único ato que consome a pendência, e ela só consome no desfecho: disparar não consome, falhar não consome | invariant | CAP-pdc-staged-deploy | Decisão do dono, 2026-09-02, estreitada em 2026-09-03 ao sair o ambiente de teste |
| RULE-pdc-02 | Sinais de push acumulam. Um push novo nunca substitui nem descarta pendência ainda não publicada | invariant | CAP-pdc-push-signal | Decisão do dono, 2026-09-02 |
| RULE-pdc-03 | A declaração de migrate é do dev, feita no push. O painel a exibe e nunca a infere do diff | rule | CAP-pdc-migration-notice | Decisão do dono, 2026-09-02 |
| RULE-pdc-04 | Associação ao workspace, e não propriedade dele, é o que dá acesso ao projeto | invariant | CAP-pdc-membership-visibility | Decisão do dono, 2026-09-02 |
| RULE-pdc-05 | Publicar em produção é mudança de status difícil de reverter e exige confirmação explícita, num modal do design system do projeto e nunca em `confirm` nativo | rule | CAP-pdc-staged-deploy | `.aioson/rules/status-change-confirmation.md` |
| RULE-pdc-06 | Publicar em produção é de `OWNER` e `ADMIN` do workspace. `MEMBER` sinaliza a entrega e lê a pendência, e não publica | rule | CAP-pdc-membership-visibility, CAP-pdc-staged-deploy | Inferido de `WorkspaceRole` (OWNER/ADMIN/MEMBER, schema Prisma do aioson-com linha 111) com `ProjectMember.role @default(MEMBER)`, mais a divisão que o próprio dono descreveu: o dev avisa, o cliente publica |
| RULE-pdc-07 | Uma instalação do Play Online está vinculada a no máximo um workspace, e a superfície nunca lista workspaces de terceiros | invariant | CAP-pdc-membership-visibility | `AiosonPlayInstallation.projectId` singular, schema Prisma do aioson-com linha 1046 |
| RULE-pdc-09 | O artefato da entrega viaja pelo aioson.com e é verificado por checksum antes de ser publicado. O VPS do cliente nunca recebe credencial de acesso ao repositório de origem | invariant | CAP-pdc-push-signal, CAP-pdc-staged-deploy | Decisão do dono, 2026-09-02; precedente de armazenamento em `SystemVersionArtifact` (`sha256`, `storagePath`, `@@unique([systemVersionId, kind])`) no aioson-com |
| RULE-pdc-08 | O gate de produção do painel apresenta os mesmos elementos do gate do desktop: o que é irreversível, a saída de status e o backup a confirmar | rule | CAP-pdc-migration-notice | `DeployGate` e `DeployStep.irreversible` no repositório externo `aioson-play`, mais o pedido do dono de paridade de operação |
| RULE-pdc-10 | O canal só existe para app com `installSource: github`. App de Catálogo nunca recebe o card Deploy e nunca aceita habilitação | invariant | feature-wide | Decisão do dono, 2026-09-03; `AppInstallSource` é `marketplace \| github` (`apps/core/prisma/schema.prisma:43`) |
| RULE-pdc-11 | Habilitar o canal para um app é ato do dono da instalação. Nenhum push cadastra projeto, e nenhum ator externo cria vínculo com o workspace | invariant | CAP-pdc-project-registration | Decisão do dono, 2026-09-03. Fecha a superfície de autorização que o cadastro por push deixaria aberta: nada validava que quem empurrou pode escrever naquele workspace |
| RULE-pdc-12 | O card Deploy permanece visível quando não há pendência, com a data da última publicação | rule | CAP-pdc-project-surface | Round 1 de refinamento, F5: a ausência do card não distinguiria "nada esperando" de "este app não é do canal" |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-pdc-01 | O dono habilita o canal num app `installSource: github` | O app passa a receber entregas e o card Deploy aparece no detalhe dele | AC-pdc-01 |
| BR-pdc-10 | Push chega para um repositório sem canal habilitado | Nada é cadastrado e nenhuma pendência nasce; a entrega é descartada com registro | AC-pdc-02 |
| BR-pdc-11 | App tem `installSource: marketplace` | O card Deploy não é renderizado e a habilitação não é oferecida | AC-pdc-16 |
| BR-pdc-02 | Push chega para um app com canal habilitado | A entrega é somada à pendência existente, preservando as anteriores | AC-pdc-03 |
| BR-pdc-04 | Publicação em produção conclui com sucesso | Zera a pendência e passa a contar dali em diante | AC-pdc-07 |
| BR-pdc-05 | Entrega pendente declara que exige migrate | O painel mostra a exigência e pede confirmação explícita antes de publicar em produção | AC-pdc-08 |
| BR-pdc-06 | Usuário é membro do workspace sem ser dono | Enxerga os projetos daquele workspace e opera conforme o papel | AC-pdc-10 |
| BR-pdc-08 | Membro com papel `MEMBER` tenta publicar em produção | A ação de produção não é oferecida, e a razão é dita: falta papel, não falta entrega | AC-pdc-13 |
| BR-pdc-13 | App `installSource: github` com o canal ainda não habilitado | O detalhe do app oferece habilitar, e não mostra pendência nem ação de publicar | AC-pdc-01 |
| BR-pdc-12 | Publicação disparada e ainda em curso | O card mostra andamento, a ação fica indisponível e a pendência permanece até o desfecho | AC-pdc-17 |
| BR-pdc-09 | Artefato da entrega falha na verificação de checksum | Não publica em ambiente nenhum; a pendência permanece e a falha é atribuída à verificação | AC-pdc-14 |
| BR-pdc-07 | Deploy falha em qualquer ambiente | A pendência permanece e a causa é exibida | AC-pdc-09 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pdc-01 | CAP-pdc-project-registration | O dono habilita o canal no detalhe de um app `installSource: github`; a partir daí o app aparece com o card Deploy e passa a receber entregas do repositório que a instalação já gravou em `gitRepoUrl` e `gitBranch` (RULE-pdc-11) | teste automatizado do ato de habilitar + smoke no ambiente simulado |
| AC-pdc-02 | CAP-pdc-project-registration | Um push para repositório sem canal habilitado não cadastra nada, não cria pendência e não vincula workspace; a entrega é descartada com registro auditável (RULE-pdc-11) | teste automatizado do caminho de recusa, afirmando que nenhuma linha nasce |
| AC-pdc-03 | CAP-pdc-push-signal | Três pushes sem publicação intermediária produzem uma pendência que lista os três, na ordem em que chegaram, e não apenas o último (RULE-pdc-02) | teste automatizado sobre o estado acumulado |
| AC-pdc-04 | CAP-pdc-push-signal | Uma entrega repetida pelo mesmo `deliveryId` não duplica a pendência | teste automatizado citando a deduplicação existente de `WebhookEvent` |
| AC-pdc-05 | CAP-pdc-project-surface | O card Deploy no detalhe do app lista o que entrou desde a última publicação em produção, com autor, mensagem e data de cada entrega, mostrando as mais recentes com o total e um controle para ver as demais; e mostra quando foi a última publicação | teste automatizado sobre a derivação do recorte (o que conta como "desde a última publicação") + smoke visual da renderização no painel real |
| AC-pdc-07 | CAP-pdc-staged-deploy | Publicar em produção deixa o app servindo a versão nova e zera a pendência apenas quando o pipeline conclui; o card passa a contar dali em diante (RULE-pdc-01) | teste automatizado do caminho feliz e do caminho que falha no meio + smoke no ambiente simulado |
| AC-pdc-08 | CAP-pdc-migration-notice | Uma entrega declarada como exigindo migrate mostra essa exigência na aba de deploy antes da escolha de ambiente (RULE-pdc-03). Publicar em produção abre um gate no modal do design system que nomeia o que é irreversível e exige confirmação do backup antes de prosseguir, com os mesmos elementos do gate do desktop (RULE-pdc-05, RULE-pdc-08) | teste automatizado sobre a regra e sobre o bloqueio sem confirmação de backup + smoke visual dos dois casos (com e sem exigência) |
| AC-pdc-09 | CAP-pdc-staged-deploy | Um deploy que falha preserva a pendência inteira e exibe a causa; o projeto não é apresentado como publicado | teste automatizado do caminho de falha |
| AC-pdc-10 | CAP-pdc-membership-visibility | Um usuário que é membro do workspace vinculado à instalação, sem ser dono dele, vê os projetos daquele workspace no painel, e não vê projeto de nenhum outro workspace (RULE-pdc-04, RULE-pdc-07). No dashboard do aioson.com, o mesmo usuário vê os workspaces em que é membro, e não só os que possui | teste automatizado sobre a consulta por associação nos dois pontos + smoke com duas contas |
| AC-pdc-11 | CAP-pdc-membership-visibility | Um usuário sem associação não vê o projeto e não recebe indício da existência dele em nenhuma listagem ou mensagem de erro (RULE-pdc-04) | teste automatizado de negação |
| AC-pdc-14 | CAP-pdc-staged-deploy | O artefato é verificado por checksum antes de publicar em qualquer ambiente, e um artefato cuja verificação falha não é publicado: a pendência permanece e a falha é atribuída à verificação, não ao app (RULE-pdc-09) | teste automatizado com artefato íntegro e artefato corrompido |
| AC-pdc-13 | CAP-pdc-membership-visibility | Um membro com papel `MEMBER` lê a pendência inteira mas não recebe a ação de publicar, e a superfície diz que a limitação é de papel, não falta de entrega (RULE-pdc-06) | teste automatizado por papel + smoke com duas contas de papéis diferentes |
| AC-pdc-12 | CAP-pdc-project-surface | App sem pendência mantém o card visível com o estado "em dia" e a data da última publicação, e não o esconde (RULE-pdc-12); nenhum estado vazio usa a apresentação de erro | teste automatizado que afirma o estado escolhido para cada caso + smoke visual dos dois |
| AC-pdc-15 | CAP-pdc-project-surface | O card implementado sustenta o piso medido do protótipo aprovado: nenhuma reprovação de contraste e nenhum espaçamento fora da grade de 4px, nos dois temas | `aioson verify:artifact --kind=visual --runtime` sobre o painel construído, comparado ao piso registrado em `.aioson/context/features/project-deploy-channel/visual-evidence.json` |
| AC-pdc-17 | CAP-pdc-staged-deploy | Enquanto a publicação está em curso o card entra no estado `loading` que o protótipo marca, a ação de publicar fica indisponível, e a pendência só é consumida no desfecho, nunca ao disparar (RULE-pdc-01) | teste automatizado sobre o estado em andamento + smoke no ambiente simulado |
| AC-pdc-16 | CAP-pdc-project-surface | Um app `installSource: marketplace` não renderiza o card Deploy nem oferece habilitação, e segue mostrando o card Atualizar (RULE-pdc-10) | teste automatizado por canal, afirmando presença de um card e ausência do outro |

## Prototype contract

- status: current
- feature: project-deploy-channel
- prototype: .aioson/briefings/project-deploy-channel/prototype.html
- manifest: .aioson/briefings/project-deploy-channel/prototype-manifest.md
- identity: .aioson/context/identity.md

O manifesto foi congelado como `status: approved` por `briefing:approve` em
2026-09-03. Nenhuma referência histórica de outra feature foi promovida.

**O que o protótipo vincula.** O card Deploy no detalhe do app, exibido só para
`installSource: github`, na posição simétrica ao card Atualizar. Seis estados
renderizados e ancorados: pendência acumulada, em dia, papel `MEMBER`,
publicando, falha de deploy, artefato reprovado no checksum. Mais o gate de
produção como modal do design system, com os quatro elementos do gate do
desktop.

A anatomia da linha de entrega é vinculante num ponto específico: a coluna de
identificador de tarefa existe reservada mesmo vazia, e os dois casos aparecem
renderizados. Isso não compromete escopo — o link de tarefa segue como questão
aberta — mas garante que aceitá-lo depois não obriga a redesenhar a lista.

**Desvios aprovados em relação ao painel existente**, todos por acessibilidade
medida e todos registrados em `.aioson/context/identity.md`:

1. Texto legível usa `--color-fg` ou `--color-secondary`. O painel usa
   `--color-muted`, que mede 2.32:1 no tema claro e 2.30:1 no escuro, contra os
   4.5:1 exigidos.
2. Badge leva o acento na tinta e na borda; o texto vai em `--color-fg`. Os
   acentos medem entre 1.65:1 e 3.45:1 como texto no fundo claro.
3. `--color-primary-fg` é escuro nos dois temas. O painel usa branco no tema
   claro, o que dá **2.28:1 no botão primário** — a ação principal de toda tela.
   O par acessível já existia no sistema: o tema escuro usa `13 17 23` sobre o
   mesmo verde, e mede 8.31:1.

O terceiro desvio é o mais consequente e **não é escopo desta feature**: é
correção de token que muda o produto inteiro. Fica registrado como dívida medida
em `identity.md` e como item para o plano de remediação, ao lado do P6.

**Desvio aprovado, 2026-09-03: o seletor de ambiente sai.** O protótipo foi
aprovado antes de o planejamento encontrar a contradição com a decisão de
multi-instância, então ele ainda renderiza a `escolha de ambiente` entre Teste e
Produção, e um botão de `publicar em ambiente de teste`. **Nenhuma das duas está
no MVP.** O card entrega uma ação só: publicar em produção, atrás do gate.

O desvio é declarado aqui em vez de o protótipo ser reaberto porque o manifesto
está congelado e o restante dele segue vinculante: os seis estados, a anatomia da
linha de entrega, o gate com os quatro elementos do desktop, e o piso medido de
acabamento. Quando o ambiente de teste voltar como feature própria, o seletor já
está desenhado e pode ser reativado sem redesenho — que é o valor de registrar o
desvio em vez de apagar a peça.

**O que o protótipo não vincula.** Integração de backend. Ele prova layout,
estados visíveis e interação, e nada além disso.

## Visual identity

`identity: .aioson/context/identity.md` · `identity_status: project`

O registro de identidade do projeto foi criado durante o protótipo desta feature,
porque não existia nenhum — nem feature-owned nem de projeto — e a ausência fazia
toda superfície nova parecer originação sem âncora, mesmo quando copiava
fielmente o painel existente.

Ele não inventa sistema: persiste o que `apps/panel/app/globals.css` já usa em
produção, que por sua vez veio de
`.aioson/installed-skills/aioson-play-os-ui/references/design-tokens.md`. Escopo
`brand`, origem `intent`.

O que ele constrange nesta feature: paleta e polaridade (claro é o default),
Inter com âncora de 13px, espaço em múltiplos de 4px, raio por tamanho de
componente, profundidade por borda com o modal como única superfície flutuante,
e movimento apenas como feedback de estado com `prefers-reduced-motion`
respeitado.

E uma regra que ele ganhou por medição durante este protótipo: **texto atinge
4.5:1 contra a superfície em que pousa, nos dois temas**; acento é cor de
superfície, não de texto, a menos que a medição prove o contrário.

## Open questions

| # | Question | Blocking |
|---|---|---|
| OQ-pdc-1 | **Resolvida na revisão, por evidência.** Não são dois objetos a conciliar. O `Project` do aioson-com é o workspace de empresa e a instalação se vincula a no máximo um deles (`AiosonPlayInstallation.projectId` singular). O `Project` deste repo (`apps/core/prisma/schema.prisma:384`) é topologia local de deploy, com `Environment` e `Service` abaixo. O painel projeta os projetos do workspace vinculado; não concilia dois cadastros nem lista workspaces de terceiros (RULE-pdc-07) | resolvida |
| OQ-pdc-2 | **Resolvida por decisão do dono, 2026-09-02.** O artefato sobe: o push empacota o build e o envia ao aioson.com, que o serve ao Play Online, pelo mesmo caminho que o Catálogo já usa. O VPS do cliente nunca guarda credencial do repositório privado do dev, que era o custo da alternativa. Ver RULE-pdc-09 | resolvida |
| OQ-pdc-3 | **Resolvida na revisão, por inferência declarada.** `WorkspaceRole` é `OWNER`, `ADMIN` e `MEMBER` e `ProjectMember.role` nasce `MEMBER`. Produção fica com `OWNER` e `ADMIN`; `MEMBER` publica em teste e sinaliza (RULE-pdc-06). É a divisão que o próprio dono descreveu, e o default do modelo já entrega o papel certo ao dev contratado. Reverter isso é decisão de produto, não de implementação | resolvida |
| OQ-pdc-4 | O disparo do sinal é do AIOSON Play desktop, de um comando do `aioson` CLI, ou dos dois? | não |
| OQ-pdc-6 | A entrega passa a carregar link de tarefa (Trello, Jira ou o próprio Flow Deck)? Levantado pelo dono em 2026-09-03 e mantido fora do MVP. A anatomia da linha no protótipo já reserva a coluna, então aceitar depois não obriga a redesenhar | não |
| OQ-pdc-8 | O dono pode desabilitar o canal de um app, e o que acontece com a pendência acumulada quando ele desabilita? O MVP habilita e não desabilita, o que deixa sem saída quem habilitar no app errado. Não bloqueia o plano, mas é decisão de produto antes do primeiro cliente | não |
| OQ-pdc-7 | A pendência aparece também na lista de apps instalados, para o dono ver de fora quais esperam decisão? A forma escolhida resolve um app por vez; a visão de conjunto ficou sem dono e está registrada como ausência consciente na lacuna 4 do briefing | não |
| OQ-pdc-5 | **Resolvida por decisão do dono, 2026-09-03.** Nenhum. O MVP publica só em produção. Um ambiente de teste exigiria segunda instância, que a decisão pré-fechada de `CLAUDE.md:58` proíbe no v1 | resolvida |

## Success metrics

- Uma entrega vai do push do dev à produção do cliente sem nenhuma mensagem
  fora do produto.
- Nenhuma publicação em produção acontece sem que a exigência de migrate, quando
  existe, tenha sido exibida e confirmada.
- Um dev contratado opera o canal no projeto de um terceiro sem receber acesso
  de dono ao workspace.
