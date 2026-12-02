# Browser walkthrough — panel-tunnel-two-vps

- Verdict: **PASS** (19/19 steps executed ok)
- Target: http://vps1.localhost:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/play-desktop-vps-bridge/panel-tunnel-two-vps.json (sha256 fbbaa6ee0c38)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-desktop-vps-bridge/panel-tunnel-two-vps.json --url=http://vps1.localhost:13003 --slug=play-desktop-vps-bridge`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PDVB-38 | PASS | 0, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18 |  |

## Production-path smoke (derived)

- Entry: http://vps1.localhost:13003/login
- Trigger: filled role=textbox[name="Email"] with "dono-vps@simulacao.test"
- Real boundary: POST http://vps1.localhost:13003/login → 303; POST http://vps2.localhost:13004/firstrun → 303
- State change: url is http://127.0.0.1:13006/login; url is http://vps2.localhost:13004/firstrun; url is http://vps2.localhost:13004/firstrun/workspace; url is http://vps2.localhost:13004/apps; url is http://vps1.localhost:13003/apps; url is http://vps2.localhost:13004/apps
- Visible result: url contains "http://vps1.localhost:13003/apps"; url contains "/^http:\/\/127\.0\.0\.1:13006\/login/"; url contains "http://vps2.localhost:13004/firstrun"; url contains "http://vps2.localhost:13004/firstrun/workspace"; url contains "http://vps2.localhost:13004/apps"; url contains "http://vps1.localhost:13003/apps"; url contains "http://vps2.localhost:13004/apps"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-PDVB-38 | ok | navigated to http://vps1.localhost:13003/login | 835 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono-vps@simulacao.test" | 150 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 18 |
| 3 | click role=button[name="Entrar"] | AC-PDVB-38 | ok | click role=button[name="Entrar"] | 1439 |
| 4 | expect | AC-PDVB-38 | ok | url is http://vps1.localhost:13003/apps | 217 |
| 5 | goto | AC-PDVB-38 | ok | navigated to http://127.0.0.1:13006/apps | 730 |
| 6 | expect | AC-PDVB-38 | ok | url is http://127.0.0.1:13006/login | 0 |
| 7 | goto | AC-PDVB-38 | ok | navigated to http://vps2.localhost:13004/apps | 1417 |
| 8 | expect | AC-PDVB-38 | ok | url is http://vps2.localhost:13004/firstrun | 0 |
| 9 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono-vps@simulacao.test" | 48 |
| 10 | fill label=Password |  | ok | filled label=Password with (masked) | 12 |
| 11 | click role=button[name="Entrar"] | AC-PDVB-38 | ok | click role=button[name="Entrar"] | 1385 |
| 12 | expect | AC-PDVB-38 | ok | url is http://vps2.localhost:13004/firstrun/workspace | 0 |
| 13 | click role=link[name="Pular por agora →"] | AC-PDVB-38 | ok | click role=link[name="Pular por agora →"] | 177 |
| 14 | expect | AC-PDVB-38 | ok | url is http://vps2.localhost:13004/apps | 0 |
| 15 | goto | AC-PDVB-38 | ok | navigated to http://vps1.localhost:13003/apps | 585 |
| 16 | expect | AC-PDVB-38 | ok | url is http://vps1.localhost:13003/apps | 0 |
| 17 | goto | AC-PDVB-38 | ok | navigated to http://vps2.localhost:13004/apps | 702 |
| 18 | expect | AC-PDVB-38 | ok | url is http://vps2.localhost:13004/apps | 0 |

## Network: 136 requests, 4 failed

## Warnings

- step 5: landed on a login wall (http://127.0.0.1:13006/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

