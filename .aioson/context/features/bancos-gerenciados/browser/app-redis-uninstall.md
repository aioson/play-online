# Browser walkthrough — app-redis-uninstall

- Verdict: **PASS** (16/16 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/app-redis-uninstall.json (sha256 e9a4ec9b2ad3)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/app-redis-uninstall.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (1 file(s), 77 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-31 | PASS | 8, 12, 13, 14 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: text of css=[data-uninstall-redis="managed"] (1): "O Redis do app, prefixo queue-probe:, vai para um dump; depois as chaves e o usuário queue-probe são apagados dos servid…"; css=[data-uninstall-confirm][disabled] is visible; "queue-probe-cache-" found 1×; "queue-probe-queue-" found 1×
- Visible result: css=[data-uninstall-redis="managed"] contains "prefixo queue-probe:"; visible: css=[data-uninstall-confirm][disabled]; page shows "queue-probe-cache-"; page shows "queue-probe-queue-"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 135 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 51 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 13 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 60 |
| 4 | wait |  | ok | waited 8000ms | 8006 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 159 |
| 6 | wait |  | ok | waited 2000ms | 2012 |
| 7 | click css=[data-uninstall-open] |  | ok | click css=[data-uninstall-open] | 71 |
| 8 | expect css=[data-uninstall-redis="managed"] | AC-BGR-31 | ok | text of css=[data-uninstall-redis="managed"] (1): "O Redis do app, prefixo queue-probe:, vai para um dump; depois as chaves e o usuário queue-probe são apagados dos servid…" | 26 |
| 9 | expect |  | ok | css=[data-uninstall-confirm][disabled] is visible | 3 |
| 10 | fill css=[data-uninstall-dialog] input |  | ok | filled css=[data-uninstall-dialog] input with "queue-probe" | 8 |
| 11 | click css=[data-uninstall-confirm] |  | ok | click css=[data-uninstall-confirm] | 36 |
| 12 | wait | AC-BGR-31 | ok | "queue-probe desinstalado" appeared | 822 |
| 13 | expect | AC-BGR-31 | ok | "queue-probe-cache-" found 1× | 2 |
| 14 | expect | AC-BGR-31 | ok | "queue-probe-queue-" found 1× | 2 |
| 15 | screenshot |  | ok | screenshot app-redis-uninstall-step-15-app-redis-uninstalled.png | 91 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 90 requests, 34 failed

