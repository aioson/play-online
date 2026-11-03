# Browser walkthrough — qa-independent-limits-final

- Verdict: **PASS** (19/19 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/play-vivo/qa-independent-limits-final.json (sha256 fe8f647d5776)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/qa-independent-limits-final.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9443`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-40 | PASS | 2, 3, 5, 6, 8, 11, 12, 13 |  |
| AC-PV-44 | PASS | 15, 16 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules
- Trigger: click role=button[name="Limites"][exact]
- Real boundary: POST /apps/bg-probe/schedules -> 200: answered 200; POST /apps/bg-probe/schedules -> 200: answered 200; POST /apps/bg-probe/schedules -> 200: answered 200
- State change: eval → 10|1|2; eval → 0; url is https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules; testid=app-limits is visible; eval → 10|1|2; eval → 0
- Visible result: url contains "/apps/bg-probe/schedules"; visible: testid=app-limits; url contains "/apps/bg-probe/schedules"; visible: testid=app-limits

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 265 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 1 |
| 2 | click role=button[name="Limites"][exact] | AC-PV-40 | ok | click role=button[name="Limites"][exact] | 249 |
| 3 | expect | AC-PV-40 | ok | testid=app-limits is visible | 4 |
| 4 | snapshot |  | ok | aria snapshot: 112 lines (preview 80) | 26 |
| 5 | eval | AC-PV-40 | ok | eval → 10\|1\|2 | 3 |
| 6 | click css=[data-act="save-limits"] | AC-PV-40 | ok | click css=[data-act="save-limits"] | 620 |
| 7 | wait css=dialog[open] |  | ok | css=dialog[open] is hidden | 8 |
| 8 | eval | AC-PV-40 | ok | eval → 0 | 2 |
| 9 | reload |  | ok | reloaded | 97 |
| 10 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 0 |
| 11 | click role=button[name="Limites"][exact] | AC-PV-40 | ok | click role=button[name="Limites"][exact] | 170 |
| 12 | expect | AC-PV-40 | ok | testid=app-limits is visible | 2 |
| 13 | eval | AC-PV-40 | ok | eval → 10\|1\|2 | 3 |
| 14 | screenshot |  | ok | screenshot qa-independent-limits-final-step-14-qa-independent-limits-reopened.png | 61 |
| 15 | press | AC-PV-44 | ok | pressed Escape | 8 |
| 16 | eval | AC-PV-44 | ok | eval → 0 | 1 |
| 17 | wait css=[data-testid="clock-staff"] svg |  | ok | css=[data-testid="clock-staff"] svg is visible | 8 |
| 18 | screenshot |  | ok | screenshot qa-independent-limits-final-step-18-qa-independent-schedules-rendered.png | 157 |

## Network: 70 requests, 21 failed

