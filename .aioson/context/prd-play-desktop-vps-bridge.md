---
feature: play-desktop-vps-bridge
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: null
prototype_status: none
prototype_feature: null
identity: .aioson/context/identity.md
identity_status: project
---

# PRD: o Play desktop governa a VPS da pessoa, e o Play Online roda tudo em Docker

## Vision

Uma pessoa compra uma VPS vazia, entrega ao Play desktop o IP e a senha root, e sai com o site no ar no próprio domínio. No caminho, ela não abre um terminal, não escolhe banco e não aprende o que é proxy. O Play Online instala sozinho, protege o servidor, recebe os apps publicados pelo Play com o banco, o Redis e os dados de que precisam, e continua atualizável sem derrubar nada. Tudo roda em contêineres, como num Dokploy, mas só para apps criados no Play. O código continua AGPL, gratuito e sem nenhum componente do Dokploy.

O que torna isto mais que "um painel com Docker" é a ponte com o Play desktop:

- a instalação é conduzida de fora e retomável;
- a API só é alcançada pelo túnel SSH;
- a publicação já chega com o que o app precisa resolvido;
- um contrato versionado é conferido pelos dois lados antes de cada passo.

## Problem and users

**Pessoa dona da VPS** (leiga; usa o Play desktop). JTBD: quando compro uma VPS vazia e entrego ao Play o IP e a senha root, quero que o Play Online se instale sozinho, receba meus apps com banco, Redis e dados, e continue no ar e atualizável, para que pôr meu site na internet seja só apontar o domínio na Cloudflare. Nas palavras do dono: "o usuário instala o app, adiciona o dominio nele e depois aponta o dominio pelo cloudflare apontando para o IP e voa-la o dominio digitado no navegador vai abrir o site".

**Dono do produto** (aioson). JTBD: quando empresas usarem o Play Online para negócios grandes, quero que ele gerencie apps, bancos e Redis como o Dokploy, só para apps do Play, para não depender do Dokploy nem de alguém que entenda de servidor.

**Play desktop** (outro sistema, feature `vps-server-setup` em `C:\dev\aioson-play`). É o cliente da API pelo túnel. Ele lê a situação, publica e nunca é chamado pelo Play Online.

**Hoje nada disso é possível:**

- o instalador depende da sessão do terminal e compila no servidor, a partir de um clone nunca exercitado. O painel e o portal escutam em todas as interfaces, sem firewall, e o `/firstrun` fica com quem chegar primeiro;
- não há pareamento nem API pelo túnel, e a entrega responde 503;
- só existem os canais Catálogo e Repositório;
- um app com SQLite perde os dados na atualização;
- a plataforma ocupa a raiz e os subdomínios `play.`, `auth.` e `*.`, e a sonda de DNS não conhece a Cloudflare.

O Play desktop já fixou o contrato e está construindo a tela "VPS" contra um servidor que ainda não existe.

## Decisões do dono

Da conversa de 28/11/2026 (briefing, D1 a D4) e do round 1 de refinamento, aplicado e com autoridade `binding` (`.aioson/briefings/play-desktop-vps-bridge/refinement-report.md`, arquivo `refinement-feedback.applied-round1.json`):

| ID | Decisão | Onde entra |
|---|---|---|
| D1 + F11 | Tudo em Docker: cada app, banco e Redis num contêiner. Painel, core, proxy, Auth e portal vêm de imagens prontas | CAP-pdvb-engine, CAP-pdvb-release |
| D2 | O Docker é o único motor, inclusive na instalação manual; o PM2 sai | CAP-pdvb-engine, CAP-pdvb-driven-install |
| D3 | O `loja-e-operacao-no-vps` segue separado: porta da loja, backup e avisos ficam lá | Out of scope |
| F3 | Releases na organização `aioson` (`aioson/play-online`, `aioson/play-online-releases`), com as imagens públicas no GHCR. O código continua público | CAP-pdvb-release |
| F5 | O painel de cada VPS abre pelo túnel num nome próprio, `{vps}.localhost` | CAP-pdvb-panel-access |
| F7 | O pacote "Do Play" tem o formato do pacote do Catálogo, e a VPS constrói a imagem num contêiner de build | CAP-pdvb-app-image, CAP-pdvb-do-play-channel |
| F8 | Endereços da plataforma sob demanda: painel só quando aberto; Auth só quando um app pede login embarcado e no ar mesmo com o painel fechado; portal só com endereço escolhido | CAP-pdvb-domains |
| F9 | Ninguém usa o Play Online em produção; a migração do PM2 não se aplica | Out of scope |
| F10 | Os três canais rodam em contêiner nesta feature. A instalação manual protege o servidor e grava a marca com `installed_by: manual`, e o `/firstrun` só existe nela sem código de entrega | CAP-pdvb-engine, CAP-pdvb-driven-install |
| F13 | Nenhum trabalho novo sobre o PM2; só a segurança avança nas features em andamento até o motor existir | CAP-pdvb-security-gate, Open questions |
| F14 | Andamento do instalador fora do `status.json` e marca de instalação incompleta aceita pela conferência de VPS limpa | CAP-pdvb-driven-install |
| F15 | O "Do Play" só aceita projetos criados no Play e não confere direito de app no aioson.com | CAP-pdvb-do-play-channel, CAP-pdvb-plan-continuity |
| F16 | Seed só na primeira publicação de cada app | CAP-pdvb-do-play-channel |
| F17 | Variáveis de produção no painel, com aviso antes de publicar; uma publicação nunca apaga o que foi ajustado no painel | CAP-pdvb-do-play-channel |
| F18 | Modo hospedagem fora desta feature, no motor atual | Out of scope |
| F19 | A forma de trocar a versão de um app no ar é decidida depois da medição de memória | Open questions |
| F20 | Três critérios de sucesso | Success metrics |
| F21 | Sem protótipo próprio deste lado | Prototype contract |

Os achados F1, F2, F4, F6 e F12 corrigiram fatos e entram como regras e critérios: loopback, código congelado real, supervisão da atualização, lista de mudanças de contrato e evidência HEAD/árvore.

**Pergunta do dono nas notas da F7 e da F9** ("vai precisar ser privado?"). Resposta registrada pelo `@sheldon` a partir da evidência: não, e o repositório e as imagens continuam públicos, como a F3 escolheu.

- A proteção do painel não depende de esconder o código. Ela vem do loopback, do túnel SSH e do login pelo aioson.com (RULE-pdvb-01, CAP-pdvb-panel-access).
- O plano Pro é conferido no Play desktop, que é quem publica (Out of scope). O Play Online não confere plano (RULE-pdvb-09).
- Uma VPS limpa só baixa as imagens sem login se elas forem públicas (AC-pdvb-08). Imagem privada exigiria pôr um token de leitura do GHCR em cada VPS de cliente.
- A licença é AGPL-3.0: quem recebe as imagens tem direito ao código correspondente. Fechar o código seria trocar a licença, uma decisão que este PRD não toma.

## Decisões anteriores reconciliadas

Este PRD registra a revisão formal das âncoras aprovadas que D1 e D2 revertem (Pergunta 6 do briefing):

| Âncora | Era | Passa a ser |
|---|---|---|
| Refundação, Option E | Exatamente dois canais: Catálogo e Repositório | Três canais: Catálogo, Repositório e "Do Play". A PaaS genérica continua fora, e só apps do Play entram |
| Refundação, F2 | PaaS e código Docker congelados | O motor Docker volta a ter função. Do código congelado, o provisionador de bancos (`apps/core/src/database-services/provisioner.ts`) e as conferências de runtime (`apps/core/src/docker/runtime-checks.ts`) são aproveitáveis. O resto é esqueleto e é reescrito. A tag de congelamento que a F2 pedia nunca foi criada e deixa de ser necessária |
| `bancos-gerenciados`, F11 e D2 | Nenhum banco novo nasce em contêiner; bancos são pacotes do sistema | Bancos e Redis nascem em contêiner. Fica o "sem escolher motor": o Play infere o banco do app |
| `banco-do-app`, Decisão 4 | Sem container | Revertida pela D1 |
| Decisões fixadas do projeto ligadas ao PM2 | `pm2-logrotate` 7 dias/100 MB; crash loop 5 reinícios em 60 s; limite 512 MB | Mesma política, aplicada a cada contêiner: rotação do registro, política de reinício e limite de memória (RULE-pdvb-13) |
| `loja-e-operacao-no-vps`, Tema 2 | Persistência de dados no briefing da loja | A persistência é fonte daqui (CAP-pdvb-persistent-data); o backup agendado continua lá |

As decisões fixadas que não dependem do PM2 continuam como estão: API de admin do Caddy no lugar de fragmentos, cookies dos apps com `Domain={host-exato}`, `App.slug` único, remoção definitiva com auditoria preservada, auditoria de 90 dias, reutilização imediata de porta e UTC no banco.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-pdvb-engine | Cada app dos três canais, os workers que ele declara, cada banco e cada Redis rodam em contêiner, com rede própria por app, limites, reinício e registro com rotação. Agendamentos e filas continuam chamando o app. Nada além do proxy escuta fora do loopback, e nenhum componente do Dokploy é instalado | Instalação e toda publicação | required | D1, D2, F10; PROM-02, 03, 04 |
| CAP-pdvb-app-image | Um app sem Dockerfile vira imagem num contêiner de build na VPS, com npm, pnpm ou yarn, para os três canais | Publicação ou atualização de um app | required | PROM-05, 22; F7 |
| CAP-pdvb-image-cleanup | Imagens e caches antigos são limpos sozinhos, e nenhum volume é tocado | Depois de publicar e periodicamente | required | PROM-06; Risco 8 |
| CAP-pdvb-release | Cada versão publica o manifesto com o instalador e o `sha256`, os mínimos medidos e as listas de VPS limpa, e imagens públicas fixadas por digest | Tag de versão no repositório | required | PROM-08, 09, 12, 36; F3, F4, F11 |
| CAP-pdvb-driven-install | O instalador roda conduzido pelo Play, desligado da sessão, com etapas legíveis, retomada e marca de instalação incompleta. Ele lê e apaga os segredos, exige o código de entrega, recusa sistema e servidor fora da lista e grava a marca da instalação; a instalação manual usa o mesmo motor, e a desinstalação também | Play desktop lança; ou a pessoa roda à mão | required | PROM-07, 09, 10, 11, 14, 15; F10, F14 |
| CAP-pdvb-hardening | O servidor fica protegido: firewall com 22, 80 e 443, bloqueio de quem erra a senha sem travar o Play, atualizações automáticas, swap em VPS pequena, chave do Play e senha de reserva | Etapa "Protegendo o servidor" | required | PROM-13; F1 |
| CAP-pdvb-tunnel-api | Uma API só no loopback, autenticada pela credencial do Play, dá situação, apps, ações, registro, dados e operações, com os códigos de erro do contrato e sem segredo | Play desktop pelo túnel | required | PROM-16, 31, 37 |
| CAP-pdvb-app-removal | Remover um app copia o banco antes de apagar e diz onde a cópia ficou | Play desktop ou painel | required | PROM-17 |
| CAP-pdvb-self-update | Atualizar o Play Online mantém os apps no ar, continua legível durante a troca e volta à versão anterior com os dados se falhar | Play desktop pede a versão nova | required | PROM-18; F4 |
| CAP-pdvb-reconnect | "Reconectar" troca chave, credencial e senha de reserva sem reinstalar nem parar app, e recusa outra conta | Play desktop com a senha root | required | PROM-19 |
| CAP-pdvb-do-play-channel | O canal "Do Play" confere o que o app precisa antes, recebe o pacote, instala com banco, Redis, variáveis, migrações e saúde, versiona pela `project_key` e roda o seed só na primeira publicação | Pessoa publica pelo Play desktop | required | PROM-20, 21, 23; F7, F15, F16, F17 |
| CAP-pdvb-persistent-data | Os dados declarados pelo app ficam num volume que sobrevive a toda atualização, e o SQLite funciona como no computador | Atualizar um app | required | PROM-24 |
| CAP-pdvb-domains | A raiz e os subdomínios são dos sites da pessoa. O domínio é posto no app pelo Play ou pelo painel e ganha HTTPS, e a sonda entende a Cloudflare. Os endereços da plataforma são sob demanda | Pessoa põe um domínio no app | required | PROM-25, 26, 38, 39; F8 |
| CAP-pdvb-panel-access | O painel fica fechado na internet até a pessoa abrir com HTTPS e login do aioson.com, e abre pelo túnel num nome próprio por VPS, sem vazar a sessão. Na instalação manual, a pessoa chega ao painel por um túnel SSH dela e abre ou fecha o painel na internet pela CLI, com as mesmas regras | Pessoa abre as configurações avançadas | required | PROM-28; F5, F10 |
| CAP-pdvb-security-gate | Antes de abrir para leigos, SF-10 e o segredo do webhook estão fechados, o fechamento do A1 está conferido, e o isolamento entre app, plataforma e outros apps está provado | Antes da primeira release pública | required | PROM-30; F13 |
| CAP-pdvb-plan-continuity | O Play Online nunca para, remove ou bloqueia nada por causa do plano, e continua AGPL e gratuito | Plano ou teste acaba | required | PROM-29; F15 |
| CAP-pdvb-contract-sync | O contrato com o Play desktop é versionado por `schema` nos dois lados, e as mudanças desta feature são acertadas com o `vps-server-setup` antes de a publicação sair | Antes de cada release que mude o contrato | required | PROM-01; F6 |
| CAP-pdvb-panel-channel-view | O painel mostra a origem de cada app ("Do Play", Catálogo ou Repositório) e, num app "Do Play", diz que as versões vêm do Play desktop e o que pode ser ajustado ali | Pessoa abre a lista ou o detalhe de um app | required | PROM-20 e F17: sem isso, a pessoa não sabe por que não publica versão pelo painel nem onde ficam as variáveis |

### Ordem de entrega sugerida

Fatia vertical, para medir cedo a memória de uma VPS de entrada (Pergunta 8 do briefing). A ordem fina é do `@planner`:

1. release, instalação conduzida, proteção e marca;
2. `GET /status` e `GET /apps`;
3. "Do Play" com um app Node e PostgreSQL;
4. domínio com HTTPS e sonda da Cloudflare.

Depois entram:

- Redis, SQLite, volumes e seed;
- Catálogo e Repositório no motor novo;
- atualização com volta;
- "Reconectar", painel na internet e limpeza.

## Source Coverage

| Promise | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| PROM-01 | required | CAP-pdvb-contract-sync / AC-pdvb-41, AC-pdvb-42 | SRC-001 §0, SRC-002 abertura |
| PROM-02 | required | CAP-pdvb-engine / AC-pdvb-01 | SRC-001 §1, D1, F11 |
| PROM-03 | required | CAP-pdvb-engine / AC-pdvb-01, AC-pdvb-16 | D2 |
| PROM-04 | required | CAP-pdvb-engine / AC-pdvb-04 | SRC-002 abertura e §3 item 4 |
| PROM-05 | required | CAP-pdvb-app-image / AC-pdvb-05 | SRC-001 §1 |
| PROM-06 | required | CAP-pdvb-image-cleanup / AC-pdvb-07 | SRC-001 §1 |
| PROM-07 | required | CAP-pdvb-driven-install / AC-pdvb-10, AC-pdvb-11, AC-pdvb-46, AC-pdvb-49 | SRC-001 §2, SRC-002 §3 e §6; F14 (a desinstalação refeita no Docker é parte da opção escolhida) |
| PROM-08 | required | CAP-pdvb-release / AC-pdvb-08 | SRC-001 §2; F11 |
| PROM-09 | required | CAP-pdvb-driven-install / AC-pdvb-14; CAP-pdvb-release / AC-pdvb-08 | SRC-002 §1 `systems` |
| PROM-10 | required | CAP-pdvb-driven-install / AC-pdvb-14 | SRC-001 §2 |
| PROM-11 | required | CAP-pdvb-driven-install / AC-pdvb-13 | SRC-001 §2, SRC-002 §3 item 4 |
| PROM-12 | required | CAP-pdvb-release / AC-pdvb-09 | SRC-001 §2 |
| PROM-13 | required | CAP-pdvb-hardening / AC-pdvb-18, AC-pdvb-19 | SRC-001 §3 |
| PROM-14 | required | CAP-pdvb-driven-install / AC-pdvb-10, AC-pdvb-17 | SRC-002 §2 |
| PROM-15 | required | CAP-pdvb-driven-install / AC-pdvb-12 | SRC-002 §3 itens 2 e 4 |
| PROM-16 | required | CAP-pdvb-tunnel-api / AC-pdvb-20, AC-pdvb-21, AC-pdvb-22, AC-pdvb-23 | SRC-001 §4, SRC-002 §4 |
| PROM-17 | required | CAP-pdvb-app-removal / AC-pdvb-26 | SRC-002 §4 `DELETE /apps/{id}` |
| PROM-18 | required | CAP-pdvb-self-update / AC-pdvb-27, AC-pdvb-28 | SRC-002 §4 `POST /update`; F4 |
| PROM-19 | required | CAP-pdvb-reconnect / AC-pdvb-29 | SRC-002 §5 |
| PROM-20 | required | CAP-pdvb-do-play-channel / AC-pdvb-31, AC-pdvb-32 | SRC-001 §5, SRC-002 §4 `POST /publish`; F7, F15 |
| PROM-21 | required | CAP-pdvb-do-play-channel / AC-pdvb-33 | SRC-002 §4; F16 |
| PROM-22 | required | CAP-pdvb-app-image / AC-pdvb-05 | SRC-001 §5 |
| PROM-23 | required | CAP-pdvb-do-play-channel / AC-pdvb-30 | SRC-001 §6, SRC-002 §4 `GET /publish/precheck` |
| PROM-24 | required | CAP-pdvb-persistent-data / AC-pdvb-35 | SRC-001 §7 |
| PROM-25 | required | CAP-pdvb-domains / AC-pdvb-37 | SRC-001 §8; F8 |
| PROM-26 | required | CAP-pdvb-domains / AC-pdvb-36 | SRC-001 §8 |
| PROM-27 | deferred | — | SRC-001 §8 "Fica para depois": registro pela API da Cloudflare e endereço provisório. `sslip.io` e `nip.io` dividem 50 certificados por semana |
| PROM-28 | required | CAP-pdvb-panel-access / AC-pdvb-38, AC-pdvb-39, AC-pdvb-47 | SRC-001 §9, SRC-002 §4 `/panel/internet`; F5; F10 (a instalação manual também precisa abrir e fechar o painel) |
| PROM-29 | required | CAP-pdvb-plan-continuity / AC-pdvb-40 | SRC-001 §10; F15 |
| PROM-30 | required | CAP-pdvb-security-gate / AC-pdvb-43 | SRC-001 §11; F12, F13 |
| PROM-31 | required | CAP-pdvb-tunnel-api / AC-pdvb-24, AC-pdvb-25 | SRC-002 §6 e §7 |
| PROM-32 | required | CAP-pdvb-release / AC-pdvb-09; CAP-pdvb-driven-install / AC-pdvb-44 | SRC-001 §12 |
| PROM-33 | deferred | — | SRC-001 §4 "Direção": o que é feito no painel não volta para o Play desktop na primeira entrega |
| PROM-34 | deferred | — | SRC-001 §2: arm64 depois; o manifesto declara só `x86_64` |
| PROM-35 | required | CAP-pdvb-engine / AC-pdvb-01; CAP-pdvb-tunnel-api / AC-pdvb-20; CAP-pdvb-persistent-data / AC-pdvb-35; CAP-pdvb-domains / AC-pdvb-36; CAP-pdvb-self-update / AC-pdvb-27 | D3. O lado deste PRD (motor, ponte, dados persistentes, Cloudflare e atualização) está nessas CAPs; o lado do `loja-e-operacao-no-vps` (porta da loja, backup e avisos) está em Out of scope |
| PROM-36 | required | CAP-pdvb-release / AC-pdvb-08 | SRC-002 §1; F3 |
| PROM-37 | required | CAP-pdvb-tunnel-api / AC-pdvb-23 | SRC-002 §4 `GET /data` |
| PROM-38 | required | CAP-pdvb-domains / AC-pdvb-36 | SRC-002 §4 `PUT /apps/{id}/domain` |
| PROM-39 | required | CAP-pdvb-domains / AC-pdvb-36; CAP-pdvb-panel-channel-view / AC-pdvb-34 | Conversa com o dono, review round 1 (nota na F18) |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-pdvb-engine | Os apps rodam com PM2 (`apps/core/src/pm2-wrapper/crash-policy.ts` com 5 reinícios em 60 s, `apps/core/src/pm2-wrapper/ecosystem-builder.ts` com 512 MB). O proxy é o Caddy pela API de admin (`apps/core/src/caddy/admin-client.ts`, `apps/core/src/caddy/route-builder.ts`). Os bancos são do sistema, pelo db-helper (`apps/core/src/db-servers/helper-client.ts`, `scripts/db-helper/aioson-db-helper.sh`). O único código Docker funcional é `apps/core/src/database-services/provisioner.ts`; `apps/core/src/docker/containers.ts` e `apps/core/src/docker/image-prune.ts` são interfaces de 4 linhas, e `apps/core/src/docker/client.ts` chama a CLI por `execFile`. O painel liga em `0.0.0.0` (`scripts/install.sh`, `install_panel_systemd`; `docker/release/ecosystem.config.cjs:36`). Os workers declarados pelo app (`play-vivo`) são processos PM2 supervisionados por `apps/core/src/background/worker-supervisor.ts`, com a política de quedas e o ecosystem do PM2, e os agendamentos e filas chamam o app por `apps/core/src/background/app-route-caller.ts` | replace | Os três canais e os workers passam a rodar em contêiner, com a mesma política de limite, reinício e registro, e os agendamentos e filas continuam alcançando o app. Bancos e Redis viram contêineres. O Caddy continua com a API de admin, agora em contêiner. Tudo menos o proxy fica no loopback |
| CAP-pdvb-app-image | `apps/core/src/lifecycle/install.ts:384-395` roda `npm ci`, que exige `package-lock.json`. `apps/core/src/builders/dockerfile.ts` só roda `docker build` sobre um Dockerfile pronto, e `apps/core/src/builders/nixpacks.ts` nunca chama o Nixpacks | new | Gerar a imagem de um pacote sem Dockerfile, para npm, pnpm e yarn, num contêiner de build. Os builders atuais não geram nada, por isso a decisão é `new` |
| CAP-pdvb-image-cleanup | `apps/core/src/docker/image-prune.ts` é só a interface `DockerPrunePreview` (4 linhas); não há limpeza | new | Limpeza automática que preserva a versão atual e a anterior de cada app e nunca remove volume |
| CAP-pdvb-release | `docker/release/Dockerfile` constrói painel e core; `.github/workflows/release-image.yml` publicaria `ghcr.io/{owner}/play-online:{tag}` a cada tag `v*`, mas o repositório não tem tag. A imagem não traz o Auth, e o `install.sh` clona e compila o Auth (`AUTH_REPO`) e o portal no servidor | extend | Release na organização `aioson` com o manifesto do contrato, o instalador e o `sha256`, imagens públicas de painel, core, proxy, Auth e portal fixadas por digest, e as listas de VPS limpa medidas |
| CAP-pdvb-driven-install | `scripts/install.sh` (HEAD, 1.631 linhas) roda interativo por `curl \| sudo bash` e aceita `--provision-token` (l.31, l.127, l.1534). Ele não lê `os-release`, compila no servidor e deixa o `/firstrun` aberto (`apps/panel/app/firstrun/page.tsx`, `apps/panel/lib/auth-actions.ts` `firstRunAction`). `scripts/uninstall.sh` desfaz a instalação PM2 | extend | Modo conduzido (`--driven-by-play`, `--secrets-file`, `--status-file`, `--log-file`, `--resume-from`), andamento próprio, marca incompleta, conferência de sistema, arquitetura e servidor limpo, imagens em vez de compilar, marca da instalação e código obrigatório. A instalação manual usa o mesmo motor, e a desinstalação passa a ser do motor Docker |
| CAP-pdvb-hardening | `scripts/install.sh` não liga firewall, bloqueio de senha, atualizações automáticas nem swap, e não mexe no SSH | new | A etapa "Protegendo o servidor" inteira. O instalador é o limite inspecionado, e ele não protege nada |
| CAP-pdvb-tunnel-api | A API interna é Fastify e tRPC em `127.0.0.1:5181` (`apps/core/src/api/server.ts:15-17`), usada pelo painel, com `apps/core/src/api/log-reader.ts` e `apps/core/src/api/installation-health.ts`. Não há pareamento nem credencial do Play | new | Uma API própria do Play em `127.0.0.1:3004`, prefixo `/api/play-desktop/v1`, com Bearer da credencial do Play e as rotas do contrato. Ela reaproveita os serviços de leitura e as ações que o core já tem, mas a porta, a autenticação e o formato são novos |
| CAP-pdvb-app-removal | `apps/core/src/lifecycle/uninstall.ts` remove o app e, desde o `bancos-gerenciados`, grava dumps antes de remover o banco (`dumpFiles`, RULE-bgr-08) | extend | Devolver o `backup_path` pela API e remover também contêineres, rede e volumes do app, com a cópia feita antes |
| CAP-pdvb-self-update | `apps/core/src/lifecycle/update.ts` atualiza apps (move a pasta para backup e reinstala); não existe atualização do próprio Play Online. O Auth guarda os dados no banco `aioson_auth`, no mesmo servidor de banco do painel (`scripts/install.sh`, `ensure_auth_database`) | new | Atualizar painel, core, proxy, Auth, portal e as peças do servidor por versão, com cópia dos bancos da plataforma (o do painel e o `aioson_auth`) antes, andamento legível durante a troca e volta à versão anterior |
| CAP-pdvb-reconnect | Não há credencial do Play nem comando de reconexão. A CLI se chama `play-online` (`apps/core/package.json:11`), e o contrato pede `aioson-play-online reconnect` | new | Comando de reconexão que troca a linha da chave do Play no `authorized_keys`, a credencial e a senha de reserva, sem tocar nos apps |
| CAP-pdvb-do-play-channel | `apps/panel/app/api/deliveries/route.ts:52-58` responde 503 sem `DELIVERY_WEBHOOK_SECRET` e só aceita o Repositório. O Catálogo instala por `apps/core/src/install-wizard/orchestrator.ts` com `apps/core/src/install-wizard/marketplace-client.ts`, e a detecção vem de `apps/core/src/app-database/database-requirement.ts` (Prisma e `.env.example`) e `apps/core/src/app-redis/redis-requirement.ts` | extend | Novo canal sobre a mesma sequência de instalação do Catálogo, recebendo o pacote do Play. A detecção passa a aceitar `app-config.yaml` e os vínculos do Play, e a conferência antes de publicar lista o que o app precisa |
| CAP-pdvb-persistent-data | `apps/core/src/lifecycle/update.ts:20-27` move a pasta do app para backup, reinstala e só leva o `.env`; o SQLite e os arquivos do app se perdem | replace | Os dados declarados pelo app viram volume, e a atualização troca a imagem sem tocar no volume |
| CAP-pdvb-domains | `apps/core/src/install-wizard/dns-probe.ts` devolve `wrong_ip` quando o registro A não bate (l.3, l.39). O Caddy roteia por host (`apps/core/src/caddy/route-builder.ts`), e os certificados são acompanhados por `apps/core/src/cert-jobs/`. O painel tem a tela `apps/panel/app/(panel)/domains/`. A plataforma ocupa `play.`, `auth.` e a raiz | extend | A sonda aceita os IPs da Cloudflare com o proxy ligado. O domínio é posto pelo Play (`PUT /apps/{id}/domain`) ou pelo painel. A plataforma não ocupa endereço até a pessoa pedir, e o Auth fica no ar independente do painel |
| CAP-pdvb-panel-access | O login é um formulário enviado ao aioson.com pelo servidor (`apps/panel/lib/auth-actions.ts:309`). A sessão é `__Host-`, `Secure` e sem `Domain` (`apps/panel/lib/session.ts:39-49`). O painel liga em todas as interfaces. Na instalação manual de hoje, o painel ganha `play.{domínio}` já na instalação, pelo `--domain` do `scripts/install.sh` (rota `aioson-panel-route`, HEAD l.1386-1397) | extend | O painel fica no loopback até ser aberto na internet com certificado. O Play abre cada VPS em `{vps}.localhost`, e a sessão funciona ali sem ir para outro host. Na instalação manual, o instalador ensina o túnel SSH, e a CLI abre e fecha o painel na internet com as regras do `POST`/`DELETE /panel/internet` |
| CAP-pdvb-security-gate | A correção de SF-10 para o PM2 está na árvore de trabalho, sem commit (`scripts/app-runtime/broker.cjs`, `apps/core/src/app-runtime/`). O segredo do webhook nunca é gerado (`apps/panel/app/api/deliveries/route.ts:52-58`). O A1 foi refeito no commit `760a35e` (vínculos com o Bearer do dono) | extend | No motor Docker, provar o isolamento e gerar o segredo do webhook na instalação. O fechamento do A1 é conferido no QA do `auth-servico-embarcado`. O isolamento por PM2 em andamento é substituído pelo do contêiner (F13) |
| CAP-pdvb-plan-continuity | O direito a apps do Catálogo é conferido só na instalação e na atualização (`apps/core/src/install-wizard/marketplace-client.ts`, RULE-lpw-09 em `.aioson/context/done/licenca-por-workspace/prd-licenca-por-workspace.md:98`), e app instalado continua servindo | reuse | Manter a regra no motor novo, e o "Do Play" não chama o aioson.com por direito de app |
| CAP-pdvb-contract-sync | O contrato existe só do lado do Play desktop (`researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md`, cópia do `play-online-vps-contract.md` do repositório `aioson-play`); nada aqui lê nem grava `schema` | new | Todo artefato e resposta do contrato carrega `schema`. As mudanças desta feature são escritas no contrato do Play desktop, com a versão nova, antes da release que as usa |
| CAP-pdvb-panel-channel-view | A lista de apps do painel desenha cada app com `apps/panel/components/features/AppLauncherTile.tsx`, sem a origem. O detalhe fica em `apps/panel/app/(panel)/apps/[slug]/page.tsx`, com `env/`, `logs/` e outras abas. A origem já existe no banco como `App.installSource`, com só dois valores, `marketplace` e `github` (`apps/core/prisma/schema.prisma`, `enum AppInstallSource`), e o detalhe escolhe por ela um de dois cartões exclusivos: entregas do Repositório ou atualização do Catálogo (`apps/panel/lib/app-channel-cards.ts`, RULE-pdc-10). Não há conceito de app gerido pelo Play desktop | extend | Uma terceira origem, "Do Play", que não mostra nenhum dos dois cartões. A lista e o detalhe mostram a origem, e um app "Do Play" mostra o rótulo do projeto e o aviso de que as versões vêm do Play desktop, mantendo variáveis, domínio e limites editáveis |

## MVP scope

- O motor Docker para os três canais, com bancos (PostgreSQL, MySQL/MariaDB) e Redis em contêiner, volumes para dados e limites, reinício e rotação de registro.
- Release com o manifesto do contrato e imagens públicas fixadas por digest.
- A instalação conduzida e a manual, com proteção, marca, código de entrega, retomada e marca de instalação incompleta, e a desinstalação no motor Docker.
- A API pelo túnel com as doze rotas do contrato, mais as mudanças da seção "Mudanças no contrato".
- O canal "Do Play" com conferência antes, seed na primeira publicação e variáveis no painel.
- Domínios com HTTPS, sonda da Cloudflare e endereços da plataforma sob demanda.
- Painel fechado na internet até ser aberto e acessível pelo túnel em `{vps}.localhost`. Na instalação manual, ele é aberto e fechado pela CLI.
- Atualização do Play Online com volta, e "Reconectar".
- Limpeza de imagens.
- A origem do app no painel.
- As pendências de segurança fechadas antes da primeira release pública.

### Mudanças no contrato

Lista a acertar com o `vps-server-setup` antes da release que as usa (CAP-pdvb-contract-sync). Itens 1 a 13 vêm do Tema 11 do briefing; o 14 foi achado neste PRD.

1. `artifact` do `POST /publish` no formato do pacote do Catálogo: código, lockfile e manifesto.
2. Cada item de `needs` traz `kind` (`postgresql`, `mysql`, `redis`, `sqlite`, `folder`, `env`, `auth_address`), `name`, `source` (`prisma`, `env_example`, `app_config`, `play_binding`, `manifest`) e `state` (`will_create`, `exists`, `missing`, `unsupported`).
3. Variáveis do app: sem campo novo no `meta`; os itens `env` com `state: missing` avisam o que falta.
4. Seed: sem mudança, só na primeira publicação.
5. Códigos novos no §6: `seed_not_first_publication`, `dns_wrong_ip`, `host_invalid`, `host_in_use`, `app_name_conflict`, `resources_low`, `needs_unsupported`, `project_key_invalid`. O `host_in_use` foi acrescentado pelo `@sheldon`: um host válido que já é de outro app não é "host inválido", e o texto do Play precisa dizer onde ele está.
6. Marca de instalação incompleta aceita pela conferência de VPS limpa, e andamento do instalador fora do `status.json`.
7. Desinstalação no motor Docker.
8. Imagens fixadas por digest no instalador de cada versão.
9. Painel pelo túnel em `{vps}.localhost`, um nome por VPS.
10. `change_7d_mb` é a variação do disco usado nos últimos 7 dias; `avg_7d_mb` é a média da memória usada no mesmo período; `update.version` vem do manifesto que o próprio Play Online consulta.
11. Instalação manual grava a marca com `installed_by: manual`.
12. O comando de reconexão é `aioson-play-online reconnect`; a CLI ganha esse nome.
13. Endereço do Auth sob demanda: sem rota no contrato nesta entrega; ele é posto no painel.
14. A conferência antes de publicar recebe do Play o manifesto, o `app-config.yaml`, o schema do Prisma e o `.env.example` do projeto, e os bancos e o Redis vinculados no Play. Na primeira publicação, a VPS ainda não tem nada para ler, e uma conferência só com `project_key` não consegue dizer o que o app precisa.

## Out of scope

- O modo hospedagem (`play-online-cloud`), que continua no motor atual até uma feature própria (F18).
- A migração de instalações com PM2 ou bancos do sistema. Ninguém usa o Play Online em produção, e uma instalação antiga é refeita do zero (F9).
- A porta da loja, o backup agendado e os avisos fora do painel, que ficam no `loja-e-operacao-no-vps` (D3).
- Qualquer componente do Dokploy, Swarm, terminal web, vários servidores por painel, Compose e templates genéricos, e API pública.
- Apps que não sejam projetos do Play no canal "Do Play" (F15).
- A conferência do plano Pro, que é do Play desktop.

## Deferred

- Registro DNS pela API da Cloudflare e endereço provisório (PROM-27).
- Mudanças feitas no painel voltarem para o Play desktop (PROM-33).
- arm64 (PROM-34).
- Seed "antes de entrar em produção", depois da primeira publicação (F16).
- A forma de trocar a versão de um app no ar: manter a anterior até a nova passar ou parar e subir com volta. Decidida depois da medição de memória (F19).
- Rota no contrato para o endereço do Auth.

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-pdvb-01 | Nada além do proxy em 80 e 443 escuta ou é publicado fora de `127.0.0.1`: painel, API do Play, API interna, admin do proxy, bancos e Redis | invariant | feature-wide | F1 |
| RULE-pdvb-02 | Uma instalação é ligada à conta antes de o painel escutar, e um painel instalado pelo Play nunca tem `/firstrun` | invariant | CAP-pdvb-driven-install | F1, PROM-11 |
| RULE-pdvb-03 | Nenhum registro, resposta da API ou relato carrega a senha root, a senha de reserva, a chave, o código de entrega, a credencial da API ou as senhas de banco e Redis | invariant | feature-wide | SRC-002 §7 |
| RULE-pdvb-04 | O Play Online nunca chama o Play desktop | invariant | CAP-pdvb-tunnel-api | SRC-002 §4 |
| RULE-pdvb-05 | O "Do Play" só aceita `project_key` no formato `draft:{uuid}` e não confere direito de app no aioson.com | rule | CAP-pdvb-do-play-channel | F15 |
| RULE-pdvb-06 | `seed: true` só é aceito na primeira publicação de um app | rule | CAP-pdvb-do-play-channel | F16, SRC-002 §4 |
| RULE-pdvb-07 | Uma publicação nova nunca apaga variáveis, domínio ou limites ajustados no painel | invariant | CAP-pdvb-do-play-channel | F17 |
| RULE-pdvb-08 | A limpeza nunca remove um volume e sempre preserva a imagem atual e a anterior de cada app | invariant | CAP-pdvb-image-cleanup | Risco 8 |
| RULE-pdvb-09 | O Play Online nunca para, remove ou bloqueia um app ou o painel por causa do plano | invariant | CAP-pdvb-plan-continuity | SRC-001 §10 |
| RULE-pdvb-10 | Remover um app copia os bancos dele antes de apagar: PostgreSQL, MySQL, Redis e o SQLite da pasta de dados. Se a cópia falha, nada é apagado | invariant | CAP-pdvb-app-removal | SRC-002 §4; no motor novo o SQLite mora no volume que a remoção apaga |
| RULE-pdvb-11 | Uma atualização do Play Online que falha volta às imagens anteriores e à cópia dos bancos da plataforma (o do painel e o `aioson_auth`), sem parar app | invariant | CAP-pdvb-self-update | SRC-002 §4, F4 |
| RULE-pdvb-12 | Uma VPS com marca de outra conta é recusada, e nada é escrito | rule | CAP-pdvb-driven-install, CAP-pdvb-reconnect | SRC-002 §2 e §5 |
| RULE-pdvb-13 | Todo contêiner de app tem limite de 512 MB por padrão, para de reiniciar depois de 5 quedas em 60 s e tem o registro girado em 7 dias ou 100 MB | rule | CAP-pdvb-engine | Decisões fixadas do projeto |
| RULE-pdvb-14 | As imagens de cada versão são baixadas pelo digest fixado no instalador daquela versão, nunca por uma tag que pode mudar | invariant | CAP-pdvb-release, CAP-pdvb-self-update | F4 |
| RULE-pdvb-15 | A plataforma só ocupa um endereço quando a pessoa pede; o endereço do Auth independe do painel estar aberto | rule | CAP-pdvb-domains | F8 |
| RULE-pdvb-16 | Cada VPS abre no Play desktop num nome próprio, `{vps}.localhost`, e a sessão de uma VPS não vale em outro nome | invariant | CAP-pdvb-panel-access | F5 |
| RULE-pdvb-17 | Sem credencial ou com credencial errada, a API responde `401 credential_invalid` e nada roda | invariant | CAP-pdvb-tunnel-api | SRC-002 §4 |
| RULE-pdvb-18 | Numa VPS fora do modo hospedagem, o Docker é o único motor: nenhum app roda com PM2 | invariant | CAP-pdvb-engine | D2, F10, F18 |
| RULE-pdvb-19 | O `/firstrun` só existe numa instalação manual sem código de entrega | rule | CAP-pdvb-driven-install | F10 |
| RULE-pdvb-20 | Toda resposta e todo arquivo do contrato trazem `schema`, e uma mudança de formato muda a versão nos dois lados | invariant | CAP-pdvb-contract-sync | SRC-002 abertura |
| RULE-pdvb-21 | O estado de um app na API e no painel é o dos contêineres dele, nunca só o que ficou gravado no banco | invariant | CAP-pdvb-tunnel-api, CAP-pdvb-engine | PROM-16 ("a situação dos apps"); scout, reconciliação do estado |
| RULE-pdvb-22 | Publicar, atualizar o Play Online, remover um app e as instalações, atualizações e remoções começadas no painel dividem uma trava da VPS inteira. Iniciar, parar e reiniciar outro app não esperam por ela | rule | CAP-pdvb-tunnel-api | SRC-002 §6 `operation_busy` ("A VPS está fazendo outra tarefa"); inferência do `@sheldon` |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-pdvb-01 | A marca da VPS é de outra conta | Recusa com `installed_for_another_account`; nada é escrito | AC-pdvb-17 |
| BR-pdvb-02 | Uma etapa da instalação falha | A instalação fica `failed` com o `reason_code` do passo; "Tentar de novo" retoma daquele passo, e a marca de instalação incompleta mantém a VPS aceita pela conferência | AC-pdvb-11 |
| BR-pdvb-03 | A conexão SSH cai ou o Play fecha durante a instalação | A instalação continua, e o Play lê a situação ao voltar | AC-pdvb-10 |
| BR-pdvb-04 | O sistema ou a arquitetura não está na lista | Recusa com `os_unsupported` ou `arch_unsupported` antes de instalar qualquer coisa | AC-pdvb-14 |
| BR-pdvb-05 | O instalador encontra o servidor sujo | Recusa sem instalar, mesmo depois da conferência do Play | AC-pdvb-14 |
| BR-pdvb-06 | O código de entrega é inválido ou venceu | Recusa com `provision_token_invalid` ou `provision_token_expired`, sem abrir `/firstrun` | AC-pdvb-13 |
| BR-pdvb-07 | `seed: true` numa publicação que não é a primeira | Recusa com `seed_not_first_publication`; a versão em uso não muda | AC-pdvb-33 |
| BR-pdvb-08 | Falta variável do `.env.example` sem valor no painel | A conferência lista o item `env` com `state: missing`; a publicação segue, e se o app não passar na saúde a operação termina em `app_failed_to_start` com o registro | AC-pdvb-30, AC-pdvb-32 |
| BR-pdvb-09 | O app precisa de algo que a VPS não oferece (outro banco) | A conferência marca `unsupported`, e a publicação é recusada com `needs_unsupported` | AC-pdvb-30 |
| BR-pdvb-10 | Falta disco ou memória para publicar | Recusa com `resources_low` antes de construir | AC-pdvb-31 |
| BR-pdvb-11 | A atualização do Play Online falha | Volta às imagens e à cópia do banco do painel; `result: {rolled_back: true, version}`; apps no ar | AC-pdvb-28 |
| BR-pdvb-12 | Outra operação está em andamento (RULE-pdvb-22) | Recusa com `operation_busy`; a operação em andamento não muda | AC-pdvb-25 |
| BR-pdvb-13 | O DNS do domínio aponta para outro IP, sem a Cloudflare no meio | Estado com `dns_wrong_ip` e o IP esperado; sem certificado | AC-pdvb-36 |
| BR-pdvb-14 | O DNS aponta para IPs da Cloudflare com o proxy ligado | Aceito como apontado; o certificado depende da nuvem cinza na primeira emissão | AC-pdvb-36 |
| BR-pdvb-15 | Abrir o painel na internet sem certificado válido para o host | Recusa com `certificate_missing`, e o painel continua fechado. A recusa já pede o certificado do host, sem servir o painel nele, e um novo pedido depois de o certificado sair abre o painel | AC-pdvb-39 |
| BR-pdvb-16 | Um app pede login embarcado e não há endereço do Auth | A conferência lista o item `auth_address` com `state: missing`; o painel pede o endereço | AC-pdvb-37 |
| BR-pdvb-17 | O plano ou o teste acaba | Nada para nem é bloqueado no Play Online | AC-pdvb-40 |
| BR-pdvb-18 | A `project_key` não é de projeto do Play | Recusa com `project_key_invalid` | AC-pdvb-32 |
| BR-pdvb-19 | A instalação manual roda sem código de entrega | O `/firstrun` existe só ali, alcançado pelo túnel SSH da pessoa, e a marca grava `installed_by: manual` | AC-pdvb-16 |
| BR-pdvb-20 | A VPS tem menos memória ou disco livre que `min_memory_mb` ou `min_disk_free_mb` do manifesto | O passo `prepare` falha com `memory_low` ou `disk_low` antes de instalar qualquer coisa | AC-pdvb-14 |
| BR-pdvb-21 | Uma publicação com outra `project_key` usa um `app_name` que já é de outro app da VPS | Recusa com `app_name_conflict` antes de construir; o outro app não muda | AC-pdvb-31 |
| BR-pdvb-22 | O host pedido para um app já é de outro app | Recusa com `host_in_use`, pela API e no painel; o outro app mantém o host | AC-pdvb-36 |
| BR-pdvb-23 | O core ou a VPS reinicia no meio de uma operação | A operação termina `failed` com `reason_code`, a trava da VPS é liberada, e a versão que estava no ar continua no ar | AC-pdvb-25 |
| BR-pdvb-24 | O app aceita mais de um banco (`database.supported_drivers` do `app-config.yaml`) | A VPS cria um só, nesta ordem: o que o Prisma declara, o vinculado no Play e o primeiro de `supported_drivers`. O item de `needs` traz a origem da escolha | AC-pdvb-30 |
| BR-pdvb-25 | A cópia do banco falha ao remover um app | Nada é apagado; a remoção responde `disk_low` quando falta disco e `unknown` nos outros casos, e o app continua como estava | AC-pdvb-26 |
| BR-pdvb-26 | A VPS reinicia | Os apps que estavam no ar voltam sozinhos com bancos, Redis, proxy e Auth; um app parado pela pessoa ou `crashed` continua assim | AC-pdvb-48 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-pdvb-01 | CAP-pdvb-engine | Numa VPS com um app de cada canal (Catálogo, Repositório e "Do Play"), cada app, cada banco e cada Redis roda no seu contêiner. Os contêineres de um app ficam numa rede só dele, nenhum processo de app roda fora de contêiner, e o PM2 não está instalado | teste automatizado do orquestrador + smoke na bancada `docker/dev-vps` |
| AC-pdvb-02 | CAP-pdvb-engine | Um contêiner de app sem limite próprio recebe 512 MB. Um app que cai 5 vezes em 60 s fica `crashed` e para de reiniciar. O registro de um contêiner gira em 7 dias ou 100 MB (RULE-pdvb-13) | teste automatizado das políticas + inspeção na bancada |
| AC-pdvb-03 | CAP-pdvb-engine | Com apps, bancos, painel e API rodando, uma varredura de portas de fora da VPS encontra só 22, 80 e 443. O painel, a API do Play, a API interna, o admin do proxy, os bancos e o Redis respondem só em `127.0.0.1` (RULE-pdvb-01) | varredura externa numa VPS real + teste automatizado das publicações de porta |
| AC-pdvb-04 | CAP-pdvb-engine | Depois da instalação, nenhum pacote, contêiner ou imagem do Dokploy existe na VPS; a lista de imagens bate com o manifesto da versão. Nenhum app roda com PM2 numa VPS fora do modo hospedagem (RULE-pdvb-18) | teste automatizado do instalador + inspeção na bancada |
| AC-pdvb-05 | CAP-pdvb-app-image | Três pacotes sem Dockerfile, um com `package-lock.json`, um com `pnpm-lock.yaml` e um com `yarn.lock`, viram imagem num contêiner de build na VPS, sobem e passam na conferência de saúde; o mesmo vale para um app do Repositório | teste automatizado com os três pacotes de exemplo + smoke na bancada |
| AC-pdvb-06 | CAP-pdvb-app-image | Um pacote cuja construção falha termina a operação em `package_invalid`, com o registro da construção, e a versão que estava no ar continua respondendo | teste automatizado |
| AC-pdvb-07 | CAP-pdvb-image-cleanup | A limpeza remove imagens e caches que não são a versão atual nem a anterior de nenhum app e informa o espaço liberado. Um teste cria um volume com um SQLite, roda a limpeza e confere os dados intactos (RULE-pdvb-08) | teste automatizado |
| AC-pdvb-08 | CAP-pdvb-release | Uma tag `v*` publica, em `aioson/play-online-releases`, o `play-online-manifest.json` com `schema: 1`, o instalador e o `sha256` dele, `systems` com Ubuntu 22.04, 24.04 e 26.04 e Debian 12, `architectures: ["x86_64"]` e as listas medidas. As imagens de painel, core, proxy, Auth e portal saem no GHCR com o digest que o instalador fixa, e uma VPS limpa as baixa sem login (RULE-pdvb-14) | smoke do pipeline de release numa tag de teste + download anônimo numa VPS limpa |
| AC-pdvb-09 | CAP-pdvb-release | `min_memory_mb`, `min_disk_free_mb`, `base_packages`, `hosting_agents` e as listas `allowed_*` do manifesto vêm de uma medição registrada numa VPS de entrada recém-criada (Plain OS), com o provedor e a data. A VPS grátis da Oracle não é usada | inspeção manual: medição registrada no QA com provedor, data e números |
| AC-pdvb-10 | CAP-pdvb-driven-install | Lançado com `--driven-by-play` pelo `systemd-run`, o instalador continua se a sessão SSH cair. Ele regrava o `status.json` inteiro a cada mudança (num temporário renomeado, modo `0644`, sem segredo), com as seis etapas nomeadas do contrato, escreve o registro no `--log-file` com modo `0600`, termina `succeeded` e grava `/etc/aioson-play-online/install.json` (root, `0600`, `schema: 1`, sem segredo) | teste automatizado do arquivo de situação + smoke na bancada derrubando a sessão no meio |
| AC-pdvb-11 | CAP-pdvb-driven-install | Uma falha forçada depois da etapa `docker` deixa a instalação `failed` com o `reason_code` da etapa e uma marca de instalação incompleta. O Play apaga o `status.json` e relança com `--resume-from`, e o instalador retoma daquela etapa pelo andamento próprio, aplicando os segredos de novo. Na retomada, a conferência de servidor limpo do próprio instalador aceita o que a marca incompleta registra (o Docker e as peças da tentativa anterior) e continua recusando qualquer outra coisa | smoke na bancada com falha forçada |
| AC-pdvb-12 | CAP-pdvb-driven-install | O instalador lê o `secrets.env`, troca a senha root pela de reserva, põe a chave do Play no `authorized_keys` com a marca `aioson-play-desktop:{vps id}`, guarda a credencial só onde a API confere e apaga o arquivo. Nenhum valor aparece no registro (RULE-pdvb-03) | teste automatizado + busca dos segredos no registro da bancada |
| AC-pdvb-13 | CAP-pdvb-driven-install | Uma instalação conduzida sem código válido para com `provision_token_invalid` ou `provision_token_expired`. Numa instalação conduzida, a rota `/firstrun` não responde em nenhum momento (RULE-pdvb-02) | teste automatizado |
| AC-pdvb-14 | CAP-pdvb-driven-install | O instalador lê `os-release` e a arquitetura e recusa com `os_unsupported` ou `arch_unsupported` o que está fora do manifesto. Uma VPS abaixo de `min_memory_mb` ou de `min_disk_free_mb` falha no `prepare` com `memory_low` ou `disk_low`. Ele recusa um servidor com pacote, serviço ou porta fora das listas, sem instalar nada | teste automatizado com exemplos de `os-release`, de memória e disco abaixo do mínimo e de servidor sujo |
| AC-pdvb-15 | CAP-pdvb-driven-install | Durante a instalação, uma varredura de fora não encontra o painel aberto antes da etapa "Ligando à sua conta"; depois dela, o painel escuta só em `127.0.0.1` (RULE-pdvb-01, RULE-pdvb-02) | smoke na bancada: varredura de portas repetida durante a instalação |
| AC-pdvb-16 | CAP-pdvb-driven-install | A instalação manual (`curl \| sudo bash`) instala o mesmo motor Docker, protege o servidor e grava a marca com `installed_by: manual`. Sem código de entrega, ela oferece o `/firstrun`, e termina mostrando o comando `ssh -L` exato que abre o painel no computador da pessoa; de fora da VPS, o `/firstrun` não responde. Com código, não há `/firstrun` (RULE-pdvb-19, RULE-pdvb-01) | smoke na bancada nos dois casos, com varredura de fora |
| AC-pdvb-17 | CAP-pdvb-driven-install | Um instalador lançado numa VPS cuja marca é de outra conta recusa com `installed_for_another_account` e não altera nenhum arquivo (RULE-pdvb-12) | teste automatizado |
| AC-pdvb-18 | CAP-pdvb-hardening | Depois da instalação, o firewall libera só 22, 80 e 443. Erros seguidos de senha bloqueiam o endereço de origem por um tempo limitado. O uso normal do Play nunca conta para o bloqueio: logins com a chave, túneis abertos várias vezes e o "Reconectar" com a senha certa. As atualizações de segurança automáticas estão ligadas, e uma VPS abaixo do limiar de memória ganha swap. O limiar sai da medição do AC-pdvb-09 | smoke na bancada + varredura externa numa VPS real |
| AC-pdvb-19 | CAP-pdvb-hardening | A senha digitada deixa de entrar; a senha de reserva entra; a chave do Play entra | smoke na bancada |
| AC-pdvb-20 | CAP-pdvb-tunnel-api | A API responde só em `127.0.0.1:3004` com o prefixo `/api/play-desktop/v1`. Sem `Authorization: Bearer` ou com credencial errada, responde `401 {"code":"credential_invalid"}` e não executa nada. Todo erro vem como `{code, detail}`, datas em ISO 8601 UTC e tamanhos em MB inteiros (RULE-pdvb-17, RULE-pdvb-04) | teste automatizado da API |
| AC-pdvb-21 | CAP-pdvb-tunnel-api | `GET /status` devolve versão, versão nova (do manifesto que o Play Online consulta) ou `null`, dono, disco com `change_7d_mb`, memória com `avg_7d_mb`, apps no ar e total, a partir de um histórico guardado na VPS. Com menos de 7 dias de histórico, as duas métricas usam o período que existe; logo depois da instalação, `change_7d_mb` é 0 e `avg_7d_mb` é a memória usada agora | teste automatizado com histórico de exemplo, inclusive vazio e de 2 dias + conferência na bancada |
| AC-pdvb-22 | CAP-pdvb-tunnel-api | `GET /apps` lista os apps dos três canais com estado, endereço, `project_key` e `project_label` (nulos fora do "Do Play") e bancos. `POST /apps/{id}/restart`, `/stop` e `/start` mudam o estado, que aparece igual no painel. Um contêiner morto por fora (falta de memória ou `docker kill`) aparece `crashed` ou `stopped` no `GET /apps` e no painel sem ninguém agir (RULE-pdvb-21). Um `id` que não existe responde `404 app_not_found` em toda rota `/apps/{id}` | teste automatizado + smoke na bancada matando um contêiner por fora |
| AC-pdvb-23 | CAP-pdvb-tunnel-api | `GET /apps/{id}/log?lines=200` devolve as últimas linhas do app. `GET /data` lista PostgreSQL, MySQL, Redis, SQLite e pastas, cada um com o app dono | teste automatizado |
| AC-pdvb-24 | CAP-pdvb-tunnel-api | Com segredos de exemplo plantados na instalação e nos apps, nenhum deles aparece no registro da instalação, no registro de apps, em resposta da API ou no relato de problema (RULE-pdvb-03) | teste automatizado que procura os valores em todas as saídas |
| AC-pdvb-25 | CAP-pdvb-tunnel-api | Cada código novo da seção "Mudanças no contrato" sai no caso que o define. Uma publicação, atualização ou remoção pedida durante outra, inclusive uma instalação começada no painel, recebe `operation_busy`, e reiniciar outro app no meio dela funciona (RULE-pdvb-22). Uma operação cortada por reinício do core ou da VPS termina `failed` com `reason_code` e libera a trava, e a versão que estava no ar continua respondendo | teste automatizado por código + smoke na bancada reiniciando o core no meio de uma publicação |
| AC-pdvb-26 | CAP-pdvb-app-removal | `DELETE /apps/{id}` copia os bancos do app (PostgreSQL, MySQL, Redis e o SQLite da pasta de dados) antes de apagar, devolve o `backup_path` e remove contêineres, rede e volumes do app; a auditoria fica com `app_id` nulo. Um app sem banco devolve `backup_path: null`. Se a cópia falha, nada é apagado (BR-pdvb-25). No painel, remover abre o modal de confirmação do design system, que diz que os bancos são copiados, que as outras pastas de dados são apagadas e onde a cópia fica; `Esc` e cancelar não removem nada (RULE-pdvb-10) | teste automatizado com um app de cada banco e com disco cheio + teste do painel passando por confirmar e cancelar |
| AC-pdvb-27 | CAP-pdvb-self-update | `POST /update` devolve uma operação. `GET /operations/{id}` responde durante toda a troca, inclusive enquanto o core é substituído. Ao fim, as imagens novas rodam pelos digests da versão e as peças do servidor estão atualizadas. Nenhum contêiner de app é parado ou recriado (mesmo id e mesma hora de início). Quando a versão não troca a imagem do proxy, uma sonda contínua nos apps não registra queda; quando troca, a falha fica restrita à troca do proxy, e o QA registra quanto ela durou | smoke na bancada com sonda contínua, numa versão com e noutra sem troca do proxy |
| AC-pdvb-28 | CAP-pdvb-self-update | Uma atualização forçada a falhar depois de migrar o banco do painel e o `aioson_auth` volta às imagens anteriores e às cópias dos dois bancos, responde `result: {rolled_back: true, version}`, mantém os apps no ar e preserva os dados do painel e os logins do Auth (RULE-pdvb-11) | smoke na bancada com falha forçada |
| AC-pdvb-29 | CAP-pdvb-reconnect | `aioson-play-online reconnect --secrets-file ...` troca a linha `aioson-play-desktop:*` do `authorized_keys`, a credencial e a senha de reserva, apaga o arquivo e imprime `{"ok":true,"owner_user_id":"..."}`. A chave antiga deixa de entrar, a credencial antiga recebe 401, e nenhum app para | smoke na bancada |
| AC-pdvb-30 | CAP-pdvb-do-play-channel | A conferência antes de publicar recebe o manifesto, o `app-config.yaml`, o schema do Prisma, o `.env.example` e os vínculos do Play. Ela devolve `app_id` ou nulo, `first_publication` e `needs`, cada item com `kind`, `name`, `source` e `state`, inclusive variáveis faltando, endereço do Auth faltando e o que a VPS não oferece. Um app com `database.supported_drivers` de mais de um banco ganha um só, na ordem do BR-pdvb-24, e o item diz de onde veio a escolha | teste automatizado com projetos de exemplo, inclusive um com dois drivers |
| AC-pdvb-31 | CAP-pdvb-do-play-channel | `POST /publish` com `meta` e um pacote no formato do Catálogo devolve uma operação. As etapas mostram receber, construir, banco, Redis, variáveis, migrações e saúde, e o app fica no ar. A mesma `project_key` gera versão nova do mesmo `app_id`; outra gera outro app, e um `app_name` que já é de outro app recusa com `app_name_conflict` antes de construir (BR-pdvb-21). Sem disco ou memória, recusa com `resources_low` antes de construir | smoke na bancada ponta a ponta + teste automatizado |
| AC-pdvb-32 | CAP-pdvb-do-play-channel | Uma `project_key` fora do formato `draft:{uuid}` é recusada com `project_key_invalid`. A publicação não chama o aioson.com. Um app que não passa na saúde termina em `app_failed_to_start` com o registro (RULE-pdvb-05) | teste automatizado |
| AC-pdvb-33 | CAP-pdvb-do-play-channel | Com `seed: true` na primeira publicação, o comando de seed do app roda depois das migrações. Sem `seed`, o banco começa vazio. `seed: true` numa publicação seguinte é recusado com `seed_not_first_publication`, e a versão no ar não muda (RULE-pdvb-06) | teste automatizado |
| AC-pdvb-34 | CAP-pdvb-panel-channel-view | Na lista e no detalhe do painel, cada app mostra a origem ("Do Play", Catálogo ou Repositório). Um app "Do Play" mostra o rótulo do projeto e diz que as versões vêm do Play desktop. Variáveis, domínio e limites continuam editáveis nele, e não há ação de publicar versão no painel: o detalhe não mostra nem o cartão de entregas do Repositório nem o de atualização do Catálogo. Os textos novos existem em pt-BR e en. Uma publicação nova pelo Play mantém as variáveis, o domínio e os limites ajustados no painel (RULE-pdvb-07) | teste do painel na tela real, nos dois idiomas + teste automatizado de publicação sobre ajustes feitos no painel |
| AC-pdvb-35 | CAP-pdvb-persistent-data | Um app com SQLite na pasta de dados declarada é publicado e atualizado três vezes; as linhas gravadas antes de cada atualização continuam lá | smoke na bancada + medição numa VPS real |
| AC-pdvb-36 | CAP-pdvb-domains | Pôr um domínio ou subdomínio no app, pelo `PUT /apps/{id}/domain` ou pela tela de domínios do painel, valida o host com erro em linha que diz o formato esperado. Com DNS certo e a nuvem cinza, o certificado sai e o site abre com HTTPS. DNS para outro IP fica `dns_wrong_ip` com o IP esperado. DNS para IPs da Cloudflare com o proxy ligado é aceito como apontado. Um host que já é de outro app é recusado com `host_in_use`, e o outro app mantém o host (BR-pdvb-22) | teste automatizado da sonda e da validação + smoke numa VPS real com domínio na Cloudflare |
| AC-pdvb-37 | CAP-pdvb-domains | Uma instalação nova não ocupa a raiz nem subdomínio nenhum. O painel só ganha endereço por `POST /panel/internet`. Um app que pede login embarcado faz a conferência listar `auth_address` faltando, e o Auth fica no endereço escolhido pela pessoa, respondendo com o painel fechado. O portal só existe com endereço escolhido (RULE-pdvb-15) | smoke na bancada |
| AC-pdvb-38 | CAP-pdvb-panel-access | Aberto pelo túnel em `http://{vps}.localhost:{porta}` no webview do Play desktop, o login do aioson.com funciona e a sessão persiste. O cookie não vai para `127.0.0.1` em outra porta nem para outro `{vps}.localhost`, e duas VPS abertas ao mesmo tempo mantêm cada uma a sua sessão (RULE-pdvb-16) | teste no webview real do Play desktop + teste de navegador |
| AC-pdvb-39 | CAP-pdvb-panel-access | Sem `POST /panel/internet`, o painel não responde por nenhum host público. O primeiro pedido para um host sem certificado recusa com `certificate_missing`, pede o certificado e não serve o painel nesse host enquanto isso. Com o certificado emitido, um novo pedido abre o painel com login pelo aioson.com. `DELETE /panel/internet` fecha de novo | teste automatizado + smoke na bancada com domínio real: pedir, ver a recusa, esperar o certificado, pedir de novo e abrir |
| AC-pdvb-40 | CAP-pdvb-plan-continuity | Com a conta de teste vencida no aioson.com, os apps continuam no ar e o painel continua abrindo. Nenhuma rota do Play Online consulta o plano. O direito a apps do Catálogo continua conferido só na instalação e na atualização (RULE-pdvb-09) | teste automatizado + simulação de conta vencida |
| AC-pdvb-41 | CAP-pdvb-contract-sync | O manifesto, a marca, o arquivo de situação e as respostas da API trazem `schema`. Um teste lê cada um e recusa uma versão desconhecida (RULE-pdvb-20) | teste automatizado |
| AC-pdvb-42 | CAP-pdvb-contract-sync | Antes da release que entrega o "Do Play", o contrato do Play desktop (`.aioson/docs/integrations/play-online-vps-contract.md` no repositório `aioson-play`) traz as 14 mudanças da seção "Mudanças no contrato" com a versão nova do `schema`, e a cópia em `researchs/` é atualizada com o hash novo | inspeção dos dois arquivos no QA |
| AC-pdvb-43 | CAP-pdvb-security-gate | Na bancada, um app não lê o `.env` da plataforma e não alcança o socket do Docker, a API `127.0.0.1:3004`, a API interna `127.0.0.1:5181`, o painel `127.0.0.1:3003`, o banco da plataforma, o admin do proxy nem a rede de outro app. O mesmo vale para o contêiner de build, que roda os scripts das dependências do app. A instalação gera o segredo do webhook, e a entrega deixa de responder 503. O QA do `auth-servico-embarcado` confirma o fechamento do A1 | testes de isolamento na bancada + relatório de QA citado |
| AC-pdvb-45 | CAP-pdvb-engine | Um app que declara um worker, um agendamento e uma fila, publicado numa VPS, tem o worker rodando em contêiner, com limite e política de quedas. O agendamento dispara no horário, a fila entrega a tarefa ao app, e as abas de workers, agendamentos, filas e execuções do painel mostram o mesmo de antes da troca de motor (RULE-pdvb-18) | teste automatizado do supervisor de workers + smoke na bancada |
| AC-pdvb-44 | CAP-pdvb-driven-install | Numa VPS Plain OS real, com root e senha, o caminho do "Conectar" até o site abrir pelo domínio leva até 30 minutos | smoke manual cronometrado numa VPS real, registrado no QA |
| AC-pdvb-46 | CAP-pdvb-driven-install | Cada falha do instalador marca o passo com o código do §6 que a nomeia: `apt_locked` quando o sistema segue se atualizando sozinho depois de uma espera limitada, `apt_failed`, `docker_failed`, `image_pull_failed`, `firewall_failed`, `network_unreachable` e `health_failed`. `unknown` só sai quando nenhum desses casos se aplica | teste automatizado com cada falha simulada + smoke na bancada com o `dpkg` travado |
| AC-pdvb-47 | CAP-pdvb-panel-access | Numa instalação manual, um comando da CLI abre o painel na internet num host e outro fecha, com as mesmas regras e respostas do `POST`/`DELETE /panel/internet`: certificado exigido, `certificate_missing` sem ele e login pelo aioson.com. Sem esse comando, o painel não responde por host público | smoke na bancada numa instalação manual |
| AC-pdvb-48 | CAP-pdvb-engine | Depois de reiniciar a VPS, os apps que estavam no ar voltam sozinhos, com bancos, Redis, proxy e Auth, e respondem pelo domínio. Um app parado pela pessoa ou `crashed` continua assim (BR-pdvb-26) | smoke na bancada reiniciando a VPS com apps no ar, parados e `crashed` |
| AC-pdvb-49 | CAP-pdvb-driven-install | A desinstalação roda no motor Docker. Ela pede confirmação, remove os contêineres, imagens, redes e volumes do Play Online e dos apps, as unidades e o proxy, e apaga a marca da instalação e a marca incompleta. Depois dela, o instalador aceita a VPS para uma instalação nova | smoke na bancada: instalar, publicar um app, desinstalar, conferir `docker ps -a`, `docker volume ls` e `/etc/aioson-play-online/` e instalar de novo |

## User flows

**1. Primeira instalação pelo Play desktop.**

1. O Play confere a VPS, grava os segredos e lança o instalador.
2. O Play mostra as seis etapas do `status.json`: "Preparando o sistema", "Instalando o Docker", "Baixando o Play Online", "Protegendo o servidor", "Ligando à sua conta" e "Conferindo".
3. Sucesso: estado `succeeded`, marca gravada, e o Play passa a ver `GET /status`.

Falhas:
- uma etapa falha: aparece o texto do código do §6, e "Tentar de novo" retoma daquela etapa (BR-pdvb-02);
- a sessão cai: a instalação continua (BR-pdvb-03);
- sistema fora da lista ou servidor sujo: recusa antes de instalar (BR-pdvb-04, BR-pdvb-05);
- código inválido ou vencido (BR-pdvb-06);
- VPS de outra conta (BR-pdvb-01).

**2. Publicar um app "Do Play".**

1. O Play chama a conferência com os arquivos do projeto e mostra a lista do que o app precisa, com a origem de cada item.
2. Variáveis faltando levam ao painel pelo túnel (BR-pdvb-08).
3. O Play envia o pacote e acompanha a operação.
4. Sucesso: app `running` com endereço.

Falhas:
- `needs_unsupported` (BR-pdvb-09);
- `resources_low` (BR-pdvb-10);
- `package_invalid` na construção, com a versão anterior no ar;
- `app_failed_to_start` com o registro;
- `seed_not_first_publication` (BR-pdvb-07);
- `project_key_invalid` (BR-pdvb-18);
- `app_name_conflict` (BR-pdvb-21);
- `operation_busy` (BR-pdvb-12).

**3. Pôr o domínio e apontar na Cloudflare.**

1. A pessoa põe o host no app, pelo Play ou pela tela de domínios do painel.
2. O host é validado em linha.
3. A pessoa cria o registro A na Cloudflare, com a nuvem cinza.
4. O certificado sai, e `tls` fica verdadeiro.
5. A pessoa liga a nuvem laranja com "Full (strict)".

Falhas:
- `host_invalid`;
- `host_in_use`, quando o host já é de outro app (BR-pdvb-22);
- `dns_wrong_ip` com o IP esperado (BR-pdvb-13);
- `certificate_missing` enquanto o certificado não sai.

**4. Configurações avançadas pelo túnel.**

1. O Play abre `http://{vps}.localhost:{porta}`.
2. A pessoa entra com a conta do aioson.com.
3. No detalhe de um app "Do Play", ajusta variáveis, domínio e limites. A tela avisa que as versões vêm do Play desktop.

Falha: credencial do Play inválida, e o Play oferece "Reconectar".

**5. Abrir o painel na internet.**

1. A pessoa escolhe um host para o painel e aponta o DNS.
2. O primeiro `POST /panel/internet` responde `certificate_missing` e pede o certificado do host.
3. Com o certificado emitido, o Play pede de novo, e o painel abre.
4. `DELETE` fecha.

Falha: o certificado não sai, e o pedido segue respondendo `certificate_missing` (BR-pdvb-15).

**6. Atualizar o Play Online.**

1. O Play mostra a versão nova do `GET /status` e pede `POST /update`.
2. As etapas aparecem em `GET /operations/{id}` durante toda a troca.
3. Sucesso: versão nova sem queda dos apps.

Falha: volta à versão anterior com `update_failed_rolled_back`, e os apps ficam no ar (BR-pdvb-11).

**7. Reconectar.** O Play entra com a senha root (a de reserva ou uma redefinida no provedor), confere a marca e roda o comando de reconexão. Sucesso: chave e credencial novas, e nenhum app para. Falha: outra conta, com `installed_for_another_account`.

**8. Remover um app.** Pelo Play ou pelo painel. No painel, o modal de confirmação diz que os bancos são copiados antes, que as outras pastas de dados são apagadas e onde fica a cópia. Sucesso: o caminho da cópia aparece. Cancelar não muda nada. Falha: a cópia não sai, e nada é apagado (BR-pdvb-25).

**9. Instalação manual.** A pessoa roda o instalador. Sem código de entrega, o instalador termina com o comando do túnel SSH, e o primeiro acesso é pelo `/firstrun` aberto por esse túnel; com código, o painel nasce ligado à conta. Em ambos, o servidor fica protegido e a marca é gravada (BR-pdvb-19). Para pôr o painel na internet, a pessoa usa o comando da CLI (AC-pdvb-47).

## Success metrics

Critérios de prontidão aprovados pelo dono (F20). São metas propostas, sem linha de base medida ainda:

| Métrica | Meta | Como medir | Quando |
|---|---|---|---|
| Tempo do "Conectar" ao site aberto pelo domínio | até 30 minutos (TTP fixado no projeto) | cronômetro numa VPS Plain OS de entrada, do clique ao primeiro `200` pelo domínio | antes da primeira release pública |
| Dados que sobrevivem à atualização | um app com SQLite atualizado três vezes mantém todas as linhas | contagem de linhas antes e depois de cada atualização | antes da primeira release pública |
| Portas abertas | só 22, 80 e 443 | varredura de portas de fora da VPS com apps, bancos e painel rodando | antes da primeira release pública e a cada release |

## Prototype contract

- status: none
- prototype: none
- manifest: none
- identity: .aioson/context/identity.md

Este lado não tem protótipo próprio (decisão F21 do round 1). As telas que a pessoa usa (conectar, instalar, publicar, Cloudflare) são do Play desktop. As mudanças deste lado caem em telas que já existem no painel, e o comportamento atual delas é a base:

- a lista e o detalhe do app, com a origem;
- a tela de domínios;
- o login;
- o modal de remoção;
- o editor de variáveis.

Excluded historical references:

- `C:/dev/aioson-play/.aioson/briefings/vps-server-setup/prototype.html`, do `vps-server-setup` (outro repositório, `status: approved`). Ele governa as telas do Play desktop e não é autoridade visual deste PRD.

## Visual identity

identity: .aioson/context/identity.md (project)

A identidade do projeto (Design-DNA v1 Tinta & Ouro) e as peles do painel governam as mudanças visíveis deste lado: a origem do app e o aviso do "Do Play", a validação do host, o modal de remoção e os estados de domínio. Nada aqui cria tela nova de gestão, então a regra de widgets de entrada não se aplica: a tela inicial do painel não muda.

## Open questions

1. `[decision-required]` **Forma do motor** (opções A, B ou C em `.aioson/briefings/play-desktop-vps-bridge/solution-options.md`) e estratégia de imagem (I1, I2 ou I3). A recomendação é A com I1, com esforço alto. É escolha de arquitetura. Dono: `@planner`. Não bloqueia o PRD.
2. `[testable]` **Memória e disco mínimos** numa VPS de entrada com tudo em contêiner e uma construção rodando. Decide os mínimos do manifesto (AC-pdvb-09), o limiar do swap (AC-pdvb-18) e a forma de trocar a versão de um app (F19). Dono: `@planner`, na primeira fatia. Não bloqueia o PRD, mas a release não sai sem ele.
3. `[research-able]` **Renovação do certificado com a nuvem laranja** e "Always Use HTTPS" ligado. Pode mudar a receita ensinada pelo Play desktop. Dono: `@planner`. Não bloqueia.
4. `[research-able]` **Repositório e pipeline do Auth.** A árvore de trabalho de `aioson/auth` se perdeu em 24/10/2026 (registro operacional). A imagem do Auth (AC-pdvb-08) depende de ele estar recuperado. Dono: dono do produto. Não bloqueia o PRD, mas bloqueia a release.
5. `[decision-required]` **Quem leva a lista "Mudanças no contrato" ao `vps-server-setup`** e quando, já que o Play desktop está construindo a publicação. Dono: dono do produto. Não bloqueia o PRD, mas bloqueia o AC-pdvb-42.
6. ✔ **Decidida (F13): ordem das features em andamento.** Nenhum trabalho novo sobre o PM2, e só a segurança avança até o motor Docker existir. Pelo `.aioson/context/features.md` de 29/11/2026, isso alcança `play-online-refoundation`, `project-deploy-channel` (`qa_failed`), `gateway-ia-central`, `play-vivo`, `bancos-gerenciados` e `canal-repositorio`. O `auth-servico-embarcado` só avança na conferência do fechamento do A1 (AC-pdvb-43), e o `painel-peles` não depende do motor e segue. Falta registrar a pausa em cada uma, o que é tarefa, não decisão. Dono: dono do produto com o `@planner`. Não bloqueia.
7. `[testable]` **Cookie `__Host-` em `{vps}.localhost`** no webview do Play desktop (AC-pdvb-38). Se o webview recusar, o F5 precisa da alternativa de um endereço `127.x` por VPS. Dono: `@planner` com o `vps-server-setup`. Não bloqueia.
8. `[research-able]` **De onde vem o comando de seed** (AC-pdvb-33). O core não tem seed hoje, e o contrato só diz `seed: true`. A fonte precisa ser a mesma que o Play desktop usa no computador, para o seed da VPS fazer o mesmo, e um `seed: true` num projeto sem seed declarado precisa de uma resposta. Dono: `@planner` com o `vps-server-setup`, junto da lista "Mudanças no contrato". Não bloqueia o PRD.
9. `[testable]` **Duração da troca do proxy** numa atualização do Play Online (AC-pdvb-27). Trocar o contêiner do proxy corta as conexões por um instante. O `@planner` escolhe a forma de troca que deixa esse corte menor e só troca o proxy quando o digest dele muda. O QA mede. Não bloqueia.
