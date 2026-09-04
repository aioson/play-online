# Browser walkthrough — qa-mobile-i18n

- Verdict: **PASS** (13/13 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/painel-peles-qa/qa-mobile-i18n.json (sha256 63590fa68952)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-mobile-i18n.json --url=https://play.127-0-0-1.sslip.io --slug=painel-peles`
- Artifacts: the folder holds this run only (3 file(s), 100 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PP-28 | PASS | 3, 4, 5 |  |
| AC-PP-22 | PASS | 6, 9, 10 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: selected "en" in role=combobox[name="Trocar idioma"]
- Real boundary: (no boundary step proven)
- State change: eval → {"pageScrollW":538,"clientW":360}; eval → {"measured":"DIV.rounded-md.border.border-border","cardScrollW":264,"cardWidth":266,"cardRight":514,"viewportW":360,"ove…; eval → true; eval → {"total":13,"under44":[]}; eval → {"group":"Choose the panel skin","first":"AiosonappliedThe ecosystem's Design DNA: warm ink, gold as the brand's baton, …; eval → {"leaked":[]}
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 197 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 146 |
| 2 | eval |  | ok | eval → {"pageScrollW":538,"clientW":360} | 20 |
| 3 | eval | AC-PP-28 | ok | eval → {"measured":"DIV.rounded-md.border.border-border","cardScrollW":264,"cardWidth":266,"cardRight":514,"viewportW":360,"ove… | 3 |
| 4 | eval | AC-PP-28 | ok | eval → true | 4 |
| 5 | eval | AC-PP-28 | ok | eval → {"total":13,"under44":[]} | 3 |
| 6 | select role=combobox[name="Trocar idioma"] | AC-PP-22 | ok | selected "en" in role=combobox[name="Trocar idioma"] | 41 |
| 7 | wait |  | ok | network idle | 540 |
| 8 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 63 |
| 9 | eval | AC-PP-22 | ok | eval → {"group":"Choose the panel skin","first":"AiosonappliedThe ecosystem's Design DNA: warm ink, gold as the brand's baton, … | 8 |
| 10 | eval | AC-PP-22 | ok | eval → {"leaked":[]} | 4 |
| 11 | screenshot |  | ok | screenshot qa-mobile-i18n-step-11-qa-aparencia-360-en.png | 29 |
| 12 | select role=combobox |  | ok | selected "pt-BR" in role=combobox | 19 |

## Network: 66 requests, 6 failed

