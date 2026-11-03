# Browser walkthrough — qa-servers-lifecycle

- Verdict: **PASS** (37/37 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-servers-lifecycle.json (sha256 4cf5d11858aa)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-servers-lifecycle.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (4 file(s), 13 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-42 | PASS | 4, 7, 8, 9, 18, 29, 32, 33, 34, 36 |  |
| AC-BGR-31 | PASS | 14, 17, 20, 24 |  |
| AC-BGR-17 | PASS | 20, 24 |  |
| AC-BGR-23 | PASS | 34 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click role=button[name="Detalhes de PostgreSQL"]
- Real boundary: (no boundary step proven)
- State change: text of css=[data-uninstall-redis] (1): "O Redis do app, prefixo queue-probe:, vai para um dump; depois as chaves e o usuário queue-probe são apagados dos servid…"; text of css=[data-uninstall-database="installed_server"] (1): "O banco aioson_app_queue_probe e o usuário dele serão apagados do PostgreSQL deste Play, com todos os dados."; "/queue-probe desinstalado\. Dumps salvos antes de apagar .*aioson_app_queue_probe-.+\.dump.*queue-probe-(cache|queue)-.+\.jsonl/" found 1×; css=[data-server-dialog="uninstall"] is visible; "Manter os dados" found 1×; text of role=row[name=/^PostgreSQL/] (1): "PostgreSQLpacote postgresql da distribuiçãodesinstalado · dados guardados—Os dados ficaram no disco; instalar de novo vo…"
- Visible result: visible: css=[data-server-dialog="apps-bound"]; page shows "PostgreSQL ainda atende apps"; css=[data-server-dialog="apps-bound"] contains "queue-probe"; css=[data-uninstall-redis] contains "queue-probe:"; css=[data-uninstall-database="installed_server"] contains "O banco aioson_app_queue_probe e o usuário dele serão apagados do PostgreSQL deste Play, com todos os dados."; page shows "/queue-probe desinstalado\. Dumps salvos antes de apagar .*aioson_app_queue_probe-.+\.dump.*queue-probe-(cache|queue)-.+\.jsonl/"; visible: css=[data-server-dialog="uninstall"]; page shows "Manter os dados"; role=row[name=/^PostgreSQL/] contains "desinstalado · dados guardados"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 550 |
| 1 | wait role=table[name="Servidores de banco"] |  | ok | role=table[name="Servidores de banco"] is visible | 92 |
| 2 | click role=button[name="Detalhes de PostgreSQL"] |  | ok | click role=button[name="Detalhes de PostgreSQL"] | 70 |
| 3 | wait |  | ok | waited 1500ms | 1513 |
| 4 | click css=[data-server-action="uninstall"] | AC-BGR-42 | ok | click css=[data-server-action="uninstall"] | 31 |
| 5 | wait |  | ok | waited 1500ms | 1509 |
| 6 | snapshot css=body |  | ok | aria snapshot: 144 lines (preview 60) | 28 |
| 7 | expect | AC-BGR-42 | ok | css=[data-server-dialog="apps-bound"] is visible | 3 |
| 8 | expect | AC-BGR-42 | ok | "PostgreSQL ainda atende apps" found 1× | 4 |
| 9 | expect css=[data-server-dialog="apps-bound"] | AC-BGR-42 | ok | text of css=[data-server-dialog="apps-bound"] (1): "PostgreSQL ainda atende appsEste app usa o servidor. Desinstale o app ou troque o banco dele antes.queue-probeFechar" | 23 |
| 10 | press |  | ok | pressed Escape | 8 |
| 11 | wait |  | ok | waited 800ms | 809 |
| 12 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 202 |
| 13 | wait |  | ok | "Zona de perigo" appeared | 48 |
| 14 | click css=[data-uninstall-open] | AC-BGR-31 | ok | click css=[data-uninstall-open] | 63 |
| 15 | wait css=[data-uninstall-dialog] |  | ok | css=[data-uninstall-dialog] is visible | 14 |
| 16 | snapshot css=[data-uninstall-dialog] |  | ok | aria snapshot: 10 lines | 18 |
| 17 | expect css=[data-uninstall-redis] | AC-BGR-31 | ok | text of css=[data-uninstall-redis] (1): "O Redis do app, prefixo queue-probe:, vai para um dump; depois as chaves e o usuário queue-probe são apagados dos servid…" | 39 |
| 18 | expect css=[data-uninstall-database="installed_server"] | AC-BGR-42 | ok | text of css=[data-uninstall-database="installed_server"] (1): "O banco aioson_app_queue_probe e o usuário dele serão apagados do PostgreSQL deste Play, com todos os dados." | 7 |
| 19 | fill role=textbox[name="Digite queue-probe para confirmar:"] |  | ok | filled role=textbox[name="Digite queue-probe para confirmar:"] with "queue-probe" | 21 |
| 20 | click css=[data-uninstall-confirm] | AC-BGR-31, AC-BGR-17 | ok | click css=[data-uninstall-confirm] | 60 |
| 21 | wait |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1190 |
| 22 | wait |  | ok | waited 2000ms | 2009 |
| 23 | snapshot css=main |  | ok | aria snapshot: 43 lines (preview 30) | 13 |
| 24 | expect | AC-BGR-17, AC-BGR-31 | ok | "/queue-probe desinstalado\. Dumps salvos antes de apagar .*aioson_app_queue_probe-.+\.dump.*queue-probe-(cache\|queue)-.+\.jsonl/" found 1× | 4 |
| 25 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 537 |
| 26 | wait role=table[name="Servidores de banco"] |  | ok | role=table[name="Servidores de banco"] is visible | 128 |
| 27 | click role=button[name="Detalhes de PostgreSQL"] |  | ok | click role=button[name="Detalhes de PostgreSQL"] | 23 |
| 28 | wait |  | ok | waited 1500ms | 1513 |
| 29 | click css=[data-server-action="uninstall"] | AC-BGR-42 | ok | click css=[data-server-action="uninstall"] | 43 |
| 30 | wait |  | ok | waited 1500ms | 1514 |
| 31 | snapshot css=body |  | ok | aria snapshot: 145 lines (preview 60) | 24 |
| 32 | expect | AC-BGR-42 | ok | css=[data-server-dialog="uninstall"] is visible | 3 |
| 33 | expect | AC-BGR-42 | ok | "Manter os dados" found 1× | 4 |
| 34 | click css=[data-server-confirm="uninstall"] | AC-BGR-42, AC-BGR-23 | ok | click css=[data-server-confirm="uninstall"] | 40 |
| 35 | wait |  | ok | "desinstalado · dados guardados" appeared | 5463 |
| 36 | expect role=row[name=/^PostgreSQL/] | AC-BGR-42 | ok | text of role=row[name=/^PostgreSQL/] (1): "PostgreSQLpacote postgresql da distribuiçãodesinstalado · dados guardados—Os dados ficaram no disco; instalar de novo vo…" | 34 |

## Network: 125 requests, 51 failed

