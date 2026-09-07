---
title: "O `distill` do `feature:close` reescreve o `INDEX.md` de learnings para vazio — os gotchas continuam no disco, inalcançáveis"
scope: [aioson, feature-close, learnings, distill, commit]
paths:
  - .aioson/learnings/INDEX.md
  - .aioson/learnings/gotchas/
discovered_at: 2026-09-07
discovered_in: panel-login-config (fechamento da feature, aioson 1.7.2)
status: contornado com `git restore`; nenhuma correção de código feita
---

# O índice some no meio de 30 arquivos de arquivamento

## O sintoma

`aioson feature:close . --feature=<slug> --verdict=PASS` termina bem. Nenhum
erro, nenhum aviso, e no meio do relatório uma linha que parece inofensiva:

```
ℹ [learning-loop] distillation: 0 promoted, 0 for review, 0 merge candidates
...
  distill: 0 promoted, 0 for review, 0 merge candidates (3ms)
```

Só que o `git status` depois traz `.aioson/learnings/INDEX.md` modificado, e o
diff é este:

```diff
-# Learnings — AIOSON Play Online
-
-Uma linha por gotcha ou receita, com caminho e resumo. Carregue o arquivo
-individual só quando o título bater com a tarefa ou com os arquivos que você
-está tocando.
-
-## Gotchas
-
-- [Lane codex trava pedindo aprovação](gotchas/…) — …
-  …mais nove entradas…
+# Project Learnings
+
+_No project learnings yet._
```

Os arquivos em `.aioson/learnings/gotchas/` **não são tocados** — os dez
continuam lá, byte a byte. Some só o índice.

## Por que isso importa mais do que parece

O `CLAUDE.md` manda entrar pelo índice:

> Read `.aioson/learnings/INDEX.md` if it exists. Each line is a project gotcha
> or recipe with its file path and a one-line summary. Lazy-load individual
> files only when title/scope matches your current task.

Ou seja: o caminho documentado para achar um gotcha é o índice. Com ele zerado,
os dez arquivos viram conteúdo morto — presentes no repositório e invisíveis
para quem seguir a instrução. O agente da próxima sessão lê
`_No project learnings yet._`, conclui que o projeto não tem aprendizado
registrado, e repete a armadilha que alguém já documentou.

## A causa

O passo de distillation regenera o índice a partir da **própria saída da
destilação** — que naquele fechamento foi `0 promoted, 0 for review` — em vez de
varrer `gotchas/` e `recipes/`. Sem candidato promovido, ele escreve o índice
vazio de projeto novo, incluindo o título genérico `# Project Learnings` no
lugar do título do projeto.

Isso é inferência a partir do comportamento observado, não da leitura do código
do engine: o que está provado é que o índice foi reescrito para o estado vazio
enquanto dez arquivos existiam no disco.

## O reparo

O índice é rastreado, e num fechamento a **única** mudança nele é o próprio
wipe — o conteúdo bom está no `HEAD` e é o working tree que está errado:

```sh
git restore .aioson/learnings/INDEX.md
grep -c '^- \[' .aioson/learnings/INDEX.md   # deve bater com os arquivos em gotchas/
```

Não confundir com o `git checkout --`/`git restore` **perigoso**: aqui não há
entrega não commitada em risco nesse arquivo. Quando houver trabalho não
commitado no caminho, restaurar do `HEAD` destrói a entrega — nesse caso desfaça
a mudança em reverso e confira com `git diff`.

## Como não cair de novo

Confira o índice **antes** de commitar o fechamento. É aí que ele escapa: o
commit de `feature:close` carrega trinta e poucos arquivos de arquivamento
(PRD, plano, qa-report, dossiê, pacotes de review, todos como rename), e uma
linha de `INDEX.md` no meio disso não chama atenção nenhuma.

```sh
aioson feature:close . --feature=<slug> --verdict=PASS
git status --porcelain -- .aioson/learnings/    # tem que estar vazio
```

A linha de uso do comando anuncia uma flag que, pelo nome, cortaria o problema
na origem:

```sh
aioson feature:close . --feature=<slug> --verdict=PASS --no-distill
```

**Não testada.** Ela aparece no `--help` (`[--no-archive] [--no-distill]`) e não
tem documentação em `.aioson/docs/` descrevendo o efeito; quem descobriu este
gotcha reparou com `git restore` e não chegou a exercitá-la. Trate como pista, e
confira o `git status` do jeito acima de qualquer forma — a conferência custa
um comando e não depende de a flag fazer o que o nome promete.

## A correção de origem

Regenerar o índice varrendo `gotchas/` e `recipes/` em vez de confiar na saída
da destilação, e preservar o título do projeto. Fora do escopo da feature em
curso quando isto foi descoberto, por isso ficou só documentado.

Relacionado: [[walkthrough-role-dialog-resolve-o-dialog]] — a mesma família de
armadilha, em que a ferramenta reporta sucesso e o dano fica invisível até
alguém conferir o efeito de verdade.
