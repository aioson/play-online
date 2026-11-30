---
feature: play-desktop-vps-bridge
status: approved
classification: MEDIUM
plan_contract: 2
source_briefing: .aioson/briefings/play-desktop-vps-bridge/briefings.md
sheldon_review: required
prototype: null
prototype_status: none
prototype_feature: null
runtime_contract: required
execution: single
source_prd: .aioson/context/prd-play-desktop-vps-bridge.md
source_prd_sha256: f44d3e5bf2fe3f925dc235e585c07c393a768be8727f69d049c13e6a7e7f03bc
---

# Implementation Plan — play-desktop-vps-bridge

## Objective

Uma VPS limpa entregue ao Play desktop termina com o Play Online instalado em contêineres, protegida, ligada à conta e alcançada só pelo túnel; recebe apps "Do Play", Catálogo e Repositório com banco, Redis e dados que sobrevivem, abre o site no domínio da pessoa com HTTPS e se atualiza sem parar app.

## Approved authority and scope

- PRD: `.aioson/context/prd-play-desktop-vps-bridge.md`, `product_scope: approved`, `prd_ready: approved`, `sheldon_review: approved`; `aioson review:status` devolve o PASS atual do pacote `sheldon-1518adaf3b81518d`. O hash do PRD é gravado por `plan:bind`; não editar o PRD nem rebindar sem rever o delta.
- `aioson feature:trace` resolve as 39 `PROM-*` em Source Coverage e as 18 `CAP-*` obrigatórias; não há promessa sem decisão.
- Refinamento: `refinement-report.md` com `Status: applied` e autoridade `binding`; o arquivo `refinement-feedback.applied-round1.json` bate em `briefing_slug`, `round: 1`, `source_hash` e no `applied_hash` do briefing atual. As 21 decisões estão `accepted` com seleções válidas. Este plano carrega D1 a D4 e F1 a F21 pelo ID na fase que as entrega (tabela "Decisões por fase"). Nada recomendado-só, adiado ou pendente é planejado: a troca de versão sem queda (F19), a API da Cloudflare (PROM-27), arm64 (PROM-34), a volta do painel para o Play (PROM-33) e as duas propostas adiadas pelo `@sheldon` (copiar pastas na remoção, atualizar a instalação manual sem o Play) ficam fora.
- Protótipo: `prototype:check --strict` devolve `not_applicable` (F21). O plano parte do comportamento atual do painel e do contrato `researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md`. O protótipo do `vps-server-setup` no repositório `aioson-play` é referência histórica excluída.

### Decisões por fase

| Fase | Decisões aprovadas entregues |
|---|---|
| 1 | D1, D2, F1, F3, F4 (digest fixado), F10 (marca e firstrun), F11, F12, F13 (segredo do webhook), F14 (retomada e marca incompleta), F20 (varredura) |
| 2 | D1, D2, F7, F15, F17 |
| 3 | F8, F20 (TTP), Pergunta 8 da medição |
| 4 | F16, F20 (SQLite em três atualizações) |
| 5 | F10 (três canais), F15 (direito do Catálogo continua só no Catálogo) |
| 6 | F4 |
| 7 | F5, F10 (instalação manual), F14 (desinstalação no Docker) |
| 8 | F6, F12, F13, F3 (release pública) |

### Decisões técnicas do `@planner`

As perguntas abertas que o PRD deu ao `@planner` ficam resolvidas assim:

- **Pergunta 1, forma do motor:** opção A com a estratégia I1 de `.aioson/briefings/play-desktop-vps-bridge/solution-options.md`. O core governa o Docker Engine e gera o Dockerfile do app a partir do manifesto e do lockfile. As opções B (Compose por app) e C (Swarm e Traefik) e as estratégias I2 e I3 não entram.
- **Pergunta 2, memória e disco:** medidos na Phase 3 numa VPS de entrada real. Os números vão para `scripts/release/measured-lists.json` e decidem os mínimos do manifesto e o limiar do swap.
- **Pergunta 3, certificado com a nuvem laranja:** a renovação por HTTP-01 com "Always Use HTTPS" ligado é provada na Phase 3, com o domínio real. Se falhar, o resultado entra na lista do contrato (Phase 8) como receita do Play desktop, e o DNS-01 continua adiado com a PROM-27.
- **Pergunta 7, cookie em `{vps}.localhost`:** provado no webview na Phase 7.
- **Pergunta 8, origem do seed:** o comando é o `prisma.seed` do `package.json`, que é o mesmo que `prisma db seed` roda no computador. Um `seed: true` num projeto sem seed declarado é recusado com `package_invalid` antes de construir. As duas escolhas vão na lista do contrato para o `vps-server-setup` confirmar (Phase 8).
- **Pergunta 9, troca do proxy:** o proxy só é trocado quando o digest dele muda (Phase 6).

## Repository evidence

- Production entry point:
  - **Core:** `apps/core/src/api/server-boot.ts`. Ele roda `loadCliConfig`, depois `buildCliServices` (`apps/core/src/cli/services-factory.ts`), depois `startApiServer` (`apps/core/src/api/server.ts`, `127.0.0.1:5181`). A composição é `buildServices` em `apps/core/src/api/services.ts`.
  - **Painel:** `apps/panel` em `output: 'standalone'`, servido por `next start` na porta 3003.
  - **Instalador:** `scripts/install.sh`, com 1.704 linhas na árvore de trabalho.
  - **Na VPS depois desta feature:** contêineres de core, painel, API do Play, proxy e banco da plataforma, criados pelo instalador. O Play desktop fala por `ssh -L` com `127.0.0.1:3004` e `127.0.0.1:3003`.
- Existing patterns to reuse:
  - **Ciclo de vida por portas e adaptadores:** `apps/core/src/lifecycle/ports.ts`. Todo o ciclo de vida chama o motor por `deps.pm2: Pm2AppWrapper`; esse é o ponto de troca para o motor Docker.
  - **Chamadas ao Docker sem shell:** `apps/core/src/docker/client.ts` usa `execFile` com lista de argumentos.
  - **Banco em contêiner com volume e rollback:** `apps/core/src/database-services/provisioner.ts`.
  - **Rotas por host que discam `127.0.0.1:<porta>`:** `apps/core/src/caddy/route-builder.ts`, aplicadas pela API de admin em socket Unix (`apps/core/src/caddy/admin-client.ts`, `scripts/caddy.json.stub`).
  - **Política de quedas de 5 em 60 s:** `apps/core/src/pm2-wrapper/crash-policy.ts`.
  - **Chamadas dos agendamentos ao app por `127.0.0.1:<porta>`:** `apps/core/src/background/app-route-caller.ts`.
  - **Faixas de porta:** `apps/core/src/port-allocator/pools.ts`.
  - **Painel falando com o core por `fetch` e `x-internal-auth`:** `apps/panel/lib/internal-api.ts`.
  - **Pacote do Catálogo:** `.tgz` com `manifest.json`, extraído por `apps/core/src/cli/runners/tar-extractor.ts`.
  - **Esquemas Zod do manifesto:** `packages/shared/src/manifest/schema-v2.ts`.
  - **Publicação de asset com sha256:** `.github/workflows/caddy-release.yml`.
  - **Bancada com systemd real:** `docker/dev-vps/`.
  - **Simulador do aioson.com e do Catálogo:** `docker/dev-vps/marketplace/server.mjs`.
- Test runner: `npm test` (`aioson detect:test-runner`), que roda `pnpm -r test` com o vitest de cada pacote. As fases usam `pnpm --filter ./apps/core exec vitest run <arquivos>`, `pnpm --filter ./apps/panel exec vitest run <arquivos>` e `pnpm --filter ./packages/shared exec vitest run <arquivos>`.
- Pré-requisitos fora do código, do dono do produto:
  - **Antes da Phase 1:** commitar o trabalho do `canal-repositorio` que está na árvore. É a correção de SF-10, com `scripts/app-runtime/` e `apps/core/src/app-runtime/`, que este plano usa como base e não reescreve. O commit é pelo `@committer`.
  - **Antes da Phase 3:**
    - criar `aioson/play-online` e `aioson/play-online-releases` (F3), com os pacotes do GHCR públicos e o segredo `RELEASES_TOKEN` no repositório que publica;
    - pôr o código do Auth em `aioson/auth`, hoje em `jaimevalasek/aioson-auth`;
    - fornecer uma VPS Plain OS de entrada com root e senha, e um domínio na Cloudflare.
  - **Antes da Phase 8:** o build do Play desktop com a tela "VPS" (`vps-server-setup`), para as provas no webview e no "Conectar".

## Engineering Controls

| Concern | Evidence / trigger | Planned control | Verification | Recovery |
|---|---|---|---|---|
| compatibility | O modo hospedagem roda a imagem `docker/release/Dockerfile` com PM2 dentro (`docker/release/entrypoint.sh` l.686, `docker/hosting/`), e a F18 o mantém no motor atual | Motor escolhido por `AIOSON_RUNTIME_ENGINE` em `apps/core/src/cli/config.ts`, com padrão `pm2`; o instalador da VPS grava `docker`. `docker/release/*`, `docker/hosting/*` e `.github/workflows/release-image.yml` ficam intactos; as imagens da VPS saem de `docker/vps/` | `pnpm --filter ./apps/hosting test` e `pnpm --filter ./apps/core exec vitest run tests/pm2-wrapper tests/lifecycle/install.test.ts` passam em toda fase | o padrão `pm2` deixa a hospedagem igual; reverter só o arquivo de composição |
| compatibility | `Pm2AppWrapper` é o tipo concreto em `InstallDeps`, `UpdateDeps`, `UninstallDeps`, `RestartDeps`, `DeployDeps`, `ResurrectDeps` e `RepositoryInstallDeps` | Extrair em `apps/core/src/lifecycle/ports.ts` a interface `AppProcessEngine` com os métodos que o ciclo de vida usa; `Pm2AppWrapper` a cumpre sem mudança e `DockerAppEngine` a implementa | `pnpm --filter ./apps/core exec tsc --noEmit` e os testes de ciclo de vida atuais passam sem editar asserções | tipo aditivo; voltar a assinatura |
| composition | A lição "Dependência opcional só instanciada em teste": um adaptador opcional nunca montado deixou uma capacidade morta em produção | Cada adaptador novo (motor, gerador de imagem, executor em contêiner, conciliador, loja de operações) é montado em `buildServices` e em `buildCliServices` no modo `docker`, e um teste de composição o confere | `pnpm --filter ./apps/core exec vitest run tests/api/services-composition.test.ts` com o modo `docker` | remover a montagem nova |
| authorization | O core com o socket do Docker equivale a root (opção A, risco aceito) | Só o contêiner do core monta `/var/run/docker.sock`. App, worker, banco, Redis e build nunca o recebem. Nomes de contêiner, rede e volume saem de `slug` validado. Toda chamada vai por `execFile` com lista de argumentos, nunca `sh -c` | `tests/docker/isolation-policy.test.ts` confere os argumentos de criação; AC-pdvb-43 na bancada | apagar o contêiner do app; o core não depende dele |
| isolation | Os apps chamam `/background/v1` no core (`apps/core/src/background/app-api-routes.ts`, `PLAY_BACKGROUND_URL`). No motor novo eles não alcançam o loopback do host, e RULE-pdvb-01 proíbe outro listener fora de `127.0.0.1` | O app usa `PLAY_BACKGROUND_URL=http://host.docker.internal/background/v1`, com `host-gateway`. O proxy, que já escuta em 80, tem uma rota para esse host e esse caminho, presa por `remote_ip` às sub-redes das redes dos apps. Ela vai para um listener dedicado do core em `127.0.0.1:5182`, que só serve `/background/v1` | `tests/caddy/background-gateway.test.ts`; na bancada, a rota responde ao app, não responde de fora com o mesmo `Host` e não abre a tRPC | tirar a rota; o app perde só as filas |
| secrets | SRC-002 §3 e §7; RULE-pdvb-03 | `secrets.env` e `reconnect.env` são lidos, aplicados e apagados. A credencial do Play fica só como sha256 num arquivo de root montado somente leitura na API do Play. O registro do instalador tem modo `0600`. Senhas de banco e Redis só vão para o arquivo de ambiente do contêiner | `tests/play-api/secrets-redaction.test.ts`, `tests/install/driven-installer.test.ts` e busca dos valores plantados no registro da bancada | trocar a credencial pelo "Reconectar" |
| data / migration | Novos `play` em `AppInstallSource`, `project_key`, `project_label`, endereços da plataforma e amostras de métricas. Há três pastas de migração: `migrations`, `migrations-mysql` e `migrations-postgresql` | Uma migração `0036_play_desktop_bridge` aditiva (valor novo de enum, colunas anuláveis, uma tabela) nos três diretórios. `schema.postgresql.prisma` é gerado por `scripts/gen-postgres-schema.mjs` | jobs `migrations-mysql` e `migrations-postgres` de `.github/workflows/ci.yml` + RG-migrate | a volta da Phase 6 restaura a cópia do banco; a migração não apaga dado |
| concurrency | `operation_busy` no §6; o `AppOperationGuard` atual só trava por app e depende do broker | Uma trava da VPS inteira em `apps/core/src/operations/operation-store.ts`, em arquivo com renomeação atômica sob `/var/lib/aioson-play-online/operations`. Ela vale para publicar, atualizar o Play Online, remover e para as instalações, atualizações e remoções começadas no painel (RULE-pdvb-22). Ao subir, o core marca `failed` a operação sem executor vivo e libera a trava (BR-pdvb-23); a operação do atualizador do host leva um batimento próprio | `tests/operations/operation-store.test.ts`; smoke reiniciando o core no meio de uma publicação | apagar o arquivo de trava só pelo próprio core, nunca à mão |
| failure / retry | Uma VPS nova costuma ter o apt ocupado no primeiro boot; o Play apaga o `status.json` a cada tentativa (F14) | Cada etapa do instalador é idempotente e grava o próprio andamento fora do `status.json`, com a marca incompleta. O apt espera um tempo limitado antes de `apt_locked`. A conferência de servidor limpo aceita o que a marca incompleta registra | `tests/install/driven-installer.test.ts`; smoke com o `dpkg` travado e falha forçada depois de `docker` | relançar com `--resume-from` |
| observability | `GET /operations/{id}` mostra etapas; a atualização troca o próprio core | Etapas e `reason_code` gravados na operação; o registro da construção fica junto da operação. A API do Play roda num contêiner separado do core e lê as operações direto do arquivo | `tests/play-api/update.test.ts`; sonda de `GET /operations/{id}` durante a troca do core | nenhuma; leitura pura |
| performance / memory | Pergunta 8: uma VPS de 2 GB com tudo em contêiner e uma construção rodando | Os contêineres do Auth e do portal só nascem quando o endereço deles é escolhido. Um banco e um Redis por app, sem publicar porta. A medição da Phase 3 fixa `min_memory_mb`, `min_disk_free_mb` e o limiar do swap | medição registrada no QA (AC-pdvb-09) | subir o mínimo do manifesto na versão seguinte |
| log rotation | RULE-pdvb-13: 7 dias ou 100 MB; o driver `json-file` do Docker não gira por idade | Driver `journald` em todo contêiner, com um drop-in do journald gravado pelo instalador (`MaxRetentionSec=7day`, `SystemMaxFileSize=100M`). `docker logs` continua lendo o registro | `tests/docker/app-engine.test.ts` (argumentos) + inspeção na bancada | voltar o drop-in |
| dependency | O `app-config.yaml` (item 14 do contrato) e o `multipart` do `POST /publish` não têm leitor no core; o Docker do Ubuntu publica portas em `127.0.0.1` com o furo corrigido só no Engine 28 | Duas dependências novas em `apps/core/package.json`: `yaml` e `@fastify/multipart`. O instalador usa o Docker Engine do repositório apt oficial com major fixo a partir de 28. A lista de IPs da Cloudflare fica versionada em código, com a data da fonte | `pnpm install --frozen-lockfile` no CI; `tests/install-wizard/cloudflare-probe.test.ts` | fixar a versão anterior no lockfile |
| line endings | Não há `.gitattributes`, e `core.autocrlf=true` grava CRLF nos `.sh` (registro operacional) | `scripts/release/build-release.mjs` remove CR do instalador montado e falha se sobrar algum. Os testes de shell passam o script por um leitor que tira CR | `tests/release/build-release.test.ts` | nenhuma |
| localization | O painel tem pt-BR e en (`apps/panel/i18n/messages/`), e o cartão da lista tem rótulos fixos em português | Todo texto novo do painel entra nos dois arquivos de mensagens; o rótulo de origem do cartão sai das mensagens | `tests/lib/app-origin.test.ts` confere as chaves nos dois idiomas | nenhuma |
| compatibility | `apps/panel/middleware.ts` grava o cookie de idioma com `Domain=.${PLAY_ONLINE_DOMAIN}`; `apps/panel/lib/github-oauth.ts` monta o retorno do GitHub em `play.${PLAY_ONLINE_DOMAIN}` | No motor Docker não há `PLAY_ONLINE_DOMAIN`: o cookie fica sem `Domain`, e o retorno do GitHub sai da origem pública do painel. Pelo túnel, o retorno depende de o GitHub aceitar o host, risco registrado | `tests/lib/tunnel-host-session.test.ts` | voltar a leitura da variável |

## Implementation Delta

| CAP | Action | Existing evidence | Exact paths | Required change |
|---|---|---|---|---|
| CAP-pdvb-engine | modify | `docker/client.ts` chama a CLI por `execFile`; `containers.ts` é interface de 4 linhas; `network.ts` só inspeciona e cria rede; o provisionador cria banco em contêiner com porta publicada e imagens fixas (`postgres:16-alpine`, `mysql:8`) | `apps/core/src/docker/client.ts`, `apps/core/src/docker/containers.ts`, `apps/core/src/docker/network.ts`, `apps/core/src/database-services/provisioner.ts` | Criar, iniciar, parar, inspecionar e remover contêiner com limite, rede por app, `journald` e rótulos; banco na rede do app sem porta publicada, na versão do vínculo do Play e pelo digest fixado |
| CAP-pdvb-engine | modify | O ciclo de vida recebe `Pm2AppWrapper` em todas as dependências (`install.ts:565`, `update.ts:156`, `restart.ts:85`, `deploy.ts:235`, `resurrect.ts:58`, `repository-install.ts:266`) | `apps/core/src/lifecycle/ports.ts`, `apps/core/src/lifecycle/install.ts`, `apps/core/src/lifecycle/update.ts`, `apps/core/src/lifecycle/restart.ts`, `apps/core/src/lifecycle/resurrect.ts`, `apps/core/src/lifecycle/deploy.ts`, `apps/core/src/lifecycle/repository-install.ts`, `apps/core/src/install-wizard/install-runner.ts` | Tipar pelo motor `AppProcessEngine`. No modo `docker`, o passo `npm_ci` vira a construção da imagem; migrações e seed rodam num contêiner avulso; o `resurrect` sobe os apps que estavam no ar |
| CAP-pdvb-engine | modify | Workers são processos PM2 (`worker-supervisor.ts:319`, `pm2.startWorkers`); `PLAY_BACKGROUND_URL` aponta para `127.0.0.1:<core>`; a API de filas está na mesma porta 5181 | `apps/core/src/background/worker-supervisor.ts`, `apps/core/src/background/app-secret.ts`, `apps/core/src/api/server.ts` | Worker em contêiner da imagem do app, com a mesma política de quedas; URL das filas pelo proxy; listener dedicado `127.0.0.1:5182` só para `/background/v1` |
| CAP-pdvb-engine | modify | A composição monta o broker PM2 (`services-factory.ts`, `AppRuntimePm2Client`) e a saúde lê `pm2.describe` (`installation-health.ts:153`); o registro vem de arquivo (`log-reader.ts`) | `apps/core/src/api/services.ts`, `apps/core/src/api/server-boot.ts`, `apps/core/src/cli/services-factory.ts`, `apps/core/src/cli/config.ts`, `apps/core/src/api/installation-health.ts`, `apps/core/src/api/log-reader.ts` | `AIOSON_RUNTIME_ENGINE=docker` monta o motor Docker, o conciliador e a loja de operações; a saúde mostra o Docker; o registro vem de `docker logs --tail` |
| CAP-pdvb-engine | modify | O banco do app é criado num servidor do sistema pelo db-helper (`app-database-service.ts`); o Redis é um servidor do sistema com ACL `{slug}:*` (`app-redis-service.ts`) | `apps/core/src/app-database/app-database-service.ts`, `apps/core/src/app-redis/app-redis-service.ts` | No modo `docker`, banco e Redis do app são contêineres da rede do app; os dumps antes de remover continuam (RULE-bgr-08) |
| CAP-pdvb-engine | create | `containers.ts` e `image-prune.ts` são só interfaces; não há motor, conciliador, executor em contêiner, trava de imagens nem rota das filas para apps | `apps/core/src/docker/app-engine.ts`, `apps/core/src/docker/state-reconciler.ts`, `apps/core/src/docker/container-script-runner.ts`, `apps/core/src/docker/image-lock.ts`, `apps/core/src/caddy/background-gateway.ts` | `DockerAppEngine`; conciliador por `docker events` e `inspect`, com o `CrashPolicy` reaproveitado; executor de comandos num contêiner avulso; leitura dos digests fixados da versão; rota das filas presa por `remote_ip` |
| CAP-pdvb-engine | create | Os testes do motor atual só cobrem PM2 (`tests/pm2-wrapper/*.test.ts`, `tests/lifecycle/install.test.ts`) | `apps/core/tests/docker/app-engine.test.ts`, `apps/core/tests/docker/state-reconciler.test.ts`, `apps/core/tests/docker/container-script-runner.test.ts`, `apps/core/tests/caddy/background-gateway.test.ts`, `apps/core/tests/lifecycle/install-docker-engine.test.ts`, `apps/core/tests/lifecycle/channels-docker-engine.test.ts` | Argumentos de criação, quedas, estado real, migração em contêiner, rota das filas, os três canais e o reinício |
| CAP-pdvb-engine | reuse | `buildReverseProxyRoute` disca `127.0.0.1:<porta>`; `resolveAppTarget` chama `http://127.0.0.1:<porta>`; a faixa `marketplace` é 3300 a 3499; `DockerRuntimeChecker` confere versão e rede | `apps/core/src/caddy/route-builder.ts`, `apps/core/src/background/app-route-caller.ts`, `apps/core/src/port-allocator/pools.ts`, `apps/core/src/docker/runtime-checks.ts` | O contêiner do app publica a porta só em `127.0.0.1:<porta alocada>`, e rotas e agendamentos seguem iguais |
| CAP-pdvb-app-image | create | `install.ts:384-395` roda `npm ci`; `builders/dockerfile.ts` só roda `docker build` sobre um Dockerfile pronto; não há pacote de exemplo para pnpm nem yarn | `apps/core/src/docker/app-image.ts`, `apps/core/tests/docker/app-image.test.ts`, `scripts/testing/play-packages.mjs` | Gerar o Dockerfile pelo manifesto e pelo lockfile (npm, pnpm ou yarn), construir com o registro guardado na operação, falhar em `package_invalid` sem tocar a versão no ar; gerador dos pacotes de exemplo e do app sonda de isolamento |
| CAP-pdvb-image-cleanup | modify | `docker/image-prune.ts` é a interface `DockerPrunePreview`; `system-tasks.ts` já agenda `dumps_retention` e `runs_retention` | `apps/core/src/docker/image-prune.ts`, `apps/core/src/background/system-tasks.ts` | Limpar imagens e cache de construção que não são a atual nem a anterior de nenhum app, nunca volume, informando o espaço liberado; tarefa periódica e depois de publicar |
| CAP-pdvb-image-cleanup | create | Sem teste de limpeza | `apps/core/tests/docker/image-prune.test.ts` | Volume com SQLite intacto depois da limpeza (RULE-pdvb-08) |
| CAP-pdvb-release | create | `docker/release/Dockerfile` serve a hospedagem com PM2 dentro; `release-image.yml` não publica manifesto, instalador nem sha256; `caddy-release.yml` já publica binário com `.sha256` | `docker/vps/Dockerfile`, `docker/vps/Dockerfile.dockerignore`, `docker/vps/auth.Dockerfile`, `docker/vps/proxy.Dockerfile`, `.github/workflows/release-vps.yml`, `scripts/release/build-release.mjs`, `scripts/release/measured-lists.json`, `apps/core/tests/release/build-release.test.ts` | Imagens por alvo (core, painel, portal), Auth a partir do código de `aioson/auth`, proxy com os plugins; o workflow publica as imagens, fixa os digests no instalador, gera `play-online-manifest.json` com `schema: 1` e o sha256 em `aioson/play-online-releases` |
| CAP-pdvb-release | reuse | `scripts/caddy-build/build.sh` monta o Caddy com os plugins de DNS (`VERSIONS.txt`) | `scripts/caddy-build/build.sh` | A imagem do proxy usa o mesmo build |
| CAP-pdvb-driven-install | modify | `install.sh` roda interativo, compila no servidor, instala PM2, MariaDB do sistema e Caddy por binário, liga o painel em todas as interfaces e não lê `os-release`; `uninstall.sh` desfaz o mundo PM2 | `scripts/install.sh`, `scripts/uninstall.sh` | Instalador do motor Docker: modo conduzido, seis etapas do contrato no `status.json`, andamento próprio, marca incompleta, conferências, imagens por digest, contêineres da plataforma no loopback, código de entrega antes de o painel escutar, marca final, instalação manual e modo de atualização; desinstalação do motor Docker |
| CAP-pdvb-driven-install | modify | A bancada atual compartilha o Docker do host e já traz MariaDB e PM2 instalados (`docker/dev-vps/Dockerfile`), e seria recusada como servidor sujo; o CI só confere com shellcheck os scripts atuais (`ci.yml:15-25`) | `docker/dev-vps/README.md`, `.github/workflows/ci.yml` | Seção da bancada Plain OS; shellcheck do instalador, da CLI do host e das unidades novas |
| CAP-pdvb-driven-install | reuse | `scripts/caddy.json.stub` põe o admin do Caddy no socket Unix com modo `0660` | `scripts/caddy.json.stub` | Configuração inicial do contêiner do proxy |
| CAP-pdvb-driven-install | create | Não há bancada Plain OS, driver que faça o papel do Play, testes do instalador, CLI do host nem contrato de runtime desta feature | `docker/dev-vps/plain-os.Dockerfile`, `docker/dev-vps/docker-compose.plain.yml`, `scripts/testing/vps-bridge-bench.mjs`, `scripts/vps/aioson-play-online`, `apps/core/tests/install/driven-installer.test.ts`, `.aioson/plans/play-desktop-vps-bridge/harness-contract.json` | Bancada com systemd, sshd, Docker próprio e um registro local; driver que repete o §3 do contrato pelo SSH; CLI do host com a aplicação dos segredos; testes do `status.json`, da retomada e das conferências; RG-build, RG-migrate, RG-boot e RG-smoke |
| CAP-pdvb-hardening | modify | `install.sh` não tem ufw, fail2ban, unattended-upgrades nem swap (nenhuma ocorrência) | `scripts/install.sh` | Etapa `protect`: firewall com 22, 80 e 443 sem furo de contêiner, bloqueio por tempo limitado que ignora a chave do Play, atualizações automáticas e swap abaixo do limiar medido |
| CAP-pdvb-hardening | create | Sem teste de proteção | `apps/core/tests/install/hardening.test.ts` | Regras geradas, limiar do swap e falha em `firewall_failed` |
| CAP-pdvb-tunnel-api | create | A única API é a tRPC interna em `127.0.0.1:5181`; a porta 3004 não aparece em `apps/`; não há métrica de 7 dias nem leitura do manifesto da versão | `apps/core/src/play-api/server.ts`, `apps/core/src/play-api/server-boot.ts`, `apps/core/src/play-api/credential.ts`, `apps/core/src/play-api/errors.ts`, `apps/core/src/play-api/core-client.ts`, `apps/core/src/play-api/routes/status.ts`, `apps/core/src/play-api/routes/apps.ts`, `apps/core/src/play-api/routes/data.ts`, `apps/core/src/play-api/routes/operations.ts`, `apps/core/src/operations/operation-store.ts`, `apps/core/src/maintenance/metrics-history.ts`, `apps/core/src/maintenance/release-manifest.ts`, `apps/core/src/api/routers/play-desktop.ts` | API do Play em contêiner próprio, `127.0.0.1:3004`, prefixo `/api/play-desktop/v1`, Bearer conferido por hash, erros `{code, detail}`, `schema` em toda resposta. Ela chama o core pela tRPC como o painel faz e lê as operações direto do arquivo |
| CAP-pdvb-tunnel-api | create | Sem testes da API do Play | `apps/core/tests/play-api/server.test.ts`, `apps/core/tests/play-api/status.test.ts`, `apps/core/tests/play-api/apps.test.ts`, `apps/core/tests/play-api/secrets-redaction.test.ts`, `apps/core/tests/operations/operation-store.test.ts`, `apps/core/tests/maintenance/metrics-history.test.ts`, `apps/core/tests/maintenance/release-manifest.test.ts` | 401, formato, cada rota, segredos ausentes, trava e operação cortada, métricas com histórico vazio e curto, manifesto com `schema` desconhecido |
| CAP-pdvb-tunnel-api | modify | `_root.ts` monta os routers da tRPC; `routers/apps.ts` lista, inicia e para apps; `package.json` não tem `yaml` nem `@fastify/multipart` | `apps/core/src/api/routers/_root.ts`, `apps/core/src/api/routers/apps.ts`, `apps/core/package.json` | Montar o router `playDesktop`; estado do app vindo do conciliador; dependências novas |
| CAP-pdvb-tunnel-api | reuse | `DockerResourceSnapshotReader` já lê uso de disco e memória | `apps/core/src/maintenance/resource-snapshot.ts` | Fonte das amostras do histórico de métricas |
| CAP-pdvb-app-removal | modify | `uninstall.ts` grava `dumpFiles` antes de remover o banco (RULE-bgr-08) mas não conhece SQLite em volume; `UninstallConfirm.tsx` pede o slug digitado e não diz que os bancos são copiados nem onde; o aviso depois da remoção tem a pasta fixa na mensagem | `apps/core/src/lifecycle/uninstall.ts`, `apps/panel/components/features/UninstallConfirm.tsx`, `apps/panel/lib/app-actions.ts`, `apps/panel/lib/uninstall-notice.ts`, `apps/panel/tests/lib/uninstall-confirm.test.ts` | Copiar PostgreSQL, MySQL, Redis e o SQLite antes de apagar contêineres, rede e volumes; parar sem apagar se a cópia falhar; devolver `backup_path` ou nulo; o modal diz o que é copiado, o que é apagado e onde fica a cópia |
| CAP-pdvb-app-removal | create | Sem teste de remoção no motor Docker nem roteiro de navegador da remoção | `apps/core/tests/lifecycle/uninstall-docker.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/app-removal.json` | Um app de cada banco, disco cheio e o modal confirmado e cancelado |
| CAP-pdvb-self-update | create | `lifecycle/update.ts` atualiza apps; não há atualização do Play Online nem gatilho no host | `apps/core/src/play-api/routes/update.ts`, `scripts/vps/aioson-play-online-update.path`, `scripts/vps/aioson-play-online-update.service`, `apps/core/tests/play-api/update.test.ts` | `POST /update` cria a operação e grava o pedido. Uma unidade `.path` do host dispara a atualização, que baixa e confere o instalador da versão nova e o roda em modo de atualização |
| CAP-pdvb-self-update | create | Não há comando do host que baixe e confira o instalador de uma versão nova | `scripts/vps/aioson-play-online` | Subcomando `self-update`, criado com a CLI do host na Phase 1 e estendido na Phase 6 |
| CAP-pdvb-self-update | modify | `install.sh` só instala | `scripts/install.sh` | Modo de atualização: copiar o banco do painel e o `aioson_auth`, baixar pelos digests, migrar, trocar core, painel, Auth e portal, trocar o proxy só se o digest mudar, trocar a API do Play por último sem soltar a porta, conferir saúde e voltar às imagens e às cópias se falhar |
| CAP-pdvb-reconnect | create | A CLI do core se chama `play-online` (`apps/core/package.json:11`); não há troca de chave, credencial nem senha de reserva | `scripts/vps/aioson-play-online`, `apps/core/tests/install/host-cli.test.ts` | `aioson-play-online reconnect --secrets-file`: confere a marca, troca a linha `aioson-play-desktop:*`, a credencial e a senha de reserva, apaga o arquivo e imprime `{"ok":true,"owner_user_id":"..."}` |
| CAP-pdvb-do-play-channel | create | O canal de entrega responde 503 e só aceita o Repositório (`apps/panel/app/api/deliveries/route.ts:52-58`); não há leitura do `app-config.yaml` nem cálculo de `needs` | `apps/core/src/play-channel/needs.ts`, `apps/core/src/play-channel/app-config.ts`, `apps/core/src/play-channel/publish.ts`, `apps/core/src/play-api/routes/publish.ts`, `apps/core/tests/play-channel/needs.test.ts`, `apps/core/tests/play-channel/publish.test.ts` | Conferência com os arquivos do projeto e os vínculos do Play; publicação sobre a mesma sequência do Catálogo, versionada por `project_key`; todos os códigos novos do canal |
| CAP-pdvb-do-play-channel | modify | A detecção lê o `provider` do Prisma e o `DATABASE_URL` do `.env.example` (`database-requirement.ts`, comentário l.7-9: "The manifest has no database field"); o Redis vem de `REDIS_URL` (`redis-requirement.ts`) | `apps/core/src/app-database/database-requirement.ts`, `apps/core/src/app-redis/redis-requirement.ts` | Aceitar `database.supported_drivers`, os vínculos do Play com motor e versão, SQLite, e a ordem do BR-pdvb-24 |
| CAP-pdvb-do-play-channel | modify | `enum AppInstallSource` tem só `marketplace` e `github` (`schema.prisma:43`); `Installation` (l.371) não guarda endereço da plataforma; não há amostra de métrica | `apps/core/prisma/schema.prisma`, `apps/core/prisma/schema.postgresql.prisma` | `play` no enum; `project_key` única e `project_label` em `App`; hosts do painel, do Auth e do portal em `Installation`; tabela `vps_metric_samples` |
| CAP-pdvb-do-play-channel | create | A última migração é `0035_app_redis` nos três diretórios | `apps/core/prisma/migrations/0036_play_desktop_bridge/migration.sql`, `apps/core/prisma/migrations-mysql/0036_play_desktop_bridge/migration.sql`, `apps/core/prisma/migrations-postgresql/0036_play_desktop_bridge/migration.sql` | Migração aditiva |
| CAP-pdvb-persistent-data | modify | `update.ts:20-27` move a pasta do app e só leva o `.env`; `docker/volumes.ts` confere uma pasta local; o manifesto não tem campo de pasta de dados | `apps/core/src/docker/volumes.ts`, `packages/shared/src/manifest/schema-v2.ts` | Volume nomeado por app; campo opcional `data_dirs` no manifesto, aditivo e aceito pelas versões `2.0` e `2.1` |
| CAP-pdvb-persistent-data | create | Não há resolução das pastas de dados nem do caminho do SQLite | `apps/core/src/docker/data-volumes.ts`, `apps/core/tests/docker/data-volumes.test.ts` | Pastas declaradas mais o arquivo do SQLite do `DATABASE_URL`, montados no volume; atualização troca a imagem sem tocar o volume |
| CAP-pdvb-domains | modify | `dns-probe.ts` devolve `wrong_ip` quando o A não bate (l.3, l.39); `proxy.ts` dá `invalid_hostname` (l.93) e `hostname_taken` (l.147-167); o fluxo de domínio mostra o erro num aviso só, no topo (`DomainConnectFlow.tsx`), e `bindDomainAction` marca `conflict` (`domain-actions.ts:308`) | `apps/core/src/install-wizard/dns-probe.ts`, `apps/core/src/caddy/proxy.ts`, `apps/panel/components/features/DomainConnectFlow.tsx`, `apps/panel/lib/domain-actions.ts`, `apps/core/tests/install-wizard/dns-probe.test.ts`, `apps/panel/tests/lib/domain-actions.test.ts` | Aceitar os IPs da Cloudflare; `host_in_use` e `host_invalid` pela API; erro junto do campo com o formato esperado e o caso do host de outro app |
| CAP-pdvb-domains | modify | `install.sh` grava as rotas `play.`, a raiz e `*.` na instalação (`setup_caddy_full_routing`, l.1428-1506) e a do Auth em `auth.` (l.1221); a tela de configurações não tem endereço da plataforma | `scripts/install.sh`, `apps/panel/app/(panel)/settings/page.tsx` | Nenhuma rota da plataforma na instalação; cartão de endereços do Auth e do portal em Configurações |
| CAP-pdvb-domains | create | Não há lista de IPs da Cloudflare, endereços sob demanda nem cartão de endereços | `apps/core/src/install-wizard/cloudflare-ranges.ts`, `apps/core/src/caddy/platform-addresses.ts`, `apps/core/src/api/routers/platform-addresses.ts`, `apps/panel/components/features/PlatformAddressesCard.tsx`, `apps/panel/lib/platform-address-actions.ts`, `apps/core/tests/install-wizard/cloudflare-probe.test.ts`, `apps/core/tests/caddy/platform-addresses.test.ts`, `apps/panel/tests/lib/domain-connect-validation.test.ts`, `apps/panel/tests/lib/platform-addresses-card.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/domain-connect.json` | Auth e portal ganham contêiner e rota só com endereço escolhido; o Auth responde com o painel fechado |
| CAP-pdvb-panel-access | modify | `middleware.ts` grava o cookie de idioma com `Domain=.${PLAY_ONLINE_DOMAIN}`; `github-oauth.ts` monta o retorno em `play.${PLAY_ONLINE_DOMAIN}` ou `http://localhost:3003`; `session-cookie-scope.test.ts` cobre o escopo atual | `apps/panel/middleware.ts`, `apps/panel/lib/github-oauth.ts`, `apps/panel/tests/lib/session-cookie-scope.test.ts` | Sem `Domain` quando não há domínio da plataforma; retorno do GitHub pela origem pública do painel |
| CAP-pdvb-panel-access | reuse | A sessão é `__Host-`, `Secure` e sem `Domain` em produção (`session.ts:39-49`) | `apps/panel/lib/session.ts` | Um nome `.localhost` por VPS isola a sessão sem mudar o cookie |
| CAP-pdvb-panel-access | create | Não há abertura do painel na internet com certificado antes, nem comando da CLI para isso | `apps/core/src/caddy/panel-internet.ts`, `apps/core/src/play-api/routes/panel-internet.ts`, `apps/core/src/cli/commands/panel-internet.ts`, `apps/core/tests/caddy/panel-internet.test.ts`, `apps/panel/tests/lib/tunnel-host-session.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/panel-tunnel-two-vps.json` | O primeiro pedido recusa com `certificate_missing` e põe a rota de emissão sem servir o painel; o seguinte abre; `DELETE` fecha; a mesma regra pela CLI na instalação manual |
| CAP-pdvb-security-gate | create | O isolamento em andamento é por PM2 e broker (`scripts/app-runtime/broker.cjs`); não há teste de isolamento de contêiner | `apps/core/tests/docker/isolation-policy.test.ts` | App, worker e build sem socket do Docker, sem rede da plataforma e sem rede de outro app |
| CAP-pdvb-security-gate | modify | O segredo do webhook nunca é gerado, e a entrega responde 503 (`deliveries/route.ts:52-58`) | `scripts/install.sh` | A instalação gera `DELIVERY_WEBHOOK_SECRET` |
| CAP-pdvb-plan-continuity | reuse | O direito a apps do Catálogo é conferido só na instalação e na atualização (`marketplace-client.ts`, RULE-lpw-09) | `apps/core/src/install-wizard/marketplace-client.ts` | A mesma regra no motor novo |
| CAP-pdvb-plan-continuity | create | Não há prova de que o "Do Play" e a API do Play não consultam plano | `apps/core/tests/play-channel/no-plan-check.test.ts` | Publicar, operar e ler a situação com a conta vencida, sem chamada ao aioson.com |
| CAP-pdvb-contract-sync | create | Nada aqui lê nem grava `schema`; o contrato só existe como cópia em `researchs/` | `packages/shared/src/play-contract/schemas.ts`, `packages/shared/src/play-contract/index.ts`, `packages/shared/tests/play-contract/schemas.test.ts` | Esquemas Zod do manifesto, da marca, do `status.json`, da marca incompleta e das respostas da API, todos com `schema`; versão desconhecida recusada |
| CAP-pdvb-contract-sync | modify | `packages/shared/src/index.ts` reexporta os módulos; a cópia do contrato em `researchs/` é a de 28/11 | `packages/shared/src/index.ts`, `researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md` | Reexportar o contrato; atualizar a cópia com a versão nova e o hash |
| CAP-pdvb-panel-channel-view | modify | `resolveAppChannelCards` devolve `showUpdate` para tudo que não é `github` (`app-channel-cards.ts`); o cartão da lista não lê `installSource` e tem rótulos fixos (`AppLauncherTile.tsx`); a lista lê o Prisma direto (`apps/page.tsx`) | `apps/panel/lib/app-channel-cards.ts`, `apps/panel/components/features/AppLauncherTile.tsx`, `apps/panel/app/(panel)/apps/page.tsx`, `apps/panel/i18n/messages/pt-BR.json`, `apps/panel/i18n/messages/en.json`, `apps/panel/tests/lib/deploy-channel-card.test.ts` | `play` não mostra nem entregas nem atualização; a lista mostra a origem pelas mensagens; o detalhe do app, que fica na rota dinâmica `apps/[slug]/page.tsx` sob o grupo `(panel)`, renderiza o aviso "Do Play" e o rótulo do projeto |
| CAP-pdvb-panel-channel-view | create | Não há selo de origem nem aviso do Play desktop | `apps/panel/components/features/AppOriginBadge.tsx`, `apps/panel/components/features/PlayOriginNotice.tsx`, `apps/panel/tests/lib/app-origin.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/do-play-app-detail.json` | Selo nos dois idiomas; aviso que diz que as versões vêm do Play desktop e que variáveis, domínio e limites seguem editáveis |

## Cross-repository delta (aioson-play)

| CAP | Action | Existing evidence | Exact paths | Required change |
|---|---|---|---|---|
| CAP-pdvb-contract-sync | modify | O contrato do Play desktop está na versão de 28/11, sem as 14 mudanças | .aioson/docs/integrations/play-online-vps-contract.md | As 14 mudanças de "Mudanças no contrato" do PRD, as escolhas do seed e o resultado da Pergunta 3, com o `schema` novo. A edição é acertada com o `vps-server-setup` (Pergunta aberta 5 do PRD) |

## Capability Delivery Plan

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pdvb-engine | 1, 2, 5 | `apps/core/src/docker/client.ts`, `apps/core/src/docker/containers.ts`, `apps/core/src/docker/network.ts`, `apps/core/src/database-services/provisioner.ts`, `apps/core/src/lifecycle/ports.ts`, `apps/core/src/lifecycle/install.ts`, `apps/core/src/lifecycle/update.ts`, `apps/core/src/lifecycle/restart.ts`, `apps/core/src/lifecycle/resurrect.ts`, `apps/core/src/lifecycle/deploy.ts`, `apps/core/src/lifecycle/repository-install.ts`, `apps/core/src/install-wizard/install-runner.ts`, `apps/core/src/background/worker-supervisor.ts`, `apps/core/src/background/app-secret.ts`, `apps/core/src/api/server.ts`, `apps/core/src/api/services.ts`, `apps/core/src/api/server-boot.ts`, `apps/core/src/cli/services-factory.ts`, `apps/core/src/cli/config.ts`, `apps/core/src/api/installation-health.ts`, `apps/core/src/api/log-reader.ts`, `apps/core/src/app-database/app-database-service.ts`, `apps/core/src/app-redis/app-redis-service.ts`, `apps/core/src/docker/app-engine.ts`, `apps/core/src/docker/state-reconciler.ts`, `apps/core/src/docker/container-script-runner.ts`, `apps/core/src/docker/image-lock.ts`, `apps/core/src/caddy/background-gateway.ts`, `apps/core/tests/docker/app-engine.test.ts`, `apps/core/tests/docker/state-reconciler.test.ts`, `apps/core/tests/docker/container-script-runner.test.ts`, `apps/core/tests/caddy/background-gateway.test.ts`, `apps/core/tests/lifecycle/install-docker-engine.test.ts`, `apps/core/tests/lifecycle/channels-docker-engine.test.ts`, `apps/core/src/caddy/route-builder.ts`, `apps/core/src/background/app-route-caller.ts`, `apps/core/src/port-allocator/pools.ts`, `apps/core/src/docker/runtime-checks.ts` | `pnpm --filter ./apps/core exec vitest run tests/docker tests/caddy/background-gateway.test.ts tests/lifecycle/install-docker-engine.test.ts tests/lifecycle/channels-docker-engine.test.ts tests/api/services-composition.test.ts` + `node scripts/testing/vps-bridge-bench.mjs --scenario=channels` e `--scenario=reboot` |
| CAP-pdvb-app-image | 2 | `apps/core/src/docker/app-image.ts`, `apps/core/tests/docker/app-image.test.ts`, `scripts/testing/play-packages.mjs` | `pnpm --filter ./apps/core exec vitest run tests/docker/app-image.test.ts` + `node scripts/testing/vps-bridge-bench.mjs --scenario=publish` com os pacotes npm, pnpm e yarn |
| CAP-pdvb-image-cleanup | 6 | `apps/core/src/docker/image-prune.ts`, `apps/core/src/background/system-tasks.ts`, `apps/core/tests/docker/image-prune.test.ts` | `pnpm --filter ./apps/core exec vitest run tests/docker/image-prune.test.ts` + `node scripts/testing/vps-bridge-bench.mjs --scenario=cleanup` |
| CAP-pdvb-release | 1, 3, 8 | `docker/vps/Dockerfile`, `docker/vps/Dockerfile.dockerignore`, `docker/vps/auth.Dockerfile`, `docker/vps/proxy.Dockerfile`, `.github/workflows/release-vps.yml`, `scripts/release/build-release.mjs`, `scripts/release/measured-lists.json`, `apps/core/tests/release/build-release.test.ts`, `scripts/caddy-build/build.sh` | `pnpm --filter ./apps/core exec vitest run tests/release/build-release.test.ts` + workflow `release-vps.yml` numa tag de teste + download anônimo numa VPS limpa |
| CAP-pdvb-driven-install | 1, 3, 7 | `scripts/install.sh`, `scripts/uninstall.sh`, `docker/dev-vps/README.md`, `.github/workflows/ci.yml`, `scripts/caddy.json.stub`, `docker/dev-vps/plain-os.Dockerfile`, `docker/dev-vps/docker-compose.plain.yml`, `scripts/testing/vps-bridge-bench.mjs`, `scripts/vps/aioson-play-online`, `apps/core/tests/install/driven-installer.test.ts`, `.aioson/plans/play-desktop-vps-bridge/harness-contract.json` | `pnpm --filter ./apps/core exec vitest run tests/install/driven-installer.test.ts` + `node scripts/testing/vps-bridge-bench.mjs --scenario=install`, `--scenario=resume`, `--scenario=manual` e `--scenario=uninstall` + `aioson harness:check . --feature=play-desktop-vps-bridge` |
| CAP-pdvb-hardening | 1 | `scripts/install.sh`, `apps/core/tests/install/hardening.test.ts` | `pnpm --filter ./apps/core exec vitest run tests/install/hardening.test.ts` + `node scripts/testing/vps-bridge-bench.mjs --scenario=protect` |
| CAP-pdvb-tunnel-api | 1, 2, 4 | `apps/core/src/play-api/server.ts`, `apps/core/src/play-api/server-boot.ts`, `apps/core/src/play-api/credential.ts`, `apps/core/src/play-api/errors.ts`, `apps/core/src/play-api/core-client.ts`, `apps/core/src/play-api/routes/status.ts`, `apps/core/src/play-api/routes/apps.ts`, `apps/core/src/play-api/routes/data.ts`, `apps/core/src/play-api/routes/operations.ts`, `apps/core/src/operations/operation-store.ts`, `apps/core/src/maintenance/metrics-history.ts`, `apps/core/src/maintenance/release-manifest.ts`, `apps/core/src/api/routers/play-desktop.ts`, `apps/core/tests/play-api/server.test.ts`, `apps/core/tests/play-api/status.test.ts`, `apps/core/tests/play-api/apps.test.ts`, `apps/core/tests/play-api/secrets-redaction.test.ts`, `apps/core/tests/operations/operation-store.test.ts`, `apps/core/tests/maintenance/metrics-history.test.ts`, `apps/core/tests/maintenance/release-manifest.test.ts`, `apps/core/src/api/routers/_root.ts`, `apps/core/src/api/routers/apps.ts`, `apps/core/package.json`, `apps/core/src/maintenance/resource-snapshot.ts` | `pnpm --filter ./apps/core exec vitest run tests/play-api tests/operations tests/maintenance` + `node scripts/testing/vps-bridge-bench.mjs --scenario=api` pelo túnel |
| CAP-pdvb-app-removal | 4 | `apps/core/src/lifecycle/uninstall.ts`, `apps/panel/components/features/UninstallConfirm.tsx`, `apps/panel/lib/app-actions.ts`, `apps/panel/lib/uninstall-notice.ts`, `apps/panel/tests/lib/uninstall-confirm.test.ts`, `apps/core/tests/lifecycle/uninstall-docker.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/app-removal.json` | `pnpm --filter ./apps/core exec vitest run tests/lifecycle/uninstall-docker.test.ts tests/lifecycle/uninstall.test.ts` + `pnpm --filter ./apps/panel exec vitest run tests/lib/uninstall-confirm.test.ts` + roteiro `app-removal.json` |
| CAP-pdvb-self-update | 6 | `apps/core/src/play-api/routes/update.ts`, `scripts/vps/aioson-play-online-update.path`, `scripts/vps/aioson-play-online-update.service`, `apps/core/tests/play-api/update.test.ts`, `scripts/install.sh`, `scripts/vps/aioson-play-online` | `pnpm --filter ./apps/core exec vitest run tests/play-api/update.test.ts` + `node scripts/testing/vps-bridge-bench.mjs --scenario=update` e `--scenario=update-rollback` com sonda contínua |
| CAP-pdvb-reconnect | 7 | `scripts/vps/aioson-play-online`, `apps/core/tests/install/host-cli.test.ts` | `pnpm --filter ./apps/core exec vitest run tests/install/host-cli.test.ts` + `node scripts/testing/vps-bridge-bench.mjs --scenario=reconnect` |
| CAP-pdvb-do-play-channel | 2, 4 | `apps/core/src/play-channel/needs.ts`, `apps/core/src/play-channel/app-config.ts`, `apps/core/src/play-channel/publish.ts`, `apps/core/src/play-api/routes/publish.ts`, `apps/core/tests/play-channel/needs.test.ts`, `apps/core/tests/play-channel/publish.test.ts`, `apps/core/src/app-database/database-requirement.ts`, `apps/core/src/app-redis/redis-requirement.ts`, `apps/core/prisma/schema.prisma`, `apps/core/prisma/schema.postgresql.prisma`, `apps/core/prisma/migrations/0036_play_desktop_bridge/migration.sql`, `apps/core/prisma/migrations-mysql/0036_play_desktop_bridge/migration.sql`, `apps/core/prisma/migrations-postgresql/0036_play_desktop_bridge/migration.sql` | `pnpm --filter ./apps/core exec vitest run tests/play-channel` + jobs de migração do CI + `node scripts/testing/vps-bridge-bench.mjs --scenario=publish` |
| CAP-pdvb-persistent-data | 4 | `apps/core/src/docker/volumes.ts`, `packages/shared/src/manifest/schema-v2.ts`, `apps/core/src/docker/data-volumes.ts`, `apps/core/tests/docker/data-volumes.test.ts` | `pnpm --filter ./apps/core exec vitest run tests/docker/data-volumes.test.ts` + `pnpm --filter ./packages/shared exec vitest run tests/manifest` + `node scripts/testing/vps-bridge-bench.mjs --scenario=sqlite-updates` |
| CAP-pdvb-domains | 3 | `apps/core/src/install-wizard/dns-probe.ts`, `apps/core/src/caddy/proxy.ts`, `apps/panel/components/features/DomainConnectFlow.tsx`, `apps/panel/lib/domain-actions.ts`, `apps/core/tests/install-wizard/dns-probe.test.ts`, `apps/panel/tests/lib/domain-actions.test.ts`, `scripts/install.sh`, `apps/panel/app/(panel)/settings/page.tsx`, `apps/core/src/install-wizard/cloudflare-ranges.ts`, `apps/core/src/caddy/platform-addresses.ts`, `apps/core/src/api/routers/platform-addresses.ts`, `apps/panel/components/features/PlatformAddressesCard.tsx`, `apps/panel/lib/platform-address-actions.ts`, `apps/core/tests/install-wizard/cloudflare-probe.test.ts`, `apps/core/tests/caddy/platform-addresses.test.ts`, `apps/panel/tests/lib/domain-connect-validation.test.ts`, `apps/panel/tests/lib/platform-addresses-card.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/domain-connect.json` | `pnpm --filter ./apps/core exec vitest run tests/install-wizard tests/caddy/platform-addresses.test.ts` + `pnpm --filter ./apps/panel exec vitest run tests/lib/domain-actions.test.ts tests/lib/domain-connect-validation.test.ts tests/lib/platform-addresses-card.test.ts` + roteiro `domain-connect.json` + domínio real na Cloudflare |
| CAP-pdvb-panel-access | 7 | `apps/panel/middleware.ts`, `apps/panel/lib/github-oauth.ts`, `apps/panel/tests/lib/session-cookie-scope.test.ts`, `apps/panel/lib/session.ts`, `apps/core/src/caddy/panel-internet.ts`, `apps/core/src/play-api/routes/panel-internet.ts`, `apps/core/src/cli/commands/panel-internet.ts`, `apps/core/tests/caddy/panel-internet.test.ts`, `apps/panel/tests/lib/tunnel-host-session.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/panel-tunnel-two-vps.json` | `pnpm --filter ./apps/core exec vitest run tests/caddy/panel-internet.test.ts` + `pnpm --filter ./apps/panel exec vitest run tests/lib/tunnel-host-session.test.ts tests/lib/session-cookie-scope.test.ts` + roteiro `panel-tunnel-two-vps.json` + webview do Play desktop |
| CAP-pdvb-security-gate | 2, 8 | `apps/core/tests/docker/isolation-policy.test.ts`, `scripts/install.sh` | `pnpm --filter ./apps/core exec vitest run tests/docker/isolation-policy.test.ts` + `node scripts/testing/vps-bridge-bench.mjs --scenario=isolation` + relatório de QA do `auth-servico-embarcado` |
| CAP-pdvb-plan-continuity | 5 | `apps/core/src/install-wizard/marketplace-client.ts`, `apps/core/tests/play-channel/no-plan-check.test.ts` | `pnpm --filter ./apps/core exec vitest run tests/play-channel/no-plan-check.test.ts tests/install-wizard/marketplace-client.test.ts` + conta vencida no simulador |
| CAP-pdvb-contract-sync | 1, 8 | `packages/shared/src/play-contract/schemas.ts`, `packages/shared/src/play-contract/index.ts`, `packages/shared/tests/play-contract/schemas.test.ts`, `packages/shared/src/index.ts`, `researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md` | `pnpm --filter ./packages/shared exec vitest run tests/play-contract` + inspeção dos dois contratos no QA |
| CAP-pdvb-panel-channel-view | 2 | `apps/panel/lib/app-channel-cards.ts`, `apps/panel/components/features/AppLauncherTile.tsx`, `apps/panel/app/(panel)/apps/page.tsx`, `apps/panel/i18n/messages/pt-BR.json`, `apps/panel/i18n/messages/en.json`, `apps/panel/tests/lib/deploy-channel-card.test.ts`, `apps/panel/components/features/AppOriginBadge.tsx`, `apps/panel/components/features/PlayOriginNotice.tsx`, `apps/panel/tests/lib/app-origin.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/do-play-app-detail.json` | `pnpm --filter ./apps/panel exec vitest run tests/lib/app-origin.test.ts tests/lib/deploy-channel-card.test.ts` + roteiro `do-play-app-detail.json` no painel servido |

## Acceptance-to-phase coverage

| Phase | AC |
|---|---|
| 1 | AC-pdvb-04, AC-pdvb-10, AC-pdvb-11, AC-pdvb-12, AC-pdvb-13, AC-pdvb-14, AC-pdvb-15, AC-pdvb-17, AC-pdvb-18, AC-pdvb-19, AC-pdvb-20, AC-pdvb-21, AC-pdvb-41, AC-pdvb-46 |
| 2 | AC-pdvb-02, AC-pdvb-05, AC-pdvb-06, AC-pdvb-22, AC-pdvb-24, AC-pdvb-25, AC-pdvb-30, AC-pdvb-31, AC-pdvb-32, AC-pdvb-34 |
| 3 | AC-pdvb-08, AC-pdvb-09, AC-pdvb-36, AC-pdvb-37, AC-pdvb-44 |
| 4 | AC-pdvb-23, AC-pdvb-26, AC-pdvb-33, AC-pdvb-35 |
| 5 | AC-pdvb-01, AC-pdvb-40, AC-pdvb-45, AC-pdvb-48 |
| 6 | AC-pdvb-07, AC-pdvb-27, AC-pdvb-28 |
| 7 | AC-pdvb-16, AC-pdvb-29, AC-pdvb-38, AC-pdvb-39, AC-pdvb-47, AC-pdvb-49 |
| 8 | AC-pdvb-03, AC-pdvb-42, AC-pdvb-43 |

## Phase 1 — O Play instala o Play Online numa VPS limpa, protegida e ligada à conta, e lê a situação pelo túnel

- CAP/AC: CAP-pdvb-driven-install (AC-pdvb-10, AC-pdvb-11, AC-pdvb-12, AC-pdvb-13, AC-pdvb-14, AC-pdvb-15, AC-pdvb-17, AC-pdvb-46); CAP-pdvb-hardening (AC-pdvb-18, AC-pdvb-19); CAP-pdvb-tunnel-api (AC-pdvb-20, AC-pdvb-21); CAP-pdvb-engine (AC-pdvb-04); CAP-pdvb-contract-sync (AC-pdvb-41); CAP-pdvb-release (só a montagem para a bancada; AC-pdvb-08 fica na Phase 3).
- User-visible outcome: o driver da bancada faz o papel do Play pelo §3 do contrato. Ele grava os segredos pelo SSH, lança o instalador com `systemd-run` e derruba a sessão no meio. O `status.json` passa pelas seis etapas nomeadas até `succeeded`, a marca é gravada, e `GET /status` pelo túnel responde com a credencial do Play e recusa sem ela.
- Implementation:
  1. Imagens de `docker/vps/` por alvo. `build-release.mjs` publica num registro local da bancada e grava os digests no instalador montado.
  2. `install.sh` no motor Docker, com as etapas `prepare`, `docker`, `download`, `protect`, `account` e `verify`:
     - conferência de `os-release`, arquitetura, memória e disco, e de servidor limpo contra as listas;
     - Docker Engine do repositório oficial;
     - drop-in do journald;
     - contêineres de banco da plataforma, core, painel, API do Play e proxy, todos no loopback menos o proxy em 80 e 443;
     - proteção do servidor;
     - código de entrega reivindicado antes de o painel escutar;
     - segredo do webhook gerado (F13);
     - marca final.
  3. O `status.json` é regravado por renomeação, e o andamento e a marca incompleta ficam fora dele.
  4. `scripts/vps/aioson-play-online apply-secrets` aplica a senha de reserva, a chave marcada e o hash da credencial, e apaga o arquivo.
  5. API do Play com `GET /status`, histórico de métricas e a leitura do manifesto da versão; esquemas do contrato em `packages/shared`.
  6. `AIOSON_RUNTIME_ENGINE=docker` na configuração do core; a saúde da instalação mostra o Docker.
  7. DEV cria `.aioson/plans/play-desktop-vps-bridge/harness-contract.json`:
     - RG-build: imagens de `docker/vps/` e `build-release.mjs` no registro local;
     - RG-migrate: `prisma migrate deploy` no contêiner do core, contra MariaDB e PostgreSQL;
     - RG-boot: instalação conduzida na bancada Plain OS até `succeeded` e marca gravada;
     - RG-smoke: `GET /status` pelo túnel com a credencial, e 401 sem ela.

     Os quatro usam os caminhos normais desta fase, nunca uma imagem ou flag só de teste.
- Create/modify/reuse/retire: create `docker/vps/Dockerfile`, `docker/vps/Dockerfile.dockerignore`, `docker/vps/auth.Dockerfile`, `docker/vps/proxy.Dockerfile`, `scripts/release/build-release.mjs`, `scripts/release/measured-lists.json`, `apps/core/tests/release/build-release.test.ts`, `docker/dev-vps/plain-os.Dockerfile`, `docker/dev-vps/docker-compose.plain.yml`, `scripts/testing/vps-bridge-bench.mjs`, `scripts/vps/aioson-play-online`, `apps/core/tests/install/driven-installer.test.ts`, `apps/core/tests/install/hardening.test.ts`, `.aioson/plans/play-desktop-vps-bridge/harness-contract.json`, `apps/core/src/play-api/server.ts`, `apps/core/src/play-api/server-boot.ts`, `apps/core/src/play-api/credential.ts`, `apps/core/src/play-api/errors.ts`, `apps/core/src/play-api/core-client.ts`, `apps/core/src/play-api/routes/status.ts`, `apps/core/src/maintenance/metrics-history.ts`, `apps/core/src/maintenance/release-manifest.ts`, `apps/core/src/api/routers/play-desktop.ts`, `apps/core/tests/play-api/server.test.ts`, `apps/core/tests/play-api/status.test.ts`, `apps/core/tests/maintenance/metrics-history.test.ts`, `apps/core/tests/maintenance/release-manifest.test.ts`, `packages/shared/src/play-contract/schemas.ts`, `packages/shared/src/play-contract/index.ts`, `packages/shared/tests/play-contract/schemas.test.ts`; modify `scripts/install.sh`, `docker/dev-vps/README.md`, `.github/workflows/ci.yml`, `apps/core/src/cli/config.ts`, `apps/core/src/api/installation-health.ts`, `apps/core/src/api/routers/_root.ts`, `packages/shared/src/index.ts`; reuse `scripts/caddy-build/build.sh`, `scripts/caddy.json.stub`, `apps/core/src/maintenance/resource-snapshot.ts`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/install/driven-installer.test.ts tests/install/hardening.test.ts tests/release/build-release.test.ts tests/play-api/server.test.ts tests/play-api/status.test.ts tests/maintenance` e `pnpm --filter ./packages/shared exec vitest run tests/play-contract`.
  - **Runtime:** `node scripts/testing/vps-bridge-bench.mjs --scenario=install`, `--scenario=resume` e `--scenario=protect`, na bancada `docker/dev-vps/docker-compose.plain.yml`. No walkthrough: o instalador e a API do Play não têm página, e o painel desta fase não muda. Os cenários cobrem:
    - queda da sessão no meio;
    - falha forçada depois de `docker`;
    - `dpkg` travado;
    - `os-release` e servidor fora da lista;
    - código vencido e marca de outra conta;
    - varredura de portas repetida durante a instalação;
    - senha errada seguida e login pela chave;
    - busca dos segredos plantados no registro.
  - **Contrato de runtime:** `aioson harness:check . --feature=play-desktop-vps-bridge`.
- Done when: a bancada termina `succeeded` com a marca `0600` sem segredo, a varredura de fora só encontra 22, 80 e 443, o `/firstrun` nunca respondeu, `GET /status` devolve versão, dono, disco e memória pelo túnel, e cada falha simulada deixa o passo com o código do §6 e retoma pelo `--resume-from`.

## Phase 2 — A pessoa publica um app "Do Play" Node com PostgreSQL e o vê no ar no Play e no painel

- CAP/AC: CAP-pdvb-engine (AC-pdvb-02); CAP-pdvb-app-image (AC-pdvb-05, AC-pdvb-06); CAP-pdvb-do-play-channel (AC-pdvb-30, AC-pdvb-31, AC-pdvb-32); CAP-pdvb-tunnel-api (AC-pdvb-22, AC-pdvb-24, AC-pdvb-25); CAP-pdvb-panel-channel-view (AC-pdvb-34); CAP-pdvb-security-gate (isolamento do app e do build, conferido de novo na Phase 8).
- User-visible outcome: pelo túnel, a conferência antes de publicar lista o PostgreSQL com a origem e as variáveis que faltam. `POST /publish` constrói a imagem do pacote na VPS e cria o banco em contêiner. Depois roda as migrações, confere a saúde e põe o app no ar. `GET /apps` mostra o app `running`. No painel, a lista e o detalhe mostram a origem "Do Play", o rótulo do projeto e o aviso, sem os cartões de entregas e de atualização.
- Implementation:
  1. `AppProcessEngine` em `lifecycle/ports.ts` e `DockerAppEngine`:
     - rede por app;
     - porta publicada só em `127.0.0.1`;
     - `--memory` de 512 MB ou o limite do app;
     - reinício pela política de quedas do conciliador;
     - `journald`.
  2. Gerador de imagem I1, com o build pelo BuildKit sem socket montado e o registro guardado na operação.
  3. `ContainerScriptRunner` para `prisma migrate deploy`.
  4. Provisionador de banco na rede do app, pela versão do vínculo e pelo digest de `image-lock.ts`.
  5. Migração `0036`.
  6. Canal "Do Play" sobre a sequência de `LifecycleInstall`, com a trava da VPS e a operação em arquivo.
  7. Rotas `GET /apps`, ações, registro, `GET /publish/precheck` com corpo (item 14 do contrato), `POST /publish` multipart e `GET /operations/{id}`.
  8. Selo e aviso no painel.
  9. Composição do modo `docker` em `buildServices` e `buildCliServices`.
- Create/modify/reuse/retire: create `apps/core/src/docker/app-engine.ts`, `apps/core/src/docker/state-reconciler.ts`, `apps/core/src/docker/container-script-runner.ts`, `apps/core/src/docker/image-lock.ts`, `apps/core/src/docker/app-image.ts`, `apps/core/tests/docker/app-engine.test.ts`, `apps/core/tests/docker/state-reconciler.test.ts`, `apps/core/tests/docker/container-script-runner.test.ts`, `apps/core/tests/docker/app-image.test.ts`, `apps/core/tests/docker/isolation-policy.test.ts`, `apps/core/tests/lifecycle/install-docker-engine.test.ts`, `scripts/testing/play-packages.mjs`, `apps/core/src/play-channel/needs.ts`, `apps/core/src/play-channel/app-config.ts`, `apps/core/src/play-channel/publish.ts`, `apps/core/src/play-api/routes/publish.ts`, `apps/core/src/play-api/routes/apps.ts`, `apps/core/src/play-api/routes/operations.ts`, `apps/core/src/operations/operation-store.ts`, `apps/core/tests/play-channel/needs.test.ts`, `apps/core/tests/play-channel/publish.test.ts`, `apps/core/tests/play-api/apps.test.ts`, `apps/core/tests/play-api/secrets-redaction.test.ts`, `apps/core/tests/operations/operation-store.test.ts`, `apps/core/prisma/migrations/0036_play_desktop_bridge/migration.sql`, `apps/core/prisma/migrations-mysql/0036_play_desktop_bridge/migration.sql`, `apps/core/prisma/migrations-postgresql/0036_play_desktop_bridge/migration.sql`, `apps/panel/components/features/AppOriginBadge.tsx`, `apps/panel/components/features/PlayOriginNotice.tsx`, `apps/panel/tests/lib/app-origin.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/do-play-app-detail.json`; modify `apps/core/src/docker/client.ts`, `apps/core/src/docker/containers.ts`, `apps/core/src/docker/network.ts`, `apps/core/src/database-services/provisioner.ts`, `apps/core/src/lifecycle/ports.ts`, `apps/core/src/lifecycle/install.ts`, `apps/core/src/lifecycle/restart.ts`, `apps/core/src/app-database/app-database-service.ts`, `apps/core/src/app-database/database-requirement.ts`, `apps/core/src/api/services.ts`, `apps/core/src/api/server-boot.ts`, `apps/core/src/cli/services-factory.ts`, `apps/core/src/api/log-reader.ts`, `apps/core/src/api/routers/apps.ts`, `apps/core/package.json`, `apps/core/prisma/schema.prisma`, `apps/core/prisma/schema.postgresql.prisma`, `apps/panel/lib/app-channel-cards.ts`, `apps/panel/components/features/AppLauncherTile.tsx`, `apps/panel/app/(panel)/apps/page.tsx`, `apps/panel/i18n/messages/pt-BR.json`, `apps/panel/i18n/messages/en.json`, `apps/panel/tests/lib/deploy-channel-card.test.ts`; reuse `apps/core/src/caddy/route-builder.ts`, `apps/core/src/port-allocator/pools.ts`, `apps/core/src/docker/runtime-checks.ts`. O detalhe do app em `apps/[slug]/page.tsx` sob `(panel)` renderiza `PlayOriginNotice` e esconde os dois cartões pelo resultado de `resolveAppChannelCards`.
- Verification:
  - **Core:** `pnpm --filter ./apps/core exec vitest run tests/docker tests/play-channel tests/play-api tests/operations tests/lifecycle/install-docker-engine.test.ts tests/api/services-composition.test.ts`.
  - **Painel:** `pnpm --filter ./apps/panel exec vitest run tests/lib/app-origin.test.ts tests/lib/deploy-channel-card.test.ts`.
  - **Runtime, publicação:** `node scripts/testing/vps-bridge-bench.mjs --scenario=publish`, com:
    - os três pacotes de `play-packages.mjs`;
    - um pacote que falha a construção com a versão anterior no ar;
    - `project_key` inválida, nome repetido, falta de memória e app que não passa na saúde;
    - core reiniciado no meio de uma publicação;
    - contêiner morto por fora.
  - **Runtime, isolamento:** `--scenario=isolation`, com o app sonda.
  - **Runtime, painel:** `aioson browser:run . --script=.aioson/qa/walkthroughs/play-desktop-vps-bridge/do-play-app-detail.json --url=http://vps1.localhost:13003 --slug=play-desktop-vps-bridge`, com o túnel aberto pelo driver para o painel servido por `next start` no contêiner.
- Done when:
  - Os três pacotes sobem e passam na saúde.
  - A mesma `project_key` gera versão nova do mesmo `app_id`.
  - Cada recusa sai com o código do caso.
  - `GET /apps` mostra o estado real depois do `docker kill`.
  - O app sonda não alcança socket, plataforma nem outro app.
  - O painel servido mostra a origem e o aviso nos dois idiomas, sem ação de publicar versão.

## Phase 3 — A pessoa põe o domínio no app e o site abre com HTTPS, sem a plataforma ocupar endereço

- CAP/AC: CAP-pdvb-domains (AC-pdvb-36, AC-pdvb-37); CAP-pdvb-release (AC-pdvb-08, AC-pdvb-09); CAP-pdvb-driven-install (AC-pdvb-44).
- User-visible outcome: o host é posto pelo `PUT /apps/{id}/domain` ou pela tela de domínios, que mostra o formato esperado junto do campo. Um host de outro app é recusado. O DNS da Cloudflare com o proxy ligado conta como apontado, e o certificado sai com a nuvem cinza. Uma instalação nova não ocupa raiz nem subdomínio. O Auth e o portal só nascem com o endereço escolhido em Configurações, e o Auth responde com o painel fechado. Numa VPS real, do lançamento ao primeiro `200` pelo domínio leva até 30 minutos, com as imagens públicas do GHCR baixadas sem login.
- Implementation:
  1. Lista de IPs da Cloudflare na sonda.
  2. `host_in_use` e `host_invalid` mapeados na API do Play; erro junto do campo no fluxo de domínio.
  3. `install.sh` sem rotas da plataforma.
  4. `platform-addresses.ts` cria o contêiner e a rota do Auth ou do portal sob demanda.
  5. Cartão de endereços em Configurações; precheck lista `auth_address` faltando.
  6. Release `v0.x.y-rc.N` pelo `release-vps.yml` em `aioson/play-online-releases`.
  7. Medição numa VPS de entrada real (Plain OS), com provedor e data, gravada em `scripts/release/measured-lists.json`.
  8. Prova da renovação com a nuvem laranja e "Always Use HTTPS" (Pergunta 3).
- Create/modify/reuse/retire: create `apps/core/src/install-wizard/cloudflare-ranges.ts`, `apps/core/src/caddy/platform-addresses.ts`, `apps/core/src/api/routers/platform-addresses.ts`, `apps/panel/components/features/PlatformAddressesCard.tsx`, `apps/panel/lib/platform-address-actions.ts`, `apps/core/tests/install-wizard/cloudflare-probe.test.ts`, `apps/core/tests/caddy/platform-addresses.test.ts`, `apps/panel/tests/lib/domain-connect-validation.test.ts`, `apps/panel/tests/lib/platform-addresses-card.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/domain-connect.json`, `.github/workflows/release-vps.yml`; modify `apps/core/src/install-wizard/dns-probe.ts`, `apps/core/src/caddy/proxy.ts`, `apps/panel/components/features/DomainConnectFlow.tsx`, `apps/panel/lib/domain-actions.ts`, `apps/core/tests/install-wizard/dns-probe.test.ts`, `apps/panel/tests/lib/domain-actions.test.ts`, `scripts/install.sh`, `apps/panel/app/(panel)/settings/page.tsx`, `apps/core/src/play-api/routes/apps.ts`, `apps/core/src/play-channel/needs.ts`, `scripts/release/measured-lists.json`, `scripts/testing/vps-bridge-bench.mjs`, `apps/panel/i18n/messages/pt-BR.json`, `apps/panel/i18n/messages/en.json`.
- Verification:
  - **Core:** `pnpm --filter ./apps/core exec vitest run tests/install-wizard tests/caddy/platform-addresses.test.ts tests/play-api/apps.test.ts`.
  - **Painel:** `pnpm --filter ./apps/panel exec vitest run tests/lib/domain-actions.test.ts tests/lib/domain-connect-validation.test.ts tests/lib/platform-addresses-card.test.ts`.
  - **Runtime, bancada:** `node scripts/testing/vps-bridge-bench.mjs --scenario=domain` e `aioson browser:run . --script=.aioson/qa/walkthroughs/play-desktop-vps-bridge/domain-connect.json --url=http://vps1.localhost:13003 --slug=play-desktop-vps-bridge`.
  - **Runtime, VPS real:** `node scripts/testing/vps-bridge-bench.mjs --scenario=real-vps --host=<IP>` cronometrado, com o domínio real na Cloudflare.
- Done when:
  - A tag de teste publica manifesto, instalador e sha256, e a VPS real baixa as imagens sem login.
  - A medição está registrada com provedor, data e números.
  - O site abre com HTTPS pelo domínio em até 30 minutos.
  - Nenhum endereço da plataforma existe antes de ser pedido.
  - O host de outro app é recusado sem mudar o dono.

## Phase 4 — Os dados do app ficam: Redis, SQLite e pastas em volume, seed só na primeira publicação, `GET /data` e remoção com cópia

- CAP/AC: CAP-pdvb-persistent-data (AC-pdvb-35); CAP-pdvb-do-play-channel (AC-pdvb-33); CAP-pdvb-tunnel-api (AC-pdvb-23); CAP-pdvb-app-removal (AC-pdvb-26).
- User-visible outcome: um app com SQLite na pasta de dados é atualizado três vezes sem perder linha. O Redis do app nasce em contêiner. `seed: true` roda o seed só na primeira publicação e é recusado depois. `GET /data` lista PostgreSQL, MySQL, Redis, SQLite e pastas com o app dono. Remover copia os bancos antes, devolve o caminho da cópia e não apaga nada se a cópia falhar. No painel, o modal diz o que é copiado, o que é apagado e onde fica a cópia.
- Implementation:
  1. `data_dirs` opcional no manifesto e o arquivo do SQLite do `DATABASE_URL`, em volume nomeado por app.
  2. Redis em contêiner na rede do app.
  3. Seed por `prisma db seed` depois das migrações, só com `first_publication`; projeto sem seed declarado recusa em `package_invalid`.
  4. `GET /data` pelos rótulos dos volumes e contêineres.
  5. Remoção com cópia de PostgreSQL, MySQL, Redis e do SQLite, e parada sem apagar se a cópia falhar.
  6. Modal e aviso com o caminho vindo do resultado, não da mensagem fixa.
- Create/modify/reuse/retire: create `apps/core/src/docker/data-volumes.ts`, `apps/core/tests/docker/data-volumes.test.ts`, `apps/core/src/play-api/routes/data.ts`, `apps/core/tests/lifecycle/uninstall-docker.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/app-removal.json`; modify `apps/core/src/docker/volumes.ts`, `packages/shared/src/manifest/schema-v2.ts`, `apps/core/src/app-redis/app-redis-service.ts`, `apps/core/src/app-redis/redis-requirement.ts`, `apps/core/src/play-channel/needs.ts`, `apps/core/src/play-channel/publish.ts`, `apps/core/src/lifecycle/uninstall.ts`, `apps/core/src/lifecycle/update.ts`, `apps/core/src/api/routers/play-desktop.ts`, `apps/panel/components/features/UninstallConfirm.tsx`, `apps/panel/lib/app-actions.ts`, `apps/panel/lib/uninstall-notice.ts`, `apps/panel/tests/lib/uninstall-confirm.test.ts`, `apps/panel/i18n/messages/pt-BR.json`, `apps/panel/i18n/messages/en.json`, `apps/core/tests/play-channel/publish.test.ts`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/docker/data-volumes.test.ts tests/lifecycle/uninstall-docker.test.ts tests/lifecycle/uninstall.test.ts tests/play-channel tests/play-api`, `pnpm --filter ./packages/shared exec vitest run tests/manifest` e `pnpm --filter ./apps/panel exec vitest run tests/lib/uninstall-confirm.test.ts`.
  - **Runtime:**
    - `node scripts/testing/vps-bridge-bench.mjs --scenario=sqlite-updates`, `--scenario=seed` e `--scenario=removal`, com disco cheio forçado;
    - `aioson browser:run . --script=.aioson/qa/walkthroughs/play-desktop-vps-bridge/app-removal.json --url=http://vps1.localhost:13003 --slug=play-desktop-vps-bridge`, passando por confirmar, cancelar e `Esc`.
- Done when: as linhas do SQLite sobrevivem às três atualizações, o seed muda o banco só na primeira publicação, `GET /data` traz cada tipo com o dono, e a remoção devolve `backup_path` com a cópia no disco. Com disco cheio, a remoção não apaga nada.

## Phase 5 — Catálogo e Repositório rodam em contêiner, com workers, agendamentos e filas, e tudo volta depois de reiniciar a VPS

- CAP/AC: CAP-pdvb-engine (AC-pdvb-01, AC-pdvb-45, AC-pdvb-48); CAP-pdvb-plan-continuity (AC-pdvb-40); CAP-pdvb-app-image (a parte do Repositório do AC-pdvb-05).
- User-visible outcome: um app do Catálogo instalado pelo assistente do painel e um do Repositório entregue pelo canal de Projetos rodam em contêiner ao lado do "Do Play". O PM2 não está instalado. Um app com worker, agendamento e fila tem o worker em contêiner, o agendamento disparando no horário e a fila entregando a tarefa. As abas do painel mostram o mesmo de antes. Depois de reiniciar a VPS, o que estava no ar volta sozinho, e o que estava parado ou `crashed` continua assim. Com a conta vencida, tudo segue no ar.
- Implementation:
  1. `install-runner.ts`, `repository-install.ts` e `deploy.ts` pelo motor Docker.
  2. `WorkerSupervisor` pelos eventos do motor.
  3. `PLAY_BACKGROUND_URL` pela rota das filas do proxy e listener `127.0.0.1:5182`.
  4. `resurrect` sobe os apps desejados no boot do core.
  5. A trava da VPS cobre as operações do painel.
  6. O direito do Catálogo segue conferido só na instalação e na atualização.
- Create/modify/reuse/retire: create `apps/core/src/caddy/background-gateway.ts`, `apps/core/tests/caddy/background-gateway.test.ts`, `apps/core/tests/lifecycle/channels-docker-engine.test.ts`, `apps/core/tests/play-channel/no-plan-check.test.ts`; modify `apps/core/src/lifecycle/install.ts`, `apps/core/src/lifecycle/update.ts`, `apps/core/src/lifecycle/deploy.ts`, `apps/core/src/lifecycle/repository-install.ts`, `apps/core/src/lifecycle/resurrect.ts`, `apps/core/src/lifecycle/restart.ts`, `apps/core/src/install-wizard/install-runner.ts`, `apps/core/src/background/worker-supervisor.ts`, `apps/core/src/background/app-secret.ts`, `apps/core/src/api/server.ts`, `apps/core/src/api/services.ts`; reuse `apps/core/src/background/app-route-caller.ts`, `apps/core/src/install-wizard/marketplace-client.ts`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/lifecycle tests/background tests/caddy/background-gateway.test.ts tests/play-channel/no-plan-check.test.ts tests/install-wizard/marketplace-client.test.ts`.
  - **Runtime:**
    - `node scripts/testing/vps-bridge-bench.mjs --scenario=channels`, com o `queue-probe` e o `bg-probe` do simulador do Catálogo e um repositório de exemplo pelo canal de Projetos;
    - `--scenario=reboot`;
    - `--scenario=expired-plan`.
- Done when: os três canais rodam em contêiner numa rede própria cada, o worker cai cinco vezes e fica `crashed`, a fila e o agendamento chegam ao app, o reinício da VPS devolve só o que estava no ar, e nenhuma rota consulta o plano.

## Phase 6 — Atualizar o Play Online mantém os apps no ar e volta à versão anterior; imagens antigas são limpas

- CAP/AC: CAP-pdvb-self-update (AC-pdvb-27, AC-pdvb-28); CAP-pdvb-image-cleanup (AC-pdvb-07).
- User-visible outcome: o Play vê a versão nova em `GET /status`, pede `POST /update` e acompanha `GET /operations/{id}` durante toda a troca, inclusive a do core. Ao fim, as imagens novas rodam pelos digests, e nenhum contêiner de app foi recriado. Se a versão não troca o proxy, a sonda contínua não registra queda; se troca, o QA mede o corte. Uma atualização que falha depois de migrar volta às imagens e às cópias dos dois bancos da plataforma. A limpeza libera espaço sem tocar volume.
- Implementation:
  1. `POST /update` grava a operação e o pedido; a unidade `.path` dispara `aioson-play-online self-update`.
  2. A atualização baixa o manifesto, confere o sha256 do instalador novo e roda `install.sh --update`, que:
     - copia o banco do painel e o `aioson_auth`;
     - baixa pelos digests e migra;
     - troca core, painel, Auth e portal;
     - troca o proxy só com digest novo;
     - troca a API do Play por último, com a nova escutando com `reusePort` antes de a antiga sair;
     - confere a saúde e volta às imagens e às cópias se falhar.
  3. Limpeza de imagens e cache que preserva a atual e a anterior de cada app.
- Create/modify/reuse/retire: create `apps/core/src/play-api/routes/update.ts`, `scripts/vps/aioson-play-online-update.path`, `scripts/vps/aioson-play-online-update.service`, `apps/core/tests/play-api/update.test.ts`, `apps/core/tests/docker/image-prune.test.ts`; modify `scripts/install.sh`, `scripts/vps/aioson-play-online`, `apps/core/src/docker/image-prune.ts`, `apps/core/src/background/system-tasks.ts`, `apps/core/src/play-api/server.ts`, `apps/core/src/operations/operation-store.ts`, `scripts/testing/vps-bridge-bench.mjs`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/play-api/update.test.ts tests/docker/image-prune.test.ts tests/operations`.
  - **Runtime:**
    - `node scripts/testing/vps-bridge-bench.mjs --scenario=update`, entre duas versões montadas por `build-release.mjs` no registro local, uma com e outra sem proxy novo, com sonda contínua;
    - `--scenario=update-rollback`, com falha forçada depois da migração;
    - `--scenario=cleanup`.
- Done when:
  - A operação respondeu durante toda a troca.
  - Os ids e as horas de início dos contêineres de app não mudaram.
  - A volta deixa o painel e os logins do Auth como estavam, com `result: {rolled_back: true, version}`.
  - Depois da limpeza, o volume com SQLite continua intacto.

## Phase 7 — Reconectar, painel pelo túnel e na internet, instalação manual e desinstalação

- CAP/AC: CAP-pdvb-reconnect (AC-pdvb-29); CAP-pdvb-panel-access (AC-pdvb-38, AC-pdvb-39, AC-pdvb-47); CAP-pdvb-driven-install (AC-pdvb-16, AC-pdvb-49).
- User-visible outcome:
  - O "Reconectar" troca chave, credencial e senha de reserva sem parar app. A chave antiga não entra, e a credencial antiga recebe 401.
  - Duas VPS abertas pelo túnel em `vps1.localhost` e `vps2.localhost` mantêm cada uma a sua sessão.
  - O painel só abre na internet depois de o certificado sair, e fecha de novo.
  - A instalação manual instala o mesmo motor, protege o servidor e grava `installed_by: manual`. Ela termina com o comando `ssh -L`, oferece o `/firstrun` só por esse túnel e abre o painel na internet pela CLI.
  - A desinstalação deixa a VPS aceita para uma instalação nova.
- Implementation:
  1. `reconnect` na CLI do host.
  2. `panel-internet.ts`: rota de emissão que não serve o painel; troca para o painel com o certificado listado pelo admin; `DELETE` tira a rota.
  3. Rota `/panel/internet` da API do Play e comando `panel-internet` da CLI do core, repassado pela CLI do host.
  4. Cookie de idioma sem `Domain` e retorno do GitHub pela origem pública.
  5. Modo manual do instalador.
  6. `uninstall.sh` do motor Docker.
- Create/modify/reuse/retire: create `apps/core/tests/install/host-cli.test.ts`, `apps/core/src/caddy/panel-internet.ts`, `apps/core/src/play-api/routes/panel-internet.ts`, `apps/core/src/cli/commands/panel-internet.ts`, `apps/core/tests/caddy/panel-internet.test.ts`, `apps/panel/tests/lib/tunnel-host-session.test.ts`, `.aioson/qa/walkthroughs/play-desktop-vps-bridge/panel-tunnel-two-vps.json`; modify `scripts/vps/aioson-play-online`, `scripts/install.sh`, `scripts/uninstall.sh`, `apps/panel/middleware.ts`, `apps/panel/lib/github-oauth.ts`, `apps/panel/tests/lib/session-cookie-scope.test.ts`, `scripts/testing/vps-bridge-bench.mjs`; reuse `apps/panel/lib/session.ts`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/install/host-cli.test.ts tests/caddy/panel-internet.test.ts` e `pnpm --filter ./apps/panel exec vitest run tests/lib/tunnel-host-session.test.ts tests/lib/session-cookie-scope.test.ts`.
  - **Runtime:**
    - `node scripts/testing/vps-bridge-bench.mjs --scenario=reconnect`, `--scenario=panel-internet`, `--scenario=manual` e `--scenario=uninstall`;
    - `aioson browser:run . --script=.aioson/qa/walkthroughs/play-desktop-vps-bridge/panel-tunnel-two-vps.json --url=http://vps1.localhost:13003 --slug=play-desktop-vps-bridge`, com a segunda bancada em `vps2.localhost:13004`;
    - no webview do Play desktop quando o build do `vps-server-setup` existir (Pergunta 7).
- Done when:
  - O "Reconectar" imprime a linha do contrato e nenhum app reinicia.
  - O cookie de uma VPS não vai para a outra nem para `127.0.0.1` em outra porta.
  - O painel recusa `certificate_missing` antes do certificado e abre depois.
  - A instalação manual não responde `/firstrun` de fora.
  - Depois da desinstalação, `docker ps -a`, `docker volume ls` e `/etc/aioson-play-online/` estão vazios, e uma instalação nova é aceita.

## Phase 8 — A primeira release pública sai com o contrato acertado, a segurança fechada e a prova numa VPS real

- CAP/AC: CAP-pdvb-contract-sync (AC-pdvb-42); CAP-pdvb-security-gate (AC-pdvb-43); CAP-pdvb-engine (AC-pdvb-03); a release pública repete AC-pdvb-08, AC-pdvb-18 e AC-pdvb-44 na tag final.
- User-visible outcome: o contrato do Play desktop traz as 14 mudanças com o `schema` novo, e a cópia em `researchs/` tem o hash novo. Numa VPS real com apps dos três canais, bancos, Redis e painel no ar, a varredura de fora encontra só 22, 80 e 443. O app sonda não alcança nada da plataforma nem de outro app, a entrega deixa de responder 503, e o QA do `auth-servico-embarcado` confirma o A1. A primeira tag `v*` pública sai.
- Implementation:
  1. Levar ao `vps-server-setup` as 14 mudanças, mais:
     - a escolha do seed;
     - o resultado da Pergunta 3;
     - o `host_in_use`.
  2. Atualizar `researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md`.
  3. Rodar o cenário de isolamento e a varredura numa VPS real.
  4. Publicar a tag final pelo `release-vps.yml` com as listas medidas.
  5. Estender o RG-smoke do contrato de runtime ao caminho ponta a ponta.
- Create/modify/reuse/retire: modify `researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md`, `scripts/release/measured-lists.json`, `.github/workflows/release-vps.yml`, `.aioson/plans/play-desktop-vps-bridge/harness-contract.json`, `scripts/install.sh`, `apps/core/tests/docker/isolation-policy.test.ts`; cross-repository `.aioson/docs/integrations/play-online-vps-contract.md` no `aioson-play`.
- Verification:
  - **Automatizada:** `pnpm --filter ./apps/core exec vitest run tests/docker/isolation-policy.test.ts tests/release/build-release.test.ts`, `pnpm --filter ./packages/shared exec vitest run tests/play-contract`, `npm test`, `aioson harness:check . --feature=play-desktop-vps-bridge`, `aioson rules:check . --changed` e `aioson ac:test-audit . --feature=play-desktop-vps-bridge --strict`.
  - **Runtime:** `node scripts/testing/vps-bridge-bench.mjs --scenario=real-vps --host=<IP> --full` na VPS real, com a varredura externa e o cenário de isolamento. A primeira tag pública é baixada sem login. No walkthrough: a prova é de rede e de contêiner, sem página; as telas do painel já têm roteiro nas Phases 2, 3, 4 e 7.
- Done when:
  - Os dois contratos batem e trazem o `schema` novo.
  - A varredura da VPS real só tem 22, 80 e 443.
  - Todas as tentativas do app sonda falham.
  - O relatório de QA do `auth-servico-embarcado` é citado.
  - A tag pública publica manifesto, instalador, sha256 e imagens fixadas por digest.

## Verification and recovery discipline

- **Produção, não teste:** toda prova de runtime roda pelo instalador, pelas imagens e pela API servidas na bancada Plain OS ou numa VPS real. O driver `scripts/testing/vps-bridge-bench.mjs` faz o papel do Play seguindo o contrato. Ele nunca chama o core por dentro nem usa flag só de teste.
- **Recuperação:** a bancada é descartável (`docker compose -f docker/dev-vps/docker-compose.plain.yml down -v`), separada da bancada `docker/dev-vps/docker-compose.yml` do `canal-repositorio`.
- **Espaço em disco:** os volumes pesados da bancada ficam fora do `C:`, seguindo o registro operacional.
- **Primeiro passo de cada fase:** `pnpm --filter ./apps/core exec tsc --noEmit` e os testes do PM2 e da hospedagem. A hospedagem não pode quebrar em fase nenhuma.
- **Fechamento de cada fase:** `aioson rules:check . --changed`. Os nomes de código ficam em inglês, e os textos de interface nos dois idiomas.

## Development execution

`execution: single`: um `@dev` executa as fases em ordem. A Phase 3 e a Phase 8 dependem dos pré-requisitos do dono (organização, VPS real, domínio, build do Play desktop).

## Handoff

`@dev` executa a Phase 1 pela bancada Plain OS, depois de o trabalho do `canal-repositorio` na árvore ir para um commit.
