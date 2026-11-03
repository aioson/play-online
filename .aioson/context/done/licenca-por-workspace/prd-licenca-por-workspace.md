---
feature: licenca-por-workspace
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

# PRD — Licença por workspace

## Visão

A empresa adiciona seus funcionários a um workspace do aioson.com. Cada
funcionário entra no Play da própria máquina com a **própria conta** e usa os
apps que a empresa comprou. Ninguém empresta a sessão do dono, ninguém pareia
máquina com um master, ninguém depende de rede local.

O direito continua sendo decidido pelo aioson.com e apenas exibido pelo cliente
— a mesma inversão que o `play-online-cloud` já cravou para direito por app.

## Problema

Hoje a licença de app pago é por **conta + dispositivos** (3 assentos por
compra, trial 1) e o Play de uma segunda máquina valida com *a sessão do dono
naquela máquina* (`.aioson/docs/integrations/federation-model.md` §4). Para uma
empresa colocar dez funcionários para trabalhar, o caminho existente é a
Federação: ativar um master, gravar a connection string do `aioson-auth` no
keyring do SO, ler de volta pelo ProductBridge em `127.0.0.1:5180`, publicar o
auth do master na rede local e parear cada satélite atrás de um gate de plano
pago (402 `subscription_required`).

É muita máquina para responder uma pergunta só — *esta pessoa tem direito a este
app?* — e ela quebra nos casos comuns: funcionário fora da LAN, master
desligado, empresa sem máquina sempre ligada. O sintoma que o dono relata é
outro: quem instala apps desktop é a empresa inteira, e o modelo de licença
supõe uma pessoa.

A metade nova do produto já responde essa pergunta do jeito simples. O painel do
Play Online pergunta ao aioson.com se a pessoa pode entrar
(`apps/panel/lib/auth-actions.ts:414`, `:609`), e o download de app pago pergunta
o direito de (conta, app) antes de entregar bytes
(`.aioson/docs/integrations/play-online-vps-catalog.md` §3.1). O workspace já é a
fronteira da empresa no aioson.com (`Project`/`ProjectMember`). Falta a licença
saber disso.

## Usuários

| Usuário | O que precisa |
|---|---|
| Dono do workspace | Comprar um app uma vez e liberar para a equipe sem configurar infraestrutura |
| Funcionário (membro do workspace) | Entrar no Play da própria máquina com a própria conta e abrir o app pago da empresa |
| Dono de Play Online | Que o painel na VPS reconheça o workspace da empresa e os co-administradores dele |

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-lpw-workspace-entitlement | A consulta de direito responde por (app, usuário, workspace): membro de workspace que comprou o app recebe direito ativo, sem o app estar na conta pessoal dele | Play (desktop ou online) consulta o aioson.com antes de entregar ou abrir um app pago | required | É a mudança que dispensa a Federação para licenciamento; tudo o mais depende dela |
| CAP-lpw-seat-own-identity | O assento é ocupado pelo dispositivo do membro autenticado com a **própria** conta, e o membro enxerga e libera os próprios dispositivos | Funcionário entra no Play dele; dono ou membro gerencia dispositivos no aioson.com | required | Fim do empréstimo da sessão do dono — a fricção concreta que o dono relatou |
| CAP-lpw-lease-revocation | O Play guarda o direito por prazo determinado e revalida quando online; expirado sem confirmação, nega o app com motivo. Sair do workspace tira o acesso dentro do prazo | Passagem do tempo; remoção do membro pelo dono | required | Sem prazo declarado, "licença por workspace" não tem resposta para demissão |
| CAP-lpw-workspace-binding | Vincular a instalação a um workspace passa a valer de fato, e membro OWNER/ADMIN entra no painel como co-administrador | Dono escolhe o workspace na FirstRun ou em Configurações | required | É a primitiva que resolve "de qual workspace é este Play"; hoje a promessa está na tela e não acontece |

## Source Coverage

Não há briefing nem `PROM-*` para esta feature: ela nasce de conversa direta com
o dono, sem fontes cruas para inventariar, e sem superfície visual nova neste
repositório. O lastro está em `## Current System Fit`, com caminho e
comportamento observado para cada CAP. Registrado aqui por exigência de rastro,
não como lacuna a preencher depois.

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-lpw-workspace-entitlement | `apps/core/src/install-wizard/marketplace-client.ts:24-33` declara **cinco** razões de recusa distintas (`unauthenticated`, `entitlement_required` com `code`, `unavailable`, `checksum_mismatch`, `too_large`), e o comentário do próprio arquivo registra que colapsá-las é proibido por RULE-cloud-09. `apps/panel/lib/aioson-com-client.ts:342` fixa `entitlement: not_required\|active\|missing\|expired` e `:389-393` normaliza valor desconhecido para `missing` em PAID. Do lado provedor, `C:/dev/aioson-com` `app-entitlements.ts:88-137` (`listAppEntitlements`) resolve o direito filtrando **só** por identidade pessoal — `AppSubscription.clientAccountId: userId` e `AppLicense.customerUserId: userId` — e **ignora `AppLicense.customerProjectId`**, que já existe no modelo (`schema.prisma:1897`) e já é gravado na emissão (`licenses.ts:361-383`, rota admin de licenças (`route.ts:101`)). O workspace é `Project`/`ProjectMember` com `WorkspaceRole OWNER\|ADMIN\|MEMBER` (`schema.prisma:337,376,111`) | extend | Preservar as cinco razões, os quatro estados de `entitlement` e a distinção entre `app_subscription_required` e `app_subscription_expired`; a resolução do direito passa a considerar os workspaces de que a conta é membro, não só as compras pessoais dela |
| CAP-lpw-seat-own-identity | O assento é `AppLicenseActivation` no `aioson-com` (`schema.prisma:1933`: `licenseId`, `clientKind` com `PLAY_DESKTOP` ou `PLAY_ONLINE`, `deviceId`, `aiosonPlayId`, `status`, `releasedAt`), limitado por `AppLicense.maxDevices` (`:1902`). Quem valida é `aioson-play` (crate `src-tauri`, módulo `licensing::client`, `client.rs:117-135`) (`validate`), e o comentário do próprio arquivo (`:8`) confirma a fricção: "o `bearer` é o token do **owner** (sessão do frontend)". Neste repositório não existe consumidor de licença: a bancada `docker/dev-vps/marketplace/server.mjs` modela direito por conta (`entitlementFor`, linhas 240-246) e assinatura por app (linhas 583-597), mas não modela assento nem dispositivo — é onde a verificação local desta capacidade precisa passar a existir, como `play-online-cloud` fez para a assinatura por app | extend | Preservar `maxDevices`, a contagem e o preço; trocar a identidade que `validate`/`activate` enviam — a do membro logado — e dar ao membro a lista e a liberação que hoje só o dono enxerga. A enumeração de colunas acima carrega uma consequência que precisa ficar explícita: o assento registra o **dispositivo**, nunca a conta que o reivindicou, então "os próprios dispositivos" (AC-lpw-04) e "quem saiu levava qual máquina" (AC-lpw-08) são hoje impossíveis de responder — o assento passa a guardar também a identidade que o ocupou |
| CAP-lpw-lease-revocation | **O lease já existe e está entregue no Play desktop** (`C:/dev/aioson-play`, feature fechada `paid-app-license-status`): módulo `licensing::cache` mantém o silo SQLite `aioson-play-licenses.db` com `offline_until_ms`, `license_expires_at`, `grace_until` e `max_devices`; `licensing::mod` (`mod.rs:36`) fixa `OFFLINE_TTL_MS` em 72h; `mod.rs:141` nega com `revalidation_required` assim que `now_ms >= offline_until_ms` (falha fechada); `client.rs:86-113` renova a janela a cada validação online e, em erro de rede, devolve `Err` **sem tocar o cache**, de modo que o gate segue valendo até a janela vencer; `decide_with_clock` protege contra rollback de relógio (SF-paid-app-license-status-06). No Play Online o direito segue conferido só na instalação (`apps/panel/lib/wizard-actions.ts:157-188`) e na atualização (`apps/core/src/install-wizard/marketplace-client.ts:99-118`) | extend | O mecanismo de prazo, a falha fechada e a tolerância offline **não mudam** — já satisfazem RULE-lpw-04 e RULE-lpw-05. O delta é o que o lease guarda: o direito passa a ser o resolvido por workspace, e a revalidação passa a usar a identidade do membro logado em vez do Bearer do dono. A proteção anti-rollback é preservada (RULE-lpw-11) |
| CAP-lpw-workspace-binding | `apps/panel/lib/auth-actions.ts:414` (`requirePanelAccess`) já aceita dono **ou** membro OWNER/ADMIN, consultando `checkWorkspaceMembership` (`:609`) contra `/api/aioson-play/installations/by-id/{id}/members`, falhando fechado. Mas `linkWorkspaceAction` (`:210`) importa `linkPlayToWorkspace` e **nunca o chama**: só grava `ws:<projectId>` sobre `vpsHostname` (`:240`). Sem `project_id` na instalação, a lista de membros vem vazia e nenhum co-admin entra | extend | Preservar `requirePanelAccess` e a falha fechada; fazer o vínculo chegar ao aioson.com e parar de sobrescrever o hostname da VPS |

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-lpw-01 | Quem decide direito é o aioson.com; o Play nunca decide localmente, apenas exibe o estado recebido | invariant | feature-wide | Herdada de RULE-cloud-01 (`prd-play-online-cloud.md`) |
| RULE-lpw-02 | O assento é reivindicado pelo dispositivo do membro autenticado com a própria conta; a sessão do dono nunca valida licença de terceiro | invariant | CAP-lpw-seat-own-identity | Decisão do dono (2026-09-08): assentos ficam, muda quem reivindica |
| RULE-lpw-03 | O número de assentos por compra não muda com esta feature | invariant | CAP-lpw-seat-own-identity | Decisão do dono (2026-09-08): sem mudança de modelo comercial |
| RULE-lpw-04 | Direito concedido vale por prazo determinado; expirado sem revalidação, o app é negado (falha fechada). O prazo é a janela offline **já vigente** no Play desktop — esta feature não a encurta nem a alonga | rule | CAP-lpw-lease-revocation | Decisão do dono (2026-09-08) pelo mecanismo lease + falha fechada. O número saiu da evidência, não da escolha: `OFFLINE_TTL_MS` já vale 72h em `aioson-play` `licensing::mod` (`mod.rs:36`), e mexer nele regrediria um recurso entregue sem relação com workspace (OQ-6) |
| RULE-lpw-05 | Falha de rede **dentro** do prazo não nega o app; só o vencimento nega | rule | CAP-lpw-lease-revocation | Mesma decisão; tolerância a notebook offline é o motivo do prazo existir |
| RULE-lpw-06 | App FREE nunca consome assento nem exige workspace | invariant | CAP-lpw-workspace-entitlement | Herdada de AC-cloud-13 (apps PAID com assinatura não contam na quota FREE) |
| RULE-lpw-07 | Vincular workspace nunca apaga a identificação da máquina onde o Play roda | invariant | CAP-lpw-workspace-binding | Defeito observado em `auth-actions.ts:240` |
| RULE-lpw-08 | Resposta de direito ausente, malformada ou com valor desconhecido nega o app pago; só uma resposta explícita de direito concede | invariant | CAP-lpw-workspace-entitlement, CAP-lpw-lease-revocation | Convenção já vigente: `aioson-com-client.ts:389-393` normaliza desconhecido para `missing` em PAID e `auth-actions.ts:609-638` devolve `false` em qualquer erro. `classify` marcou `money` como superfície sensível |
| RULE-lpw-09 | O prazo de validade vale para o Play desktop. No Play Online o direito segue conferido na instalação e na atualização, e app já instalado continua servindo | rule | CAP-lpw-lease-revocation | Fronteira herdada de RULE-cloud-07 (instâncias seguem servindo) e do gate no download de RULE-cloud-10; derrubar app em produção numa VPS da empresa é consequência de outra ordem |
| RULE-lpw-10 | Um mesmo dispositivo ocupa no máximo um assento por compra, independente de ter validado pela Federação ou pelo workspace | invariant | CAP-lpw-seat-own-identity | Os dois caminhos coexistem por decisão de escopo; sem esta regra a mesma máquina consumiria dois assentos da mesma compra |
| RULE-lpw-11 | A proteção anti-rollback de relógio do gate de licença continua valendo: relógio recuado além da tolerância força revalidação online em vez de confiar na janela | invariant | CAP-lpw-lease-revocation | `aioson-play` `licensing::mod` (`decide_with_clock`, SF-paid-app-license-status-06). Trocar a origem do direito não pode reabrir esse bypass |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-lpw-01 | Membro do workspace que comprou o app | Direito ativo; app entregue/aberto | AC-lpw-01 |
| BR-lpw-02 | Conta identificada, sem workspace e sem compra pessoal | Direito ausente; convite a assinar, sem baixar nada | AC-lpw-01 |
| BR-lpw-03 | Membro com direito, todos os assentos ocupados | Recusa nomeando o limite, com a saída de liberar um dispositivo | AC-lpw-04 |
| BR-lpw-04 | App FREE | Nenhum assento consumido, nenhum workspace exigido | AC-lpw-05 |
| BR-lpw-05 | Sem rede, dentro do prazo do lease | App abre normalmente; nada é negado | AC-lpw-06 |
| BR-lpw-06 | Sem revalidação, prazo vencido | App negado com motivo visível e caminho de saída | AC-lpw-07 |
| BR-lpw-07 | Membro removido do workspace | Perde o app na primeira revalidação e no máximo ao vencer o prazo | AC-lpw-08 |
| BR-lpw-08 | Login no painel por membro OWNER/ADMIN do workspace vinculado | Entra como co-administrador | AC-lpw-10 |
| BR-lpw-09 | Login no painel por conta que não é dono nem membro | Recusado antes de existir sessão, com auditoria | AC-lpw-10 |
| BR-lpw-10 | Membro cujo direito do workspace venceu (assinatura expirada) | Recusa distinta de "nunca teve direito": `entitlement: expired` com `app_subscription_expired`, nunca colapsada em `missing` | AC-lpw-12 |
| BR-lpw-11 | Resposta de direito ausente, malformada ou com valor desconhecido | Nega o app pago; app FREE segue inalterado | AC-lpw-13 |
| BR-lpw-12 | Co-administrador rebaixado ou removido do workspace com sessão de painel viva | Mantém o painel até a sessão expirar ou ser revogada; novo login já recusa | AC-lpw-14 |
| BR-lpw-13 | App pago já instalado num Play Online cujo workspace perdeu o direito | Continua servindo; a recusa aparece na próxima instalação ou atualização | AC-lpw-15 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-lpw-01 | CAP-lpw-workspace-entitlement | A consulta de direito responde por (app, usuário, workspace): membro de um workspace que comprou o app recebe `entitlement: active` sem ter compra pessoal; conta identificada fora de qualquer workspace com direito recebe `missing` e o convite a assinar; nenhum byte é baixado na recusa, e o cliente nunca decide o direito por conta própria (RULE-lpw-01). `target_repo: aioson-com` | Testes do `aioson-com` citando este AC, cobrindo membro-com-compra-do-workspace, membro-sem-compra e não-membro; smoke com conta de teste |
| AC-lpw-02 | CAP-lpw-workspace-entitlement | No Play Online, o dono que é membro do workspace instala um app comprado pela empresa sem nenhuma mudança de painel: catálogo lista, download entrega, e as **cinco** razões de recusa continuam distinguíveis entre si (`unauthenticated`, `entitlement_required` com `code`, `unavailable`, `checksum_mismatch`, `too_large`), sem colapsar nenhuma delas; o painel apenas exibe o estado recebido (RULE-lpw-01). `target_repo: aioson-play-online` | Testes focados do `marketplace-client` com servidor simulado devolvendo direito herdado de workspace; smoke no painel real do `docker/dev-vps` |
| AC-lpw-03 | CAP-lpw-seat-own-identity | O funcionário entra no Play da máquina dele com a **própria** conta aioson.com e o app pago da empresa abre; a validação registra o dispositivo sob a conta dele, e a sessão do dono não é lida em momento algum (RULE-lpw-02). `target_repo: aioson-play` + `aioson-com` | Teste focado da validação de licença provando que a identidade usada é a do usuário logado; smoke em duas contas distintas na mesma compra |
| AC-lpw-04 | CAP-lpw-seat-own-identity | Com todos os assentos ocupados, o próximo membro recebe recusa que nomeia o limite e oferece liberar um dispositivo; o membro enxerga os próprios dispositivos e libera um, e o app passa a abrir. O limite exercitado é o mesmo de hoje — 3 assentos por compra, 1 no trial (RULE-lpw-03). Uma máquina que já valida pela Federação e passa a validar pelo workspace continua ocupando **um** assento da mesma compra, não dois (RULE-lpw-10). `target_repo: aioson-com` + `aioson-play` | Testes do fluxo de assento no limite, após liberação, e do mesmo dispositivo chegando pelos dois caminhos; smoke manual ocupando os assentos de uma compra de teste |
| AC-lpw-05 | CAP-lpw-workspace-entitlement | App FREE abre para qualquer membro sem consumir assento e sem exigir workspace; a contagem de assentos permanece inalterada depois de instalar e abrir um FREE (RULE-lpw-06). `target_repo: aioson-com` | Teste focado citando este AC comparando a contagem antes e depois |
| AC-lpw-06 | CAP-lpw-lease-revocation | Com o direito concedido e a máquina sem rede, o app continua abrindo enquanto o prazo não venceu; nenhuma recusa aparece por falha de rede (RULE-lpw-05), e o relógio recuado além da tolerância força revalidação em vez de estender a janela (RULE-lpw-11). `target_repo: aioson-play` | Estender a suíte inline já existente de `licensing::mod` (`decide`/`decide_with_clock`) com o direito de origem workspace, sem duplicar o módulo; smoke desconectando a máquina |
| AC-lpw-07 | CAP-lpw-lease-revocation | Vencido o prazo sem revalidação bem-sucedida, o app é negado com motivo legível e um caminho de saída (entrar novamente, ou falar com o dono do workspace); a negação não deixa estado parcial (RULE-lpw-04) e reusa a recusa `revalidation_required` que o gate já emite. `target_repo: aioson-play` | Estender a suíte inline de `licensing::mod` com relógio controlado além da janela e direito de origem workspace; smoke visual da tela de recusa |
| AC-lpw-08 | CAP-lpw-lease-revocation | Membro removido do workspace perde o app na primeira revalidação e, no pior caso, ao vencer o prazo (RULE-lpw-04); a remoção fica registrada na conta do workspace no aioson.com, com data e quem removeu, legível pelo dono sem abrir log de servidor. `target_repo: aioson-com` + `aioson-play` | Teste de ponta a ponta removendo o membro e avançando o relógio; smoke conferindo o registro na tela do workspace |
| AC-lpw-09 | CAP-lpw-workspace-binding | Escolher um workspace na FirstRun vincula a instalação no aioson.com de verdade: reabrir Configurações mostra o workspace vinculado, e uma consulta ao aioson.com confirma o vínculo. Falha de rede deixa a tela em erro explícito, não em sucesso silencioso. `target_repo: aioson-play-online` | Teste focado do fluxo de vínculo com servidor simulado (sucesso e falha); smoke no painel real |
| AC-lpw-10 | CAP-lpw-workspace-binding | Membro OWNER/ADMIN do workspace vinculado entra no painel como co-administrador; conta que não é dono nem membro é recusada antes de qualquer sessão existir, com a recusa auditada. `target_repo: aioson-play-online` | Testes focados de `requirePanelAccess` nos três ramos (dono, membro, estranho); smoke com duas contas no painel real |
| AC-lpw-11 | CAP-lpw-workspace-binding | Depois de vincular um workspace, a identificação da máquina onde o Play roda continua legível no painel junto com o workspace — vincular não apaga a outra informação (RULE-lpw-07). `target_repo: aioson-play-online` | Teste focado provando que as duas informações coexistem após o vínculo; smoke visual em Configurações |
| AC-lpw-12 | CAP-lpw-workspace-entitlement | Direito vencido é uma recusa própria: o membro de workspace cuja assinatura expirou recebe `entitlement: expired` e o código `app_subscription_expired`, distinguível de quem nunca teve direito (`missing` / `app_subscription_required`); a mensagem oferece renovar, não assinar do zero. `target_repo: aioson-com` + `aioson-play-online` | Testes focados do `marketplace-client` e do catálogo cobrindo os dois códigos separadamente; smoke com assinatura cancelada |
| AC-lpw-13 | CAP-lpw-workspace-entitlement | Resposta de direito ausente, malformada ou com estado desconhecido nega o app pago com recusa legível, e nunca o concede por omissão; app FREE segue abrindo (RULE-lpw-08). `target_repo: aioson-play-online` + `aioson-play` | Testes focados alimentando corpo vazio, corpo inválido e estado desconhecido, um por ramo; smoke com o marketplace simulado devolvendo corpo quebrado |
| AC-lpw-14 | CAP-lpw-workspace-binding | Co-administrador rebaixado ou removido do workspace mantém o painel só até a sessão vigente expirar ou ser revogada — um novo login já é recusado, e o **dono da instalação** enxerga as sessões vivas do painel e revoga a do co-administrador, cortando o acesso na requisição seguinte. O prazo máximo é o da sessão, nunca indefinido (RULE-lpw-04). `target_repo: aioson-play-online` | Testes focados de `requirePanelAccess` no novo login após rebaixamento e do corte por revogação de sessão; smoke com duas contas no painel real |
| AC-lpw-15 | CAP-lpw-lease-revocation | Num Play Online cujo workspace perdeu o direito, o app pago já instalado continua servindo; a recusa aparece na próxima instalação ou atualização, com o código de direito correspondente (RULE-lpw-09). `target_repo: aioson-play-online` | Teste focado provando que o app instalado não é interrompido e que a próxima atualização é recusada; smoke no `docker/dev-vps` revogando o direito com o app no ar |

## Escopo do MVP

1. Direito de app resolvido por (app, usuário, workspace), preservando as cinco razões de recusa e os quatro estados de `entitlement` já existentes.
2. Assento reivindicado pelo dispositivo do membro logado com a própria conta, com a mesma contagem de hoje.
3. Lista e liberação de dispositivos acessíveis ao próprio membro.
4. O lease de licença já entregue no Play desktop passa a guardar o direito resolvido por workspace e a revalidar com a identidade do membro; prazo, falha fechada e anti-rollback ficam como estão. No Play Online a conferência segue na instalação e na atualização, sem derrubar app no ar (RULE-lpw-09).
5. Vínculo instalação ↔ workspace funcionando de fato, com co-administrador por membro OWNER/ADMIN e prazo declarado para perder esse acesso.
6. Negar por omissão: resposta de direito ausente ou malformada nunca concede app pago (RULE-lpw-08).

## Fora de escopo

| Item | Motivo |
|---|---|
| Remover ou reescrever a Federação | Continua funcionando como está. `federation-model.md` §5 já classifica parte da máquina como vestigial; aposentar é decisão posterior, quando ninguém mais parear satélite |
| RBAC fino de operador (`play:*`) dentro do Play | O papel de workspace segue grosso (OWNER/ADMIN). Empresa do tamanho descrito quer que todos usem, não uma matriz de permissões. Volta se aparecer pedido concreto |
| SSO dos apps desktop pelo auth de um master | Depende da Federação, que esta feature deliberadamente não substitui |
| Mudança de preço, plano ou número de assentos | Decisão do dono (2026-09-08): assentos e preço ficam como estão |
| Instalar apps do master nos satélites | Pendência antiga da Federação (`federation-model.md` §7), sem relação com licenciamento |
| Quota de apps FREE por workspace | A quota FREE hoje é por instalação hospedada (`PLAY_FREE_APP_QUOTA`, AC-cloud-13) e não foi levantada como problema |

## Fluxos

**Fluxo 1 — Empresa libera um app para a equipe.** O dono compra o app no
aioson.com → adiciona os funcionários ao workspace → cada funcionário entra no
Play da própria máquina com a própria conta → o app pago abre, ocupando um
assento em nome do dispositivo dele. *Falha visível:* assentos esgotados mostra
o limite e a lista de dispositivos, com a ação de liberar um.

**Fluxo 2 — Funcionário viaja sem rede.** O Play guarda o direito com validade →
sem rede, o app abre normalmente enquanto o prazo não vence → ao reconectar, o
Play revalida em silêncio. *Falha visível:* prazo vencido sem revalidação nega o
app com motivo e caminho de saída, sem estado parcial.

**Fluxo 3 — Desligamento.** O dono remove o funcionário do workspace → na
primeira revalidação o Play dele nega o app, e no pior caso ao vencer o prazo →
o dono encontra o registro do evento. *Falha visível:* enquanto o prazo corre, o
acesso persiste — comportamento esperado e declarado, não defeito.

**Fluxo 4 — Play Online da empresa.** O dono vincula a instalação ao workspace
→ os membros OWNER/ADMIN entram no painel como co-administradores → o catálogo
mostra os apps a que o workspace tem direito. *Falha visível:* conta que não é
dono nem membro é recusada antes de existir sessão; falha de rede no vínculo
mostra erro, não sucesso silencioso.

## Métricas de sucesso

| Métrica | Alvo |
|---|---|
| Empresa coloca o segundo funcionário para usar um app pago | Sem ativar Federação, sem parear máquina, sem rede local |
| Passos entre "comprei o app" e "meu funcionário está usando" | Adicionar ao workspace e ele entrar com a própria conta |
| Janela entre remover do workspace e perder o acesso | Dentro do prazo declarado, sempre |
| Regressão no Play Online | Nenhuma: os quatro desfechos de recusa e a quota FREE seguem idênticos |

## Prototype contract

- `prototype: none`
- `manifest: none`
- `status: none` — feature sem superfície visual nova neste repositório. As telas
  tocadas aqui já existem (FirstRun › Vincular Workspace, Configurações ›
  Workspace, login do painel); as telas novas de assento e dispositivo vivem no
  `aioson-com`.
- **Excluded historical references:** `.aioson/briefings/painel-peles/prototype.html`
  (owner: `painel-peles`, status `in_progress`) e
  `.aioson/briefings/project-deploy-channel/prototype.html` (owner:
  `project-deploy-channel`, status `qa_failed`). Nenhum dos dois governa esta
  feature; citados apenas como exclusão histórica.
- `identity: .aioson/context/identity.md` (`project`) — Design-DNA v1 Tinta &
  Ouro. Restringe as mensagens de recusa e a tela de dispositivos a nomear a
  causa e oferecer a saída, no mesmo tom das recusas já entregues pelo
  `play-online-cloud`; layout e componentes seguem com a engine de design.

## Open questions

| # | Questão | Dono | Bloqueia? |
|---|---|---|---|
| OQ-1 | O prazo é configurável por operador, como `PLAY_FREE_APP_QUOTA` é hoje, ou segue constante no binário? | @planner | Não — constante é o que já existe |
| OQ-6 | A janela offline fica nos 72h já entregues (`OFFLINE_TTL_MS`) ou encurta para as ~24h citadas na decisão de 2026-09-08? A decisão do dono escolheu o **mecanismo** entre quatro alternativas; o número foi ilustrativo e a evidência de que 72h já rodava só apareceu no planejamento. Encurtar é regressão num recurso entregue, então o PRD preserva 72h até o dono dizer o contrário | dono | Não — preservar o comportamento vigente é a leitura conservadora; reverter é uma linha |
| OQ-2 | A revalidação acontece na abertura do app, em worker de fundo, ou nos dois? Muda o momento em que o funcionário vê a recusa, não o prazo | @sheldon | Não |
| OQ-3 | Quando um assento volta a ficar livre: na saída do membro, ao vencer o lease, ou só na liberação manual que já existe? Um dispositivo que some por um mês não pode prender assento de uma empresa que tem três | @planner com o dono | Não — a liberação manual (`release-seat`) já cobre o caso enquanto a resposta não vem |
| OQ-5 | RULE-lpw-09 foi inferida da evidência, não pedida: no Play Online o direito segue conferido só na instalação e na atualização, e app no ar não é derrubado. Se a intenção for cortar também na VPS, isto vira AC nova | dono | Não — a inferência preserva o comportamento atual e RULE-cloud-07 |
| OQ-4 | O direito herdado de workspace aparece no catálogo com alguma marca ("via workspace X") ou indistinguível de compra pessoal? | @product na revisão do Sheldon | Não |

## Visual identity

`identity: .aioson/context/identity.md` (`project`). Nenhuma identidade própria
de feature foi criada — não há superfície visual nova neste repositório que
justifique uma. As recusas desta feature herdam o padrão já entregue: nomear a
causa, dar a saída, nunca falhar em silêncio.
