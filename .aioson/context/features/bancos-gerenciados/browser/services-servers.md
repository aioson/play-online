# Browser walkthrough — services-servers

- Verdict: **PASS** (117/117 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/services-servers.json (sha256 1e6e01c3e025)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/services-servers.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (10 file(s), 1174 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-23 | PASS | 7, 8, 52 |  |
| AC-BGR-20 | PASS | 9, 10, 11, 12, 13, 14, 15, 16, 20, 48, 81, 82 |  |
| AC-BGR-42 | PASS | 20, 21 |  |
| AC-BGR-22 | PASS | 24, 52, 53, 54, 60, 64, 71, 90, 91, 95, 101, 104, 111, 114 |  |
| AC-BGR-21 | PASS | 28, 29, 30, 35, 36, 40, 43, 45, 46, 47, 73, 78, 80 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-server-section][data-install-form="vps"] is visible; css=[data-server-form-note] is not visible; text of css=[data-server-row="panel"] (1): "MariaDB · servidor do Play127.0.0.1:3306 · guarda também o painel e o Authativo10.6.231 banco de app · 32 KB de dadosDet…"; text of css=[data-server-row="panel"] (1): "MariaDB · servidor do Play127.0.0.1:3306 · guarda também o painel e o Authativo10.6.231 banco de app · 32 KB de dadosDet…"; eval → versao-do-servidor; text of css=[data-server-row="panel"] (1): "MariaDB · servidor do Play127.0.0.1:3306 · guarda também o painel e o Authativo10.6.231 banco de app · 32 KB de dadosDet…"; text of css=[data-server-row="mysql"][data-server-state="not_applicable"] (1): "MySQLnão se aplica a este Playnão se aplica—O servidor do Play é MariaDB e atende os apps MySQL. O MySQL só aparece para…"; text of css=[data-server-row="mysql"] (1): "MySQLnão se aplica a este Playnão se aplica—O servidor do Play é MariaDB e atende os apps MySQL. O MySQL só aparece para…"; text of css=[data-server-row="postgresql"][data-server-state="not_installed"] (1): "PostgreSQLpacote postgresql da distribuiçãonão instalado—Apps PostgreSQL usam conexão externa enquanto ele não existirIn…"; text of css=[data-server-row="postgresql"] (1): "PostgreSQLpacote postgresql da distribuiçãonão instalado—Apps PostgreSQL usam conexão externa enquanto ele não existirIn…"; text of css=[data-server-panel-note] (1): "O painel não para nem desinstala este servidorEle guarda o próprio painel e o Auth. Reiniciar derruba o painel por algun…"; eval → 0; css=[data-server-log] is visible; text of css=[data-server-dialog="install"] (1): "Instalar PostgreSQL?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a credencial de administrad…"; text of css=[data-server-dialog="install"] (1): "Instalar PostgreSQL?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a credencial de administrad…"; text of css=[data-server-dialog="install"] (1): "Instalar PostgreSQL?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a credencial de administrad…"; text of css=[data-server-row="postgresql"] + [data-server-job] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote postgresql (the distribution's version)"; text of css=[data-server-row="postgresql"] (1): "PostgreSQL127.0.0.1:5432instalando—"; eval → segue; eval → ok; eval → ok; eval → ok; text of css=[data-server-row="postgresql"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote postgresql (the distribution's version)Inicializando postgresql@14-m…"; text of css=[data-server-row="postgresql"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote postgresql (the distribution's version)Inicializando postgresql@14-m…"; eval → motor-versao-no-ar; text of css=[data-server-row="postgresql"][data-server-state="running"] (1): "PostgreSQL127.0.0.1:5432ativo14.24nenhum banco de app · 1 KB de dadosDetalhes"; text of css=[data-server-drawer="postgresql"] (1): "Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresql/14/mainAdmincredencial cifrada no banco do…"; text of css=[data-server-credential="encrypted"] (1): "credencial cifrada no banco do Play"; text of css=[data-server-drawer="postgresql"] (1): "Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresql/14/mainAdmincredencial cifrada no banco do…"; text of css=[data-reauth-dialog="password"] (1): "Trocar a senha de admin do PostgreSQL?O Play gera uma senha nova, troca no servidor e guarda cifrada no banco do Play. O…"; css=[data-reauth-dialog="password"] is visible; text of css=[data-server-row="postgresql"] (1): "PostgreSQL127.0.0.1:5432ativo14.24nenhum banco de app · 1 KB de dadosDetalhes"; text of css=[data-server-dialog="install"] (1): "Instalar Redis · fila?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a credencial de administr…"; eval → ok; eval → ok; text of css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote redis-server (instance queue)Inicializando redis-server@queue, escut…"; text of css=[data-server-row="redis-queue"] (1): "Redis · fila127.0.0.1:6380 · nunca despeja, AOF a cada segundoativo6.0.161 de 256 MBDetalhes"; css=[data-server-row="redis-queue"] [role="meter"] is visible; text of css=[data-server-error="maxmemory"] (1): "Use um número inteiro de MB."; eval → true; eval → limites-junto-ao-campo; text of css=[data-server-drawer="redis-queue"] (1): "Pacoteredis-server 6.0.16Escuta127.0.0.1:6380 (só local)Dados/var/lib/redis/queueAdmincredencial cifrada no banco do Pla…"; text of css=[data-server-dialog="restart"] (1): "Reiniciar Redis · fila?Os apps conectados reconectam sozinhos em alguns segundos. Os usuários e o teto continuam como es…"; text of css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInicializando redis-server@queue, escutando só em 127.0.0.1Reiniciado."; text of css=[data-server-drawer="redis-queue"] (1): "Pacoteredis-server 6.0.16Escuta127.0.0.1:6380 (só local)Dados/var/lib/redis/queueAdmincredencial cifrada no banco do Pla…"
- Visible result: visible: css=[data-server-section][data-install-form="vps"]; hidden: css=[data-server-form-note]; css=[data-server-row="panel"] contains "MariaDB · servidor do Play"; css=[data-server-row="panel"] contains "guarda também o painel e o Auth"; css=[data-server-row="panel"] contains "de dados"; css=[data-server-row="mysql"][data-server-state="not_applicable"] contains "não se aplica"; css=[data-server-row="mysql"] contains "O servidor do Play é MariaDB e atende os apps MySQL"; css=[data-server-row="postgresql"][data-server-state="not_installed"] contains "não instalado"; css=[data-server-row="postgresql"] contains "Apps PostgreSQL usam conexão externa enquanto ele não existir"; css=[data-server-panel-note] contains "O painel não para nem desinstala este servidor"; visible: css=[data-server-log]; css=[data-server-dialog="install"] contains "pacote postgresql da distribuição"; css=[data-server-dialog="install"] contains "só em 127.0.0.1"; css=[data-server-dialog="install"] contains "MB de memória"; css=[data-server-row="postgresql"] + [data-server-job] contains "Pedido ao auxiliar de instalação"; css=[data-server-row="postgresql"] contains "instalando"; css=[data-server-row="postgresql"] + [data-server-job="succeeded"] contains "Gerando a credencial de administrador e guardando cifrada no banco do Play"; css=[data-server-row="postgresql"] + [data-server-job="succeeded"] contains "Login de prova"; css=[data-server-row="postgresql"][data-server-state="running"] contains "ativo"; css=[data-server-drawer="postgresql"] contains "127.0.0.1:5432 (só local)"; css=[data-server-credential="encrypted"] contains "credencial cifrada no banco do Play"; css=[data-server-drawer="postgresql"] contains "/var/lib/postgresql"; css=[data-reauth-dialog="password"] contains "Os apps não mudam"; visible: css=[data-reauth-dialog="password"]; css=[data-server-row="postgresql"] contains "de dados"; css=[data-server-dialog="install"] contains "instância fila (6380)"; css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] contains "instalado e no ar"; css=[data-server-row="redis-queue"] contains "nunca despeja, AOF a cada segundo"; visible: css=[data-server-row="redis-queue"] [role="meter"]; css=[data-server-error="maxmemory"] contains "Use um número inteiro de MB."; css=[data-server-drawer="redis-queue"] contains "128 MB"; css=[data-server-dialog="restart"] contains "reconectam sozinhos"; css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] contains "Reiniciado."; css=[data-server-drawer="redis-queue"] contains "128 MB"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 505 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 74 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 15 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 66 |
| 4 | wait |  | ok | waited 8000ms | 8015 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 402 |
| 6 | wait css=[data-server-section] |  | ok | css=[data-server-section] is visible | 33 |
| 7 | expect | AC-BGR-23 | ok | css=[data-server-section][data-install-form="vps"] is visible | 5 |
| 8 | expect | AC-BGR-23 | ok | css=[data-server-form-note] is not visible | 4 |
| 9 | expect css=[data-server-row="panel"] | AC-BGR-20 | ok | text of css=[data-server-row="panel"] (1): "MariaDB · servidor do Play127.0.0.1:3306 · guarda também o painel e o Authativo10.6.231 banco de app · 32 KB de dadosDet…" | 22 |
| 10 | expect css=[data-server-row="panel"] | AC-BGR-20 | ok | text of css=[data-server-row="panel"] (1): "MariaDB · servidor do Play127.0.0.1:3306 · guarda também o painel e o Authativo10.6.231 banco de app · 32 KB de dadosDet…" | 2 |
| 11 | eval | AC-BGR-20 | ok | eval → versao-do-servidor | 2 |
| 12 | expect css=[data-server-row="panel"] | AC-BGR-20 | ok | text of css=[data-server-row="panel"] (1): "MariaDB · servidor do Play127.0.0.1:3306 · guarda também o painel e o Authativo10.6.231 banco de app · 32 KB de dadosDet…" | 2 |
| 13 | expect css=[data-server-row="mysql"][data-server-state="not_applica… | AC-BGR-20 | ok | text of css=[data-server-row="mysql"][data-server-state="not_applicable"] (1): "MySQLnão se aplica a este Playnão se aplica—O servidor do Play é MariaDB e atende os apps MySQL. O MySQL só aparece para… | 3 |
| 14 | expect css=[data-server-row="mysql"] | AC-BGR-20 | ok | text of css=[data-server-row="mysql"] (1): "MySQLnão se aplica a este Playnão se aplica—O servidor do Play é MariaDB e atende os apps MySQL. O MySQL só aparece para…" | 3 |
| 15 | expect css=[data-server-row="postgresql"][data-server-state="not_in… | AC-BGR-20 | ok | text of css=[data-server-row="postgresql"][data-server-state="not_installed"] (1): "PostgreSQLpacote postgresql da distribuiçãonão instalado—Apps PostgreSQL usam conexão externa enquanto ele não exist… | 2 |
| 16 | expect css=[data-server-row="postgresql"] | AC-BGR-20 | ok | text of css=[data-server-row="postgresql"] (1): "PostgreSQLpacote postgresql da distribuiçãonão instalado—Apps PostgreSQL usam conexão externa enquanto ele não existirIn…" | 2 |
| 17 | screenshot |  | ok | screenshot services-servers-step-17-services-servers-before.png | 145 |
| 18 | click css=[data-server-row="panel"] [data-server-action="detail"] |  | ok | click css=[data-server-row="panel"] [data-server-action="detail"] | 45 |
| 19 | wait css=[data-server-drawer="panel"] |  | ok | css=[data-server-drawer="panel"] is visible | 203 |
| 20 | expect css=[data-server-panel-note] | AC-BGR-20, AC-BGR-42 | ok | text of css=[data-server-panel-note] (1): "O painel não para nem desinstala este servidorEle guarda o próprio painel e o Auth. Reiniciar derruba o painel por algun…" | 3 |
| 21 | eval | AC-BGR-42 | ok | eval → 0 | 1 |
| 22 | click css=[data-server-action="logs"] |  | ok | click css=[data-server-action="logs"] | 40 |
| 23 | wait css=[data-server-log] |  | ok | css=[data-server-log] is visible | 204 |
| 24 | expect | AC-BGR-22 | ok | css=[data-server-log] is visible | 2 |
| 25 | screenshot |  | ok | screenshot services-servers-step-25-services-servers-panel-drawer.png | 129 |
| 26 | press |  | ok | pressed Escape | 7 |
| 27 | click css=[data-server-row="postgresql"] [data-server-action="inst… |  | ok | click css=[data-server-row="postgresql"] [data-server-action="install"] | 42 |
| 28 | expect css=[data-server-dialog="install"] | AC-BGR-21 | ok | text of css=[data-server-dialog="install"] (1): "Instalar PostgreSQL?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a credencial de administrad…" | 2 |
| 29 | expect css=[data-server-dialog="install"] | AC-BGR-21 | ok | text of css=[data-server-dialog="install"] (1): "Instalar PostgreSQL?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a credencial de administrad…" | 5 |
| 30 | expect css=[data-server-dialog="install"] | AC-BGR-21 | ok | text of css=[data-server-dialog="install"] (1): "Instalar PostgreSQL?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a credencial de administrad…" | 3 |
| 31 | screenshot |  | ok | screenshot services-servers-step-31-services-servers-install-modal.png | 111 |
| 32 | wait |  | ok | waited 800ms | 804 |
| 33 | click css=[data-server-confirm="install"] |  | ok | click css=[data-server-confirm="install"] | 23 |
| 34 | wait css=[data-server-row="postgresql"] + [data-server-job] |  | ok | css=[data-server-row="postgresql"] + [data-server-job] is visible | 306 |
| 35 | expect css=[data-server-row="postgresql"] + [data-server-job] | AC-BGR-21 | ok | text of css=[data-server-row="postgresql"] + [data-server-job] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote postgresql (the distribution's version)" | 1536 |
| 36 | expect css=[data-server-row="postgresql"] | AC-BGR-21 | ok | text of css=[data-server-row="postgresql"] (1): "PostgreSQL127.0.0.1:5432instalando—" | 2 |
| 37 | screenshot |  | ok | screenshot services-servers-step-37-services-servers-installing.png | 104 |
| 38 | reload |  | ok | reloaded | 270 |
| 39 | wait css=[data-server-row="postgresql"] |  | ok | css=[data-server-row="postgresql"] is visible | 62 |
| 40 | eval | AC-BGR-21 | ok | eval → segue | 3 |
| 41 | eval |  | ok | eval → ok | 23134 |
| 42 | eval |  | ok | eval → ok | 3 |
| 43 | eval | AC-BGR-21 | ok | eval → ok | 1 |
| 44 | wait css=[data-server-row="postgresql"] + [data-server-job="succe… |  | ok | css=[data-server-row="postgresql"] + [data-server-job="succeeded"] is visible | 5 |
| 45 | expect css=[data-server-row="postgresql"] + [data-server-job="succe… | AC-BGR-21 | ok | text of css=[data-server-row="postgresql"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote postgresql (the distribution's version)Inicializando postgresql@14-… | 26 |
| 46 | expect css=[data-server-row="postgresql"] + [data-server-job="succe… | AC-BGR-21 | ok | text of css=[data-server-row="postgresql"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote postgresql (the distribution's version)Inicializando postgresql@14-… | 5 |
| 47 | eval | AC-BGR-21 | ok | eval → motor-versao-no-ar | 2 |
| 48 | expect css=[data-server-row="postgresql"][data-server-state="runnin… | AC-BGR-20 | ok | text of css=[data-server-row="postgresql"][data-server-state="running"] (1): "PostgreSQL127.0.0.1:5432ativo14.24nenhum banco de app · 1 KB de dadosDetalhes" | 3 |
| 49 | screenshot |  | ok | screenshot services-servers-step-49-services-servers-postgresql-installed.png | 97 |
| 50 | click css=[data-server-row="postgresql"] [data-server-action="deta… |  | ok | click css=[data-server-row="postgresql"] [data-server-action="detail"] | 51 |
| 51 | wait css=[data-server-drawer="postgresql"] |  | ok | css=[data-server-drawer="postgresql"] is visible | 215 |
| 52 | expect css=[data-server-drawer="postgresql"] | AC-BGR-22, AC-BGR-23 | ok | text of css=[data-server-drawer="postgresql"] (1): "Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresql/14/mainAdmincredencial cifrada no banco do…" | 4 |
| 53 | expect css=[data-server-credential="encrypted"] | AC-BGR-22 | ok | text of css=[data-server-credential="encrypted"] (1): "credencial cifrada no banco do Play" | 3 |
| 54 | expect css=[data-server-drawer="postgresql"] | AC-BGR-22 | ok | text of css=[data-server-drawer="postgresql"] (1): "Pacotepostgresql 14.24Escuta127.0.0.1:5432 (só local)Dados/var/lib/postgresql/14/mainAdmincredencial cifrada no banco do…" | 3 |
| 55 | click css=[data-server-action="logs"] |  | ok | click css=[data-server-action="logs"] | 52 |
| 56 | wait css=[data-server-log] |  | ok | css=[data-server-log] is visible | 204 |
| 57 | screenshot |  | ok | screenshot services-servers-step-57-services-servers-postgresql-drawer.png | 113 |
| 58 | click css=[data-server-action="change-password"] |  | ok | click css=[data-server-action="change-password"] | 29 |
| 59 | wait css=[data-reauth-dialog="password"] |  | ok | css=[data-reauth-dialog="password"] is visible | 43 |
| 60 | expect css=[data-reauth-dialog="password"] | AC-BGR-22 | ok | text of css=[data-reauth-dialog="password"] (1): "Trocar a senha de admin do PostgreSQL?O Play gera uma senha nova, troca no servidor e guarda cifrada no banco do Play. O…" | 3 |
| 61 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 11 |
| 62 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 54 |
| 63 | wait css=[data-reauth-error] |  | ok | css=[data-reauth-error] is visible | 104 |
| 64 | expect | AC-BGR-22 | ok | css=[data-reauth-dialog="password"] is visible | 2 |
| 65 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 10 |
| 66 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 39 |
| 67 | wait |  | ok | "Senha de admin do PostgreSQL trocada." appeared | 200 |
| 68 | press |  | ok | pressed Escape | 15 |
| 69 | reload |  | ok | reloaded | 383 |
| 70 | wait css=[data-server-row="postgresql"] |  | ok | css=[data-server-row="postgresql"] is visible | 237 |
| 71 | expect css=[data-server-row="postgresql"] | AC-BGR-22 | ok | text of css=[data-server-row="postgresql"] (1): "PostgreSQL127.0.0.1:5432ativo14.24nenhum banco de app · 1 KB de dadosDetalhes" | 29 |
| 72 | click css=[data-server-row="redis-queue"] [data-server-action="ins… |  | ok | click css=[data-server-row="redis-queue"] [data-server-action="install"] | 67 |
| 73 | expect css=[data-server-dialog="install"] | AC-BGR-21 | ok | text of css=[data-server-dialog="install"] (1): "Instalar Redis · fila?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a credencial de administr…" | 4 |
| 74 | wait |  | ok | waited 800ms | 812 |
| 75 | click css=[data-server-confirm="install"] |  | ok | click css=[data-server-confirm="install"] | 54 |
| 76 | wait css=[data-server-row="redis-queue"] + [data-server-job] |  | ok | css=[data-server-row="redis-queue"] + [data-server-job] is visible | 827 |
| 77 | eval |  | ok | eval → ok | 11073 |
| 78 | eval | AC-BGR-21 | ok | eval → ok | 2 |
| 79 | wait css=[data-server-row="redis-queue"] + [data-server-job="succ… |  | ok | css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] is visible | 5 |
| 80 | expect css=[data-server-row="redis-queue"] + [data-server-job="succ… | AC-BGR-21 | ok | text of css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote redis-server (instance queue)Inicializando redis-server@queue, esc… | 5 |
| 81 | expect css=[data-server-row="redis-queue"] | AC-BGR-20 | ok | text of css=[data-server-row="redis-queue"] (1): "Redis · fila127.0.0.1:6380 · nunca despeja, AOF a cada segundoativo6.0.161 de 256 MBDetalhes" | 5 |
| 82 | expect | AC-BGR-20 | ok | css=[data-server-row="redis-queue"] [role="meter"] is visible | 3 |
| 83 | screenshot |  | ok | screenshot services-servers-step-83-services-servers-redis-queue.png | 103 |
| 84 | click css=[data-server-row="redis-queue"] [data-server-action="det… |  | ok | click css=[data-server-row="redis-queue"] [data-server-action="detail"] | 48 |
| 85 | wait css=[data-server-drawer="redis-queue"] |  | ok | css=[data-server-drawer="redis-queue"] is visible | 212 |
| 86 | click css=[data-server-action="set-maxmemory"] |  | ok | click css=[data-server-action="set-maxmemory"] | 64 |
| 87 | wait css=[data-server-dialog="maxmemory"] |  | ok | css=[data-server-dialog="maxmemory"] is visible | 10 |
| 88 | fill css=[data-server-field="maxmemory"] |  | ok | filled css=[data-server-field="maxmemory"] with "12.5" | 19 |
| 89 | click css=[data-server-confirm="maxmemory"] |  | ok | click css=[data-server-confirm="maxmemory"] | 39 |
| 90 | expect css=[data-server-error="maxmemory"] | AC-BGR-22 | ok | text of css=[data-server-error="maxmemory"] (1): "Use um número inteiro de MB." | 5 |
| 91 | eval | AC-BGR-22 | ok | eval → true | 2 |
| 92 | fill css=[data-server-field="maxmemory"] |  | ok | filled css=[data-server-field="maxmemory"] with "0" | 16 |
| 93 | click css=[data-server-confirm="maxmemory"] |  | ok | click css=[data-server-confirm="maxmemory"] | 51 |
| 94 | wait css=[data-server-error="maxmemory"] |  | ok | css=[data-server-error="maxmemory"] is visible | 99 |
| 95 | eval | AC-BGR-22 | ok | eval → limites-junto-ao-campo | 2 |
| 96 | screenshot |  | ok | screenshot services-servers-step-96-services-servers-maxmemory-error.png | 109 |
| 97 | fill css=[data-server-field="maxmemory"] |  | ok | filled css=[data-server-field="maxmemory"] with "128" | 14 |
| 98 | click css=[data-server-confirm="maxmemory"] |  | ok | click css=[data-server-confirm="maxmemory"] | 50 |
| 99 | wait |  | ok | "agora em 128 MB" appeared | 218 |
| 100 | wait |  | ok | waited 1500ms | 1510 |
| 101 | expect css=[data-server-drawer="redis-queue"] | AC-BGR-22 | ok | text of css=[data-server-drawer="redis-queue"] (1): "Pacoteredis-server 6.0.16Escuta127.0.0.1:6380 (só local)Dados/var/lib/redis/queueAdmincredencial cifrada no banco do Pla…" | 4 |
| 102 | click css=[data-server-action="restart-from-drawer"] |  | ok | click css=[data-server-action="restart-from-drawer"] | 33 |
| 103 | wait css=[data-server-dialog="restart"] |  | ok | css=[data-server-dialog="restart"] is visible | 3 |
| 104 | expect css=[data-server-dialog="restart"] | AC-BGR-22 | ok | text of css=[data-server-dialog="restart"] (1): "Reiniciar Redis · fila?Os apps conectados reconectam sozinhos em alguns segundos. Os usuários e o teto continuam como es…" | 2 |
| 105 | screenshot |  | ok | screenshot services-servers-step-105-services-servers-restart-modal.png | 101 |
| 106 | wait |  | ok | waited 800ms | 801 |
| 107 | click css=[data-server-confirm="restart"] |  | ok | click css=[data-server-confirm="restart"] | 38 |
| 108 | wait |  | ok | "Reiniciando Redis · fila" appeared | 93 |
| 109 | press |  | ok | pressed Escape | 9 |
| 110 | wait css=[data-server-row="redis-queue"] + [data-server-job="succ… |  | ok | css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] is visible | 2384 |
| 111 | expect css=[data-server-row="redis-queue"] + [data-server-job="succ… | AC-BGR-22 | ok | text of css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInicializando redis-server@queue, escutando só em 127.0.0.1Reiniciado." | 2 |
| 112 | click css=[data-server-row="redis-queue"] [data-server-action="det… |  | ok | click css=[data-server-row="redis-queue"] [data-server-action="detail"] | 27 |
| 113 | wait css=[data-server-drawer="redis-queue"] |  | ok | css=[data-server-drawer="redis-queue"] is visible | 205 |
| 114 | expect css=[data-server-drawer="redis-queue"] | AC-BGR-22 | ok | text of css=[data-server-drawer="redis-queue"] (1): "Pacoteredis-server 6.0.16Escuta127.0.0.1:6380 (só local)Dados/var/lib/redis/queueAdmincredencial cifrada no banco do Pla…" | 2 |
| 115 | press |  | ok | pressed Escape | 7 |
| 116 | screenshot |  | ok | screenshot services-servers-step-116-services-servers-final.png | 109 |

## Network: 198 requests, 116 failed

