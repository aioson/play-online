# Browser walkthrough — qa-recheck-lifecycle

- Verdict: **PASS** (12/12 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: .aioson/qa/walkthroughs/canal-repositorio/qa-recheck-lifecycle.json (sha256 1794c648b0be)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/qa-recheck-lifecycle.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (1 file(s), 86 KB from the previous run cleared)

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/flow-deck
- Trigger: click css=button:text-is("Parar")
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/flow-deck → 200; POST https://play.127-0-0-1.sslip.io/apps/flow-deck → 200; POST https://play.127-0-0-1.sslip.io/apps/flow-deck → 200
- State change: (no post-action state check)
- Visible result: page shows "status running"; page shows "status stopped"; page shows "status running"; page shows "status running"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 219 |
| 1 | expect |  | ok | "status running" found 1× | 56 |
| 2 | click css=button:text-is("Parar") |  | ok | click css=button:text-is("Parar") | 287 |
| 3 | wait |  | ok | waited 2500ms | 2516 |
| 4 | expect |  | ok | "status stopped" found 1× | 3 |
| 5 | click css=button:text-is("Iniciar") |  | ok | click css=button:text-is("Iniciar") | 125 |
| 6 | wait |  | ok | waited 4000ms | 4003 |
| 7 | expect |  | ok | "status running" found 1× | 3 |
| 8 | click css=button:text-is("Reiniciar") |  | ok | click css=button:text-is("Reiniciar") | 227 |
| 9 | wait |  | ok | waited 4000ms | 4013 |
| 10 | expect |  | ok | "status running" found 1× | 4 |
| 11 | screenshot |  | ok | screenshot qa-recheck-lifecycle-step-11-after-cycle.png | 114 |

## Network: 47 requests, 22 failed

