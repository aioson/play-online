---
title: "`briefing:apply-feedback` apaga tag HTML da prosa do briefing"
scope: [".aioson/briefings/**", "briefing:review", "briefing:apply-feedback"]
agents: [briefing, refiner, product]
recorded_at: 2026-09-03
feature: painel-peles
---

# `briefing:apply-feedback` apaga tag HTML da prosa do briefing

## O que acontece

Qualquer trecho com o formato de tag HTML some do texto do briefing na ida e na
volta do review, **inclusive dentro de crases**, onde é código e não markup.
Medido na rodada 2 de `painel-peles`, em três lugares:

| Enviado | Gravado |
|---|---|
| `` `<html>` `` | `` `` `` |
| `` `<input type="color">` `` | `` `` `` |

Sobra o par de crases vazio, então a frase continua existindo e perde o
substantivo: "põe `data-theme` no `` antes da hidratação".

## Onde some

Nos dois pontos, de forma independente:

1. **No navegador.** O `review.html` renderiza a seção e a exportação já volta
   sem a tag: `original_text` e `current_text` do `refinement-feedback.json`
   chegam iguais entre si e diferentes do arquivo em disco.
2. **Na escrita.** Mesmo restaurando a tag no `current_text` antes do apply, o
   `briefing:apply-feedback --confirm` grava `briefings.md` sem ela.

## Por que dói

O texto perdido não é o que a rodada quis mudar: some de parágrafo que nenhum
achado nomeou. E não dá para consertar depois sem custo, porque:

- `briefings.md` não pode ser editado à mão (o CLI é o único escritor de
  refinamento, e `applied_hash` no `refinement-report.md` precisa bater com o
  arquivo, senão **toda** decisão aceita da rodada vira não vinculante);
- gerar um review novo só para corrigir devolve o relatório para
  `review_generated` e desliga a autoridade vinculante até a próxima aplicação.

## O que fazer

Escreva a prosa do briefing sem sinal de maior e menor. Diga "o elemento `html`",
"um `input` de cor", "o atributo `data-theme` no elemento raiz". Custa uma
palavra a mais e sobrevive a qualquer número de rodadas.

Antes de confirmar um apply, compare o que foi enviado com o que foi gravado:

```python
import json, difflib
d = json.load(open('.aioson/briefings/<slug>/refinement-feedback.json', encoding='utf-8'))
cur = open('.aioson/briefings/<slug>/briefings.md', encoding='utf-8').read()
for s in d['sections']:
    if s['current_text'] not in cur:
        print('secao alterada pelo sanitizador:', s['id'])
```

Se a diferença for só tag HTML, reescreva a frase sem os sinais **antes** do
apply, na mesma rodada. Depois de aplicado, o conserto sai caro.
