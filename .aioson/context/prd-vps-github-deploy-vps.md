---
feature: vps-github-deploy-vps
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

# PRD — A VPS publica do GitHub o commit que o Play escolhe, e conta como está a saúde dela

## Vision

O Play desktop já sabe configurar uma publicação do GitHub, escolher um commit, voltar uma versão,
mandar a cópia deste computador para um app de teste e mostrar a saúde da VPS. Falta o outro lado: o
Play Online da VPS ainda não tem essas rotas no túnel. Esta feature entrega esse lado, na forma exata
do §9 de `.aioson/docs/integrations/play-online-vps-contract.md`.

A VPS lê o repositório com uma chave de leitura própria, gerada nela, uma por repositório. Ela guarda
a configuração da publicação e publica só o commit que alguém mandou publicar, com um clique no Play
ou no painel. Se a versão nova falhar, a anterior continua no ar. A VPS também mede processador,
memória, disco e tráfego por dia, e o Play mostra essas medidas.

## Problem and users

**Usuário principal:** o dono da VPS, que usa o Play desktop ligado a ela pelo túnel SSH
(`vps-server-setup` e `play-desktop-vps-bridge`). Ele não abre terminal nem o GitHub Actions. Tudo o
que vê sai do Play, com textos em pt-BR e en, em linguagem simples.

**Usuário secundário:** o mesmo dono no painel do Play Online, que já tem o botão Deploy para os apps
do canal Repositório.

**Hoje, nesta VPS:**

- O canal Repositório só instala pelo painel, com o token OAuth do GitHub do dono
  (`apps/core/src/lifecycle/repository-install.ts`). Pelo túnel, não há rota.
- O deploy (`apps/core/src/lifecycle/deploy.ts`) só avança para a cabeça do ramo, num clone raso. Não dá para
  escolher um commit nem voltar para um anterior.
- Um deploy com o app que não responde é registrado como sucesso.
- O deploy do painel ocupa a trava da VPS como se fosse uma atualização de app. Por isso a VPS não
  distingue "um deploy em andamento" de "outra tarefa".
- A chave SSH é uma só, do servidor inteiro (`apps/core/src/ssh/key-manager.ts`).
- `GET /status` não traz `capabilities` nem processador ou tráfego. O histórico de métricas guarda
  disco e memória de hora em hora (`apps/core/src/maintenance/metrics-history.ts`).
- O `POST /publish` não conhece app de teste: um campo `test_app` seria descartado, e a cópia cairia
  no app do projeto.

**Trabalho a fazer:** quando o Play pede para pôr um commit no ar, a VPS busca exatamente esse commit
com a chave dela, constrói, aplica o banco, troca a versão e confere o app. Se algo falha, a versão
anterior fica no ar, e o Play vê cada etapa e o motivo.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-vgv-capabilities | `GET /status` diz o que a VPS oferece (`github_publish`, `health_metrics`) e um Play antigo continua funcionando | Play, ao ler a situação da VPS | required | §9.1; o Play decide pelo campo, nunca pela versão |
| CAP-vgv-origin | Cada linha de `GET /apps` traz origem, repositório, ramo, commit no ar, app de teste, último deploy e deploy em andamento | Play, ao listar os apps | required | §9.2 |
| CAP-vgv-setup | A VPS gera uma chave de leitura por repositório, confere se lê o repositório e o ramo, grava a publicação só depois de ler e começa o primeiro deploy | Play, no passo guiado "Configurar a publicação" | required | §9.3 |
| CAP-vgv-manage | O Play lê e edita a publicação (ramo, variáveis, endereço); a lista de variáveis nunca traz valores; as variáveis que a VPS cria nunca mostram o valor | Play, em "Editar a publicação" | required | §9.4 |
| CAP-vgv-deploy | Deploy de um commit escolhido, em etapas, um de cada vez, que mantém a versão anterior no ar quando falha | Play ("Publicar") e painel ("Deploy") | required | §9.5 |
| CAP-vgv-history | Histórico de deploys do Play e do painel juntos, registro de cada deploy sem segredos e "voltar para esta versão" | Play, no histórico; painel, na lista de deploys | required | §9.5 |
| CAP-vgv-test-app | O app de teste de uma publicação do GitHub recebe a cópia deste computador e nunca troca o app do GitHub | Play, em "Criar o app de teste" e "Mandar a cópia agora" | required | §9.6 |
| CAP-vgv-migrate | Um app publicado "Do Play" passa a publicar do GitHub mantendo banco, endereço e variáveis; com falha, continua como estava | Play, em "Passar a publicar do GitHub" | required | §9.7 |
| CAP-vgv-health | `GET /status` traz o bloco `health` com processador, memória, disco, tráfego e uso por app, em números inteiros, até 7 dias fechados | Play, na tela VPS › Saúde da VPS | required | §9.8 |
| CAP-vgv-catalog | O painel abre direto no Catálogo da Loja em `/install` | Play, ao abrir a janela do painel | required | §9.9 |
| CAP-vgv-contract | Os sete códigos novos, a lista do que nunca aparece em registro, a conferência das entradas e o `schema: 1` aditivo valem em todas as rotas novas | Toda rota do §9 | required | §9.10, §9.11 e regras gerais do §9 |

## Source Coverage

Esta feature não tem briefing. As fontes são o pedido do dono nesta conversa (02/12/2026) e o §9 do
contrato, que é a fonte de verdade da forma de rotas, campos e códigos. O PRD do Play
(`C:\dev\aioson-play\.aioson\context\prd-vps-github-deploy.md`) e o plano dele foram lidos só para
entender o que o Play espera. Nada naquele repositório muda.

| Item pedido | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| §9.1 `capabilities` | required | CAP-vgv-capabilities / AC-vgv-01, AC-vgv-02 | Pedido do dono, item 9.1 |
| §9.2 campos de `GET /apps` | required | CAP-vgv-origin / AC-vgv-03, AC-vgv-04 | Pedido do dono, item 9.2; `origin` já existe (`apps/core/src/play-channel/apps-view.ts:187`) |
| §9.3 chave, acesso, publicação | required | CAP-vgv-setup / AC-vgv-05 a AC-vgv-10 | Pedido do dono, item 9.3 |
| §9.4 ler e editar | required | CAP-vgv-manage / AC-vgv-11 a AC-vgv-14, AC-vgv-44 | Pedido do dono, item 9.4 |
| §9.5 deploy | required | CAP-vgv-deploy / AC-vgv-15 a AC-vgv-22, AC-vgv-43 | Pedido do dono, item 9.5 |
| §9.5 histórico, registro, voltar versão, `by: panel` | required | CAP-vgv-history / AC-vgv-23 a AC-vgv-26 | Pedido do dono, item 9.5 |
| §9.6 app de teste | required | CAP-vgv-test-app / AC-vgv-27 a AC-vgv-30 | Pedido do dono, item 9.6 |
| §9.7 passar a publicar do GitHub | required | CAP-vgv-migrate / AC-vgv-31, AC-vgv-32 | Pedido do dono, item 9.7 |
| §9.8 bloco `health` | required | CAP-vgv-health / AC-vgv-33 a AC-vgv-36 | Pedido do dono, item 9.8 |
| §9.9 Catálogo em `/install` | required | CAP-vgv-catalog / AC-vgv-37 | Pedido do dono, item 9.9 ("conferir se já atende") |
| §9.10 sete códigos | required | CAP-vgv-contract / AC-vgv-38 | Pedido do dono, item 9.10 |
| §9.11 o que nunca aparece em registro | required | CAP-vgv-contract / AC-vgv-39 | Pedido do dono, item 9.11 |
| Regra "nada sobe sem um clique" | required | CAP-vgv-deploy / AC-vgv-21 | Pedido do dono, regras que não mudam |
| Regra "o token do Play nunca vai para a VPS" | required | CAP-vgv-setup / AC-vgv-05, AC-vgv-39 | Pedido do dono, regras que não mudam |
| Regra "`schema` continua 1, tudo aditivo" | required | CAP-vgv-contract / AC-vgv-02, AC-vgv-40 | Pedido do dono, regras que não mudam |
| Regra "entradas conferidas, 400 e nada roda" | required | CAP-vgv-contract / AC-vgv-41 | Pedido do dono, regras que não mudam |
| Prova com os roteiros do Play na bancada | required | CAP-vgv-contract / AC-vgv-42 | Pedido do dono, "Prova" |
| Coordenação com a `vps-app-databases` | required | — (fora dos ACs: ordem de trabalho) | Pedido do dono: implementar só depois que ela fechar; ver Dependencies |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-vgv-capabilities | `buildPlayDesktopStatus` (`apps/core/src/api/routers/play-desktop.ts:62-92`) devolve versão, disco, memória e contagem de apps; `playStatusResponseSchema` (`packages/shared/src/play-contract/schemas.ts:202-211`) não tem `capabilities` | extend | Acrescentar `capabilities` com as duas capacidades que esta VPS oferece. Os campos de hoje não mudam |
| CAP-vgv-origin | `AppsView.toApi` (`apps/core/src/play-channel/apps-view.ts:165-189`) já manda `origin` a partir de `App.installSource` e só mostra `project_key` em apps `play`; `App` guarda `gitRepoUrl`, `gitBranch`, `gitLastCommit` (`apps/core/prisma/schema.prisma:452-544`) | extend | Acrescentar `repo`, `branch`, `live_commit`, `test_of`, `last_deploy` e `deploying`, e mostrar `project_key` também num app `github` publicado pelo Play |
| CAP-vgv-setup | `apps/core/src/lifecycle/repository-install.ts` instala só pelo painel, com o token OAuth (`:113-116`), clone HTTPS raso (`apps/core/src/lifecycle/runners/git-source-provider.ts`); `apps/core/src/ssh/key-manager.ts:59-88` gera uma chave ed25519 do servidor inteiro (`SshKeyPair` id fixo 1) | extend | Gerar e guardar uma chave de leitura por repositório, ler o repositório por SSH com ela (ou sem chave, se é público), e criar a publicação pelo túnel aproveitando a instalação do canal Repositório, sem token. A chave do servidor e o canal do painel com token continuam como estão |
| CAP-vgv-manage | As variáveis do app moram no `.env` do app, modo 0600 (`apps/core/src/lifecycle/runners/env-writer.ts:18`); `apps/core/src/play-channel/needs.ts:83-99` já separa as chaves da plataforma (`PLATFORM_KEYS`); não há leitura de variáveis pelo túnel | new | Rotas de leitura e edição da publicação pelo túnel. Para cada variável, informar estado (`set`, `missing`, `vps_managed`) e fase (`build`, `runtime`), sem valores na lista |
| CAP-vgv-deploy | `apps/core/src/lifecycle/deploy.ts` recusa app que não é `github` (`:128`), faz `git pull --ff-only` da cabeça do ramo (`:174-180`), migra antes da troca, desfaz a troca na falha (`:386-418`), e não reprova app que não responde no canal Repositório (`:287`); o deploy do painel ocupa a trava como `app_update` (`apps/core/src/api/services.ts:677`) e roda sem `operation_id` (`apps/core/src/api/routers/deploy.ts:76-93`) | extend | Deploy de um commit escolhido, com etapas consultáveis em `GET /operations/{id}`, trava própria de deploy (`deploy_in_progress` diferente de `operation_busy`), conferência de `expected_live`, `commit_missing`, `env_missing` antes de construir, e reprovação quando o app não responde na etapa Conferir. O botão Deploy do painel passa pelo mesmo caminho |
| CAP-vgv-history | `DeployLog` (`apps/core/prisma/schema.prisma:1162-1179`) guarda commit, mensagem, `trigger`, `status` (`running/success/failed`), etapa e erro; não guarda autor, quem pediu, canal, commit mantido, banco aplicado nem volta de versão; o painel lista os deploys em `apps/panel/components/features/DeploySection.tsx` | extend | Guardar o que o histórico do §9.5 precisa, responder a lista e o registro de cada deploy pelo túnel, publicar um commit anterior com `rollback: true`. Os deploys do Play aparecem também na lista do painel |
| CAP-vgv-test-app | `POST /publish` acha o app pela `project_key` (`apps/core/src/play-channel/publish.ts:504-505`), que é única (`apps/core/prisma/schema.prisma:498`); `publishMetaSchema` (`apps/core/src/api/routers/play-desktop.ts:147-152`) descarta campos desconhecidos; não existe app de teste | new | Criar o app de teste ligado ao app do GitHub e mandar a cópia deste computador (`test_app: true`) para ele, nunca para o app do GitHub, inclusive na conferência e na retomada |
| CAP-vgv-migrate | Um app `play` tem banco, endereço e `.env` próprios (`apps/core/src/play-channel/publish.ts:312`, `:373`); não há troca de origem | new | Trocar a origem de `play` para `github` mantendo banco, endereço e variáveis, com o primeiro deploy da cabeça do ramo; com falha, nada muda |
| CAP-vgv-health | `apps/core/src/maintenance/metrics-history.ts` guarda disco e memória usados de hora em hora por 8 dias (`:23-42`, `:130`), sem processador nem tráfego; `apps/core/src/maintenance/resource-snapshot.ts:71-79` lê processador e memória por contêiner sob demanda, em porcentagem e sem ligar ao app; as operações (`apps/core/src/operations/operation-store.ts`) registram quando atualização e publicação rodam | extend | Medir processador e tráfego, guardar médias e picos por dia por 7 dias fechados, contar minutos seguidos acima de 90% fora das janelas de deploy, publicação e atualização, e ler uso por app em MB. Sem pesar numa VPS de 1 GB |
| CAP-vgv-catalog | `apps/panel/app/(panel)/install/page.tsx` é o Catálogo (`CatalogPage`) e só redireciona para o assistente quando há uma instalação em andamento (`:35-45`) | reuse | Nenhuma mudança esperada; a prova confere que abrir `/install` direto, com a sessão do túnel, mostra o Catálogo |
| CAP-vgv-contract | `PLAY_ERROR_CODES` é uma lista fechada (`packages/shared/src/play-contract/schemas.ts:21-60`) sem os sete códigos; `PlayApiFailure` redige o `detail` (`apps/core/src/play-api/errors.ts:108-147`); o cabeçalho `x-play-contract-schema: 1` sai em toda resposta (`apps/core/src/play-api/server.ts:60-63`) | extend | Acrescentar os sete códigos ao tipo compartilhado e às respostas, estender a redação aos valores de variáveis, à chave privada de leitura e a qualquer token do GitHub, e conferir as entradas antes de rodar |

## MVP scope

1. `capabilities` em `GET /status` (CAP-vgv-capabilities).
2. Campos novos em `GET /apps` (CAP-vgv-origin).
3. Chave de leitura por repositório, conferência de acesso e criação da publicação com o primeiro
   deploy (CAP-vgv-setup).
4. Leitura e edição da publicação e das variáveis (CAP-vgv-manage).
5. Deploy de um commit escolhido, em etapas, com a trava de deploy e a regra de manter a versão
   anterior. O botão Deploy do painel passa a usar o mesmo caminho (CAP-vgv-deploy).
6. Histórico, registro e voltar versão (CAP-vgv-history).
7. App de teste e cópia deste computador com `test_app` (CAP-vgv-test-app).
8. Passar um app "Do Play" a publicar do GitHub (CAP-vgv-migrate).
9. Bloco `health` (CAP-vgv-health). Pode ser a última fase.
10. Conferência do Catálogo em `/install` (CAP-vgv-catalog).
11. Códigos, redação e conferência de entradas (CAP-vgv-contract).

Os textos novos do painel e os nomes das etapas saem em pt-BR e en (`apps/panel/i18n/messages/*.json`
e o mesmo padrão de nomes de etapa da publicação "Do Play"), em linguagem simples. Rotas, campos e
identificadores ficam em inglês.

## Out of scope

- **Deploy automático no push.** A VPS nunca publica sozinha. Os avisos do GitHub (webhooks) de
  `deploy-queue/` são dos Serviços e não alcançam apps.
- **Qualquer mudança no `aioson-play`.** Se o §9 precisar de ajuste, ele é acertado nos dois
  repositórios (ver Open questions).
- **Rotação da chave de leitura.** Pedir a chave de novo devolve a mesma.
- **Criptografar o `.env` dos apps.** Continua como hoje, no disco da VPS com modo 0600.
- **Escolher commit e histórico detalhado no painel.** O painel continua com o botão Deploy da
  cabeça do ramo e a lista de deploys que já tem. A lista só passa a mostrar também os deploys feitos
  pelo Play.
- **Dados iniciais (seed) no primeiro deploy do GitHub.** O Play também deixou isso fora.
- **Mais de uma publicação do GitHub por projeto.** Ver RULE-vgv-04.
- **Limites "Atenção" e "Problema" da saúde.** Eles moram no Play. A VPS só manda números e calibra
  as medidas na bancada.
- **GitLab, Bitbucket, Gitea, publicar por tag, ambiente por pull request e Dockerfile próprio do
  repositório.**
- **Trocar o canal Repositório do painel (com token) para a chave por repositório.** Os apps
  instalados assim continuam como estão e aparecem no Play com "Gerenciar no painel".

## User flows

Os fluxos são do Play. Aqui fica o que a VPS faz em cada um.

1. **Configurar:** `POST /github/keys` → a pessoa cadastra a chave no GitHub → `POST /github/access`
   → `POST /publish/precheck` com os arquivos do commit, que o Play lê do GitHub →
   `POST /github/publications` → `GET /operations/{id}` até o primeiro deploy terminar. Sucesso: o app
   aparece em `GET /apps` com `origin: github` e `live_commit`. Falha de leitura: `repo_unreadable` ou
   `branch_missing`, e nada é gravado. Falha no primeiro deploy: a configuração fica e nada vai ao ar.
2. **Deploy:** `POST /github/apps/{id}/deploy` com o commit → etapas `fetch`, `build`, `database`,
   `env`, `start`, `verify`. Sucesso: `live_commit` muda. Falha: `last_deploy.result: failed`, com
   `failed_step`, e a versão anterior continua respondendo.
3. **Voltar versão:** o mesmo deploy, com `rollback: true` e um commit anterior.
4. **Editar:** `GET` e `PATCH /github/apps/{id}`; `GET /github/apps/{id}/env/{name}` para ver um valor.
5. **Teste:** `POST /github/apps/{id}/test-app` → `POST /publish/precheck` e `POST /publish` com
   `test_app: true`.
6. **Passar a publicar do GitHub:** `POST /apps/{id}/github` → etapas do primeiro deploy.
7. **Painel:** o botão Deploy publica a cabeça do ramo pelo mesmo caminho. O Play vê esse deploy em
   `deploying` e no histórico, com `by: panel`.
8. **Saúde:** `GET /status` traz `health` quando a capacidade existe.

## Success metrics

Medidas na prova da bancada do WSL, sem instrumentação nova:

- Os roteiros do Play em `C:\dev\aioson-play\.aioson\qa\walkthroughs\vps-github-deploy\` passam
  contra esta VPS, com o Play de dev compilado.
- Um commit enviado ao ramo durante a prova não vai ao ar sem um clique.
- Um deploy com falha de construção deixa o site respondendo na versão anterior.
- Nenhum valor-canário de variável, chave privada de leitura ou token aparece em registro, resposta
  ou relato.
- As medidas de saúde não deixam a VPS de 1 GB da bancada sem memória.

## Prototype contract

- prototype: none
- manifest: none
- status: none
- identity: .aioson/context/identity.md
- Motivo: a feature é a API do túnel. O que a pessoa vê está no Play, cuja tela foi aprovada no
  protótipo da feature `vps-github-deploy` daquele repositório. No painel, a única mudança visível é
  um rótulo na lista de deploys que já existe, e o comportamento do repositório é a base.
- excluded historical references:
  - `C:\dev\aioson-play\.aioson\briefings\vps-github-deploy\prototype.html` → `vps-github-deploy` (aioson-play), fonte do que o Play mostra, não autoridade visual deste repositório.
  - `.aioson/briefings/vps-app-databases/prototype.html` → `vps-app-databases` (em andamento, outra sessão).

## Visual identity

`identity: .aioson/context/identity.md` (project). Vale só para o rótulo novo na lista de deploys do
painel, que segue a pele ativa e os componentes que a lista já usa. As telas do Play seguem a
identidade do Play.

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-vgv-01 | Nada vai ao ar sem um clique: só `POST /github/apps/{id}/deploy`, `POST /github/publications` (primeiro deploy), `POST /apps/{id}/github` (primeiro deploy) e o botão Deploy do painel publicam um app `github`. Nenhum temporizador, aviso do GitHub ou leitura do ramo publica | invariant | CAP-vgv-deploy | §9, "Nada sobe sem um clique" |
| RULE-vgv-02 | A VPS nunca recebe token do GitHub pelo túnel. Ela lê o repositório com a chave de leitura dela, uma por repositório (dono/nome, sem diferenciar maiúsculas), ou sem chave quando ele é público | invariant | CAP-vgv-setup, CAP-vgv-deploy | §9, regras gerais; §9.3 |
| RULE-vgv-03 | A configuração da publicação mora na VPS; o Play só a lê e a edita pelo túnel | rule | CAP-vgv-setup, CAP-vgv-manage | §9, regras gerais |
| RULE-vgv-04 | Uma publicação do GitHub por `project_key`; uma segunda é recusada sem gravar nada | rule | CAP-vgv-setup, CAP-vgv-migrate | §9.3 |
| RULE-vgv-05 | Um deploy que falha em qualquer etapa deixa no ar a versão anterior; só as mudanças de banco já aplicadas ficam (`database_applied: true`). No primeiro deploy, nada vai ao ar | invariant | CAP-vgv-deploy, CAP-vgv-history | §9.5 |
| RULE-vgv-06 | Um deploy de cada vez por VPS: um deploy em andamento (Play ou painel) recusa outro com `deploy_in_progress`; outra tarefa da VPS recusa com `operation_busy` | rule | CAP-vgv-deploy | §9.5 |
| RULE-vgv-07 | Valores de variáveis, a chave privada de leitura e qualquer token do GitHub nunca aparecem em registro, resposta da API ou relato; um valor só sai por `GET /github/apps/{id}/env/{name}`, e nunca o de uma variável `vps_managed` | invariant | feature-wide | §9.4, §9.11 |
| RULE-vgv-08 | A cópia deste computador com `test_app: true` só vai para o app de teste da `project_key`, nunca para o app do GitHub | invariant | CAP-vgv-test-app | §9.6 |
| RULE-vgv-09 | O app de teste tem nome, endereço, banco e variáveis próprios, não herda valores do app do GitHub e não sai junto quando a publicação do GitHub é tirada | rule | CAP-vgv-test-app | §9.6 |
| RULE-vgv-10 | Tudo é aditivo e o `schema` continua `1`: nenhuma rota dos §4 e §8 muda de forma; um corpo sem os campos novos se comporta como hoje | invariant | feature-wide | §9, abertura; pedido do dono |
| RULE-vgv-11 | Entradas fora das regras do §9 (id do app, nome de variável `^[A-Z_][A-Z0-9_]*$`, commit hexadecimal de 7 a 40, dono e nome do GitHub, ramo do Git) respondem `400` e nada roda | invariant | feature-wide | §9, "Valores conferidos" |
| RULE-vgv-12 | `health` só traz números inteiros, dias fechados do mais antigo ao mais novo, no máximo 7, e minutos seguidos acima de 90% contados fora das janelas de deploy, publicação e atualização | rule | CAP-vgv-health | §9.8 |
| RULE-vgv-13 | Uma variável `build` (`VITE_*`, `NEXT_PUBLIC_*`) vale no próximo deploy; uma `runtime` vale depois de reiniciar o app. Salvar uma variável não reinicia nem publica nada | rule | CAP-vgv-manage | §9.4; RULE-vgv-01 |
| RULE-vgv-14 | A chave de leitura de um repositório continua na VPS quando a publicação é tirada, para que uma publicação nova do mesmo repositório não peça outro cadastro no GitHub | rule | CAP-vgv-setup | §9.3 ("pedir de novo devolve a mesma chave") |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-vgv-01 | O repositório é público | `POST /github/access` responde `public: true` e `readable: true` sem chave; o deploy lê sem chave | AC-vgv-07 |
| BR-vgv-02 | A VPS não lê o repositório (chave não cadastrada, repositório privado sem chave, renomeado ou apagado) | `POST /github/access` responde `readable: false`; `POST /github/publications` recusa com `repo_unreadable` e não grava nada; num deploy, falha em `fetch` e a versão anterior fica | AC-vgv-07, AC-vgv-08, AC-vgv-19 |
| BR-vgv-03 | O ramo pedido não existe | `branch_exists: false` com o `default_branch`; a publicação recusa com `branch_missing`; um `PATCH` para esse ramo também recusa | AC-vgv-07, AC-vgv-08, AC-vgv-12 |
| BR-vgv-04 | O primeiro deploy falha | A publicação fica gravada, o app não vai ao ar e `last_deploy` mostra a etapa | AC-vgv-10 |
| BR-vgv-05 | O "No ar" mudou desde que o Play abriu a escolha | `live_changed`, e nada é publicado | AC-vgv-16 |
| BR-vgv-06 | Já há um deploy em andamento (Play ou painel) | `deploy_in_progress` | AC-vgv-17 |
| BR-vgv-07 | A VPS está atualizando o Play Online ou recebendo uma publicação "Do Play" | `operation_busy` | AC-vgv-17 |
| BR-vgv-08 | O commit não existe mais no repositório | `commit_missing`, antes de construir | AC-vgv-18 |
| BR-vgv-09 | O commit declara uma variável sem valor no app | `env_missing`, antes de construir | AC-vgv-18 |
| BR-vgv-10 | A falha vem depois da etapa `database` | A versão anterior fica e o histórico mostra `database_applied: true` | AC-vgv-20 |
| BR-vgv-11 | O app novo não responde na etapa `verify` | O deploy falha em `verify` e a versão anterior volta a atender | AC-vgv-20 |
| BR-vgv-12 | O Play pede uma variável `vps_managed` (ver ou trocar) | `env_hidden`, e nada muda | AC-vgv-13, AC-vgv-14 |
| BR-vgv-13 | `test_app: true` antes de o app de teste existir | A conferência responde `app_id: null`, `first_publication: true` e os itens `env` como `missing`; `POST /publish` recusa com `app_not_found` | AC-vgv-28 |
| BR-vgv-14 | A publicação do GitHub é tirada (`DELETE /apps/{id}`) | O app de teste e a chave de leitura ficam | AC-vgv-30, AC-vgv-09 |
| BR-vgv-15 | A passagem de "Do Play" para GitHub falha | O app continua no ar com a cópia anterior e `origin: play` | AC-vgv-32 |
| BR-vgv-16 | A VPS mediu menos de 7 dias, ou não sabe o uso por app | `days_measured` diz quantos dias, `days` traz só os fechados e `apps` vem vazio | AC-vgv-34, AC-vgv-36 |
| BR-vgv-17 | Um app `github` foi instalado pelo canal Repositório do painel (sem `project_key`) | Aparece em `GET /apps` com `project_key: null`; o painel continua a publicar com a credencial que ele já usa | AC-vgv-04 |
| BR-vgv-18 | O Play é antigo e não manda nenhum campo novo | Todas as rotas de antes respondem como hoje | AC-vgv-40 |
| BR-vgv-19 | O core reinicia durante um deploy | O deploy fica `failed`, a trava é liberada e a versão anterior fica no ar | AC-vgv-43 |
| BR-vgv-20 | Uma rota `/github/apps/{id}` recebe um app que não é `github` | `app_not_found`, e nada roda | AC-vgv-44 |
| BR-vgv-21 | O nome do app ou o endereço pedido já é de outro app, ou o endereço é inválido | `app_name_conflict`, `host_in_use` ou `host_invalid`, sem gravar nada | AC-vgv-08, AC-vgv-27 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-vgv-01 | CAP-vgv-capabilities | `GET /status` traz `capabilities` com `github_publish` e `health_metrics`, e os campos de hoje continuam iguais | teste focado da rota na VPS da bancada + roteiro `ways` do Play |
| AC-vgv-02 | CAP-vgv-capabilities | O tipo compartilhado da situação aceita `capabilities` e `health` como opcionais; um leitor sem eles continua válido | teste focado do esquema em `packages/shared` |
| AC-vgv-03 | CAP-vgv-origin | Cada linha de `GET /apps` traz `origin`, `repo`, `branch`, `live_commit`, `test_of`, `last_deploy` e `deploying`, com `null` onde não se aplica (app `play` e `marketplace`: `repo`, `branch`, `live_commit`, `last_deploy` e `deploying` nulos) | teste focado da lista na VPS da bancada |
| AC-vgv-04 | CAP-vgv-origin | Um app `github` publicado pelo Play mostra a `project_key` e o `project_label`; um app instalado pelo canal Repositório do painel mostra `origin: github` e `project_key: null` | teste focado com os dois tipos de app |
| AC-vgv-05 | CAP-vgv-setup | `POST /github/keys` gera uma chave ed25519 na VPS e devolve só a pública e o título; pedir de novo para o mesmo repositório, com maiúsculas diferentes, devolve a mesma chave com `created: false`; a chave privada nunca sai da VPS (RULE-vgv-02) | teste focado na VPS da bancada |
| AC-vgv-06 | CAP-vgv-setup | Repositórios diferentes ganham chaves diferentes, e a chave do servidor da tela Configurações do painel não muda | teste focado |
| AC-vgv-07 | CAP-vgv-setup | `POST /github/access` lê o repositório com a chave da VPS ou sem chave quando ele é público, e responde `readable`, `public`, `branch_exists` e `default_branch` de verdade, para um repositório público, um privado com a chave cadastrada, um privado sem chave e um ramo que não existe (RULE-vgv-02) | teste focado contra repositórios de teste reais no GitHub, na VPS da bancada |
| AC-vgv-08 | CAP-vgv-setup | `POST /github/publications` com um repositório que a VPS não lê responde `repo_unreadable`; com um ramo que não existe, `branch_missing`; nos dois casos nenhum app, publicação ou variável é gravado; uma segunda publicação para a mesma `project_key` é recusada sem gravar nada; um `app_name` já usado recebe `app_name_conflict`, um `host` inválido `host_invalid` e um `host` de outro app `host_in_use`, também sem gravar nada (RULE-vgv-04) | teste focado |
| AC-vgv-09 | CAP-vgv-setup | Uma publicação válida grava a configuração e devolve `{app_id, operation_id}`; a operação roda o primeiro deploy da cabeça do ramo com `by: play`, e o app fica no ar com o endereço pedido (ou sem endereço, com `host: null`); depois de `DELETE /apps/{id}`, `POST /github/keys` do mesmo repositório devolve a mesma chave (RULE-vgv-14) | teste focado + roteiro `setup-first-deploy` do Play |
| AC-vgv-10 | CAP-vgv-setup | Quando o primeiro deploy falha, a configuração continua em `GET /github/apps/{id}`, nada responde no endereço e `last_deploy` mostra `result: failed` com `failed_step` (RULE-vgv-05) | teste focado com um commit que não constrói |
| AC-vgv-11 | CAP-vgv-manage | `GET /github/apps/{id}` devolve a publicação com `env: [{name, state, phase, source}]`, sem nenhum valor; `state` é `set`, `missing` ou `vps_managed`, e `phase` é `build` para `VITE_*` e `NEXT_PUBLIC_*` e `runtime` para as demais | teste focado com um valor-canário que não pode aparecer no corpo |
| AC-vgv-12 | CAP-vgv-manage | `PATCH /github/apps/{id}` grava ramo, variáveis e endereço e devolve o mesmo corpo do `GET`; trocar para um ramo que a VPS não lê ou que não existe recusa com `repo_unreadable` ou `branch_missing` e não grava nada; salvar não reinicia nem publica o app (RULE-vgv-03, RULE-vgv-13) | teste focado |
| AC-vgv-13 | CAP-vgv-manage | `GET /github/apps/{id}/env/{name}` devolve `{name, value}` de uma variável posta pela pessoa e `env_hidden` para uma variável que a VPS cria (senha do banco, Redis, segredo do Auth) (RULE-vgv-07) | teste focado |
| AC-vgv-14 | CAP-vgv-manage | Um `PATCH` que tenta pôr valor numa variável `vps_managed` é recusado com `env_hidden` e nada muda | teste focado |
| AC-vgv-15 | CAP-vgv-deploy | `POST /github/apps/{id}/deploy` com um commit do ramo responde `{operation_id, deploy_id}`; `GET /operations/{id}` mostra as etapas `fetch`, `build`, `database`, `env`, `start` e `verify` que aquele deploy roda, com os nomes "Buscar o código", "Construir", "Aplicar as mudanças do banco", "Variáveis", "Iniciar" e "Conferir"; ao terminar, `live_commit` é o commit pedido e o site responde com ele | teste focado na VPS da bancada + roteiro `deploy-commit` do Play |
| AC-vgv-16 | CAP-vgv-deploy | Com um `expected_live` diferente do commit no ar, o deploy é recusado com `live_changed` e nada é publicado | teste focado |
| AC-vgv-17 | CAP-vgv-deploy | Com um deploy em andamento (pelo Play ou pelo botão do painel), outro pedido de deploy recebe `deploy_in_progress`; durante uma atualização do Play Online ou uma publicação "Do Play", recebe `operation_busy` (RULE-vgv-06) | teste focado com os dois casos + roteiro `deploy-resilience` do Play |
| AC-vgv-18 | CAP-vgv-deploy | Um commit que não existe no repositório recebe `commit_missing`; um commit que declara uma variável sem valor no app recebe `env_missing`, antes de qualquer construção | teste focado |
| AC-vgv-19 | CAP-vgv-deploy | Quando a VPS não lê mais o repositório, o deploy falha em `fetch` com `repo_unreadable` e a versão anterior continua respondendo | teste focado com a chave descadastrada do repositório de teste |
| AC-vgv-20 | CAP-vgv-deploy | Uma falha em `build`, `start` ou `verify` deixa o site respondendo no commit anterior; uma falha depois de `database` registra `database_applied: true`; um app que não responde em `verify` faz o deploy falhar (RULE-vgv-05) | teste focado com commits feitos para falhar em cada etapa |
| AC-vgv-21 | CAP-vgv-deploy | Um commit enviado ao ramo publicado não muda `live_commit` sem um pedido de deploy, nem depois de mais de uma hora (RULE-vgv-01) | inspection na bancada: push durante o roteiro `deploy-commit` e `GET /apps` antes e depois |
| AC-vgv-22 | CAP-vgv-deploy | O botão Deploy do painel publica a cabeça do ramo pelo mesmo caminho; num app publicado pelo Play, ele lê o repositório com a chave de leitura daquele repositório, sem token do GitHub conectado ao painel; o Play vê `deploying` com `by: panel` e `operation_id`, e o deploy segue a mesma trava e as mesmas etapas | teste focado do procedimento do painel + smoke visual no painel da bancada |
| AC-vgv-23 | CAP-vgv-history | `GET /github/apps/{id}/deploys?limit=` devolve os deploys do Play e do painel, do mais novo para o mais antigo, com `commit`, `title`, `author`, `actor`, `by`, `at`, `result` (`running`, `succeeded`, `failed`), `failed_step`, `kept_commit`, `database_applied` e `rollback` | teste focado + roteiro `history-rollback` do Play |
| AC-vgv-24 | CAP-vgv-history | `GET /github/apps/{id}/deploys/{deploy_id}/log` devolve as linhas do deploy sem nenhum valor de variável, chave privada ou token, mesmo quando a construção imprime um valor-canário | teste focado com um app que imprime o canário na construção |
| AC-vgv-25 | CAP-vgv-history | Um deploy com `rollback: true` publica um commit anterior, aparece no histórico com `rollback: true` e não desfaz mudanças de banco | teste focado |
| AC-vgv-26 | CAP-vgv-history | A lista de deploys do painel mostra também os deploys feitos pelo Play, com um rótulo "pelo Play" / "from the Play" | smoke visual no painel da bancada, nas peles Aioson em tinta e porcelana |
| AC-vgv-27 | CAP-vgv-test-app | `POST /github/apps/{id}/test-app` cria um app com nome, endereço, banco e variáveis próprios, `test_of` apontando o app do GitHub, e só com os valores enviados no pedido; em `GET /apps`, a linha dele tem `origin: play`, `test_of` com o `id` do app do GitHub e a mesma `project_key` da publicação; `app_name_conflict`, `host_invalid` e `host_in_use` valem como em AC-vgv-08 (RULE-vgv-09) | teste focado + roteiro `test-and-migrate` do Play |
| AC-vgv-28 | CAP-vgv-test-app | `POST /publish/precheck` com `test_app: true` responde sobre o app de teste; antes de ele existir, responde `app_id: null`, `first_publication: true` e os itens `env` como `missing`; o `GET /publish/precheck?project_key=…&test_app=true` responde sobre o app de teste | teste focado |
| AC-vgv-29 | CAP-vgv-test-app | `POST /publish` com `test_app: true` publica no app de teste e o app do GitHub continua no mesmo commit; sem `test_app`, o corpo e o `meta` se comportam como no §4 (RULE-vgv-08) | teste focado na VPS da bancada |
| AC-vgv-30 | CAP-vgv-test-app | Tirar o app do GitHub (`DELETE /apps/{id}`) mantém o app de teste no ar; depois disso, `GET /github/apps/{id}` responde `app_not_found` e a linha do app de teste continua com `test_of` apontando o `id` removido (RULE-vgv-09) | teste focado |
| AC-vgv-31 | CAP-vgv-migrate | `POST /apps/{id}/github` num app `play` faz o primeiro deploy da cabeça do ramo; com sucesso, o app passa a `origin: github` com o mesmo banco (com os dados), o mesmo endereço e as mesmas variáveis | teste focado + roteiro `test-and-migrate` do Play |
| AC-vgv-32 | CAP-vgv-migrate | Quando a passagem falha, o app continua no ar com a cópia anterior e `origin: play` | teste focado com um commit que não constrói |
| AC-vgv-33 | CAP-vgv-health | `GET /status` traz `health` com `days_measured`, `cpu` (`now_pct`, `days` com `avg_pct` e `peak_pct`, `minutes_over_90`), `memory` (`available_mb`, `minutes_over_90`, `days` com `avg_mb`), `disk.days` com `used_mb`, `traffic` (`today_mb`, `days` com `mb`) e `apps` com `cpu_pct` e `memory_mb` por app, só com números inteiros | teste focado do bloco + roteiro `health` do Play |
| AC-vgv-34 | CAP-vgv-health | `days` traz só dias fechados, do mais antigo ao mais novo, no máximo 7; com menos dias medidos, `days_measured` diz quantos (RULE-vgv-12) | teste focado com histórico de dias fabricado |
| AC-vgv-35 | CAP-vgv-health | `minutes_over_90` conta os minutos seguidos acima de 90% até agora e não conta os minutos dentro de um deploy, publicação ou atualização (RULE-vgv-12) | teste focado com amostras fabricadas dentro e fora de uma janela + prova na bancada com carga |
| AC-vgv-36 | CAP-vgv-health | O tráfego medido é o da VPS (não só o do contêiner do Play Online) e `apps` traz o uso de cada app pelo `id`, ou vem vazio quando a VPS não sabe | prova na bancada, comparando com o que o host mostra |
| AC-vgv-37 | CAP-vgv-catalog | Abrir o painel pelo túnel direto em `/install` mostra o Catálogo da Loja | smoke na bancada pelo roteiro `ways` do Play |
| AC-vgv-38 | CAP-vgv-contract | Os códigos `repo_unreadable`, `branch_missing`, `deploy_in_progress`, `live_changed`, `commit_missing`, `env_missing` e `env_hidden` existem no tipo de erro compartilhado e saem nas respostas da API do túnel com o status `4xx` | teste focado do esquema e das rotas |
| AC-vgv-39 | CAP-vgv-contract | Um valor-canário de variável, a chave privada de leitura e um token do GitHub não aparecem no registro do core, no registro do proxy, no registro do deploy, nas respostas da API (fora de `GET /github/apps/{id}/env/{name}`) nem no `detail` de um erro (RULE-vgv-07) | teste focado com canários + busca nos registros da bancada depois dos roteiros |
| AC-vgv-40 | CAP-vgv-contract | Toda resposta nova traz `x-play-contract-schema: 1`; as rotas dos §4 e §8, chamadas sem campo novo, respondem como antes (RULE-vgv-10) | testes das rotas de hoje continuam passando + teste focado do cabeçalho |
| AC-vgv-41 | CAP-vgv-contract | Um id de app, nome de variável, commit, dono, nome de repositório ou ramo fora das regras recebe `400` e nada roda (nenhum clone, chave, gravação ou deploy) (RULE-vgv-11) | teste focado com uma lista de entradas inválidas |
| AC-vgv-43 | CAP-vgv-deploy | Quando o core reinicia no meio de um deploy, o deploy fica `failed` com a etapa em que parou, `deploying` volta a `null`, a trava é liberada e a versão anterior continua no ar (RULE-vgv-05) | teste focado da recuperação de operações órfãs + inspection na bancada com reinício do contêiner do core |
| AC-vgv-44 | CAP-vgv-manage | As rotas `/github/apps/{id}` (ler, editar, variáveis, deploy, histórico, registro e app de teste) com o `id` de um app que não é `github`, ou de um app de teste, respondem `app_not_found` e nada roda | teste focado |
| AC-vgv-42 | CAP-vgv-contract | Na bancada do WSL, com este Play Online instalado e o Play de dev compilado ligado a ele, os roteiros do Play em `C:\dev\aioson-play\.aioson\qa\walkthroughs\vps-github-deploy\` passam | walkthrough (inspection) dos roteiros do Play na bancada |

## Dependencies

- **`vps-app-databases`** (em andamento em outra sessão) mexe em `play-desktop.ts`,
  `metrics-history.ts` e `packages/shared`. Esta feature só começa a ser implementada depois que ela
  fechar. O PRD e o plano podem ser feitos agora.
- **Play desktop `vps-github-deploy`** (fases 1 a 8 prontas). A Fase 9 do Play roda os roteiros contra
  esta VPS. Hoje só `ways.json` está escrito; os outros roteiros citados nos ACs
  (`setup-first-deploy`, `deploy-commit`, `history-rollback`, `manage`, `deploy-resilience`,
  `test-and-migrate`, `health`) vêm da Fase 9 do Play.
- **Repositórios de teste no GitHub** para a bancada: um público, um privado com a chave cadastrada e
  commits feitos para falhar em cada etapa.
- **Testes de cada fase usam a VPS real da bancada**, não um transporte simulado.

## Open questions

Nenhuma pergunta bloqueia este PRD. As de contrato são acertadas nos dois repositórios antes do
código que depende delas, nunca só deste lado.

1. **[contrato, não bloqueante] O que é `actor` no histórico de um deploy do Play.** O Play manda
   `actor: "play"` no pedido, e os testes dele esperam um nome de pessoa no histórico ("Ana Ribeiro").
   Proposta: num deploy `by: play`, `actor` é o nome da conta dona da VPS; num `by: panel`, o nome de
   quem entrou no painel. Acertar no §9.5.
2. **[contrato, não bloqueante] `env_hidden` também no `PATCH`.** O §9.4 cita `env_hidden` só no
   `GET` do valor. Este PRD recusa com o mesmo código a escrita numa variável `vps_managed`
   (AC-vgv-14). Acertar no §9.4.
3. **[contrato, não bloqueante] Códigos que o §9 não nomeia.** Para uma entrada fora das regras, o §9 pede `400`, mas não
   diz o código. O padrão de hoje do túnel é `host_invalid` ou `project_key_invalid` quando há um
   código próprio, e `unknown` nos demais casos. Para uma rota `/github/apps/{id}` com um app que não
   é do GitHub, este PRD usa `app_not_found` (AC-vgv-44). Acertar os dois no §9.
4. **[testable] Construir a cada deploy numa VPS de 1 GB.** Este ponto vem da pergunta 1 do PRD do
   Play. A prova é desta feature, na bancada.
5. **[testable] Medir sem pesar e medir o tráfego da VPS.** De dentro do contêiner, o processador e a
   memória do host podem ser lidos, mas o tráfego é o do contêiner. Por isso AC-vgv-36 exige o tráfego
   da VPS inteira. O @planner escolhe como medir, e a calibração é feita na bancada.
6. **[decision-required, não bloqueante, @planner] Ligar o app de teste à `project_key`.** Hoje a
   `project_key` é única por app. A forma de ligar o app de teste à publicação, com RULE-vgv-08 e
   AC-vgv-28, é escolha do plano.
7. **[decision-required, não bloqueante, @planner] Conferir a identidade do github.com.** Hoje o clone por SSH aceita a primeira chave de host que aparece (`StrictHostKeyChecking=accept-new` em `apps/core/src/lifecycle/runners/git-source-provider.ts`). Como a VPS vai buscar e construir código com a chave de leitura dela, o @planner decide se fixa as chaves publicadas do GitHub. Se fixar, uma chave diferente faz o deploy falhar em `fetch` com `repo_unreadable`.
