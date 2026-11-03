# Browser walkthrough — qa-seal-other-session

- Verdict: **PASS** (14/14 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-seal-other-session.json (sha256 70eb4e75bdc7)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-seal-other-session.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-08 | PASS | 2, 10, 12, 13 |  |
| AC-BGR-07 | PASS | 12, 13 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/workbench
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST /api/workbench/execute -> 200: answered 200
- State change: text of role=region[name="Bancada"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…"; "/UPDATE recusado: o banco está protegido/" found 1×
- Visible result: role=region[name="Bancada"] contains "Escrita liberada"; role=region[name="Bancada"] contains "Protegido · só leitura"; page shows "/UPDATE recusado: o banco está protegido/"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 412 |
| 1 | wait |  | ok | "Servidor do Play · MariaDB" appeared | 318 |
| 2 | expect role=region[name="Bancada"] | AC-BGR-08 | ok | text of role=region[name="Bancada"] (1): "Escrita liberadaComandos que escrevem rodam em aioson_app_db_probe, e as células da grade ficam editáveis. Tudo vai para…" | 49 |
| 3 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 134 |
| 4 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 65 |
| 5 | fill label=Password |  | ok | filled label=Password with (masked) | 14 |
| 6 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 90 |
| 7 | wait |  | ok | waited 8000ms | 8014 |
| 8 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 142 |
| 9 | wait |  | ok | "Servidor do Play · MariaDB" appeared | 153 |
| 10 | expect role=region[name="Bancada"] | AC-BGR-08 | ok | text of role=region[name="Bancada"] (1): "Protegido · só leituraCada consulta roda numa transação só de leitura, desfeita no fim. aioson_app_db_probe · servidor d…" | 43 |
| 11 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "UPDATE notes SET text = 'qa-outra-sessao' WHERE id = 1" | 35 |
| 12 | click role=button[name="Executar"] | AC-BGR-07, AC-BGR-08 | ok | click role=button[name="Executar"] | 183 |
| 13 | expect | AC-BGR-07, AC-BGR-08 | ok | "/UPDATE recusado: o banco está protegido/" found 1× | 4 |

## Network: 103 requests, 32 failed

