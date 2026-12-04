---
slug: tutorial-caminhos-do-cliente
status: done
lane: simple-plan
owner: dev
created: 2026-09-07
completed: 2026-09-07
---

# Tutorial: quem é o dono do painel e como um cliente chega até um Play

## Objetivo

Uma página nova em `tutorials/` que responde, com o que o repositório de fato
implementa: o dono do painel é uma conta do aioson.com, e existem três caminhos
até um Play — VPS próprio, Play hospedado e provisionamento por operador.

## Por que existe trabalho a fazer

O `tutorials/index.html` ensina a **simular** uma instalação. Não existe nenhuma
página que descreva o caminho do **cliente real**, e a feature
`play-online-cloud` (Gate D aprovado em 07/set) acabou de acrescentar dois
caminhos que não existiam: o token de provisionamento (`install.sh
--provision-token`) e o modo hospedagem (`apps/hosting` + `docker/hosting`), com
o "Criar meu Play" do lado do `aioson-com`.

O dono perguntou exatamente isso: se o dono do painel é um usuário do
aioson.com, e por onde o cliente contrata e instala.

## Context selected

`aioson context:brief . --agent=dev --mode=executing` — must_load aplicados:
`rules/output-brevity.md`, `rules/disk-first-artifacts.md`,
`rules/source-code-language-convention.md` (página de produto: pt-BR),
`context/project.context.md`, `context/project-pulse.md`.

Evidência lida, para a página não inventar produto:

- `.aioson/context/prd-play-online-cloud.md` — Fluxos 1 a 8, CAPs `required` e
  `deferred`, RULE-cloud-01/02/03/12, e as Open questions em aberto.
- `.aioson/context/features/play-online-cloud/dossier.md` — o que cada fase
  entregou e provou, e as três decisões que continuam com o dono.
- `apps/panel/lib/auth-actions.ts` + `installation-store.ts` — quem vira dono.
- `scripts/install.sh` — flags reais, incluindo `--provision-token`,
  `--channels`, `--edge-target`, `--probe-token`, e o resumo final.
- `docker/hosting/README.md` + `.env.example` — o que o operador configura, a
  CLI `play-hosting` e a API `POST /tenants`.
- `docs/installation.md` — o guia que já existe, para não duplicá-lo.

## Padrão existente a seguir

`tutorials/index.html`: HTML único, sem build e sem dependência, com o mesmo
bloco `<style>` (tokens de tema claro/escuro), `card note` / `card warn`,
`ol.steps`, `div.diagram`, tabelas em `div.scroll` e o script do botão copiar.
A página nova copia esse bloco em vez de inventar um sistema visual — é a
convenção da pasta, um arquivo por tutorial.

## Alavancagem antes de código custom

Nenhuma. É documento estático; o CSS já existe e é copiado.

## Estrutura e fronteira de dados

Só `tutorials/`. Nenhum arquivo de `apps/`, `packages/`, `scripts/` ou `docker/`
muda de comportamento.

## Escopo

| Caminho | Tipo | O que muda |
|---|---|---|
| `tutorials/caminhos-do-cliente.html` | behavior | página nova |
| `tutorials/index.html` | support | link cruzado para a página nova |
| `.aioson/context/simple-plans/tutorial-caminhos-do-cliente.md` | support | este plano |

## Done quando

1. A página responde em uma frase quem é o dono do painel, e mostra as duas
   formas de a instalação ganhar um: FirstRun no navegador e token de
   provisionamento.
2. Os três caminhos aparecem numa tabela comparativa e cada um tem os passos do
   cliente, com os comandos e nomes reais do repositório.
3. A página separa, sem eufemismo, o que já funciona do que ainda não existe em
   produção — incluindo as decisões que continuam com o dono.
4. As duas páginas de `tutorials/` se referenciam.

## Verificação

Rodada em 2026-09-07:

1. Sanidade estrutural das duas páginas (script no scratchpad, agora também
   conferindo `href` local): tags balanceadas, imagens presentes, **links
   cruzados resolvem**, nenhuma classe sem CSS.
2. Render no Chromium do `aioson browser:run`: 7 seções, 8 tabelas, sem overflow
   horizontal, título correto, zero blocos de código com escape cru na tela.
   Capturas conferidas: topo, tabela comparativa dos três caminhos, passos do
   Caminho A e a tabela de estado da seção 7.
3. **Estado real conferido contra o aioson.com de produção**, sem credencial, e
   é o que a seção 7 publica:

   | Verificação | Código | Leitura |
   |---|---|---|
   | `GET /api/aioson-play/apps?targets=vps` | 401 | a rota do Catálogo existe e exige identidade — está de pé |
   | `GET /api/hosted-plays` | 404 | "Criar meu Play" não está publicado (rota de sessão devolveria 401) |
   | `GET /api/aioson-play/provisioning-tokens` | 404 | token de provisionamento não publicado (rota POST devolveria 405) |
   | `GET raw.githubusercontent.com/aioson/play-online/main/scripts/install.sh` | 404 | o one-liner de `docs/installation.md` não funciona: o remoto real é `jaimevalasek/aioson-play-online` |

## Escopo não assumido

A página **relata** as decisões em aberto (Auth na imagem, nome no GHCR,
Postgres na imagem, passe de segurança antes do primeiro cliente real, nome
público da edição oficial) e nomeia o dono como quem decide. Nenhuma foi
resolvida aqui, e nenhuma capacidade `deferred` do PRD foi descrita como se
existisse.

O `docs/installation.md` continua anunciando o one-liner que responde 404. Não
foi mexido: é outro documento, com outro público, e corrigi-lo pede a decisão de
publicar o repositório — que é do dono.

## Useful options considered

- **include now** — a página e o link cruzado.
- **defer** — transformar `tutorials/` num índice com várias páginas: hoje
  `index.html` é a simulação e o `docker/dev-vps/README.md` aponta para ela por
  esse caminho. Renomear quebraria o link por pouco ganho.
- **escalate** — nada é decidido aqui. Onde o produto ainda não decidiu (Auth na
  imagem de release, nome/tag no GHCR, Postgres na imagem, nome público da
  edição oficial), a página **relata a pergunta em aberto** e nomeia o dono;
  não escolhe por ele.
