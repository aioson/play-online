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

**Decisão do dono (2026-09-02):** o catálogo é **ligado à assinatura** do dono da
instalação, servido sob o namespace `/api/aioson-play` que o painel já usa. Não
é uma superfície pública anônima.

## 1. Estado atual

### Consumidor — `aioson-play-online`

`apps/panel/lib/aioson-com-client.ts:366` (`fetchMarketplaceCatalog`) chama hoje:

```
GET {AIOSON_COM_URL}/api/marketplace/apps?targets=vps
accept: application/json
(sem Authorization)
timeout: 10s
```

Essa rota **não existe** no aioson.com. O painel degrada com "Catálogo
indisponível" — elegante, mas o canal não funciona.

É também a **única** chamada anônima do arquivo. As outras três levam o Bearer
do dono:

| Linha | Rota | Auth |
|---|---|---|
| 288 | `/api/workspaces` | Bearer |
| 308 | `/api/aioson-play/installations/by-id/{id}` | Bearer |
| 413 | `/api/aioson-play/installations` | Bearer |
| 373 | `/api/marketplace/apps?targets=vps` | **nenhuma** |

O painel já tem o Bearer em mãos quando renderiza a página Catálogo. A chamada
anônima parece premissa não examinada da spec, não decisão de design — é o que
esta decisão corrige.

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

Campos extras são ignorados. Referência: `normalizeCatalogEntry`,
`aioson-com-client.ts:341`.

### Erros e degradação

| Situação | Resultado no painel |
|---|---|
| rede caiu / timeout de 10s | `{ ok: false, reason: 'unavailable' }` |
| status não-2xx | `{ ok: false, reason: 'unavailable' }`, mensagem `marketplace <status>` |
| corpo que não é array nem `{apps}` | `{ ok: false, reason: 'invalid_response' }` |

O painel **nunca** mostra lista vazia silenciosa — o operador leria como
"catálogo sem apps". Um catálogo legitimamente vazio deve responder `200` com
array vazio, e não um 404.

## 4. O que muda de cada lado

### `aioson-play-online` (este repo)

1. `fetchMarketplaceCatalog` recebe o Bearer e passa `Authorization`.
2. Path passa a `/api/aioson-play/apps`.
3. Chamadores passam o Bearer da sessão do dono.
4. **Novo modo de falha:** `unauthorized`. Hoje `CatalogResult` só distingue
   `unavailable` de `invalid_response`; com plano na jogada, "seu plano não
   inclui este catálogo" não pode ser lido como "marketplace fora do ar".
5. **AC-refound-02 precisa ser reescrita** — ela hoje pressupõe catálogo
   anônimo. Dono: @product + @sheldon.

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

1. **Gate de plano:** o filtro por `PRO`/`BUSINESS` vale aqui? Se sim, o que o
   painel mostra quando o plano do dono exclui um app — some da lista, ou
   aparece bloqueado com CTA de upgrade?
2. **Origem de `targets`:** derivado do manifest no publish, ou campo editorial
   independente que o admin controla?
3. **Backfill:** apps publicados antes do campo existir assumem
   `['desktop']` (o default do schema) e somem do catálogo VPS. É o desejado?
4. **`unauthorized` vira AC própria?** É comportamento observável novo, não
   coberto por AC-refound-02 como está.

## 6. Referências

- QA: `.aioson/context/qa-report-play-online-refoundation.md` § QA-FINDING-04
- Consumidor: `apps/panel/lib/aioson-com-client.ts:328-405`
- Manifest: `packages/shared/src/manifest/schema-v2.ts`, `validator.ts`
- Provedor: `aioson-com` `app/api/catalog/apps/route.ts`,
  `lib/subscriber-catalog/products.ts`, `app/api/aioson-play/installations/`
