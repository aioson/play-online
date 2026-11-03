# Browser walkthrough — runs-screen

- Verdict: **PASS** (42/42 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/play-vivo/runs-screen.json (sha256 caad570313dc)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/runs-screen.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9443`
- Artifacts: the folder holds this run only (2 file(s), 76 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-19 | PASS | 8, 9, 14, 15 |  |
| AC-PV-20 | PASS | 10, 11 |  |
| AC-PV-22 | PASS | 12, 13, 22, 24 |  |
| AC-PV-23 | PASS | 16, 17, 18, 25, 26, 27 |  |
| AC-PV-44 | PASS | 19, 20, 21 |  |
| AC-PV-42 | PASS | 30, 32, 33, 34 |  |
| AC-PV-43 | PASS | 36, 37, 38, 39, 40 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/runs; [data-testid="clock-staff"] count = 1; [data-testid="clock-staff-kpis"] count = 1; [data-testid="runs-summary-blocks"] count = 1; [data-testid="attention-block"] count = 1; [data-testid="runs-list"] [data-testid="run-row"] count = 20; [data-testid="runs-showing"] count = 1; [data-testid="run-detail"] count = 1; [data-testid="run-start"] count = 1; [data-testid="run-policies"] count = 1; [data-act="copy-output"] count = 1; eval → dialog-open; eval → 0; [data-testid="run-row"] count = 20; [data-act="retry-run"] count = 1; [data-testid="background-state"] count = 2; [data-act="state-clear-filters"] count = 1; eval → 0; eval → desktop; eval → 0; eval → desktop
- Visible result: url contains "/runs"; [data-testid="clock-staff"] >= 1; [data-testid="clock-staff-kpis"] >= 1; [data-testid="runs-summary-blocks"] >= 1; [data-testid="attention-block"] >= 1; [data-testid="runs-list"] [data-testid="run-row"] >= 1; [data-testid="runs-showing"] >= 1; [data-testid="run-detail"] >= 1; [data-testid="run-start"] >= 1; [data-testid="run-policies"] >= 1; [data-act="copy-output"] >= 1; [data-testid="run-row"] >= 1; [data-act="retry-run"] >= 1; [data-testid="background-state"] >= 1; [data-act="state-clear-filters"] >= 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 136 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 59 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 10 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 48 |
| 4 | wait |  | ok | waited 8000ms | 8002 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/runs | 101 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/runs | 0 |
| 7 | snapshot |  | ok | aria snapshot: 79 lines | 43 |
| 8 | expect [data-testid="clock-staff"] | AC-PV-19 | ok | [data-testid="clock-staff"] count = 1 | 121 |
| 9 | expect [data-testid="clock-staff-kpis"] | AC-PV-19 | ok | [data-testid="clock-staff-kpis"] count = 1 | 12 |
| 10 | expect [data-testid="runs-summary-blocks"] | AC-PV-20 | ok | [data-testid="runs-summary-blocks"] count = 1 | 4 |
| 11 | expect [data-testid="attention-block"] | AC-PV-20 | ok | [data-testid="attention-block"] count = 1 | 3 |
| 12 | expect [data-testid="runs-list"] [data-testid="run-row"] | AC-PV-22 | ok | [data-testid="runs-list"] [data-testid="run-row"] count = 20 | 3 |
| 13 | expect [data-testid="runs-showing"] | AC-PV-22 | ok | [data-testid="runs-showing"] count = 1 | 2 |
| 14 | click css=[data-part="note"][data-tone="failed"] >> nth=0 | AC-PV-19 | ok | click css=[data-part="note"][data-tone="failed"] >> nth=0 | 109 |
| 15 | expect [data-testid="run-detail"] | AC-PV-19 | ok | [data-testid="run-detail"] count = 1 | 2 |
| 16 | expect [data-testid="run-start"] | AC-PV-23 | ok | [data-testid="run-start"] count = 1 | 118 |
| 17 | expect [data-testid="run-policies"] | AC-PV-23 | ok | [data-testid="run-policies"] count = 1 | 1 |
| 18 | expect [data-act="copy-output"] | AC-PV-23 | ok | [data-act="copy-output"] count = 1 | 2 |
| 19 | eval | AC-PV-44 | ok | eval → dialog-open | 3 |
| 20 | press | AC-PV-44 | ok | pressed Escape | 19 |
| 21 | eval | AC-PV-44 | ok | eval → 0 | 2 |
| 22 | select css=[data-testid="run-filters"] select[name="status"] | AC-PV-22 | ok | selected "failed" in css=[data-testid="run-filters"] select[name="status"] | 21 |
| 23 | wait |  | ok | waited 1500ms | 1502 |
| 24 | expect [data-testid="run-row"] | AC-PV-22 | ok | [data-testid="run-row"] count = 20 | 2 |
| 25 | click css=[data-act="open-run"] >> nth=0 | AC-PV-23 | ok | click css=[data-act="open-run"] >> nth=0 | 54 |
| 26 | expect [data-act="retry-run"] | AC-PV-23 | ok | [data-act="retry-run"] count = 1 | 119 |
| 27 | click css=[data-act="retry-run"] | AC-PV-23 | ok | click css=[data-act="retry-run"] | 35 |
| 28 | wait |  | ok | waited 1500ms | 1508 |
| 29 | press |  | ok | pressed Escape | 18 |
| 30 | fill css=[data-testid="run-filters"] input[name="q"] | AC-PV-42 | ok | filled css=[data-testid="run-filters"] input[name="q"] with "nenhuma-execucao-tem-este-texto" | 8 |
| 31 | wait |  | ok | waited 1500ms | 1506 |
| 32 | expect [data-testid="background-state"] | AC-PV-42 | ok | [data-testid="background-state"] count = 2 | 3 |
| 33 | expect [data-act="state-clear-filters"] | AC-PV-42 | ok | [data-act="state-clear-filters"] count = 1 | 2 |
| 34 | click css=[data-act="state-clear-filters"] | AC-PV-42 | ok | click css=[data-act="state-clear-filters"] | 55 |
| 35 | wait |  | ok | waited 1500ms | 1508 |
| 36 | eval | AC-PV-43 | ok | eval → 0 | 3 |
| 37 | eval | AC-PV-43 | ok | eval → desktop | 1 |
| 38 | eval | AC-PV-43 | ok | eval → 0 | 1 |
| 39 | click css=[data-act="open-run"] >> nth=0 | AC-PV-43 | ok | click css=[data-act="open-run"] >> nth=0 | 51 |
| 40 | eval | AC-PV-43 | ok | eval → desktop | 1 |
| 41 | screenshot |  | ok | screenshot runs-screen-step-41.png | 70 |

## Network: 77 requests, 21 failed

