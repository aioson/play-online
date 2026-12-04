# Project Learnings

# Learnings — AIOSON Play Online

Uma linha por gotcha ou receita, com caminho e resumo. Carregue o arquivo
individual só quando o título bater com a tarefa ou com os arquivos que você
está tocando.

## Gotchas

- [Lane codex trava pedindo aprovação](gotchas/execucao-orquestrada-lane-codex-pede-aprovacao.md) — numa `execution:run` orquestrada o adapter do codex ignora a própria tabela de capacidade e sobe sem o bypass; a lane fica pedindo confirmação e a run não roda desatendida.
- [`run_lease_held` não é conflito](gotchas/execucao-orquestrada-lease-run-lease-held.md) — depois de matar uma execução, a lease de 30s ainda vale; esperar resolve, apagar o `.lock` na mão é a saída perigosa.
- [Timeout de unidade mata a lane no meio](gotchas/execucao-orquestrada-timeout-de-unidade.md) — o default de 10 min derruba uma fase em `effort=max`; suba `execution.unit_timeout_ms` **antes** de compilar, porque mexer nele depois obriga a recomeçar a run.
- [`vps-sync` não rebuilda o core](gotchas/vps-sync-nao-invalida-tsbuildinfo.md) — o `tsbuildinfo` antigo faz o `tsc` sair 0 sem emitir; o VPS segue no build da véspera e a API responde "No procedure found" para código que existe.
- [Painel sem CSS depois de `vps-sync`](gotchas/painel-sem-css-standalone-nao-copia-static.md) — o bundle `standalone` do Next não leva `.next/static` nem `public`; o CSS 404 e a tela parece tema quebrado. O `install.sh` já copiava; o `sync.sh` não.
- [`briefing:apply-feedback` apaga tag HTML](gotchas/briefing-apply-feedback-remove-tags-html.md) — sinal de maior e menor some da prosa do briefing na ida e na volta do review, mesmo entre crases; sobra a crase vazia. Escreva "o elemento `html`" em vez de `` `<html>` ``, porque depois de aplicado o conserto custa a autoridade vinculante da rodada.
- [Server Component chamando export de `'use client'`](gotchas/server-component-chamando-export-de-use-client.md) — uma função pura exportada do módulo com diretiva vira referência de cliente e derruba a rota inteira em runtime; `tsc`, `next build` e 787 testes passam sem ver.
- [`role=dialog >> role=button` resolve o diálogo](gotchas/walkthrough-role-dialog-resolve-o-dialog.md) — num `<dialog>` nativo o encadeamento devolve o container: o `expect enabled` passa, o clique cai no `<pre>` e o passo reporta `ok`. Virou um Critical que não existia.
- [CA do Caddy rotaciona e o HSTS tranca o navegador](gotchas/caddy-ca-interno-rotaciona-e-hsts-tranca.md) — `down -v` gera um CA raiz novo; como só o Auth manda HSTS, o painel ainda deixa prosseguir e o gerenciador não, e parece defeito do handoff. Reimportar o CA resolve; limpar o HSTS não.
- [Dependência opcional só instanciada em teste](gotchas/dependencia-opcional-so-instanciada-em-teste.md) — `ArtifactFetcher` existia, era testado e nunca foi montado na composição; como o campo é opcional nada quebrou no build e a capacidade inteira ficou morta em produção.
- [QA de lane cai com `spawn ENAMETOOLONG` no Windows](gotchas/execucao-orquestrada-qa-enametoolong-windows.md) — o prompt do QA leva o report do dev inteiro como argumento de linha de comando; um report grande estoura o limite do Windows e o worker nunca nasce. `retry` repete o crash; a saída é `--choice=skip-qa` e deixar o `@qa` independente cobrir a unidade.
- [`feature:close` zera o índice de learnings](gotchas/feature-close-distill-zera-o-index-de-learnings.md) — o passo `distill` reescreve o `INDEX.md` inteiro para "_No project learnings yet._"; os arquivos de gotcha sobrevivem no disco, mas o caminho documentado para achá-los some. Confira `git status -- .aioson/learnings/` antes de commitar o fechamento.

## Recipes

_(vazio)_
