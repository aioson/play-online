# Browser walkthrough — qa-aparencia-core

- Verdict: **PASS** (42/42 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-aparencia-core.json (sha256 02cbb85b6002)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-aparencia-core.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (1 file(s), 80 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-02 | PASS | 4, 5 |  |
| AC-PP-05 | PASS | 6 |  |
| AC-PP-04 | PASS | 8, 9, 10, 11, 12, 13, 14, 15 |  |
| AC-PP-18 | PASS | 16, 17, 18, 19, 20 |  |
| AC-PP-20 | PASS | 21, 22, 23 |  |
| AC-PP-19 | PASS | 24, 25, 27, 29, 31 |  |
| AC-PP-15 | PASS | 32, 34, 35 |  |
| AC-PP-21 | PASS | 37, 40 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=radio[name=/Grafite/]
- Real boundary: POST https://play.127-0-0-1.sslip.io/settings → 200; POST https://play.127-0-0-1.sslip.io/settings → 200
- State change: eval → reset; eval → 0; eval → aioson/dark; eval → true; eval → grafite; eval → 0; eval → aioson; eval → 0; eval → aioson_skin=cobalto; eval → cobalto; eval → cobalto; eval → set; eval → aioson; eval → true; eval → aioson/dark
- Visible result: url contains "/apps"; role=radio = 8; visible: role=radio[name=/Grafite/]; visible: role=radio[name=/Papel/]; visible: role=radio[name=/Legado/]; visible: role=radio[name=/Forja/]; visible: role=radio[name=/Aurora/]; visible: role=radio[name=/Cobalto/]; visible: role=radio[name=/Solar/]; role=status contains "Grafite"; enabled: role=button[name="Aplicar"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 291 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 2 | eval |  | ok | eval → reset | 12 |
| 3 | reload |  | ok | reloaded | 103 |
| 4 | eval | AC-PP-02 | ok | eval → 0 | 8 |
| 5 | eval | AC-PP-02 | ok | eval → aioson/dark | 1 |
| 6 | eval | AC-PP-05 | ok | eval → true | 2 |
| 7 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 127 |
| 8 | expect role=radio | AC-PP-04 | ok | role=radio count = 8 | 41 |
| 9 | expect | AC-PP-04 | ok | role=radio[name=/Grafite/] is visible | 9 |
| 10 | expect | AC-PP-04 | ok | role=radio[name=/Papel/] is visible | 4 |
| 11 | expect | AC-PP-04 | ok | role=radio[name=/Legado/] is visible | 4 |
| 12 | expect | AC-PP-04 | ok | role=radio[name=/Forja/] is visible | 4 |
| 13 | expect | AC-PP-04 | ok | role=radio[name=/Aurora/] is visible | 4 |
| 14 | expect | AC-PP-04 | ok | role=radio[name=/Cobalto/] is visible | 3 |
| 15 | expect | AC-PP-04 | ok | role=radio[name=/Solar/] is visible | 2 |
| 16 | click role=radio[name=/Grafite/] | AC-PP-18 | ok | click role=radio[name=/Grafite/] | 86 |
| 17 | eval | AC-PP-18 | ok | eval → grafite | 3 |
| 18 | eval | AC-PP-18 | ok | eval → 0 | 2 |
| 19 | expect role=status | AC-PP-18 | ok | text of role=status (1): "Pré-visualizaçãoGrafiteVendo Grafite. Aplicar grava a escolha; cancelar volta para Aioson.CancelarAplicar" | 64 |
| 20 | expect | AC-PP-18 | ok | role=button[name="Aplicar"] is enabled | 5 |
| 21 | click role=button[name="Cancelar"] | AC-PP-20 | ok | click role=button[name="Cancelar"] | 66 |
| 22 | eval | AC-PP-20 | ok | eval → aioson | 4 |
| 23 | eval | AC-PP-20 | ok | eval → 0 | 2 |
| 24 | click role=radio[name=/Cobalto/] | AC-PP-19 | ok | click role=radio[name=/Cobalto/] | 98 |
| 25 | click role=button[name="Aplicar"] | AC-PP-19 | ok | click role=button[name="Aplicar"] | 170 |
| 26 | wait |  | ok | network idle | 407 |
| 27 | eval | AC-PP-19 | ok | eval → aioson_skin=cobalto | 2 |
| 28 | reload |  | ok | reloaded | 79 |
| 29 | eval | AC-PP-19 | ok | eval → cobalto | 8 |
| 30 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 69 |
| 31 | eval | AC-PP-19 | ok | eval → cobalto | 7 |
| 32 | eval | AC-PP-15 | ok | eval → set | 2 |
| 33 | reload |  | ok | reloaded | 79 |
| 34 | eval | AC-PP-15 | ok | eval → aioson | 6 |
| 35 | eval | AC-PP-15 | ok | eval → true | 1 |
| 36 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 84 |
| 37 | click role=button[name=/Restaurar o padrão do produto/] | AC-PP-21 | ok | click role=button[name=/Restaurar o padrão do produto/] | 169 |
| 38 | wait |  | ok | network idle | 421 |
| 39 | reload |  | ok | reloaded | 61 |
| 40 | eval | AC-PP-21 | ok | eval → aioson/dark | 8 |
| 41 | screenshot |  | ok | screenshot qa-aparencia-core-step-41-qa-restaurado-aioson-tinta.png | 59 |

## Network: 195 requests, 31 failed

