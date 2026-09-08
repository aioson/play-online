# Modo hospedagem

O "Criar meu Play" do aioson.com, do lado de quem hospeda.

Três containers sobem aqui — a **borda**, a **API** e o **diretório** — e nenhum
deles é a instância de um cliente. Cada Play hospedado é um container irmão,
criado pela API no daemon do host com `--restart unless-stopped`, com banco,
volumes e processos próprios (RULE-cloud-05). É por isso que parar o modo
hospedagem não tira nenhum cliente do ar (RULE-cloud-07): o que para é a
capacidade de criar, suspender e remover, não a de servir.

```
                    *.play.aioson.com                  Docker
  navegador ─────────────► [ edge ] ──── host ───► [ aioson-tenant-cliente ]
                              │  ▲                        │
                     ask/páginas │ rotas                  └── [ …-cliente-db ]
                              ▼  │
                        [ hosting-api ] ──── docker.sock ──► cria os irmãos
                              │
                        [ hosting-db ]   (só referências)
```

| Serviço | Imagem | O que faz |
|---|---|---|
| `edge` | `caddy:2.7.6` | Termina TLS, roteia por host, emite certificado sob demanda perguntando à API. Publica 80/443. |
| `hosting-api` | a release | Provisiona, suspende, retoma e remove instâncias; responde `ask`, a página de bloqueio e a "Play não encontrado"; reconcilia o diretório a cada minuto. |
| `hosting-db` | `mariadb:11` | O diretório de tenants: conta, slug, containers, volumes e hostnames. Nenhum dado de cliente. |
| `docker-cli` | `docker:27-cli` | Roda uma vez e sai: deixa o cliente Docker num volume que a API monta. |

## Antes de subir

1. **Docker** com acesso ao socket (`/var/run/docker.sock`) — é o daemon do host
   que hospeda as instâncias.
2. **A imagem da release**, construída ou baixada:

   ```bash
   docker build -f ../release/Dockerfile \
     --build-arg PLAY_RELEASE_VERSION=v0.1.0 \
     -t play-online:v0.1.0 ../..
   ```

3. **A rede de controle** (`HOSTING_DOCKER_NETWORK`, por padrão
   `aioson-hosting`) é criada pelo próprio compose: só borda, API e diretório
   vivem nela, e é nela — e só nela — que a admin API da borda (porta 2019, sem
   autenticação) ouve: a borda descobre o próprio endereço nessa rede no boot e
   liga o listener a ele, então as redes de tenant anexadas depois ganham
   interface mas nenhum listener.

   Nenhuma instância de cliente entra na rede de controle. Cada tenant nasce numa
   rede só dele (`aioson-tenant-<slug>-net`) junto do próprio banco, e o
   provisionador anexa a essa rede exatamente dois containers do operador: a
   **borda**, para rotear, e a **API**, porque a sonda de saúde fala direto com
   a instância. É assim que o operador alcança todo tenant, nenhum tenant
   alcança outro, e nenhum tenant alcança a admin da borda (RULE-cloud-05).
   Os nomes vêm de `HOSTING_EDGE_CONTAINER` e `HOSTING_API_CONTAINER`, que o
   compose já preenche.

   A rede é declarada como externa de propósito. Se você também usa o
   `docker/dev-vps` (que cria uma rede com este mesmo nome), suba o `dev-vps`
   **primeiro** e pule este passo — um compose se recusa a adotar uma rede que
   outro projeto criou.

4. **DNS**: um registro curinga `*.<base>` (e `<base>`, se quiser) apontando
   para o IP da borda, mais o nome que você vai usar como `HOSTING_EDGE_TARGET`.
   Com `HOSTING_BASE_DOMAIN=play.aioson.com`:

   | Nome | Tipo | Valor |
   |---|---|---|
   | `*.play.aioson.com` | A / AAAA | IP da borda |
   | `*.cliente.play.aioson.com` | — | coberto pelo curinga acima em servidores que aceitam curinga aninhado; se o seu não aceita, crie `*.<slug>.play.aioson.com` por cliente |
   | `edge.play.aioson.com` | A / AAAA | IP da borda (o alvo do CNAME dos clientes) |

5. **Uma conta de operador no aioson.com**, cujo bearer a API usa para pedir o
   token de provisionamento em nome de cada cliente.

## Subir

```bash
cp .env.example .env
$EDITOR .env                 # bearer, domínio base, chave da API, senhas
docker compose up -d
docker compose exec hosting-api \
  pnpm --filter @aioson-play-online/hosting prisma:migrate:deploy
docker compose logs -f hosting-api
```

As migrations do diretório são um passo à parte, e só na primeira vez. Até elas
rodarem a API sobe e serve as páginas da borda, mas cada passada do
reconciliador registra um erro de tabela ausente — é o sintoma de ter pulado o
passo.

Confira:

```bash
docker compose exec hosting-api curl -fsS http://127.0.0.1:5191/health
curl -sI http://<qualquer-nome>.play.aioson.com   # → 404 "Play não encontrado"
```

## Criar, suspender, retomar e remover

Pela CLI, de dentro do container (é lá que estão o banco, o socket e a
configuração):

```bash
cd /caminho/para/docker/hosting
alias play-hosting='docker compose exec hosting-api node apps/hosting/dist/cli/index.js'

play-hosting tenant-create --account-email=cliente@example.com
play-hosting tenant-list
play-hosting tenant-suspend cliente --reason="pagamento em atraso"
play-hosting tenant-resume cliente
play-hosting tenant-remove cliente --confirm=cliente
play-hosting reconcile
```

O que cada uma promete:

- **`tenant-create`** é idempotente por conta: chamar de novo para o mesmo
  cliente devolve o Play que já existe, não um segundo (RULE-cloud-12). Se um
  passo falhar, o rollback desfaz tudo o que tinha subido e a linha fica em
  `failed` com o motivo — nunca uma instância fantasma.
- **`tenant-suspend`** troca as rotas pela página de bloqueio **antes** de
  esperar, e só então aguarda a instância dizer que não está no meio de uma
  instalação (até 10 min, BR-cloud-17). Se o prazo estourar, as rotas voltam e a
  suspensão simplesmente não aconteceu.
- **`tenant-resume`** faz o inverso, na ordem inversa: container primeiro, rotas
  depois.
- **`tenant-remove`** exige o slug digitado em `--confirm`. Sem ele nada
  acontece: nem rota, nem container, nem linha. Com ele, os volumes vão junto —
  o modo hospedagem não guarda cópia (RULE-cloud-08).

A mesma coisa pela API (é o que o dashboard do aioson.com chama), de dentro da
rede e com a chave:

```bash
curl -sX POST http://hosting-api:5191/tenants \
  -H "x-hosting-api-key: $HOSTING_API_KEY" -H 'content-type: application/json' \
  -d '{"account_id":"acc_1","account_email":"cliente@example.com"}'
# 201 = criado agora; 200 = já existia

curl -s http://hosting-api:5191/tenants/cliente -H "x-hosting-api-key: $HOSTING_API_KEY"
curl -sX POST http://hosting-api:5191/tenants/cliente/suspend \
  -H "x-hosting-api-key: $HOSTING_API_KEY" -H 'content-type: application/json' \
  -d '{"reason":"pagamento em atraso"}'          # 423 = instalação em curso
curl -sX POST http://hosting-api:5191/tenants/cliente/resume -H "x-hosting-api-key: $HOSTING_API_KEY"
curl -sX DELETE http://hosting-api:5191/tenants/cliente \
  -H "x-hosting-api-key: $HOSTING_API_KEY" -H 'content-type: application/json' \
  -d '{"confirm":"cliente"}'                     # 409 se o confirm não bater
```

## O domínio próprio do cliente

O cliente conecta o domínio dele **dentro do painel da própria instância**, como
faria num VPS: o painel mostra o CNAME a criar (o `HOSTING_EDGE_TARGET` que você
configurou), o cliente cria, e o reconciliador lê o novo hostname na sonda da
instância, grava no diretório e republica a rota. Do primeiro acesso em diante a
borda pede o certificado para aquele nome — e só para ele.

Nenhum certificado é emitido para um nome que não esteja no diretório: a borda
pergunta a `GET /edge/ask?domain=` antes de cada emissão, e a resposta é sim
apenas para um host que algum tenant registrou ou para algo dentro do espaço
`*.<slug>.<base>` de um tenant (RULE-cloud-13). Um domínio apontado para a borda
por quem não é cliente recebe "Play não encontrado" e nenhuma emissão.

## Parar o modo hospedagem

```bash
docker stop hosting-api      # os Plays seguem no ar; a borda também
docker start hosting-api     # ao voltar, o diretório é reconciliado
```

Vale para a stack inteira: parando também a borda, os containers dos clientes
continuam rodando — perdem o endereço público até a borda voltar, e as rotas
voltam sozinhas na primeira passada do reconciliador.

## Simulação local

Dá para exercitar o fluxo inteiro numa máquina só, sem domínio e sem aioson.com,
usando o marketplace simulado do `docker/dev-vps` e `*.127-0-0-1.sslip.io` — que
resolve para 127.0.0.1 sem tocar no `hosts`.

```bash
# 1. o marketplace simulado e o VPS (que hospeda o Auth de bancada em
#    aioson-vps:3001). Sobem antes: é o dev-vps que cria a rede `aioson-play-online`
#    de bancada, na qual a API (pelo docker-compose.sim.yml) e as instâncias
#    (por HOSTING_TENANT_NETWORKS) entram para achar os dois.
cd ../dev-vps && docker compose up -d marketplace vps && cd ../hosting

# 2. a borda com o emissor interno: ACME não valida um nome que aponta para
#    127.0.0.1, e sem esta troca nenhum https abre
jq '.apps.tls.automation.policies[0].issuers = [{"module":"internal"}]' \
  edge.json > edge.simulation.json

# 3. o .env da simulação
cat >> .env <<'EOF'
HOSTING_BASE_DOMAIN=127-0-0-1.sslip.io
HOSTING_EDGE_TARGET=edge.127-0-0-1.sslip.io
HOSTING_AIOSON_COM_URL=http://marketplace:8080
HOSTING_EDGE_CONFIG=./edge.simulation.json
HOSTING_HTTP_PORT=8080
HOSTING_HTTPS_PORT=8443
# A instância também precisa alcançar o marketplace e o Auth de bancada: os dois
# só respondem por nome dentro da rede compartilhada. É bancada, não produção —
# em produção esta variável fica vazia e o tenant não entra em rede nenhuma além
# da dele.
HOSTING_TENANT_NETWORKS=aioson-play-online
HOSTING_TENANT_AUTH_URL=https://auth.127-0-0-1.sslip.io
HOSTING_TENANT_AUTH_INTERNAL_URL=http://aioson-vps:3001
EOF

# 4. a stack, com a API também na rede de bancada
docker compose -f docker-compose.yml -f docker-compose.sim.yml up -d
docker compose exec hosting-api \
  pnpm --filter @aioson-play-online/hosting prisma:migrate:deploy
```

E então, com `play-hosting` como no alias acima:

```bash
play-hosting tenant-create --account-email=cliente@example.com
# → https://cliente.127-0-0-1.sslip.io  (porta 8443)

curl -k https://cliente.127-0-0-1.sslip.io:8443/login   # o painel v1, o mesmo do VPS
curl -k https://nao-existe.127-0-0-1.sslip.io:8443/     # "Play não encontrado"
```

No navegador, `https://cliente.127-0-0-1.sslip.io:8443` abre o painel v1 com o
mesmo login do aioson.com; instale um app FREE pelo Catálogo e ele responde em
`https://<app>.cliente.127-0-0-1.sslip.io:8443`. O aviso de certificado é
esperado: o emissor é o interno.

`edge.simulation.json` é um arquivo local de bancada — apague depois, ele não
faz parte do repositório.

Se o serviço `vps` do `dev-vps` também estiver de pé, ele já ocupa 80/443 no
host; é por isso que a simulação publica a borda em 8080/8443.

## Quando algo não vai

| Sintoma | Onde olhar |
|---|---|
| "Play não encontrado" num tenant que existe | A borda perdeu as rotas (reinício com volume novo). `play-hosting reconcile` republica; o reconciliador faria isso sozinho em até 60 s. |
| O certificado não sai | `docker compose exec hosting-api curl -s -o /dev/null -w '%{http_code}' 'http://127.0.0.1:5191/edge/ask?domain=<host>'` — 200 é sim, 404 é não. 404 significa que o hostname não está no diretório: confira o CNAME e espere uma passada do reconciliador. |
| `401` na API | `x-hosting-api-key` ausente ou diferente de `HOSTING_API_KEY`. |
| `423` ao suspender | A instância está no meio de uma instalação de app. Espere e repita; a suspensão não foi aplicada e o Play segue servindo. |
| `hosting-db` reiniciando | `HOSTING_DB_PASSWORD` vazia no `.env`. |
| A API sobe e sai com código 2 | Configuração inválida: a mensagem lista as variáveis a corrigir, uma por linha. |
| `docker: not found` no log da API | O serviço `docker-cli` não terminou. `docker compose up -d docker-cli` e reinicie a API. |
| Um tenant virou `failed` | `play-hosting tenant-list` mostra o motivo (`lastError`). O container sumiu do daemon, ou o provisionamento não completou; um `tenant-create` para a mesma conta limpa os restos e tenta de novo. |

## Nota sobre a chave e as portas

A porta 5191 não é publicada no host: quem fala com a API é a borda, pela rede
interna. As quatro rotas sem chave (`/edge/ask`, `/blocked/:slug`, `/not-found`,
`/health`) são abertas porque o Caddy não tem como mandar header numa pergunta
de TLS sob demanda, e porque uma página de bloqueio atrás de um 401 não seria
uma página. Nenhuma delas nomeia, lista ou conta tenants.
