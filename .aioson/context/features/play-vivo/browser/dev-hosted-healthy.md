# Browser walkthrough — dev-hosted-healthy

- Verdict: **PASS** (8/8 steps executed ok)
- Target: https://pvhost-35116.127-0-0-1.sslip.io:9547/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/evidence/play-vivo/coordinator-20261003/dev-hosted-healthy.json (sha256 c8b333c0c4fc)
- Replay: `aioson browser:run . --script=.aioson/qa/evidence/play-vivo/coordinator-20261003/dev-hosted-healthy.json --url=https://pvhost-35116.127-0-0-1.sslip.io:9547 --slug=play-vivo --cdp=http://127.0.0.1:9443`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-47 | PASS | 2, 3, 4, 5 |  |

## Production-path smoke (derived)

- Entry: https://pvhost-35116.127-0-0-1.sslip.io:9547/heartbeat
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: url is https://pvhost-35116.127-0-0-1.sslip.io:9547/heartbeat; [data-testid="heartbeat-status"][data-mode="hosted"][data-state="beating"] count = 1; [data-testid="hosted-source"] count = 1; eval → 0; eval → false
- Visible result: url contains "/heartbeat"; [data-testid="heartbeat-status"][data-mode="hosted"][data-state="beating"] >= 1; [data-testid="hosted-source"] >= 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://pvhost-35116.127-0-0-1.sslip.io:9547/heartbeat | 202 |
| 1 | expect |  | ok | url is https://pvhost-35116.127-0-0-1.sslip.io:9547/heartbeat | 0 |
| 2 | expect [data-testid="heartbeat-status"][data-mode="hosted"][data-st… | AC-PV-47 | ok | [data-testid="heartbeat-status"][data-mode="hosted"][data-state="beating"] count = 1 | 52 |
| 3 | expect [data-testid="hosted-source"] | AC-PV-47 | ok | [data-testid="hosted-source"] count = 1 | 9 |
| 4 | eval | AC-PV-47 | ok | eval → 0 | 8 |
| 5 | eval | AC-PV-47 | ok | eval → false | 2 |
| 6 | snapshot |  | ok | aria snapshot: 97 lines (preview 85) | 25 |
| 7 | screenshot |  | ok | screenshot dev-hosted-healthy-step-07-dev-hosted-healthy.png | 131 |

## Network: 26 requests, 4 failed

