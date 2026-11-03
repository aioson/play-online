# Browser walkthrough — dev-mobile-correction

- Verdict: **PASS** (26/26 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/evidence/play-vivo/coordinator-20261003/dev-mobile-correction.json (sha256 8fa4a4768f85)
- Replay: `aioson browser:run . --script=.aioson/qa/evidence/play-vivo/coordinator-20261003/dev-mobile-correction.json --slug=play-vivo --cdp=http://127.0.0.1:9443`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-43 | PASS | 4, 5, 11, 12, 18, 19, 23 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules
- Trigger: click role=button[name="Limites"]
- Real boundary: (no boundary step proven)
- State change: eval → []; eval → 0; eval → true; eval → []; eval → 0; eval → true; eval → []; eval → 0; eval → true; eval → 0
- Visible result: url contains "/apps/bg-probe/schedules"; url contains "/heartbeat"; url contains "/runs"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 303 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 0 |
| 2 | snapshot |  | ok | aria snapshot: 84 lines (preview 55) | 80 |
| 3 | eval |  | ok | eval → [] | 4 |
| 4 | eval | AC-PV-43 | ok | eval → 0 | 1 |
| 5 | eval | AC-PV-43 | ok | eval → true | 1 |
| 6 | screenshot |  | ok | screenshot dev-mobile-correction-step-06-mobile-corrected-schedules.png | 86 |
| 7 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/heartbeat | 187 |
| 8 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/heartbeat | 0 |
| 9 | snapshot |  | ok | aria snapshot: 106 lines (preview 55) | 61 |
| 10 | eval |  | ok | eval → [] | 4 |
| 11 | eval | AC-PV-43 | ok | eval → 0 | 1 |
| 12 | eval | AC-PV-43 | ok | eval → true | 1 |
| 13 | screenshot |  | ok | screenshot dev-mobile-correction-step-13-mobile-corrected-heartbeat.png | 124 |
| 14 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/runs | 72 |
| 15 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/runs | 0 |
| 16 | snapshot |  | ok | aria snapshot: 78 lines (preview 55) | 36 |
| 17 | eval |  | ok | eval → [] | 2 |
| 18 | eval | AC-PV-43 | ok | eval → 0 | 1 |
| 19 | eval | AC-PV-43 | ok | eval → true | 1 |
| 20 | screenshot |  | ok | screenshot dev-mobile-correction-step-20-mobile-corrected-runs.png | 71 |
| 21 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 140 |
| 22 | click role=button[name="Limites"] |  | ok | click role=button[name="Limites"] | 90 |
| 23 | eval | AC-PV-43 | ok | eval → 0 | 4 |
| 24 | screenshot |  | ok | screenshot dev-mobile-correction-step-24-mobile-corrected-limits.png | 103 |
| 25 | press |  | ok | pressed Escape | 9 |

## Network: 124 requests, 41 failed

