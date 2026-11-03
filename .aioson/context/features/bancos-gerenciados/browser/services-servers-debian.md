# Browser walkthrough — services-servers-debian

- Verdict: **PASS** (70/70 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/services-servers-debian.json (sha256 96bcf8417032)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/services-servers-debian.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (5 file(s), 468 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-23 | PASS | 8, 33 |  |
| AC-BGR-20 | PASS | 9, 10, 11, 12, 13, 14, 18, 42, 43 |  |
| AC-BGR-42 | PASS | 18, 60, 63, 64, 68 |  |
| AC-BGR-21 | PASS | 21, 22, 27, 29, 41 |  |
| AC-BGR-22 | PASS | 33, 34, 35, 48, 55 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-server-section][data-install-form="vps"] is visible; text of css=[data-server-row="panel"] (1): "PostgreSQL · servidor do Play127.0.0.1:5432 · guarda também o painel e o Authativo15.19nenhum banco de app · 0 KB de dad…"; text of css=[data-server-row="panel"] (1): "PostgreSQL · servidor do Play127.0.0.1:5432 · guarda também o painel e o Authativo15.19nenhum banco de app · 0 KB de dad…"; eval → versao-do-servidor; text of css=[data-server-row="postgresql"][data-server-state="not_applicable"] (1): "PostgreSQLnão se aplica a este Playnão se aplica—É o servidor do painel; os apps PostgreSQL ganham banco nele."; text of css=[data-server-row="mysql"][data-server-state="not_installed"] (1): "MySQL (MariaDB desta distribuição)pacote mariadb-server (o MySQL desta distribuição)não instalado—Instalar"; text of css=[data-server-row="mysql"] (1): "MySQL (MariaDB desta distribuição)pacote mariadb-server (o MySQL desta distribuição)não instalado—Instalar"; text of css=[data-server-panel-note] (1): "O painel não para nem desinstala este servidorEle guarda o próprio painel e o Auth. Reiniciar derruba o painel por algun…"; text of css=[data-server-dialog="install"] (1): "Instalar MySQL (MariaDB desta distribuição)?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a c…"; text of css=[data-server-dialog="install"] (1): "Instalar MySQL (MariaDB desta distribuição)?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a c…"; eval → ok; eval → ok; eval → ok; eval → mariadb-no-ar; text of css=[data-server-drawer="mysql"] (1): "Pacotemariadb-server 10.11.18Escuta127.0.0.1:3306 (só local)Dados/var/lib/mysqlAdmincredencial cifrada no banco do PlayA…"; text of css=[data-server-drawer="mysql"] (1): "Pacotemariadb-server 10.11.18Escuta127.0.0.1:3306 (só local)Dados/var/lib/mysqlAdmincredencial cifrada no banco do PlayA…"; text of css=[data-server-credential="encrypted"] (1): "credencial cifrada no banco do Play"; eval → ok; eval → ok; text of css=[data-server-row="redis-cache"] (1): "Redis · cache127.0.0.1:6379 · LRU, sem persistênciaativo7.0.151 de 256 MBDetalhes"; css=[data-server-row="redis-cache"] [role="meter"] is visible; text of css=[data-server-dialog="restart"] (1): "Reiniciar Redis · cache?Os apps conectados reconectam sozinhos em alguns segundos. Os usuários e o teto continuam como e…"; text of css=[data-server-row="redis-cache"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInicializando redis-server@cache, escutando só em 127.0.0.1Reiniciado."; eval → true; eval → ok; text of css=[data-server-row="mysql"] (1): "MySQL (MariaDB desta distribuição)pacote mariadb-server (o MySQL desta distribuição)desinstalado · dados guardados—Os da…"; eval → ok
- Visible result: visible: css=[data-server-section][data-install-form="vps"]; css=[data-server-row="panel"] contains "PostgreSQL · servidor do Play"; css=[data-server-row="panel"] contains "127.0.0.1:5432 · guarda também o painel e o Auth"; css=[data-server-row="postgresql"][data-server-state="not_applicable"] contains "É o servidor do painel; os apps PostgreSQL ganham banco nele."; css=[data-server-row="mysql"][data-server-state="not_installed"] contains "MySQL (MariaDB desta distribuição)"; css=[data-server-row="mysql"] contains "pacote mariadb-server (o MySQL desta distribuição)"; css=[data-server-panel-note] contains "O painel não para nem desinstala este servidor"; css=[data-server-dialog="install"] contains "mariadb-server"; css=[data-server-dialog="install"] contains "só em 127.0.0.1"; css=[data-server-drawer="mysql"] contains "127.0.0.1:3306 (só local)"; css=[data-server-drawer="mysql"] contains "mariadb-server"; css=[data-server-credential="encrypted"] contains "credencial cifrada no banco do Play"; css=[data-server-row="redis-cache"] contains "LRU, sem persistência"; visible: css=[data-server-row="redis-cache"] [role="meter"]; css=[data-server-dialog="restart"] contains "O Redis de cache volta vazio"; css=[data-server-row="redis-cache"] + [data-server-job="succeeded"] contains "Reiniciado."; css=[data-server-row="mysql"] contains "desinstalado · dados guardados"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 234 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 81 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 15 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 63 |
| 4 | wait |  | ok | waited 8000ms | 8013 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 169 |
| 6 | wait |  | ok | waited 1500ms | 1511 |
| 7 | wait css=[data-server-section] |  | ok | css=[data-server-section] is visible | 31 |
| 8 | expect | AC-BGR-23 | ok | css=[data-server-section][data-install-form="vps"] is visible | 4 |
| 9 | expect css=[data-server-row="panel"] | AC-BGR-20 | ok | text of css=[data-server-row="panel"] (1): "PostgreSQL · servidor do Play127.0.0.1:5432 · guarda também o painel e o Authativo15.19nenhum banco de app · 0 KB de dad…" | 30 |
| 10 | expect css=[data-server-row="panel"] | AC-BGR-20 | ok | text of css=[data-server-row="panel"] (1): "PostgreSQL · servidor do Play127.0.0.1:5432 · guarda também o painel e o Authativo15.19nenhum banco de app · 0 KB de dad…" | 4 |
| 11 | eval | AC-BGR-20 | ok | eval → versao-do-servidor | 2 |
| 12 | expect css=[data-server-row="postgresql"][data-server-state="not_ap… | AC-BGR-20 | ok | text of css=[data-server-row="postgresql"][data-server-state="not_applicable"] (1): "PostgreSQLnão se aplica a este Playnão se aplica—É o servidor do painel; os apps PostgreSQL ganham banco nele." | 4 |
| 13 | expect css=[data-server-row="mysql"][data-server-state="not_install… | AC-BGR-20 | ok | text of css=[data-server-row="mysql"][data-server-state="not_installed"] (1): "MySQL (MariaDB desta distribuição)pacote mariadb-server (o MySQL desta distribuição)não instalado—Instalar" | 5 |
| 14 | expect css=[data-server-row="mysql"] | AC-BGR-20 | ok | text of css=[data-server-row="mysql"] (1): "MySQL (MariaDB desta distribuição)pacote mariadb-server (o MySQL desta distribuição)não instalado—Instalar" | 5 |
| 15 | screenshot |  | ok | screenshot services-servers-debian-step-15-services-debian-before.png | 110 |
| 16 | click css=[data-server-row="panel"] [data-server-action="detail"] |  | ok | click css=[data-server-row="panel"] [data-server-action="detail"] | 46 |
| 17 | wait css=[data-server-drawer="panel"] |  | ok | css=[data-server-drawer="panel"] is visible | 204 |
| 18 | expect css=[data-server-panel-note] | AC-BGR-20, AC-BGR-42 | ok | text of css=[data-server-panel-note] (1): "O painel não para nem desinstala este servidorEle guarda o próprio painel e o Auth. Reiniciar derruba o painel por algun…" | 3 |
| 19 | press |  | ok | pressed Escape | 13 |
| 20 | click css=[data-server-row="mysql"] [data-server-action="install"] |  | ok | click css=[data-server-row="mysql"] [data-server-action="install"] | 55 |
| 21 | expect css=[data-server-dialog="install"] | AC-BGR-21 | ok | text of css=[data-server-dialog="install"] (1): "Instalar MySQL (MariaDB desta distribuição)?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a c…" | 7 |
| 22 | expect css=[data-server-dialog="install"] | AC-BGR-21 | ok | text of css=[data-server-dialog="install"] (1): "Instalar MySQL (MariaDB desta distribuição)?O auxiliar root instala o pacote da distribuição, sobe o servidor e gera a c…" | 5 |
| 23 | wait |  | ok | waited 800ms | 808 |
| 24 | click css=[data-server-confirm="install"] |  | ok | click css=[data-server-confirm="install"] | 50 |
| 25 | eval |  | ok | eval → ok | 16091 |
| 26 | eval |  | ok | eval → ok | 2 |
| 27 | eval | AC-BGR-21 | ok | eval → ok | 2 |
| 28 | wait css=[data-server-row="mysql"] + [data-server-job="succeeded"… |  | ok | css=[data-server-row="mysql"] + [data-server-job="succeeded"] is visible | 5 |
| 29 | eval | AC-BGR-21 | ok | eval → mariadb-no-ar | 1 |
| 30 | screenshot |  | ok | screenshot services-servers-debian-step-30-services-debian-mysql-installed.png | 105 |
| 31 | click css=[data-server-row="mysql"] [data-server-action="detail"] |  | ok | click css=[data-server-row="mysql"] [data-server-action="detail"] | 42 |
| 32 | wait css=[data-server-drawer="mysql"] |  | ok | css=[data-server-drawer="mysql"] is visible | 207 |
| 33 | expect css=[data-server-drawer="mysql"] | AC-BGR-22, AC-BGR-23 | ok | text of css=[data-server-drawer="mysql"] (1): "Pacotemariadb-server 10.11.18Escuta127.0.0.1:3306 (só local)Dados/var/lib/mysqlAdmincredencial cifrada no banco do PlayA…" | 7 |
| 34 | expect css=[data-server-drawer="mysql"] | AC-BGR-22 | ok | text of css=[data-server-drawer="mysql"] (1): "Pacotemariadb-server 10.11.18Escuta127.0.0.1:3306 (só local)Dados/var/lib/mysqlAdmincredencial cifrada no banco do PlayA…" | 7 |
| 35 | expect css=[data-server-credential="encrypted"] | AC-BGR-22 | ok | text of css=[data-server-credential="encrypted"] (1): "credencial cifrada no banco do Play" | 6 |
| 36 | press |  | ok | pressed Escape | 9 |
| 37 | click css=[data-server-row="redis-cache"] [data-server-action="ins… |  | ok | click css=[data-server-row="redis-cache"] [data-server-action="install"] | 72 |
| 38 | wait |  | ok | waited 800ms | 808 |
| 39 | click css=[data-server-confirm="install"] |  | ok | click css=[data-server-confirm="install"] | 44 |
| 40 | eval |  | ok | eval → ok | 7054 |
| 41 | eval | AC-BGR-21 | ok | eval → ok | 1 |
| 42 | expect css=[data-server-row="redis-cache"] | AC-BGR-20 | ok | text of css=[data-server-row="redis-cache"] (1): "Redis · cache127.0.0.1:6379 · LRU, sem persistênciaativo7.0.151 de 256 MBDetalhes" | 3 |
| 43 | expect | AC-BGR-20 | ok | css=[data-server-row="redis-cache"] [role="meter"] is visible | 1 |
| 44 | click css=[data-server-row="redis-cache"] [data-server-action="det… |  | ok | click css=[data-server-row="redis-cache"] [data-server-action="detail"] | 25 |
| 45 | wait css=[data-server-drawer="redis-cache"] |  | ok | css=[data-server-drawer="redis-cache"] is visible | 207 |
| 46 | click css=[data-server-action="restart-from-drawer"] |  | ok | click css=[data-server-action="restart-from-drawer"] | 50 |
| 47 | wait css=[data-server-dialog="restart"] |  | ok | css=[data-server-dialog="restart"] is visible | 7 |
| 48 | expect css=[data-server-dialog="restart"] | AC-BGR-22 | ok | text of css=[data-server-dialog="restart"] (1): "Reiniciar Redis · cache?Os apps conectados reconectam sozinhos em alguns segundos. Os usuários e o teto continuam como e…" | 6 |
| 49 | screenshot |  | ok | screenshot services-servers-debian-step-49-services-debian-restart-cache.png | 110 |
| 50 | wait |  | ok | waited 800ms | 812 |
| 51 | click css=[data-server-confirm="restart"] |  | ok | click css=[data-server-confirm="restart"] | 27 |
| 52 | wait |  | ok | "Reiniciando Redis · cache" appeared | 91 |
| 53 | press |  | ok | pressed Escape | 6 |
| 54 | wait css=[data-server-row="redis-cache"] + [data-server-job="succ… |  | ok | css=[data-server-row="redis-cache"] + [data-server-job="succeeded"] is visible | 1857 |
| 55 | expect css=[data-server-row="redis-cache"] + [data-server-job="succ… | AC-BGR-22 | ok | text of css=[data-server-row="redis-cache"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInicializando redis-server@cache, escutando só em 127.0.0.1Reiniciado." | 2 |
| 56 | click css=[data-server-row="mysql"] [data-server-action="detail"] |  | ok | click css=[data-server-row="mysql"] [data-server-action="detail"] | 26 |
| 57 | wait css=[data-server-drawer="mysql"] |  | ok | css=[data-server-drawer="mysql"] is visible | 95 |
| 58 | click css=[data-server-action="uninstall"] |  | ok | click css=[data-server-action="uninstall"] | 52 |
| 59 | wait css=[data-server-dialog="uninstall"] |  | ok | css=[data-server-dialog="uninstall"] is visible | 4 |
| 60 | eval | AC-BGR-42 | ok | eval → true | 1 |
| 61 | wait |  | ok | waited 800ms | 804 |
| 62 | click css=[data-server-confirm="uninstall"] |  | ok | click css=[data-server-confirm="uninstall"] | 30 |
| 63 | eval | AC-BGR-42 | ok | eval → ok | 5041 |
| 64 | expect css=[data-server-row="mysql"] | AC-BGR-42 | ok | text of css=[data-server-row="mysql"] (1): "MySQL (MariaDB desta distribuição)pacote mariadb-server (o MySQL desta distribuição)desinstalado · dados guardados—Os da…" | 6 |
| 65 | click css=[data-server-row="mysql"] [data-server-action="install"] |  | ok | click css=[data-server-row="mysql"] [data-server-action="install"] | 39 |
| 66 | wait |  | ok | waited 800ms | 808 |
| 67 | click css=[data-server-confirm="install"] |  | ok | click css=[data-server-confirm="install"] | 26 |
| 68 | eval | AC-BGR-42 | ok | eval → ok | 8045 |
| 69 | screenshot |  | ok | screenshot services-servers-debian-step-69-services-debian-final.png | 92 |

## Network: 129 requests, 82 failed

