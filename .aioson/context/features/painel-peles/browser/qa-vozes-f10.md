# Browser walkthrough — qa-vozes-f10

- Verdict: **PASS** (11/11 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-vozes-f10.json (sha256 8afbfa79576e)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-vozes-f10.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-12 | PASS | 3 |  |
| AC-PP-11 | PASS | 10 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=radio[name=/Papel/]
- Real boundary: POST https://play.127-0-0-1.sslip.io/settings → 200
- State change: eval → aioson; eval → loadedFamilies=[Inter, Inter Fallback, JetBrains Mono, JetBrains Mono Fallback, IBM Plex Sans, IBM Plex Sans Fallback, I…; eval → skin=papel h1Family=Fraunces, "Fraunces Fallback", Fraunces, Georgia, serif netFonts=3
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 191 |
| 1 | eval |  | ok | eval → aioson | 11 |
| 2 | reload |  | ok | reloaded | 77 |
| 3 | eval | AC-PP-12 | ok | eval → loadedFamilies=[Inter, Inter Fallback, JetBrains Mono, JetBrains Mono Fallback, IBM Plex Sans, IBM Plex Sans Fallback, I… | 8 |
| 4 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 112 |
| 5 | click role=radio[name=/Papel/] |  | ok | click role=radio[name=/Papel/] | 98 |
| 6 | click role=button[name="Aplicar"] |  | ok | click role=button[name="Aplicar"] | 182 |
| 7 | wait |  | ok | network idle | 408 |
| 8 | reload |  | ok | reloaded | 75 |
| 9 | wait |  | ok | waited 1200ms | 1207 |
| 10 | eval | AC-PP-11 | ok | eval → skin=papel h1Family=Fraunces, "Fraunces Fallback", Fraunces, Georgia, serif netFonts=3 | 3 |

## Network: 88 requests, 18 failed

