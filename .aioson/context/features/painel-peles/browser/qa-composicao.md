# Browser walkthrough — qa-composicao

- Verdict: **PASS** (14/14 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-composicao.json (sha256 ea8db82666e7)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-composicao.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (1 file(s), 46 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-08 | PASS | 3, 9, 10 |  |
| AC-PP-09 | PASS | 12 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=radio[name=/Solar/]
- Real boundary: POST https://play.127-0-0-1.sslip.io/settings → 200
- State change: eval → aioson; eval → /apps:h2/a12/b2 /install:h2/a6/b3 /repository:h2/a7/b2 /domains:h2/a9/b2 /settings:h11/a7/b17; eval → solar; eval → /apps:h2/a12/b2 /install:h2/a6/b3 /repository:h2/a7/b2 /domains:h2/a9/b2 /settings:h11/a7/b17; eval → {"state":"Online","color":"rgb(226, 207, 158)","bg":"rgba(0, 0, 0, 0)"}
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 188 |
| 1 | eval |  | ok | eval → aioson | 12 |
| 2 | reload |  | ok | reloaded | 82 |
| 3 | eval | AC-PP-08 | ok | eval → /apps:h2/a12/b2 /install:h2/a6/b3 /repository:h2/a7/b2 /domains:h2/a9/b2 /settings:h11/a7/b17 | 211 |
| 4 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 102 |
| 5 | click role=radio[name=/Solar/] |  | ok | click role=radio[name=/Solar/] | 91 |
| 6 | click role=button[name="Aplicar"] |  | ok | click role=button[name="Aplicar"] | 156 |
| 7 | wait |  | ok | network idle | 423 |
| 8 | reload |  | ok | reloaded | 61 |
| 9 | eval | AC-PP-08 | ok | eval → solar | 8 |
| 10 | eval | AC-PP-08 | ok | eval → /apps:h2/a12/b2 /install:h2/a6/b3 /repository:h2/a7/b2 /domains:h2/a9/b2 /settings:h11/a7/b17 | 162 |
| 11 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 47 |
| 12 | eval | AC-PP-09 | ok | eval → {"state":"Online","color":"rgb(226, 207, 158)","bg":"rgba(0, 0, 0, 0)"} | 8 |
| 13 | screenshot |  | ok | screenshot qa-composicao-step-13-qa-apps-solar.png | 54 |

## Network: 117 requests, 23 failed

