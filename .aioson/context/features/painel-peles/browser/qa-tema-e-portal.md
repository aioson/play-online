# Browser walkthrough — qa-tema-e-portal

- Verdict: **PASS** (32/32 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-tema-e-portal.json (sha256 0ce03c2886e3)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-tema-e-portal.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (2 file(s), 46 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-14 | PASS | 2, 6, 8 |  |
| AC-PP-16 | PASS | 15, 16, 19, 20, 25, 26, 29 |  |
| AC-PP-23 | PASS | 31 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=radio[name=/Solar/]
- Real boundary: POST https://play.127-0-0-1.sslip.io/settings → 200; POST https://play.127-0-0-1.sslip.io/settings → 200; POST https://play.127-0-0-1.sslip.io/settings → 200; POST https://play.127-0-0-1.sslip.io/settings → 200
- State change: eval → reset; eval → stored; eval → dark; eval → light; eval → aioson_theme=light; eval → reset; eval → solar/light; eval → aioson_theme=dark; eval → dark; eval → papel/dark; eval → light; eval → {"marca":"232 186 82","tinta":"11 10 8","superficie":"22 19 16","theme":"dark"}
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 186 |
| 1 | eval |  | ok | eval → reset | 11 |
| 2 | eval | AC-PP-14 | ok | eval → stored | 6 |
| 3 | reload |  | ok | reloaded | 112 |
| 4 | eval |  | ok | eval → dark | 7 |
| 5 | wait |  | ok | waited 1200ms | 1208 |
| 6 | eval | AC-PP-14 | ok | eval → light | 1 |
| 7 | reload |  | ok | reloaded | 51 |
| 8 | eval | AC-PP-14 | ok | eval → aioson_theme=light | 7 |
| 9 | eval |  | ok | eval → reset | 2 |
| 10 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 113 |
| 11 | click role=radio[name=/Solar/] |  | ok | click role=radio[name=/Solar/] | 85 |
| 12 | click role=button[name="Aplicar"] |  | ok | click role=button[name="Aplicar"] | 157 |
| 13 | wait |  | ok | network idle | 421 |
| 14 | reload |  | ok | reloaded | 68 |
| 15 | eval | AC-PP-16 | ok | eval → solar/light | 9 |
| 16 | click role=button[name="Escuro"][exact] | AC-PP-16 | ok | click role=button[name="Escuro"][exact] | 168 |
| 17 | wait |  | ok | network idle | 435 |
| 18 | reload |  | ok | reloaded | 61 |
| 19 | eval | AC-PP-16 | ok | eval → aioson_theme=dark | 8 |
| 20 | eval | AC-PP-16 | ok | eval → dark | 5 |
| 21 | click role=radio[name=/Papel/] |  | ok | click role=radio[name=/Papel/] | 76 |
| 22 | click role=button[name="Aplicar"] |  | ok | click role=button[name="Aplicar"] | 159 |
| 23 | wait |  | ok | network idle | 435 |
| 24 | reload |  | ok | reloaded | 60 |
| 25 | eval | AC-PP-16 | ok | eval → papel/dark | 7 |
| 26 | click role=button[name="Tema claro"] | AC-PP-16 | ok | click role=button[name="Tema claro"] | 167 |
| 27 | wait |  | ok | network idle | 422 |
| 28 | reload |  | ok | reloaded | 63 |
| 29 | eval | AC-PP-16 | ok | eval → light | 7 |
| 30 | goto |  | ok | navigated to https://127-0-0-1.sslip.io/ | 127 |
| 31 | eval | AC-PP-23 | ok | eval → {"marca":"232 186 82","tinta":"11 10 8","superficie":"22 19 16","theme":"dark"} | 11 |

## Network: 189 requests, 31 failed

