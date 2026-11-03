# Browser walkthrough — uninstall-dump-fail

- Verdict: **PASS** (11/11 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/uninstall-dump-fail.json (sha256 f021a6a0a0c4)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/uninstall-dump-fail.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 100 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-17 | PASS | 2, 5, 6, 10 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/db-probe
- Trigger: click css=[data-uninstall-open]
- Real boundary: (no boundary step proven)
- State change: text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"
- Visible result: css=[data-uninstall-database="play_server"] contains "aioson_app_db_probe"; css=[data-uninstall-error] contains "O dump falhou: o disco do Play está cheio. Nada foi apagado."; css=[data-uninstall-error] contains "disk_full"; css=[data-app-database-card] contains "aioson_app_db_probe"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 386 |
| 1 | click css=[data-uninstall-open] |  | ok | click css=[data-uninstall-open] | 151 |
| 2 | expect css=[data-uninstall-database="play_server"] | AC-BGR-17 | ok | text of css=[data-uninstall-database="play_server"] (1): "O banco aioson_app_db_probe e o usuário dele serão apagados do servidor do Play, com todos os dados." | 46 |
| 3 | fill css=[data-uninstall-dialog] input |  | ok | filled css=[data-uninstall-dialog] input with "db-probe" | 21 |
| 4 | click css=[data-uninstall-confirm] |  | ok | click css=[data-uninstall-confirm] | 74 |
| 5 | expect css=[data-uninstall-error] | AC-BGR-17 | ok | text of css=[data-uninstall-error] (1): "O dump falhou: o disco do Play está cheio. Nada foi apagado. Libere espaço e tente de novo.the dump of aioson_app_db_pro…" | 370 |
| 6 | expect css=[data-uninstall-error] | AC-BGR-17 | ok | text of css=[data-uninstall-error] (1): "O dump falhou: o disco do Play está cheio. Nada foi apagado. Libere espaço e tente de novo.the dump of aioson_app_db_pro…" | 4 |
| 7 | screenshot |  | ok | screenshot uninstall-dump-fail-step-07-uninstall-dump-failed.png | 151 |
| 8 | press css=[data-uninstall-dialog] input |  | ok | pressed Escape on css=[data-uninstall-dialog] input | 61 |
| 9 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 171 |
| 10 | expect css=[data-app-database-card] | AC-BGR-17 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 86 |

## Network: 67 requests, 14 failed

