---
feature: vps-github-deploy-vps
status: approved
plan_contract: 2
source_briefing: none
sheldon_review: required
prototype: null
prototype_status: none
prototype_feature: null
runtime_contract: required
execution: single
source_prd: .aioson/context/prd-vps-github-deploy-vps.md
source_prd_sha256: f14849fe475f7fda33600adf9e51470bf2e123af8f32ddaaca4a08fc10f6f804
---

# Implementation Plan — vps-github-deploy-vps

## Objective

O Play desktop, pelo túnel da VPS da bancada, configura uma publicação do GitHub. Ele põe no ar o
commit que a pessoa escolhe, volta versões, manda a cópia deste computador para um app de teste,
passa um app "Do Play" a publicar do GitHub e lê a saúde da VPS. Tudo isso na forma do §9 do
contrato, e os roteiros do Play passam contra esta VPS.

## Repository evidence

- **Production entry point.** A API do túnel (`apps/core/src/play-api/server.ts`, Fastify em
  `127.0.0.1:3004`, prefixo `/api/play-desktop/v1`, contêiner `aioson-play-api`) confere o Bearer e
  chama o core pelo tRPC `playDesktop.*` (`apps/core/src/play-api/core-client.ts:33`). O router
  `apps/core/src/api/routers/play-desktop.ts` devolve `{ok, data}` ou `{ok:false, code, status}` pelo
  `guard` (`:102-124`). O botão Deploy do painel entra por `deploy.trigger`
  (`apps/core/src/api/routers/deploy.ts:76-93`). O instalador `scripts/vps/install-docker-engine.sh`
  sobe o core com `--network host` (`:597`, `:670`).
- **Padrões a reaproveitar:**
  - Rotas finas por arquivo em `apps/core/src/play-api/routes/` (`apps.ts`, `publish.ts`).
  - Operações com etapas, trava única e recuperação de órfãs em
    `apps/core/src/operations/operation-store.ts` (`recoverOrphans` em `:231`). Os nomes das etapas
    em pt-BR seguem `STEP_NAMES` de `apps/core/src/play-channel/publish.ts:112`.
  - Pipeline de deploy com construção da imagem, migração, troca e restauração em
    `apps/core/src/lifecycle/deploy.ts`.
  - Registro, banco, `.env` e início de um app do repositório em
    `apps/core/src/lifecycle/repository-install.ts` (`register` `:244`, `provisionDatabase` `:287`,
    `start` `:299`).
  - Geração de chave ed25519 com `ssh-keygen` em `apps/core/src/ssh/key-manager.ts:59-88`.
  - Variáveis no `.env` do app, lidas e escritas por `apps/core/src/lifecycle/runners/env-reader.ts`
    e `apps/core/src/lifecycle/runners/env-writer.ts`. As chaves da plataforma ficam em
    `PLATFORM_KEYS` (`apps/core/src/play-channel/needs.ts:83-99`).
  - Redação de segredos em `apps/core/src/play-api/errors.ts:32-42`.
  - Histórico de disco e memória em `apps/core/src/maintenance/metrics-history.ts` e
    `docker stats` em `apps/core/src/maintenance/resource-snapshot.ts`.
  - Docker falso dos testes em `apps/core/tests/docker/fake-docker.ts`.
  - Bancada Plain OS em `scripts/testing/vps-bridge-bench.mjs` (cenários `build`, `migrate`,
    `install`, `publish`). A bancada irmã `scripts/testing/vps-databases-bench.mjs` é o modelo de
    cenários por fase.
- **Test runner:** `npm test` (detect:test-runner), que é vitest por pacote. Comandos focados:
  `pnpm --filter ./apps/core exec vitest run <arquivos>`,
  `pnpm --filter ./apps/panel exec vitest run <arquivos>` e
  `pnpm --filter ./packages/shared exec vitest run <arquivos>`.
- **Bancada de runtime:**
  - `node scripts/testing/vps-bridge-bench.mjs --scenario=install` deixa a VPS Docker na bancada
    Plain OS. Os cenários de `scripts/testing/vps-github-bench.mjs` chamam a API do túnel por
    `ssh -L` com o Bearer da instalação, como o Play.
  - O painel é servido por `next start` no contêiner, em `http://vps1.localhost:13003`.
  - Os testes de cada fase rodam contra essa VPS, nunca contra um transporte simulado. Os testes
    vitest ficam como regressão local.
- **Fatos que decidem as perguntas abertas do PRD:**
  - **Pergunta 5 (tráfego).** O core roda com `--network host`, então `/proc/net/dev` dentro dele é
    o do host. Conta-se a interface da rota padrão (`/proc/net/route`), sem `docker0` nem `veth*`.
  - **Pergunta 6 (app de teste).** A `project_key` continua única (`schema.prisma:498`) e fica só
    no app do GitHub. O app de teste ganha a coluna `test_of` com o `id` (slug) do app do GitHub. A
    linha dele em `GET /apps` mostra a `project_key` herdada da publicação. Como o `test_of` guarda
    o slug, e não uma chave estrangeira, ele continua apontando o `id` removido (AC-vgv-30).
  - **Pergunta 7 (identidade do github.com).** As chaves de host publicadas pelo GitHub ficam
    fixadas em `apps/core/src/github/known-hosts.ts`, com `StrictHostKeyChecking=yes`. Uma chave
    diferente faz o deploy falhar em `fetch` com `repo_unreadable`.
  - **Imagem.** `docker/release/Dockerfile:122-125` não instala `openssh-client`: sem ele não há
    `ssh-keygen` nem `git` por SSH no core. A Fase 1 acrescenta o pacote.
  - **Perguntas 1 a 3 (contrato).** São escritas no §9 deste repositório como "Mudanças de 03/12"
    na fase que as usa. O dono leva o mesmo texto ao `aioson-play`, como na feature
    `vps-app-databases`, e as duas cópias do contrato ficam com o mesmo `sha256`.
- **Coordenação.** A `vps-app-databases`, em andamento em outra sessão, mexe em `play-desktop.ts`,
  `metrics-history.ts`, `packages/shared` e `apps/panel/i18n/messages/*.json`. Esta feature só
  começa depois que ela fechar. A migração desta feature é a `0038`, a seguinte à `0037` dela.
- **Dados da bancada no GitHub.**
  - O dono escolhe os repositórios de teste no início da Fase 1: um público e um privado, cada um
    com um app do Play e ramos ou commits feitos para falhar em cada etapa.
  - Criar os repositórios e cadastrar a chave de leitura são ações externas. Por isso a bancada usa
    o `gh` local do dono (`gh repo deploy-key add`), e o token dele nunca vai para a VPS.

## Engineering Controls

| Concern | Evidence / trigger | Planned control | Verification | Recovery |
|---|---|---|---|---|
| compatibility (RULE-vgv-10) | O Play lê `GET /status`, `GET /apps` e o `meta` de `POST /publish` como no §4 e no §8 (`packages/shared/src/play-contract/schemas.ts:202-211`); `publishMetaSchema` descarta campo desconhecido (`play-desktop.ts:147-152`) | Todo campo novo é opcional no esquema compartilhado; `capabilities` só ganha `github_publish` na Fase 6, quando as rotas de 9.3 a 9.7 estão todas no ar; sem `test_app`, o caminho de hoje não muda | Fases 1 e 6: `packages/shared/tests/play-contract/schemas.test.ts` lê as respostas antigas; os testes de `apps/core/tests/play-api` de hoje continuam passando | Reverter o acréscimo; nada muda nos dados |
| dados e migração | `DeployLog` não tem autor, quem pediu, commit mantido, banco aplicado nem volta de versão (`schema.prisma:1162-1179`); `App` não tem `test_of`; não há onde guardar a chave pública por repositório; três árvores de migração (`migrations`, `migrations-mysql`, `migrations-postgresql`) | Uma migração `0038_vps_github_deploy` só aditiva, igual nas três árvores e em `schema.postgresql.prisma`: `apps.test_of`; em `deploy_logs`, `requested_by`, `actor`, `commit_author`, `commit_at`, `kept_commit`, `database_applied`, `rollback` e `operation_id`, todas nulas ou com valor padrão; tabela `github_read_keys` (repositório em minúsculas único, chave pública, impressão digital, data) | Fase 1: `apps/core/tests/migrations/vps-github-deploy-vps-migrations-contract.test.ts` e `node scripts/testing/vps-bridge-bench.mjs --scenario=migrate` | Reversão manual escrita no cabeçalho da migração |
| segredos (RULE-vgv-07) | `redact` cobre URL com senha, Bearer e `*_KEY=` (`errors.ts:32-42`), mas não valores de variáveis nem tokens do GitHub; a construção imprime o que o app imprime | Chave privada de leitura em `{stateDir}/github-keys/<hash>/id_ed25519` com modo 0600, nunca em resposta, banco ou registro; o registro de cada deploy passa pelos valores do `.env` do app, pela chave privada e pelos padrões `gh[pousr]_…` e `github_pat_…` antes de ser gravado; o valor de uma variável só sai pela rota do nome | Fases 1, 2 e 3: canários em `apps/core/tests/play-api/secrets-redaction.test.ts` e `apps/core/tests/github/deploy-history.test.ts`; Fase 6: `vps-github-bench.mjs --scenario=secrets` procura os canários no `journald` do core, do proxy e da `aioson-play-api` e nos registros de deploy | Apagar a chave de leitura no GitHub; trocar o valor da variável |
| identidade do host e imagem | `git-source-provider.ts` usa `StrictHostKeyChecking=accept-new`; a imagem de runtime não tem `openssh-client` (`docker/release/Dockerfile:122-125`) | `openssh-client` na imagem; `known_hosts` próprio com as chaves publicadas do GitHub e `StrictHostKeyChecking=yes`; clone por `git@github.com:<dono>/<nome>.git` com `IdentitiesOnly=yes` e a chave daquele repositório | Fase 1: `apps/core/tests/lifecycle/git-source-provider.test.ts` (argumentos), `vps-bridge-bench.mjs --scenario=build` e `vps-github-bench.mjs --scenario=setup` lendo o repositório privado | Publicar uma imagem com as chaves novas do GitHub |
| concorrência e trava (RULE-vgv-06) | O deploy do painel ocupa a trava como `app_update` (`services.ts:677`) e roda sem operação; `OperationKind` não tem `deploy` (`operation-store.ts:20`) | Tipo `deploy` na trava; um pedido de deploy com outro `deploy` em andamento recebe `deploy_in_progress`, e com outra tarefa `operation_busy`; `expected_live` é conferido depois de tomar a trava; o painel e o Play passam pelo mesmo executor | Fase 2: `apps/core/tests/github/deploy-runner.test.ts` com os dois casos; `vps-github-bench.mjs --scenario=deploy` com um deploy do painel e outro do Play ao mesmo tempo | `recoverOrphans` libera a trava; o executor fecha como `failed` todo `deploy_logs` `running` cuja operação não roda mais |
| falha e volta (RULE-vgv-05) | A migração roda antes da troca (`deploy.ts`, etapa `prisma_migrate`); a falha restaura a imagem anterior (`:404-418`); o canal Repositório não reprova app que não responde (`:287`) | Etapas `fetch`, `build`, `database`, `env`, `start` e `verify`; `database_applied` fica verdadeiro assim que a etapa `database` aplica algo; o executor pede ao pipeline para reprovar o app que não responde em `verify`; a troca só fica depois de `verify` | Fase 2: `apps/core/tests/lifecycle/deploy.test.ts` e `vps-github-bench.mjs --scenario=deploy` com commits que falham em cada etapa, conferindo com `curl` que o site responde no commit anterior | A imagem anterior volta pela `stageReplacement`; o banco não volta (avisado no histórico) |
| validação (RULE-vgv-11) | O §9 fixa o formato de id, nome de variável, commit, dono, nome e ramo; `GIT_BRANCH` já existe em `repository-install.ts:39` | Esquemas zod no `packages/shared` aplicados na rota do túnel e de novo no core, antes de qualquer clone, chave, gravação ou deploy; resposta `400` com `unknown` (ou `host_invalid` e `project_key_invalid`, quando couber) | Fases 1 a 4: lista de entradas inválidas em `apps/core/tests/play-api/github.test.ts`, que confere que o core não foi chamado | Nenhuma: nada roda |
| desempenho numa VPS de 1 GB | Pergunta 4 do PRD (construir a cada deploy) e pergunta 5 (medir sem pesar); `docker stats --no-stream` custa segundos | Amostra de `/proc` a cada minuto em memória, com o arquivo da saúde gravado a cada 5 minutos e no fechamento do dia; `docker stats` a cada 5 minutos, servido da última leitura; o deploy usa a construção que já existe | Fase 2: `vps-github-bench.mjs --scenario=deploy` registra o pico de memória da construção na VPS de 1 GB; Fase 5: `--scenario=health` mede CPU e memória do core por 30 minutos, com e sem o amostrador | Desligar o amostrador (variável de ambiente) sem perder `GET /status` |
| localização | Nomes das etapas em pt-BR na operação (`STEP_NAMES`); o rótulo do painel é texto novo | Nomes das etapas: "Buscar o código", "Construir", "Aplicar as mudanças do banco", "Variáveis", "Iniciar" e "Conferir"; rótulo "pelo Play" e "from the Play" em `deploy` do pt-BR e do en | Fase 2: `apps/panel/tests/lib/deploy-section-channel.test.ts` confere a paridade das duas línguas | Nenhuma |

## Implementation Delta

| CAP | Action | Existing evidence | Exact paths | Required change |
|---|---|---|---|---|
| CAP-vgv-setup | create | `apps/core/src/ssh/key-manager.ts:59-88` gera uma chave só, do servidor, em `SshKeyPair` com id fixo 1 | apps/core/src/github/read-keys.ts, apps/core/tests/github/read-keys.test.ts | Uma chave ed25519 por repositório (dono/nome em minúsculas), gerada com `ssh-keygen` em `{stateDir}/github-keys/<hash>/`, chave pública e impressão digital em `github_read_keys`; pedir de novo devolve a mesma com `created: false`; a chave fica quando a publicação sai (RULE-vgv-14) |
| CAP-vgv-setup | create | `apps/core/src/lifecycle/runners/git-source-provider.ts:105-114` aceita a primeira chave de host | apps/core/src/github/known-hosts.ts | Chaves de host publicadas do GitHub e o caminho do `known_hosts` que o `git` usa |
| CAP-vgv-setup | create | `git-source-provider.ts` só clona e puxa; nada confere acesso sem clonar | apps/core/src/github/repo-access.ts, apps/core/tests/github/repo-access.test.ts | `git ls-remote` sem chave (público) e com a chave do repositório: `readable`, `public`, `branch_exists` e `default_branch` (`--symref HEAD`) |
| CAP-vgv-setup | create | `repository-install.ts:98-144` instala só pelo painel, em duas fases, com token (`:113-116`) | apps/core/src/github/publications.ts, apps/core/tests/github/publications.test.ts | `POST /github/publications`: confere as entradas, `project_key` livre, nome e endereço; lê o repositório e o ramo; só então registra o app `github` com a `project_key`, banco, `.env` (variáveis enviadas mais as da VPS) e endereço; começa o primeiro deploy da cabeça do ramo com `by: play`; recusas sem gravar nada |
| CAP-vgv-setup | modify | `git-source-provider.ts:51` clona raso (`--depth 1`, um ramo) por HTTPS; `readHead` não lê autor nem data | apps/core/src/lifecycle/runners/git-source-provider.ts, apps/core/tests/lifecycle/git-source-provider.test.ts | Fonte SSH com a chave do repositório e o `known_hosts` fixado; clone sem `--depth`; `fetch` de um commit pelo hash; `checkout --detach` do commit; autor e data do commit; o caminho HTTPS com token continua para o canal do painel |
| CAP-vgv-setup | modify | `register`, `provisionDatabase` e `start` (`repository-install.ts:244-336`) já fazem o app do repositório no motor Docker | apps/core/src/lifecycle/repository-install.ts, apps/core/tests/lifecycle/repository-install.test.ts | Os três passos aceitam uma fonte com chave de leitura e sem conta do GitHub, e o registro guarda a `project_key` e o rótulo; o fluxo do painel com token não muda |
| CAP-vgv-setup | modify | `App` e `DeployLog` em `apps/core/prisma/schema.prisma:452-544` e `:1162-1179`; o esquema PostgreSQL gerado acompanha | apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma | `App.testOf`, os campos novos de `DeployLog` e o modelo `GithubReadKey`, como no controle de dados |
| CAP-vgv-setup | create | A última migração é `0037_vps_app_databases` nas três árvores; `apps/core/tests/migrations/vps-app-databases-migrations-contract.test.ts` é o modelo | apps/core/prisma/migrations/0038_vps_github_deploy/migration.sql, apps/core/prisma/migrations-mysql/0038_vps_github_deploy/migration.sql, apps/core/prisma/migrations-postgresql/0038_vps_github_deploy/migration.sql, apps/core/tests/migrations/vps-github-deploy-vps-migrations-contract.test.ts | Migração aditiva igual nas três árvores, com reversão no cabeçalho; o teste confere colunas, nulos e padrões |
| CAP-vgv-setup | modify | `apps/core/src/api/services.ts:599-677` monta `SshKeyManager`, `DeployPipeline` e a trava | apps/core/src/api/services.ts, apps/core/tests/api/services-composition.test.ts | Monta chaves de leitura, acesso, publicações, executor de deploy, histórico, ajustes da publicação, apps de teste, passagem e saúde só no motor Docker; o deploy do painel passa a tomar a trava como `deploy` |
| CAP-vgv-setup | modify | `docker/release/Dockerfile:122-125` instala `git` sem `openssh-client` | docker/release/Dockerfile | Acrescentar `openssh-client` |
| CAP-vgv-setup | create | `scripts/testing/vps-databases-bench.mjs` é o modelo de bancada por cenário sobre a VPS do `vps-bridge-bench.mjs`; não há contrato de runtime desta feature | scripts/testing/vps-github-bench.mjs, .aioson/plans/vps-github-deploy-vps/harness-contract.json | Cenários `setup`, `deploy`, `manage`, `test-app`, `migrate`, `health`, `secrets` e `smoke`, chamando a API do túnel por `ssh -L` com o Bearer; contrato com RG-build, RG-migrate, RG-boot e RG-smoke |
| CAP-vgv-origin | modify | `apps/core/src/play-channel/apps-view.ts:165-189` manda `origin` e esconde a `project_key` fora de `play` | apps/core/src/play-channel/apps-view.ts | `repo`, `branch`, `live_commit`, `test_of`, `last_deploy` e `deploying` por linha; `project_key` e rótulo também num app `github` publicado pelo Play; o app de teste mostra a `project_key` da publicação; `null` onde não se aplica |
| CAP-vgv-origin | create | Não há teste da linha de `GET /apps` no core: `apps/core/tests/play-api/apps.test.ts` testa a rota com um core falso | apps/core/tests/play-channel/apps-view.test.ts | Teste da linha com os campos de 9.2 para os quatro tipos de app (Loja, Do Play, GitHub, app de teste) |
| CAP-vgv-deploy | create | `deploy.ts` só avança para a cabeça do ramo, sem operação e sem trava própria; o botão do painel roda síncrono (`deploy.ts` do router, `:76-93`) | apps/core/src/github/deploy-runner.ts, apps/core/tests/github/deploy-runner.test.ts | Executor único: confere `id`, `commit`, `expected_live` (`live_changed`), trava `deploy` (`deploy_in_progress` ou `operation_busy`), `commit_missing` e `env_missing` antes de construir; operação com as seis etapas; `deploy_logs` com quem pediu, autor, commit mantido, banco aplicado e volta de versão; registro redigido; fecha como `failed` os deploys cuja operação não roda mais |
| CAP-vgv-deploy | modify | `deploy.ts:170-180` faz `git pull --ff-only`; `:287` só reprova saúde em entrega de artefato; as etapas são fixas (`:63-74`) | apps/core/src/lifecycle/deploy.ts, apps/core/tests/lifecycle/deploy.test.ts | Entrada `commit` (checkout do hash), aviso de etapa para a operação, `verify` reprovando o app que não responde quando o executor pede, e o aviso de que a etapa de banco aplicou algo; o caminho de artefato e o do painel de antes continuam |
| CAP-vgv-deploy | modify | `OperationKind` não tem `deploy` (`operation-store.ts:20`); `running()` não diz o tipo da trava | apps/core/src/operations/operation-store.ts, apps/core/tests/operations/operation-store.test.ts | Tipo `deploy`, leitura do tipo que segura a trava e lista das operações de deploy, publicação e atualização num intervalo (janelas da saúde) |
| CAP-vgv-deploy | modify | `resolveGitCredentials` usa o token e cai na chave do servidor (`deploy.ts` do router, `:41-73`); `trigger` roda o pipeline direto | apps/core/src/api/routers/deploy.ts, apps/core/tests/api/deploy-credentials.test.ts | `trigger` passa pelo executor com `requested_by: panel` e o nome de quem entrou no painel; num app publicado pelo Play, a fonte é a chave de leitura do repositório, sem token |
| CAP-vgv-history | create | `DeployLog` só é lido pela página do app no painel e por `deploy.ts` do router (`:340`) | apps/core/src/github/deploy-history.ts, apps/core/tests/github/deploy-history.test.ts | Lista do §9.5 (mais novo primeiro, `limit` de 1 a 100, padrão 20; `success` vira `succeeded`), registro de cada deploy lido de `{stateDir}/deploys/<id>.log` já redigido, e volta de versão como deploy com `rollback: true` |
| CAP-vgv-history | modify | `apps/panel/components/features/DeploySection.tsx` mostra `trigger` de cada deploy; a página do app (`apps/panel/app/(panel)/apps/` com o slug) já repassa `trigger` | apps/panel/components/features/DeploySection.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/deploy-section-channel.test.ts | O deploy do Play grava `trigger: play`; a lista mostra "pelo Play" e "from the Play" (AC-vgv-26) com os componentes que ela já usa |
| CAP-vgv-history | create | `.aioson/qa/walkthroughs/vps-app-databases/copies.json` é o formato que `browser:run` executa contra a bancada | .aioson/qa/walkthroughs/vps-github-deploy-vps/panel-deploy.json | Passeio: abrir o app do GitHub no painel, ver o deploy "pelo Play", apertar Deploy e ver o novo na lista |
| CAP-vgv-manage | create | `needs.ts:83-99` sabe quais chaves são da plataforma; `needs.ts:210-211` lê o `.env.example`; nada responde estado nem fase por variável | apps/core/src/github/env-catalog.ts, apps/core/tests/github/env-catalog.test.ts | `state` (`set`, `missing`, `vps_managed`), `phase` (`build` para `VITE_*` e `NEXT_PUBLIC_*`, senão `runtime`) e `source` de cada variável, a partir do `.env.example` do commit no ar, do `.env` do app e das chaves da VPS (as `PLATFORM_KEYS`, as do Redis e as do Auth) |
| CAP-vgv-manage | create | Não há leitura nem edição da publicação fora do painel | apps/core/src/github/publication-settings.ts, apps/core/tests/github/publication-settings.test.ts | `GET` e `PATCH /github/apps/{id}` (o ramo confere o acesso como em 9.3; salvar não reinicia), `GET /github/apps/{id}/env/{name}` com `env_hidden` para `vps_managed`, e `env_hidden` também na escrita; `app_not_found` para um `id` que não é `github` ou que é app de teste |
| CAP-vgv-manage | reuse | `env-reader.ts` e `env-writer.ts` leem e gravam o `.env` com modo 0600 | apps/core/src/lifecycle/runners/env-reader.ts, apps/core/src/lifecycle/runners/env-writer.ts | Sem mudança |
| CAP-vgv-test-app | create | Não existe app de teste; `publish.ts:504-505` acha o app pela `project_key` | apps/core/src/github/test-apps.ts, apps/core/tests/github/test-apps.test.ts | `POST /github/apps/{id}/test-app`: app `play` vazio com `test_of`, nome, endereço, banco e variáveis próprios (só os valores enviados); recusas `app_name_conflict`, `host_invalid` e `host_in_use` sem gravar |
| CAP-vgv-test-app | modify | `PlayChannel.precheck` e `publish` resolvem o app pela `project_key` (`publish.ts:138-160`, `:504`) | apps/core/src/play-channel/publish.ts, apps/core/tests/play-channel/publish.test.ts | Com `test_app: true`, a conferência e a publicação vão para o app de teste da publicação daquela `project_key`; sem ele, nada muda; a publicação recusa com `app_not_found` antes de o app de teste existir |
| CAP-vgv-test-app | modify | `precheckInputSchema` (`needs.ts:42`) não conhece `test_app` | apps/core/src/play-channel/needs.ts, apps/core/tests/play-channel/needs.test.ts | `test_app` opcional na conferência; antes de o app de teste existir, `app_id: null`, `first_publication: true` e os `env` como `missing` |
| CAP-vgv-test-app | modify | `routes/publish.ts:44-83` lê `project_key` da consulta e o `meta` do multipart | apps/core/src/play-api/routes/publish.ts | `test_app=true` na consulta do `GET` e repasse de `test_app` no corpo e no `meta` |
| CAP-vgv-migrate | create | Um app `play` tem banco, endereço e `.env` (`publish.ts:312`, `:373`); não há troca de origem | apps/core/src/github/play-to-github.ts, apps/core/tests/github/play-to-github.test.ts | `POST /apps/{id}/github`: confere acesso e ramo, clona no diretório do app e roda o primeiro deploy pelo executor; só no sucesso grava `origin: github`, repositório e ramo; com falha, a imagem anterior volta e a origem continua `play` |
| CAP-vgv-health | create | `metrics-history.ts:23-42` guarda disco e memória de hora em hora; nada mede processador nem tráfego | apps/core/src/maintenance/health-history.ts, apps/core/tests/maintenance/health-history.test.ts | Amostra por minuto de `/proc/stat`, `/proc/meminfo` e `/proc/net/dev` (interface da rota padrão); marca os minutos dentro de deploy, publicação e atualização; dias UTC fechados com média e pico de CPU, média de memória usada e tráfego; `minutes_over_90` contado fora das janelas; disco por dia a partir das amostras de `metrics-history.ts`; bloco `health` só com inteiros e até 7 dias |
| CAP-vgv-health | reuse | `MetricsHistory.load` devolve as amostras de disco de 8 dias | apps/core/src/maintenance/metrics-history.ts | Sem mudança: a saúde lê as amostras |
| CAP-vgv-health | modify | `resource-snapshot.ts:71-79` devolve CPU e memória em porcentagem por nome de contêiner | apps/core/src/maintenance/resource-snapshot.ts | Memória em MB (`parseDockerSize`) e o `id` do app pelo rótulo `aioson.app` do contêiner |
| CAP-vgv-health | create | `resource-snapshot.ts` não tem teste próprio; `parseDockerSize` (`:102`) é usado sem cobertura | apps/core/tests/maintenance/resource-snapshot.test.ts | Teste de MB e do `id` do app a partir de uma saída de `docker stats` gravada |
| CAP-vgv-health | modify | `apps/core/src/api/server-boot.ts:105-114` liga o amostrador de hora em hora no motor Docker | apps/core/src/api/server-boot.ts | Liga o amostrador da saúde por minuto e o de uso por app a cada 5 minutos, e desliga os dois no encerramento |
| CAP-vgv-capabilities | create | `buildPlayDesktopStatus` (`play-desktop.ts:62-92`) não diz o que a VPS oferece | apps/core/src/play-channel/capabilities.ts, apps/core/tests/play-channel/capabilities.test.ts | Lista de capacidades: `health_metrics` com a saúde ligada (Fase 5), `github_publish` com as rotas de 9.3 a 9.7 (Fase 6); vazia fora do motor Docker |
| CAP-vgv-catalog | reuse | `apps/panel/app/(panel)/install/page.tsx` é o Catálogo e só redireciona com uma instalação em andamento (`:35-45`) | apps/panel/app/(panel)/install/page.tsx | Sem mudança |
| CAP-vgv-catalog | create | O formato de passeio é o de `.aioson/qa/walkthroughs/vps-app-databases/copies.json` | .aioson/qa/walkthroughs/vps-github-deploy-vps/catalog-install.json | Abrir `/install` pelo túnel e ver o Catálogo |
| CAP-vgv-contract | modify | `PLAY_ERROR_CODES` não tem os sete códigos (`schemas.ts:21-60`); `playStatusResponseSchema` não tem `capabilities` nem `health` (`:202-211`) | packages/shared/src/play-contract/schemas.ts, packages/shared/tests/play-contract/schemas.test.ts | Os sete códigos; `capabilities` e `health` opcionais; campos novos opcionais da linha de app; esquemas de entrada do §9 (id, variável, commit, dono, nome, ramo, host) |
| CAP-vgv-contract | create | `apps/core/src/play-api/routes/apps.ts` e `publish.ts` são o padrão de rota fina sobre `PlayCoreClient` | apps/core/src/play-api/routes/github.ts, apps/core/tests/play-api/github.test.ts | Rotas de 9.3, 9.4, 9.5 e 9.6 (`test-app`), com conferência das entradas antes de chamar o core, `400` sem efeito e `Cache-Control: no-store` na rota do valor |
| CAP-vgv-contract | create | `play-desktop.ts` concentra os procedimentos do túnel no `guard` (`:102-124`) | apps/core/src/api/routers/play-github.ts, apps/core/tests/api/play-github-router.test.ts | Procedimentos do §9 no mesmo `guard` e com os mesmos códigos, ligados ao `playDesktopRouter` |
| CAP-vgv-contract | modify | `playDesktopRouter` monta status, apps e publicação; `publishMetaSchema` descarta `test_app` | apps/core/src/api/routers/play-desktop.ts | Junta os procedimentos de `play-github.ts`; `test_app` no `meta`; `capabilities` e `health` na situação; erros novos mapeados no `guard` |
| CAP-vgv-contract | modify | `server.ts:85-95` registra as rotas do túnel | apps/core/src/play-api/server.ts, apps/core/tests/play-api/server.test.ts | Registra `githubRoutes`; o cabeçalho `x-play-contract-schema: 1` vale para elas |
| CAP-vgv-contract | modify | `routes/apps.ts` não tem a passagem para o GitHub | apps/core/src/play-api/routes/apps.ts, apps/core/tests/play-api/apps.test.ts | `POST /apps/{id}/github` |
| CAP-vgv-contract | modify | `redact` não cobre token do GitHub nem chave privada (`errors.ts:32-42`) | apps/core/src/play-api/errors.ts, apps/core/tests/play-api/secrets-redaction.test.ts | Padrões `gh[pousr]_…`, `github_pat_…` e blocos `-----BEGIN OPENSSH PRIVATE KEY-----` |
| CAP-vgv-contract | modify | `status.test.ts` cobre a situação de hoje | apps/core/tests/play-api/status.test.ts | `capabilities` e `health` presentes, inteiros e opcionais |
| CAP-vgv-contract | modify | O §9 deixa abertas as perguntas 1 a 3 do PRD; `play-online-vps-contract.test.ts` confere o contrato | .aioson/docs/integrations/play-online-vps-contract.md, apps/core/tests/docs/play-online-vps-contract.test.ts | "Mudanças de 03/12" no §9: `actor` (dono da VPS para `by: play`, quem entrou no painel para `by: panel`), `env_hidden` também na escrita, `400` com `unknown` salvo código próprio, e `app_not_found` para um `id` que não é `github`; o teste confere os sete códigos e as seções |

## Capability Delivery Plan

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-vgv-setup | 1 | apps/core/src/github/read-keys.ts, apps/core/tests/github/read-keys.test.ts, apps/core/src/github/known-hosts.ts, apps/core/src/github/repo-access.ts, apps/core/tests/github/repo-access.test.ts, apps/core/src/github/publications.ts, apps/core/tests/github/publications.test.ts, apps/core/src/lifecycle/runners/git-source-provider.ts, apps/core/tests/lifecycle/git-source-provider.test.ts, apps/core/src/lifecycle/repository-install.ts, apps/core/tests/lifecycle/repository-install.test.ts, apps/core/prisma/schema.prisma, apps/core/prisma/schema.postgresql.prisma, apps/core/prisma/migrations/0038_vps_github_deploy/migration.sql, apps/core/prisma/migrations-mysql/0038_vps_github_deploy/migration.sql, apps/core/prisma/migrations-postgresql/0038_vps_github_deploy/migration.sql, apps/core/tests/migrations/vps-github-deploy-vps-migrations-contract.test.ts, apps/core/src/api/services.ts, apps/core/tests/api/services-composition.test.ts, docker/release/Dockerfile, scripts/testing/vps-github-bench.mjs, .aioson/plans/vps-github-deploy-vps/harness-contract.json | pnpm --filter ./apps/core exec vitest run tests/github tests/lifecycle/git-source-provider.test.ts tests/lifecycle/repository-install.test.ts tests/migrations/vps-github-deploy-vps-migrations-contract.test.ts tests/api/services-composition.test.ts + `node scripts/testing/vps-github-bench.mjs --scenario=setup` + `aioson harness:check . --slug=vps-github-deploy-vps` |
| CAP-vgv-origin | 1, 2, 4 | apps/core/src/play-channel/apps-view.ts, apps/core/tests/play-channel/apps-view.test.ts | pnpm --filter ./apps/core exec vitest run tests/play-channel/apps-view.test.ts + `node scripts/testing/vps-github-bench.mjs --scenario=setup` (linha do app em `GET /apps`) |
| CAP-vgv-deploy | 1, 2 | apps/core/src/github/deploy-runner.ts, apps/core/tests/github/deploy-runner.test.ts, apps/core/src/lifecycle/deploy.ts, apps/core/tests/lifecycle/deploy.test.ts, apps/core/src/operations/operation-store.ts, apps/core/tests/operations/operation-store.test.ts, apps/core/src/api/routers/deploy.ts, apps/core/tests/api/deploy-credentials.test.ts | pnpm --filter ./apps/core exec vitest run tests/github/deploy-runner.test.ts tests/lifecycle/deploy.test.ts tests/operations/operation-store.test.ts tests/api/deploy-credentials.test.ts + `node scripts/testing/vps-github-bench.mjs --scenario=deploy` |
| CAP-vgv-history | 2 | apps/core/src/github/deploy-history.ts, apps/core/tests/github/deploy-history.test.ts, apps/panel/components/features/DeploySection.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/deploy-section-channel.test.ts, .aioson/qa/walkthroughs/vps-github-deploy-vps/panel-deploy.json | pnpm --filter ./apps/core exec vitest run tests/github/deploy-history.test.ts + pnpm --filter ./apps/panel exec vitest run tests/lib/deploy-section-channel.test.ts + `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-github-deploy-vps/panel-deploy.json --url=http://vps1.localhost:13003 --slug=vps-github-deploy-vps` |
| CAP-vgv-manage | 3 | apps/core/src/github/env-catalog.ts, apps/core/tests/github/env-catalog.test.ts, apps/core/src/github/publication-settings.ts, apps/core/tests/github/publication-settings.test.ts, apps/core/src/lifecycle/runners/env-reader.ts, apps/core/src/lifecycle/runners/env-writer.ts | pnpm --filter ./apps/core exec vitest run tests/github/env-catalog.test.ts tests/github/publication-settings.test.ts + `node scripts/testing/vps-github-bench.mjs --scenario=manage` |
| CAP-vgv-test-app | 4 | apps/core/src/github/test-apps.ts, apps/core/tests/github/test-apps.test.ts, apps/core/src/play-channel/publish.ts, apps/core/tests/play-channel/publish.test.ts, apps/core/src/play-channel/needs.ts, apps/core/tests/play-channel/needs.test.ts, apps/core/src/play-api/routes/publish.ts | pnpm --filter ./apps/core exec vitest run tests/github/test-apps.test.ts tests/play-channel/publish.test.ts tests/play-channel/needs.test.ts + `node scripts/testing/vps-github-bench.mjs --scenario=test-app` |
| CAP-vgv-migrate | 4 | apps/core/src/github/play-to-github.ts, apps/core/tests/github/play-to-github.test.ts | pnpm --filter ./apps/core exec vitest run tests/github/play-to-github.test.ts + `node scripts/testing/vps-github-bench.mjs --scenario=migrate` |
| CAP-vgv-health | 5 | apps/core/src/maintenance/health-history.ts, apps/core/tests/maintenance/health-history.test.ts, apps/core/src/maintenance/metrics-history.ts, apps/core/src/maintenance/resource-snapshot.ts, apps/core/tests/maintenance/resource-snapshot.test.ts, apps/core/src/api/server-boot.ts | pnpm --filter ./apps/core exec vitest run tests/maintenance/health-history.test.ts tests/maintenance/resource-snapshot.test.ts + `node scripts/testing/vps-github-bench.mjs --scenario=health` |
| CAP-vgv-capabilities | 5, 6 | apps/core/src/play-channel/capabilities.ts, apps/core/tests/play-channel/capabilities.test.ts | pnpm --filter ./apps/core exec vitest run tests/play-channel/capabilities.test.ts tests/play-api/status.test.ts + `node scripts/testing/vps-github-bench.mjs --scenario=smoke` |
| CAP-vgv-catalog | 6 | apps/panel/app/(panel)/install/page.tsx, .aioson/qa/walkthroughs/vps-github-deploy-vps/catalog-install.json | `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-github-deploy-vps/catalog-install.json --url=http://vps1.localhost:13003 --slug=vps-github-deploy-vps` |
| CAP-vgv-contract | 1, 2, 3, 4, 5, 6 | packages/shared/src/play-contract/schemas.ts, packages/shared/tests/play-contract/schemas.test.ts, apps/core/src/play-api/routes/github.ts, apps/core/tests/play-api/github.test.ts, apps/core/src/api/routers/play-github.ts, apps/core/tests/api/play-github-router.test.ts, apps/core/src/api/routers/play-desktop.ts, apps/core/src/play-api/server.ts, apps/core/tests/play-api/server.test.ts, apps/core/src/play-api/routes/apps.ts, apps/core/tests/play-api/apps.test.ts, apps/core/src/play-api/errors.ts, apps/core/tests/play-api/secrets-redaction.test.ts, apps/core/tests/play-api/status.test.ts, .aioson/docs/integrations/play-online-vps-contract.md, apps/core/tests/docs/play-online-vps-contract.test.ts | pnpm --filter ./packages/shared exec vitest run tests/play-contract + pnpm --filter ./apps/core exec vitest run tests/play-api tests/api/play-github-router.test.ts tests/docs/play-online-vps-contract.test.ts + `node scripts/testing/vps-github-bench.mjs --scenario=secrets` + roteiros do Play na bancada |

## Phase 1 — Pelo túnel, a VPS gera a chave de leitura de um repositório, confere o acesso e cria a publicação do GitHub com o primeiro deploy no ar

- CAP/AC: CAP-vgv-setup, CAP-vgv-origin, CAP-vgv-deploy (primeiro deploy), CAP-vgv-contract / AC-vgv-03, AC-vgv-04, AC-vgv-05, AC-vgv-06, AC-vgv-07, AC-vgv-08, AC-vgv-09, AC-vgv-10, AC-vgv-38, AC-vgv-41 (rotas desta fase).
- User-visible outcome: pela API do túnel da VPS da bancada, `POST /github/keys` devolve a chave
  pública do repositório privado de teste; `POST /github/access` diz `readable: true` depois do
  cadastro; `POST /github/publications` grava a publicação e põe a cabeça do ramo no ar, com etapas
  em `GET /operations/{id}`. `GET /apps` mostra a linha com `origin: github`, `project_key`, `repo`,
  `branch`, `live_commit` e `last_deploy`. Sem `github_publish` em `capabilities` ainda: o Play de
  hoje não muda.
- Implementation:
  1. No início, o dono escolhe os repositórios de teste (Repository evidence, "Dados da bancada").
  2. Escrever no §9 deste repositório as "Mudanças de 03/12" das perguntas 1 a 3 do PRD (Engineering
     Controls, linha do contrato). O dono leva o texto ao `aioson-play` antes da Fase 2.
  3. Esquemas e códigos em `packages/shared`.
  4. Migração `0038` nas três árvores.
  5. `openssh-client` na imagem e `known-hosts.ts`.
  6. Fonte SSH em `git-source-provider.ts`.
  7. `read-keys.ts`, `repo-access.ts` e `publications.ts`.
  8. `deploy-runner.ts` só com o deploy da cabeça do ramo e as seis etapas.
  9. Ajustes do `repository-install.ts` para registrar sem token.
  10. Linha nova de `apps-view.ts`.
  11. Rotas e procedimentos (`routes/github.ts`, `play-github.ts`, `play-desktop.ts`, `server.ts`) e
      redação em `errors.ts`.
  12. Montagem em `services.ts`.
  13. `vps-github-bench.mjs` com `setup` e `smoke`.
  14. Criar `.aioson/plans/vps-github-deploy-vps/harness-contract.json` (modo BALANCED, como o da
      `vps-app-databases`):
      - C1 tipos: `pnpm --filter @aioson-play-online/shared build` e o typecheck do core e do painel;
      - C2 testes focados;
      - RG-build: `node scripts/testing/vps-bridge-bench.mjs --scenario=build`;
      - RG-migrate: `node scripts/testing/vps-bridge-bench.mjs --scenario=migrate`;
      - RG-boot: `node scripts/testing/vps-bridge-bench.mjs --scenario=install`;
      - RG-smoke: `node scripts/testing/vps-github-bench.mjs --scenario=smoke`, que cresce a cada
        fase. A checagem usa `--slug`.
- Create/modify/reuse/retire:
  - create: `apps/core/src/github/read-keys.ts`, `apps/core/tests/github/read-keys.test.ts`,
    `apps/core/src/github/known-hosts.ts`, `apps/core/src/github/repo-access.ts`,
    `apps/core/tests/github/repo-access.test.ts`, `apps/core/src/github/publications.ts`,
    `apps/core/tests/github/publications.test.ts`, `apps/core/src/github/deploy-runner.ts`,
    `apps/core/tests/github/deploy-runner.test.ts`,
    `apps/core/prisma/migrations/0038_vps_github_deploy/migration.sql`,
    `apps/core/prisma/migrations-mysql/0038_vps_github_deploy/migration.sql`,
    `apps/core/prisma/migrations-postgresql/0038_vps_github_deploy/migration.sql`,
    `apps/core/tests/migrations/vps-github-deploy-vps-migrations-contract.test.ts`,
    `apps/core/tests/play-channel/apps-view.test.ts`, `apps/core/src/play-api/routes/github.ts`,
    `apps/core/tests/play-api/github.test.ts`, `apps/core/src/api/routers/play-github.ts`,
    `apps/core/tests/api/play-github-router.test.ts`, `scripts/testing/vps-github-bench.mjs`,
    `.aioson/plans/vps-github-deploy-vps/harness-contract.json`;
  - modify: `apps/core/src/lifecycle/runners/git-source-provider.ts`,
    `apps/core/tests/lifecycle/git-source-provider.test.ts`,
    `apps/core/src/lifecycle/repository-install.ts`,
    `apps/core/tests/lifecycle/repository-install.test.ts`, `apps/core/prisma/schema.prisma`,
    `apps/core/prisma/schema.postgresql.prisma`, `apps/core/src/api/services.ts`,
    `apps/core/tests/api/services-composition.test.ts`, `docker/release/Dockerfile`,
    `apps/core/src/play-channel/apps-view.ts`, `packages/shared/src/play-contract/schemas.ts`,
    `packages/shared/tests/play-contract/schemas.test.ts`,
    `apps/core/src/api/routers/play-desktop.ts`, `apps/core/src/play-api/server.ts`,
    `apps/core/tests/play-api/server.test.ts`, `apps/core/src/play-api/errors.ts`,
    `apps/core/tests/play-api/secrets-redaction.test.ts`,
    `.aioson/docs/integrations/play-online-vps-contract.md`,
    `apps/core/tests/docs/play-online-vps-contract.test.ts`;
  - reuse: `apps/core/src/ssh/key-manager.ts`, `apps/core/src/lifecycle/runners/env-writer.ts`.
- Verification:
  - **Automatizada:** `pnpm --filter ./packages/shared exec vitest run tests/play-contract`;
    `pnpm --filter ./apps/core exec vitest run tests/github tests/lifecycle/git-source-provider.test.ts tests/lifecycle/repository-install.test.ts tests/migrations/vps-github-deploy-vps-migrations-contract.test.ts tests/play-channel/apps-view.test.ts tests/play-api tests/api/play-github-router.test.ts tests/api/services-composition.test.ts tests/docs/play-online-vps-contract.test.ts`.
  - **Runtime, bancada:**
    - `node scripts/testing/vps-bridge-bench.mjs --scenario=build`: a imagem nova traz `ssh` e
      `ssh-keygen`.
    - `node scripts/testing/vps-bridge-bench.mjs --scenario=migrate`: a `0038` aplicada no MariaDB
      e no PostgreSQL.
    - `node scripts/testing/vps-github-bench.mjs --scenario=setup`, pelo túnel:
      - chave do repositório privado, de novo com maiúsculas (`created: false`), e de outro
        repositório;
      - `access` antes e depois de `gh repo deploy-key add`, no público e num ramo que não existe;
      - publicação sem leitura (`repo_unreadable`), com ramo errado (`branch_missing`), repetida
        (mesma `project_key`), com nome e endereço em uso — e `SELECT` confirmando que nada foi
        gravado;
      - publicação válida até o site responder com `curl` no commit da cabeça;
      - publicação cujo primeiro deploy falha (`last_deploy.failed_step`, nada no ar);
      - entradas inválidas com `400`, sem efeito;
      - a chave privada não aparece no `journald`.
  - **Contrato de runtime:** `aioson harness:check . --slug=vps-github-deploy-vps`.
  - **Runtime:** no walkthrough: API do túnel sem página; a prova é o cenário `setup`.
- Done when: o cenário `setup` termina verde na bancada; a linha de `GET /apps` traz os campos de 9.2;
  nenhum caminho de recusa deixa linha em `apps`, `github_read_keys` além da chave pedida, ou
  `deploy_logs`.

## Phase 2 — O Play publica o commit que a pessoa escolhe, vê o histórico e volta uma versão; o botão Deploy do painel entra no mesmo histórico

- CAP/AC: CAP-vgv-deploy, CAP-vgv-history, CAP-vgv-origin (`deploying`, `last_deploy`), CAP-vgv-contract / AC-vgv-15, AC-vgv-16, AC-vgv-17, AC-vgv-18, AC-vgv-19, AC-vgv-20, AC-vgv-21, AC-vgv-22, AC-vgv-23, AC-vgv-24, AC-vgv-25, AC-vgv-26, AC-vgv-43.
- User-visible outcome:
  - `POST /github/apps/{id}/deploy` põe no ar um commit anterior à cabeça e devolve
    `{operation_id, deploy_id}`. As seis etapas aparecem em pt-BR.
  - `live_changed`, `deploy_in_progress`, `operation_busy`, `commit_missing` e `env_missing` chegam
    sem construir nada.
  - Uma falha em cada etapa deixa o site no commit anterior. `database_applied` fica verdadeiro
    quando a falha vem depois do banco.
  - O histórico e o registro saem pelo túnel. `rollback: true` publica um commit antigo.
  - O botão Deploy do painel aparece no histórico do Play com `by: panel`. A lista do painel mostra
    "pelo Play".
  - Um core reiniciado no meio de um deploy fecha esse deploy como falho.
- Implementation:
  1. Tipo `deploy` e leitura do tipo da trava em `operation-store.ts`.
  2. `deploy.ts` aceita `commit`, avisa cada etapa, reprova em `verify` quando pedido e avisa o
     banco aplicado.
  3. `deploy-runner.ts` com as conferências de antes da construção, o registro redigido em
     `{stateDir}/deploys/<id>.log`, o `actor` como acertado no §9 e o fechamento dos deploys órfãos.
  4. `deploy-history.ts`.
  5. `deploy.trigger` do painel pelo executor, com a chave de leitura nos apps do Play.
  6. `trigger: play` e o rótulo no `DeploySection.tsx`.
  7. Rotas de 9.5.
  8. Cenário `deploy`.
- Create/modify/reuse/retire:
  - create: `apps/core/src/github/deploy-history.ts`, `apps/core/tests/github/deploy-history.test.ts`,
    `.aioson/qa/walkthroughs/vps-github-deploy-vps/panel-deploy.json`;
  - modify (criados na Fase 1): `apps/core/src/github/deploy-runner.ts`,
    `apps/core/tests/github/deploy-runner.test.ts`, `apps/core/src/play-api/routes/github.ts`,
    `apps/core/tests/play-api/github.test.ts`, `apps/core/src/api/routers/play-github.ts`,
    `apps/core/tests/api/play-github-router.test.ts`, `scripts/testing/vps-github-bench.mjs`;
  - modify: `apps/core/src/lifecycle/deploy.ts`, `apps/core/tests/lifecycle/deploy.test.ts`,
    `apps/core/src/operations/operation-store.ts`,
    `apps/core/tests/operations/operation-store.test.ts`, `apps/core/src/api/routers/deploy.ts`,
    `apps/core/tests/api/deploy-credentials.test.ts`, `apps/core/src/play-channel/apps-view.ts`,
    `apps/panel/components/features/DeploySection.tsx`, `apps/panel/i18n/messages/pt-BR.json`,
    `apps/panel/i18n/messages/en.json`, `apps/panel/tests/lib/deploy-section-channel.test.ts`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/github/deploy-runner.test.ts tests/github/deploy-history.test.ts tests/lifecycle/deploy.test.ts tests/lifecycle/deploy-artifact.test.ts tests/operations/operation-store.test.ts tests/api/deploy-credentials.test.ts tests/play-api/github.test.ts tests/play-channel/apps-view.test.ts`
    e `pnpm --filter ./apps/panel exec vitest run tests/lib/deploy-section-channel.test.ts`.
  - **Runtime, bancada:** `node scripts/testing/vps-github-bench.mjs --scenario=deploy`.
    - Deploy de um commit escolhido, conferido com `curl`.
    - `expected_live` velho recebe `live_changed`.
    - Dois deploys ao mesmo tempo (Play e `deploy.trigger` do painel) e um deploy durante uma
      publicação "Do Play".
    - Commit inexistente e commit com variável sem valor.
    - Commits que falham em `build`, `database`+`start` e `verify`, com o site conferido no commit
      anterior.
    - Volta de versão.
    - Um commit que imprime um valor-canário na construção, procurado no registro do deploy e no
      `journald`.
    - `docker restart aioson-core` no meio de um deploy.
    - Push no ramo e `GET /apps` antes e depois: o `live_commit` não muda.
    - Pico de memória da construção na VPS de 1 GB.
  - **Runtime, painel servido por `next start` no contêiner:**
    `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-github-deploy-vps/panel-deploy.json --url=http://vps1.localhost:13003 --slug=vps-github-deploy-vps`
    (`ver-deploy-pelo-play`, `apertar-deploy`, `ver-deploy-do-painel`), na pele Aioson em tinta e em
    porcelana.
  - **Contrato de runtime:** `aioson harness:check . --slug=vps-github-deploy-vps`.
- Done when: o cenário `deploy` termina verde; nenhum deploy com falha muda o commit que o site
  responde; o histórico tem as entradas do Play e do painel com os campos do §9.5; o passeio do painel
  passa.

## Phase 3 — O Play lê e edita a publicação e as variáveis, sem nunca ver um valor que a VPS cria

- CAP/AC: CAP-vgv-manage, CAP-vgv-contract / AC-vgv-11, AC-vgv-12, AC-vgv-13, AC-vgv-14, AC-vgv-44, AC-vgv-41 (rotas desta fase).
- User-visible outcome:
  - `GET /github/apps/{id}` lista as variáveis com estado, fase e origem, sem valores.
  - `PATCH` troca o ramo (com a conferência de acesso), valores e endereço, sem reiniciar.
  - A rota do nome mostra o valor posto pela pessoa e recusa com `env_hidden` uma variável da VPS,
    na leitura e na escrita.
  - Um `id` que não é `github` recebe `app_not_found`.
- Implementation:
  1. `env-catalog.ts` a partir do `.env.example` do commit no ar, do `.env` e das chaves da VPS.
  2. `publication-settings.ts`, que reaproveita `repo-access.ts` para o ramo e `PUT /apps/{id}/domain`
     para o endereço.
  3. Rotas de 9.4 com `Cache-Control: no-store` na rota do valor.
  4. Cenário `manage`.
- Create/modify/reuse/retire:
  - create: `apps/core/src/github/env-catalog.ts`, `apps/core/tests/github/env-catalog.test.ts`,
    `apps/core/src/github/publication-settings.ts`,
    `apps/core/tests/github/publication-settings.test.ts`;
  - modify (criados na Fase 1): `apps/core/src/play-api/routes/github.ts`,
    `apps/core/tests/play-api/github.test.ts`, `apps/core/src/api/routers/play-github.ts`,
    `apps/core/tests/api/play-github-router.test.ts`, `scripts/testing/vps-github-bench.mjs`;
  - reuse: `apps/core/src/lifecycle/runners/env-reader.ts`,
    `apps/core/src/lifecycle/runners/env-writer.ts`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/github/env-catalog.test.ts tests/github/publication-settings.test.ts tests/play-api/github.test.ts tests/api/play-github-router.test.ts tests/play-api/secrets-redaction.test.ts`.
  - **Runtime, bancada:** `node scripts/testing/vps-github-bench.mjs --scenario=manage`.
    - Lista com um valor-canário, que não pode aparecer no corpo.
    - `PATCH` de ramo, valor e endereço, com o contêiner do app conferido como não reiniciado
      (`docker inspect` `StartedAt`).
    - Ramo inexistente e repositório sem leitura.
    - `DATABASE_URL` e `REDIS_PASSWORD` com `env_hidden` no `GET` e no `PATCH`.
    - Id de app `marketplace` e de app de teste com `app_not_found`.
  - **Contrato de runtime:** `aioson harness:check . --slug=vps-github-deploy-vps`.
  - **Runtime:** no walkthrough: API do túnel sem página; a prova é o cenário `manage`.
- Done when: o cenário `manage` termina verde e nenhuma resposta da lista ou do `PATCH` traz um valor.

## Phase 4 — A cópia deste computador vai para o app de teste, e um app "Do Play" passa a publicar do GitHub mantendo banco, endereço e variáveis

- CAP/AC: CAP-vgv-test-app, CAP-vgv-migrate, CAP-vgv-origin (`test_of`), CAP-vgv-contract / AC-vgv-27, AC-vgv-28, AC-vgv-29, AC-vgv-30, AC-vgv-31, AC-vgv-32.
- User-visible outcome:
  - `POST /github/apps/{id}/test-app` cria o app de teste. A linha dele em `GET /apps` tem
    `origin: play`, `test_of` e a `project_key` da publicação.
  - A conferência e a publicação com `test_app: true`, inclusive o `GET` de retomada, vão para ele. O
    app do GitHub continua no mesmo commit.
  - Tirar o app do GitHub deixa o app de teste no ar.
  - `POST /apps/{id}/github` passa um app "Do Play" a `github` com o mesmo banco, endereço e
    variáveis. Com um commit que não constrói, o app continua `play` e no ar.
- Implementation:
  1. `test-apps.ts`.
  2. `test_app` em `needs.ts`, `publish.ts` (play-channel), `routes/publish.ts` e no `meta` de
     `play-desktop.ts`.
  3. `play-to-github.ts` pelo executor da Fase 2.
  4. Rotas `test-app` e `POST /apps/{id}/github`.
  5. Cenários `test-app` e `migrate`.
- Create/modify/reuse/retire:
  - create: `apps/core/src/github/test-apps.ts`, `apps/core/tests/github/test-apps.test.ts`,
    `apps/core/src/github/play-to-github.ts`, `apps/core/tests/github/play-to-github.test.ts`;
  - modify: `apps/core/src/play-channel/publish.ts`, `apps/core/tests/play-channel/publish.test.ts`,
    `apps/core/src/play-channel/needs.ts`, `apps/core/tests/play-channel/needs.test.ts`,
    `apps/core/src/play-api/routes/publish.ts`, `apps/core/src/api/routers/play-desktop.ts`,
    `apps/core/src/play-api/routes/apps.ts`, `apps/core/tests/play-api/apps.test.ts`,
    `apps/core/src/play-channel/apps-view.ts`;
  - modify (criados na Fase 1): `apps/core/src/play-api/routes/github.ts`,
    `apps/core/src/api/routers/play-github.ts`, `scripts/testing/vps-github-bench.mjs`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/github/test-apps.test.ts tests/github/play-to-github.test.ts tests/play-channel/publish.test.ts tests/play-channel/needs.test.ts tests/play-api tests/play-channel/apps-view.test.ts`.
  - **Runtime, bancada:**
    - `node scripts/testing/vps-github-bench.mjs --scenario=test-app`:
      - conferência antes de o app de teste existir;
      - criação com nome e endereço em uso;
      - cópia pelo `POST /publish` com `test_app: true`, com o `live_commit` do app do GitHub
        conferido;
      - `GET` de retomada;
      - `DELETE` do app do GitHub, com o app de teste conferido no ar.
    - `node scripts/testing/vps-github-bench.mjs --scenario=migrate`:
      - publica um app "Do Play" com dados;
      - passa com sucesso, conferindo as linhas do banco, o endereço e o `.env`;
      - repete com um commit que não constrói e confere `origin: play` e o site no ar.
  - **Contrato de runtime:** `aioson harness:check . --slug=vps-github-deploy-vps`.
  - **Runtime:** no walkthrough: API do túnel sem página; a prova são os cenários `test-app` e
    `migrate`.
- Done when: os dois cenários terminam verdes e nenhuma cópia com `test_app` muda o app do GitHub.

## Phase 5 — `GET /status` traz a saúde da VPS com 7 dias de processador, memória, disco e tráfego, e o uso de cada app

- CAP/AC: CAP-vgv-health, CAP-vgv-capabilities (`health_metrics`), CAP-vgv-contract / AC-vgv-33, AC-vgv-34, AC-vgv-35, AC-vgv-36, AC-vgv-02.
- User-visible outcome:
  - `GET /status` traz `capabilities: ["health_metrics"]` e o bloco `health` da forma do §9.8, só
    com inteiros e até 7 dias fechados.
  - `minutes_over_90` não conta os minutos de um deploy.
  - O tráfego é o da VPS, e `apps` traz CPU e memória em MB de cada app.
- Implementation:
  1. `health-history.ts`, que lê `operation-store.ts` para as janelas e `metrics-history.ts` para o
     disco.
  2. Memória em MB e `id` do app em `resource-snapshot.ts`.
  3. Amostradores em `server-boot.ts`.
  4. `capabilities.ts` e o bloco no `buildPlayDesktopStatus`.
  5. Esquema opcional em `packages/shared`.
  6. Cenário `health`.
- Create/modify/reuse/retire:
  - create: `apps/core/src/maintenance/health-history.ts`,
    `apps/core/tests/maintenance/health-history.test.ts`,
    `apps/core/tests/maintenance/resource-snapshot.test.ts`,
    `apps/core/src/play-channel/capabilities.ts`, `apps/core/tests/play-channel/capabilities.test.ts`;
  - modify: `apps/core/src/maintenance/resource-snapshot.ts`, `apps/core/src/api/server-boot.ts`,
    `apps/core/src/api/routers/play-desktop.ts`, `packages/shared/src/play-contract/schemas.ts`,
    `packages/shared/tests/play-contract/schemas.test.ts`, `apps/core/tests/play-api/status.test.ts`;
  - modify (criado na Fase 1): `scripts/testing/vps-github-bench.mjs`;
  - reuse: `apps/core/src/maintenance/metrics-history.ts`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/maintenance tests/play-channel/capabilities.test.ts tests/play-api/status.test.ts`
    (dias fabricados, menos de 7 dias, minutos dentro e fora de uma janela, tudo inteiro) e
    `pnpm --filter ./packages/shared exec vitest run tests/play-contract`.
  - **Runtime, bancada:** `node scripts/testing/vps-github-bench.mjs --scenario=health`.
    - Carga de CPU com `stress-ng` dentro e fora de um deploy, com `minutes_over_90` conferido.
    - Download de 200 MB, com `traffic.today_mb` comparado ao `/proc/net/dev` do host.
    - `apps` comparado ao `docker stats`.
    - CPU e memória do core medidos por 30 minutos com e sem o amostrador.
  - **Contrato de runtime:** `aioson harness:check . --slug=vps-github-deploy-vps`.
  - **Runtime:** no walkthrough: API do túnel sem página; a prova é o cenário `health`.
- Done when: o cenário `health` termina verde; o bloco passa no esquema compartilhado; o amostrador
  não aumenta em mais de 1% o CPU médio da VPS da bancada.

## Phase 6 — O canal fica ligado para o Play: `github_publish` em `capabilities`, o Catálogo direto em `/install`, e os roteiros do Play passam contra esta VPS

- CAP/AC: CAP-vgv-capabilities, CAP-vgv-catalog, CAP-vgv-contract / AC-vgv-01, AC-vgv-37, AC-vgv-39, AC-vgv-40, AC-vgv-42, AC-vgv-21 (prova com o Play).
- User-visible outcome: o Play de dev compilado, ligado à VPS da bancada, vê o cartão "Do GitHub"
  disponível, configura, publica, volta versão, edita, testa, passa a publicar do GitHub e vê a saúde.
  A janela do painel abre no Catálogo.
- Implementation:
  1. `github_publish` em `capabilities.ts`.
  2. Passeio `catalog-install.json`.
  3. Cenário `secrets`: canários de variável, chave privada e token procurados no `journald` do core,
     do proxy e da `aioson-play-api`, nos registros de deploy e nas respostas.
  4. Teste de compatibilidade das rotas de hoje sem campo novo.
  5. O `sha256` do contrato confere com o do `aioson-play`.
  6. Rodar os roteiros do Play.
- Create/modify/reuse/retire:
  - create: `.aioson/qa/walkthroughs/vps-github-deploy-vps/catalog-install.json`;
  - modify (criados nas Fases 1 e 5): `apps/core/src/play-channel/capabilities.ts`,
    `apps/core/tests/play-channel/capabilities.test.ts`, `scripts/testing/vps-github-bench.mjs`;
  - modify: `apps/core/tests/play-api/status.test.ts`, `apps/core/tests/play-api/server.test.ts`;
  - reuse: `apps/panel/app/(panel)/install/page.tsx`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/play-api tests/play-channel tests/github tests/docs/play-online-vps-contract.test.ts`
    e `pnpm --filter ./packages/shared exec vitest run tests/play-contract`.
  - **Runtime, bancada:** `node scripts/testing/vps-github-bench.mjs --scenario=secrets` e
    `node scripts/testing/vps-github-bench.mjs --scenario=smoke`.
  - **Runtime, painel:**
    `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-github-deploy-vps/catalog-install.json --url=http://vps1.localhost:13003 --slug=vps-github-deploy-vps`.
  - **Prova com o Play:** no repositório `aioson-play`, com o Play de dev compilado
    (`npm run tauri build -- --debug`) ligado a esta VPS da bancada, rodam os roteiros de
    `C:\dev\aioson-play\.aioson\qa\walkthroughs\vps-github-deploy\`:
    - `ways`, e os da Fase 9 do Play: `setup-first-deploy`, `deploy-commit`, `history-rollback`,
      `manage`, `deploy-resilience`, `test-and-migrate` e `health`;
    - push durante `deploy-commit`, com o "No ar" conferido sem mudança;
    - uma diferença de forma vira mudança do §9 nos dois repositórios, nunca só deste lado.
  - **Contrato:** `sha256sum .aioson/docs/integrations/play-online-vps-contract.md` aqui e no
    `aioson-play` dão o mesmo valor.
  - **Contrato de runtime:** `aioson harness:check . --slug=vps-github-deploy-vps`.
- Done when: os roteiros do Play passam contra a VPS da bancada; o cenário `secrets` não acha nenhum
  canário; as duas cópias do contrato têm o mesmo `sha256`.
