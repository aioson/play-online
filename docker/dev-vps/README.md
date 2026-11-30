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

### Marca-passo: o timer na bancada (play-vivo)

O `install.sh` instala `aioson-play-online-heartbeat.timer` e o serviço que ele
dispara (`install_heartbeat_timer`); o `vps-simulate` recopia os dois da árvore
sincronizada e liga o timer, então um provision anterior ao marca-passo também
passa a bater. A cada minuto o systemd roda `play-online heartbeat --source
system`, e é essa batida que faz o trabalho de fundo andar. No Windows, prefixe
`docker exec` com `MSYS_NO_PATHCONV=1`.

```bash
# uma linha, próxima execução em menos de um minuto — e continua uma só
# depois de re-rodar o vps-provision (AC-pv-02)
docker compose exec vps systemctl list-timers aioson-play-online-heartbeat.timer

# as últimas batidas
docker compose exec vps journalctl -u aioson-play-online-heartbeat.service -n 5

# uma batida na hora, sem esperar o minuto
docker compose exec vps systemctl start aioson-play-online-heartbeat.service
```

A tela é `https://play.127-0-0-1.sslip.io/heartbeat` (Trabalho de fundo ›
Marca-passo): "Batendo" e a hora da última batida avançando a cada minuto.

Roteiro de browser `heartbeat.json` — parar o timer, esperar, ver "Atrasado" e
"Parado há N min" com o comando de reparo, reparar e ver recuperadas e puladas:

```bash
docker compose exec vps systemctl stop aioson-play-online-heartbeat.timer
# espere ~6 min (passa de Atrasado, aos 2, a Parado, aos 5)
aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/heartbeat.json   --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9222

# o reparo que a tela mostra
docker compose exec vps bash /opt/aioson/play-online-src/scripts/install.sh --repair-heartbeat
```

O desinstalador tira o timer e o serviço antes de qualquer outra unit (AC-pv-48):
depois de `scripts/uninstall.sh --yes`, `systemctl list-timers
aioson-play-online-heartbeat.timer` volta vazio.

### Servidores de banco: o auxiliar na bancada (bancos-gerenciados)

O `install.sh` instala o auxiliar root dos servidores de banco e as 21 sockets
dele (`install_db_helper`); o `vps-simulate` reinstala os dois a partir da
árvore sincronizada (`install.sh --repair-db-helper`, com o motor do painel
lido do `DATABASE_URL`). Serviços (`https://play.127-0-0-1.sslip.io/services`)
lista o MariaDB do painel e oferece instalar PostgreSQL e os dois Redis.

```bash
MSYS_NO_PATHCONV=1 docker exec aioson-vps stat -c '%U %a' /usr/local/lib/aioson/aioson-db-helper   # root 755
docker compose exec vps systemctl list-sockets 'aioson-db-*' --no-legend | wc -l                # 21
docker compose exec vps ss -ltnp | grep -E ':(5432|6379|6380) '                                  # só 127.0.0.1
docker compose exec vps redis-cli -p 6379 ping                                                  # recusado sem usuário
docker compose exec vps systemctl cat redis-server@.service                                     # a unit modelo do pacote
docker compose exec vps systemctl stop redis-server@queue                                       # Serviços abre com "Pede atenção"
```

Roteiro de browser: `.aioson/qa/walkthroughs/bancos-gerenciados/services-servers.json`
(instalar o PostgreSQL e o Redis de fila, ajustar o teto, reiniciar,
desinstalar mantendo os dados).

**Outra distribuição.** A distribuição do "VPS" é um build arg
(`VPS_BASE_IMAGE`: `ubuntu:22.04` por padrão, `ubuntu:24.04`, `debian:12`), e
`VPS_PREINSTALL_MARIADB=0` deixa o MariaDB fora da imagem. Para não
sobrescrever a bancada Ubuntu, dê outra tag e outro estado — `VPS_STATE` vira
sufixo dos volumes do `vps`. O container continua `aioson-vps`, então só uma
bancada roda por vez:

```bash
VPS_BASE_IMAGE=debian:12 VPS_PREINSTALL_MARIADB=0 VPS_DB=postgres \
VPS_IMAGE_TAG=debian12 VPS_STATE=-debian12 \
  docker compose up -d --build vps
docker compose exec -e VPS_DB=postgres vps vps-provision
docker compose exec vps vps-simulate
# Debian 12 não tem mysql-server: a linha MySQL oferece
# "MySQL (MariaDB desta distribuição)".

# de volta à bancada Ubuntu (os volumes dela continuam lá)
docker compose up -d vps
```

Os servidores que o painel instala vivem na camada do container (`/var/lib/postgresql`,
`/var/lib/redis`), não em volume: recriar o `vps` os perde, e o painel, que
guarda o registro no banco dele, mostra a linha como "fora". Desinstale
(mantendo os dados) e instale de novo. Re-rodar o `vps-provision` no mesmo
container mantém servidores, credenciais e vínculos.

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
docker compose exec vps systemctl list-timers aioson-play-online-heartbeat.timer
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

### Banco do app: `db-probe` e versões preparadas (banco-do-app)

O `db-probe` é o app de bancada da feature `banco-do-app`: um processo
`node:http` com Prisma/MySQL que grava e lê notas (`POST` e `GET /api/notes`) e
só responde `/api/health` com `database: ok` quando o `SELECT 1` passa pelo
`DATABASE_URL` que recebeu. O `provider` do `prisma/schema.prisma` dele é o que
faz o assistente do Catálogo mostrar a etapa "Banco de dados" e criar um banco
exclusivo no MariaDB do VPS.

As versões seguintes vivem como **sobreposição** da base, em
`marketplace/apps/db-probe@<versão>/` (só os arquivos que mudam), e ficam fora do
Catálogo até serem publicadas:

```bash
curl http://localhost:15080/__publish/db-probe/0.1.1   # migration que falha de propósito
curl http://localhost:15080/__publish/db-probe/0.2.0   # migration nova (Note.done)
curl http://localhost:15080/__publish/db-probe/0.1.0   # volta à base
```

`/__repack` e um restart do container voltam todo app à versão base. A rota
`/__publish` só existe depois de o container `marketplace` reiniciar com o
`staged-versions.mjs` — e o restart esquece as instalações registradas (ver
Limitações).

No serviço `play-image`, `PLAY_DB_ADMIN_URL` aponta para o root do
`play-image-db`: o entrypoint da imagem concede com ele ao usuário `play` a
administração do servidor (o Catálogo cria ali o banco de cada app) e tira a
variável do ambiente antes do PM2. Com `PLAY_IMAGE_DB_ADMIN_URL=` (vazia), num
volume de banco novo, a imagem sobe sem permissão e oferece só a conexão
externa.

#### Replay automatizado (RG-smoke e C4 de banco-do-app)

```bash
node apps/core/scripts/harness-smoke-banco-do-app.mjs                            # RG-smoke
node apps/core/scripts/harness-smoke-banco-do-app.mjs --part=uninstall-channels  # C4
```

Duas partes, porque o `harness:check` dá 300 s a cada critério. Ambas rodam os
roteiros de `.aioson/qa/walkthroughs/banco-do-app/` no Chromium do CDP
(`BDA_CDP`, default `http://127.0.0.1:9222`), conferem o servidor entre eles e
terminam com as tabelas do Play iguais às do começo.

A principal: a 0.1.1 falha sem deixar app, banco nem usuário; a 0.1.0 instala
com banco e usuário exclusivos (o usuário do app é recusado no
`aioson_play_online`); o card cria o banco e aplica migrations; a 0.2.0 é
recusada sem banco e, com ele, aplica a migration nova; a senha do app não
aparece em journal, auditoria, log de instalação, logs do app nem `ps`; a
desinstalação leva banco e usuário. Por último sobe um Play próprio da imagem de
release (`BDA_IMAGE`, default `play-online:v0.1.0-bda.1`; `aioson-play-bda` em
`https://play.127-0-0-1.sslip.io:28443`, com um MariaDB só dele e sem
`PLAY_DB_ADMIN_URL`) e roda a conexão externa contra um `extdb` no
`play-image-db`. Esse Play fica de pé no fim; o `aioson-play-image` não é tocado.

A `uninstall-channels` (ciclo de correção QA-BDA-01 e QA-BDA-02) instala o
`db-probe` duas vezes — a segunda com um `aioson_app_db_probe` criado à mão: a
instalação para no conflito sem criar nada, o smoke apaga o conflito e o
"Retry" do cartão de erro conclui, com o log de volta na página e a ida para
`/apps` — e a cada vez o põe no estado que o canal Repositório deixa:
`app_db_probe` no MariaDB do VPS, criado com a credencial do Play. Com o
registro daquela instalação (`install_source` github e
`manifest_snapshot.database`), o modal nomeia `app_db_probe` e a desinstalação o
apaga, auditada, sem tocar no usuário do Play; sem o registro, o mesmo
`DATABASE_URL` aparece como conexão que o Play não criou e o banco sobrevive à
desinstalação.

### Workspace, co-administrador e sessões do painel

O simulado tem workspaces de verdade: `GET /api/workspaces` responde **por
conta**, `PATCH /api/aioson-play/installations/by-id/<id>` grava o vínculo e
`GET .../members` devolve os membros com papel — e recusa com 403 quem não é
dono da instalação nem membro do workspace, como o aioson.com faz. Antes esse
subcaminho respondia `{ ok: true }` para qualquer coisa, e por isso nenhum
co-administrador nascia na simulação.

Contas semeadas por padrão (a senha é irrelevante, o e-mail é a identidade):

| E-mail | Papel no `ws-local` |
|---|---|
| `dono@simulacao.test` | OWNER |
| `admin@simulacao.test` | ADMIN — entra no painel como co-administrador |
| `func@simulacao.test` | MEMBER — usa apps, **não** entra no painel |

Outro conjunto entra por `MARKETPLACE_WORKSPACES` no serviço `marketplace`:

```json
[{"id":"ws-acme","name":"Acme","slug":"acme","owner":"dono@acme.test",
  "members":{"admin@acme.test":"ADMIN"}}]
```

Roteiro de dois usuários (AC-lpw-09, AC-lpw-10, AC-lpw-11, AC-lpw-14):

1. FirstRun com `dono@simulacao.test` → `/firstrun/workspace` → escolher
   **Workspace local** → o painel só segue para `/apps` depois de o simulado
   confirmar o vínculo.
2. Conferir no banco que o vínculo tem coluna própria e não comeu o hostname:
   ```bash
   docker compose exec vps mysql -N -B -e \
     "select project_id, vps_hostname from aioson_play_online.installations;"
   # ws-local   <hostname da máquina>
   ```
3. Configurações mostra **Workspace vinculado** com os três membros, e a linha
   `Hostname do VPS` continua ali ao lado (AC-lpw-11).
4. Sair e entrar com `admin@simulacao.test`: entra como co-administrador. Com
   `estranho@simulacao.test`, `/login/ownership-rejection` e um
   `panel_login_rejected` na auditoria.
5. Como co-administrador, abrir **Configurações**: a página abre inteira —
   instalação, aparência, workspace, contagens, runtime. O que não aparece para
   ele é o card **Sessões do painel**, que é do dono da instalação. (Por uma
   rodada a leitura desse card redirecionava do corpo da página e levava o
   co-administrador junto: ele clicava em Configurações e lia "Este Play Online
   já tem dono" — QA-LPW-01.)
6. De volta como dono, em Configurações › **Sessões do painel**, revogar a
   sessão do co-administrador — a linha o nomeia pelo e-mail, não por um id
   opaco. A próxima navegação dele cai no login (AC-lpw-14). A sessão em curso
   do próprio dono não tem botão — para essa o caminho é Sair.

O passo 6 precisa de **dois navegadores**: o cookie de sessão é HttpOnly e num
navegador só o login do co-administrador substitui o do dono, então não sobra
quem sofra o corte. Dois Chrome com `--user-data-dir` diferentes resolvem.

Vínculo que falha também é exercitável: `docker compose stop marketplace`,
tentar vincular, e a tela mostra o erro **sem** navegar e sem gravar nada.

#### Replay automatizado (RG-smoke)

Os quatro roteiros de `.aioson/qa/walkthroughs/licenca-por-workspace/` cobrem
essa travessia inteira, intercalados entre os dois navegadores. Quem os roda na
ordem, sobe os Chrome com `--ignore-certificate-errors` em perfis próprios e
zera o estado antes é o critério `RG-migrate`/`RG-boot`/`RG-smoke` do harness:

```bash
node apps/core/scripts/harness-smoke-licenca-por-workspace.mjs
```

Ele desinstala o `paid-deck` de uma rodada anterior e apaga sessões,
tentativas de login e a instalação — o roteiro 1 começa na FirstRun de
propósito. Rodar os roteiros à mão, um a um, exige a mesma preparação e a mesma
ordem: `workspace-coadmin-and-entitlement` (dono) → `coadmin-opens-settings`
(co-adm) → `owner-revokes-coadmin-session` (dono) → `coadmin-cut-on-next-request`
(co-adm).

### Direito herdado do workspace

A empresa compra o app uma vez e a equipe usa. No simulado a compra da empresa
é uma rota própria, separada da assinatura pessoal:

```bash
DONO=$(curl -s -X POST -H 'content-type: application/json' \
  -d '{"email":"dono@simulacao.test"}' \
  http://localhost:15080/api/app-auth/token | jq -r .bearer)

# a empresa assina — todo membro do ws-local passa a ter direito
curl -X POST   -H "Authorization: Bearer $DONO" \
  http://localhost:15080/api/workspaces/ws-local/apps/paid-deck/subscription
# e cancela — o direito vira `expired`, não `missing` (AC-lpw-12)
curl -X DELETE -H "Authorization: Bearer $DONO" \
  http://localhost:15080/api/workspaces/ws-local/apps/paid-deck/subscription
```

Com a assinatura ativa, `func@simulacao.test` — que não comprou nada — vê
`paid-deck` como `active` no catálogo e baixa o build; `estranho@simulacao.test`,
que não é membro, leva `403 app_subscription_required`. O modo
`GET /__mode/workspace_active` faz o mesmo atalho sem montar compra nenhuma,
para o roteiro do funcionário.

Roteiro de dois usuários (AC-lpw-01, AC-lpw-02, AC-lpw-12):

1. Como dono, assinar `paid-deck` **pelo workspace** (comando acima).
2. Entrar no painel com a conta do membro e instalar `paid-deck` até `running`:
   catálogo lista, download entrega, nenhuma compra pessoal envolvida.
3. Cancelar a assinatura do workspace e tentar **atualizar** o app: a recusa diz
   "assinatura vencida" (renovar), texto diferente de "assine para instalar".
4. A instância que já está no ar **continua servindo** (RULE-lpw-09) — só a
   oferta de atualização some.

### Assentos: esgotar e liberar um dispositivo

O simulado modela assento por `(licença, dispositivo)`, com o dono do assento
gravado. São 3 assentos por compra (`MARKETPLACE_MAX_DEVICES` muda o número, mas
o padrão é o de produção — RULE-lpw-03).

```bash
tok() { curl -s -X POST -H 'content-type: application/json' \
  -d "{\"email\":\"$1\"}" http://localhost:15080/api/app-auth/token | jq -r .bearer; }
seat() { curl -s -X POST -H "Authorization: Bearer $1" -H 'content-type: application/json' \
  -d "{\"app_slug\":\"paid-deck\",\"device_id\":\"$2\"}" \
  http://localhost:15080/api/licenses/activate; }

DONO=$(tok dono@simulacao.test); ADMIN=$(tok admin@simulacao.test); FUNC=$(tok func@simulacao.test)
curl -X POST -H "Authorization: Bearer $DONO" \
  http://localhost:15080/api/workspaces/ws-local/apps/paid-deck/subscription

seat "$FUNC" maquina-func     # assento 1, em nome do funcionário
seat "$ADMIN" maquina-admin   # assento 2
seat "$DONO" maquina-dono     # assento 3
seat "$ADMIN" maquina-nova    # 409 seat_limit, nomeando o limite e os dispositivos
```

O que o roteiro prova (AC-lpw-03, AC-lpw-04, RULE-lpw-10):

- a mesma máquina ativando duas vezes continua ocupando **um** assento;
- `GET /api/licenses/me` mostra ao membro **só os dispositivos dele**, mas a
  contagem `devices_in_use` continua completa — é ela que explica o limite;
- `POST /api/licenses/release-seat` no dispositivo de um colega responde
  `403 seat_not_yours`; no próprio, libera e a máquina seguinte entra.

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

## Bancada Plain OS (play-desktop-vps-bridge)

Uma VPS de entrada como a hospedagem entrega: Ubuntu 24.04 com systemd, sshd e
root com senha, sem Docker, sem banco e sem PM2. A bancada acima já vem com
MariaDB e PM2 e seria recusada como servidor sujo; esta é a que o instalador
conduzido pelo Play desktop aceita. O próprio instalador instala o Docker Engine
lá dentro (Docker em Docker), por isso o contêiner é privilegiado e o
`/var/lib/docker` mora num volume.

| Contêiner | Papel |
|---|---|
| `aioson-plain-os` | a VPS (`vps-bench` na rede da bancada, SSH em `127.0.0.1:2222`) |
| `aioson-play-desktop` | o computador da pessoa: `ssh` com senha ou com a chave do Play, túneis `ssh -L` e a varredura de portas de fora |
| `aioson-bench-registry` | o registro local para onde o `build-release.mjs` publica (`127.0.0.1:5000`) |
| `aioson-plain-registry-port` | `127.0.0.1:5000` dentro da VPS, repassado ao registro: as referências fixadas são `localhost:5000/...@sha256:...` e a conferência de servidor limpo só vê uma escuta no loopback |
| `aioson-bench-releases` | serve `dist/bench-release` (instalador e manifesto) em `http://bench-releases:8080` |

O simulador do aioson.com é o `aioson-marketplace` do `docker-compose.yml`
(rede externa `aioson-play-online`, `127.0.0.1:15080` no host); ele emite o
código de entrega e o painel o troca na etapa "Ligando à sua conta".

```bash
docker compose -f docker/dev-vps/docker-compose.plain.yml up -d --build

# mede a VPS limpa, constrói core, painel e proxy de docker/vps/, publica no
# registro local, monta o instalador e o manifesto em dist/bench-release
node scripts/testing/vps-bridge-bench.mjs --scenario=build

# RG-migrate: o `migrate` da imagem do core contra MariaDB e PostgreSQL novos
node scripts/testing/vps-bridge-bench.mjs --scenario=migrate

# a instalação conduzida do §3, com a sessão derrubada no meio (RG-boot)
node scripts/testing/vps-bridge-bench.mjs --scenario=install

# GET /status pelo túnel com e sem a credencial (RG-smoke)
node scripts/testing/vps-bridge-bench.mjs --scenario=api

# falhas: depois do docker, dpkg travado, sistema e servidor fora da lista,
# código vencido e marca de outra conta, cada uma com o código do §6
node scripts/testing/vps-bridge-bench.mjs --scenario=resume

# proteção: varredura completa, bloqueio de quem erra a senha, chave e túneis
node scripts/testing/vps-bridge-bench.mjs --scenario=protect
```

Cada cenário recria a VPS do zero quando precisa de uma limpa (`install`,
`resume`, `build`); `api` e `protect` leem a VPS que o `install` deixou. A
evidência fica em `.aioson/qa/walkthroughs/play-desktop-vps-bridge/bench/`.

As listas da release da bancada (`dist/bench-release/lists.json`) são as do
`scripts/release/measured-lists.json` com os pacotes e serviços medidos nesta
imagem limpa. Elas servem só à bancada: uma release pública (`--public`) recusa
listas que não foram medidas numa VPS real de cada sistema.
