---
description: Contrato do catálogo de apps elegíveis a VPS entre o painel Play Online e o aioson.com
triggers: [marketplace catalog, targets=vps, catálogo VPS, QA-FINDING-04, AC-refound-02, AC-ME-13]
task_types: [implementation, integration, planning]
agents: [product, sheldon, planner, dev]
---

# Catálogo VPS — contrato entre Play Online e aioson.com

Documento de contrato para fechar **QA-FINDING-04**. Escrito a partir do código
dos dois repositórios, não de suposição: cada afirmação abaixo aponta o arquivo
e a linha onde ela pode ser conferida.

**Decisão do dono (2026-09-02):** o catálogo é **ligado à identidade** do dono da
instalação, servido sob o namespace `/api/aioson-play` que o painel já usa. Não
é uma superfície pública anônima.

**Revisão (2026-09-07, feature `play-online-cloud`, RULE-cloud-02):** o gate
passou a ser **por app, não por plano**, nas duas edições. Conta gratuita vê a
lista completa elegível a VPS; cada linha diz se o app é `free` ou `paid` e qual
é o direito desta conta a ele; quem recusa é o **download** (§3.1), nunca a
listagem. O 403 de catálogo (`catalog_plan_required`) deixou de existir.

## 1. Estado atual

### Consumidor — `aioson-play-online` (lado implementado)

`fetchMarketplaceCatalog` (`apps/panel/lib/aioson-com-client.ts`) já fala o
contrato-alvo desde a Fase 6 da refundação: recebe o Bearer do dono, chama
`/api/aioson-play/apps?targets=vps` e mapeia 401 e 403 para razões distintas.
O Bearer é resolvido por `apps/panel/lib/owner-bearer.ts` a partir da sessão
do painel, e as quatro chamadas do arquivo passaram a levar `Authorization`:

| Rota | Auth |
|---|---|
| `/api/workspaces` | Bearer |
| `/api/aioson-play/installations/by-id/{id}` | Bearer |
| `/api/aioson-play/installations` | Bearer |
| `/api/aioson-play/apps?targets=vps` | Bearer |

**Falta o provedor.** Enquanto a rota não existir do outro lado, o painel
responde com o estado (e) de AC-refound-09 ("Catálogo indisponível") — os
demais estados são observáveis hoje.

### Provedor — `aioson-com`

- `app/api/catalog/apps/route.ts` **não é catálogo público**: chama
  `requireCatalogUser(request)` e `resolveCatalogSubscriberPlan(user.id)`,
  aceita `visibility` `PRO`/`BUSINESS` e responde `{ ok, plan, apps }`.
  `lib/subscriber-catalog/products.ts:28` (`isOfficialCatalogProduct`) exige
  ainda `status: PUBLISHED`, `deletedAt: null`, `ownerRole: admin`, release
  corrente com `catalogStatus: PUBLISHED` e artefato `SOURCE`.
- `app/api/aioson-play/installations/*` já existe, com o modelo de auth por
  Bearer que o painel usa.
- `targets` **não existe** no `prisma/schema.prisma`. Não é renomear rota: é
  campo de dados, migration, backfill e filtro.

## 2. Fonte da verdade dos campos

`packages/shared/src/manifest/schema-v2.ts:14` é o contrato do manifest e não
muda (RULE-refound-01). O aioson.com deve persistir e expor o que já está aqui:

| Campo | Tipo | Default | Regra do validator |
|---|---|---|---|
| `targets` | `('desktop' \| 'vps')[]`, min 1 | `['desktop']` | precisa conter `vps` para instalar no Play Online (`validator.ts:89`) |
| `vps_partial` | `boolean` | `false` | — |
| `vps_partial_notes` | `string` ≤ 1000 | — | obrigatório e não-vazio quando `vps_partial` é `true` (`validator.ts:121`) |
| `requires_auth_embedded` | `boolean` | `false` | exige `targets` conter `vps` (`validator.ts:115`) |

## 3. Contrato alvo

### Requisição

```
GET {AIOSON_COM_URL}/api/aioson-play/apps?targets=vps
Authorization: Bearer <bearer do dono da instalação>
accept: application/json
```

### Resposta 200

Array puro **ou** `{ "apps": [...] }` — o normalizador aceita as duas formas
(`aioson-com-client.ts:393`). Cada linha, em **snake_case**:

| Campo | Tipo | Obrigatório | Comportamento do painel |
|---|---|---|---|
| `slug` | string não-vazia | **sim** | linha é descartada em silêncio se faltar |
| `version` ou `latest_version` | string não-vazia | **sim** | idem — aceita qualquer um dos dois nomes |
| `name` | string | não | cai para o `slug` quando ausente ou vazia |
| `description` | string | não | vira `null` |
| `vps_partial` | boolean | não | comparação estrita `=== true`; qualquer outra coisa é `false` |
| `vps_partial_notes` | string não-vazia | não | vira `null` |
| `requires_auth_embedded` | boolean | não | comparação estrita `=== true` |
| `pricing` | `'free' \| 'paid'` | não | ausente vira `free`; PAID é o app com espelho de comércio `visibility: paid` + `requiresLicense` |
| `entitlement` | `'not_required' \| 'active' \| 'missing' \| 'expired'` | não | ausente vira `not_required`; FREE é sempre `not_required`; o painel só mostra estado, nunca decide (RULE-cloud-01) |
| `subscribe_url` | string (URL) | não | só em PAID; destino de "Assine para instalar" (página de apps da conta no aioson.com) |

Campos extras são ignorados. Referência: `normalizeCatalogEntry`,
`aioson-com-client.ts`. Provedor: `lib/subscriber-catalog/vps-catalog.ts` +
`lib/app-entitlements.ts` (`listAppEntitlements`).

### 3.1 Download do build (feature `play-online-cloud`, AC-cloud-01)

```
GET {AIOSON_COM_URL}/api/aioson-play/apps/{slug}/versions/{version}/download
Authorization: Bearer <bearer do dono da instalação>
```

Provedor: `app/api/aioson-play/apps/[slug]/versions/[version]/download/route.ts`,
sobre `getCatalogArtifactDownload` (kind `SOURCE`, só releases `vpsEligible`)
com a política de direito **por app** injetada (`assertEntitlement`); os
chamadores antigos de `/api/catalog/...` seguem no gate por plano.

| Situação | Status | Corpo / headers | Razão no core (`marketplace-client.ts`) |
|---|---|---|---|
| build entregue (FREE, ou PAID com direito `active`) | `200` | bytes do artefato; `x-checksum-sha256` (e `X-AIOSON-SHA256`); `Cache-Control: no-store` | `ok` — checksum conferido em stream |
| Bearer ausente/inválido | `401` | `{ ok: false, error: 'authentication_required' }` | `unauthenticated` |
| PAID sem assinatura desta conta | `403` | `{ ok: false, error: 'app_subscription_required', code: 'app_subscription_required' }` | `entitlement_required` + `code` |
| PAID com assinatura vencida/cancelada | `403` | `{ ..., code: 'app_subscription_expired' }` | `entitlement_required` + `code` |
| slug, versão ou release não elegível a VPS | `404` | `{ ok: false, error: 'catalog_app_not_found' \| 'release_not_available' }` | `unavailable` |
| rede, timeout, demais status | — | — | `unavailable` |

O caminho antigo `/api/marketplace/apps/{slug}/versions/{version}/download`
**nunca existiu** no aioson.com e foi retirado do core.

### 3.2 Banco do app (feature `banco-do-app`, AC-bda-16)

O contrato é o build: o manifest **não** tem campo de banco (ele é compartilhado
com o desktop e com o aioson.com). O Play lê do build se o app precisa de banco
e de qual motor, antes de instalar:

| O build traz | O Play entende |
|---|---|
| `prisma/schema.prisma` com `provider = "mysql"` | precisa de banco MySQL/MariaDB |
| `prisma/schema.prisma` com `provider = "postgresql"` | precisa de banco PostgreSQL |
| `prisma/schema.prisma` com `provider = "sqlite"` (ou outro motor) | não precisa de servidor de banco — o assistente fica como sempre foi |
| sem schema, `DATABASE_URL=mysql://…` ou `postgresql://…` no `.env.example` | precisa de banco, o motor do esquema da URL |
| sem schema, `DATABASE_URL=` vazio no `.env.example` | precisa de banco, motor não indicado |
| sem schema, `DATABASE_URL=file:…` (ou nenhum `DATABASE_URL`) | não precisa de servidor de banco |

**Como declarar.** Um app que precisa de banco lê a conexão de `DATABASE_URL`
(ambiente ou `.env`) e a declara no `.env.example` — vazia ou com um valor de
exemplo, nunca uma credencial de verdade. Quem usa Prisma declara o motor no
`provider` do schema; é ele que decide.

**O que o Play entrega (caminho padrão).** Quando o servidor de banco do Play é
MariaDB/MySQL e o Play tem permissão de administrá-lo — o VPS do `install.sh`,
uma instância do modo hospedagem e a imagem de release com `PLAY_DB_ADMIN_URL` —,
a instalação pelo Catálogo cria, sem pedir escolha nenhuma:

- um banco exclusivo `aioson_app_<slug>` e um usuário exclusivo com permissão
  **só nesse banco** — ele não enxerga o banco do Play nem o de outro app;
- o `DATABASE_URL` desse banco no `.env` do app (a senha não aparece em tela,
  log nem auditoria); o app nunca recebe o `DATABASE_URL` do próprio Play;
- as migrations aplicadas na instalação, antes de o app subir; em "Atualizar" e
  "Reinstalar versão atual", com o mesmo `DATABASE_URL`; e pela página do app, em
  "Aplicar migrations". Desinstalar apaga o banco e o usuário.

Um app instalado antes de ter banco ganha um pelo card "Banco do app" da
página dele ("Criar banco"). Atualizar um app sem banco para uma versão que
passa a precisar de banco para antes de trocar a versão e diz para criar o banco
primeiro — nenhuma migration roda.

**Quais migrations o Play aplica.** Só as do Prisma: o build precisa trazer o
`prisma/schema.prisma` **e** a pasta `prisma/migrations/`, e o Play roda
`prisma migrate deploy` (nunca `db push`). Um app com outra ferramenta (Knex,
TypeORM, Drizzle, SQL próprio) aplica as próprias migrations ao iniciar, lendo o
mesmo `DATABASE_URL` — o Play cria o banco e entrega a conexão do mesmo jeito.

**Quando o dono vê a conexão externa.** Só quando o Play não pode servir o
app: o app usa PostgreSQL e o servidor do Play é MariaDB/MySQL; o servidor do
Play é PostgreSQL; ou o Play não tem permissão de criar bancos (por exemplo, a
imagem de release sem `PLAY_DB_ADMIN_URL`). A etapa diz o motivo e pede uma URL
`mysql://` ou `postgresql://`; "Continuar" só habilita depois de um "Testar
conexão" bem-sucedido, feito no servidor. O Play grava esse `DATABASE_URL`,
aplica as migrations nele e **nunca** o apaga — nem na desinstalação.

### 3.3 Manifest 2.1 — agendas, workers e filas (feature `play-vivo`, AC-pv-24 a AC-pv-26)

`manifest_schema_version: "2.1"` é aditivo: tudo de "2.0" continua igual e três
campos opcionais passam a existir. Um manifest "2.0" sem eles instala e
funciona como hoje; um "2.0" que traz algum deles é recusado
(`schedules: requires manifest_schema_version "2.1"`). O `runtime.worker` dos
manifests 2.0 continua reconhecido como o worker de nome `worker`. Esquema:
`packages/shared/src/manifest/background-declarations.ts`.

Na API local de filas (`/background/v1`), o worker recebe `attempt` junto de
`id` e `payload` ao chamar `POST /queues/:queue/claim`. Ele deve devolver esse
mesmo inteiro no corpo de `POST /queue-items/:id/ack` (`{ "attempt": 1 }`) ou
`POST /queue-items/:id/fail` (`{ "attempt": 1, "error": "motivo" }`). Sem
`attempt`, a resposta é 400; uma tentativa cujo lease expirou e foi entregue
de novo recebe 404, sem alterar o lease atual. O segredo do app continua
obrigatório em todas essas chamadas.

```json
{
  "manifest_schema_version": "2.1",
  "schedules": [
    { "name": "tick", "route": "/jobs/tick", "cron": "* * * * *" },
    { "name": "lenta", "route": "/jobs/lenta", "every": "10m", "timeout": 5,
      "timezone": "America/Sao_Paulo", "method": "POST",
      "missed": "catch_up_once", "overlap": "skip" }
  ],
  "workers": [{ "name": "whatsapp", "command": "node worker.mjs", "memory": "256M" }],
  "queues": [{ "name": "processar-fila", "consumer": "route:/queue/processar-fila" }]
}
```

| Campo | Regra |
|---|---|
| `name` (todos) | minúsculas, dígitos e hífen, até 63; único dentro do seu tipo |
| `schedules[].route` | caminho no próprio app: começa com uma `/`, sem `//host`, sem espaço nem `\`, até 512 caracteres |
| `schedules[].cron` / `every` | exatamente um dos dois; `cron` com 5 campos; `every` é `Nm` (N divide 60) ou `Nh` (N divide 24) |
| `schedules[].timezone` | fuso IANA; padrão UTC |
| `schedules[].method` | `POST` (padrão) ou `GET` |
| `schedules[].timeout` | segundos, 1 a 900; padrão 60 |
| `schedules[].missed` | `catch_up_once` (padrão), `skip` ou `run_all` |
| `schedules[].overlap` | `skip` (padrão) ou `queue` |
| `workers[].command` | sem metacaracteres de shell; `memory` de `1M` a `512M`, padrão `256M` (Fase 4) |
| `queues[].consumer` | `route:/caminho` ou `worker:<nome declarado em workers>` (Fase 5) |

**Recusa.** Cada erro nomeia o campo (`schedules[0].route: must start with "/"`).
Na instalação, nada fica para trás; na atualização, a recusa acontece antes de
parar o app e a versão anterior segue rodando.

**Atualização e desinstalação.** A atualização aplica a diferença da declaração
(agenda nova aparece, removida some, alterada muda) preservando o ajuste que o
dono fez no painel. Desinstalar apaga agendas, filas e workers do app; as
execuções ficam no histórico com o app desvinculado.

**Como o Play chama a rota.** Sempre `http://127.0.0.1:<porta do app>` mais a
rota declarada — a porta nunca vem do manifest e nunca é a do core nem a do
Caddy. Cabeçalhos: `Authorization: Bearer <PLAY_BACKGROUND_SECRET>`,
`x-play-run-id`, `x-play-scheduled-for` e `x-play-attempt`. Resposta 2xx é
sucesso; o corpo (até o limite da saída) vai para a execução, com o segredo
omitido se o app o ecoar. Redirecionamento não é seguido: um 3xx falha como
`redirect_refused`. Estourar o `timeout` falha a tentativa; uma falha é
retentada depois de 1, 5 e 30 minutos e, esgotadas as tentativas, aparece em
"Precisa de você".

**O segredo.** A instalação grava no `.env` do app `PLAY_BACKGROUND_SECRET`
(`pbs1.<slug>.<aleatório>`, único por app) e `PLAY_BACKGROUND_URL`
(`http://127.0.0.1:<porta do core>/background/v1`). O app confere o `Bearer`
de cada chamada contra o próprio segredo e recusa o resto. O segredo não
aparece no editor de ambiente do painel, nas saídas nem na auditoria.

**API local.** `PLAY_BACKGROUND_URL` é o endereço pelo qual o app fala com o
Play (enfileirar trabalho, Fase 5), autenticado pelo mesmo `Bearer`. O
endereço é sempre local (`127.0.0.1`); o app nunca fala com o Play pela rede.

**Dependência do aioson.com.** A projeção do Catálogo VPS
(`lib/subscriber-catalog/vps-manifest.ts` no repositório `aioson-com`) só
considerava elegível o manifest "2.0"; ela passa a aceitar "2.0" e "2.1", sem
interpretar os campos novos (teste `tests/vps-catalog-provider-ingest.test.ts`).
Sem essa mudança um app 2.1 some do Catálogo. O Play desktop não confere a
versão do manifest e ignora os campos.

**Bancada.** `docker/dev-vps/marketplace/apps/bg-probe` (0.1.0) declara `tick`
(cada minuto), `falha` (responde 500), `lenta` (responde depois do tempo
limite) e `redireciona` (302 para o core); `GET /api/calls` lista as chamadas
recebidas com o resultado da conferência do `Bearer`. `bg-probe@0.1.1` traz uma
rota sem a barra (a recusa na atualização) e `bg-probe@0.2.0` acrescenta
`resumo`, retira `redireciona` e muda o intervalo de `lenta` (a diferença
aplicada). Publique com `curl http://localhost:15080/__publish/bg-probe/<versão>`.

### Assinatura por app (AC-cloud-03)

`POST /api/apps/{slug}/subscription` (sessão da conta) abre o Checkout mensal
da Stripe; `DELETE` cancela na hora (Stripe + licença vencida agora). A
ativação chega pelo webhook (`marketplaceServiceAppSlug` na metadata), que
concede `AppSubscription` + `AppLicense` — inclusive para app oficial sem
vendedor. App PAID sem `stripePriceIdMonthly` responde `409 subscribe_unavailable`.

### Direito resolvido por (app, usuário, workspace) — feature `licenca-por-workspace`

A pergunta que o provedor responde deixou de ser "esta **conta** comprou este
app?" e passou a ser "esta **pessoa** tem direito a este app?". A licença que
concede pode ser a compra pessoal (`AppLicense.customerUserId`) **ou** a compra
de um workspace de que a conta é membro agora (`AppLicense.customerProjectId`),
que é como a empresa compra uma vez e a equipe usa (AC-lpw-01).

Para o consumidor, nada muda — e isso é o contrato, não uma coincidência:

- os quatro estados de `entitlement` (`not_required`, `active`, `missing`,
  `expired`) continuam sendo os mesmos quatro;
- `app_subscription_required` e `app_subscription_expired` continuam sendo
  códigos distintos, porque a saída na tela é diferente: assinar do zero versus
  renovar (AC-lpw-12);
- as cinco razões de recusa do download continuam distinguíveis entre si
  (RULE-cloud-09);
- direito herdado de workspace é indistinguível de compra pessoal na linha do
  catálogo. O painel exibe o estado recebido e não decide nada (RULE-lpw-01).

A membership é lida **no momento da chamada**: quem sai do workspace perde o
direito na consulta seguinte, sem nenhum mecanismo de revogação próprio. No
Play Online a conferência segue acontecendo na instalação e na atualização, e um
app pago já instalado continua servindo (RULE-lpw-09).

### Erros e degradação

| Situação | Status esperado | Resultado no painel | Estado de AC-refound-09 |
|---|---|---|---|
| Bearer inválido, expirado ou instalação não reconhecida | `401` | `{ ok: false, reason: 'unauthenticated' }` | (c) identidade não aceita — **com** saída de reautenticação |
| identidade aceita, app PAID sem assinatura | `200`, linha com `entitlement: 'missing' \| 'expired'` | linha com "Assine para instalar" (`subscribe_url`) | (d) passou a ser **por linha**; não há mais 403 de catálogo |
| rede caiu / timeout de 10s | — | `{ ok: false, reason: 'unavailable' }` | (e) indisponível |
| qualquer outro status não-2xx (inclusive um 403 inesperado) | `4xx`/`5xx` | `{ ok: false, reason: 'unavailable' }`, mensagem `catalog <status>` | (e) indisponível |
| corpo que não é array nem `{apps}` | `200` | `{ ok: false, reason: 'invalid_response' }` | (e) indisponível |

O painel oferece "entrar novamente" no 401. Um 403 na listagem não é mais um
estado do contrato: o consumidor o trata como indisponível.

O painel **nunca** mostra lista vazia silenciosa — o operador leria como
"catálogo sem apps". Um catálogo legitimamente vazio deve responder `200` com
array vazio, e não um 404 nem um 403.

## 4. O que muda de cada lado

### `aioson-play-online` (este repo — entregue na Fase 6)

1. ✔ `fetchMarketplaceCatalog` recebe o Bearer e passa `Authorization`.
2. ✔ Path passa a `/api/aioson-play/apps`.
3. ✔ Chamadores passam o Bearer da sessão do dono (`owner-bearer.ts`): a página
   Catálogo e o detalhe do app, que resolve a versão publicada.
4. ✔ **Dois modos de falha novos**, não um: `unauthenticated` (401) e
   `forbidden` (403). Foram separados porque levam a saídas diferentes — só o
   primeiro oferece reautenticação.
5. ✔ **AC-refound-09** cobre a listagem autenticada e seus cinco estados;
   AC-refound-02 passou a depender dela em vez de pressupor catálogo anônimo.

### `aioson-com`

1. Campo `targets` no modelo de app publicado + migration + backfill dos apps
   já publicados.
2. Popular `targets` a partir do manifest no publish.
3. Rota nova sob `/api/aioson-play/apps`, reusando a auth por Bearer das
   installations.
4. Filtro: `targets` contém `vps` **e** os portões de publicação que
   `isOfficialCatalogProduct` já aplica.
5. Expor `vps_partial`, `vps_partial_notes` e `requires_auth_embedded`.
6. (play-vivo, §3.3) A projeção do Catálogo VPS aceita `manifest_schema_version`
   "2.0" e "2.1".

## 5. Aberto para @product + @sheldon

1. ✔ **Gate de plano:** ~~vale~~ **superado em 2026-09-07** por RULE-cloud-02
   (`prd-play-online-cloud.md`): o gate é por app, no download; a listagem é
   completa para qualquer conta identificada, com `pricing`/`entitlement` por
   linha e "Assine para instalar" no PAID sem direito.
2. **Origem de `targets`:** derivado do manifest no publish, ou campo editorial
   independente que o admin controla? (OQ-6 do PRD — não muda comportamento
   observável no painel.)
3. ✔ **Backfill:** não há. Apps publicados antes do campo existir assumem
   `['desktop']` e corretamente somem do catálogo VPS; a elegibilidade se
   conquista republicando com `targets` incluindo `vps`.
4. ✔ **Virou AC própria:** AC-refound-09, com 401 e 403 como estados separados
   (BR-refound-09 e BR-refound-10).

## 6. Referências

- QA: `.aioson/context/qa-report-play-online-refoundation.md` § QA-FINDING-04
- Consumidor: `apps/panel/lib/aioson-com-client.ts:328-405`
- Manifest: `packages/shared/src/manifest/schema-v2.ts`, `validator.ts`
- Banco do app: `apps/core/src/app-database/` (`database-requirement.ts` lê o
  build; `server-provisioner.ts`, `migration-runner.ts`, `connection-tester.ts`);
  PRD `.aioson/context/prd-banco-do-app.md`
- Provedor: `aioson-com` `app/api/catalog/apps/route.ts`,
  `lib/subscriber-catalog/products.ts`, `app/api/aioson-play/installations/`
