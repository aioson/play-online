# Browser walkthrough — channel-card-surface

- Verdict: **PASS** (9/9 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/project-deploy-channel/channel-card-surface.json (sha256 8cf17530cea7)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/project-deploy-channel/channel-card-surface.json --url=https://play.127-0-0-1.sslip.io --slug=project-deploy-channel`
- Artifacts: the folder holds this run only (2 file(s), 74 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PDC-16 | PASS | 2, 3, 4, 5, 6 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: (none)
- Real boundary: GET /apps/flow-deck -> 200: answered 200
- State change: url is https://play.127-0-0-1.sslip.io/apps; role=heading[name="flow-deck"][level=1] is visible; role=heading[name="Atualizações do Catálogo"] is visible; role=heading[name=/^Deploy$/] is not visible; role=button[name=/[Hh]abilitar canal/] is not visible
- Visible result: url contains "/apps"; visible: role=heading[name="flow-deck"][level=1]; visible: role=heading[name="Atualizações do Catálogo"]; hidden: role=heading[name=/^Deploy$/]; hidden: role=button[name=/[Hh]abilitar canal/]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 3324 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 2 | goto | AC-PDC-16 | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 249 |
| 3 | expect | AC-PDC-16 | ok | role=heading[name="flow-deck"][level=1] is visible | 87 |
| 4 | expect | AC-PDC-16 | ok | role=heading[name="Atualizações do Catálogo"] is visible | 10 |
| 5 | expect | AC-PDC-16 | ok | role=heading[name=/^Deploy$/] is not visible | 5 |
| 6 | expect | AC-PDC-16 | ok | role=button[name=/[Hh]abilitar canal/] is not visible | 14 |
| 7 | snapshot |  | ok | aria snapshot: 70 lines | 33 |
| 8 | screenshot |  | ok | screenshot channel-card-surface-step-08-flow-deck-detail-marketplace.png | 63 |

## Network: 39 requests, 9 failed

