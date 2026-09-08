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

### Assinatura por app (AC-cloud-03)

`POST /api/apps/{slug}/subscription` (sessão da conta) abre o Checkout mensal
da Stripe; `DELETE` cancela na hora (Stripe + licença vencida agora). A
ativação chega pelo webhook (`marketplaceServiceAppSlug` na metadata), que
concede `AppSubscription` + `AppLicense` — inclusive para app oficial sem
vendedor. App PAID sem `stripePriceIdMonthly` responde `409 subscribe_unavailable`.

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
- Provedor: `aioson-com` `app/api/catalog/apps/route.ts`,
  `lib/subscriber-catalog/products.ts`, `app/api/aioson-play/installations/`
