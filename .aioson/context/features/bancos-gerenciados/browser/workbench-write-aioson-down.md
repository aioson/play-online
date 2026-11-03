# Browser walkthrough — workbench-write-aioson-down

- Verdict: **PASS** (11/11 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/workbench-write-aioson-down.json (sha256 361f6b83121b)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/workbench-write-aioson-down.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-07 | PASS | 1 |  |
| AC-BGR-36 | PASS | 3, 7, 8 |  |
| AC-BGR-08 | PASS | 10 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/workbench
- Trigger: click css=[data-workbench-action="unlock"]
- Real boundary: (no boundary step proven)
- State change: (no post-action state check)
- Visible result: css=[data-write-seal="protected"] contains "Protegido · só leitura"; visible: css=[data-reauth-dialog="password"]; css=[data-reauth-error="aioson_com_unavailable"] contains "o aioson.com não respondeu. Nada foi liberado."; css=[data-reauth-error="aioson_com_unavailable"] contains "Ative o 2FA"; css=[data-write-seal="protected"] contains "Protegido"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 233 |
| 1 | expect css=[data-write-seal="protected"] | AC-BGR-07 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 327 |
| 2 | click css=[data-workbench-action="unlock"] |  | ok | click css=[data-workbench-action="unlock"] | 91 |
| 3 | expect | AC-BGR-36 | ok | css=[data-reauth-dialog="password"] is visible | 109 |
| 4 | fill css=[data-reauth-field="name"] |  | ok | filled css=[data-reauth-field="name"] with "aioson_app_db_probe" | 15 |
| 5 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 12 |
| 6 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 52 |
| 7 | expect css=[data-reauth-error="aioson_com_unavailable"] | AC-BGR-36 | ok | text of css=[data-reauth-error="aioson_com_unavailable"] (1): "Não foi possível conferir sua senha agora: o aioson.com não respondeu. Nada foi liberado. Ative o 2FA em Configurações p…" | 7557 |
| 8 | expect css=[data-reauth-error="aioson_com_unavailable"] | AC-BGR-36 | ok | text of css=[data-reauth-error="aioson_com_unavailable"] (1): "Não foi possível conferir sua senha agora: o aioson.com não respondeu. Nada foi liberado. Ative o 2FA em Configurações p…" | 3 |
| 9 | screenshot |  | ok | screenshot workbench-write-aioson-down-step-09-aioson-down.png | 118 |
| 10 | expect css=[data-write-seal="protected"] | AC-BGR-08 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 4 |

## Network: 30 requests, 9 failed

