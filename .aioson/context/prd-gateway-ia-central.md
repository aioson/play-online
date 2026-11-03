---
feature: gateway-ia-central
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
sheldon_reviewed_at: "2026-09-10"
prototype: null
prototype_status: none
prototype_feature: null
identity: .aioson/context/identity.md
identity_status: project
created: 2026-09-10
---

# PRD: Gateway de IA central, a mesma conexão LLM para Plays hospedados e em VPS próprio

## Vision

O operador que vende apps com IA incluída (a AIOSON primeiro) configura a
Conexão LLM uma vez e todo cliente usa essa conexão, esteja o Play dele no modo
hospedagem ou num VPS próprio. O app continua recebendo só um endereço e uma
credencial restrita; a chave do provedor nunca sai do operador. O operador vê,
por cliente e por app, quanto foi consumido e pode pausar quem precisar, sem
entrar na máquina de ninguém.

## Problem and users

**Operador (dono da Conexão LLM e vendedor do app com IA).** A feature
`play-online-service` (PRD em `C:\dev\sistems\atentimento-pwa\.aioson\context\prd-play-online-service.md`,
CAP-04 e CAP-05) entregou em código o gateway, a credencial por app e o saldo de
respostas, mas o gateway só é alcançável dentro da rede privada do host de
hospedagem. Hoje o operador não tem como incluir IA para um cliente cujo Play
roda num VPS próprio, mesmo que tenha sido ele quem instalou. A saída atual é
colocar a própria chave no `.env` do cliente, o que entrega a chave e acaba com a
medição. O operador também não vê o consumo de ninguém: o saldo só é legível por
quem tem a credencial do app.

**Cliente com Play Online em VPS próprio.** Assina o app com IA incluída e
espera que a IA funcione ao instalar, sem configurar provedor. Hoje o app sobe
sem IA da plataforma e cai na configuração própria, que pede uma chave que ele
não tem.

**Cliente com Play hospedado.** Já recebe a IA do operador. O caminho pelo qual
a credencial dele nasce não muda; as proteções novas desta feature (medição,
limites, revogação, pausa) passam a valer para ele também.

**Decisão do dono (2026-09-10):** gateway central alcançável pela internet,
servindo Plays hospedados e em VPS próprio (`D-eco-1 = A` em
`.aioson/docs/integrations/ecossistema-play-online.md` §9).

**Vocabulário canônico (strings de interface):** "IA da plataforma", "Conexões
LLM", "Consumo", "Pausar IA", "Retomar IA", "Reconectar IA", "Verificar de
novo", "Sem credencial", "Instalação não vinculada", "operador", "franquia",
"extras". Identificadores de código seguem `source-code-language-convention`.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-gic-remote-access | Um Play Online em VPS próprio instala um app que o operador serve e o app sobe com o endereço do gateway e uma credencial própria, sem o dono configurar nada; a IA responde quando a assinatura do app estiver ativa | Dono do Play → "Instalar do Catálogo" | required | Decisão do dono D-eco-1 = A; hoje só o provisioner do hosting entrega o endereço |
| CAP-gic-ownership-proof | O gateway só emite credencial para uma instalação ativa sob a conta que pede, mediante prova de uso único que o aioson.com endereça a este operador, sem receber o token de conta dessa pessoa | Play em VPS → pedido de credencial | required | Exposto à internet, o gateway não pode confiar em quem pede; qualquer um pode operar o componente (Vision de `prd-play-online-cloud.md`), então o token do cliente não pode ir para o operador |
| CAP-gic-enforced-metering | Nenhum app obtém mais respostas comerciais do que franquia + extras, qualquer que seja o comportamento dele; cada resposta entregue consome exatamente uma unidade | App → `generate` | required | Lacuna G6: hoje o débito depende de o app reservar; numa máquina que o operador não controla isso não pode ser opcional |
| CAP-gic-abuse-limits | Assinatura inativa desliga as operações de IA; limites de taxa e de entrada recusam excesso sem tocar no saldo | App → qualquer rota pública | required | Lacuna G8, e hoje `embed`/`memory` respondem sem assinatura: exposto à internet, viraria IA grátis |
| CAP-gic-revocation | Desinstalar revoga a credencial; instalação que deixa de estar ativa sob a conta no aioson.com perde acesso; o operador pausa e retoma a IA de um cliente num app | Dono desinstala; aioson.com muda o registro; operador pausa | required | Lacuna G9; para cliente em VPS a única alavanca do operador é a credencial, não existe tenant para suspender |
| CAP-gic-operator-usage | O operador vê, por cliente e app, franquia, extras, entregas pendentes, último uso, instalações e estado, e age a partir dali | Operador → `Configurações › Conexões LLM`, seção Consumo | required | O pedido do dono é controle centralizado; sem visão de consumo o operador não sabe quem pausar |
| CAP-gic-owner-state | O dono do Play vê no detalhe do app se a IA da plataforma está ativa ou por que não está, e reconecta sem reinstalar | Dono → detalhe do app | required | Em VPS a falha de rede na instalação é mais provável; hoje ela é silenciosa e só uma reinstalação resolve |
| CAP-gic-operation-routing | Modelo por operação e fallback entre provedores | Operador → Conexões LLM | deferred | Lacuna G2; independente de onde o gateway é alcançado; feature própria |
| CAP-gic-vision-embeddings | Imagem e embeddings funcionam com qualquer provedor habilitado | App → `generate` com imagem, `embed` | deferred | Lacunas G3 e G4; defeito do gateway nos dois modos, não desta mudança de alcance |
| CAP-gic-audio | Transcrição de áudio (`transcribe`) e TTS | App → áudio recebido | deferred | Lacuna G5; operação nova |
| CAP-gic-cost-telemetry | Tokens e custo por conta e app | Operador → Consumo | deferred | Lacuna G7; a unidade comercial é a resposta e a lista de consumo já dá a alavanca de controle |
| CAP-gic-third-party-apps | Gateway aberto a apps de outros vendedores | Vendedor terceiro | deferred | D-eco-2 sem decisão; RULE-gic-17 recusa explicitamente |
| CAP-gic-byok-local | Gateway local no core com a chave do próprio dono do VPS | Dono do VPS | deferred | Opção B de D-eco-1, não escolhida; o contrato do app não muda se vier depois |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-gic-remote-access | `apps/core/src/install-wizard/wizard-router.ts` (`playBindingEnv`) só pede a credencial de IA quando o ambiente do core tem `PLAY_AI_GATEWAY_URL` e `PLAY_TENANT_SERVICE_TOKEN`, e os dois só são definidos por `apps/hosting/src/provisioner.ts` (`instanceEnvArgs`). Sem linha `Installation` não há vínculo nenhum. A URL do gateway é gravada no app mesmo quando a credencial falha, e o pedido não tem tempo máximo (`requestAiCredential`, que devolve `null` em silêncio). A hosting API não publica porta (`docker/hosting/docker-compose.yml`, serviço `hosting-api` sem `ports`) e a borda só a alcança para as páginas de bloqueado e não encontrado (`apps/hosting/src/edge/routes.ts`, `apiProxyHandler`; `docker/hosting/edge.json`) | extend | A instalação em VPS conhece o endereço do gateway por configuração própria, com o operador oficial como padrão; as rotas de app do gateway ficam alcançáveis em HTTPS; a etapa de IA ganha tempo máximo e só grava a URL junto com uma credencial válida; "falha não derruba a instalação" é preservado |
| CAP-gic-ownership-proof | `POST /ai/credentials` só aceita o token de tenant `pts1` e confia no `installationId` do corpo (`apps/hosting/src/api/server.ts`, `aiCredentialBody`, `verifyTenantServiceToken`). No aioson-com, a rota de instalação por id (`C:\dev\aioson-com\app\api\aioson-play\installations\by-id\[aioson_play_id]\route.ts`) recusa com 403 `ownership_conflict` quem não é dono, mas distingue 404 de 403 e devolve o e-mail do dono ofuscado. `C:\dev\aioson-com\lib\product-entitlements.ts` já assina com Ed25519 (`PRODUCT_ENTITLEMENT_SIGNING_PRIVATE_KEY`), mas a evidência atual é decisão de direito de produto, sem audiência nem validade: serve como mecanismo de assinatura, não como a prova. O aioson-com não tem caminho de transferência de instalação, só `status` e dono em `AiosonPlayInstallation` | extend | Novo caminho de emissão que aceita prova de uso único do aioson.com, endereçada ao operador, com app e validade; delta no aioson-com (target_repo). O caminho `pts1` continua, só na rede privada |
| CAP-gic-enforced-metering | `apps/hosting/src/llm/gateway.ts` (`AiGateway.handle`) confere `canGenerate` (assinatura ativa e saldo não esgotado), mas não segura unidade, e a contabilidade é opcional (`usage?` em `AiGatewayDeps`); o débito só nasce quando o app chama `/ai/usage/reserve` (`apps/hosting/src/llm/usage-ledger.ts`, `reserve`). Os testes montam o gateway sem ledger (`apps/hosting/tests/llm-gateway.test.ts`). O atendimento reserva antes de gerar (`C:\dev\sistems\atentimento-pwa\lib\squad-processor.ts`) e liquida no recibo (`C:\dev\sistems\atentimento-pwa\lib\queue-worker.ts`) | extend | Toda concessão de `generate` fica coberta por uma unidade segurada, com ou sem reserva do app; gateway sem ledger recusa `generate`; nenhuma versão publicada do atendimento é cobrada em dobro |
| CAP-gic-abuse-limits | `registerAiRoutes` (`apps/hosting/src/api/server.ts`) não limita taxa, valida o corpo antes de autenticar e aceita `content` como `z.unknown()`; `AiGateway.handle` só aplica a contabilidade a `generate`, então `embed` e `memory` respondem com assinatura inativa | extend | Matriz estado × rota (RULE-gic-14); limite de taxa por (instalação, app) e por IP; limites de entrada declarados e aplicados antes do provedor |
| CAP-gic-revocation | `LifecycleUninstall` (`apps/core/src/lifecycle/uninstall.ts`) executa `mark_uninstalling`, `pm2_stop`, `pm2_remove`, `caddy_unbind`, `cert_jobs_abandoned`, `rm_install_dir` e `apps_row_deleted`, sem revogação, e `rm_install_dir` apaga o `.env` que guarda a credencial. `DELETE /ai/credentials` exige `pts1`, não tem chamador, e `revokeAiCredential` (`gateway.ts`) lança erro para linha inexistente. `/ai/usage/*` confere só o HMAC, nunca o registro de revogação. `PrismaAiAccessPolicy` revoga só por status de tenant. Uma instalação que falha ou é cancelada deixa a credencial emitida viva (`apps/core/src/install-wizard/install-runner.ts`) | extend | Revogação pela própria credencial na desinstalação e na instalação falha ou cancelada, com retentativa limitada; revalidação da posse contra o aioson.com; pausa e retomada pelo operador; todas as rotas conferem revogação |
| CAP-gic-operator-usage | A página `/settings/llm` e `apps/panel/lib/llm-actions.ts` listam só as Conexões LLM, na superfície administrativa (`HOSTING_ADMIN_SURFACE`, entrada de menu em `apps/panel/lib/nav-items.ts`). O saldo por (conta, app) só é legível com a credencial do app (`/ai/usage/balance`). `app_ai_credentials` (`apps/hosting/prisma/migrations/202609090001_app_ai_service/migration.sql`) exige `tenant_slug`, é único por (tenant, app), não tem e-mail e nunca preenche `last_used_at`; só tenants hospedados guardam e-mail (`apps/hosting/prisma/migrations/0001_tenant_directory/migration.sql`) | extend | Seção Consumo e ações de pausar e retomar na mesma tela do operador, só no deployment administrativo, uma linha por (conta, app) com as instalações dela |
| CAP-gic-owner-state | O detalhe do app já mostra cartões de estado por integração (`apps/panel/components/features/ManagedDatabaseCard.tsx`, `apps/panel/components/features/DeployChannelCard.tsx`, `apps/panel/components/features/AuthBindingCard.tsx`); nenhum mostra IA; a falha ao pedir a credencial não deixa rastro visível (`requestAiCredential` em `apps/core/src/install-wizard/wizard-router.ts`) | extend | Cartão "IA da plataforma" no detalhe do app, com o mapa de estados abaixo, "Reconectar IA" e "Verificar de novo" |

## MVP scope

1. **Alcance:** gateway alcançável em HTTPS, e Play em VPS pedindo credencial com
   prova de posse do aioson.com (CAP-gic-remote-access, CAP-gic-ownership-proof).
2. **Segurança de consumo antes de abrir:** medição imposta pelo gateway, matriz
   estado × rota, limites de taxa e de entrada (CAP-gic-enforced-metering,
   CAP-gic-abuse-limits). A superfície pública não sobe sem o item 2 (RULE-gic-20,
   AC-gic-33).
3. **Controle:** revogação na desinstalação, revalidação da posse, pausa pelo
   operador, seção Consumo (CAP-gic-revocation, CAP-gic-operator-usage).
4. **Visibilidade para o dono:** cartão "IA da plataforma" (CAP-gic-owner-state).

### Dependências fora deste repositório

- **aioson-com (obrigatória):** reconhecer os operadores registrados (gateway ↔
  conta do operador); emitir, para a sessão do dono, prova de uso único por
  (instalação, conta, app, operador de destino) com validade máxima e recusa
  uniforme para "não registrada" e "de outro dono"; responder à revalidação só
  ao operador para o qual a instalação obteve prova; incluir o e-mail da conta na
  prova só quando o operador de destino é o vendedor do app. Sem isso,
  CAP-gic-remote-access não sai do modo hospedagem.
- **atentimento-pwa (obrigatória para a experiência do cliente final):** tratar
  `operator_suspended` e `rate_limited` como estados de tela, mantendo o
  atendimento manual; sem isso a pausa do operador aparece como erro genérico.
  Condicional: referenciar a própria reserva no `generate`, se o mecanismo de
  AC-gic-08 exigir (OQ-4).
- **Contrato de IA para apps:** `.aioson/docs/integrations/play-online-ai-gateway.md`
  passa a listar os motivos novos, os status HTTP, a matriz estado × rota e a
  emissão por prova de posse, na mesma entrega.

## Out of scope

- Modelo por operação e fallback, imagem e embeddings independentes do provedor,
  áudio, tokens e custo, streaming: capacidades `deferred`, cada uma com
  rationale na tabela.
- Apps de outros vendedores usando o gateway (D-eco-2 sem decisão; RULE-gic-17).
- Gateway local com a chave do dono do VPS (opção B de D-eco-1).
- Declaração no manifest de que o app usa IA da plataforma (G10, D-eco-4). Quem
  decide quais apps recebem IA é a lista do operador (RULE-gic-17).
- Tela para editar a lista de apps que o operador serve: nesta fatia é
  configuração do operador, como o domínio base e os limites do modo hospedagem.
- Mais de um operador por app. O feed de concessões é por vendedor (G11), e esta
  fatia funciona com operador = vendedor.
- Tela de consumo no aioson.com/dashboard; o cliente continua vendo o saldo
  dentro do app.
- Impedir que o dono de uma instalação use a credencial fora do app (D6).
- Política de expiração de reservas nunca liquidadas; o comportamento atual
  ("incerteza fica em reconciliação") é preservado.

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-gic-01 | Nenhuma chave de provedor LLM, chave de hosting ou credencial do operador sai do deployment do operador: nem para VPS, nem para tenant, nem em resposta, log, diagnóstico ou tela | invariant | feature-wide | `assertNoPrivilegedSecrets` em `apps/hosting/src/provisioner.ts`; CAP-04 de `prd-play-online-service.md` |
| RULE-gic-02 | O token de conta aioson.com do dono nunca é enviado ao gateway; a posse da instalação é provada por evidência emitida pelo aioson.com, de vida curta e verificável sem esse token | invariant | CAP-gic-ownership-proof | Vision de `prd-play-online-cloud.md` (qualquer pessoa pode operar o componente) e CAP-cloud-operator-config |
| RULE-gic-03 | O app usa as mesmas duas envs (`PLAY_AI_GATEWAY_URL`, `PLAY_AI_CREDENTIAL`) e as mesmas rotas nos dois modos; um app que funciona hospedado funciona em VPS próprio sem configuração a mais | invariant | CAP-gic-remote-access | Decisão do dono D-eco-1 = A; RULE-cloud-11 (envs canônicas não mudam) |
| RULE-gic-04 | Respostas comerciais concedidas num ciclo nunca passam de franquia + extras daquele (conta, app), qualquer que seja o comportamento do app; gateway sem ledger ligado recusa `generate` | invariant | CAP-gic-enforced-metering | Lacuna G6; CAP-05 de `prd-play-online-service.md` |
| RULE-gic-05 | Cobra-se só entrega comprovada: unidade segurada e não liquidada fica pendente e nunca é liquidada automaticamente; `generate` recusado não segura unidade | rule | CAP-gic-enforced-metering | Decisões comerciais de `prd-play-online-service.md` ("reserva não é cobrança") |
| RULE-gic-06 | Assinatura inativa recusa `generate`, `embed`, `memory` e `reserve`, preservando os extras; franquia esgotada recusa só `generate` e `reserve` | rule | CAP-gic-abuse-limits | `prd-play-online-service.md`: "Assinatura inativa: novas ações de IA ficam indisponíveis, mesmo com extras" |
| RULE-gic-07 | Recusa por limite de taxa ou de entrada não consome nem segura saldo | rule | CAP-gic-abuse-limits | Lacuna G8 |
| RULE-gic-08 | O caminho hospedado de emissão (token de tenant na rede privada) continua funcionando sem ação do dono; as regras novas desta feature valem igualmente para hospedado e VPS | invariant | feature-wide | Decisão do dono: hospedado **e** VPS |
| RULE-gic-09 | Desinstalar um app, ou falhar ou cancelar a instalação depois da emissão, revoga a credencial apresentando a própria credencial; "não existe" e "já revogada" contam como confirmação; falha vira falha parcial auditada, não impede a operação e é tentada de novo por até 24 horas, depois desiste com registro na auditoria | rule | CAP-gic-revocation | Lacuna G9; padrão de falhas parciais de `LifecycleUninstall`; retry de 24 h das decisões pré-feitas do projeto (fallback HTTPS) |
| RULE-gic-10 | O gateway não persiste prompt nem resposta, e nenhuma tela do operador mostra conteúdo de conversa | invariant | CAP-gic-operator-usage | O operador controla consumo, não lê atendimento |
| RULE-gic-11 | A seção Consumo e as ações do operador só existem no deployment administrativo; num Play de cliente a rota responde 404 | invariant | CAP-gic-operator-usage | Mesma regra de `/settings/llm` (`llm-actions.ts`, `resolveAdminEndpoint`) |
| RULE-gic-12 | Nenhuma versão publicada do atendimento que já use o gateway é cobrada em dobro por resposta entregue | invariant | CAP-gic-enforced-metering | Clientes hospedados e VPS ficam em versões diferentes do app; a mudança de medição não pode virar cobrança dupla |
| RULE-gic-13 | aioson.com inalcançável não tira a IA de quem já tem credencial válida; a posse só é dada como perdida quando o aioson.com responde que a instalação não está ativa ou pertence a outra conta. A janela de revalidação é configurável e nunca maior que 24 horas | rule | CAP-gic-revocation | RULE-cloud-07 (instâncias seguem servindo com o modo hospedagem fora do ar) |
| RULE-gic-14 | Cada rota pública responde conforme a matriz estado × rota abaixo; a matriz é normativa | invariant | CAP-gic-abuse-limits | Revisão Sheldon 2026-09-10: `/ai/usage/*` hoje ignora revogação |
| RULE-gic-15 | A emissão exige prova de uso único, endereçada ao operador de destino, com app e validade máxima; o aioson.com só emite prova para operador registrado e responde igual para "não registrada" e "de outro dono"; toda rota pública tem limite por IP, e a emissão também por instalação, com espera crescente após falhas | rule | CAP-gic-ownership-proof | `.aioson/rules/security-baseline.md` SEC-SBD-08 |
| RULE-gic-16 | Limites de entrada aplicados no servidor antes de chamar o provedor: corpo ≤ 1 MiB, recusado antes de autenticar; `content` só texto ou partes tipadas; tetos por operação (24.000 caracteres e 1.024 tokens em `generate`, 8.000 caracteres em `embed` e `memory`, 256 tokens em `memory`); até 200 mensagens; `systemPrompt` e `text` até 40.000 caracteres; credencial até 4.096 | rule | CAP-gic-abuse-limits | `.aioson/rules/security-baseline.md` SEC-SBD-01; tetos atuais de `gateway.ts` e `server.ts` |
| RULE-gic-17 | O gateway só emite credencial e só atende apps que o operador declara servir, e só pares (conta, app) cuja assinatura chegou pelo feed deste operador; app retirado da lista passa a ser recusado como revogado | rule | CAP-gic-remote-access | Revisão Sheldon: sem regra explícita, o operador pagaria IA de apps de outro vendedor assim que o feed deixar de ser por vendedor (G11) |
| RULE-gic-18 | Existe uma credencial por (instalação, app); reemitir aposenta só a da mesma instalação e app | invariant | CAP-gic-revocation | Hoje o registro é único por (tenant, app); em VPS não há tenant |
| RULE-gic-19 | A superfície pública só fala HTTPS (o core recusa endereço de gateway que não seja `https://`), não libera CORS, nunca recebe credencial ou prova em URL ou query string, nunca as escreve em log, não expõe o caminho `pts1` e não alcança rotas de ciclo de vida de tenant nem capacidades de Docker | invariant | CAP-gic-remote-access | SEC-SBD-06; `docker/hosting/edge.json` serve `:80` sem redirecionar; a hosting API compartilha processo com o socket do Docker |
| RULE-gic-20 | A superfície pública só é servida com medição, limites e verificação de revogação ligados; sem qualquer um deles ela não sobe | invariant | CAP-gic-enforced-metering | MVP item 2 |
| RULE-gic-21 | O Play nunca guarda o token de conta do dono; a prova é obtida enquanto a sessão do dono está presente, no wizard ou na ação "Reconectar IA" | invariant | CAP-gic-ownership-proof | `wizard-router.ts` não recebe o token no `advance`; RULE-gic-02 |
| RULE-gic-22 | A etapa de IA da instalação tem tempo máximo; ao estourar, a instalação segue sem IA e o app fica "Sem credencial" | rule | CAP-gic-remote-access | Hoje o pedido não tem timeout e roda antes do pipeline |

### Matriz estado × rota (RULE-gic-14)

| Estado | `generate` | `embed`, `memory` | `reserve` | `settle`, `release` | `balance` |
|---|---|---|---|---|---|
| ativa | atende | atende | atende | atende | atende |
| franquia e extras esgotados | `exhausted` | atende | `exhausted` | atende | atende |
| assinatura inativa | `subscription_inactive` | `subscription_inactive` | `subscription_inactive` | atende | atende |
| pausada pelo operador | `operator_suspended` | `operator_suspended` | `operator_suspended` | atende | atende |
| limite de taxa excedido | `rate_limited` | `rate_limited` | `rate_limited` | atende | atende |
| revogada, órfã, tenant inativo, posse perdida ou app fora da lista | `credential_revoked` | `credential_revoked` | `credential_revoked` | `credential_revoked` | `credential_revoked` |

`settle` e `release` seguem atendendo com pausa, assinatura inativa ou limite de
taxa porque contabilizam entregas que já aconteceram: pausar não confisca nem
esquece recibos (D8). `rate_limited` responde 429 em qualquer rota; os demais
motivos mantêm o status atual de cada rota (403 no gateway, 409 na reserva).
Todas as rotas continuam sob o limite por IP (RULE-gic-15).

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-gic-01 | Gateway ou aioson.com inalcançável ou sem responder durante a instalação | A instalação conclui dentro do tempo máximo, o app sobe sem IA da plataforma e o cartão mostra "Sem credencial" com "Reconectar IA" | AC-gic-03, AC-gic-24 |
| BR-gic-02 | aioson.com recusa a prova porque a instalação não está ativa sob esta conta | Nenhuma credencial é emitida; o cartão mostra "Instalação não vinculada"; a resposta do aioson.com não distingue "não registrada" de "de outro dono" | AC-gic-06, AC-gic-23, AC-gic-30 |
| BR-gic-03 | Assinatura do app inativa | Operações de IA e reserva recusadas com `subscription_inactive`; extras intactos; o app mantém o atendimento manual | AC-gic-13 |
| BR-gic-04 | Franquia e extras esgotados, assinatura ativa | `generate` e `reserve` recusados com `exhausted`; `embed` e `memory` seguem | AC-gic-14 |
| BR-gic-05 | Operador pausa um (conta, app) | Operações de IA e reserva recusadas com `operator_suspended` até retomar; liquidações seguem; retomar não exige reinstalar nem mexe no saldo | AC-gic-18 |
| BR-gic-06 | App gera sem ter reservado | A concessão fica coberta por uma unidade segurada e o saldo cai; com saldo zero a próxima é recusada | AC-gic-08 |
| BR-gic-07 | aioson.com responde que a instalação não está ativa ou pertence a outra conta | Na revalidação seguinte, dentro da janela configurada, as credenciais dela passam a `credential_revoked` | AC-gic-17 |
| BR-gic-08 | (instalação, app) excede o limite de taxa | Recusa `rate_limited` (429), saldo inalterado, atendida de novo depois da janela | AC-gic-15 |
| BR-gic-09 | App instalado antes de o dono assinar | Credencial emitida; IA recusa `subscription_inactive`; ao chegar a assinatura pelo feed, a IA responde sem reinstalar nem reconectar | AC-gic-26 |
| BR-gic-10 | aioson.com inalcançável na hora da revalidação | Credenciais válidas seguem atendendo; a revalidação tenta de novo; nada é revogado sem resposta explícita | AC-gic-27 |
| BR-gic-11 | Prova vencida, adulterada, já usada, de outra conta, de outra instalação ou endereçada a outro operador | Recusa com motivo próprio; nada é emitido; a credencial em uso da instalação continua intacta | AC-gic-06 |
| BR-gic-12 | Instalação falha ou é cancelada depois de a credencial ser emitida | A credencial é revogada (RULE-gic-09) | AC-gic-16 |
| BR-gic-13 | App que o operador não serve | Sem credencial e sem cartão; se a lista mudar depois, as chamadas passam a `credential_revoked` e o cartão some na próxima verificação | AC-gic-29 |
| BR-gic-14 | Revogação sem confirmação do gateway por 24 horas | O Play desiste com registro na auditoria; o operador ainda pode pausar o (conta, app) | AC-gic-16 |

## Estados do cartão "IA da plataforma"

O cartão aparece no detalhe dos apps que o operador serve. Quando o Play não
conseguiu confirmar isso com o operador, o cartão aparece em "Sem credencial";
se uma reconexão revelar que o operador não serve o app, o cartão some.

| Estado no cartão | Causa | Ação oferecida |
|---|---|---|
| Ativa | credencial válida, assinatura ativa, saldo disponível | — |
| Sem assinatura do app | `subscription_inactive` | "Assine", com o `subscribe_url` do catálogo quando o aioson.com o informa |
| Franquia e extras esgotados | `exhausted` | nenhuma no painel (a compra de extras é do app) |
| Pausada pelo fornecedor | `operator_suspended` | nenhuma |
| Instalação não vinculada | o aioson.com recusou a prova (instalação não ativa sob esta conta) ou a posse foi perdida | nenhuma |
| Sem credencial | app instalado antes desta versão, emissão que falhou ou estourou o tempo máximo | "Reconectar IA" |
| Indisponível | credencial existe, mas o operador está inalcançável, sem Conexão LLM habilitada (`no_connection`) ou com o provedor fora (`provider_unavailable`) | "Verificar de novo" (sem reiniciar o app) |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-gic-01 | CAP-gic-remote-access | Num Play Online em VPS próprio, registrado e ativo no aioson.com e com o endereço do gateway na configuração da instalação, instalar um app que o operador serve faz o app subir com `PLAY_AI_GATEWAY_URL` e `PLAY_AI_CREDENTIAL`, sem nenhum campo novo no wizard | teste do wizard com gateway e aioson.com simulados + smoke em VPS de homologação instalando o atendimento |
| AC-gic-02 | CAP-gic-remote-access | Pela internet o gateway responde só em HTTPS e só às rotas de app (emissão por prova, `/ai/gateway`, `/ai/usage/*`); `/admin/*`, a emissão por `pts1` e as rotas de ciclo de vida de tenant não respondem por esse caminho. Prova RULE-gic-19 | teste das rotas publicadas na borda + requisições externas em homologação para cada rota proibida |
| AC-gic-03 | CAP-gic-remote-access | Com o gateway ou o aioson.com fora do ar, ou aceitando a conexão sem responder, a instalação conclui dentro do tempo máximo da etapa de IA, o app sobe sem IA da plataforma, nenhuma etapa é revertida e o app não recebe `PLAY_AI_GATEWAY_URL` sem credencial. Prova RULE-gic-22 | teste do wizard com gateway derrubado, aioson.com derrubado e servidor que nunca responde |
| AC-gic-04 | CAP-gic-remote-access | O atendimento que funciona num Play hospedado funciona num Play em VPS próprio com as mesmas envs e rotas, sem configuração a mais. Prova RULE-gic-03 | smoke do atendimento nos dois modos em homologação |
| AC-gic-05 | CAP-gic-remote-access | Um app hospedado existente continua recebendo a credencial pelo token de tenant e chamando o gateway pela rede privada sem ação do dono; as regras novas (matriz, medição, limites, revogação, pausa) valem para ele do mesmo jeito que para VPS. Prova RULE-gic-08 | regressão de `apps/hosting/tests/llm-gateway.test.ts` e do provisioner rodando com o ledger ligado + casos da matriz repetidos com credencial hospedada |
| AC-gic-06 | CAP-gic-ownership-proof | A emissão para VPS aceita só prova válida do aioson.com para aquela instalação, conta, app e operador; sete casos: válida (emite), vencida, adulterada, já usada, de outra conta, de outra instalação e endereçada a outro operador (os seis recusam com motivo próprio, não emitem e não aposentam a credencial em uso). Prova RULE-gic-15 | teste de contrato da emissão cobrindo os sete casos |
| AC-gic-07 | CAP-gic-ownership-proof | Nenhuma requisição do Play ao gateway carrega o token de conta aioson.com do dono, e o Play não o grava em banco, arquivo ou env. Prova RULE-gic-02, RULE-gic-21 | teste que intercepta as requisições do core ao gateway + busca de um token canário nos logs do gateway, no banco e no diretório do app em homologação |
| AC-gic-08 | CAP-gic-enforced-metering | Um app que chama `generate` sem nunca reservar obtém no máximo franquia + extras respostas concedidas no ciclo; a seguinte é recusada `exhausted`; um gateway montado sem ledger recusa todo `generate`. Prova RULE-gic-04 | teste do gateway com o ledger (store em memória e Prisma) e sem ledger |
| AC-gic-09 | CAP-gic-enforced-metering | No fluxo do atendimento (reservar → gerar → liquidar no recibo de entrega) cada resposta entregue consome exatamente uma unidade, sem contagem dupla, em toda versão publicada do atendimento que já use o gateway. Prova RULE-gic-12 | teste de integração gateway + ledger reproduzindo a sequência de chamadas de cada versão publicada + smoke com recibo real em homologação |
| AC-gic-10 | CAP-gic-enforced-metering | `generate` recusado, por falha do provedor ou por qualquer outro motivo, não segura unidade. Prova RULE-gic-05 | teste do gateway |
| AC-gic-11 | CAP-gic-enforced-metering | Unidade segurada por `generate` e não liquidada aparece como entrega pendente e nunca é liquidada automaticamente. Prova RULE-gic-05 | teste do ledger |
| AC-gic-12 | CAP-gic-enforced-metering | Duas chamadas concorrentes de `generate` com uma unidade restante resultam em exatamente uma concessão | teste de concorrência no store Prisma |
| AC-gic-13 | CAP-gic-abuse-limits | Com assinatura inativa, `generate`, `embed`, `memory` e `reserve` são recusados com `subscription_inactive`, `settle`/`release`/`balance` seguem atendendo e os extras ficam intactos. Prova RULE-gic-06 | teste do gateway e das rotas de uso |
| AC-gic-14 | CAP-gic-abuse-limits | Com franquia e extras esgotados e assinatura ativa, `generate` e `reserve` são recusados `exhausted` e `embed`/`memory` seguem respondendo | teste do gateway |
| AC-gic-15 | CAP-gic-abuse-limits | Com limite de N chamadas por janela configurada para um (instalação, app), a chamada N+1 na mesma janela é recusada `rate_limited` com 429, o saldo não muda, reemitir a credencial não zera a contagem e a primeira chamada da janela seguinte é atendida. Prova RULE-gic-07 | teste com relógio controlado, incluindo reemissão no meio da janela |
| AC-gic-16 | CAP-gic-revocation | Desinstalar um app, hospedado ou em VPS, ou falhar ou cancelar a instalação depois da emissão, revoga a credencial: a próxima chamada é recusada `credential_revoked`. Se o gateway estiver fora, a operação conclui, registra falha parcial auditada e tenta de novo até confirmar; "não existe" ou "já revogada" encerra as tentativas; depois de 24 horas sem confirmação o Play desiste e registra na auditoria. Prova RULE-gic-09 | teste do `LifecycleUninstall` e do install runner com gateway fora do ar e depois restaurado, com credencial inexistente e com relógio controlado passando de 24 h |
| AC-gic-17 | CAP-gic-revocation | Quando o aioson.com responde que a instalação não está ativa ou pertence a outra conta, as credenciais dela passam a `credential_revoked` na revalidação seguinte, sempre dentro da janela configurada, que não aceita valor acima de 24 horas. Prova RULE-gic-13 | teste com relógio controlado e aioson.com simulado + teste de configuração recusando janela acima de 24 h |
| AC-gic-18 | CAP-gic-revocation | O operador pausa a IA de um (conta, app): a próxima chamada de IA ou reserva é recusada `operator_suspended`, liquidações seguem; retomar volta a atender sem reinstalar e sem alterar franquia nem extras | teste das rotas + smoke no painel do operador |
| AC-gic-19 | CAP-gic-operator-usage | Na seção Consumo de `Configurações › Conexões LLM` (sem item novo de menu), o operador vê uma linha por (conta, app) com: e-mail da conta, app, as instalações dela (hospedada ou VPS, com rótulo), franquia usada e total, extras, entregas pendentes, último uso e estado (ativa, pausada, assinatura inativa, esgotada, revogada). O e-mail vem do diretório de tenants (hospedado) ou da prova do aioson.com (VPS); sem e-mail, a linha mostra o id da conta | teste do componente com dados de cada estado e de conta com duas instalações + smoke no painel do operador |
| AC-gic-20 | CAP-gic-operator-usage | A seção Consumo não mostra prompt, resposta nem trecho de conversa, e o gateway não grava esse conteúdo em banco nem em log. Prova RULE-gic-10 | busca de um texto canário enviado em `generate` no banco e nos logs do gateway em homologação + teste da view |
| AC-gic-21 | CAP-gic-operator-usage | "Pausar IA" e "Retomar IA" abrem o modal de confirmação do painel (título com cliente e app, uma linha dizendo que é reversível, botão com o verbo longe de onde um duplo clique cairia, cancelar; foco preso no modal; `Esc` cancela), nunca diálogo nativo, e nada muda antes de confirmar; as ações são operáveis por teclado; o estado aparece em texto, não só por cor; a lista vazia explica que nenhum app pediu IA ainda | teste do componente pelos caminhos confirmar e cancelar (consultas por papel e rótulo) + smoke |
| AC-gic-22 | CAP-gic-operator-usage | A seção Consumo e as ações só existem no deployment administrativo; num Play de cliente a rota responde 404 e nada aparece no menu. Prova RULE-gic-11 | teste da página e de `navItemsFor` |
| AC-gic-23 | CAP-gic-owner-state | No detalhe de um app que o operador serve, o dono vê o estado da IA da plataforma em texto, com a causa e a ação da tabela "Estados do cartão"; nenhum estado mostra credencial, prova nem endereço interno. Prova RULE-gic-01 | teste do cartão para cada linha da tabela + smoke |
| AC-gic-24 | CAP-gic-owner-state | No estado "Sem credencial", o dono aciona "Reconectar IA"; o modal de confirmação avisa que o app vai reiniciar; confirmado, o Play obtém nova prova com a sessão do dono, pede a credencial e reinicia o app com ela, sem reinstalar e sem perder dados; o botão mostra progresso e, se falhar, o motivo; cancelar não muda nada. No estado "Indisponível", "Verificar de novo" atualiza o estado sem reiniciar o app | teste da action pelos caminhos confirmar e cancelar + smoke em homologação com o gateway derrubado e depois restaurado |
| AC-gic-25 | CAP-gic-owner-state | Todos os textos novos existem em pt-BR e en | teste de paridade das mensagens de i18n |
| AC-gic-26 | CAP-gic-remote-access | App instalado antes de o dono assinar recebe credencial; a IA recusa `subscription_inactive` até a assinatura chegar pelo feed e depois responde, sem reinstalar nem reconectar | teste de integração feed → ledger → gateway + smoke em homologação |
| AC-gic-27 | CAP-gic-revocation | Com o aioson.com inalcançável na hora da revalidação, credenciais válidas seguem atendendo e nada é revogado; quando o aioson.com volta e responde que a instalação foi removida, a revogação acontece na revalidação seguinte. Prova RULE-gic-13 | teste com relógio controlado e aioson.com simulado fora do ar e depois respondendo |
| AC-gic-28 | CAP-gic-abuse-limits | Cada célula da matriz estado × rota responde o motivo e o status definidos, inclusive `/ai/usage/*` recusando credencial revogada. Prova RULE-gic-14 | teste parametrizado cobrindo as 30 células |
| AC-gic-29 | CAP-gic-remote-access | App que o operador não declara servir não recebe credencial e não mostra cartão; app retirado da lista passa a receber `credential_revoked` em todas as rotas; conta sem assinatura vinda do feed deste operador não é atendida. Prova RULE-gic-17 | teste da emissão e do gateway com lista do operador alterada + teste do cartão |
| AC-gic-30 | CAP-gic-ownership-proof | A emissão e as demais rotas públicas recusam acima do limite por IP; a emissão também acima do limite por instalação, com espera crescente após falhas seguidas; o aioson.com responde de forma idêntica (status e corpo) para instalação não registrada e para instalação de outra conta. Prova RULE-gic-15 | teste de limite por IP e por instalação + teste negativo de enumeração no aioson-com |
| AC-gic-31 | CAP-gic-abuse-limits | Corpo acima de 1 MiB é recusado com 413 antes de autenticar e sem chamar o provedor; `content` fora de texto ou partes tipadas é recusado com 400; cada teto por operação de RULE-gic-16 tem um caso de estouro recusado sem consumir saldo. Prova RULE-gic-16, RULE-gic-07 | testes negativos por limite, com provedor simulado conferindo zero chamadas |
| AC-gic-32 | CAP-gic-remote-access | O core recusa configurar endereço de gateway que não seja `https://`; as rotas públicas não devolvem cabeçalho CORS liberando outra origem; credencial ou prova enviadas em query string são recusadas; nenhuma credencial ou prova aparece em log do gateway ou do Play. Prova RULE-gic-19 | teste da configuração do core + teste de preflight CORS + busca de credencial canário nos logs em homologação |
| AC-gic-33 | CAP-gic-enforced-metering | Um deployment com a superfície pública habilitada e sem ledger, sem limite de taxa ou sem verificação de revogação configurados não serve as rotas públicas e registra o motivo no log do operador. Prova RULE-gic-20 | teste de boot da hosting API com cada dependência ausente |
| AC-gic-34 | CAP-gic-revocation | Reemitir a credencial de um app numa instalação aposenta só a credencial daquela instalação e app; a mesma conta e app em outra instalação segue atendendo. Prova RULE-gic-18 | teste do registro de credenciais com duas instalações da mesma conta |

## User flows

### Instalar num VPS próprio com assinatura ativa

O dono abre "Instalar do Catálogo" e instala o atendimento. O wizard segue igual.
Na etapa de instalação, com a sessão do dono presente, o Play obtém do aioson.com
uma prova de uso único para aquele app e aquele operador, pede a credencial ao
gateway e sobe o app com as duas envs. No detalhe do app, o cartão "IA da
plataforma" mostra **Ativa**. A primeira resposta de IA entregue consome uma
unidade da franquia.

### Instalar antes de assinar

A credencial é emitida. O atendimento funciona no modo manual e mostra que a IA
depende da assinatura; o cartão mostra **Sem assinatura do app** com "Assine".
O dono assina no aioson.com; o feed ativa o saldo e a IA passa a responder sem
nenhuma ação no Play.

### Operador fora do ar na instalação

A instalação conclui dentro do tempo máximo. O cartão mostra **Sem credencial**
e o botão **Reconectar IA**. Com o operador de volta, o dono clica, confirma no
modal que o app vai reiniciar, vê o progresso, e o cartão passa a **Ativa**. Se
falhar de novo, o cartão diz o motivo.

### Operador controla o consumo

O operador abre a seção Consumo em `Configurações › Conexões LLM`, vê cada
cliente com app, instalações, franquia, extras, pendentes e último uso. Escolhe
**Pausar IA** num cliente e confirma no modal. O app desse cliente passa a
receber `operator_suspended`; o atendimento mostra a IA pausada pelo fornecedor
e mantém o atendimento manual (dependência no atentimento-pwa). **Retomar IA**
volta ao normal sem mexer no saldo.

### Desinstalar

O dono desinstala o app. A credencial é revogada apresentando a própria
credencial. Reinstalar gera uma credencial nova. Se o gateway estiver fora, a
desinstalação conclui, a falha fica registrada na auditoria e o Play tenta de
novo por até 24 horas.

## Success metrics

- **Alcance:** em homologação, toda instalação de app servido pelo operador num
  VPS registrado, com o gateway alcançável, termina com o cartão em "Ativa" ou
  "Sem assinatura do app", sem ação do dono. Medido no smoke de homologação e na
  seção Consumo.
- **Nenhum segredo fora do operador:** zero ocorrência de chave de provedor, chave
  de hosting, token de conta aioson.com, credencial ou prova em log do Play, log
  do gateway, resposta do gateway ou tela. Medido com valores canário em
  homologação.
- **Consumo nunca estoura:** para cada (conta, app), respostas concedidas no ciclo
  ≤ franquia + extras. Conferido no ledger ao fim do smoke.

## Prototype contract

- status: none, por decisão do dono em 2026-09-10 ("Seguir sem protótipo"),
  mesmo com o classificador recomendando um. O layout fino da seção Consumo fica
  com o @dev e a skill de design, dentro dos critérios AC-gic-19 a AC-gic-25.
- prototype: none
- manifest: none
- excluded historical references: nenhuma. `.aioson/briefings/` não tem pasta
  para `gateway-ia-central`, e as pastas existentes (`aioson-play-online`,
  `auth-servico-embarcado`, `dokploy-inspired-paas`, `painel-peles`,
  `play-online-refoundation`, `play-online-studio`) não tratam de IA.
- identity: .aioson/context/identity.md
- As superfícies são estados novos em telas existentes: a seção Consumo entra na
  tela de Conexões LLM do operador e o cartão "IA da plataforma" entra no detalhe
  do app, ao lado dos cartões de banco, deploy e Auth. Nenhum item novo de menu
  nem tela nova de navegação.

## Visual identity

- identity: `.aioson/context/identity.md` (project, Design-DNA v1 Tinta & Ouro).
- Restringe: os tokens da pele ativa; o cartão e a seção Consumo reaproveitam os
  componentes de cartão e tabela já usados no detalhe do app e em Configurações,
  e precisam renderizar corretamente nas oito peles de `Configurações › Aparência`
  (feature `painel-peles`).
- Estado nunca só por cor (AC-gic-21, AC-gic-23); ações por teclado; modal de
  confirmação do painel antes de pausar, retomar e reconectar (regra
  `status-change-confirmation`).

## Decisions taken

- **D1 (dono, 2026-09-10):** gateway central alcançável pela internet para Plays
  hospedados e em VPS próprio (D-eco-1 = A).
- **D2 (padrão aplicado):** a instalação em VPS conhece o endereço do gateway por
  configuração, com o endereço do operador oficial como padrão. O fluxo comum não
  pode pedir nada ao dono, e o vendedor dos apps com IA hoje é a AIOSON. Outro
  operador troca o endereço na instalação; a prova só é emitida para operador
  registrado no aioson.com (RULE-gic-15).
- **D3 (padrão aplicado):** a posse é provada por evidência de uso único do
  aioson.com, endereçada ao operador, não pelo token do dono (RULE-gic-02,
  RULE-gic-15). O operador pode ser terceiro, e o aioson.com já tem assinatura
  Ed25519 para reaproveitar como mecanismo.
- **D4 (padrão aplicado):** a credencial é emitida sem exigir assinatura, só para
  apps que o operador declara servir; o direito é imposto no uso (RULE-gic-06,
  RULE-gic-17). Assinar depois de instalar não exige reinstalar.
- **D5 (padrão aplicado):** a pausa é por (conta, app), a mesma unidade do saldo
  e da assinatura.
- **D6 (consequência de D1, registrada):** quem controla o ambiente do app pode
  usar a credencial fora dele. Isso vale para o dono de um VPS e, com o gateway
  público, também para o dono de um Play hospedado, que já lê o ambiente do app
  na tela de envs (`apps/core/src/api/routers/apps.ts`). O uso fica limitado por
  franquia, extras, limites de taxa e de entrada e tetos por operação, e o
  operador pode pausar. Impedir esse uso está fora do escopo.
- **D7 (dono, 2026-09-10):** seguir sem protótipo; as superfícies são estados em
  telas existentes, sob a identidade do projeto.
- **D8 (Sheldon, padrão aplicado):** com pausa, assinatura inativa ou limite de
  taxa, `settle`, `release` e `balance` seguem atendendo, porque contabilizam
  entregas que já aconteceram (matriz de RULE-gic-14).
- **D9 (Sheldon, padrão aplicado):** o e-mail da conta chega ao operador pela
  prova do aioson.com só quando o operador de destino é o vendedor do app, que já
  tem essa relação com o cliente; sem isso a seção Consumo mostra o id da conta.
- **D10 (Sheldon, padrão aplicado):** janela de revalidação e retentativa de
  revogação com teto de 24 horas, o mesmo teto de retry já adotado pelo projeto
  para o fallback HTTPS.

## Open questions

- **OQ-1 (não bloqueante):** valor padrão da janela de revalidação da posse, até
  o teto de 24 horas (RULE-gic-13). Fica com o @planner, exposto na configuração
  do operador.
- **OQ-2 (não bloqueante):** valores padrão dos limites por (instalação, app), por
  IP e da emissão (RULE-gic-15, AC-gic-15, AC-gic-30), configuráveis pelo operador.
- **OQ-3 (não bloqueante, operacional):** hostname público do gateway do operador
  oficial e o caminho do certificado dele, já que o `ask` da borda hoje recusa
  hostname que não seja de tenant (`apps/hosting/src/api/server.ts`).
- **OQ-4 (não bloqueante):** se o mecanismo de AC-gic-08/AC-gic-09 exigir que o
  app referencie a própria reserva no `generate`, o `atentimento-pwa` precisa ser
  atualizado junto; a escolha do mecanismo é do @planner, e AC-gic-09 é o
  critério.
- **OQ-5 (não bloqueante, fora deste repo):** os riscos do aioson-com levantados
  em `ecossistema-play-online.md` §10 (entrada em workspace por slug, emissão de
  token de provisionamento sem papel de operador) não bloqueiam esta feature, mas
  a prova de posse de D3 deve nascer sem herdar esses defeitos.
- **OQ-6 (não bloqueante):** hoje `pac1` e `pts1` derivam de `HOSTING_API_KEY`,
  que aceita 16 caracteres. O @planner decide se credenciais alcançáveis pela
  internet passam a ter raiz de assinatura própria; se passarem, as credenciais
  hospedadas em uso seguem válidas até serem reemitidas (RULE-gic-08).

## Reference sources

- `.aioson/docs/integrations/ecossistema-play-online.md`: mapa do ecossistema,
  D-eco-1..6, riscos verificados.
- `.aioson/docs/integrations/play-online-ai-gateway.md`: contrato atual do
  gateway, lacunas G1 a G12.
- `C:\dev\sistems\atentimento-pwa\.aioson\context\prd-play-online-service.md` e
  `implementation-plan-play-online-service.md`: CAP-04, CAP-05, IF-01..IF-05.
- `.aioson/context/done/play-online-cloud/prd-play-online-cloud.md`: RULE-cloud-07,
  RULE-cloud-11, Vision (qualquer pessoa pode operar o componente).
- `.aioson/rules/security-baseline.md`: SEC-SBD-01, SEC-SBD-06, SEC-SBD-08.
- Código inspecionado neste repositório: `apps/hosting/src/llm/gateway.ts`,
  `apps/hosting/src/llm/connections.ts`, `apps/hosting/src/llm/usage-ledger.ts`,
  `apps/hosting/src/llm/billing-events.ts`, `apps/hosting/src/api/server.ts`,
  `apps/hosting/src/api/server-boot.ts`, `apps/hosting/src/provisioner.ts`,
  `apps/hosting/src/edge/routes.ts`, `docker/hosting/docker-compose.yml`,
  `docker/hosting/edge.json`, `apps/core/src/install-wizard/wizard-router.ts`,
  `apps/core/src/install-wizard/install-runner.ts`,
  `apps/core/src/api/routers/app-access.ts`, `apps/core/src/api/routers/apps.ts`,
  `apps/core/src/lifecycle/uninstall.ts`, `apps/panel/lib/llm-actions.ts`,
  `apps/panel/lib/nav-items.ts`, `apps/panel/lib/wizard-actions.ts`.
- Código inspecionado no aioson-com: rota de instalação por id,
  `lib/product-entitlements.ts`, `app/api/apps/ai/grants/route.ts`,
  `lib/ai-credit-grants.ts`, `prisma/schema.prisma` (`AiosonPlayInstallation`).
