# Refinement Report — loja-e-operacao-no-vps

- Source briefing: .aioson/briefings/loja-e-operacao-no-vps/briefings.md
- Feedback: .aioson/briefings/{slug}/refinement-feedback.json
- Source hash: bd3f25825aa4865788e38a85b296b25be1444638d419775502e1183567e537fe
- Applied hash: -
- Status: review_generated
- Round: 1
- Next action: collect_feedback
- Approved review authority: nonbinding

## Approved Review Decisions

- None — pending, rejected, deferred, recommended-only, malformed, stale, declined, or unarchived review material is nonbinding.

## Approved Source References

- None

## Findings

- F1 [pending-decision/high/blocking] (pending) proposed-solution: O Catálogo VPS tem quatro travas, e `targets` é só uma delas. Ele exige dono com papel admin, visibilidade PRO ou BUSINESS, artefato SOURCE e `vpsEligible` na versão atual (`aioson-com/lib/subscriber-catalog/products.ts:64-77`, `types.ts:1`, `vps-catalog.ts:45`); o download repete as regras (`downloads.ts:44-51`). Um app publicado pela aba Loja do Deploy falha em todas: nasce PRIVATE, com artefato RUNTIME e sem `vpsEligible` (`lib/store-runtime/publish.ts:71-74` e `:111`, `prisma/schema.prisma:749`). Logo, "loja por padrão" obriga a decidir quem passa a entrar. Pesa nessa decisão o QA de hoje, que confirmou em execução que um app lê o `.env` raiz e o ambiente de outro processo (SF-canal-repositorio-10, elevado a alta). A revisão do admin também olha um pacote ofuscado, sem fonte legível.
- F2 [pending-decision/high/blocking] (pending) open-questions: Resposta à Pergunta 2, pela leitura do código: nada amarra o pacote protegido ao desktop. Ele é um ZIP de até 10 MiB com JS compilado e ofuscado, `package.json` e `manifest.json` (`aioson/src/lib/system-runtime-package.js:695-770`), e o desktop o instala com `npm install --omit=dev` (`aioson-play/src-tauri/src/app_package/install.rs:386-390`). `sidecar_contract` é uma checagem de versão feita só pelo desktop; em `flow-deck` e `v-stage` o termo só aparece no `manifest.json`. Migrations viajam, porque `.sql` e `.prisma` são permitidos. Nenhum pacote foi executado fora do Play nesta medição. O instalador do Online, porém, não o aceita hoje: o `npm ci` falha porque o pacote não leva lockfile (`system-runtime-package.js:290-291`, `apps/core/src/lifecycle/install.ts:372`; testado, `EUSAGE`), e `npm run build` rodaria sem fonte (`install.ts:404-410`). A rota de download do VPS só entrega SOURCE (`aioson-com/app/api/aioson-play/apps/[slug]/versions/[version]/download/route.ts:45`).
- F3 [gap/high] (pending) problem: Defeito novo, que não depende deste briefing: o Online não consegue abrir o que a loja real entrega. A rota de download serve ZIP (`Content-Type: application/zip`, arquivo `-source.zip`), o core salva como `.tgz` (`apps/core/src/install-wizard/marketplace-client.ts:127`) e lê com `tar` (`apps/core/src/cli/runners/tar-extractor.ts:26`). Testei com o `tar` do core e um ZIP: `tar.extract` falha com `TAR_BAD_ARCHIVE`, e `tar.list` termina sem erro e com zero entradas. O assistente então responde `manifest_missing` sobre um pacote válido (`install-runner.ts:377-390`). Os QAs anteriores não pegaram porque o simulador do bench serve `.tgz` (`docker/dev-vps/marketplace/server.mjs:349-352`), e nenhum teste usa ZIP. Não executei contra a loja real.
- F4 [pending-decision/high/blocking] (pending) themes: Abrir a porta sem regra faz um app pago aparecer como gratuito no VPS. O Catálogo decide o que é pago pelo espelho `ServiceApp` e assume gratuito na falta dele (`aioson-com/lib/app-entitlements.ts:201` e `:209-214`). A rota nova não cria esse espelho: `lib/store-runtime` só o consulta em `legacy.ts:28`. A loja também libera o download de um app pago para qualquer conta (`lib/store-runtime/policy.ts:35`), porque no desktop quem cobra é a licença local (`aioson-play/src-tauri/src/licensing/policy.rs`). O Online não tem nenhuma referência a `license_mode`. Isso responde a parte técnica da Pergunta 16; falta a decisão comercial.
- F5 [scope-suggestion/high] (pending) proposed-solution: A medição muda o peso da ordem recomendada. A loja pública tinha 3 apps em 03/11/2026, todos da geração antiga, e só 2 dos 35 apps locais atendem à rota nova (`flow-deck` e `v-stage`). A porta toca três repositórios e depende de F1, F2 e F4. Já aceitar o formato real da loja (F3) e preservar dados na atualização cabem só neste repositório e protegem quem já está no VPS. Isso sugere separar a primeira etapa da opção C em duas.
- F6 [ambiguity/medium] (pending) problem: O Problema 1 mede a pasta local, e isso pode ser lido como o estado da loja. Medição de 03/11/2026: a listagem pública do aioson.com devolve 3 apps (`flow-deck-build`, `atendimento`, `fluency-tube`), todos com `protocolVersion: 0` e visibilidade FREE ou PAID. Como o Catálogo VPS só aceita PRO e BUSINESS, nenhum dos 3 pode aparecer nele hoje. `aioson-crm`, o único com `targets: ["vps"]`, não declara `compatibility` e não passa na rota nova. Esse dado também resolve a Pergunta 4: a inferência em lote não funciona, porque o pacote exige build na máquina do dev. A contagem real de linhas do Catálogo VPS exige um Bearer e não foi medida.
- F7 [pending-decision/medium] (pending) themes: O desktop já resolveu a Pergunta 6. Ao atualizar, ele preserva `.env*`, `*.sqlite`, `*.db`, `data/`, `uploads/`, `storage/`, `.aioson/`, `app-config.yaml` e `db-connection.yaml`, além de tudo o que o pacote novo não entrega (`aioson-play/src-tauri/src/app_package/install.rs:38-58`). O Online só devolve o `.env` (`apps/core/src/lifecycle/update.ts:20-23`). O mesmo app se comporta diferente nos dois lados, e o pacote protegido proíbe `uploads/`, `*.sqlite` e `*.db`, então esses arquivos só existem depois de instalados. A Pergunta 7 continua valendo como teste no bench.
- F8 [pending-decision/medium] (pending) themes: A Pergunta 8 trata o backup como agendado e externo, e isso exige credencial do cliente. Para quem opera sem saber o que é S3, nenhum backup roda até alguém configurar. Hoje o dump é manual, local e guardado por 7 dias (`apps/core/src/dumps/dump-service.ts:20`). A decisão pendente da auditoria de setembro sobre o banco do próprio painel (R1-B-3) segue junto.
- F9 [pending-decision/medium] (pending) themes: A Pergunta 9 fica sem critério porque o briefing não diz o que restaurar. Restaurar só o banco não cobre app em SQLite: são 5 dos 11 apps com Prisma na pasta local, e os 3 apps públicos da loja informam `dbType: sqlite`, embora esse campo tenha `sqlite` como padrão e possa não refletir o app. O Risco 5 pede uma cópia antes de sobrescrever.
- F10 [pending-decision/medium] (pending) open-questions: A Pergunta 10 superestima o conflito com e-mail: a decisão fixada é "Password recovery sem SMTP v1" e trata só da recuperação de senha (`CLAUDE.md`). Além disso, o briefing cobre a falha de um app, mas um servidor que caiu não consegue avisar sobre a própria queda, e PROM-07 promete que o cliente sabe da falha sem abrir o painel. O `aioson.com` já envia e-mail (`aioson-com/lib/email.ts`) e já conhece a instalação pelo dono (`/api/aioson-play/installations/by-id`).
- F11 [gap/medium] (pending) themes: A identidade do app não fecha entre os dois lados. A rota nova permite dois workspaces com o mesmo `runtimeSlug` de até 140 caracteres (`aioson-com/prisma/schema.prisma:661`, `lib/store-runtime/publish.ts:15`) e grava `System.slug` no formato `nome--uuid` (`publish.ts:73`). O Online exige `App.slug` único, de até 64 caracteres (`packages/shared/src/manifest/schema-v2.ts:8`), confere o slug do manifest com o da sessão (`install-runner.ts`) e o Catálogo baixa por `slug`. O desktop resolve com `systemId` e recusa colisão (`app_package/install.rs:252-254`).
- F12 [gap/medium] (pending) open-questions: Perguntas 3 e 5: nada na cadeia grava os campos de VPS. A busca por `manifest_schema_version` não encontra nada em `aioson/src` nem em `aioson-play/src-tauri/src/publishing`, e `publishRuntime` não chama `projectVpsIntent`. Medição dos 35 apps locais do que a verificação precisa pegar: 12 sem `package.json`, 2 sem `start`, 3 com API do Tauri (`aioson-audiotext`, `aioson-capture`, `erp-varejo`). Dos 23 com `package.json`, 13 têm lockfile do npm, 9 de pnpm e 1 nenhum, por isso o `npm ci` do Online falharia em 10 deles mesmo fora da rota nova.
- F13 [pending-decision/medium] (pending) risks: O Risco 2 deixa em aberto quem responde quando um app quebra no VPS, e a promessa "toda recusa diz quem resolve" depende disso. A ficha da loja já tem `supportUrl` e `supportEmail`, ambos opcionais (`aioson-com/lib/store-runtime/publish.ts:17`).
- F14 [pending-decision/medium] (pending) open-questions: A Pergunta 14 não tem meta, e o @product precisa de uma para priorizar. A contagem de apps elegíveis diz pouco hoje, porque a loja pública tem 3 apps. A decisão fixada "TTP ≤ 30min realista" já mede algo parecido.
- F15 [risk/medium] (pending) themes: O Tema 5 depende de dois trabalhos que estão falhando. O QA de hoje de `canal-repositorio` terminou em FAIL, com 3 achados altos sem correção, SF-02 reaberto e todo retorno do OAuth terminando em erro (QA-CRP-F1). `project-deploy-channel` segue em `qa_failed`. Deploy no push aumentaria a frequência de um fluxo que ainda dá acesso às credenciais do Play.
- F16 [scope-suggestion/medium] (pending) identified-gaps: O painel é uma superfície de gestão, e a regra `management-home-widgets` pede que o briefing diga quais decisões a tela inicial serve. Este briefing não diz. O core já produz sinais de atenção (`apps/core/src/background/attention.ts`, `apps/core/src/db-servers/server-signals.ts`). Sem esse recorte, backup e avisos viram mais telas para visitar, o que contraria o Risco 8.
- F17 [pending-decision/low] (pending) open-questions: Pergunta 17: com a loja por padrão, o dev pode desligar o VPS numa versão nova enquanto clientes rodam a anterior. Hoje o Catálogo só anuncia a versão atual (`aioson-com/lib/subscriber-catalog/vps-catalog.ts:28-32`), então a versão instalada simplesmente deixaria de ter atualização, sem nenhuma explicação.
- F18 [ambiguity/low] (pending) context: A Pergunta 13 pede confirmação de uma leitura que não foi contestada: o Dokploy serve como referência de operação, e não como base de código. Os custos estão em `researchs/dokploy-estado-2026-11/summary.md` e a opção D em `solution-options.md`.

## Applied Changes

- None

## Skipped Changes

- None

## Unresolved Comments

- None

## Blocking Items

- None
