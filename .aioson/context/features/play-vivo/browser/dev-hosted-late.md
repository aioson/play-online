# Browser walkthrough — dev-hosted-late

- Verdict: **PASS** (9/9 steps executed ok)
- Target: https://pvhost-35116.127-0-0-1.sslip.io:9547/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/evidence/play-vivo/coordinator-20261003/dev-hosted-late.json (sha256 d030ffbbf484)
- Replay: `aioson browser:run . --script=.aioson/qa/evidence/play-vivo/coordinator-20261003/dev-hosted-late.json --url=https://pvhost-35116.127-0-0-1.sslip.io:9547 --slug=play-vivo --cdp=http://127.0.0.1:9443`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-47 | PASS | 2, 3, 4, 5, 6 |  |

## Production-path smoke (derived)

- Entry: https://pvhost-35116.127-0-0-1.sslip.io:9547/heartbeat
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: url is https://pvhost-35116.127-0-0-1.sslip.io:9547/heartbeat; [data-testid="heartbeat-status"][data-mode="hosted"][data-state="late"] count = 1; [data-testid="hosted-source"] count = 1; eval → 0; eval → false; [data-testid="hosted-hint"] count = 1
- Visible result: url contains "/heartbeat"; [data-testid="heartbeat-status"][data-mode="hosted"][data-state="late"] >= 1; [data-testid="hosted-source"] >= 1; [data-testid="hosted-hint"] >= 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://pvhost-35116.127-0-0-1.sslip.io:9547/heartbeat | 204 |
| 1 | expect |  | ok | url is https://pvhost-35116.127-0-0-1.sslip.io:9547/heartbeat | 1 |
| 2 | expect [data-testid="heartbeat-status"][data-mode="hosted"][data-st… | AC-PV-47 | ok | [data-testid="heartbeat-status"][data-mode="hosted"][data-state="late"] count = 1 | 49 |
| 3 | expect [data-testid="hosted-source"] | AC-PV-47 | ok | [data-testid="hosted-source"] count = 1 | 6 |
| 4 | eval | AC-PV-47 | ok | eval → 0 | 9 |
| 5 | eval | AC-PV-47 | ok | eval → false | 1 |
| 6 | expect [data-testid="hosted-hint"] | AC-PV-47 | ok | [data-testid="hosted-hint"] count = 1 | 3 |
| 7 | snapshot |  | ok | aria snapshot: 100 lines (preview 85) | 26 |
| 8 | screenshot |  | ok | screenshot dev-hosted-late-step-08-dev-hosted-late.png | 135 |

## Network: 26 requests, 5 failed

