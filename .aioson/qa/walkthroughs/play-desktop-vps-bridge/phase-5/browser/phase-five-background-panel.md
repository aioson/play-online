# Browser walkthrough — phase-five-background-panel

- Verdict: **PASS** (17/17 steps executed ok)
- Target: http://127.0.0.1:13005/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Session loaded from: .aioson/runtime/phase-five-panel-state.json
- Script: .aioson/qa/walkthroughs/play-desktop-vps-bridge/phase-5/background-panel.json (sha256 acb48777f2ac)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-desktop-vps-bridge/phase-5/background-panel.json --slug=play-desktop-vps-bridge --state=.aioson/runtime/phase-five-panel-state.json`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PDVB-45 | PASS | 1, 4, 5, 6, 7, 9, 11, 13, 14, 16 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13005/apps/bg-probe/workers
- Trigger: click role=button[name="Religar"][exact]
- Real boundary: POST /apps/bg-probe/workers -> 200: answered 200
- State change: css=[data-testid=app-schedule][data-name=tick] is visible; css=[data-testid=app-queue][data-name=outbox] is visible; css=[data-testid=app-queue][data-name=jobs] is visible; text of css=[data-testid=run-row][data-failed=false]>>first (1): "tickbg-probe · #22ok01/12 15:3722 ms"
- Visible result: visible: css=[data-testid=app-worker][data-name=probe-worker][data-state=crash_loop]; visible: role=button[name="Religar worker"][exact]; visible: css=[data-testid=app-worker][data-name=probe-worker][data-state=running]; css=[data-testid=app-worker][data-name=probe-worker] [data-field=memory] contains "/[0-9]/"; css=[data-testid=app-worker][data-name=probe-worker] [data-field=command] contains "node worker.mjs"; page shows "[probe-worker] started"; visible: css=[data-testid=app-schedule][data-name=tick]; visible: css=[data-testid=app-queue][data-name=outbox]; visible: css=[data-testid=app-queue][data-name=jobs]; css=[data-testid=run-row][data-failed=false]>>first contains "tick"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13005/apps/bg-probe/workers | 712 |
| 1 | expect | AC-PDVB-45 | ok | css=[data-testid=app-worker][data-name=probe-worker][data-state=crash_loop] is visible | 254 |
| 2 | click role=button[name="Religar"][exact] |  | ok | click role=button[name="Religar"][exact] | 212 |
| 3 | expect |  | ok | role=button[name="Religar worker"][exact] is visible | 6 |
| 4 | click role=button[name="Religar worker"][exact] | AC-PDVB-45 | ok | click role=button[name="Religar worker"][exact] | 2903 |
| 5 | expect | AC-PDVB-45 | ok | css=[data-testid=app-worker][data-name=probe-worker][data-state=running] is visible | 1514 |
| 6 | expect css=[data-testid=app-worker][data-name=probe-worker] [data-f… | AC-PDVB-45 | ok | text of css=[data-testid=app-worker][data-name=probe-worker] [data-field=memory] (1): "Memória: 9 MB" | 20 |
| 7 | expect css=[data-testid=app-worker][data-name=probe-worker] [data-f… | AC-PDVB-45 | ok | text of css=[data-testid=app-worker][data-name=probe-worker] [data-field=command] (1): "node worker.mjs" | 3 |
| 8 | click role=button[name="Logs"][exact] |  | ok | click role=button[name="Logs"][exact] | 57 |
| 9 | expect | AC-PDVB-45 | ok | "[probe-worker] started" found 1× | 120 |
| 10 | goto |  | ok | navigated to http://127.0.0.1:13005/apps/bg-probe/schedules | 361 |
| 11 | expect | AC-PDVB-45 | ok | css=[data-testid=app-schedule][data-name=tick] is visible | 117 |
| 12 | goto |  | ok | navigated to http://127.0.0.1:13005/apps/bg-probe/queues | 363 |
| 13 | expect | AC-PDVB-45 | ok | css=[data-testid=app-queue][data-name=outbox] is visible | 30 |
| 14 | expect | AC-PDVB-45 | ok | css=[data-testid=app-queue][data-name=jobs] is visible | 2 |
| 15 | goto |  | ok | navigated to http://127.0.0.1:13005/apps/bg-probe/runs | 290 |
| 16 | expect css=[data-testid=run-row][data-failed=false]>>first | AC-PDVB-45 | ok | text of css=[data-testid=run-row][data-failed=false]>>first (1): "tickbg-probe · #22ok01/12 15:3722 ms" | 389 |

## Network: 157 requests, 4 failed

