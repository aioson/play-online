# VPS simulado

Sobe um Ubuntu 22.04 com systemd de verdade e roda nele o `scripts/install.sh`
de produção, sem patch. Serve para exercitar o caminho que um cliente percorre
— instalador, units systemd, Caddy, PM2, MariaDB — e para produzir as
evidências live que a camada PaaS ainda não tem (harness C2–C15).

## Pré-requisitos

- Docker Desktop com integração WSL2 ligada
- O repositório na **árvore nativa do WSL2** (`~/dev/aioson-play-online`),
  não em `/mnt/c`
- Para instalar apps pelo painel: o tree do app publicado e o do `aioson-auth`
  montados (`FLOW_DECK_SRC`, `AIOSON_AUTH_SRC` — defaults em
  `docker-compose.yml` apontam para `C:/dev/playapps/flow-deck` e
  `C:/dev/services/aioson-auth`)

O segundo ponto não é preferência. Bind mount vindo do Windows passa por
9P/virtiofs e é lento; e com `core.autocrlf=true` no Git do Windows o
`install.sh` chega com CRLF e morre no Linux com
`bad interpreter: /usr/bin/env bash^M`.

## Uso

```bash
cd ~/dev/aioson-play-online/docker/dev-vps

docker compose up -d --build          # sobe o VPS (primeira vez demora)
docker compose exec vps vps-provision # roda o install.sh dentro dele
docker compose exec vps vps-simulate  # liga o marketplace + o CA interno
```

Ao final:

| Superfície | Endereço |
|---|---|
| Portal (site principal) | https://127-0-0-1.sslip.io |
| Painel admin — **entre por aqui** | https://play.127-0-0-1.sslip.io |
| AIOSON Auth | https://auth.127-0-0-1.sslip.io |
| App instalado | https://&lt;slug&gt;.127-0-0-1.sslip.io |
| Marketplace simulado | http://localhost:15080 |

### Como entrar no painel

Pelo login de verdade — a mesma tela de produção. O `vps-simulate` aponta
`AIOSON_COM_URL` para o marketplace simulado, e é ele que troca a credencial e
emite o Bearer. Não existe mais atalho: o `/dev-login`, que criava sessão de
dono sem credencial nenhuma, saiu do build (SF-aioson-play-online-16).

O marketplace simulado **aceita qualquer e-mail e qualquer senha** e deriva o
identificador do dono do e-mail. Duas consequências práticas:

- escolha uma credencial e **repita sempre a mesma** — entrar com outro e-mail
  depois do primeiro claim cai em `/login/ownership-rejection`, porque o dono
  da instalação é outro;
- a senha não é conferida por ninguém; ela existe só para o formulário.

Abra `https://play.127-0-0-1.sslip.io` e a raiz do painel decide o caminho:

| Estado da instalação | Onde a raiz leva | O que acontece |
|---|---|---|
| VPS recém-provisionado, sem dono | `/firstrun` | o formulário reivindica a instalação, cria a sessão e segue para `/firstrun/workspace` |
| já reivindicado, sem sessão | `/login` | login recorrente, com rate-limit e 2FA reais; termina em `/apps` |
| sessão viva | `/apps` | — |

O rate-limit, o 2FA e a checagem de dono são os de produção: este ambiente
exercita o caminho inteiro, não um desvio.

### Qual e-mail reivindicou este ambiente

A tela de recusa não diz de quem é o painel — num VPS de verdade isso vazaria o
e-mail do cliente para quem só chutou uma credencial. Aqui você tem o banco:

```bash
docker compose exec vps mysql -N -B -e "select owner_email, owner_user_id from aioson_play_online.installations;"
# cliente@simulacao.test   local-1e015973b292
```

Sem linha nenhuma, o painel ainda não tem dono e a raiz leva ao `/firstrun`. O
`owner_user_id` é derivado do e-mail, sempre igual, então dá para conferir um
candidato sem gastar tentativa do rate-limit:

```bash
docker compose exec vps node -e "const{createHash}=require('crypto');const e=process.argv[1].trim().toLowerCase();console.log('local-'+createHash('sha256').update(e).digest('hex').slice(0,12))" cliente@simulacao.test
# local-1e015973b292
```

> **Ambiente provisionado antes desta mudança.** Se a instalação foi
> reivindicada pelo antigo `/dev-login`, o dono gravado é `dev-user-local` — um
> identificador que nenhuma credencial produz, então nenhum login entra. Limpe
> o claim uma vez e volte pelo `/firstrun`:
>
> ```bash
> docker compose exec vps bash -lc 'set -a; . /opt/aioson/play-online/.env; set +a;
>   PW=$(echo "$DATABASE_URL" | sed -E "s|mysql://[^:]+:([^@]+)@.*|\1|");
>   mysql -u aioson -p"$PW" aioson_play_online -e "
>     DELETE FROM owner_sessions; DELETE FROM panel_recovery_codes;
>     DELETE FROM installations;"'
> ```

**Use HTTPS.** O cookie de sessão do painel é `Secure`: sobre HTTP o navegador
não o guarda e o dono não passa da tela de login. O `vps-simulate` liga o CA
interno do Caddy; o navegador avisa uma vez por host e aceitar é o esperado.

O passo a passo completo — instalar o Flow Deck pelo painel e vê-lo servindo
num subdomínio — está em [`tutorials/index.html`](../../tutorials/index.html).

## Auth: dono, gerenciador e operadores

O caminho normal **não tem seed**. Numa instalação limpa o `install.sh` sobe o
aioson-auth sem dono nenhum, e é o painel que cria o primeiro:

1. **Serviços** (`/services`) mostra o card do Auth em *Aguardando setup*
   enquanto não existe dono. A única tela administrativa que responde sem
   principal é `https://auth.127-0-0-1.sslip.io/setup`.
2. **Abrir gerenciador** faz o handoff: a server action pede um código de uso
   único ao Auth com o Bearer do dono — que fica no servidor do painel, nunca
   no browser — e abre o gerenciador já autenticado. No primeiro handoff é ele
   que cria o dono; o setup fecha em seguida.
3. **Instalar um app** (Catálogo ou Repositório) cria o vínculo e a origem
   pública no Auth com esse mesmo Bearer, e grava `VITE_AIOSON_AUTH_URL` e
   `VITE_AIOSON_AUTH_BINDING_ID` no `.env` do app. O processo do app serve os
   dois em `/config.json`, que é o que a interface lê antes de renderizar:

   ```bash
   curl -sk https://flow-deck.127-0-0-1.sslip.io/config.json
   # {"authUrl":"https://auth.127-0-0-1.sslip.io","bindingId":"cm..."}
   ```

   `authUrl` precisa ser a origem **pública**: o bundle roda no browser do
   usuário. Um endereço interno (`http://127.0.0.1:3091`) preenche o campo e
   ainda assim quebra o login.
4. **Quem entra no app** é criado no gerenciador: *Pessoas → Nova pessoa* (nome,
   e-mail, senha) e, na página do app, *Novo perfil* seguido de *Vincular
   pessoa*. Sem esse vínculo o login é recusado — é o que o app pede ao Auth
   pelo `bindingId`.

### `vps-seed-auth` é depuração, não o caminho

O script existe para destravar investigação, e **recusa rodar** sem
`AIOSON_SEED_ALLOWED=1`:

```bash
docker compose exec -e AIOSON_SEED_ALLOWED=1 vps vps-seed-auth flow-deck
```

A trava não é burocracia. O passo 1 dele roda o seed do próprio aioson-auth,
que cria `admin@admin.com / 12345678` — credencial administrativa default,
exatamente o que uma instalação de produção não pode ter. Rodá-lo num ambiente
onde se pretende ensaiar o caminho do cliente faz o ensaio mentir: o dono
nasceria semeado e a checagem de "aguardando setup" passaria por acidente.

## Roteiros de browser

Os roteiros replayáveis dirigem este ambiente com `aioson browser:run` — o
passeio do ambiente e, em `.aioson/qa/walkthroughs/auth-servico-embarcado/`,
os seis da feature (instalação limpa, vínculo do Flow Deck, kit do usuário
final em duas partes — conta e e-mail —, SSO entre apex distintos, SDK em modo
serviço). O e-mail que o Auth
manda cai na caixa do mailpit em http://127.0.0.1:8025. Rodando fora do WSL2,
o CA interno do Caddy precisa estar confiado pelo Chromium do runner (ou use
`--cdp` apontando para um Chromium com `--ignore-certificate-errors`).
(precisa do Chromium do Playwright — `aioson qa:doctor .` diz o que falta):

```bash
# passeio do ambiente: instalar o Flow Deck, criar o operador, entrar no app
aioson browser:run . --script=docker/dev-vps/walkthrough-flow-deck.json

# evidência de entrega (AC-ase-12): instalação do zero, /config.json, login sem
# seed, reinício e login de novo
aioson browser:run . \
  --script=.aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json \
  --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado

# a porta de entrada do ambiente (AC-plc-02/03/04): /dev-login em 404, FirstRun
# num VPS sem dono e login recorrente num já reivindicado
aioson browser:run . \
  --script=.aioson/qa/walkthroughs/panel-login-config/firstrun-do-zero.json \
  --url=https://play.127-0-0-1.sslip.io --slug=panel-login-config
aioson browser:run . \
  --script=.aioson/qa/walkthroughs/panel-login-config/login-recorrente.json \
  --url=https://play.127-0-0-1.sslip.io --slug=panel-login-config
```

Todos entram pelo login de verdade (ver [Como entrar no painel](#como-entrar-no-painel)),
com `dono@simulacao.test` / `simulacao-2026`. O primeiro roteiro que rodar num
VPS recém-provisionado passa pelo `/firstrun` e reivindica a instalação com esse
e-mail; os seguintes entram pelo `/login`. Num ambiente já reivindicado por
**outro** e-mail o passo de login cai em `/login/ownership-rejection` — limpe o
claim com o comando da seção acima e replaye.

Os dois instalam o Flow Deck do zero, então **desinstale antes de replayar** —
o slug é único:

```bash
docker compose exec vps sudo -u aioson \
  node /opt/aioson/play-online-src/apps/core/dist/cli/index.js \
  uninstall flow-deck --actor dev-user-local
```

Nenhum roteiro da feature é idempotente: cada um deixa no VPS o estado que
prova. Para replayar sem reprovisionar (`vps-provision` do zero é sempre o
caminho limpo), desfaça o estado no banco do Auth (`mariadb aioson_auth`
dentro do container) antes de cada um:

| Roteiro | O que precisa não existir | Como desfazer |
|---|---|---|
| `clean-install-setup` | dono do Auth | `DELETE FROM AdminSession; DELETE FROM SetupToken; DELETE FROM AdminUser;` — o painel volta a mostrar "Aguardando setup" |
| `flow-deck-binding` | o app, a sessão do wizard, o vínculo e a pessoa `operador.simulacao@flow-deck.test` | `uninstall flow-deck` acima; apagar `AppAccess`, `AuthSession`, `UserRole`, `GlobalUser` da pessoa e `AppAccess`, `AppProfilePermission`, `AppProfile`, `BindingPermission`, `UserRole`, `AuthSession`, `AppBinding` do slug |
| `end-user-kit` e `end-user-kit-email` | sessões, 2FA, códigos de recuperação e verificação da pessoa; as contas `kit-*@flow-deck.test`; política do projeto nos padrões | apagar `AuthSession`, `RecoveryCode`, `RecoveryToken`, `EmailVerificationToken`, `TokenRevocation` das pessoas `%@flow-deck.test`; `UPDATE GlobalUser SET totp_secret=NULL, email_verified_at=NULL` e a senha `simulacao-2026` de volta; apagar as `kit-*`; `UPDATE AppBinding SET registration_policy='auto', require_email_verification=0, enable_2fa=1` |
| `sso-two-domains` | o vínculo `loja` e o hostname do segundo apex | apagar o vínculo `loja` como acima; `domain-rm flow-deck loja.127.0.0.1.nip.io --actor dev-user-local` pela CLI do core |
| `sdk-service-mode` | sessão de SSO no browser do runner | um perfil limpo do Chromium (com o cookie `aioson_sso_session` ainda válido o serviço nem mostra o login) e o `.env.local` do exemplo apontando para o `bindingId` atual de `/config.json` |
| `qa-restart-defect` (replay do QA, AC-ase-04) | nada a desfazer — só a unit de socket ativa: `systemctl is-active aioson-auth-restart.socket` | reinicia o Auth de verdade; confira `systemctl show aioson-auth.service -p MainPID -p ActiveEnterTimestamp` antes e depois |
| `restart-unavailable` (BR-ase-17) | a unit de socket **parada**: `systemctl stop aioson-auth-restart.socket` (ou um host provisionado antes dela) | `systemctl start aioson-auth-restart.socket` devolve o reinício |
| `qa-origin-backfill` (replay do QA, AC-ase-14/15) | o Flow Deck instalado com o segundo domínio `loja.127.0.0.1.nip.io` vinculado — o estado que `sso-two-domains` deixa | nada a desfazer: "Recuperar conexão" é idempotente |

Quem executa o `harness:check` da feature (RG-smoke) precisa dos três primeiros
nesse estado, na ordem — os dois replays do QA correm em seguida sobre o estado
que eles deixam; `AIOSON_BROWSER_CDP` faz o runner usar o Chromium que
ignora o certificado da simulação. O gate de estágio (`workflow:next
--complete=dev`) roda o mesmo harness por conta própria, então vale a mesma
preparação antes dele — e cada execução reescreve os relatórios em
`.aioson/context/features/auth-servico-embarcado/browser/`.

O reinício do VPS inteiro — que o roteiro de entrega cobre pelos controles do
painel, um serviço de cada vez — se faz assim:

```bash
docker compose restart vps
```

Depois dele, o login do operador tem de continuar valendo: o vínculo mora no
`.env` do app e no banco do Auth, não na memória de nenhum processo.

`sslip.io` resolve qualquer `*.127-0-0-1.sslip.io` para 127.0.0.1, então o
roteamento por subdomínio — que é o ponto do produto — funciona sem editar o
`hosts` do Windows. Offline, use `PLAY_DOMAIN=aioson.test` e adicione as
entradas manualmente.

### Domínio próprio

```bash
PLAY_DOMAIN=meudominio.test docker compose up -d
docker compose exec vps vps-provision
```

### Reiniciar o Auth pelo painel

O core roda sob `NoNewPrivileges=true`, então "Reiniciar" em Serviços não usa
`sudo`: conecta a `/run/aioson/auth-restart.sock`, a unit de socket que o
`install.sh` habilita (`install_auth_restart_units`), e o systemd executa como
root o `systemctl restart aioson-auth.service` fixo de
`aioson-auth-restart@.service` (ADR-ase-04). Num VPS provisionado antes dessa
unit, reexecutar `vps-provision` é o caminho de upgrade: instala o socket,
grava `AIOSON_AUTH_RESTART_SOCKET` no `.env` e remove a regra
`/etc/sudoers.d/aioson-auth-restart` que a versão anterior gravava.

```bash
docker compose exec vps systemctl is-active aioson-auth-restart.socket
docker compose exec vps test ! -e /etc/sudoers.d/aioson-auth-restart && echo "sem regra sudoers"
docker compose exec vps systemctl show aioson-play-online.service -p NoNewPrivileges
```

## Subir a imagem de release

Tudo até aqui exercita o caminho do VPS: `install.sh` clona, constrói e instala
no destino. Esta seção exercita o **outro** caminho de entrega — a imagem OCI
que uma tag publica (`CAP-cloud-release-artifact`, `AC-cloud-08`). É o mesmo
painel, o mesmo core, o mesmo Caddy; o que muda é que nada é construído no
destino: a imagem já chega pronta e o entrypoint só monta o `.env`, migra o
banco, escreve as rotas e sobe os quatro processos sob um PM2.

A mesma imagem é o que o modo hospedagem vai provisionar por cliente. Que ela
suba **aqui**, sem modo hospedagem nenhum, é o ponto: o painel single-tenant
nunca depende dele (RULE-cloud-03).

### 1. Construir a imagem

O contexto é a raiz do repositório — o build precisa do workspace inteiro:

```bash
cd ~/dev/aioson-play-online
docker build -f docker/release/Dockerfile \
  --build-arg PLAY_RELEASE_VERSION=v0.1.0-rc.1 \
  -t play-online:v0.1.0-rc.1 .
```

`PLAY_RELEASE_VERSION` é a única coisa que a tag grava na imagem, e é o que a
sonda de saúde devolve depois (AC-cloud-14). Sem o `--build-arg` a imagem se
declara `0.0.0-dev`, que é a verdade de um build local.

No CI isso é `.github/workflows/release-image.yml`: numa tag `v*` ele constrói,
publica em `ghcr.io/<owner>/play-online:<tag>` e `:sha-<rev>`, e só passa depois
de a imagem **publicada** subir ao lado de um `mariadb:11` e responder a versão
da tag na sonda.

### 2. Subir

```bash
cd docker/dev-vps
PLAY_IMAGE=play-online:v0.1.0-rc.1 docker compose --profile image up -d
```

O perfil acrescenta dois serviços — `play-image` (a release) e `play-image-db`
(`mariadb:11`) — à rede que a simulação já usa. Os serviços sem perfil sobem
junto: `marketplace` é o Catálogo que a imagem consulta, e `vps` entra pelo
aioson-auth (ver a ressalva no fim desta seção).

| Superfície da release | Endereço |
|---|---|
| Painel no navegador — **entre por aqui** | https://play.127-0-0-1.sslip.io:18443 |
| Painel direto (curl: sonda, depuração — **não serve para navegar**) | http://localhost:13103 |
| Portal | http://localhost:13200 |
| Caddy em HTTP (portal em `<domínio>`, apps em `*.<domínio>`) | http://127-0-0-1.sslip.io:18080 |

A API interna (5181) não tem porta publicada: ela liga em `127.0.0.1` dentro do
container, por decisão do produto. Para inspecioná-la, entre no container —
`docker compose exec play-image curl -s http://127.0.0.1:5181/health`.

O primeiro boot leva um ou dois minutos: as migrations rodam antes de qualquer
processo atender. Acompanhe com `docker compose logs -f play-image`.

**Por que HTTP funciona aqui e no VPS não.** O serviço declara
`PLAY_EDGE_TARGET`, e isso muda duas coisas dentro da imagem: o emissor de
certificado vira o interno do Caddy (ACME não teria como validar um nome que só
resolve para 127.0.0.1) e o redirect automático para HTTPS sai — porque numa
instância hospedada quem termina TLS é a borda, e ela fala com a instância em
HTTP. É por isso que o portal e os apps instalados respondem 200 em HTTP puro
na porta 18080, sem nenhum 308 para HTTPS.

**Mas o painel, no navegador, exige HTTPS — vale aqui a mesma regra do VPS.** O
cookie de sessão é `Secure` **e** leva `Domain=.${PLAY_ONLINE_DOMAIN}`
(`apps/panel/lib/session.ts`), e isso fecha as duas portas de HTTP:

- em `http://localhost:13103` a credencial é aceita (a linha entra em
  `panel_login_attempts` com `success=1` e a sessão nasce em `owner_sessions`),
  mas o navegador **descarta** o cookie — o domínio dele não é `localhost` — e a
  navegação seguinte volta para `/login`, em laço;
- em `http://play.127-0-0-1.sslip.io:18080` o domínio bate, mas o cookie é
  `Secure` e a origem é HTTP simples: o navegador também o descarta.

Entre por `https://play.127-0-0-1.sslip.io:18443`. O certificado é do emissor
interno do Caddy **desta imagem** (não é o CA do serviço `vps`): o navegador
avisa uma vez por host e aceitar é o esperado. Para automatizar, use um Chromium
com `--ignore-certificate-errors` e `aioson browser:run --cdp=<endpoint>`.

`http://localhost:13103` continua sendo o caminho certo para o que não usa
cookie — a sonda `/api/health` com o Bearer, e qualquer `curl` de depuração.

### 3. A sonda: a imagem diz qual versão é

```bash
curl -s -H 'Authorization: Bearer simulacao-probe-token-0123456789abcdef' \
  http://localhost:13103/api/health | jq

# {
#   "version": "v0.1.0-rc.1",      <- gravada no build, AC-cloud-14
#   "aiosonPlayId": null,
#   "busy": false,
#   "components": { "database": "ok", "pm2": "ok", "caddy": "ok", "auth_service": "down" },
#   "hostnames": ["play.127-0-0-1.sslip.io"]
# }

curl -s -o /dev/null -w '%{http_code}\n' http://localhost:13103/api/health
# 401 — sem token a sonda não conta nada sobre a instalação
```

`auth_service` sai `down` quando a imagem não tem um aioson-auth apontado — ver
a ressalva abaixo. Os quatro processos, sob o mesmo daemon PM2 em que os apps
instalados vivem:

```bash
docker compose exec play-image pm2 list
# core-api  panel  portal  caddy   (+ um por app instalado)
```

### 4. Fluxo 1 pelo painel da imagem

> **Pré-requisito do passo 4:** o wizard do Catálogo cria o vínculo com o Auth
> antes de instalar, e a imagem não embarca o aioson-auth (ver a ressalva no fim
> desta seção). O perfil aponta a release para o Auth do serviço `vps`, e esse
> Auth só existe depois que o VPS simulado foi provisionado — `docker compose
> exec vps vps-provision`. Sem isso o roteiro abaixo para no passo do vínculo,
> com "Tentar de novo" e `auth_service: "down"` na sonda.

O mesmo roteiro do VPS, na porta da release:

1. `https://play.127-0-0-1.sslip.io:18443` → `/firstrun` (instalação sem dono)
   ou `/login` (já reivindicada). Aceite o aviso do certificado interno. O
   marketplace simulado aceita qualquer e-mail e senha; **repita sempre o mesmo
   e-mail**, porque é dele que o dono é derivado. Por `http://localhost:13103` o
   login é aceito no servidor e mesmo assim a tela volta para `/login` — veja
   "Mas o painel, no navegador, exige HTTPS" acima.
2. **Catálogo** (`/install`) → *Instalar* no Flow Deck.
3. Hostname do app: `flow-deck.127-0-0-1.sslip.io`.
4. Preencha os envs, crie o vínculo com o Auth, *Instalar agora*.
5. `/apps` mostra `flow-deck` em **running**, e o app responde em HTTP pela porta
   do Caddy da imagem:

```bash
curl -s -o /dev/null -w '%{http_code}\n' \
  -H 'Host: flow-deck.127-0-0-1.sslip.io' http://127.0.0.1:18080/
# 200
```

**O roteiro replayável do VPS não serve aqui.** `walkthrough-flow-deck.json` é
do VPS simulado em três pontos que `--url` não reescreve: ele navega para
`https://play.127-0-0-1.sslip.io/install` e `https://flow-deck.127-0-0-1.sslip.io/`
em URL absoluta — sem a porta 18443, ou seja, para a instalação do VPS ao lado —
e termina no gerenciador do aioson-auth e no login do próprio app, duas telas
que uma release sem Auth embarcado não tem. Rodá-lo contra a imagem mede o VPS,
não esta instalação. Para automatizar o Fluxo 1 da release, escreva um roteiro
próprio para esta superfície, com a base
`--url=https://play.127-0-0-1.sslip.io:18443` e `--cdp` apontando para um
Chromium com `--ignore-certificate-errors`.

### Ressalva: a imagem não embarca o aioson-auth

O `install.sh` instala o aioson-auth junto do painel, clonando um repositório
separado. A imagem de release **não** o traz: o build do CI não alcança aquele
repositório, e o plano da Fase 3 lista quatro processos — core, painel, portal e
Caddy.

Isso tem uma consequência concreta no Fluxo 1: o wizard do Catálogo cria o
vínculo do app com o Auth antes de instalar, e um app que não declara
`requires_auth_embedded` **não avança sem esse vínculo**. Uma release sozinha,
sem Auth nenhum apontado, para nesse passo.

Por isso o perfil aponta a imagem para o Auth do serviço `vps`:

```yaml
AIOSON_AUTH_URL: https://auth.127-0-0-1.sslip.io
AIOSON_AUTH_INTERNAL_URL: http://aioson-vps:3001
```

É uma costura da simulação, não um traço da release — e é o que faz o `vps`
entrar junto no `--profile image up`. Fechar a lacuna de verdade é embarcar o
Auth na imagem, o que a Fase 3 não faz.

### Ciclo de vida

```bash
docker compose --profile image logs -f play-image
docker compose --profile image restart play-image     # rotas e apps voltam sozinhos
docker compose --profile image stop play-image play-image-db

# Zerar SÓ a release, preservando o VPS simulado ao lado:
docker compose --profile image rm -sfv play-image play-image-db
docker volume rm aioson-dev-vps_play_image_runtime \
                 aioson-dev-vps_play_image_caddy \
                 aioson-dev-vps_play_image_mysql
```

> **Não use `docker compose --profile image down -v` para zerar a release.** O
> `down` é do projeto inteiro, não do perfil: ele derruba também o serviço `vps`
> e o `-v` apaga **todos** os volumes nomeados — runtime, código, MariaDB e o CA
> do Caddy da simulação junto. O par `rm -sfv` + `volume rm` acima remove apenas
> os três volumes da imagem.

O `restart` é o teste que importa: o estado do tenant vive em dois volumes —
`play_image_runtime` (`.env`, apps instalados, ecosystems, logs, tarballs, dump
do PM2) e `play_image_caddy` (certificados e autosave das rotas) — mais o banco
em `play_image_mysql`. Nada da instância vive fora deles (RULE-cloud-08).

Reiniciar derruba o daemon do PM2 inteiro, e o ecosystem da imagem só devolve
core, painel, portal e Caddy. Os apps instalados voltam por outro caminho: o
entrypoint pergunta ao core quais apps o banco diz `running` e sobe o
`ecosystem/<slug>.config.js` que a instalação gravou — o mesmo papel que o
`aioson-play-online-resurrect.service` cumpre num VPS (AC-RC-15). Um app que o
dono parou continua parado; ele está `stopped` no banco. Para conferir:

```bash
curl -s -H 'Authorization: Bearer simulacao-probe-token-0123456789abcdef' \
  http://localhost:13103/api/health | jq '.components.pm2'
# "ok" — "degraded" aqui significa que o banco espera um processo que o PM2 não tem
```

## Operação

```bash
docker compose exec vps systemctl status aioson-play-online
docker compose exec vps journalctl -u aioson-play-online -f
docker compose exec vps sudo -u aioson \
  node /opt/aioson/play-online-src/apps/core/dist/cli/index.js list

docker compose down          # para, preservando volumes
docker compose down -v       # zera tudo — o próximo provision é do zero
```

O `down -v` é o teste que importa: `install.sh` promete idempotência, e um
ciclo completo a partir do nada é a única prova disso.

## Iteração rápida

`vps-provision` instala o **HEAD commitado**, via `git clone` do repo montado
— igual a um deploy real. Para o ciclo editar→ver sem commitar:

```bash
docker compose exec vps vps-sync         # tudo
docker compose exec vps vps-sync core    # só apps/core
docker compose exec vps vps-sync panel   # só o painel
```

`vps-sync` copia a árvore de trabalho suja. É atalho de desenvolvimento: o que
ele instala pode não existir em commit nenhum. Antes de concluir qualquer
coisa sobre release, volte para `vps-provision`.

Rode `vps-simulate` depois de qualquer sync: é ele que recopia os assets do
build standalone e reinstala os units systemd a partir da árvore nova.

## Como está montado

```
host (Windows)
└── WSL2 · Ubuntu ················ repo em ~/dev/aioson-play-online
    └── daemon Docker (Docker Desktop)
        ├── container vps ········ Ubuntu 22.04 + systemd
        │   ├── /mnt/repo ········ o repo, somente leitura
        │   ├── /upstream/aioson-auth · o serviço de auth, somente leitura
        │   ├── /opt/aioson/play-online-src
        │   ├── /opt/aioson/play-online
        │   ├── /opt/aioson/auth-service
        │   └── Caddy :80/:443 · PM2 · MariaDB · API :5181
        ├── container marketplace  o "aioson.com" de mentira
        ├── container postgres ··· provider secundário
        └── containers irmãos ···· o que a camada PaaS cria
```

O daemon Docker **não** roda dentro do VPS: o socket do host é montado, e os
containers que a camada PaaS provisiona (bancos gerenciados, apps genéricos)
nascem como irmãos do VPS, não como filhos. É o modelo que Dokploy e Coolify
usam em produção e evita a fragilidade do Docker-in-Docker.

Consequência prática: esses containers ficam visíveis no `docker ps` do host,
e sobrevivem a um `docker compose down` do VPS. Limpe-os pelo painel, ou por
`docker ps --filter network=aioson-play-online`.

A rede se chama `aioson-play-online` de propósito — o nome está fixo em
`apps/core/src/database-services/provisioner.ts`, que faz
`docker run --network aioson-play-online`.

## Marketplace simulado

O painel busca o Catálogo em `/api/aioson-play/apps?targets=vps` e o core baixa
o build em `/api/aioson-play/apps/<slug>/versions/<v>/download`, ambos sob a
identidade do dono (contrato em
`.aioson/docs/integrations/play-online-vps-catalog.md`, §3 e §3.1). O gate é
**por app** (RULE-cloud-02): a listagem vem completa com `pricing` e
`entitlement` por linha, e é o download que recusa um build PAID sem
assinatura, com `403` e `code` (`app_subscription_required` /
`app_subscription_expired`).

O container `marketplace` fala exatamente esse contrato. Ele empacota o que
estiver em `marketplace/apps/<slug>/` e, quando há um tree montado em
`/upstream/<slug>/dist`, usa a interface construída de verdade daquele app.

```bash
curl http://localhost:15080/__mode/paid_missing  # força um desfecho do download
curl http://localhost:15080/__mode/list          # volta ao normal
curl http://localhost:15080/__repack             # reempacota após editar o app
```

Modos do Catálogo: `list`, `empty`, `unauthenticated`, `forbidden`,
`server_error`, `invalid`, `dead` (AC-refound-09; `forbidden` sobrevive só para
provar que o painel trata um 403 residual como indisponível). Modos do direito
(AC-cloud-01, AC-cloud-02): `paid_missing`, `paid_expired`,
`identity_rejected` — mexem no direito, não no preço, para o card seguir
oferecendo "Instalar" e o wizard chegar até a recusa do download.

Para existir um app PAID de verdade na simulação, suba o `marketplace` com
`MARKETPLACE_PAID_SLUGS=flow-deck` (ou `"pricing": "paid"` no manifest). A
assinatura por conta e app (AC-cloud-03) vive em memória:

```bash
curl -X POST   -H "Authorization: Bearer $BEARER" http://localhost:15080/api/apps/flow-deck/subscription
curl -X DELETE -H "Authorization: Bearer $BEARER" http://localhost:15080/api/apps/flow-deck/subscription
```

A página inicial do simulado (`http://localhost:15080/`) lista as rotas e os
modos atuais.

## O que o `vps-simulate` ainda faz, e o que deixou de fazer

Três defeitos que este ambiente expôs **foram para o instalador** — itens I1, I2
e I3 do plano em `.aioson/context/remediation-play-online-vps.md`:

- os assets do build standalone do Next (`build_source` copia
  `.next/static` e `public/`);
- os listeners `:80`/`:443` afirmados na config viva do Caddy;
- as rotas publicadas por `@id`, sem empilhar cópia a cada re-execução.

O `vps-simulate` **não os compensa mais em silêncio**: ele confere e avisa. Um
aviso ali, logo depois de um `vps-provision`, é regressão do instalador — não
peculiaridade do ambiente. A cópia dos assets continua acontecendo porque o
`vps-sync` rebuilda sem passar pelo instalador.

O que continua sendo só do ambiente: `AIOSON_COM_URL` apontando para o
marketplace simulado e o emissor interno de certificado — ACME não valida um
domínio que só resolve para 127.0.0.1. O `PANEL_DEV_LOGIN` saiu: a rota que ele
destrancava não existe mais, e o `vps-simulate` remove a chave de um `.env`
antigo.

## Limitações

**Sem certificado público.** ACME não valida um domínio que só resolve para
127.0.0.1. O `vps-simulate` troca o emissor para o CA interno do Caddy; o
navegador avisa uma vez por host. O fallback HTTP-only da decisão 5 do plano
fasado continua exercitável — basta não rodar aquele passo.

**Auth cai para stub sem o tree montado.** Com `/upstream/aioson-auth`
disponível, o `vps-provision` semeia o serviço de verdade e o `install.sh` o
liga no MariaDB. Sem ele, semeia um stub que responde `/health` e nada mais —
não emite nem valida token nenhum. Com o stub no lugar, nada da seção
[Auth](#auth-dono-gerenciador-e-operadores) acontece: não há setup, handoff,
vínculo nem login de operador, e os dois roteiros de browser param no primeiro
passo que depende do Auth.

**O `vps-provision` não atualiza um Auth já semeado.** Ele só semeia quando
`/opt/aioson/auth-service/.git` ainda não existe. Depois de mexer no tree do
aioson-auth, o caminho previsível é `docker compose down -v` e provisionar de
novo — que é também o único jeito de voltar ao estado "instalação limpa, sem
dono" que a tela de setup exercita.

**`privileged: true`.** systemd exige. Ambiente local descartável apenas —
nunca num host compartilhado.
