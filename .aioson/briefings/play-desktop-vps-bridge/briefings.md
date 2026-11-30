---
slug: play-desktop-vps-bridge
created_at: 2026-11-28
updated_at: 2026-11-28
source_plans: ["plans/play-desktop-vps-bridge/requirements-from-play-desktop.md", "researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md", "conversational"]
---

# Briefing: o Play desktop governa a VPS da pessoa, e o Play Online passa a rodar tudo em Docker

## Context

**Gatilho.** Em 27 e 28/11/2026 o dono definiu, na feature `vps-server-setup` do Play desktop, uma tela "VPS" com quatro etapas: conectar e instalar, integrar, publicar com poucos cliques e ensinar a Cloudflare. A pessoa compra uma VPS vazia, entrega ao Play o IP, o usuário root e a senha, e o Play instala o AIOSON Play Online, publica os apps do projeto e termina mostrando como apontar o domínio. O lado do Play desktop fixou em 28/11 o contrato desta ponte (SRC-002). O pacote `plans/play-desktop-vps-bridge/` lista o que falta deste lado (SRC-001). Este briefing enquadra o lado do Play Online.

**Decisões do dono que este briefing recebe prontas:**

- o Play desktop fala com a VPS por túnel SSH, e a API do Play Online só é alcançada por ele (SRC-001 §4). O painel web só abre na internet depois de haver domínio com HTTPS, com login pela conta do aioson.com (SRC-001 §9);
- as configurações avançadas ficam no painel do Play Online, e o Play desktop orienta e abre o painel pelo túnel (SRC-001 §9);
- depois de instalar, a chave do Play serve o dia a dia, e a senha root vira uma senha de reserva longa e aleatória (SRC-001 §3);
- os apps entram por um canal novo, "Do Play" (SRC-001 §5);
- o Play desktop lê a situação e publica, e o Play Online nunca chama o Play (SRC-001 §4, SRC-002 §4);
- publicar na VPS é do plano Pro em diante, e quando o plano acaba os sites continuam no ar (SRC-001 §10).

**Decisões confirmadas na sessão de 28/11/2026** (conversa com o dono):

| ID | Decisão |
|---|---|
| D1 | Tudo em Docker: o painel e o core viram imagens prontas, e cada app, cada banco e cada Redis roda num contêiner. O round 1 estendeu a lista de imagens ao Auth e ao portal (F11). |
| D2 | O Docker é o único motor. A instalação manual (`curl \| sudo bash`) também passa a usar Docker e o PM2 sai aos poucos. |
| D3 | O `loja-e-operacao-no-vps` continua como briefing separado. Este fica com o motor Docker, a ponte com o Play desktop, os dados que sobrevivem à atualização, a Cloudflare e a atualização do Play Online. O `loja` fica com a porta da loja, o backup e os avisos, e depois é revisto por causa da troca de motor. |
| D4 | O slug é `play-desktop-vps-bridge`, o mesmo do pacote e do contrato. |

**Decisões do round 1 de refinamento** (review de 28/11/2026, `refinement-feedback.applied-round1.json`):

| Achado | Decisão |
|---|---|
| F3 | As releases moram na organização `aioson` do GitHub: `aioson/play-online` e `aioson/play-online-releases`, com as imagens públicas no GHCR. O contrato não muda nesse ponto. |
| F5 | O Play desktop abre o painel de cada VPS num nome próprio, `{vps}.localhost`, para a sessão de uma VPS não ir para outros servidores locais. |
| F7 | O pacote "Do Play" tem o mesmo formato do pacote do Catálogo, e a VPS constrói a imagem num contêiner de build. |
| F8 | Endereços sob demanda: o painel ganha o subdomínio dele só quando é aberto. O Auth ganha um subdomínio próprio só quando um app pede login embarcado, com o nome escolhido pela pessoa e sem depender do painel estar aberto. O portal só existe se a pessoa escolher um endereço para ele. |
| F9 | Ninguém usa o Play Online em produção ainda. A migração do PM2 para o Docker não se aplica, e uma instalação antiga é refeita do zero. |
| F10 | Os três canais (Catálogo, Repositório e "Do Play") vão para contêiner nesta feature. A instalação manual também protege o servidor e grava a marca do §2 com `installed_by: manual`, e o `/firstrun` só existe nela quando não há código de entrega. |
| F13 | Nenhum trabalho novo sobre o PM2. Fecham-se só as pendências de segurança, que valem nos dois motores, e o resto das features em andamento pausa até o motor Docker existir. |
| F14 | O instalador guarda o próprio andamento fora do `status.json` e grava uma marca de instalação incompleta, que a conferência de VPS limpa do Play aceita. |
| F15 | O "Do Play" só aceita projetos criados no Play (`project_key` `draft:{uuid}`) e não confere direito de app no aioson.com. A regra de direito do Catálogo continua só para o Catálogo. |
| F16 | O seed segue o contrato: só na primeira publicação de cada app. "Antes de entrar em produção" fica como mudança de contrato adiada. |
| F17 | As variáveis de produção de um app "Do Play" ficam no painel. A conferência antes de publicar avisa o que falta, e uma publicação nova nunca apaga o que foi ajustado no painel. |
| F18 | O modo hospedagem fica fora desta feature e continua no motor atual até uma feature própria, como exceção temporária à D2. |
| F19 | A forma de trocar a versão de um app no ar é decidida depois da medição de memória (Pergunta 8). |
| F20 | Três critérios de sucesso, em Identified gaps. |
| F21 | Este lado não tem protótipo próprio (Identified gaps). |

Os achados F1, F2, F4, F6, F11 e F12 eram correções de evidência e estão aplicados nas seções.

**Âncoras aprovadas que estas decisões revertem.** Nenhuma delas foi revogada formalmente, e o `@product` precisa registrar a revisão:

- a refundação de 01/09/2026 fixou dois canais (Option E) e congelou a PaaS e o código Docker (F2) (`.aioson/briefings/play-online-refoundation/briefings.md:65,80`). Com o "Do Play" ela ganha um terceiro canal, e com D1 o código congelado volta a ter função;
- o `bancos-gerenciados`, aprovado em 12/10, decidiu que nenhum banco novo nasce em contêiner (F11) e recusou o Docker para bancos porque nenhuma forma de instalação o trazia (D2 daquele briefing, `.aioson/briefings/bancos-gerenciados/briefings.md:100,254`);
- o `banco-do-app` decidiu "sem container" (Decisão 4, citada no mesmo arquivo, l.59 e 112).

**O que não muda.** O Play Online continua servindo só os apps criados no Play e nunca usa nem instala o Dokploy (SRC-002, abertura e §3 item 4). Continua AGPL e gratuito (SRC-001 §10). A PaaS genérica segue fora.

**O que já existe** (conferido no código em 28/11/2026, com HEAD separado da árvore de trabalho):

- `docker/release/Dockerfile` constrói uma imagem com o painel e o core, e `.github/workflows/release-image.yml` publicaria `ghcr.io/{owner}/play-online:{tag}` a cada tag `v*`. O repositório não tem nenhuma tag, então nenhuma imagem foi publicada. A imagem roda o painel, o core e os apps com PM2 dentro do contêiner, liga o painel em `0.0.0.0` (`docker/release/ecosystem.config.cjs:36`) e não traz o Auth.
- Do código pausado da `dokploy-inspired-paas`, só `apps/core/src/database-services/provisioner.ts` (contêiner e volume com rollback, correção H-01) e `apps/core/src/docker/runtime-checks.ts` fazem trabalho real. O resto é esqueleto:
  - `docker/containers.ts` e `docker/image-prune.ts` têm 4 linhas, só interfaces;
  - `docker/volumes.ts` confere uma pasta local, e não volumes do Docker;
  - `builders/dockerfile.ts` roda `docker build` sobre um Dockerfile que já existe, e `builders/nixpacks.ts` nunca chama o Nixpacks;
  - `docker/client.ts` chama a CLI `docker` por `execFile`, e não o socket do Engine;
  - a fila só roda `docker build` e marca o serviço como `running` (`deploy-queue/queue.ts:103-121`).

  Não há branch nem tag de congelamento.
- `scripts/install.sh`, no HEAD com 1.631 linhas:
  - aceita `--provision-token`, mas não lê `os-release` e não liga firewall nem bloqueio de senha;
  - grava a unit do painel só com `PORT` (`install_panel_systemd`), e o servidor do Next liga em `0.0.0.0`. O painel e o portal respondem em todas as interfaces;
  - clona e constrói o Auth (`github.com/aioson/auth.git`) e o portal;
  - aponta para `github.com/aioson/play-online` e para os releases do Caddy nesse repositório, sem que nenhum deles tenha sido conferido. O `origin` deste repositório está numa conta pessoal;
  - no HEAD, o admin do Caddy escuta em `127.0.0.1:2019`.
- Na árvore de trabalho, sem commit, está a correção de SF-10 do `canal-repositorio`, em andamento:
  - o admin do Caddy num socket Unix com modo `0660` (`scripts/caddy.json.stub:2-3`);
  - o `install.sh` com 1.704 linhas;
  - um broker root por socket Unix com identidade por app (`scripts/app-runtime/broker.cjs`, `/run/aioson/app-runtime.sock`, `apps/core/src/app-runtime/`).
- `apps/panel/app/api/deliveries/route.ts:52-58` responde `503 delivery_channel_not_configured` quando `DELIVERY_WEBHOOK_SECRET` não existe.
- O cookie da sessão do painel em produção é `__Host-`, `Secure` e sem `Domain` (`apps/panel/lib/session.ts:39-49`).

**Uma fonte está errada sobre o estado atual.** O SRC-001 §2 diz que, sem `--domain`, o painel fica só em `127.0.0.1:3003`. O código mostra o contrário, como está acima (F1).

**Fora deste briefing.** Ficam no Play desktop (`C:\dev\aioson-play`, feature `vps-server-setup`):

- a tela "VPS" e o cofre;
- a conexão SSH;
- a conferência de VPS limpa feita no computador;
- o texto que ensina a Cloudflare.

A porta da loja, o backup e os avisos ficam no `loja-e-operacao-no-vps` (D3). O modo hospedagem (`play-online-cloud`) continua no motor atual até uma feature própria (F18).

## Problem

**JTBD da pessoa que compra a VPS:**

> Quando compro uma VPS vazia e entrego ao Play desktop o IP e a senha root, quero que o Play Online se instale sozinho, receba meus apps do Play com o banco, o Redis e os dados de que precisam, e continue no ar e atualizável, para que pôr meu site na internet seja só apontar o domínio na Cloudflare.

Nas palavras do dono, na revisão de 28/11: "o usuário instala o app, adiciona o dominio nele e depois aponta o dominio pelo cloudflare apontando para o IP e voa-la o dominio digitado no navegador vai abrir o site e o app é publicado de forma fácil a partir do play local desktop".

**JTBD do dono do produto:**

> Quando empresas passarem a usar o Play Online para negócios grandes, quero que ele gerencie apps, bancos e Redis como o Dokploy gerencia, só para apps do Play, para que eu não dependa do Dokploy nem de alguém que entenda de servidor.

**Onde isso trava hoje.** Nada no Play Online pode ser conduzido de fora, e cada falta trava uma etapa da tela "VPS":

- **Instalar.** O instalador depende da sessão do terminal e compila o painel no servidor, a partir de um clone público nunca exercitado (`github.com/aioson/play-online`). Não existe release publicada. O painel e o portal escutam em todas as interfaces desde que sobem, sem firewall, e o `/firstrun` fica com quem chegar primeiro (SRC-001 §2; F1).
- **Proteger.** Não há firewall, mudança no SSH, bloqueio de senha nem swap (SRC-001 §3).
- **Integrar.** Não há pareamento nem API alcançável pelo túnel. A única porta de entrega responde 503 e só aceita o canal Repositório (SRC-001 §4).
- **Publicar.** Só existem o Catálogo, que depende da rota X1 no aioson.com, e o Repositório, que só aceita GitHub. O `npm ci` exige `package-lock.json` (SRC-001 §5).
- **Manter os dados.** A atualização troca a pasta inteira do app (`lifecycle/update.ts`), e um app com SQLite perde os dados (SRC-001 §7).
- **Ter o domínio.** O painel ocupa `play.`, o portal ocupa a raiz e o login ocupa `auth.`. A sonda de DNS dá `wrong_ip` com a nuvem laranja da Cloudflare (SRC-001 §8).

O motor atual agrava o risco. No HEAD, apps, core e painel rodam com o mesmo usuário do sistema, e um app consegue ler o `.env` da plataforma (SF-10, SRC-001 §11). A correção em andamento no `canal-repositorio`, um broker root com identidade por app, ainda não está no git.

**Custo de não fazer.** O Play desktop já fixou o contrato e vai construir a tela "VPS" contra um servidor que ainda não existe. Sem o lado daqui, nenhuma das quatro etapas funciona de ponta a ponta, e a primeira atualização de um app com SQLite apaga os dados de um cliente real.

## Proposed solution

**Princípio.** O Play Online implementa o contrato do SRC-002 como ele está, mais as mudanças listadas no Tema 11. O campo `schema` é a porta: mudar um formato muda os dois lados, e as duas features conferem a versão antes de seguir. O Play desktop lê e publica, e o Play Online nunca chama o Play.

**Direção recomendada: opção A de `solution-options.md`, com esforço alto.** O core orquestra o Docker. O Caddy vai para um contêiner e mantém a API de admin. Cada app ganha uma imagem gerada a partir do manifesto e uma rede própria com os seus bancos e o seu Redis. Painel, core, proxy, Auth e portal vêm de imagens prontas. Os três canais rodam nesse motor (F10). Nenhuma opção está aprovada aqui, e o `@product` decide.

Do código congelado, só o provisionador de bancos e as conferências de runtime são aproveitáveis. O resto precisa ser escrito (F2). Por isso a comparação com a opção B fica nos eixos que de fato separam as duas:

- o banco do painel como fonte única de verdade;
- a API de admin do Caddy já integrada;
- nenhum arquivo Compose que possa divergir do banco.

As formas alternativas continuam à vista em `solution-options.md`:

- **B:** um projeto Compose gerado por app, que o core sobe e derruba;
- **C:** Swarm e Traefik, como o Dokploy faz.

**O pacote "Do Play"** tem o mesmo formato do pacote do Catálogo: código com lockfile e manifesto. A VPS constrói a imagem num contêiner de build (F7). O modo de gerar essa imagem (Dockerfile gerado pelo manifesto, Railpack ou Nixpacks) é escolha separada, comparada no mesmo arquivo, e precisa cobrir também os apps do Repositório (F10).

**Ordem sugerida, em fatia vertical.** A primeira fatia leva um app Node com PostgreSQL do "Conectar" ao site no ar:

1. instalar conduzido pelo Play desktop, com proteção do servidor e marca da instalação;
2. `GET /status` e `GET /apps` pelo túnel;
3. `POST /publish` pelo canal "Do Play", com banco, variáveis, migrações e conferência de saúde;
4. domínio com HTTPS e sonda que reconhece a Cloudflare.

Depois entram:

- Redis, SQLite com volume e seed;
- os canais Catálogo e Repositório no motor novo;
- atualização do Play Online com volta à versão anterior;
- "Reconectar" e painel na internet;
- limpeza de imagens.

A fatia vertical prova cedo a parte mais arriscada, a memória de uma VPS de entrada com Docker, em vez de deixá-la para o fim.

**Segurança como requisito, não como etapa:**

- Tudo, menos o proxy em 80 e 443, escuta ou é publicado só em `127.0.0.1`. A instalação é ligada à conta antes de o painel escutar (F1).
- Portas publicadas pelo Docker passam por fora das regras do UFW, como diz a documentação do Docker sobre filtragem de pacotes, então o firewall não é a única barreira.
- O Play desktop abre o painel de cada VPS em `{vps}.localhost`, e a sessão de uma VPS não vai para outros servidores locais (F5).
- Para o Risco 1, o candidato é um broker root estreito por socket Unix, o mesmo padrão de `scripts/app-runtime/broker.cjs`, no lugar de dar o socket do Docker ao core. A escolha fica com o `@planner`.

**Atualizar o Play Online** (F4). O PRD promete o que se vê:

- o andamento da atualização continua legível enquanto o core é trocado;
- a volta restaura as imagens anteriores e a cópia do banco do painel;
- as peças fora dos contêineres (firewall, units do systemd, comando de reconexão) também são atualizadas;
- as imagens de cada versão ficam fixadas por digest no instalador daquela versão.

O mecanismo fica com o `@planner`. O candidato mais simples é rodar o instalador da versão nova em modo de atualização pelo `systemd-run`, como na instalação, gravando a situação num arquivo do servidor que a API lê.

**Trocar a versão de um app no ar.** A forma é decidida depois da medição de memória da Pergunta 8 (F19). As opções são manter a anterior até a nova passar na conferência de saúde ou parar e subir com volta automática.

**As decisões fixadas do projeto continuam como política, e muda só o mecanismo:**

- o limite de 512 MB por app vira limite de memória do contêiner;
- o crash loop de 5 reinícios em 60 s vira política de reinício;
- o `pm2-logrotate` de 7 dias e 100 MB vira rotação do driver de registro do Docker;
- a API de admin do Caddy continua preferida aos fragmentos de Caddyfile;
- os cookies dos apps com `Domain={host-exato}` e a reutilização imediata de porta continuam.

Esta leitura é inferência. O `@product` confirma.

**Outras possibilidades do scout** (`expansion-scout.md`, fora do escopo até aprovação):

- a lista "o que o app precisa" mostra a origem de cada item (Prisma, `.env.example`, `app-config.yaml` ou vínculo no Play) e as variáveis que faltam (F17);
- o `GET /status` usa o `change_7d_mb` para avisar em quantos dias o disco enche;
- a limpeza de imagens nunca toca volumes, e um teste prova isso.

**Promessas da superfície que seguem para o PRD:**

- toda recusa devolve um código do contrato e nunca um texto cru. Os códigos que faltam estão no Tema 11;
- nenhum registro, resposta ou relato carrega os segredos listados no §7;
- o painel segue utilizável em pt-BR e en.

## Themes

### Tema 1: o motor em Docker

Cada app, banco e Redis roda num contêiner, e painel, core, proxy, Auth e portal vêm de imagens (D1, F11). O Docker vira o único motor (D2), o que leva junto a instalação manual e os três canais: Catálogo, Repositório e "Do Play" (F10). Ninguém usa o Play Online em produção ainda, então não há migração do PM2 nem dos bancos do sistema. Uma instalação antiga é refeita do zero (F9). O modo hospedagem fica fora e continua no motor atual até uma feature própria (F18).

A limpeza de imagens antigas faz parte do motor, porque o disco de servidores com Docker enche em poucos meses (SRC-001 §1). `apps/core/src/docker/image-prune.ts` é só uma interface, e a limpeza precisa ser escrita (F2).

### Tema 2: a instalação conduzida pelo Play desktop

O instalador roda desligado da sessão SSH (`systemd-run`, ou `setsid nohup` como alternativa). Ele grava a situação em `/var/lib/aioson-play-install/status.json` com as seis etapas nomeadas do contrato e retoma de uma etapa com `--resume-from`. Também lê e apaga o `secrets.env`, exige o código de entrega e grava a marca `/etc/aioson-play-online/install.json` (SRC-002 §2 e §3).

Como o Play apaga o `status.json` antes de todo lançamento e regrava o `secrets.env` a cada tentativa, o instalador guarda o próprio andamento noutro arquivo. Ele aplica os segredos de novo a cada tentativa, mesmo nas etapas que a retomada pula, e grava uma marca de instalação incompleta, que a conferência de VPS limpa do Play aceita (F14). A instalação é ligada à conta antes de o painel escutar, e nada além do proxy escuta fora do loopback (F1).

Ele baixa imagens prontas em vez de compilar, aceita Ubuntu 22.04, 24.04 e 26.04 e Debian 12 em amd64, e recusa servidor sujo de novo, mesmo depois da conferência do Play. A instalação manual também protege o servidor e grava a marca com `installed_by: manual`. Nela, o `/firstrun` só existe quando não há código de entrega (F10).

**Release.** Cada versão publica o manifesto `play-online-manifest.json` em `github.com/aioson/play-online-releases`, com o instalador e o `sha256` dele, os sistemas, a arquitetura, os mínimos medidos e as listas de pacotes, agentes, serviços, portas, usuários e cron medidas em VPS recém-criadas (SRC-002 §1). As imagens vão para o GHCR, públicas para baixar sem login, a partir de `aioson/play-online` (F3). Hoje o repositório não tem nenhuma tag, e nenhuma imagem foi publicada.

### Tema 3: a proteção do servidor

O firewall libera só 22, 80 e 443. Quem erra a senha muitas vezes é bloqueado, sem travar o próprio Play. As atualizações de segurança ficam automáticas, e uma VPS pequena ganha swap. A chave do Play entra no `authorized_keys` com a marca `aioson-play-desktop:{vps id}`, e a senha root vira a senha de reserva (SRC-001 §3, SRC-002 §3 item 4). O dono preferiu manter a senha forte de reserva a desligar a senha, para que um leigo consiga voltar.

O firewall não basta sozinho. Portas publicadas pelo Docker passam por fora das regras do UFW, e hoje o painel e o portal já escutam em todas as interfaces. Por isso tudo, menos o proxy, fica só no loopback (F1). As pendências de segurança do SRC-001 §11 vêm antes da publicação para leigos (Tema 8).

### Tema 4: a API pelo túnel, o "Reconectar" e a atualização

A API escuta só em `127.0.0.1:3004` com o prefixo `/api/play-desktop/v1`, e o painel em `127.0.0.1:3003`. Toda chamada leva `Authorization: Bearer {PLAY_API_CREDENTIAL}`, e os erros vêm como `{code, detail}`. São doze rotas: situação, apps, ações, registro, remoção com cópia do banco, dados, atualização, operações, painel na internet, conferência antes de publicar, publicação e domínio (SRC-002 §4).

O "Reconectar" troca chave, credencial e senha de reserva sem reinstalar nem parar app, e recusa uma VPS de outra conta (SRC-002 §5). O contrato chama o comando de `aioson-play-online reconnect`, e hoje a CLI se chama `play-online` (`apps/core/package.json:11`).

Atualizar o Play Online mantém os apps no ar e volta à versão anterior se falhar. Como a API mora no contêiner que a atualização troca, o andamento precisa continuar legível durante a troca, e as imagens de cada versão ficam fixadas por digest (F4, Proposed solution).

### Tema 5: o canal "Do Play" e o que o app precisa

O Play desktop envia um pacote no mesmo formato do Catálogo, com o código, o lockfile e o manifesto (`POST /publish`, multipart `meta` e `artifact`; F7). O Play Online constrói a imagem num contêiner de build e instala com a sequência de sempre: banco, Redis, variáveis, migrações e conferência de saúde. A mesma `project_key` na mesma VPS é versão nova do mesmo app. O canal só aceita projetos criados no Play e não confere direito de app no aioson.com (F15). A imagem trata npm, pnpm e yarn.

O seed roda só quando o Play pede, e só na primeira publicação daquele app, como o contrato fixa (F16). As variáveis de produção, como chaves de pagamento ou de e-mail, ficam no painel. A conferência antes de publicar avisa quais variáveis do `.env.example` faltam, o Play abre o painel pelo túnel, e uma publicação nova nunca apaga o que foi ajustado no painel (F17).

A detecção passa a aceitar o que o Play sabe do projeto (bancos e Redis vinculados, `database.supported_drivers` do `app-config.yaml`). Ela devolve a lista do que o app precisa antes de publicar (`GET /publish/precheck`). A forma de cada item dessa lista ainda não está definida (Pergunta 2).

### Tema 6: os dados sobrevivem

O app declara onde ficam os dados (por exemplo, `data/`). Com Docker, isso é um volume, e o SQLite funciona na VPS como no computador (SRC-001 §7). `GET /data` lista bancos, Redis e pastas de dados com o app de cada um. Remover um app faz uma cópia do banco antes de apagar (SRC-002 §4). Pela fronteira D3, este tema é a fonte da persistência. O Tema 2 do `loja-e-operacao-no-vps` passa a apontar para cá, e o backup agendado continua lá.

### Tema 7: domínio, HTTPS, Cloudflare e o painel na internet

A raiz e os subdomínios ficam para os sites da pessoa. O fluxo que o dono pediu é este:

1. a pessoa instala o app;
2. põe nele um domínio ou um subdomínio, pelo Play desktop (`PUT /apps/{id}/domain`) ou pela tela de domínios do painel, que já existe (`apps/panel/app/(panel)/domains/`);
3. aponta o registro para o IP da VPS na Cloudflare;
4. o endereço abre o site.

A sonda de DNS aceita os IPs da Cloudflare quando o proxy está ligado. A receita é nuvem cinza até o certificado sair, depois laranja com "Full (strict)", nunca "Flexible" (SRC-001 §8).

**Endereços da plataforma, sob demanda** (F8):

- o painel ganha um subdomínio próprio só quando a pessoa o abre na internet, depois de haver HTTPS, com login pela conta do aioson.com;
- o Auth embarcado ganha um subdomínio só quando um app pede login embarcado, com o nome escolhido pela pessoa, e fica no ar mesmo com o painel fechado;
- o portal só existe se a pessoa escolher um endereço para ele.

Pelo túnel, o painel abre mesmo sem domínio, num nome próprio por VPS, `{vps}.localhost` (F5). Criar o registro pela API da Cloudflare e o endereço provisório ficam para depois.

### Tema 8: segurança antes de abrir para leigos e prova em VPS real

Três pendências vêm antes da publicação para leigos (SRC-001 §11):

- SF-10: o app lê o `.env` da plataforma, e o admin do Caddy aceita chamadas sem senha. A correção para o PM2 está em andamento e sem commit. Com Docker, o isolamento por contêiner ajuda, mas precisa ser provado;
- A1: conferir o fechamento no QA do `auth-servico-embarcado`. O defeito era a chamada do painel aos vínculos sair sem o Bearer do dono e falhar em silêncio (`.aioson/context/remediation-play-online-vps.md:249-262`), e o commit `760a35e` (06/09) refez os vínculos com o Bearer e as origens;
- o segredo do webhook do `project-deploy-channel` nunca é gerado.

Até o motor Docker existir, só essas pendências avançam nas features em andamento (F13).

A prova é numa VPS Plain OS real, na Hostinger ou noutro provedor com root e senha. Ela mede os pacotes de fábrica, as portas, o firewall do provedor e a versão padrão do Ubuntu. A bancada `docker/dev-vps` serve para o caso ideal, mas está parada desde a queda do Docker local (OBS-3e4d1b). A VPS grátis da Oracle não serve para a primeira entrega: o acesso é por chave com o usuário `opc`, sem senha root, e a máquina Ampere A1 é ARM (SRC-001 §12).

### Tema 9: plano e continuidade

A conferência do plano Pro fica no Play desktop. O Play Online não derruba nada por causa do plano. Quando o teste ou a assinatura acaba, os sites continuam no ar e o painel continua funcionando (SRC-001 §10). A `RULE-lpw-09`, de `licenca-por-workspace`, continua valendo para o Catálogo: o direito a um app do Catálogo é conferido na instalação e na atualização, e app instalado continua servindo. O "Do Play" não passa por essa conferência porque só aceita projetos criados no Play (F15). Cabe ao Play desktop impedir que um app pago do Catálogo vire projeto publicável.

### Tema 10: o que não trazer

Fica de fora:

- qualquer componente do Dokploy, Swarm e terminal web;
- vários servidores por painel, Compose e templates genéricos;
- API pública;
- a volta do que for feito no painel para o Play desktop na primeira entrega (SRC-001 §4);
- o modo hospedagem, nesta feature (F18).

Ficam para depois arm64, o registro DNS pela API da Cloudflare e o endereço provisório. O `sslip.io` e o `nip.io` não estão na Public Suffix List e dividem 50 certificados por semana (SRC-001 §8).

### Tema 11: mudanças no contrato a levar ao `vps-server-setup`

Lista única, para ir ao Play desktop antes de ele construir a publicação (F6). Cada item muda o `schema` dos dois lados, a não ser quando marcado "sem mudança".

1. **Formato do `artifact`:** o mesmo pacote do Catálogo (F7).
2. **Forma dos itens de `needs`:** em aberto (Pergunta 2). Inclui as variáveis que faltam (F17).
3. **Variáveis do app:** ficam no painel, sem campo novo no `meta` (F17).
4. **Seed:** sem mudança, só na primeira publicação (F16). "Antes de entrar em produção" fica adiado.
5. **Códigos de erro novos no §6:**
   - seed recusado depois da primeira publicação;
   - DNS errado ou host inválido;
   - conflito de nome do app;
   - disco ou memória insuficientes na hora de publicar;
   - necessidade que a VPS não atende.
6. **Instalação incompleta:** marca aceita pela conferência de VPS limpa, e andamento do instalador fora do `status.json` (F14).
7. **Desinstalação:** no motor Docker. O `scripts/uninstall.sh` atual é do mundo PM2 (F14).
8. **Imagens fixadas por digest** no instalador de cada versão (F4).
9. **Painel pelo túnel** em `{vps}.localhost`, um nome por VPS (F5).
10. **Métricas de 7 dias:** o que significam `change_7d_mb`, `avg_7d_mb` e `update.version`, e de onde vêm (F6).
11. **Instalação manual:** marca do §2 com `installed_by: manual` (F10).
12. **Comando de reconexão:** o nome do contrato é `aioson-play-online reconnect`, e a CLI daqui se chama `play-online`.
13. **Endereço do Auth sob demanda:** o contrato não tem rota para ele. Fica no painel até o Play desktop pedir uma (F8).

## Risks

1. **[Segurança] O core com o socket do Docker equivale a root.** Quem controlar o core controla a VPS, e uma injeção de comando vira root. O Dokploy publicou 60 avisos de segurança entre 07/2025 e 07/2026, muitos de injeção de comando em funções de deploy, backup e registry (`researchs/dokploy-estado-2026-11/summary.md`). Montar comandos por texto a partir do manifesto ou do pacote repete esse padrão, e o `docker/client.ts` atual chama a CLI por `execFile`. O candidato de mitigação é um broker root estreito por socket Unix, o padrão de `scripts/app-runtime/broker.cjs`.
2. **[Segurança] Escutar fora do loopback deixa a VPS aberta, com ou sem firewall.** Hoje o painel e o portal já escutam em todas as interfaces, e a instalação deixa o `/firstrun` aberto antes do firewall e antes de a instalação ser ligada à conta (F1). Portas publicadas pelo Docker passam por fora das regras do UFW. É uma restrição conhecida: tudo, menos o proxy, fica no loopback, e a varredura externa da Pergunta 10 prova.
3. **[Segurança] Abrir para leigos antes de fechar SF-10, o segredo do webhook e o fechamento do A1.** O SRC-001 §11 põe as três antes da publicação para leigos. Com muitos apps chegando pelo "Do Play", um app que alcança o socket do Docker, a API do core ou o admin do Caddy alcança a VPS inteira.
4. **[Viabilidade] Reverter três decisões aprovadas com features em andamento.** `bancos-gerenciados`, `canal-repositorio`, `play-vivo` e `play-online-refoundation` estão `in_progress` em `.aioson/context/features.md` e supõem PM2 e bancos do sistema. O `canal-repositorio` está construindo, sem commit, um isolamento para o PM2 que a D2 aposenta. A decisão F13 limita o estrago: só a segurança avança até o motor Docker existir. O `canal-repositorio` também está com o QA reprovado em SF-10.
5. **[Viabilidade] Memória de uma VPS de entrada.** Num servidor de 2 GB rodam Docker, painel, core, proxy, Auth, o banco do painel, o app, o banco do app e, durante a publicação, a construção da imagem, que fica na VPS (F7). O contrato traz 1.900 MB e 15.000 MB como exemplo, sem medição. Uma construção que estoura a memória derruba os sites que já estavam no ar.
6. **[Viabilidade] Contrato fixado antes do PRD daqui.** O Tema 11 lista treze mudanças. Cada uma muda o `schema`, e as duas features precisam andar juntas. O caminho mais seguro é levar a lista ao `vps-server-setup` antes de ele construir a publicação.
7. **[Dados] Voltar à versão anterior com o banco do painel já migrado.** As migrações do Prisma só andam para a frente. Uma atualização que migra e depois falha só volta com uma cópia do banco do painel feita antes.
8. **[Dados] Limpeza que apaga dados.** Limpar imagens e caches perto de volumes pode remover o SQLite ou o banco de um app (`docker system prune --volumes`). A limpeza precisa de uma regra que nunca toque volumes, provada por teste.
9. **[Operação] Instalação deixada pela metade.** Uma instalação que falha depois de instalar o Docker deixa uma VPS com `docker-ce`, que a lista de permissão do SRC-002 §1 recusa como suja. A decisão F14 responde com a marca de instalação incompleta, que é uma mudança de contrato e precisa chegar ao Play desktop (Tema 11, item 6).
10. **[Valor] Nada disso foi exercitado numa VPS real.** O clone público do instalador nunca rodou, o repositório não tem tag, os repositórios `aioson/*` que o instalador usa não foram conferidos, a bancada está parada e as listas de pacotes de fábrica do manifesto ainda não foram medidas.
11. **[Usabilidade] O painel crescer até parecer o Dokploy.** As configurações avançadas e as variáveis de produção vão para o painel, e o público final é leigo. Cada tela nova compete com a simplicidade que motivou a tela "VPS". O mesmo risco está no `loja-e-operacao-no-vps`, item 8.
12. **[Viabilidade] A imagem do Auth depende de outro repositório.** O Auth vem de `github.com/aioson/auth.git`, e a imagem dele precisa de uma pipeline própria lá (F11). O registro operacional do projeto anota que a árvore de trabalho desse repositório se perdeu em 24/10/2026.
13. **Custo de não fazer:** o Play desktop entrega uma tela "VPS" sem servidor do outro lado, e o primeiro app com SQLite publicado perde os dados na primeira atualização.

## Identified gaps

- **Motor.** Hoje os apps rodam com PM2, o proxy é o Caddy e os bancos são instalados no sistema por `scripts/db-helper/aioson-db-helper.sh`. O desejado é tudo em contêiner, nos três canais, com limites e reinício. Falta quase tudo: o orquestrador, a rede por app, os volumes, a limpeza de imagens e a tradução das políticas fixadas para o Docker. Do código congelado, só o provisionador de bancos e as conferências de runtime servem (F2).
- **Imagem do app.** Hoje não há construção. O desejado é gerar a imagem de um app sem Dockerfile, com npm, pnpm ou yarn, para pacotes do Catálogo, do "Do Play" e do Repositório. A construção roda na VPS, num contêiner de build (F7). Falta escolher a estratégia (`solution-options.md`).
- **Instalador.** Hoje é interativo, compila no servidor, só funciona em amd64 e deixa o painel em todas as interfaces. O desejado é rodar desligado, gravar a situação, retomar de uma etapa, baixar imagens, recusar servidor sujo, exigir o código de entrega e só abrir o painel no loopback depois de ligado à conta. Falta:
  - o modo `--driven-by-play`, o `status.json`, o `--resume-from` e o andamento próprio fora do `status.json`;
  - a marca de instalação incompleta e a reaplicação dos segredos;
  - a conferência de `os-release` e a de servidor limpo;
  - a marca `installed_by: manual` na instalação manual.
- **Release.** Hoje não há nenhuma tag, e nenhuma imagem foi publicada. O desejado é que cada versão publique, na organização `aioson`, o manifesto com o instalador e o `sha256`, imagens públicas no GHCR e digests fixados. Faltam os repositórios `aioson/play-online` e `aioson/play-online-releases`, o manifesto, as listas medidas, as imagens do Auth e do portal e a conferência de que a imagem baixa sem login (F3, F11).
- **Proteção.** Hoje não há nenhuma. Faltam firewall, bloqueio de senha, atualizações automáticas, swap, chave do Play e senha de reserva, com tudo menos o proxy no loopback.
- **Ponte.** Hoje não há pareamento, e a entrega responde 503. Faltam a API do SRC-002 §4 no loopback, a credencial e o comando de reconexão.
- **Canal "Do Play".** Hoje existem só Catálogo e Repositório. Falta receber o pacote, construir, instalar, rodar o seed na primeira publicação e devolver a operação.
- **Detecção.** Hoje lê só o Prisma, o `.env.example` e as variáveis de Redis, e só MySQL/MariaDB e PostgreSQL. Falta aceitar o que o Play sabe do projeto e devolver o `needs`, com as variáveis que faltam.
- **Dados persistentes.** Hoje só o `.env` sobrevive à atualização. Falta o volume declarado pelo app e o SQLite tratado como dado.
- **Domínio.** Hoje a raiz e os subdomínios `play.`, `auth.` e `*.` são da plataforma, e a sonda não conhece a Cloudflare. Falta liberar a raiz para os sites, a sonda com os IPs da Cloudflare e os endereços da plataforma sob demanda (F8).
- **Atualizar o Play Online.** Hoje não há atualização sem reinstalar. Falta quem conduza a troca do core, a cópia do banco do painel antes de migrar, a volta à versão anterior e as peças do servidor atualizadas junto (F4).
- **Métricas.** Hoje o core não guarda histórico de disco e memória. Falta a coleta para `change_7d_mb` e `avg_7d_mb` e a busca do manifesto da versão pelo próprio Play Online, para o `update.version` (F6).
- **Sessão pelo túnel.** Hoje o cookie é `__Host-` e `Secure`, e cookies não se separam por porta. Falta o painel de cada VPS em `{vps}.localhost`, com a prova no webview real do Play (F5).
- **Autoridade visual.** Resolvida. `.aioson/context/identity.md` e as peles do painel governam as telas daqui. A superfície visível deste lado são mudanças em telas que já existem: a origem "Do Play" na lista e no detalhe do app, o painel fechado até haver domínio e o primeiro acesso sem `/firstrun`. A tela "VPS" é do Play desktop, e o protótipo dela está aprovado no `vps-server-setup`. Decisão F21 do round 1:

prototype: not_applicable

- **Critério de sucesso** (F20). A ponte está pronta quando:
  - numa VPS de entrada, o tempo do "Conectar" até o site abrir pelo domínio fica dentro do TTP de 30 minutos já fixado no projeto;
  - um app com SQLite é publicado e atualizado três vezes, e os dados continuam lá;
  - uma varredura de portas de fora da VPS encontra só 22, 80 e 443 abertas, com apps, bancos e painel rodando.

## Sources

Fontes escolhidas pelo dono em 28/11/2026: o pedido em `plans/` (SRC-001) e o contrato do Play desktop (SRC-002). O pedido do dono no mesmo pacote (SRC-003) ficou fora dessa escolha. As decisões que ele pedia para confirmar foram confirmadas na conversa desta sessão (D1 a D3).

Artefatos e código consultados nesta sessão, como evidência do estado atual e não como fonte de promessa:

- `.aioson/briefings/play-online-refoundation/briefings.md` (Option E, F2)
- `.aioson/briefings/bancos-gerenciados/briefings.md` (F11, D2 e Decisão 4 do `banco-do-app`)
- `.aioson/briefings/loja-e-operacao-no-vps/briefings.md` (temas, riscos e lacunas que se sobrepõem)
- `.aioson/context/prd-play-online-refoundation.md` (CAP-refound-managed-db)
- `.aioson/context/done/licenca-por-workspace/prd-licenca-por-workspace.md` (`RULE-lpw-09`)
- `.aioson/context/features.md` (situação das features)
- `docker/release/Dockerfile`, `docker/release/ecosystem.config.cjs`, `.github/workflows/release-image.yml`, `scripts/install.sh` (HEAD e árvore de trabalho), `scripts/caddy.json.stub`, `scripts/app-runtime/broker.cjs`
- `apps/panel/app/api/deliveries/route.ts`, `apps/panel/lib/session.ts`, `apps/panel/lib/auth-actions.ts`, `apps/core/src/docker/`, `apps/core/src/builders/`, `apps/core/src/database-services/provisioner.ts`, `apps/core/src/app-database/app-database-service.ts`, `apps/core/package.json`
- `.aioson/context/remediation-play-online-vps.md` (A1) e `.aioson/context/prd-auth-servico-embarcado.md` (Auth em `auth.dominio.com`, SSO entre domínios)
- `C:/dev/aioson-play/src-tauri/src/vps/install.rs` e `install_run.rs`, lidos pela auditoria independente do round 1: o Play apaga o `status.json` e regrava o `secrets.env` a cada tentativa

Round 1 de refinamento (28/11/2026): o dono aceitou os 21 achados de `refinement-findings.json` e escolheu uma opção em cada decisão. As escolhas estão no Context, e as notas dele sobre o fluxo do domínio estão na PROM-39.

Pesquisa em cache consultada: `researchs/dokploy-estado-2026-11/summary.md` (licença e avisos de segurança do Dokploy, 03/11/2026) e `researchs/dokploy/docs/01-dokploy-complete-analysis.md` (Railpack como sucessor do Nixpacks, 03/06/2026). Nenhuma busca web nova foi feita nesta sessão.

### Source Inventory

| Source | Path | Type | Role | Fingerprint | Usage | Purpose |
|---|---|---|---|---|---|---|
| SRC-001 | plans/play-desktop-vps-bridge/requirements-from-play-desktop.md | documentation | intent | sha256:6ce675d4acbdbd739f57a4d9f868c17282f9c9e1f931a2d56addc6a29d48b534 | consulted | O que o Play Online precisa implementar, item a item, com o estado atual e a etapa do Play desktop que depende de cada um |
| SRC-002 | researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md | documentation | contract | sha256:a048a571534f5cc9b8d95932e9d37269ff9235478c37768fd8143964ef333b97 | consulted | Contrato fixado pelo Play desktop: manifesto, marca, segredos, instalador, API pelo túnel, reconexão, códigos de erro e o que nunca aparece em registro. Cópia byte a byte do original em `C:/dev/aioson-play/.aioson/docs/integrations/play-online-vps-contract.md` (commit `e66bdb97` do `aioson-play`), guardada em `researchs/` porque o `verify:artifact` só aceita fontes em `plans/` ou `researchs/`. O fingerprint vale para os dois arquivos e foi calculado com `sha256sum`, porque o `briefing:sources` não inventaria `researchs/`. O original manda |
| SRC-003 | plans/play-desktop-vps-bridge/owner-request-2026-11-28.md | documentation | auxiliary | sha256:e868da686d5a6a21fd162650df9f7cc4614e3fe9c862b1800b9f191cc47dcb48 | metadata_only | Fora das fontes escolhidas pelo dono em 28/11. Não sustenta promessa; as decisões que ele pedia para confirmar viraram D1 a D3 na conversa |

### Source Promise Map

| PROM | Source | Locator | Approved intent | State |
|---|---|---|---|---|
| PROM-01 | SRC-001, SRC-002 | SRC-001 §0; SRC-002 abertura | O Play Online implementa o contrato do Play desktop; mudar um formato muda os dois lados, e as duas features conferem o `schema` antes de seguir | required |
| PROM-02 | SRC-001 + conversa com o dono, sessão 2026-11-28 (D1, F11 do round 1) | SRC-001 §1 | Cada app roda num contêiner, e também os bancos e o Redis de que ele precisa; o painel, o core, o Auth e o portal viram imagens prontas | required |
| PROM-03 | conversa com o dono, sessão 2026-11-28 (D2) | Context, tabela de decisões | O Docker é o único motor: a instalação manual também passa a usar Docker e o PM2 sai aos poucos | required |
| PROM-04 | SRC-002 | abertura; §3 item 4 | O Play Online nunca usa nem instala componente do Dokploy e serve só o Play e os apps criados no Play | required |
| PROM-05 | SRC-001 | §1 Falta | Gerar a imagem de um app do Play que não tem Dockerfile | required |
| PROM-06 | SRC-001 | §1 Falta | Limpar imagens antigas para o disco não encher | required |
| PROM-07 | SRC-001, SRC-002 | SRC-001 §2 "Ser conduzido de fora"; SRC-002 §3 itens 3, 5 e 7 | O instalador roda desligado da conexão SSH, grava a situação e as etapas com nomes legíveis num arquivo que o Play lê, não para se a conexão cair e retoma de onde parou | required |
| PROM-08 | SRC-001 | §2 "Imagens prontas" | Imagens prontas em vez de compilar no servidor, para painel, core, proxy, Auth e portal | required |
| PROM-09 | SRC-001, SRC-002 | SRC-001 §2 "Ubuntu 26.04" e "Arquitetura"; SRC-002 §1 `systems` | Ubuntu 22.04, 24.04 e 26.04 e Debian 12, em amd64 | required |
| PROM-10 | SRC-001 | §2 "Recusar servidor sujo" | O instalador também recusa servidor sujo, depois da conferência do Play | required |
| PROM-11 | SRC-001, SRC-002 | SRC-001 §2 "Exigir o código de entrega"; SRC-002 §3 item 4 | Instalado pelo Play, o painel exige o código de entrega e não deixa `/firstrun` aberto | required |
| PROM-12 | SRC-001 | §2 "Medir a memória e o disco mínimos" | Medir a memória e o disco mínimos numa VPS de entrada com Docker | required |
| PROM-13 | SRC-001, SRC-002 | SRC-001 §3; SRC-002 §3 item 4 | Firewall só com 22, 80 e 443 sem furo de contêiner, bloqueio de quem erra a senha sem travar o Play, atualizações de segurança automáticas, swap em VPS pequena, chave do Play e senha de reserva no lugar da senha root | required |
| PROM-14 | SRC-002 | §2 | A marca `/etc/aioson-play-online/install.json` (root, `0600`, `schema: 1`, sem segredo) é gravada ao terminar a instalação | required |
| PROM-15 | SRC-002 | §3 itens 2 e 4 | O instalador lê os segredos, aplica e apaga o `secrets.env` assim que não precisa mais dele | required |
| PROM-16 | SRC-001, SRC-002 | SRC-001 §4; SRC-002 §4 | Uma API só no loopback, alcançada pelo túnel e autenticada pela credencial do Play, dá a situação da VPS e dos apps, reinicia, para e inicia, mostra o registro e devolve erros `{code, detail}` | required |
| PROM-17 | SRC-002 | §4 `DELETE /apps/{id}` | Remover um app da VPS faz uma cópia do banco antes de apagar e devolve onde ela ficou | required |
| PROM-18 | SRC-001, SRC-002 | SRC-001 §4; SRC-002 §4 `POST /update` e `GET /operations/{id}` | Atualizar o Play Online mantém os apps no ar e volta à versão anterior se falhar | required |
| PROM-19 | SRC-001, SRC-002 | SRC-001 §4 "Reconectar"; SRC-002 §5 | "Reconectar" confere a conta do aioson.com, aceita uma chave nova do Play e troca a credencial e a senha de reserva sem reinstalar nada nem parar app | required |
| PROM-20 | SRC-001, SRC-002 | SRC-001 §5; SRC-002 §4 `POST /publish` | O canal "Do Play" recebe o pacote do Play desktop com o manifesto e instala com banco, Redis, variáveis, migrações e conferência de saúde; a mesma `project_key` é versão nova do mesmo app | required |
| PROM-21 | SRC-001, SRC-002 | SRC-001 §5 "seed"; SRC-002 §4 nota da `project_key` | O comando de dados iniciais declarado pelo app roda só quando o Play pede, e só na primeira publicação daquele app, como o contrato fixa; "antes de entrar em produção" fica como mudança de contrato adiada (F16) | required |
| PROM-22 | SRC-001 | §5 "npm ci" | A imagem do app trata npm, pnpm e yarn | required |
| PROM-23 | SRC-001, SRC-002 | SRC-001 §6; SRC-002 §4 `GET /publish/precheck` | A detecção aceita os bancos e o Redis vinculados no Play e o `database.supported_drivers`, e devolve "o que o app precisa" antes de publicar | required |
| PROM-24 | SRC-001 | §7 | Os dados do app ficam num volume que sobrevive à atualização, e o SQLite funciona na VPS como no computador | required |
| PROM-25 | SRC-001 | §8 Falta | A raiz e os subdomínios são dos sites da pessoa; a plataforma só usa um subdomínio próprio quando a pessoa abre o painel na internet | required |
| PROM-26 | SRC-001 | §8 Falta | A sonda de DNS aceita os IPs da Cloudflare com o proxy ligado, para a receita nuvem cinza até o certificado e depois laranja com "Full (strict)" | required |
| PROM-27 | SRC-001 | §8 "Fica para depois" | Criar o registro pela API da Cloudflare e o endereço provisório | deferred |
| PROM-28 | SRC-001, SRC-002 | SRC-001 §9; SRC-002 §4 `/panel/internet` | O painel fica fechado na internet até haver domínio com HTTPS, abrir é escolha da pessoa com login pela conta do aioson.com, e pelo túnel ele abre mesmo sem domínio | required |
| PROM-29 | SRC-001 | §10 | O Play Online não derruba nada por causa do plano; os sites e o painel continuam quando o teste ou a assinatura acaba; o Play Online continua AGPL e gratuito | required |
| PROM-30 | SRC-001 | §11 | SF-10 e o segredo do webhook são resolvidos, e o fechamento do A1 é conferido no QA do `auth-servico-embarcado`, antes da publicação para leigos; o isolamento por contêiner é provado | required |
| PROM-31 | SRC-002 | §6 e §7 | Os códigos de erro são os do §6, e nenhum registro, resposta da API ou relato carrega os segredos do §7 | required |
| PROM-32 | SRC-001 | §12 | A prova é numa VPS Plain OS real com root e senha; a VPS grátis da Oracle não serve para a primeira entrega | required |
| PROM-33 | SRC-001 | §4 "Direção" | O que é feito no painel web voltar para o Play desktop | deferred |
| PROM-34 | SRC-001 | §2 "Arquitetura" | arm64 | deferred |
| PROM-35 | conversa com o dono, sessão 2026-11-28 (D3) | Context, tabela de decisões | O `loja-e-operacao-no-vps` continua separado, com a fronteira: este fica com motor, ponte, dados persistentes, Cloudflare e atualização; o `loja` fica com a porta da loja, backup e avisos | required |
| PROM-36 | SRC-002 | §1 | Cada versão publica o manifesto `play-online-manifest.json` no endereço fixo, com o instalador e o `sha256` dele, os sistemas, a arquitetura, os mínimos de memória e disco e as listas medidas de pacotes, agentes, serviços, portas, usuários e cron; sem cópia boa, o Play não começa nada | required |
| PROM-37 | SRC-002 | §4 `GET /data` | A API lista bancos, Redis, SQLite e pastas de dados com o app de cada um | required |
| PROM-38 | SRC-002 | §4 `PUT /apps/{id}/domain` | A API põe o endereço do site de um app e devolve se já há certificado | required |
| PROM-39 | conversa com o dono, review round 1 de 2026-11-28 (nota na F18) | Problem; Tema 7 | "o usuário instala o app, adiciona o dominio nele e depois aponta o dominio pelo cloudflare apontando para o IP e voa-la o dominio digitado no navegador vai abrir o site": o domínio ou subdomínio é posto no app pelo Play desktop ou pelo painel | required |

## Open questions

1. `[decision-required]` ✔ **Resolvida (round 1, F7).** O pacote "Do Play" tem o mesmo formato do pacote do Catálogo, e a VPS constrói a imagem num contêiner de build. Vai ao `vps-server-setup` pelo Tema 11, item 1.
2. `[decision-required]` **Forma de `needs` no `GET /publish/precheck`.** O contrato devolve `needs: [...]` sem dizer o que cada item traz, e agora a lista também precisa avisar as variáveis que faltam (F17). Dono: `@product`, junto com a feature do Play desktop (Tema 11, item 2).
3. `[decision-required]` ✔ **Resolvida (round 1, F8).** Endereços sob demanda: o painel só quando aberto, o Auth só quando um app pede login embarcado e no ar mesmo com o painel fechado, e o portal só se a pessoa escolher um endereço.
4. `[decision-required]` ✔ **Resolvida (round 1, F18).** O modo hospedagem fica fora desta feature e continua no motor atual, como exceção temporária à D2.
5. `[research-able]` ✔ **Resolvida (round 1, F9).** Ninguém usa o Play Online em produção. A migração não se aplica, e uma instalação antiga é refeita do zero.
6. `[decision-required]` **O que aproveitar da `dokploy-inspired-paas` e como registrar a revisão das âncoras.** Só `database-services/provisioner.ts` e `docker/runtime-checks.ts` fazem trabalho real, e o resto é esqueleto (F2). A F2 da refundação pedia uma tag de congelamento que nunca foi criada. Falta registrar formalmente a revisão da refundação (F2, Option E), do `bancos-gerenciados` (F11, D2) e do `banco-do-app` (Decisão 4). Dono: `@product`.
7. `[decision-required]` **Forma do motor e estratégia de imagem:** opção A, B ou C, e Dockerfile gerado pelo manifesto, Railpack ou Nixpacks (`solution-options.md`). A recomendação continua A com I1, mas com esforço alto, e a I1 precisa cobrir também os apps do Repositório (F2, F10). É escolha técnica, e o dono não precisa saber qual é. Dono: `@product` com `@planner`.
8. `[testable]` **Memória e disco mínimos** numa VPS de entrada com Docker, painel, core, proxy, Auth, banco do painel e um app com banco, com e sem construção de imagem. O resultado vira o `min_memory_mb` e o `min_disk_free_mb` do manifesto e decide a Pergunta 13.
9. `[research-able]` ✔ **Resolvida (round 1, F3).** As releases moram na organização `aioson` (`aioson/play-online` e `aioson/play-online-releases`), com as imagens públicas no GHCR. Fica a prova de que a imagem baixa sem login numa VPS limpa (Pergunta 21).
10. `[testable]` **Isolamento provado.** Falta provar que:
    - o contêiner de um app não lê o `.env` da plataforma;
    - ele não alcança o socket do Docker, a API `127.0.0.1:3004` nem o admin do Caddy;
    - uma varredura de fora encontra só 22, 80 e 443 abertas, que é a restrição da F1.
11. `[decision-required]` ✔ **Resolvida (round 1, F17).** As variáveis de produção ficam no painel. A conferência antes de publicar avisa o que falta, e uma publicação nova nunca apaga o que foi ajustado no painel.
12. `[decision-required]` ✔ **Resolvida (round 1, F16).** O seed segue o contrato, só na primeira publicação (SRC-002 §4), e não a leitura mais larga do SRC-001 §5. "Antes de entrar em produção" fica como mudança de contrato adiada.
13. `[decision-required]` ✔ **Adiada (round 1, F19).** A forma de trocar a versão de um app no ar é decidida depois da medição da Pergunta 8.
14. `[decision-required]` ✔ **Resolvida (round 1, F14).** Uma marca de instalação incompleta, aceita pela conferência de VPS limpa, e o andamento do instalador fora do `status.json`. A desinstalação no motor Docker entra no Tema 11, item 7.
15. `[research-able]` **Renovação do certificado com a nuvem laranja.** O certificado sai por HTTP-01 com a nuvem cinza. Falta conferir se ele renova depois que a nuvem fica laranja com "Full (strict)", e o que acontece com "Always Use HTTPS" ligado.
16. `[testable]` **Atualização do Play Online com volta.** Atualizar uma versão que migra o banco do painel e forçar a falha. Painel e apps têm de voltar à versão anterior com os dados intactos, e o andamento precisa continuar legível durante a troca (F4, Risco 7).
17. `[decision-required]` ✔ **Resolvida (round 1, F13).** Nenhum trabalho novo sobre o PM2. Só as pendências de segurança avançam nas features em andamento até o motor Docker existir.
18. `[testable]` **Painel pelo túnel em `{vps}.localhost`** (decisão F5). Falta provar no webview real do Play que a sessão `__Host-` funciona em `http://{vps}.localhost:{porta}`, que ela não vai para outros servidores locais e que dois túneis de VPS não se sobrescrevem.
19. `[out-of-scope]` arm64, registro DNS pela API da Cloudflare, endereço provisório (`sslip.io`, `nip.io`), a VPS grátis da Oracle e a volta do painel web para o Play desktop. Ficam para depois por decisão registrada no SRC-001 §2, §4, §8 e §12.
20. `[out-of-scope]` A porta da loja, o backup agendado e os avisos fora do painel, que ficam no `loja-e-operacao-no-vps` (D3). O modo hospedagem, que fica para uma feature própria (F18).
21. `[testable]` **Imagem pública no GHCR.** Um pacote novo no GHCR costuma nascer privado. Falta provar que uma VPS limpa baixa as imagens do Play Online sem login (F3).
22. `[research-able]` **Repositório e pipeline do Auth.** O registro operacional anota que a árvore de trabalho de `aioson/auth` se perdeu em 24/10/2026. Falta conferir o estado dele e onde a imagem do Auth vai ser construída (F11, Risco 12).

## Additional files

- `.aioson/briefings/play-desktop-vps-bridge/solution-options.md`: três formas do motor em Docker e as estratégias de imagem, comparadas.
- `.aioson/briefings/play-desktop-vps-bridge/expansion-scout.md`: objetos operacionais, superfícies de gestão e possibilidades em balde.
