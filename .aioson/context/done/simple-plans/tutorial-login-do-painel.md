---
slug: tutorial-login-do-painel
status: done
lane: simple-plan
owner: dev
created: 2026-09-07
completed: 2026-09-07
---

# Tutorial: a porta de entrada do painel passou a ser o login de verdade

## Objetivo

Reescrever no `tutorials/index.html` como se entra no painel — e-mail, senha e o
que acontece por baixo —, agora que o `/dev-login` saiu do build.

## Por que existe trabalho a fazer

O tutorial ainda manda o leitor abrir `https://play.<domínio>/dev-login` e diz,
num card de aviso, para **não** usar `/login`. As duas instruções ficaram
falsas na mesma sequência de commits:

- `cd76476` tirou `/dev-login` do build (SF-aioson-play-online-16). A rota não
  responde 404 por variável: ela não existe mais no App Router, e
  `apps/panel/tests/lib/dev-login-absent.test.ts` mantém isso verdadeiro.
- `e645864` fez o login real resolver a base por `AIOSON_COM_URL`
  (`apps/panel/lib/auth-actions.ts`), que era o último caminho de rede fixando
  `https://aioson.com`. O `vps-simulate` aponta essa variável para o
  marketplace simulado, então a tela de produção funciona aqui.

Quem seguir o tutorial hoje bate numa URL que não existe e é explicitamente
desencorajado da única porta que funciona.

## Context selected

`aioson context:brief . --agent=dev --mode=executing` — must_load aplicados:
`rules/output-brevity.md`, `rules/disk-first-artifacts.md`,
`rules/source-code-language-convention.md` (o tutorial é copy de produto: fica
em pt-BR), `context/project.context.md`, `context/project-pulse.md`.
Evidência lida para não escrever nada de memória:

- `apps/panel/app/page.tsx` — a raiz decide entre `/firstrun`, `/login` e `/apps`.
- `apps/panel/lib/auth-actions.ts` — troca de credencial, rate-limit antes da
  troca, checagem de dono, 2FA no servidor.
- `apps/panel/lib/rate-limit.ts` — 5 tentativas por 15 min.
- `docker/dev-vps/marketplace/server.mjs` — `POST /api/app-auth/token` aceita
  qualquer credencial e deriva o dono do e-mail (`accountIdFor`).
- `docker/dev-vps/simulate.sh` — grava `AIOSON_COM_URL`, remove `PANEL_DEV_LOGIN`.
- `docker/dev-vps/README.md` §"Como entrar no painel" — a mesma verdade, já
  escrita para quem opera o ambiente.
- `.aioson/qa/walkthroughs/panel-login-config/*.json` — `dono@simulacao.test` /
  `simulacao-2026`.

## Padrão existente a seguir

O próprio documento: seções numeradas, `card note` / `card warn`, tabelas dentro
de `div.scroll`, blocos `pre > code` com o botão de copiar injetado pelo script
do rodapé. Nada de CSS, componente ou dependência nova.

## Alavancagem antes de código custom

O README do `docker/dev-vps` já descreve o fluxo correto. O tutorial reaproveita
a mesma explicação em voz de tutorial, sem virar uma segunda fonte de verdade.

## Estrutura e fronteira de dados

Documento estático. Nenhum arquivo de `apps/`, `packages/` ou `docker/` muda.

## Escopo

| Caminho | Tipo | O que muda |
|---|---|---|
| `tutorials/index.html` | behavior | seção 4 reescrita; seções 3, 5, 7 e 9 corrigidas onde descreviam o atalho; uma regra CSS (`.muted`) |
| `docker/dev-vps/README.md` | behavior | seção "Qual e-mail reivindicou este ambiente" |
| `.aioson/context/simple-plans/tutorial-login-do-painel.md` | support | este plano |

Dois arquivos, dentro do orçamento. As seções 3 e 5 do tutorial entraram porque
descreviam o mesmo atalho por outras palavras — a 3 dizia que o `vps-simulate`
"destranca a sessão de desenvolvimento", e a 5 mandava rodar o `vps-seed-auth`
sem o opt-in que ele hoje exige. Corrigir a 4 e deixar as duas mentindo seria
meio trabalho.

O README entrou depois, pelo mesmo motivo: ele mandava "repita sempre a mesma
credencial" sem dizer como descobrir qual foi, num ambiente que outra pessoa (ou
você, semanas atrás) já reivindicou.

## Done quando

1. A seção 4 ensina o login real: a raiz decide, `/firstrun` reivindica,
   `/login` é o recorrente, e o par e-mail/senha sugerido é o dos roteiros.
2. O documento diz por que o mesmo e-mail tem de ser repetido e o que acontece
   quando não é (`/login/ownership-rejection`), com o comando de limpar o claim
   de um ambiente antigo.
3. Nenhuma frase manda usar `/dev-login` nem desencoraja `/login`.
4. A tabela de credenciais (seção 7) e a linha "Sessão do dono" (seção 9) param
   de descrever o atalho.
5. Quem cai em `/login/ownership-rejection` sai de lá pelo documento: os dois
   comandos que dizem qual e-mail é o dono, no tutorial e no README.

## Verificação

Rodada em 2026-09-07:

1. `grep -n "dev-login" tutorials/index.html` — sobra uma menção, no card
   "Ambiente provisionado antes desta mudança", que existe justamente porque o
   atalho sumiu. Nenhuma instrução manda usá-lo.
2. Sanidade estrutural (script no scratchpad): tags balanceadas fora de
   `<style>`/`<script>`, as 8 imagens citadas existem em `tutorials/assets/`, e
   toda classe usada tem CSS — foi assim que a `.muted` nova apareceu faltando e
   ganhou a regra ao lado de `td code`.
3. Render de verdade, no Chromium do `aioson browser:run`
   (`--url=file:///C:/dev/aioson-play-online/tutorials/index.html`): 6/6 passos
   ok. "Entrar no painel", "dono@simulacao.test", "ownership-rejection" e "O que
   acontece quando você clica em Entrar" na página; 11 seções; `.muted`
   computada em `rgb(99,102,111)`; sem overflow horizontal. Capturas conferidas
   a olho: seção 4 (tabela da raiz, cards de aviso), o diagrama do login e a
   tabela de credenciais da seção 7.

Nota de operação: o runner **não navega sozinho** com `--url=file://` — sem um
passo `goto` explícito com a URL absoluta, os `expect` correm contra
`about:blank` e falham sem dizer por quê.

Os dois comandos novos foram rodados contra o ambiente vivo antes de entrarem no
documento, exatamente como estão escritos (uma linha, sem continuação, para
sobreviverem a um paste em qualquer shell):

```
cliente@simulacao.test   local-1e015973b292   ← consulta ao banco
local-1e015973b292                            ← id derivado do mesmo e-mail
```

Os dois batem, que é o ponto: o e-mail do dono deste ambiente é
`cliente@simulacao.test`, e é por isso que `dono@simulacao.test` — o par que a
seção 4 sugere para um VPS limpo — caía na tela de recusa aqui.

Smoke pelo caminho de produção, no `aioson-vps` vivo (Chrome por `--cdp`, que o
CA interno do Caddy exige): raiz → `/login` → `cliente@simulacao.test` com a
senha `qualquer-uma` → `/apps`, com o e-mail do dono no cabeçalho. 8/8 passos.
É a prova de que o documento manda a pessoa fazer a coisa que funciona.

## Useful options considered

- **include now** — reescrever a seção 4 e corrigir 3, 5, 7 e 9 onde diziam a
  mesma coisa velha.
- **include now** — o diagrama de sete passos do "clica em Entrar". O dono pediu
  "como está o funcionamento", e a explicação em prosa não mostrava onde a senha
  passa nem onde a sessão fica. Usa o `.diagram` que o documento já tem.
- **defer** — `bindingId` da seção 7 ainda mostra `"flow-deck"`; hoje é um cuid
  (`docker/dev-vps/README.md`). É outro assunto, não o login.
- **defer** — achados 8 e 9 da seção 10 e o inventário do que a feature
  `play-online-cloud` mudou: o dono pediu o login, e aquela feature ainda está
  no fluxo (pendente de QA).
- **escalate** — nada. A mudança já foi decidida e entregue; aqui é só a
  documentação alcançar o código.
