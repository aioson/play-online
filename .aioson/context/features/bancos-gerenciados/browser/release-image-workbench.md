# Browser walkthrough — release-image-workbench

- Verdict: **PASS** (58/58 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/release-image-workbench.json (sha256 e8a16600a5d4)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/release-image-workbench.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9334`
- Artifacts: the folder holds this run only (4 file(s), 401 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-39 | PASS | 7, 8, 13, 14, 17, 20, 25, 28, 30, 48, 49, 50, 53 |  |
| AC-BGR-35 | PASS | 36, 37, 38 |  |
| AC-BGR-45 | PASS | 51, 52 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: "Esta instalação roda na imagem do Play (ou na instância hospedada): instalar servidores de banco só existe no VPS instalado pelo install.sh." found 1×; eval → ok; eval → ok; css=[data-workbench-database="app:db-probe"][aria-current="true"] is visible; text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…"; css=td[data-col="n"] is visible; text of css=[data-workbench-result="refused-write"] (1): "UPDATE recusado: o banco está protegidoEm modo protegido, só leituras chegam ao servidor. Comandos que alteram aioson_ap…"; text of css=[data-write-seal="unlocked"] (1): "Escrita liberadaComandos que escrevem rodam em aioson_app_db_probe, e as células da grade ficam editáveis. Tudo vai para…"; text of css=dialog[open] (1): "Executar INSERT em notes?O comando roda numa transação própria em aioson_app_db_probe, confirmada ao terminar.A auditori…"; text of css=[data-workbench-result="write"] (1): "1 linha alterada em notesExecutado em 10 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quando…"; css=[data-write-seal="protected"] is visible; text of css=[data-redis-empty="image"] (1): "Esta instância não tem RedisAqui, os apps usam um Redis externo, que a bancada não abre."; "Aqui, os apps usam um Redis externo, que a bancada não abre." found 1×; css=[data-redis-action="services"] is not visible; css=[data-catalog-slug="queue-probe"] button is visible; css=[data-database-plan="external"] is visible; css=[data-database-reason="image"] is visible; "Esta instância não instala servidores de banco, e este app usa PostgreSQL." found 1×; css=[data-redis-summary="external"][data-redis-reason="image"] is visible; "Esta instância não instala o Redis" found 1×; css=[data-database-action="next"][disabled] is visible; eval → /install
- Visible result: page shows "Esta instalação roda na imagem do Play (ou na instância hospedada): instalar servidores de banco só existe no VPS instalado pelo install.sh."; visible: css=[data-workbench-database="app:db-probe"][aria-current="true"]; css=[data-write-seal="protected"] contains "Protegido · só leitura"; visible: css=td[data-col="n"]; css=[data-workbench-result="refused-write"] contains "UPDATE recusado: o banco está protegido"; css=[data-write-seal="unlocked"] contains "Escrita liberada"; css=dialog[open] contains "INSERT"; css=[data-workbench-result="write"] contains "1 linha alterada em notes"; visible: css=[data-write-seal="protected"]; css=[data-redis-empty="image"] contains "Esta instância não tem Redis"; page shows "Aqui, os apps usam um Redis externo, que a bancada não abre."; hidden: css=[data-redis-action="services"]; visible: css=[data-catalog-slug="queue-probe"] button; visible: css=[data-database-plan="external"]; visible: css=[data-database-reason="image"]; page shows "Esta instância não instala servidores de banco, e este app usa PostgreSQL."; visible: css=[data-redis-summary="external"][data-redis-reason="image"]; page shows "Esta instância não instala o Redis"; visible: css=[data-database-action="next"][disabled]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 466 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 80 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 18 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 204 |
| 4 | wait |  | ok | waited 8000ms | 8013 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 2676 |
| 6 | wait |  | ok | waited 3000ms | 3011 |
| 7 | expect | AC-BGR-39 | ok | "Esta instalação roda na imagem do Play (ou na instância hospedada): instalar servidores de banco só existe no VPS instalado pelo install.sh." found 1× | 33 |
| 8 | eval | AC-BGR-39 | ok | eval → ok | 7 |
| 9 | screenshot |  | ok | screenshot release-image-workbench-step-09-image-services.png | 109 |
| 10 | eval |  | ok | eval → ok | 4 |
| 11 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 131 |
| 12 | wait |  | ok | waited 3000ms | 3002 |
| 13 | expect | AC-BGR-39 | ok | css=[data-workbench-database="app:db-probe"][aria-current="true"] is visible | 38 |
| 14 | expect css=[data-write-seal="protected"] | AC-BGR-39 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 36 |
| 15 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT COUNT(*) AS n FROM notes" | 22 |
| 16 | press css=[data-workbench-editor] |  | ok | pressed Control+Enter on css=[data-workbench-editor] | 26 |
| 17 | expect | AC-BGR-39 | ok | css=td[data-col="n"] is visible | 117 |
| 18 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "UPDATE notes SET text = 'forma imagem'" | 20 |
| 19 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 66 |
| 20 | expect css=[data-workbench-result="refused-write"] | AC-BGR-39 | ok | text of css=[data-workbench-result="refused-write"] (1): "UPDATE recusado: o banco está protegidoEm modo protegido, só leituras chegam ao servidor. Comandos que alteram aioson_ap…" | 120 |
| 21 | click css=[data-workbench-action="unlock"] |  | ok | click css=[data-workbench-action="unlock"] | 47 |
| 22 | fill css=[data-reauth-field="name"] |  | ok | filled css=[data-reauth-field="name"] with "aioson_app_db_probe" | 147 |
| 23 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 13 |
| 24 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 51 |
| 25 | expect css=[data-write-seal="unlocked"] | AC-BGR-39 | ok | text of css=[data-write-seal="unlocked"] (1): "Escrita liberadaComandos que escrevem rodam em aioson_app_db_probe, e as células da grade ficam editáveis. Tudo vai para…" | 115 |
| 26 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "INSERT INTO notes (text) VALUES ('forma imagem')" | 17 |
| 27 | click css=[data-workbench-action="run"] |  | ok | click css=[data-workbench-action="run"] | 401 |
| 28 | expect css=dialog[open] | AC-BGR-39 | ok | text of css=dialog[open] (1): "Executar INSERT em notes?O comando roda numa transação própria em aioson_app_db_probe, confirmada ao terminar.A auditori…" | 116 |
| 29 | click css=[data-write-confirm-action="confirm"] |  | ok | click css=[data-write-confirm-action="confirm"] | 45 |
| 30 | expect css=[data-workbench-result="write"] | AC-BGR-39 | ok | text of css=[data-workbench-result="write"] (1): "1 linha alterada em notesExecutado em 10 ms em aioson_app_db_probe. A auditoria registrou o comando, quem rodou e quando…" | 112 |
| 31 | click css=[data-workbench-action="lock"] |  | ok | click css=[data-workbench-action="lock"] | 53 |
| 32 | expect |  | ok | css=[data-write-seal="protected"] is visible | 116 |
| 33 | screenshot |  | ok | screenshot release-image-workbench-step-33-image-workbench.png | 118 |
| 34 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench/redis | 121 |
| 35 | wait |  | ok | waited 2500ms | 2506 |
| 36 | expect css=[data-redis-empty="image"] | AC-BGR-35 | ok | text of css=[data-redis-empty="image"] (1): "Esta instância não tem RedisAqui, os apps usam um Redis externo, que a bancada não abre." | 58 |
| 37 | expect | AC-BGR-35 | ok | "Aqui, os apps usam um Redis externo, que a bancada não abre." found 1× | 36 |
| 38 | expect | AC-BGR-35 | ok | css=[data-redis-action="services"] is not visible | 5 |
| 39 | screenshot |  | ok | screenshot release-image-workbench-step-39-image-redis-empty.png | 108 |
| 40 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 108 |
| 41 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 42 |
| 42 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 48 |
| 43 | wait |  | ok | waited 3000ms | 3016 |
| 44 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 17 |
| 45 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 64 |
| 46 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 212 |
| 47 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 47 |
| 48 | expect | AC-BGR-39 | ok | css=[data-database-plan="external"] is visible | 122 |
| 49 | expect | AC-BGR-39 | ok | css=[data-database-reason="image"] is visible | 3 |
| 50 | expect | AC-BGR-39 | ok | "Esta instância não instala servidores de banco, e este app usa PostgreSQL." found 1× | 3 |
| 51 | expect | AC-BGR-45 | ok | css=[data-redis-summary="external"][data-redis-reason="image"] is visible | 4 |
| 52 | expect | AC-BGR-45 | ok | "Esta instância não instala o Redis" found 1× | 3 |
| 53 | expect | AC-BGR-39 | ok | css=[data-database-action="next"][disabled] is visible | 3 |
| 54 | screenshot |  | ok | screenshot release-image-workbench-step-54-image-wizard.png | 113 |
| 55 | click xpath=//*[@data-database-plan]//button[normalize-space()='Ca… |  | ok | click xpath=//*[@data-database-plan]//button[normalize-space()='Cancelar'] | 34 |
| 56 | wait |  | ok | waited 3000ms | 3013 |
| 57 | eval |  | ok | eval → /install | 9 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 168 requests, 46 failed

