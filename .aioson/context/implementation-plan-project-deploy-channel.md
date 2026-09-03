---
feature: project-deploy-channel
status: approved
source_prd: .aioson/context/prd-project-deploy-channel.md
source_briefing: .aioson/briefings/project-deploy-channel/briefings.md
sheldon_review: required
prototype: .aioson/briefings/project-deploy-channel/prototype.html
prototype_status: current
prototype_feature: project-deploy-channel
---

# Implementation Plan — project-deploy-channel

## Objective

O dono liga o canal num app instalado pelo GitHub, vê no detalhe dele o que o dev
entregou desde a última publicação, e publica em produção atrás de um gate que
nomeia o que é irreversível.

## Repository evidence

- **Production entry point:** painel Next.js em `apps/panel`, rota `/apps/[slug]`,
  falando com a API interna tRPC do core em `127.0.0.1:5181`
  (`apps/panel/lib/internal-api.ts`). O ato de publicar termina em
  `apps/core/src/lifecycle/deploy.ts:56`, que já roda hoje para app do canal
  Repositório.
- **Existing patterns to reuse:**
  - `apps/core/src/api/routers/deploy.ts` — `trigger` (linha 5) e `history`
    (linha 32) já publicam um app `github` e já leem `DeployLog` com
    `commitHash` e `commitMsg`.
  - `apps/core/src/lifecycle/install.ts` — os passos `download` e `extract` de
    tarball verificado são o caminho de artefato que RULE-pdc-09 exige, e já
    existem para o Catálogo.
  - `apps/panel/components/features/UpdateAppButton.tsx` — o card irmão,
    condicionado ao canal. O card Deploy espelha a posição dele.
  - `apps/core/src/deploy-queue/webhook-auth.ts` — `verifyWebhookSignature`, já
    escrita, para a rota pública que recebe o sinal.
  - `apps/panel/app/api/github/callback/route.ts` — a convenção de rota pública
    do painel.
  - `apps/panel/lib/owner-bearer.ts` — o padrão de resolução tipada com causas
    separadas, a seguir na resolução de papel.
- **Test runner:** `npm test` (resolvido com `aioson detect:test-runner`). Por
  pacote, `pnpm --filter @aioson-play-online/core test` e
  `pnpm --filter @aioson-play-online/panel test`. QA reusa os mesmos.

## Engineering Controls

| Concern | Evidence / trigger | Planned control | Verification | Recovery |
|---|---|---|---|---|
| compatibility | `apps/core/src/lifecycle/deploy.ts:56` já publica app `github` e `apps/core/src/api/routers/deploy.ts:32` já serve o histórico. A camada PaaS está declarada e desabitada, e seguir por ela criaria um segundo caminho de deploy ao lado do que funciona | Estender o pipeline existente com uma origem de artefato, na Fase 3. Nenhum arquivo deste plano toca `apps/core/src/deploy-queue/` nem cria `Service` ou `Environment` | `pnpm --filter @aioson-play-online/core test` verde e smoke de publicação no dev-vps | Origem de artefato é aditiva; remover o parâmetro devolve o comportamento atual |
| authorization | RULE-pdc-11 e RULE-pdc-06. Cadastro por push deixaria superfície sem dono, e `WorkspaceRole` hoje não é consumido em ponto nenhum do painel | Habilitar é procedimento autenticado do dono, na Fase 1. Publicar exige `OWNER` ou `ADMIN` resolvido do workspace, na Fase 4. Nenhuma das duas decide pelo corpo da requisição de push | `apps/core/tests/api/delivery-channel.test.ts` e `apps/panel/tests/lib/deploy-channel-role.test.ts` | Papel indeterminado nega publicar; nunca concede por omissão |
| data/schema | Duas migrations aditivas, `0017` e `0018`. A última existente é `0016_managed_db_app_link` | Colunas e tabela novas, sem alterar coluna existente e sem backfill destrutivo. App sem canal permanece idêntico ao de hoje | `pnpm --filter @aioson-play-online/core test`, que inclui `apps/core/tests/migrations` | Aditivo: derrubar tabela e colunas reverte sem perda de dado de app |
| idempotency | `WebhookEvent` já tem `@@unique([webhookEndpointId, deliveryId])` em `apps/core/prisma/schema.prisma:664` | A entrega reusa essa deduplicação em vez de inventar outra | Teste com o mesmo identificador de entrega duas vezes, cobrindo AC-pdc-04 | Nenhuma: a unicidade é do banco |
| failure/retry | RULE-pdc-01 exige consumo só no desfecho | Consumo escrito junto com a marcação de publicação concluída, nunca ao disparar | AC-pdc-09, AC-pdc-14 e AC-pdc-17 cobrem disparo, falha no meio e checksum reprovado | Falha preserva a pendência inteira e o app segue na versão anterior |
| security | RULE-pdc-09 exige checksum e proíbe credencial do repositório de origem no VPS. A rota pública é superfície nova exposta na internet | `verifyWebhookSignature` na rota, e verificação de checksum antes de extrair, na Fase 3 | Teste com assinatura inválida e com artefato corrompido | Assinatura ou checksum inválidos não escrevem nada e não publicam |
| accessibility | O protótipo aprovado mede `tokens 100%`, zero fora da grade e zero reprovação de contraste, com o par acessível de `--color-primary-fg` que o painel ainda não tem | Card e gate nascem no piso do protótipo, com o par de contraste corrigido escopado ao componente | AC-pdc-15, via `aioson verify:artifact --kind=visual --runtime` sobre o painel construído | O desvio de token é local ao componente e não altera `globals.css` |

Inspecionados e **não** acionados, com a fronteira: concorrência, porque a
publicação é serial por app e o PM2 já serializa o restart; performance, porque a
pendência é dezenas de linhas por app e não milhares; localização, porque o
painel já tem `next-intl` com os dois locales e a feature só acrescenta chaves.

## Implementation Delta

Um caminho tem uma ação só no plano inteiro. Quando um arquivo evolui em mais de
uma fase, a evolução está descrita na mesma linha, como o plano da refundação já
faz para o card do outro canal.

| CAP | Action | Existing evidence | Exact paths | Required change |
|---|---|---|---|---|
| CAP-pdc-project-registration | modify | `App` em `apps/core/prisma/schema.prisma:347` guarda `installSource`, `gitRepoUrl` e `gitBranch`, e nada marca canal | apps/core/prisma/schema.prisma | Marcador de canal habilitado em `App` com a data em que foi ligado. Aditivo: app sem canal fica idêntico ao de hoje |
| CAP-pdc-project-registration | create | A última migration é `apps/core/prisma/migrations/0016_managed_db_app_link`, e a convenção é uma pasta por migration | apps/core/prisma/migrations/0017_delivery_channel/migration.sql | Colunas aditivas do marcador de canal |
| CAP-pdc-project-registration | modify | `apps/core/src/api/routers/deploy.ts:5` expõe `trigger` e `:32` expõe `history` no mesmo domínio, e nenhum procedimento fala de canal | apps/core/src/api/routers/deploy.ts | Fase 1: habilitar o canal e ler o estado, recusando `installSource: marketplace`. Fase 3: publicar a entrega pendente, consumindo no desfecho e nunca ao disparar |
| CAP-pdc-project-registration | modify | `apps/panel/lib/deploy-actions.ts:5` já é a ponte do painel para este domínio | apps/panel/lib/deploy-actions.ts | Fase 1: ação de habilitar e leitura do estado. Fase 3: ação de publicar a entrega pendente |
| CAP-pdc-project-registration | create | Não há teste do domínio de canal, e `apps/core/tests/api/routers.test.ts` é o padrão de teste de router do core | apps/core/tests/api/delivery-channel.test.ts | Habilitar, recusar app de Catálogo, e habilitar duas vezes sem duplicar |
| CAP-pdc-project-surface | create | `apps/panel/components/features/UpdateAppButton.tsx` é o card irmão do canal Catálogo, e não existe equivalente para `github` | apps/panel/components/features/DeployChannelCard.tsx | Fase 1: os estados sem entrega, no piso de acabamento do protótipo. Fase 2: a lista de pendência com resumo e expandir. Fase 3: a ação de publicar, o estado em curso e os dois de falha. Fase 4: o papel decide se a ação é oferecida |
| CAP-pdc-project-surface | modify | O detalhe do app compõe cards e condiciona o de Atualizar ao canal, calculado na linha 69 e renderizado em chave sobre `updateAvailability`; os dois locales em `apps/panel/i18n/messages` já servem o painel | apps/panel/app/(panel)/apps/[slug]/page.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json | Renderizar o card Deploy quando `installSource` é `github`, na posição simétrica ao Atualizar, e acrescentar as chaves do card, dos estados e do gate. Fase 4: resolver o papel e passá-lo ao card |
| CAP-pdc-project-surface | create | Não há teste do card, e `apps/panel/tests/lib/catalog-states.test.ts` é o padrão de teste de estados de superfície no painel | apps/panel/tests/lib/deploy-channel-card.test.ts | Estados sem entrega, lista de pendência, ausência do card em app de Catálogo, e o piso de acabamento medido |
| CAP-pdc-push-signal | modify | `WebhookEvent` em `apps/core/prisma/schema.prisma:652` já deduplica por identificador de entrega, e nenhum modelo registra entrega feita e ainda não publicada | apps/core/prisma/schema.prisma | Modelo da entrega pendente ligado a `App`, com commit, autor, mensagem, exigência de migrate e referência do artefato |
| CAP-pdc-push-signal | create | A convenção de migration é a de `apps/core/prisma/migrations/0016_managed_db_app_link` | apps/core/prisma/migrations/0018_pending_delivery/migration.sql | Tabela da entrega pendente |
| CAP-pdc-push-signal | create | Não existe loja de pendência, e `apps/core/src/deploy-queue/queue.ts` é a fila do PaaS que este plano deliberadamente não reusa | apps/core/src/delivery/pending-delivery-store.ts | Acumular preservando as anteriores, deduplicar pela entrega, e consumir só no desfecho |
| CAP-pdc-push-signal | create | `apps/panel/app/api/github/callback/route.ts` é a convenção de rota pública do painel, e `apps/core/src/deploy-queue/webhook-auth.ts` já traz a verificação de assinatura | apps/panel/app/api/deliveries/route.ts | A rota pública que recebe o sinal, valida a assinatura e recusa repositório sem canal habilitado |
| CAP-pdc-push-signal | create | Não há teste desta camada, e `apps/core/tests/deploy-queue` é o padrão no core | apps/core/tests/delivery/pending-delivery-store.test.ts | Três entregas acumulam na ordem, a repetida não duplica, e nada é consumido fora do desfecho |
| CAP-pdc-push-signal | create | Não há teste de rota pública, e `apps/panel/tests/lib` é onde os testes do painel vivem | apps/panel/tests/lib/deliveries-route.test.ts | Assinatura inválida e repositório sem canal não escrevem linha nenhuma |
| CAP-pdc-migration-notice | create | `apps/panel/components/ui/card.tsx` e `apps/panel/components/ui/button.tsx` são os dois únicos primitivos, não há modal, e a regra de confirmação de status proíbe `confirm` nativo | apps/panel/components/ui/dialog.tsx | O primitivo de modal do design system, com foco preso e fechamento por teclado, como o protótipo aprovado desenha |
| CAP-pdc-migration-notice | create | O protótipo aprovado em `.aioson/briefings/project-deploy-channel/prototype.html` desenha o gate com os quatro elementos do gate remoto do desktop | apps/panel/components/features/DeployGateDialog.tsx | Passos irreversíveis, saída de status, backup a confirmar, e o botão que só habilita depois da confirmação |
| CAP-pdc-migration-notice | create | Não há teste de gate, e `apps/panel/tests/lib` é onde os testes do painel vivem | apps/panel/tests/lib/deploy-gate-dialog.test.ts | Exigência exibida antes da escolha, e bloqueio sem confirmação de backup |
| CAP-pdc-staged-deploy | modify | `apps/core/src/lifecycle/deploy.ts:56` roda o pipeline de `git_pull` a `healthcheck`, e `apps/core/src/lifecycle/install.ts` já baixa e extrai tarball verificado | apps/core/src/lifecycle/deploy.ts | Origem de artefato como alternativa ao `git_pull`, preservando build, restart e healthcheck intactos. RULE-pdc-09 impede usar o `git_pull` neste canal |
| CAP-pdc-staged-deploy | create | Não há busca de artefato fora do caminho de instalação do Catálogo em `apps/core/src/lifecycle/install.ts` | apps/core/src/delivery/artifact-fetcher.ts | Baixar o artefato da entrega e verificar o checksum antes de extrair |
| CAP-pdc-staged-deploy | create | Não há teste de publicação por artefato, e `apps/core/tests/lifecycle` é o padrão desta camada | apps/core/tests/lifecycle/deploy-artifact.test.ts | Artefato íntegro publica, corrompido não publica, e falha no meio preserva a pendência |
| CAP-pdc-membership-visibility | create | `apps/panel/lib/owner-bearer.ts` resolve o Bearer com causas tipadas e é o padrão a seguir, e nenhum ponto do painel consome papel de workspace | apps/panel/lib/workspace-role.ts | Resolver o papel do usuário no workspace vinculado, com causa própria quando não resolve, negando por omissão |
| CAP-pdc-membership-visibility | create | Não há teste de papel, e `apps/panel/tests/lib/owner-bearer.test.ts` é o padrão de teste de resolução tipada | apps/panel/tests/lib/deploy-channel-role.test.ts | Papéis de dono e administrador publicam, membro lê e não publica, e papel indeterminado nega |

## Capability Delivery Plan

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-pdc-project-registration | 1, 3 | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0017_delivery_channel/migration.sql, apps/core/src/api/routers/deploy.ts, apps/panel/lib/deploy-actions.ts, apps/core/tests/api/delivery-channel.test.ts | `pnpm --filter @aioson-play-online/core test` citando AC-pdc-01, AC-pdc-02 e AC-pdc-16, mais habilitar o canal no painel real do dev-vps num app `github` |
| CAP-pdc-project-surface | 1, 2, 3, 4 | apps/panel/components/features/DeployChannelCard.tsx, apps/panel/app/(panel)/apps/[slug]/page.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/deploy-channel-card.test.ts | `pnpm --filter @aioson-play-online/panel test` citando AC-pdc-05 e AC-pdc-12, mais `aioson verify:artifact --kind=visual --runtime` sobre o painel construído para AC-pdc-15 |
| CAP-pdc-push-signal | 2 | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0018_pending_delivery/migration.sql, apps/core/src/delivery/pending-delivery-store.ts, apps/panel/app/api/deliveries/route.ts, apps/core/tests/delivery/pending-delivery-store.test.ts, apps/panel/tests/lib/deliveries-route.test.ts | `npm test` citando AC-pdc-03 e AC-pdc-04, mais três requisições reais na rota pública do dev-vps com o card listando as três |
| CAP-pdc-migration-notice | 3 | apps/panel/components/ui/dialog.tsx, apps/panel/components/features/DeployGateDialog.tsx, apps/panel/tests/lib/deploy-gate-dialog.test.ts | `pnpm --filter @aioson-play-online/panel test` citando AC-pdc-08, mais smoke do gate no painel real com e sem exigência de migrate |
| CAP-pdc-staged-deploy | 3 | apps/core/src/lifecycle/deploy.ts, apps/core/src/delivery/artifact-fetcher.ts, apps/core/tests/lifecycle/deploy-artifact.test.ts | `pnpm --filter @aioson-play-online/core test` citando AC-pdc-07, AC-pdc-09, AC-pdc-14 e AC-pdc-17, mais publicar de verdade no dev-vps com o app servindo a versão nova |
| CAP-pdc-membership-visibility | 4 | apps/panel/lib/workspace-role.ts, apps/panel/tests/lib/deploy-channel-role.test.ts | `pnpm --filter @aioson-play-online/panel test` citando AC-pdc-10, AC-pdc-11 e AC-pdc-13, mais smoke com duas contas de papéis diferentes |

## Phase 1 — o dono liga o canal e o card aparece

- **CAP/AC:** CAP-pdc-project-registration, CAP-pdc-project-surface; AC-pdc-01,
  AC-pdc-02, AC-pdc-12, AC-pdc-15, AC-pdc-16; BR-pdc-01, BR-pdc-11, BR-pdc-13
- **User-visible outcome:** no detalhe de um app instalado pelo GitHub, o dono
  encontra a oferta de ligar o canal. Ligado, o card Deploy passa a ocupar a
  posição que o card Atualizar ocupa para o Catálogo, dizendo que está em dia.
  Num app de Catálogo nada muda.
- **Implementation:** marcador de canal em `App` com migration aditiva;
  procedimentos de habilitar e de ler o estado, recusando `marketplace`; ação no
  painel; o card com os estados sem entrega, nascido no piso do protótipo. Nesta
  fase o @dev também escreve
  `.aioson/plans/project-deploy-channel/harness-contract.json` com os quatro
  critérios `RG-*` de gate de runtime, semeados por
  `aioson harness:init . --slug=project-deploy-channel`.
- **Create/modify/reuse/retire:** modify `apps/core/prisma/schema.prisma`,
  `apps/core/src/api/routers/deploy.ts`, `apps/panel/lib/deploy-actions.ts`,
  `apps/panel/app/(panel)/apps/[slug]/page.tsx`,
  `apps/panel/i18n/messages/pt-BR.json`, `apps/panel/i18n/messages/en.json`;
  create `apps/core/prisma/migrations/0017_delivery_channel/migration.sql`,
  `apps/panel/components/features/DeployChannelCard.tsx`,
  `apps/core/tests/api/delivery-channel.test.ts`,
  `apps/panel/tests/lib/deploy-channel-card.test.ts`
- **Verification:** `npm test`; depois `docker compose exec vps vps-provision` e
  habilitar o canal pelo painel real; `aioson verify:artifact --kind=visual
  --runtime` contra o piso registrado em
  `.aioson/context/features/project-deploy-channel/visual-evidence.json`
- **Done when:** um app `github` mostra o card em dia depois de habilitado, um
  app `marketplace` não ganha card nenhum, e a medição visual não regride o piso
  do protótipo

## Phase 2 — uma entrega chega e vira pendência

- **CAP/AC:** CAP-pdc-push-signal; AC-pdc-03, AC-pdc-04, AC-pdc-05; BR-pdc-02,
  BR-pdc-10
- **User-visible outcome:** depois de um push sinalizado, o card lista o que
  entrou desde a última publicação em produção, com autor, mensagem e data, as
  mais recentes com o total e um controle para ver as demais.
- **Implementation:** modelo da entrega pendente com migration aditiva; loja que
  acumula preservando as anteriores e deduplica pela entrega; rota pública no
  painel que valida a assinatura e recusa repositório sem canal habilitado.
- **Create/modify/reuse/retire:** modify `apps/core/prisma/schema.prisma`,
  `apps/panel/components/features/DeployChannelCard.tsx`; create
  `apps/core/prisma/migrations/0018_pending_delivery/migration.sql`,
  `apps/core/src/delivery/pending-delivery-store.ts`,
  `apps/panel/app/api/deliveries/route.ts`,
  `apps/core/tests/delivery/pending-delivery-store.test.ts`,
  `apps/panel/tests/lib/deliveries-route.test.ts`
- **Verification:** `npm test`; depois três requisições reais na rota pública do
  dev-vps sem publicação entre elas, com o card listando as três na ordem
- **Done when:** três entregas aparecem acumuladas, a repetida não duplica, e um
  push para repositório sem canal não escreve linha nenhuma

## Phase 3 — publicar em produção, atrás do gate

- **CAP/AC:** CAP-pdc-migration-notice, CAP-pdc-staged-deploy; AC-pdc-07,
  AC-pdc-08, AC-pdc-09, AC-pdc-14, AC-pdc-17; BR-pdc-04, BR-pdc-05, BR-pdc-07,
  BR-pdc-09, BR-pdc-12
- **User-visible outcome:** o dono lê a exigência de migrate antes de decidir,
  abre o gate, confirma o backup, e o app passa a servir a versão nova com a
  pendência zerada. Falha em qualquer ponto preserva a pendência e diz a causa.
- **Implementation:** o primitivo de modal que falta no design system; o gate com
  os quatro elementos do desktop; a busca do artefato com verificação de
  checksum; origem de artefato no pipeline de deploy, preservando build, restart
  e healthcheck; consumo da pendência escrito no desfecho.
- **Create/modify/reuse/retire:** modify `apps/core/src/lifecycle/deploy.ts`,
  `apps/core/src/api/routers/deploy.ts`, `apps/panel/lib/deploy-actions.ts`,
  `apps/panel/components/features/DeployChannelCard.tsx`; create
  `apps/panel/components/ui/dialog.tsx`,
  `apps/panel/components/features/DeployGateDialog.tsx`,
  `apps/core/src/delivery/artifact-fetcher.ts`,
  `apps/core/tests/lifecycle/deploy-artifact.test.ts`,
  `apps/panel/tests/lib/deploy-gate-dialog.test.ts`
- **Verification:** `npm test`; depois publicar de verdade no dev-vps contra o
  marketplace simulado, conferindo o app servindo a versão nova no subdomínio
- **Done when:** uma entrega pendente vai a produção pelo painel com o gate
  cumprido; um artefato corrompido não publica e preserva a pendência; e uma
  falha no meio do pipeline deixa o app na versão anterior

## Phase 4 — o papel decide quem publica

- **CAP/AC:** CAP-pdc-membership-visibility; AC-pdc-10, AC-pdc-11, AC-pdc-13;
  BR-pdc-06, BR-pdc-08
- **User-visible outcome:** um dev contratado, membro do workspace, alcança o
  painel e lê a pendência inteira, mas não recebe a ação de publicar, e a
  superfície diz que a limitação é de papel. Quem não é membro não vê o app.
- **Implementation:** resolução do papel do usuário no workspace vinculado, com
  causa própria quando não resolve; o card consome o papel para decidir a oferta,
  negando por omissão.
- **Create/modify/reuse/retire:** modify
  `apps/panel/components/features/DeployChannelCard.tsx`,
  `apps/panel/app/(panel)/apps/[slug]/page.tsx`; create
  `apps/panel/lib/workspace-role.ts`,
  `apps/panel/tests/lib/deploy-channel-role.test.ts`
- **Verification:** `pnpm --filter @aioson-play-online/panel test`; depois smoke
  no dev-vps com duas contas de papéis diferentes
- **Done when:** dono e administrador publicam, membro lê e não publica com a
  razão dita, e papel indeterminado nega em vez de conceder

## Development execution lanes

| Lane | Exact write paths | Integration owner |
|---|---|---|
| backend | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0017_delivery_channel/migration.sql, apps/core/prisma/migrations/0018_pending_delivery/migration.sql, apps/core/src/api/routers/deploy.ts, apps/core/src/delivery/pending-delivery-store.ts, apps/core/src/delivery/artifact-fetcher.ts, apps/core/src/lifecycle/deploy.ts, apps/core/tests/api/delivery-channel.test.ts, apps/core/tests/delivery/pending-delivery-store.test.ts, apps/core/tests/lifecycle/deploy-artifact.test.ts, apps/panel/app/api/deliveries/route.ts, apps/panel/tests/lib/deliveries-route.test.ts | dev |
| frontend | apps/panel/lib/deploy-actions.ts, apps/panel/lib/workspace-role.ts, apps/panel/components/features/DeployChannelCard.tsx, apps/panel/components/features/DeployGateDialog.tsx, apps/panel/components/ui/dialog.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/deploy-channel-card.test.ts, apps/panel/tests/lib/deploy-gate-dialog.test.ts, apps/panel/tests/lib/deploy-channel-role.test.ts | dev |

Duas decisões de fronteira que não são arbitrárias.

**A rota pública fica no lane backend, apesar de morar em `apps/panel`.** O
arquivo está lá porque o Next exige que route handler viva sob `app/`, mas a
natureza dele é de servidor: valida assinatura e escreve pela API interna. Dar
essa concessão nominal ao backend evita que código de servidor rode no modelo
escolhido para interface.

**`apps/panel/app/(panel)/apps/[slug]/page.tsx` não pertence a lane nenhuma.** É
onde as duas se encontram: renderiza o card que o frontend constrói e passa o
papel que a onda 3 resolve. Fica numa onda solo de integração no fim, com o
`dev` como dono, que é o que o compilador exige e também o que descreve a
realidade.

## Interface Contract

| IF | CAP | Boundary | Producer | Consumer | Input | Output | Failure |
|---|---|---|---|---|---|---|---|
| IF-001 | CAP-pdc-project-registration, CAP-pdc-project-surface, CAP-pdc-staged-deploy | Procedimentos do canal na API interna tRPC | backend, onda 1 | frontend, ondas 1 a 3 | `slug` do app instalado, e no publicar o identificador da entrega pendente | `deploy.channelEnable`, `deploy.channelStatus`, `deploy.pendingList` e `deploy.publishPending` em `apps/core/src/api/routers/deploy.ts`, todos com a forma `{ ok, errorMessage? }` que `trigger` já usa; `pendingList` devolve commit, autor, mensagem, data, exigência de migrate e total | App de Catálogo recusado por `channelEnable` com causa própria; app sem canal habilitado recusado por `pendingList` e `publishPending`; publicar sem papel devolve recusa, nunca sucesso silencioso |
| IF-002 | CAP-pdc-push-signal | Rota publica do painel escrevendo pela API interna | backend, onda 1 | frontend, onda 2 | Corpo assinado da entrega, com repositório, branch, commit, autor, mensagem, exigência de migrate e referência do artefato | A rota pública chama a loja de pendência do core pela API interna e não escreve no banco direto; a loja acumula preservando as anteriores | Assinatura inválida recusada antes de qualquer escrita; repositório sem canal habilitado recusado; entrega repetida deduplicada pela loja, não pela rota |

## Execution Sequence

| Phase | Wave | Files | Scope | Done when |
|---|---|---|---|---|
| 1-backend | 1 | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0017_delivery_channel/migration.sql, apps/core/prisma/migrations/0018_pending_delivery/migration.sql, apps/core/src/api/routers/deploy.ts, apps/core/src/delivery/pending-delivery-store.ts, apps/core/tests/api/delivery-channel.test.ts, apps/core/tests/delivery/pending-delivery-store.test.ts | CAP-pdc-project-registration, CAP-pdc-push-signal | `pnpm --filter @aioson-play-online/core test` verde, com IF-001 e IF-002 servidos e AC-pdc-01, AC-pdc-02, AC-pdc-03 e AC-pdc-04 citados nos testes |
| 1-frontend | 1 | apps/panel/lib/deploy-actions.ts, apps/panel/components/features/DeployChannelCard.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/deploy-channel-card.test.ts | CAP-pdc-project-surface | `pnpm --filter @aioson-play-online/panel test` verde contra IF-001, com o card montado em teste e AC-pdc-05, AC-pdc-12 e AC-pdc-16 citados |
| 2-backend | 2 | apps/core/src/delivery/artifact-fetcher.ts, apps/core/src/lifecycle/deploy.ts, apps/panel/app/api/deliveries/route.ts, apps/core/tests/lifecycle/deploy-artifact.test.ts, apps/panel/tests/lib/deliveries-route.test.ts | CAP-pdc-staged-deploy, CAP-pdc-push-signal | `npm test` verde, com artefato íntegro publicando, corrompido não publicando, assinatura inválida recusada, e AC-pdc-07, AC-pdc-09, AC-pdc-14 e AC-pdc-17 citados |
| 2-frontend | 2 | apps/panel/components/ui/dialog.tsx, apps/panel/components/features/DeployGateDialog.tsx, apps/panel/tests/lib/deploy-gate-dialog.test.ts | CAP-pdc-migration-notice | `pnpm --filter @aioson-play-online/panel test` verde, com o gate bloqueando sem confirmação de backup e AC-pdc-08 citado |
| 3-frontend | 3 | apps/panel/lib/workspace-role.ts, apps/panel/tests/lib/deploy-channel-role.test.ts | CAP-pdc-membership-visibility | `pnpm --filter @aioson-play-online/panel test` verde, com dono e administrador publicando, membro lendo sem publicar, e AC-pdc-10, AC-pdc-11 e AC-pdc-13 citados |
| 4-integration | 4 | apps/panel/app/(panel)/apps/[slug]/page.tsx | CAP-pdc-project-surface, CAP-pdc-membership-visibility | O card renderiza no detalhe de app `github` e não em app `marketplace`, com o papel resolvido e passado; `aioson verify:artifact --kind=visual --runtime` não regride o piso do protótipo (AC-pdc-15) |

`Depends on`: `2-backend` e `2-frontend` dependem de `1-backend` (IF-001 e
IF-002); `2-frontend` depende também de `1-frontend`, porque o gate é aberto
pelo card. `3-frontend` depende de `1-frontend`. `4-integration` depende de
todas as anteriores.

A onda 4 é solo e tem um arquivo só, e é onde as fatias verticais do plano
finalmente fecham. Antes dela nenhum lane declara uma fase pronta: o card existe
e é testado em isolamento na onda 1, mas só aparece no painel na onda 4. É o
custo da escolha por lanes, e está aqui para não surpreender ninguém no meio.

## Phase 1 — o dono liga o canal e o card aparece

- **CAP/AC:** CAP-pdc-project-registration, CAP-pdc-project-surface; AC-pdc-01,
  AC-pdc-02, AC-pdc-12, AC-pdc-15, AC-pdc-16; BR-pdc-01, BR-pdc-11, BR-pdc-13
- **User-visible outcome:** no detalhe de um app instalado pelo GitHub, o dono
  encontra a oferta de ligar o canal. Ligado, o card Deploy passa a ocupar a
  posição que o card Atualizar ocupa para o Catálogo, dizendo que está em dia.
  Num app de Catálogo nada muda.
- **Implementation:** marcador de canal em `App` com migration aditiva;
  procedimentos de habilitar e de ler o estado, recusando `marketplace`; ação no
  painel; o card com os estados sem entrega, nascido no piso do protótipo. Nesta
  fase o @dev também escreve
  `.aioson/plans/project-deploy-channel/harness-contract.json` com os quatro
  critérios `RG-*` de gate de runtime, semeados por
  `aioson harness:init . --slug=project-deploy-channel`.
- **Create/modify/reuse/retire:** modify `apps/core/prisma/schema.prisma`,
  `apps/core/src/api/routers/deploy.ts`, `apps/panel/lib/deploy-actions.ts`,
  `apps/panel/app/(panel)/apps/[slug]/page.tsx`,
  `apps/panel/i18n/messages/pt-BR.json`, `apps/panel/i18n/messages/en.json`;
  create `apps/core/prisma/migrations/0017_delivery_channel/migration.sql`,
  `apps/panel/components/features/DeployChannelCard.tsx`,
  `apps/core/tests/api/delivery-channel.test.ts`,
  `apps/panel/tests/lib/deploy-channel-card.test.ts`
- **Verification:** `npm test`; depois `docker compose exec vps vps-provision` e
  habilitar o canal pelo painel real; `aioson verify:artifact --kind=visual
  --runtime` contra o piso registrado em
  `.aioson/context/features/project-deploy-channel/visual-evidence.json`
- **Done when:** um app `github` mostra o card em dia depois de habilitado, um
  app `marketplace` não ganha card nenhum, e a medição visual não regride o piso
  do protótipo

## Phase 2 — uma entrega chega e vira pendência

- **CAP/AC:** CAP-pdc-push-signal; AC-pdc-03, AC-pdc-04, AC-pdc-05; BR-pdc-02,
  BR-pdc-10
- **User-visible outcome:** depois de um push sinalizado, o card lista o que
  entrou desde a última publicação em produção, com autor, mensagem e data, as
  mais recentes com o total e um controle para ver as demais.
- **Implementation:** modelo da entrega pendente com migration aditiva; loja que
  acumula preservando as anteriores e deduplica pela entrega; rota pública no
  painel que valida a assinatura e recusa repositório sem canal habilitado.
- **Create/modify/reuse/retire:** modify `apps/core/prisma/schema.prisma`,
  `apps/panel/components/features/DeployChannelCard.tsx`; create
  `apps/core/prisma/migrations/0018_pending_delivery/migration.sql`,
  `apps/core/src/delivery/pending-delivery-store.ts`,
  `apps/panel/app/api/deliveries/route.ts`,
  `apps/core/tests/delivery/pending-delivery-store.test.ts`,
  `apps/panel/tests/lib/deliveries-route.test.ts`
- **Verification:** `npm test`; depois três requisições reais na rota pública do
  dev-vps sem publicação entre elas, com o card listando as três na ordem
- **Done when:** três entregas aparecem acumuladas, a repetida não duplica, e um
  push para repositório sem canal não escreve linha nenhuma

## Phase 3 — publicar em produção, atrás do gate

- **CAP/AC:** CAP-pdc-migration-notice, CAP-pdc-staged-deploy; AC-pdc-07,
  AC-pdc-08, AC-pdc-09, AC-pdc-14, AC-pdc-17; BR-pdc-04, BR-pdc-05, BR-pdc-07,
  BR-pdc-09, BR-pdc-12
- **User-visible outcome:** o dono lê a exigência de migrate antes de decidir,
  abre o gate, confirma o backup, e o app passa a servir a versão nova com a
  pendência zerada. Falha em qualquer ponto preserva a pendência e diz a causa.
- **Implementation:** o primitivo de modal que falta no design system; o gate com
  os quatro elementos do desktop; a busca do artefato com verificação de
  checksum; origem de artefato no pipeline de deploy, preservando build, restart
  e healthcheck; consumo da pendência escrito no desfecho.
- **Create/modify/reuse/retire:** modify `apps/core/src/lifecycle/deploy.ts`,
  `apps/core/src/api/routers/deploy.ts`, `apps/panel/lib/deploy-actions.ts`,
  `apps/panel/components/features/DeployChannelCard.tsx`; create
  `apps/panel/components/ui/dialog.tsx`,
  `apps/panel/components/features/DeployGateDialog.tsx`,
  `apps/core/src/delivery/artifact-fetcher.ts`,
  `apps/core/tests/lifecycle/deploy-artifact.test.ts`,
  `apps/panel/tests/lib/deploy-gate-dialog.test.ts`
- **Verification:** `npm test`; depois publicar de verdade no dev-vps contra o
  marketplace simulado, conferindo o app servindo a versão nova no subdomínio
- **Done when:** uma entrega pendente vai a produção pelo painel com o gate
  cumprido; um artefato corrompido não publica e preserva a pendência; e uma
  falha no meio do pipeline deixa o app na versão anterior

## Phase 4 — o papel decide quem publica

- **CAP/AC:** CAP-pdc-membership-visibility; AC-pdc-10, AC-pdc-11, AC-pdc-13;
  BR-pdc-06, BR-pdc-08
- **User-visible outcome:** um dev contratado, membro do workspace, alcança o
  painel e lê a pendência inteira, mas não recebe a ação de publicar, e a
  superfície diz que a limitação é de papel. Quem não é membro não vê o app.
- **Implementation:** resolução do papel do usuário no workspace vinculado, com
  causa própria quando não resolve; o card consome o papel para decidir a oferta,
  negando por omissão.
- **Create/modify/reuse/retire:** modify
  `apps/panel/components/features/DeployChannelCard.tsx`,
  `apps/panel/app/(panel)/apps/[slug]/page.tsx`; create
  `apps/panel/lib/workspace-role.ts`,
  `apps/panel/tests/lib/deploy-channel-role.test.ts`
- **Verification:** `pnpm --filter @aioson-play-online/panel test`; depois smoke
  no dev-vps com duas contas de papéis diferentes
- **Done when:** dono e administrador publicam, membro lê e não publica com a
  razão dita, e papel indeterminado nega em vez de conceder

## Development execution lanes

| Lane | Exact write paths | Integration owner |
|---|---|---|
| backend | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0017_delivery_channel/migration.sql, apps/core/prisma/migrations/0018_pending_delivery/migration.sql, apps/core/src/api/routers/deploy.ts, apps/core/src/delivery/pending-delivery-store.ts, apps/core/src/delivery/artifact-fetcher.ts, apps/core/src/lifecycle/deploy.ts, apps/core/tests/api/delivery-channel.test.ts, apps/core/tests/delivery/pending-delivery-store.test.ts, apps/core/tests/lifecycle/deploy-artifact.test.ts, apps/panel/app/api/deliveries/route.ts, apps/panel/tests/lib/deliveries-route.test.ts | dev |
| frontend | apps/panel/lib/deploy-actions.ts, apps/panel/lib/workspace-role.ts, apps/panel/components/features/DeployChannelCard.tsx, apps/panel/components/features/DeployGateDialog.tsx, apps/panel/components/ui/dialog.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/deploy-channel-card.test.ts, apps/panel/tests/lib/deploy-gate-dialog.test.ts, apps/panel/tests/lib/deploy-channel-role.test.ts | dev |

Duas decisões de fronteira que não são arbitrárias.

**A rota pública fica no lane backend, apesar de morar em `apps/panel`.** O
arquivo está lá porque o Next exige que route handler viva sob `app/`, mas a
natureza dele é de servidor: valida assinatura e escreve pela API interna. Dar
essa concessão nominal ao backend evita que código de servidor rode no modelo
escolhido para interface.

**`apps/panel/app/(panel)/apps/[slug]/page.tsx` não pertence a lane nenhuma.** É
onde as duas se encontram: renderiza o card que o frontend constrói e passa o
papel que a onda 3 resolve. Fica numa onda solo de integração no fim, com o
`dev` como dono, que é o que o compilador exige e também o que descreve a
realidade.

## Interface Contract

| IF | CAP | Boundary | Producer | Consumer | Input | Output | Failure |
|---|---|---|---|---|---|---|---|
| IF-001 | CAP-pdc-project-registration, CAP-pdc-project-surface, CAP-pdc-staged-deploy | Procedimentos do canal na API interna tRPC | backend, onda 1 | frontend, ondas 1 a 3 | `slug` do app instalado, e no publicar o identificador da entrega pendente | `deploy.channelEnable`, `deploy.channelStatus`, `deploy.pendingList` e `deploy.publishPending` em `apps/core/src/api/routers/deploy.ts`, todos com a forma `{ ok, errorMessage? }` que `trigger` já usa; `pendingList` devolve commit, autor, mensagem, data, exigência de migrate e total | App de Catálogo recusado por `channelEnable` com causa própria; app sem canal habilitado recusado por `pendingList` e `publishPending`; publicar sem papel devolve recusa, nunca sucesso silencioso |
| IF-002 | CAP-pdc-push-signal | Rota publica do painel escrevendo pela API interna | backend, onda 1 | frontend, onda 2 | Corpo assinado da entrega, com repositório, branch, commit, autor, mensagem, exigência de migrate e referência do artefato | A rota pública chama a loja de pendência do core pela API interna e não escreve no banco direto; a loja acumula preservando as anteriores | Assinatura inválida recusada antes de qualquer escrita; repositório sem canal habilitado recusado; entrega repetida deduplicada pela loja, não pela rota |

## Execution Sequence

| Phase | Wave | Files | Scope | Done when |
|---|---|---|---|---|
| 1-backend | 1 | apps/core/prisma/schema.prisma, apps/core/prisma/migrations/0017_delivery_channel/migration.sql, apps/core/prisma/migrations/0018_pending_delivery/migration.sql, apps/core/src/api/routers/deploy.ts, apps/core/src/delivery/pending-delivery-store.ts, apps/core/tests/api/delivery-channel.test.ts, apps/core/tests/delivery/pending-delivery-store.test.ts | CAP-pdc-project-registration, CAP-pdc-push-signal | `pnpm --filter @aioson-play-online/core test` verde, com IF-001 e IF-002 servidos e AC-pdc-01, AC-pdc-02, AC-pdc-03 e AC-pdc-04 citados nos testes |
| 1-frontend | 1 | apps/panel/lib/deploy-actions.ts, apps/panel/components/features/DeployChannelCard.tsx, apps/panel/app/(panel)/apps/[slug]/page.tsx, apps/panel/i18n/messages/pt-BR.json, apps/panel/i18n/messages/en.json, apps/panel/tests/lib/deploy-channel-card.test.ts | CAP-pdc-project-surface | `pnpm --filter @aioson-play-online/panel test` verde contra IF-001, com os estados sem entrega e a lista de pendência renderizados e AC-pdc-05, AC-pdc-12 e AC-pdc-16 citados |
| 2-backend | 2 | apps/core/src/delivery/artifact-fetcher.ts, apps/core/src/lifecycle/deploy.ts, apps/core/tests/lifecycle/deploy-artifact.test.ts | CAP-pdc-staged-deploy | `pnpm --filter @aioson-play-online/core test` verde, com artefato íntegro publicando, corrompido não publicando, e AC-pdc-07, AC-pdc-09, AC-pdc-14 e AC-pdc-17 citados |
| 2-frontend | 2 | apps/panel/components/ui/dialog.tsx, apps/panel/components/features/DeployGateDialog.tsx, apps/panel/app/api/deliveries/route.ts, apps/panel/tests/lib/deploy-gate-dialog.test.ts, apps/panel/tests/lib/deliveries-route.test.ts | CAP-pdc-migration-notice | `pnpm --filter @aioson-play-online/panel test` verde contra IF-001 e IF-002, com o gate bloqueando sem confirmação de backup e a rota recusando assinatura inválida, citando AC-pdc-08 |
| 3-frontend | 3 | apps/panel/lib/workspace-role.ts, apps/panel/tests/lib/deploy-channel-role.test.ts | CAP-pdc-membership-visibility | `pnpm --filter @aioson-play-online/panel test` verde, com dono e administrador publicando, membro lendo sem publicar, e AC-pdc-10, AC-pdc-11 e AC-pdc-13 citados |

`Depends on`: `2-backend` e `2-frontend` dependem de `1-backend` (IF-001 e
IF-002); `2-frontend` depende também de `1-frontend`, porque o gate é aberto
pelo card. `3-frontend` depende de `1-frontend`.

A integração de cada fase vertical do plano acontece no fim da onda, e não
dentro de um lane: nenhum lane declara uma fase pronta sozinho. É o custo que a
escolha por lanes traz, e está registrado aqui para não surpreender.

## Dependências externas declaradas

Estas não fecham com entrega deste repositório, e o plano não as agenda. Cada uma
tem substituto no ambiente simulado que permite exercer a fase local.

| Dependência | Repositório | Fase que espera | Substituto local |
|---|---|---|---|
| Sinal de entrega disparado pela tela de manutenção do draft, com a declaração de migrate | `aioson-play` desktop | 2 e 3 | Requisição manual assinada na rota pública, com o mesmo corpo |
| Recepção e guarda do artefato da entrega, servido ao VPS | `aioson-com` | 3 | O container `marketplace` do `docker/dev-vps`, que já empacota e serve build por checksum |
| Consulta de projetos por associação, e não só por propriedade | `aioson-com` | 4 | A rota de membros por instalação, que já existe e o painel já consome |
