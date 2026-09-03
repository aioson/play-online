---
title: "Server Component chamando função de um módulo `'use client'`: 500 em runtime que nenhum build vê"
scope: [panel, next, rsc, server-components, boundary, testes]
paths:
  - apps/panel/lib/app-channel-cards.ts
  - apps/panel/tests/lib/client-boundary.test.ts
discovered_at: 2026-09-03
discovered_in: project-deploy-channel (QA-PDC-01)
status: corrigido, com guard automatizado
---

# Uma função pura exportada do lugar errado derrubou a página inteira

## O sintoma

```
GET /apps          → 200
GET /apps/flow-deck → 500
```

No log do serviço:

```
⨯ Error: Attempted to call resolveAppChannelCards() from the server but
  resolveAppChannelCards is on the client. It's not possible to invoke a client
  function from the server, it can only be rendered as a Component or passed to
  props of a Client Component.
```

A página caía para **todo app**, inclusive os de Catálogo que não têm nada a ver
com a feature que introduziu a função. Regressão sobre superfície que já
funcionava.

## A causa

`resolveAppChannelCards` é uma função pura de três linhas. Ela estava exportada
de `components/features/DeployChannelCard.tsx`, cuja primeira linha é
`'use client'`. **Toda export de um módulo com essa diretiva vira uma referência
de cliente** — inclusive uma função pura que não usa hook nenhum.

O Server Component `app/(panel)/apps/[slug]/page.tsx` importava e chamava essa
função durante o render no servidor, para decidir qual card mostrar antes de
renderizar qualquer coisa. Em dev com Turbopack isso pode passar; no build de
produção, lança.

## Por que nada pegou

| Verificação | Resultado |
|---|---|
| `tsc --noEmit` | limpo — tipos não conhecem a fronteira |
| `next build` | verde — a fronteira é construção de runtime |
| 787 testes de unidade | verdes — todos importam a função direto num contexto Node onde a fronteira não existe |

Só o servidor construído vê o problema. Foi preciso carregar a página no painel
vivo para descobrir. Um smoke que exercita só a API interna por `curl` **não
pega esta classe** — foi exatamente o buraco desta entrega.

## A correção

A função e o tipo foram para `apps/panel/lib/app-channel-cards.ts`, sem
diretiva. O card importa de lá (módulo cliente consumindo módulo compartilhado é
normal) e o Server Component também. O card re-exporta apenas o **tipo**, que é
apagado antes do runtime e não cria referência.

## O guard que impede a volta

`apps/panel/tests/lib/client-boundary.test.ts` varre todo módulo sob `app/` que
**não** tem `'use client'`, resolve os imports relativos e reprova quando um
deles traz um binding `camelCase` de um módulo que tem a diretiva.

A regra usa a convenção do repositório: `PascalCase` é componente e é
legítimo — é para isso que a diretiva existe; `camelCase` é helper ou hook, e o
único motivo para importar um é chamá-lo. Tipos são ignorados.

Provado por mutação: revertendo o import para o módulo cliente, o teste reprova
nomeando arquivo, símbolo e módulo de destino.
