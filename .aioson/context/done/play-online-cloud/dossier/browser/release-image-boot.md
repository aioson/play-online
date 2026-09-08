# Browser walkthrough — release-image-boot

- Verdict: **PASS** (7/7 steps executed ok)
- Target: http://localhost:13103/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/play-online-cloud/release-image-boot.json (sha256 11858dd05d03)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-cloud/release-image-boot.json --slug=play-online-cloud`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-08 | PASS | 0, 1, 2, 4, 5 |  |
| AC-CLOUD-14 | PASS | 3 |  |

## Production-path smoke (derived)

- Entry: http://localhost:13103/login
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: url is http://localhost:13103/login; eval → version=v0.1.0-rc.1 components=0-down claimed=yes; eval → anon=401
- Visible result: url contains "/login"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-CLOUD-08 | ok | navigated to http://localhost:13103/ | 363 |
| 1 | expect | AC-CLOUD-08 | ok | url is http://localhost:13103/login | 1 |
| 2 | eval | AC-CLOUD-08 | ok | eval → version=v0.1.0-rc.1 components=0-down claimed=yes | 191 |
| 3 | eval | AC-CLOUD-14 | ok | eval → anon=401 | 17 |
| 4 | goto | AC-CLOUD-08 | ok | navigated to http://flow-deck.127-0-0-1.sslip.io:18080/ | 2923 |
| 5 | wait role=heading[name="Entrar no Flow Deck"] | AC-CLOUD-08 | ok | role=heading[name="Entrar no Flow Deck"] is visible | 118 |
| 6 | screenshot |  | ok | screenshot release-image-boot-step-06-release-image-app.png | 87 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 401 (Unauthorized)

## Warnings

- step 0: landed on a login wall (http://localhost:13103/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

