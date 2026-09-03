---
feature: project-deploy-channel
verdict: fail
verified_at: 2026-09-03T20:49:02Z
production_entry: https://play.127-0-0-1.sslip.io/apps/{slug} (painel Next.js standalone, `aioson-panel.service` PORT=3003 atrás do Caddy no dev-vps; API interna `aioson-play-online.service` em 127.0.0.1:5181)
---

# QA — project-deploy-channel

## Verdict and blocking findings

**FAIL** — mas nenhum defeito de implementação continua aberto. O canal funciona de
ponta a ponta: uma entrega com artefato real foi baixada, verificada por checksum,
publicada em produção pelo painel, e consumiu a pendência. O que segura a entrega
são **duas decisões do dono** que o Dev corretamente não tomou, e **um ponto de
acabamento** dentro do escopo.

Esta passagem também corrige a anterior. **Duas coisas que eu registrei estavam
erradas**, e a correção importa mais do que o registro:

| Registro anterior | Verdade medida agora |
|---|---|
| QA-PDC-06 Critical — "o botão de publicar não alcança nada" | **Falso positivo.** O alvo `role=dialog >> role=button[…]` resolve o próprio elemento `dialog`: o `expect enabled` passa (um `dialog` nunca está `disabled`), o clique cai no `<pre>` de estado e o `press` foca o container. Com o alvo certo, publica |
| AC-pdc-09 — "a causa da falha não é exibida" | **Errado.** A causa aparece em `role="alert"`: `artifact checksum_mismatch: … announced 000000…`, presente 5s após o disparo e persistente |

O defeito não estava no produto; estava no meu roteiro. Registrado em
`.aioson/learnings/gotchas/walkthrough-role-dialog-resolve-o-dialog.md` para não
custar outro ciclo.

### Achados do ciclo anterior

| Achado | Estado agora |
|---|---|
| QA-PDC-01 — detalhe do app em 500 | corrigido (ciclo anterior), segue verde |
| QA-PDC-02 — `DELIVERY_WEBHOOK_SECRET` sem provisionamento | **aberto** — decisão do dono |
| QA-PDC-03 — `MEMBER` não alcança o painel | **aberto** — decisão do dono |
| QA-PDC-05 — buscador de artefato não montado | **corrigido e verificado em produção** |
| QA-PDC-06 — botão de publicar inerte | **falso positivo, retirado** |
| QA-PDC-07 — dois cards "Deploy", o segundo sem gate | **corrigido e verificado em produção** |

**QA-PDC-05 fechado.** `apps/core/src/api/services.ts:229` constrói
`new ArtifactFetcher({ extractor: opts.extractor })` e `:236` o passa em
`artifacts`. Verificado no boundary vivo, não pela leitura do diff: antes,
`publishPending` respondia `artifact fetcher not configured` para toda entrega;
agora a falha correta aparece por entrega sem artefato
(`artifact_missing: delivery 'dev-d1' carries no verifiable artifact`) e a
publicação com artefato real conclui. O guard
`apps/core/tests/api/services-composition.test.ts` falha se a linha sumir.

**QA-PDC-07 fechado.** O detalhe de um app `github` agora tem **um** card Deploy;
o legado se chama **Repositório**, mantém repo/branch/histórico e, com o canal
ligado, não oferece publicação — diz que ela é do canal, atrás da confirmação de
backup. Asserção explícita no walkthrough: `role=heading[name="Deploy"]>>nth=1 is
not visible` e `role=heading[name="Repositório"] is visible`.

### QA-PDC-02 — Critical — a porta pública do canal segue fechada

Inalterado. Medido de novo:

```
POST https://play.127-0-0-1.sslip.io/api/deliveries → 503 {"ok":false,"error":"delivery_channel_not_configured"}
grep -c DELIVERY_WEBHOOK_SECRET /opt/aioson/play-online/.env → 0
```

O fail-closed está certo e não peço que seja afrouxado. O que falta é geração,
validação, rotação e a linha no `.env` — e, **antes do código**, o formato da
assinatura combinado com quem assina o push (aioson.com e Play desktop).

Isto não impede que a entrega chegue: `deploy.recordDelivery` (IF-002, a
fronteira que a rota pública chama depois de verificar a assinatura) funciona e
foi exercida nesta revisão. O que não existe é a porta que o dev do outro lado
usaria. **CAP-pdc-push-signal tem a mecânica provada e nenhum caminho de entrada
em produção.**

### QA-PDC-03 — High — `MEMBER` segue sem alcançar o painel

Inalterado. `checkWorkspaceMembership` (`apps/panel/lib/auth-actions.ts:614-616`)
admite só `OWNER` e `ADMIN`; todo o resto vai para `/login/ownership-rejection`
antes de existir sessão. CAP-pdc-membership-visibility é a única capacidade sem
nenhuma evidência de produção, e o ramo `MEMBER` de `deriveDeployChannelAccess`
segue sendo código que produção não alcança.

Decisão do dono, não correção de Dev: o painel não tem camada por papel, então
admitir `MEMBER` no login entregaria junto desinstalar app, variáveis de
ambiente, domínios e bancos.

### QA-PDC-08 — Medium — NOVO — a ação principal do card não sustenta o piso de contraste

Primeira medição de runtime que passou do muro de login nesta feature. O botão
**Publicar em produção** do card sai com o par default do painel:

```html
class="… bg-primary text-primary-fg …" type="button">Publicar em produção
```

e mede **2.28:1**, contra os 4.5:1 que AC-pdc-15 exige — nos dois breakpoints.

O que torna isto um achado desta entrega, e não a dívida do painel que o PRD
excluiu: o plano manda, na linha `accessibility` dos Engineering Controls,
*"Card e gate nascem no piso do protótipo, **com o par de contraste corrigido
escopado ao componente**"*. O **gate faz exatamente isso** — o botão de confirmação
carrega `text-[rgb(17_24_39)]` com o comentário registrando 4.71:1 sobre
`--color-danger`. O card não recebeu o mesmo tratamento. O controle foi aplicado
a uma das duas superfícies que ele nomeia.

As outras 22 reprovações de contraste da mesma medição são cromo pré-existente do
painel (`--color-muted` a 2.32:1 no cabeçalho, na trilha e nos rótulos), que o
PRD declara fora do escopo e `identity.md` já registra como dívida medida. Não as
conto contra a entrega.

## CAP/AC evidence table

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-pdc-project-registration | AC-pdc-01 | PASS (semeado) | Botão real "Ligar canal" no painel vivo → `delivery_channel_enabled` 0→1 com `delivery_channel_enabled_at=2026-09-03 20:41:43.727`; o card Deploy passou a montar e o app passou a aceitar entregas. Ressalva: `installSource: github` foi semeado por QA (o dev-vps não tem GitHub OAuth), então o ato de habilitar é real e a instalação pelo Repositório não foi exercida |
| CAP-pdc-project-registration | AC-pdc-02 | **PASS** | Com o canal desligado, as quatro chamadas de `deploy.recordDelivery` na API viva foram recusadas com `{"ok":false,"reason":"channel_not_enabled","errorMessage":"delivery channel is not enabled for app 'flow-deck'"}`, e `SELECT COUNT(*) FROM pending_deliveries` devolveu **0** — nada nasceu, e o descarte tem causa própria registrada |
| CAP-pdc-push-signal | AC-pdc-03 | PASS (semeado) | Três entregas na fronteira IF-002 viva: `pendingCount` 1→2→3, nenhuma substituição. Card no painel lista as três com autor, mensagem, hash e hora |
| CAP-pdc-push-signal | AC-pdc-04 | PASS (semeado) | `deliveryId: qa2-b` repetido → `{"deduplicated":true,"pendingCount":2}`; a contagem não subiu e nenhuma linha nasceu |
| CAP-pdc-project-surface | AC-pdc-05 | PASS (semeado) | Card renderizado no painel vivo: `1 entrega esperando`, "Desde a última publicação em produção, em 03/09/2026, 20:42.", e a linha da entrega com mensagem, `por dev@exemplo.dev`, hash e `time`. O total vem no rótulo da lista. O controle "ver as demais" não foi exercido: a pendência ficou abaixo do limiar de colapso |
| CAP-pdc-project-surface | AC-pdc-12 | PASS (semeado) | Depois da publicação, `text=Em dia` visível (`seeded-05-publish-through-gate`, passo 18). Com canal ligado e pendência vazia: "Em dia" + "Ainda não houve publicação em produção." + "Nada esperando…", sem apresentação de erro |
| CAP-pdc-project-surface | AC-pdc-15 | **FAIL** | `aioson verify:artifact --kind=visual --runtime --file=<página autenticada com o CSS embutido>`: `button.inline-flex ("Publicar em produção")` mede **2.28:1** em desktop e mobile, contra 4.5:1. É a ação principal do card, e o plano exigia o par corrigido escopado ao componente — o gate cumpriu, o card não (QA-PDC-08). Medição também registra `spacing off-grid 1` |
| CAP-pdc-project-surface | AC-pdc-16 | **PASS** | Walkthrough persistido `channel-card-surface.json` **sem estado semeado**, 9/9, fronteira `GET /apps/flow-deck -> 200` provada: card "Atualizações do Catálogo" visível, título "Deploy" ausente, habilitação não oferecida. No app `github`: exatamente um "Deploy" e o legado como "Repositório". No servidor, `deploy.channelEnable` num app de Catálogo recusa com causa própria |
| CAP-pdc-staged-deploy | AC-pdc-07 | **PASS** | Publicação real pelo painel (`seeded-05-publish-through-gate`, 21/21, fronteira `POST /apps/flow-deck` provada). Boundary: `QA-REVERIFY.txt` presente na install dir viva, `.env` preservado (238b), as **três** entregas com `published_at=2026-09-03 20:42:32.900`, `deploy_logs` id 8 `success` no commit do artefato, app servindo 200, card em "Em dia" |
| CAP-pdc-staged-deploy | AC-pdc-09 | **PASS** | Entrega com checksum falso: `deploy_logs` id 9 `failed`, `error_step: artifact_verify`; `qa2-corrupt` segue `published_at NULL`; a install dir manteve a versão anterior; app 200. Causa exibida na tela em `role="alert"`: `artifact checksum_mismatch: … announced 000000…` (`seeded-07-checksum-refused`, 14/14) |
| CAP-pdc-staged-deploy | AC-pdc-14 | **PASS** | As duas metades: artefato íntegro publica (`deploy_logs` id 8 `success`); artefato reprovado falha **antes de extrair**, em `artifact_verify`, e a falha é atribuída à verificação, não ao app |
| CAP-pdc-staged-deploy | AC-pdc-17 | **PASS** | Logo após o disparo, `css=[data-action=publish] button is disabled` e o rótulo vira `Publicando em produção…`; a pendência só é consumida no desfecho, e a falha por checksum a preservou inteira |
| CAP-pdc-migration-notice | AC-pdc-08 | **PASS** | Aviso antes da escolha: "Esta entrega exige migrate. Declarado por dev@exemplo.dev no push de dddd…". Gate como diálogo do design system (`role=dialog`, não `confirm` nativo) com os quatro elementos do desktop: irreversíveis (`prisma migrate deploy` + troca do build), saída de estado, checkbox de backup, e o botão **provado `disabled` antes** e **`enabled` depois** de marcar o backup |
| CAP-pdc-membership-visibility | AC-pdc-10 | FAIL | `MEMBER` não obtém sessão (QA-PDC-03). A segunda metade do AC descreve o dashboard do aioson.com e não é verificável neste repositório |
| CAP-pdc-membership-visibility | AC-pdc-11 | FAIL | Portão de invisibilidade correto no código e coberto por teste; não observável, porque o papel que ele governa não autentica |
| CAP-pdc-membership-visibility | AC-pdc-13 | FAIL | Estado `MEMBER` inalcançável por construção (QA-PDC-03) |

Capacidades com evidência real de produção: **5 de 6**. Só
CAP-pdc-membership-visibility segue sem nenhuma. CAP-pdc-project-surface está
parcial: três dos quatro ACs passam e AC-pdc-15 reprova.

## Commands executed and results

- `aioson preflight . --agent=qa --feature=project-deploy-channel`: readiness **BLOCKED** (`capability_runtime_evidence_missing`, `executed_capability_coverage_incomplete` 0/6 — o contador lê evidência persistida, e as provas do canal ficaram deliberadamente fora do `--slug`, ver nota de ambiente)
- `aioson review:prepare . --feature=… --agent=qa --json`: `terminal: false` — nenhuma passagem PASS promovida bloqueia esta revisão
- `aioson prototype:check . --feature=… --strict`: **ok** — 10/10 interações ecoadas, binding `project` corrente
- `aioson ac:test-audit . --feature=… --strict`: **PASS** — 16/16 cobertos, 0 fracos
- `aioson rules:check . --changed`: **RULES=OK** — nenhuma regra violada; 6 advisories `MED` de tamanho de função e acoplamento
- `aioson harness:check . --slug=…`: **5/5**, 0 critérios sem verificação (o `C1` ganhou `pnpm typecheck` neste ciclo)
- `pnpm typecheck`: limpo nos quatro pacotes
- `pnpm --filter @aioson-play-online/core test`: **553 passed**, 7 skipped (exit 0)
- `pnpm --filter @aioson-play-online/panel test`: **245 passed** (exit 0)
- `md5sum` de `services.ts`, `routers/deploy.ts`, `DeploySection.tsx`, `page.tsx`: **idênticos** entre árvore e VPS; `grep -c ArtifactFetcher apps/core/dist/api/services.js` = 2; `.next/static` presente no bundle standalone
- `curl -sk -X POST …/api/deliveries`: **503** `delivery_channel_not_configured`
- `deploy.recordDelivery` com canal desligado: **recusa** `channel_not_enabled`, 0 linhas criadas
- `deploy.recordDelivery` ×3 mais repetição: `pendingCount` 1→2→3, depois `deduplicated:true` sem subir
- `aioson browser:run … channel-card-surface.json --slug=…`: **PASS 9/9**, `AC-PDC-16: pass`
- `aioson browser:run … seeded-05-publish-through-gate.json`: **PASS 21/21** — AC-pdc-05, 07, 08, 14, 16, 17
- `aioson browser:run … seeded-07-checksum-refused.json`: **PASS 14/14** — AC-pdc-08, 09, 14
- `aioson verify:artifact --kind=visual --runtime --file=<autenticada+CSS embutido>`: **FAIL** — 2.28:1 no botão principal do card (QA-PDC-08); as demais reprovações são cromo pré-existente

## Production-path smoke

- **Entry:** `https://play.127-0-0-1.sslip.io/apps/flow-deck` — painel Next.js standalone (`aioson-panel.service`, `PORT=3003`) atrás do Caddy no dev-vps; sessão de operador por `/dev-login` com `PANEL_DEV_LOGIN=1`, sem credencial roteirizada
- **Trigger:** abrir o card Deploy, clicar **Publicar em produção**, confirmar o backup no gate e confirmar a publicação
- **Real boundary:** server action `publishPendingAction` → `deploy.publishPending` na API interna → `DeployPipeline` → `ArtifactFetcher` (download por loopback, verificação sha-256, extração em staging, troca da install dir com `.env` preservado) → `npm_ci → prisma_migrate → npm_build → pm2_restart → healthcheck`. Fronteira `POST /apps/flow-deck` provada em rede capturada
- **State change:** `QA-REVERIFY.txt` presente em `/opt/aioson/play-online/apps/flow-deck/`; `.env` preservado; as três entregas pendentes carimbadas `published_at=2026-09-03 20:42:32.900`; `deploy_logs` id 8 `success` com `commit_hash=cccc…0003`
- **Visible result:** o card passa a **"Em dia"**, o app segue servindo **200** em `https://flow-deck.127-0-0-1.sslip.io`, e durante a publicação a ação ficou indisponível com o rótulo "Publicando em produção…". Relatório: `.aioson/context/features/project-deploy-channel/browser/channel-card-surface.json` (metade não semeada) e os relatórios de `seeded-05` / `seeded-07`

Segundo smoke — o caminho de falha:

- **Entry:** o mesmo detalhe, com uma entrega cujo checksum anunciado não bate com os bytes
- **Trigger:** o mesmo gesto, até a confirmação
- **Real boundary:** `ArtifactFetcher.fetch` recusa **antes de extrair**
- **State change:** nenhuma publicação; `deploy_logs` id 9 `failed` com `error_step: artifact_verify`; a pendência permanece com `published_at NULL`; a install dir mantém a versão anterior
- **Visible result:** `role="alert"` com `artifact checksum_mismatch: … announced 000000…`, e o card volta a "1 entrega esperando"

Terceiro smoke — a porta pública:

- **Entry:** `POST https://play.127-0-0-1.sslip.io/api/deliveries`
- **Trigger:** sinal de push
- **Real boundary:** handler alcançado; recusa antes de verificar assinatura, por ausência de segredo
- **State change:** nenhuma
- **Visible result:** **HTTP 503** `{"ok":false,"error":"delivery_channel_not_configured"}`

## Prototype fidelity and approved deviations

`prototype:check --strict` = **ok**, 10/10 interações Core ecoadas.

**Cinco dos seis estados vinculados foram vistos renderizados no painel real**:
pendência acumulada, em dia, canal desligado, publicando, e falha (checksum
reprovado, com a causa na tela). Falta só o estado `MEMBER`, inalcançável por
QA-PDC-03. O gate apareceu com os quatro elementos do desktop e com o
travamento até a confirmação de backup provado nos dois sentidos.

A anatomia da linha de entrega confere: mensagem, autor, hash e data por entrega.
O desvio aprovado de 2026-09-03 está honrado — uma ação só, publicar em produção,
sem seletor de ambiente.

**Fidelidade visual foi medida nesta passagem, pela primeira vez.** O muro de
login impede `--runtime --url`; salvei a página autenticada com o CSS embutido e
medi com `--file --runtime`. Resultado em AC-pdc-15 e QA-PDC-08: o piso do
protótipo (zero reprovação de contraste) **não é sustentado pela ação principal do
card**, que sai a 2.28:1. O gate sustenta. As demais reprovações são dívida
pré-existente que o PRD exclui.

## Prototype binding resolution

Owner corrente: `project → .aioson/context/identity.md`, binding `current`,
`prototype_status: current`. Nenhuma referência histórica de outra feature foi
promovida, e nenhuma exclusão histórica foi usada como termo de comparação.

## Engineering-control evidence and recovery result

- **Paridade de migrations** — `0017` e `0018` presentes nos três conjuntos, guard `delivery-channel-migrations-contract.test.ts` verde (9 testes)
- **Aditividade e recuperação** — as migrations seguem aplicadas no MariaDB real; o `flow-deck` sobreviveu a duas rodadas de semeadura e restauração e voltou intacto com `delivery_channel_enabled: 0`. **Recuperação observada em dado real**, duas vezes
- **RULE-pdc-09** — `publishPending` monta `artifact` e não chama `resolveGitCredentials`; o comentário que afirmava o contrário em `routers/deploy.ts:33` foi corrigido neste ciclo e agora diz explicitamente que a resolução pertence só ao canal Repositório. Provado em produção: a publicação correu **sem nenhuma credencial de repositório**, baixando o artefato por HTTP
- **RULE-pdc-01 (consumo só no desfecho)** — provado nos dois sentidos: sucesso carimbou as três entregas; falha por checksum deixou a pendência inteira
- **Checksum antes de publicar (AC-pdc-14)** — provado vivo nas duas direções
- **Fail-closed da rota pública** — confirmado: 503 sem segredo, sem encaminhar nada
- **Autorização** — `deploy.channelEnable` sem `X-Internal-Auth` → **401**; com segredo, recusa app de Catálogo com causa própria; `recordDelivery` recusa app sem canal com causa própria
- **Acessibilidade** — o controle exige o par de contraste corrigido escopado ao componente, para **card e gate**. Cumprido no gate, **não cumprido no card** (QA-PDC-08)
- **Harness** — `harness:check` 5/5, e o `C1` deixou de ser um critério binário sem verificação
- Um conjunto Postgres **não aplica de ponta a ponta** por falha em `0008_dokploy_paas_foundation` (erro 42804). **Pré-existente, fora desta feature**, e não entra no veredito

## Regression/security notes

- **Bypass de gate fechado.** QA-PDC-07 era o achado de segurança mais relevante do ciclo anterior: um botão pré-existente rodava `prisma migrate deploy` em produção sem confirmação de backup e sem papel, ao lado do gate. Com o canal ligado ele não é mais oferecido, e a ausência é explicada na tela em vez de simplesmente sumir
- **Fixture paralelo fechado.** `ArtifactFetcher` deixou de existir só em teste. O guard novo é de **composição**, não de pipeline — a distinção é o ponto: um teste de pipeline é justamente onde a dependência que falta é fornecida
- **Segredo novo sem ciclo de vida (QA-PDC-02).** Segue aberto. A rota fica fechada, que é o lado seguro da falha, mas um segredo combinado entre três repositórios é dívida a fechar antes do lançamento
- **Autorização por papel (QA-PDC-03).** Segue aberta, e a recusa do Dev em afrouxar `checkWorkspaceMembership` segue correta
- Nenhum `security-findings-project-deploy-channel.json` existe; não houve passagem de `@pentester` e nenhum gatilho concreto a exigiu
- Seis advisories `MED` de tamanho de função e acoplamento. Dois são novos porque este ciclo tocou os arquivos (`buildServices` 85 linhas, `DeploySection` 85), não porque os fez crescer além do limite — os dois já estavam acima. Craft, não lei

## Nota de ambiente e de método

O dev-vps **não tem GitHub OAuth configurado** (`/repository` diz isso na tela;
`GITHUB_CLIENT_ID`/`SECRET` presentes e vazios). Como `installSource: github` só é
gravado pelo fluxo OAuth e a CLI instala de tarball ou catálogo, nenhum app do
canal nasce pelo caminho normal aqui, e QA não roteiriza credencial.

Semeei `install_source='github'` e `git_repo_url` na linha do `flow-deck`,
construí um artefato real a partir da própria install dir, servi por loopback
(o transporte que `parseArtifactUrl` admite em dev), exercitei tudo, e **reverti**.
Estado final conferido linha a linha contra o inicial: `marketplace`,
`git_repo_url NULL`, canal 0, `pending_deliveries` 0, `deploy_logs` 0, marcador
removido, app 200.

As evidências assim obtidas estão marcadas `(semeado)` e **não foram persistidas
com `--slug`** — é por isso que `preflight` ainda lê `executed_capabilities 0/6`.
Uma linha escrita à mão não pode contar como instalação que ninguém fez. A única
evidência persistida é a metade não semeada (AC-pdc-16). Scripts replayáveis e o
procedimento de semear/reverter ficam em
`.aioson/qa/walkthroughs/project-deploy-channel/`.

## Independência desta revisão

Continua não havendo independência de fato, e desta vez o custo apareceu: esta
revisão roda no mesmo modelo e na mesma sessão que implementou a correção **e**
que escreveu o relatório anterior — cujo Critical mais grave era meu próprio erro
de roteiro. A primeira leitura genuinamente externa desta entrega ainda não
aconteceu, e o `@validator` que passou 5/5 avaliou o contrato do harness, não a
superfície.

---

# Correction packet

## QA-PDC-08 — a ação principal do card sai a 2.28:1

- **AC:** AC-pdc-15
- **Reprodução exata:**
  ```sh
  curl -sk -c /tmp/s.txt -o /dev/null https://play.127-0-0-1.sslip.io/dev-login
  curl -sk -b /tmp/s.txt https://play.127-0-0-1.sslip.io/apps/flow-deck -o /tmp/card.html
  # embutir a folha referenciada em /tmp/card.html e medir o arquivo
  aioson verify:artifact . --kind=visual --runtime --file=/tmp/card-inlined.html
  ```
- **Esperado:** nenhuma reprovação de contraste na superfície do card, nos dois temas
- **Observado:** `✗ contrast 2.28:1 below 4.5:1 in button.inline-flex ("Publicar em produção")`, em desktop e mobile. O botão sai com `bg-primary text-primary-fg`, o par default do painel
- **Caminhos suspeitos:**
  - `apps/panel/components/features/DeployChannelCard.tsx:306` — `<Button type="button" onClick={() => setGateOpen(true)}>`, variante default, sem o par corrigido
  - o mesmo vale para o botão **Ligar canal** do estado desligado, que usa a mesma variante
  - `apps/panel/components/features/DeployGateDialog.tsx:288-291` — **o padrão a copiar**: o botão do gate já escopa a tinta acessível ao componente, com a medição registrada no comentário
- **Direção sugerida:** escopar ao componente o par que o protótipo usa, como o gate já faz, sem tocar em `globals.css` — é o que a linha `accessibility` dos Engineering Controls pede para card **e** gate
- **Teste que impede a volta:** `apps/panel/tests/lib/deploy-channel-card.test.ts` já lê os tokens reais de `globals.css` e calcula razões WCAG; falta a asserção sobre a tinta do botão principal nos dois temas

## QA-PDC-02 — `DELIVERY_WEBHOOK_SECRET` sem provisionamento (carregado)

- **AC:** AC-pdc-02, AC-pdc-03, AC-pdc-04
- **Reprodução:** `curl -sk -X POST https://play.127-0-0-1.sslip.io/api/deliveries -H "content-type: application/json" -d '{"deliveryId":"probe"}'` → **503**; `docker exec aioson-vps grep -c DELIVERY_WEBHOOK_SECRET /opt/aioson/play-online/.env` → **0**
- **Caminhos:** `apps/core/src/install-wizard/install-runner.ts`, `apps/core/src/cli/config.ts`, `apps/core/src/cli/commands/rotate-secret.ts` — os três lugares onde `INTERNAL_API_SECRET` já vive
- **Rota:** **@product** — o formato da assinatura precisa ser combinado com quem assina o push antes de qualquer código

## QA-PDC-03 — `MEMBER` não alcança o painel (carregado)

- **AC:** AC-pdc-10, AC-pdc-13
- **Reprodução:** ler `apps/panel/lib/auth-actions.ts:614-616` e `:411-413`
- **Rota:** **@product com @sheldon** — a correção exige decidir o que mais um `MEMBER` passa a alcançar num painel cuja autorização é hoje binária

---

_QA-PDC-06 foi retirado: falso positivo do roteiro, não do produto. QA-PDC-01,
QA-PDC-05 e QA-PDC-07 estão fechados e verificados em produção. Dos três itens
acima, um é de Dev (QA-PDC-08) e dois são decisões do dono._
