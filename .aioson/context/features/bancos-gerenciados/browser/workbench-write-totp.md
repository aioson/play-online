# Browser walkthrough — workbench-write-totp

- Verdict: **PASS** (18/18 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/workbench-write-totp.json (sha256 b2b334d68cc8)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/workbench-write-totp.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 126 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-07 | PASS | 1 |  |
| AC-BGR-36 | PASS | 3, 4, 5, 6, 10, 14 |  |
| AC-BGR-08 | PASS | 11, 14, 17 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/workbench
- Trigger: click css=[data-workbench-action="unlock"]
- Real boundary: (no boundary step proven)
- State change: eval → false; eval → text|numeric|one-time-code|14; eval → filled
- Visible result: css=[data-write-seal="protected"] contains "Protegido · só leitura"; visible: css=[data-reauth-dialog="totp"]; css=[data-reauth-dialog="totp"] contains "Código do app autenticador"; css=[data-reauth-error="invalid"] contains "Código inválido"; css=[data-write-seal="protected"] contains "Protegido"; css=[data-write-seal="unlocked"] contains "Escrita liberada"; css=[data-write-seal="protected"] contains "Protegido · só leitura"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 345 |
| 1 | expect css=[data-write-seal="protected"] | AC-BGR-07 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 224 |
| 2 | click css=[data-workbench-action="unlock"] |  | ok | click css=[data-workbench-action="unlock"] | 91 |
| 3 | expect | AC-BGR-36 | ok | css=[data-reauth-dialog="totp"] is visible | 118 |
| 4 | expect css=[data-reauth-dialog="totp"] | AC-BGR-36 | ok | text of css=[data-reauth-dialog="totp"] (1): "Liberar escrita em aioson_app_db_probe?Por 10 minutos, UPDATE, INSERT, DELETE e mudanças de estrutura rodam neste banco,…" | 4 |
| 5 | eval | AC-BGR-36 | ok | eval → false | 1 |
| 6 | eval | AC-BGR-36 | ok | eval → text\|numeric\|one-time-code\|14 | 2 |
| 7 | fill css=[data-reauth-field="name"] |  | ok | filled css=[data-reauth-field="name"] with "aioson_app_db_probe" | 10 |
| 8 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 8 |
| 9 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 60 |
| 10 | expect css=[data-reauth-error="invalid"] | AC-BGR-36 | ok | text of css=[data-reauth-error="invalid"] (1): "Código inválido. Tente de novo ou use um código de recuperação." | 119 |
| 11 | expect css=[data-write-seal="protected"] | AC-BGR-08 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 3 |
| 12 | eval |  | ok | eval → filled | 79 |
| 13 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 39 |
| 14 | expect css=[data-write-seal="unlocked"] | AC-BGR-08, AC-BGR-36 | ok | text of css=[data-write-seal="unlocked"] (1): "Escrita liberadaComandos que escrevem rodam em aioson_app_db_probe, e as células da grade ficam editáveis. Tudo vai para…" | 114 |
| 15 | screenshot |  | ok | screenshot workbench-write-totp-step-15-totp-unlocked.png | 129 |
| 16 | click css=[data-workbench-action="lock"] |  | ok | click css=[data-workbench-action="lock"] | 41 |
| 17 | expect css=[data-write-seal="protected"] | AC-BGR-08 | ok | text of css=[data-write-seal="protected"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 124 |

## Network: 32 requests, 12 failed

