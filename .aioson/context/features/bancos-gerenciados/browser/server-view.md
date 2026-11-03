# Browser walkthrough — server-view

- Verdict: **PASS** (93/93 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/server-view.json (sha256 35553f769712)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/server-view.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (5 file(s), 349 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-41 | PASS | 8, 9 |  |
| AC-BGR-14 | PASS | 10, 11, 12, 13, 16, 22, 23, 24, 25, 27 |  |
| AC-BGR-36 | PASS | 16, 19 |  |
| AC-BGR-15 | PASS | 26, 30, 33, 36, 39, 40, 42, 43, 83, 86, 89, 91 |  |
| AC-BGR-16 | PASS | 47, 51, 56, 57, 60, 61, 62, 66, 67, 71, 74, 77, 79, 80 |  |
| AC-BGR-17 | PASS | 83, 89, 90 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/workbench/server; css=nav a[aria-current="page"][href="/workbench/server"] is visible; css=nav a[aria-current="page"][href="/workbench"] is not visible; text of css=[data-server-denied="play"] (1): "Confirme quem é você para abrir a visão do servidorAqui se criam e se apagam bancos e usuários: 1 banco e 1 usuário nest…"; eval → 0; text of css=[data-server-tab="play"] (1): "MariaDB do Play"; text of css=[data-server-hidden] (1): "Ocultos e recusados: os bancos aioson_play_online, aioson_auth e os usuários aioson, aioson_auth."; css=[data-reauth-dialog="password"] is visible; text of css=[data-reauth-error="invalid"] (1): "Senha incorreta. Na quinta tentativa errada em 15 minutos, novas tentativas pausam por 15 minutos."; css=[data-server-open="play"] is visible; text of css=[data-toasts] (1): "Senha confirmada por 10 minutos."; css=[data-server-countdown] is visible; css=[role="tablist"] [data-server-section="databases"][aria-selected="true"] is visible; text of css=[data-server-database="aioson_app_db_probe"] (1): "aioson_app_db_probedb-probe32 KB2Abrir na bancadaApagar"; eval → 0; css=[data-server-dialog="create-database"] is visible; text of css=[data-server-error="database-name"] (1): "Use só minúsculas, números e _, começando com letra."; text of css=[data-server-error="database-name"] (1): "Esse nome é reservado ao sistema."; text of css=[data-toasts] (1): "Senha confirmada por 10 minutos.Banco relatorios_bi criado."; text of css=[data-server-database="relatorios_bi"] (1): "relatorios_bisem app0 B0Apagar"; text of css=[data-server-dialog="app-database"] (1): "aioson_app_db_probe é o banco do app db-probeBancos de app saem quando o app é desinstalado, para o app nunca ficar sem …"; css=[data-server-dialog="app-database"] a[href="/apps/db-probe"] is visible; css=[data-server-panel="users"] is visible; text of css=[data-server-user^="aioson_"] (1): "aioson_db_probe_cdf20437@127.0.0.1, @localhost · usuário do app db-probetotalaioson_app_db_probeAlterar acessoApagar usu…"; text of css=[data-server-error="user-name"] (1): "Use de 3 a 32 caracteres: minúsculas, números e _, começando com letra."; text of css=[data-server-dialog="password-once"] (1): "Usuário bi_leitura criadoCopie a senha agora. Ela não aparece de novo; se perder, troque a senha pelo painel.Senha gerad…"; eval → password|true; text of css=[data-server-user="bi_leitura"] (1): "bi_leitura@127.0.0.1, @localhostleiturarelatorios_biTrocar senhaAlterar acessoApagar usuário"; text of css=[data-server-user="bi_leitura"] (1): "bi_leitura@127.0.0.1, @localhostleiturarelatorios_biTrocar senhaAlterar acessoApagar usuário"; text of css=[data-server-user="bi_leitura"] [data-server-access="read"] (1): "leitura"; text of css=[data-toasts] (1): "Senha confirmada por 10 minutos.Banco relatorios_bi criado.Acesso de bi_leitura alterado para total."; css=[data-server-user="bi_leitura"] [data-server-access="full"] is visible; text of css=[data-server-error="access"] (1): "O usuário do app db-probe precisa de acesso total ao banco do app; o app escreve nele."; text of css=[data-server-dialog="app-user"] (1): "aioson_db_probe_cdf20437 é o usuário do app db-probeO app entra no banco com este usuário. Ele sai junto com o app, na d…"; text of css=[data-confirm-dialog="drop-user"] (1): "Apagar o usuário bi_leitura?Quem usa este usuário perde o acesso na hora. O banco relatorios_bi não muda.CancelarApagar …"; text of css=[data-toasts] (1): "Senha confirmada por 10 minutos.Banco relatorios_bi criado.Acesso de bi_leitura alterado para total.Usuário bi_leitura a…"; css=[data-server-user="bi_leitura"] is not visible; text of css=[data-server-dialog="drop-database"] (1): "Apagar o banco relatorios_bi?O banco e as 0 tabela dele saem do servidor. Antes, o Play gera um dump e guarda por 7 dias…"; text of css=[data-server-error="typed-name"] (1): "O nome não confere. Digite relatorios_bi."; text of css=[data-toasts] (1): "Banco relatorios_bi criado.Acesso de bi_leitura alterado para total.Usuário bi_leitura apagado.Dump salvo: relatorios_bi…"; eval → true; css=[data-server-database="relatorios_bi"] is not visible
- Visible result: url contains "/workbench/server"; visible: css=nav a[aria-current="page"][href="/workbench/server"]; hidden: css=nav a[aria-current="page"][href="/workbench"]; css=[data-server-denied="play"] contains "neste servidor"; css=[data-server-tab="play"] contains "MariaDB do Play"; css=[data-server-hidden] contains "aioson_play_online"; visible: css=[data-reauth-dialog="password"]; css=[data-reauth-error="invalid"] contains "Senha incorreta"; visible: css=[data-server-open="play"]; css=[data-toasts] contains "Senha confirmada por 10 minutos."; visible: css=[data-server-countdown]; visible: css=[role="tablist"] [data-server-section="databases"][aria-selected="true"]; css=[data-server-database="aioson_app_db_probe"] contains "db-probe"; visible: css=[data-server-dialog="create-database"]; css=[data-server-error="database-name"] contains "Use só minúsculas, números e _"; css=[data-server-error="database-name"] contains "reservado ao sistema"; css=[data-toasts] contains "Banco relatorios_bi criado."; css=[data-server-database="relatorios_bi"] contains "sem app"; css=[data-server-dialog="app-database"] contains "é o banco do app db-probe"; visible: css=[data-server-dialog="app-database"] a[href="/apps/db-probe"]; visible: css=[data-server-panel="users"]; css=[data-server-user^="aioson_"] contains "usuário do app db-probe"; css=[data-server-error="user-name"] contains "Use de 3 a 32 caracteres"; css=[data-server-dialog="password-once"] contains "Usuário bi_leitura criado"; css=[data-server-user="bi_leitura"] contains "@127.0.0.1"; css=[data-server-user="bi_leitura"] contains "@localhost"; css=[data-server-user="bi_leitura"] [data-server-access="read"] contains "leitura"; css=[data-toasts] contains "Acesso de bi_leitura alterado para total."; visible: css=[data-server-user="bi_leitura"] [data-server-access="full"]; css=[data-server-error="access"] contains "precisa de acesso total"; css=[data-server-dialog="app-user"] contains "é o usuário do app db-probe"; css=[data-confirm-dialog="drop-user"] contains "Apagar o usuário bi_leitura?"; css=[data-toasts] contains "Usuário bi_leitura apagado."; hidden: css=[data-server-user="bi_leitura"]; css=[data-server-dialog="drop-database"] contains "/opt/aioson/play-online/dumps"; css=[data-server-error="typed-name"] contains "O nome não confere. Digite relatorios_bi."; css=[data-toasts] contains "Banco apagado."; hidden: css=[data-server-database="relatorios_bi"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 312 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 87 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 27 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 83 |
| 4 | wait |  | ok | waited 8000ms | 8004 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 193 |
| 6 | click css=[data-workbench-action="server-view"] |  | ok | click css=[data-workbench-action="server-view"] | 163 |
| 7 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/workbench/server | 312 |
| 8 | expect | AC-BGR-41 | ok | css=nav a[aria-current="page"][href="/workbench/server"] is visible | 6 |
| 9 | expect | AC-BGR-41 | ok | css=nav a[aria-current="page"][href="/workbench"] is not visible | 3 |
| 10 | expect css=[data-server-denied="play"] | AC-BGR-14 | ok | text of css=[data-server-denied="play"] (1): "Confirme quem é você para abrir a visão do servidorAqui se criam e se apagam bancos e usuários: 1 banco e 1 usuário nest…" | 175 |
| 11 | eval | AC-BGR-14 | ok | eval → 0 | 3 |
| 12 | expect css=[data-server-tab="play"] | AC-BGR-14 | ok | text of css=[data-server-tab="play"] (1): "MariaDB do Play" | 5 |
| 13 | expect css=[data-server-hidden] | AC-BGR-14 | ok | text of css=[data-server-hidden] (1): "Ocultos e recusados: os bancos aioson_play_online, aioson_auth e os usuários aioson, aioson_auth." | 5 |
| 14 | screenshot |  | ok | screenshot server-view-step-14-server-denied.png | 104 |
| 15 | click css=[data-server-action="unlock"] |  | ok | click css=[data-server-action="unlock"] | 25 |
| 16 | expect | AC-BGR-14, AC-BGR-36 | ok | css=[data-reauth-dialog="password"] is visible | 115 |
| 17 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 10 |
| 18 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 42 |
| 19 | expect css=[data-reauth-error="invalid"] | AC-BGR-36 | ok | text of css=[data-reauth-error="invalid"] (1): "Senha incorreta. Na quinta tentativa errada em 15 minutos, novas tentativas pausam por 15 minutos." | 124 |
| 20 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 17 |
| 21 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 59 |
| 22 | expect | AC-BGR-14 | ok | css=[data-server-open="play"] is visible | 229 |
| 23 | expect css=[data-toasts] | AC-BGR-14 | ok | text of css=[data-toasts] (1): "Senha confirmada por 10 minutos." | 10 |
| 24 | expect | AC-BGR-14 | ok | css=[data-server-countdown] is visible | 5 |
| 25 | expect | AC-BGR-14 | ok | css=[role="tablist"] [data-server-section="databases"][aria-selected="true"] is visible | 4 |
| 26 | expect css=[data-server-database="aioson_app_db_probe"] | AC-BGR-15 | ok | text of css=[data-server-database="aioson_app_db_probe"] (1): "aioson_app_db_probedb-probe32 KB2Abrir na bancadaApagar" | 128 |
| 27 | eval | AC-BGR-14 | ok | eval → 0 | 2 |
| 28 | screenshot |  | ok | screenshot server-view-step-28-server-open.png | 96 |
| 29 | click css=[data-server-action="create-database"] |  | ok | click css=[data-server-action="create-database"] | 54 |
| 30 | expect | AC-BGR-15 | ok | css=[data-server-dialog="create-database"] is visible | 3 |
| 31 | fill css=[data-server-field="database-name"] |  | ok | filled css=[data-server-field="database-name"] with "Relatorios" | 14 |
| 32 | click css=[data-server-confirm="create-database"] |  | ok | click css=[data-server-confirm="create-database"] | 67 |
| 33 | expect css=[data-server-error="database-name"] | AC-BGR-15 | ok | text of css=[data-server-error="database-name"] (1): "Use só minúsculas, números e _, começando com letra." | 5 |
| 34 | fill css=[data-server-field="database-name"] |  | ok | filled css=[data-server-field="database-name"] with "aioson_bi" | 19 |
| 35 | click css=[data-server-confirm="create-database"] |  | ok | click css=[data-server-confirm="create-database"] | 47 |
| 36 | expect css=[data-server-error="database-name"] | AC-BGR-15 | ok | text of css=[data-server-error="database-name"] (1): "Esse nome é reservado ao sistema." | 10 |
| 37 | fill css=[data-server-field="database-name"] |  | ok | filled css=[data-server-field="database-name"] with "relatorios_bi" | 13 |
| 38 | click css=[data-server-confirm="create-database"] |  | ok | click css=[data-server-confirm="create-database"] | 56 |
| 39 | expect css=[data-toasts] | AC-BGR-15 | ok | text of css=[data-toasts] (1): "Senha confirmada por 10 minutos.Banco relatorios_bi criado." | 114 |
| 40 | expect css=[data-server-database="relatorios_bi"] | AC-BGR-15 | ok | text of css=[data-server-database="relatorios_bi"] (1): "relatorios_bisem app0 B0Apagar" | 124 |
| 41 | click css=[data-server-database="aioson_app_db_probe"] [data-serve… |  | ok | click css=[data-server-database="aioson_app_db_probe"] [data-server-action="drop-database"] | 45 |
| 42 | expect css=[data-server-dialog="app-database"] | AC-BGR-15 | ok | text of css=[data-server-dialog="app-database"] (1): "aioson_app_db_probe é o banco do app db-probeBancos de app saem quando o app é desinstalado, para o app nunca ficar sem …" | 13 |
| 43 | expect | AC-BGR-15 | ok | css=[data-server-dialog="app-database"] a[href="/apps/db-probe"] is visible | 3 |
| 44 | press css=[data-server-dialog="app-database"] |  | ok | pressed Escape on css=[data-server-dialog="app-database"] | 32 |
| 45 | click css=[data-server-section="users"] |  | ok | click css=[data-server-section="users"] | 56 |
| 46 | expect |  | ok | css=[data-server-panel="users"] is visible | 7 |
| 47 | expect css=[data-server-user^="aioson_"] | AC-BGR-16 | ok | text of css=[data-server-user^="aioson_"] (1): "aioson_db_probe_cdf20437@127.0.0.1, @localhost · usuário do app db-probetotalaioson_app_db_probeAlterar acessoApagar usu…" | 5 |
| 48 | click css=[data-server-action="create-user"] |  | ok | click css=[data-server-action="create-user"] | 51 |
| 49 | fill css=[data-server-field="user-name"] |  | ok | filled css=[data-server-field="user-name"] with "bi" | 15 |
| 50 | click css=[data-server-confirm="create-user"] |  | ok | click css=[data-server-confirm="create-user"] | 55 |
| 51 | expect css=[data-server-error="user-name"] | AC-BGR-16 | ok | text of css=[data-server-error="user-name"] (1): "Use de 3 a 32 caracteres: minúsculas, números e _, começando com letra." | 9 |
| 52 | fill css=[data-server-field="user-name"] |  | ok | filled css=[data-server-field="user-name"] with "bi_leitura" | 13 |
| 53 | select css=[data-server-field="user-database"] |  | ok | selected "relatorios_bi" in css=[data-server-field="user-database"] | 10 |
| 54 | check css=[data-server-field="access-read"] |  | ok | check css=[data-server-field="access-read"] | 14 |
| 55 | click css=[data-server-confirm="create-user"] |  | ok | click css=[data-server-confirm="create-user"] | 49 |
| 56 | expect css=[data-server-dialog="password-once"] | AC-BGR-16 | ok | text of css=[data-server-dialog="password-once"] (1): "Usuário bi_leitura criadoCopie a senha agora. Ela não aparece de novo; se perder, troque a senha pelo painel.Senha gerad…" | 121 |
| 57 | eval | AC-BGR-16 | ok | eval → password\|true | 1 |
| 58 | screenshot |  | ok | screenshot server-view-step-58-server-password-once.png | 113 |
| 59 | click css=[data-server-confirm="password-done"] |  | ok | click css=[data-server-confirm="password-done"] | 51 |
| 60 | expect css=[data-server-user="bi_leitura"] | AC-BGR-16 | ok | text of css=[data-server-user="bi_leitura"] (1): "bi_leitura@127.0.0.1, @localhostleiturarelatorios_biTrocar senhaAlterar acessoApagar usuário" | 6 |
| 61 | expect css=[data-server-user="bi_leitura"] | AC-BGR-16 | ok | text of css=[data-server-user="bi_leitura"] (1): "bi_leitura@127.0.0.1, @localhostleiturarelatorios_biTrocar senhaAlterar acessoApagar usuário" | 5 |
| 62 | expect css=[data-server-user="bi_leitura"] [data-server-access="rea… | AC-BGR-16 | ok | text of css=[data-server-user="bi_leitura"] [data-server-access="read"] (1): "leitura" | 3 |
| 63 | click css=[data-server-user="bi_leitura"] [data-server-action="cha… |  | ok | click css=[data-server-user="bi_leitura"] [data-server-action="change-access"] | 74 |
| 64 | check css=[data-server-field="access-full"] |  | ok | check css=[data-server-field="access-full"] | 57 |
| 65 | click css=[data-server-confirm="change-access"] |  | ok | click css=[data-server-confirm="change-access"] | 51 |
| 66 | expect css=[data-toasts] | AC-BGR-16 | ok | text of css=[data-toasts] (1): "Senha confirmada por 10 minutos.Banco relatorios_bi criado.Acesso de bi_leitura alterado para total." | 117 |
| 67 | expect | AC-BGR-16 | ok | css=[data-server-user="bi_leitura"] [data-server-access="full"] is visible | 111 |
| 68 | click css=[data-server-user^="aioson_"] [data-server-action="chang… |  | ok | click css=[data-server-user^="aioson_"] [data-server-action="change-access"] | 44 |
| 69 | check css=[data-server-field="access-read"] |  | ok | check css=[data-server-field="access-read"] | 50 |
| 70 | click css=[data-server-confirm="change-access"] |  | ok | click css=[data-server-confirm="change-access"] | 53 |
| 71 | expect css=[data-server-error="access"] | AC-BGR-16 | ok | text of css=[data-server-error="access"] (1): "O usuário do app db-probe precisa de acesso total ao banco do app; o app escreve nele." | 115 |
| 72 | press css=[data-server-field="access-read"] |  | ok | pressed Escape on css=[data-server-field="access-read"] | 27 |
| 73 | click css=[data-server-user^="aioson_"] [data-server-action="drop-… |  | ok | click css=[data-server-user^="aioson_"] [data-server-action="drop-user"] | 68 |
| 74 | expect css=[data-server-dialog="app-user"] | AC-BGR-16 | ok | text of css=[data-server-dialog="app-user"] (1): "aioson_db_probe_cdf20437 é o usuário do app db-probeO app entra no banco com este usuário. Ele sai junto com o app, na d…" | 5 |
| 75 | press css=[data-server-dialog="app-user"] |  | ok | pressed Escape on css=[data-server-dialog="app-user"] | 23 |
| 76 | click css=[data-server-user="bi_leitura"] [data-server-action="dro… |  | ok | click css=[data-server-user="bi_leitura"] [data-server-action="drop-user"] | 52 |
| 77 | expect css=[data-confirm-dialog="drop-user"] | AC-BGR-16 | ok | text of css=[data-confirm-dialog="drop-user"] (1): "Apagar o usuário bi_leitura?Quem usa este usuário perde o acesso na hora. O banco relatorios_bi não muda.CancelarApagar …" | 4 |
| 78 | click css=[data-confirm-dialog="drop-user"] [data-confirm-action="… |  | ok | click css=[data-confirm-dialog="drop-user"] [data-confirm-action="confirm"] | 66 |
| 79 | expect css=[data-toasts] | AC-BGR-16 | ok | text of css=[data-toasts] (1): "Senha confirmada por 10 minutos.Banco relatorios_bi criado.Acesso de bi_leitura alterado para total.Usuário bi_leitura a…" | 131 |
| 80 | expect | AC-BGR-16 | ok | css=[data-server-user="bi_leitura"] is not visible | 123 |
| 81 | click css=[data-server-section="databases"] |  | ok | click css=[data-server-section="databases"] | 58 |
| 82 | click css=[data-server-database="relatorios_bi"] [data-server-acti… |  | ok | click css=[data-server-database="relatorios_bi"] [data-server-action="drop-database"] | 66 |
| 83 | expect css=[data-server-dialog="drop-database"] | AC-BGR-15, AC-BGR-17 | ok | text of css=[data-server-dialog="drop-database"] (1): "Apagar o banco relatorios_bi?O banco e as 0 tabela dele saem do servidor. Antes, o Play gera um dump e guarda por 7 dias…" | 5 |
| 84 | fill css=[data-server-field="typed-name"] |  | ok | filled css=[data-server-field="typed-name"] with "relatorios" | 18 |
| 85 | click css=[data-server-confirm="drop-database"] |  | ok | click css=[data-server-confirm="drop-database"] | 64 |
| 86 | expect css=[data-server-error="typed-name"] | AC-BGR-15 | ok | text of css=[data-server-error="typed-name"] (1): "O nome não confere. Digite relatorios_bi." | 5 |
| 87 | fill css=[data-server-field="typed-name"] |  | ok | filled css=[data-server-field="typed-name"] with "relatorios_bi" | 22 |
| 88 | click css=[data-server-confirm="drop-database"] |  | ok | click css=[data-server-confirm="drop-database"] | 57 |
| 89 | expect css=[data-toasts] | AC-BGR-15, AC-BGR-17 | ok | text of css=[data-toasts] (1): "Banco relatorios_bi criado.Acesso de bi_leitura alterado para total.Usuário bi_leitura apagado.Dump salvo: relatorios_bi…" | 222 |
| 90 | eval | AC-BGR-17 | ok | eval → true | 3 |
| 91 | expect | AC-BGR-15 | ok | css=[data-server-database="relatorios_bi"] is not visible | 122 |
| 92 | screenshot |  | ok | screenshot server-view-step-92-server-final.png | 98 |

## Network: 96 requests, 45 failed

