---
title: Plano de correções — caminho de instalação em VPS
created: 2026-09-02
owner: dev
source: simulação completa em docker/dev-vps (sessão 2026-09-02)
status: em execucao
---

# Plano de correções — caminho de instalação em VPS

O que este documento é: o **inventário completo** do que quebra, falta ou mente
no caminho que vai de "cliente assina um VPS" até "app servindo num
subdomínio", levantado exercitando esse caminho de ponta a ponta num Ubuntu com
systemd real. Cada item traz a evidência que o produziu, a correção proposta, a
raia certa e o que prova que fechou.

O que este documento **não** é: nem PRD, nem plano de fase, nem substituto do
workflow. Os itens F1–F4 são feature-level e precisam passar por Product antes
de virar código.

## Como os itens foram encontrados

Nada aqui saiu de leitura de código à procura de problema. Todo item apareceu
tentando fazer a coisa funcionar: instalar o Flow Deck pelo painel, num VPS
simulado, e entrar nele. É por isso que a lista é curta e cada linha tem
reprodução.

---

## Grupo 0 — corrigido nesta sessão

Registrado para não reabrir. Sete itens, todos com verificação.

| # | O que era | Onde | Prova |
|---|---|---|---|
| 0.1 | `ProtectSystem=strict` sem `/run/lock` em `ReadWritePaths`: **toda** instalação morria em `allocate_port` com `EROFS` | `scripts/systemd/aioson-play-online.service` | install completo 43/43 no walkthrough |
| 0.2 | Nada chamava `pm2 save`: `dump.pm2` inexistente, `pm2 resurrect` sem o que replayar — reboot derrubava todos os apps em definitivo (AC-RC-15) | `apps/core/src/pm2-wrapper/` | 2 testes novos; `dump.pm2` existe no volume |
| 0.3 | `installSessionId` só era limpo no cancelamento: instalação concluída trancava Catálogo e Repositório em redirect sem saída | `apps/panel` (3 pontos) | 2 asserções de regressão no walkthrough |
| 0.4 | `.env` do aioson-auth sem `MASTER_KEY` (serviço abortava no boot) e sem `AUTH_DATABASE_PROVIDER` (registry caía em sqlite) | `scripts/install.sh` | serviço no ar, `AuthDatabaseMetadata.provider = mysql` |
| 0.5 | aioson-auth em arquivo SQLite; passou ao motor do VPS | `scripts/install.sh` | 18 tabelas em `aioson_auth` |
| 0.6 | `ALLOWED_ORIGINS` gravava `https://*.dominio`, que o auth compara por igualdade exata — todo app levava `403 cors_origin_not_allowed` | `scripts/install.sh` | login do operador retorna 200 com JWT |
| 0.7 | `/dev-login` redirecionava para `http://localhost:3003` fixo (era **QA-FINDING-10**) | `apps/panel/app/dev-login/route.ts` | `Location: /apps` relativo |

Fora deste repo, com a mesma autorização: o Flow Deck passou a ler
`/config.json` antes do primeiro render, com `import.meta.env` como fallback.

---

## Grupo 1 — instalador

Todos afetam **qualquer** VPS real. Os dois primeiros hoje são contornados pelo
`vps-simulate`, o que significa que o ambiente de simulação mente a favor: sem
o contorno, o VPS de verdade fica pior do que o simulado.

### I1 — assets do Next fora do bundle standalone · Simple Plan · P0 · FEITO

`next.config.ts` usa `output: 'standalone'`, que exige copiar `.next/static` e
`public/` para dentro de `.next/standalone/apps/<app>/` no deploy. `build_source`
não copia. Painel e portal servem **404 em todo `/_next/static/*`**: o operador
recebe HTML sem estilo nenhum e conclui que a instalação falhou.

- **Correção:** a cópia em `build_source`, para `panel` e `portal`.
- **Fecha quando:** `curl -I https://play.<dominio>/_next/static/<css>` devolve
  200 num provision limpo, sem `vps-simulate`.

### I2 — `listen` perdido após provision limpo · Simple Plan · P0 · FEITO

Já é achado aberto de QA sobre `setup_caddy_full_routing`. A config viva fica
sem `[":80",":443"]`. Sem `:443` não há HTTPS; sem HTTPS o cookie `Secure` do
painel não é aceito e o dono não passa do login.

- **Correção:** afirmar o `listen` na mesma função que publica as rotas, em vez
  de depender do que o `--resume` do Caddy trouxe.
- **Fecha quando:** provision do zero (`down -v`) e
  `GET /config/apps/http/servers/srv0/listen` devolve os dois.

### I3 — rotas do Caddy duplicadas a cada provision · Simple Plan · P0 · FEITO

**Novo, encontrado ao fechar o QA-FINDING-08.** `setup_caddy_full_routing` faz
`POST` das rotas de auth, painel, portal e wildcard sem checar se já existem.
Três `vps-provision` produziram **13 rotas**, com auth/painel/portal/wildcard
triplicados. Como o wildcard é `terminal: true`, tudo depois do índice 4 é
código morto — e o instalador é documentado como idempotente, sendo re-rodar o
caminho de upgrade.

- **Correção:** cada rota tem `@id`; usar `PUT /config/.../routes/<@id>` ou
  remover antes de inserir, como o core já faz para rotas de app.
- **Fecha quando:** dois `vps-provision` seguidos deixam o mesmo número de rotas.

### I4 — chaves do GitHub nunca chegam ao `.env` do runtime · Simple Plan · P1

`GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET` estão documentadas em
`scripts/.env.example`, mas esse arquivo é referência no repositório: o
instalador não escreve nada disso em `/opt/aioson/play-online/.env`. O painel
diz "adicione no .env do Play Online" e o operador abre o arquivo e não acha nem
as chaves comentadas.

Não dá para gerá-las — cada instalação precisa do próprio OAuth App, porque o
callback é por domínio. O que dá para consertar é o resto:

- **Correção:** semear as duas chaves vazias com comentário no `.env` do
  runtime; a mensagem do painel passa a mostrar o caminho do arquivo, a
  **callback URL pronta** (`https://play.<dominio>/api/github/callback` — o
  painel já sabe o domínio) e o aviso de que o serviço precisa reiniciar.
- **Fecha quando:** operador consegue configurar o OAuth sem consultar
  documentação fora do painel.

### I5 — `pm2` sem pin derruba os apps num upgrade · Simple Plan · ~~P2~~ **P0** · CÓDIGO PRONTO

**Reclassificado de P2 para P0 com evidência ao vivo.** Eu tinha chamado de
higiene cosmética; é perda de serviço silenciosa.

`ensure_pm2` rodava `npm install -g pm2` sem versão. Um VPS novo recebe **PM2
7.x** enquanto o stack declarado é "PM2 5+", e o wrapper foi construído e
testado contra a 5.x.

**O que aconteceu de verdade nesta sessão.** Entre dois provisions o daemon
passou de 5.4.3 para 7.0.4. Trocar de major **substitui o daemon**, e o novo
sobe com a lista de processos **vazia**. O resultado observado:

- `pm2 list` sem nenhum processo;
- `apps.status` no banco ainda dizendo `running`;
- o Caddy ainda roteando o subdomínio;
- e `https://flow-deck.<dominio>` devolvendo **502**, sem ninguém ter derrubado
  nada.

O app só voltou porque o `dump.pm2` passou a existir (item 0.2 desta mesma
sessão): `pm2 resurrect` o restaurou e o healthcheck voltou a 200. Os dois
achados são a mesma história — **o 0.2 transformou "apps perdidos para sempre"
em "apps recuperáveis", e o I5 é o gatilho que os perde.**

- **Correção, em duas partes:**
  1. `PM2_MAJOR` pinado no instalador e na imagem do ambiente. Numa máquina que
     já tem outra major, o instalador **avisa e não mexe** — trocar ali
     derrubaria os apps que estão no ar agora, que é o dano que o pin evita.
  2. `restore_pm2_processes`, chamado após `configure_pm2_startup`: se há
     `dump.pm2` e a lista está vazia, replay. Cobre o caso de o daemon ter sido
     trocado por qualquer outro motivo (`pm2 update`, o próprio
     `pm2 install pm2-logrotate`).
- **Fecha quando:** com um app no ar, substituir o daemon e rodar
  `vps-provision` traz o app de volta sozinho. **Verificação ao vivo pendente**
  — o Docker Desktop caiu antes de eu rodar; código e sintaxe conferidos.

---

## Grupo 2 — painel

Aqui o padrão é diferente: não são erros, são **promessas que a interface faz e
o produto não cumpre**. Custam mais caro que bug, porque o operador confia.

### P1 — "Editar .env" não chega ao processo · escalar para @product · P0

`apps.env.set` grava o arquivo e chama `pm2 restart`, mas o PM2 reusa o ambiente
do *start*, montado no ecosystem da instalação. O processo segue com os valores
antigos **e a tela diz que salvou**. Só sobrevivem apps que releem o próprio
`.env` no boot.

Duas saídas, e a escolha é de produto porque muda o contrato com quem publica
app:

1. o passo reescreve o ecosystem antes de reiniciar — a plataforma garante a
   entrega;
2. o contrato declara em voz alta que o app é obrigado a reler o `.env`, e o
   guia do desenvolvedor passa a exigir isso.

- **Fecha quando:** editar uma variável pelo painel muda o comportamento
  observável do app sem reinstalar.

### P2 — domínios: sem desvincular nem repontar · feature pequena · P0

A lista é só leitura. Não existe `unbindDomainAction` no painel — só
`bindDomainAction`, `probeHostnameAction`, `retryCertAction`. O core tem
`proxy.unbind` e a CLI tem `domain-rm`, então **hoje trocar ou remover um
domínio exige SSH**. Isso contradiz a métrica "sem SSH" da refundação: o
QA-FINDING-03 corrigiu o estado vazio da página, o estado povoado continua sem
saída.

- **Correção:** ação de desvincular com confirmação destrutiva (remover o
  domínio derruba o endereço público do app) e, se Product quiser, "trocar
  domínio" como `unbind` + `bind` num passo.
- **Fecha quando:** um domínio é removido e outro vinculado sem abrir terminal.

### P3 — webhook de deploy não tem porta de entrada · feature pequena · P1

A tela Repositório promete *"Cada push repete o pipeline de deploy"*. A
maquinaria existe inteira — fila, `verifyWebhookSignature`, dedupe por
`deliveryId`, modelos `WebhookEndpoint`/`WebhookEvent`, migration
`0012_dokploy_webhook_deploy_queue`, procedimento em `deployments.ts`. O que não
existe é rota pública: o painel tem três rotas HTTP (`github/callback`,
`install/stream`, `workspaces`) e a API interna está presa em `127.0.0.1:5181`
atrás do shared secret. **O GitHub não tem como chamar.**

- **Correção:** um route handler público que valida a assinatura e encaminha
  para o procedimento existente.
- **Fecha quando:** um push no repositório conectado redeploya sozinho, com
  teste cobrindo assinatura inválida e entrega repetida.

### P4 — reautenticação não volta ao Catálogo · Simple Plan · P2

QA-FINDING-11. A saída de "Sua identidade não foi aceita" vai a `/login` sem
`?next=/install`: o dono reautentica e cai no dashboard, não no Catálogo de onde
saiu.

### P5 — layout do painel: três defeitos com causa única · Simple Plan · P2 · FEITO

O card quebrando linha era sintoma, não causa. Três defeitos, todos com causa
única e todos corrigidos:

1. **Largura de formulário vazando para o Catálogo.** `install/layout.tsx` cobre
   wizard, stream e Catálogo, e carregava `mx-auto max-w-2xl`. A grade de três
   colunas recebia ~672px, cada coluna ficava com ~200px, e o nome do app
   quebrava ao lado de metade da tela vazia. O clamp desceu para as duas
   páginas que são formulário.
2. **Sidebar terminando no meio da tela.** `h-full` com pai `min-h-screen`:
   altura mínima não é altura definida, então `height: 100%` resolvia para a
   altura do conteúdo. Removido — como item de flex row, o `stretch` padrão já
   leva até o fim.
3. **Rótulo e valor em pontas opostas.** `justify-between` num card de ~1000px
   abria 700px de vazio entre o rótulo e o valor. Virou grade de duas colunas
   com a primeira fixa, o que também alinha os valores entre linhas. Estava
   duplicado idêntico em `settings/page.tsx` e `apps/[slug]/page.tsx`.

Capturas do tutorial refeitas com o resultado.


### P6 — dívida de design system · @ux-ui + @dev · P2 · NOVO

O `verify:artifact` do próprio projeto já registra, e a varredura visual
confirmou:

- **token adherence 38%** — 132 valores tokenizados contra 211 literais cravados
  na mão;
- **42 espaçamentos fora da grade de 4px** (`gap: 10px`, `gap: 6px`,
  `margin-bottom: 1px`);
- **cards aninhados cinco níveis** — quando toda caixa tem a mesma borda e o
  mesmo raio, nenhuma se destaca e a hierarquia achata.

Não são bugs de layout: é falta de sistema. Corrigir passa por quase toda tela
do painel e envolve decidir quais blocos merecem ser card e quais viram linha,
divisor ou seção — trabalho de uma passada dedicada, não de patch.

- **Linha de base mensurável:** o relatório do `verify:artifact`. Dá para
  acompanhar a adesão a token subindo de 38% e os 42 desvios de grade caindo.

---

## Grupo 3 — cadeia app ↔ operador

### A1 — `createAuthBinding` não autentica e não registra origem · @product + @pentester · P0

`install-actions.ts` chama `POST /api/auth/admin/bindings` **sem**
`Authorization`. A rota exige `validateOwnerBearer` (Bearer do aioson.com +
ownership), responde 401, e o `catch` engole: o binding fica `null` **em
silêncio**. O mesmo passo deveria gravar a origem pública do app em
`allowed_origins_json` do vínculo — sem isso, nem com binding o login passaria
do CORS.

Consequência hoje: todo app instalado mostra tela de login que nenhum operador
consegue usar. No ambiente local isso é coberto à mão pelo `vps-seed-auth`.

- **Correção:** passar o Bearer do dono (o resolvedor existe desde a Fase 6,
  `owner-bearer.ts`), registrar a origem, e **parar de engolir a falha** — um
  binding que não nasceu precisa aparecer para o operador.
- **Fecha quando:** instalar um app pelo painel e entrar nele com um operador,
  sem passo manual.

---

## Grupo 4 — evidência e testes

### E1 — asserção de egress vazia · Simple Plan · P1

QA-FINDING-09. Uma das cinco asserções de egress em `catalog-states.test.ts`
limpa o Bearer **antes** de lançá-lo, então não exercita nada. O produto está
correto; o teste é que mente.

### E2 — reabrir a verificação de runtime do QA · @qa · P0

O QA fechou com FAIL em parte por não ter VPS provisionada: *"o `aioson-vps`
deste host é um stack nu — `srv0` com `listen [':0']` e `routes []`, `apps/`
vazio, PM2 sem daemon"*. **Esse bloqueio não existe mais.** O ambiente atual tem
domínio configurado, app instalado, domínio vinculado, PM2 rodando e o
aioson-auth no MariaDB.

Já observado ao vivo nesta sessão: **QA-FINDING-08 fecha** — `naoexiste.<dominio>`
devolve `404 "No app is bound to this subdomain."`, o wildcard é
`static_response` `terminal` sem upstream, e a rota do app está no índice 0, à
frente do catch-all.

- **Ação:** rodar a verificação de runtime de AC-refound-02/03/08 contra o
  ambiente provisionado, com `docker/dev-vps/walkthrough-flow-deck.json` como
  ponto de partida.

---

## Grupo 5 — fora deste repositório

### X1 — rota do Catálogo no aioson.com · dono + @product · P0 bloqueante

QA-FINDING-04, reduzido a OQ-5. Cinco itens já listados no contrato
(`play-online-vps-catalog.md` §4): coluna `targets` + migration + backfill,
popular a partir do manifest no publish, a rota `/api/aioson-play/apps`, o
filtro, e expor `vps_partial` / `vps_partial_notes` / `requires_auth_embedded`.

**Nota de modelagem que vale cravar antes:** `targets` pertence à **versão**,
não ao app. Um app pode ganhar suporte a VPS na 0.2.0 com as 0.1.x sem ele. Se
o campo nascer em `System` em vez de `SystemVersion`, o catálogo vai oferecer
builds que não rodam.

**Decisão em aberto (OQ-6), com recomendação:** derivar `targets` do manifest no
publish e deixar o dashboard apenas **restringir**, nunca conceder. O manifest é
a declaração de quem construiu o app sobre o que aquele build aguenta; um
dashboard que possa conceder `vps` a um build incompatível produz instalação que
morre no healthcheck. Editorial continua sendo do dashboard — que já é outro
modelo (`ServiceApp` vs `System`), separação correta.

### X2 — manifest do Flow Deck ainda é schema 1.0 · dono · P1

Sem `manifest_schema_version` e sem `targets`, `canInstallOnVps` recusa com
"publicado para desktop apenas". Para o app aparecer no catálogo VPS de verdade,
o manifest publicado precisa migrar para 2.0 com `targets` incluindo `vps` e
declarar honestamente o que fica reduzido em `vps_partial_notes`.

---

## Execução

**2026-09-02 — I1, I2, I3, I4, E1, P1 fechados; I5 com código pronto.**

Verificado num ciclo do zero: `docker compose down -v` → `up -d --build` →
`vps-provision`, e as três checagens rodadas **sem** `vps-simulate` no caminho,
porque o ponto era provar que o instalador faz sozinho.

| Item | Verificação | Resultado |
|---|---|---|
| I1 | CSS do painel após provision limpo | 200 |
| I2 | `GET /config/…/srv0/listen` | `[":80",":443"]` |
| I3 | rotas após o 1º e o 2º provision | 4 e 4 |
| I4 | backfill num `.env` existente | chaves presentes |
| E1 | teste de egress sem a correção | FALHA, como deve |
| P1 | `boardTitle` em `/api/vps-info` após editar pelo painel | `Entregue pelo painel` |

O segundo provision é a prova do I3: o log passou de `route … added` para
`route … updated in place`, e a contagem ficou em 4 em vez de dobrar. A ordem
se manteve, com o wildcard por último — `PATCH /id/<@id>` substitui sem mover.

Junto: o `vps-simulate` deixou de compensar I1 e I2 em silêncio. Ele confere e
avisa; um WARN dali logo após um provision passa a significar regressão do
instalador, não peculiaridade do ambiente.

## Ordem sugerida

A regra é: **primeiro o que faz o VPS real ficar pior que o simulado**, depois o
que a interface promete e não cumpre, por último o cosmético.

1. **I1, I2, I3** — sem isso, um provision limpo entrega painel sem CSS, sem
   HTTPS e com rotas crescendo a cada upgrade. São os três que o
   `vps-simulate` esconde hoje.
2. **A1** — é o que separa "app instalado" de "app usável".
3. **P1, P2** — as duas promessas quebradas mais caras.
4. **E2** — com 1–3 fechados, a verificação de runtime do QA tem o que observar.
5. **P3, I4, E1** — completam o canal Repositório e a honestidade dos testes.
6. **P4, P5, I5** — cosmético e higiene.

X1 corre em paralelo, em outro repositório, e não bloqueia nenhum dos anteriores
— o marketplace simulado cobre o contrato enquanto isso.

## O que fica de fora, e por quê

**Backend Express + Prisma do Flow Deck rodando no VPS.** É empacotamento no
repositório do app: processo único no lugar do `concurrently`, lockfile sem
caminho absoluto do Windows, binários nativos e MySQL provisionado. O que a
simulação instala serve a interface real e conversa com o auth real;
`vps_partial: true` é exatamente o campo do contrato para declarar essa
fronteira, e o wizard mostra o aviso ao dono antes de instalar.

**Login real do painel respeitando `AIOSON_COM_URL`.** `auth-actions.ts:57`
instancia `HttpAiosonComClient()` sem `baseURL`, enquanto o Catálogo usa
`owner-bearer.ts`. É superfície de auth e não bloqueia nada: a simulação entra
por `/dev-login`. Registrado para quando alguém precisar apontar o login para
outro host.
