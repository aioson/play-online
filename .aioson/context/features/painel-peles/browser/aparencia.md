# Browser walkthrough — aparencia

- Verdict: **PASS** (33/33 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles/aparencia.json (sha256 a69014802227)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles/aparencia.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (2 file(s), 173 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-18 | PASS | 3, 5, 9, 10, 11, 13 |  |
| AC-PP-04 | PASS | 6, 7 |  |
| AC-PP-10 | PASS | 8, 12 |  |
| AC-PP-20 | PASS | 15, 16 |  |
| AC-PP-19 | PASS | 18, 20, 21, 23, 24, 25 |  |
| AC-PP-08 | PASS | 26 |  |
| AC-PP-21 | PASS | 28, 31 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=link[name="Configurações"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/settings → 200; POST https://play.127-0-0-1.sslip.io/settings → 200
- State change: eval → limpo; eval → Cancelar; eval → legado; eval → 34 197 94; eval → false; eval → aioson; eval → true; eval → legado; eval → legado; eval → Apps instalados; eval → aioson/dark
- Visible result: url contains "/apps"; url contains "/settings"; visible: role=heading[name="Aparência"]; visible: role=radiogroup[name="Escolha a pele do painel"]; visible: role=radio[name=/Aioson/]; visible: role=radio[name=/Legado/]; visible: text=/Pele Legado aplicada/

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 202 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 2 | eval |  | ok | eval → limpo | 20 |
| 3 | click role=link[name="Configurações"] | AC-PP-18 | ok | click role=link[name="Configurações"] | 71 |
| 4 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/settings | 103 |
| 5 | expect | AC-PP-18 | ok | role=heading[name="Aparência"] is visible | 4 |
| 6 | expect | AC-PP-04 | ok | role=radiogroup[name="Escolha a pele do painel"] is visible | 5 |
| 7 | expect | AC-PP-04 | ok | role=radio[name=/Aioson/] is visible | 3 |
| 8 | expect | AC-PP-10 | ok | role=radio[name=/Legado/] is visible | 3 |
| 9 | eval | AC-PP-18 | ok | eval → Cancelar | 1 |
| 10 | click role=radio[name=/Legado/] | AC-PP-18 | ok | click role=radio[name=/Legado/] | 62 |
| 11 | eval | AC-PP-18 | ok | eval → legado | 2 |
| 12 | eval | AC-PP-10 | ok | eval → 34 197 94 | 1 |
| 13 | eval | AC-PP-18 | ok | eval → false | 1 |
| 14 | screenshot |  | ok | screenshot aparencia-step-14-aparencia-previsualizando-legado.png | 82 |
| 15 | click role=button[name="Cancelar"] | AC-PP-20 | ok | click role=button[name="Cancelar"] | 75 |
| 16 | eval | AC-PP-20 | ok | eval → aioson | 1 |
| 17 | click role=radio[name=/Legado/] |  | ok | click role=radio[name=/Legado/] | 248 |
| 18 | click role=button[name="Aplicar"] | AC-PP-19 | ok | click role=button[name="Aplicar"] | 73 |
| 19 | wait |  | ok | waited 2500ms | 2501 |
| 20 | eval | AC-PP-19 | ok | eval → true | 1 |
| 21 | expect | AC-PP-19 | ok | text=/Pele Legado aplicada/ is visible | 4 |
| 22 | reload |  | ok | reloaded | 82 |
| 23 | eval | AC-PP-19 | ok | eval → legado | 7 |
| 24 | goto | AC-PP-19 | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 93 |
| 25 | eval | AC-PP-19 | ok | eval → legado | 8 |
| 26 | eval | AC-PP-08 | ok | eval → Apps instalados | 1 |
| 27 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 94 |
| 28 | click role=button[name="Restaurar o padrão do produto"] | AC-PP-21 | ok | click role=button[name="Restaurar o padrão do produto"] | 188 |
| 29 | wait |  | ok | waited 2500ms | 2509 |
| 30 | reload |  | ok | reloaded | 87 |
| 31 | eval | AC-PP-21 | ok | eval → aioson/dark | 8 |
| 32 | screenshot |  | ok | screenshot aparencia-step-32-aparencia-restaurada.png | 52 |

## Network: 111 requests, 20 failed

