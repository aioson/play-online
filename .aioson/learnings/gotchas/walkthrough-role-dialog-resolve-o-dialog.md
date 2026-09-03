---
title: "`role=dialog >> role=button[…]` num `<dialog>` nativo resolve o diálogo, não o botão — e o passo reporta `ok`"
scope: [qa, browser, walkthrough, playwright, dialog, panel]
paths:
  - .aioson/qa/walkthroughs/project-deploy-channel/README.md
  - apps/panel/components/ui/dialog.tsx
discovered_at: 2026-09-03
discovered_in: project-deploy-channel (QA-PDC-06, falso positivo)
status: documentado; alvo corrigido nos walkthroughs da feature
---

# Um alvo errado virou um Critical que não existia

## O sintoma

Um walkthrough abria o gate de produção, marcava o backup, clicava em **Publicar
em produção** — e nada acontecia. Todos os passos `ok`:

```
ok  #4 check: check role=checkbox
ok  #6 expect: role=dialog >> role=button[name="Publicar em produção"] is enabled
ok  #7 click: click role=dialog >> role=button[name="Publicar em produção"]
FAIL #9 expect: expected hidden: role=dialog; role=dialog is visible
```

Zero POST na rede capturada, zero linhas no `journalctl` do painel, `deploy_logs`
com a mesma contagem antes e depois, modal aberto oito segundos depois. A leitura
óbvia — e errada — foi "o botão de publicar é inerte em produção", registrada
como QA-PDC-06 Critical.

## A causa

O gate é construído sobre o elemento `<dialog>` nativo
(`apps/panel/components/ui/dialog.tsx`, `showModal()`). Encadear
`role=dialog >> role=button[…]` devolve **o próprio `<dialog>`**, não o botão
dentro dele. A partir daí tudo mente com sinceridade:

| Passo | O que acontece de verdade |
|---|---|
| `expect … is enabled` | passa — um `<dialog>` nunca está `disabled` |
| `click` | acerta o centro da caixa do diálogo, que é o `<pre>` de estado |
| `press Enter` | foca o `<dialog>`; `document.activeElement` vira `DIALOG` e Enter não faz nada |

Nenhum dos três erra alto. O produto estava correto o tempo todo: chamar
`onClick` pela fibra do React, ou disparar `element.click()`, publicava de
verdade — server action, `deploy_logs` nova linha, modal fechando, causa da falha
em `role="alert"`.

## Como escrever o alvo

Mire o controle, não o container. Quando o nome acessível se repete — o gatilho
do card e a confirmação do gate são os dois "Publicar em produção" — desempate
por posição:

```json
{ "do": "click", "target": "css=[data-action=publish] button" }
{ "do": "click", "target": "role=button[name=\"Publicar em produção\"]>>last" }
```

Com esses alvos o mesmo roteiro passa 19/19 e prova a fronteira
(`POST /apps/flow-deck`).

## O irmão que confunde ainda mais

Um painel que não hidratou produz **exatamente o mesmo sintoma**: HTML completo,
200 na rota, nenhum handler ligado, todo botão inerte. No dev-vps isso acontece
quando o `vps-sync` embutido na imagem (anterior ao fix de `.next/static`) roda
em vez do script do repo — ver [Painel sem CSS depois de `vps-sync`](painel-sem-css-standalone-nao-copia-static.md).

Antes de acusar um controle, confirme que ele hidratou:

```js
Object.keys(btn).some((k) => k.startsWith('__reactProps'))
```

`false` significa "a página não hidratou", nunca "o handler está errado".
