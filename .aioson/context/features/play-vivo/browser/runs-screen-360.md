# Browser walkthrough — runs-screen-360

- Verdict: **PASS** (42/42 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/play-vivo/runs-screen-360.json (sha256 72322f7fedd3)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/runs-screen-360.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9443`
- Artifacts: the folder holds this run only (2 file(s), 16 KB from the previous run cleared)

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
- State change: url is https://play.127-0-0-1.sslip.io/runs; [data-testid="clock-staff"] count = 1; [data-testid="clock-staff-kpis"] count = 1; [data-testid="runs-summary-blocks"] count = 1; [data-testid="attention-block"] count = 1; [data-testid="runs-list"] [data-testid="run-row"] count = 20; [data-testid="runs-showing"] count = 1; [data-testid="run-detail"] count = 1; [data-testid="run-start"] count = 1; [data-testid="run-policies"] count = 1; [data-act="copy-output"] count = 1; eval → dialog-open; eval → 0; [data-testid="run-row"] count = 20; [data-act="retry-run"] count = 1; [data-testid="background-state"] count = 2; [data-act="state-clear-filters"] count = 1; eval → 0; eval → strip; eval → 0; eval → fullscreen
- Visible result: url contains "/runs"; [data-testid="clock-staff"] >= 1; [data-testid="clock-staff-kpis"] >= 1; [data-testid="runs-summary-blocks"] >= 1; [data-testid="attention-block"] >= 1; [data-testid="runs-list"] [data-testid="run-row"] >= 1; [data-testid="runs-showing"] >= 1; [data-testid="run-detail"] >= 1; [data-testid="run-start"] >= 1; [data-testid="run-policies"] >= 1; [data-act="copy-output"] >= 1; [data-testid="run-row"] >= 1; [data-act="retry-run"] >= 1; [data-testid="background-state"] >= 1; [data-act="state-clear-filters"] >= 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 146 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 51 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 10 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 61 |
| 4 | wait |  | ok | waited 8000ms | 8013 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/runs | 77 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/runs | 1 |
| 7 | snapshot |  | ok | aria snapshot: 78 lines | 45 |
| 8 | expect [data-testid="clock-staff"] | AC-PV-19 | ok | [data-testid="clock-staff"] count = 1 | 115 |
| 9 | expect [data-testid="clock-staff-kpis"] | AC-PV-19 | ok | [data-testid="clock-staff-kpis"] count = 1 | 8 |
| 10 | expect [data-testid="runs-summary-blocks"] | AC-PV-20 | ok | [data-testid="runs-summary-blocks"] count = 1 | 2 |
| 11 | expect [data-testid="attention-block"] | AC-PV-20 | ok | [data-testid="attention-block"] count = 1 | 2 |
| 12 | expect [data-testid="runs-list"] [data-testid="run-row"] | AC-PV-22 | ok | [data-testid="runs-list"] [data-testid="run-row"] count = 20 | 3 |
| 13 | expect [data-testid="runs-showing"] | AC-PV-22 | ok | [data-testid="runs-showing"] count = 1 | 2 |
| 14 | click css=[data-part="note"][data-tone="failed"] >> nth=0 | AC-PV-19 | ok | click css=[data-part="note"][data-tone="failed"] >> nth=0 | 52 |
| 15 | expect [data-testid="run-detail"] | AC-PV-19 | ok | [data-testid="run-detail"] count = 1 | 3 |
| 16 | expect [data-testid="run-start"] | AC-PV-23 | ok | [data-testid="run-start"] count = 1 | 114 |
| 17 | expect [data-testid="run-policies"] | AC-PV-23 | ok | [data-testid="run-policies"] count = 1 | 3 |
| 18 | expect [data-act="copy-output"] | AC-PV-23 | ok | [data-act="copy-output"] count = 1 | 2 |
| 19 | eval | AC-PV-44 | ok | eval → dialog-open | 5 |
| 20 | press | AC-PV-44 | ok | pressed Escape | 24 |
| 21 | eval | AC-PV-44 | ok | eval → 0 | 2 |
| 22 | select css=[data-testid="run-filters"] select[name="status"] | AC-PV-22 | ok | selected "failed" in css=[data-testid="run-filters"] select[name="status"] | 24 |
| 23 | wait |  | ok | waited 1500ms | 1502 |
| 24 | expect [data-testid="run-row"] | AC-PV-22 | ok | [data-testid="run-row"] count = 20 | 2 |
| 25 | click css=[data-act="open-run"] >> nth=0 | AC-PV-23 | ok | click css=[data-act="open-run"] >> nth=0 | 49 |
| 26 | expect [data-act="retry-run"] | AC-PV-23 | ok | [data-act="retry-run"] count = 1 | 107 |
| 27 | click css=[data-act="retry-run"] | AC-PV-23 | ok | click css=[data-act="retry-run"] | 32 |
| 28 | wait |  | ok | waited 1500ms | 1504 |
| 29 | press |  | ok | pressed Escape | 20 |
| 30 | fill css=[data-testid="run-filters"] input[name="q"] | AC-PV-42 | ok | filled css=[data-testid="run-filters"] input[name="q"] with "nenhuma-execucao-tem-este-texto" | 9 |
| 31 | wait |  | ok | waited 1500ms | 1508 |
| 32 | expect [data-testid="background-state"] | AC-PV-42 | ok | [data-testid="background-state"] count = 2 | 2 |
| 33 | expect [data-act="state-clear-filters"] | AC-PV-42 | ok | [data-act="state-clear-filters"] count = 1 | 1 |
| 34 | click css=[data-act="state-clear-filters"] | AC-PV-42 | ok | click css=[data-act="state-clear-filters"] | 48 |
| 35 | wait |  | ok | waited 1500ms | 1501 |
| 36 | eval | AC-PV-43 | ok | eval → 0 | 1 |
| 37 | eval | AC-PV-43 | ok | eval → strip | 0 |
| 38 | eval | AC-PV-43 | ok | eval → 0 | 0 |
| 39 | click css=[data-act="open-run"] >> nth=0 | AC-PV-43 | ok | click css=[data-act="open-run"] >> nth=0 | 47 |
| 40 | eval | AC-PV-43 | ok | eval → fullscreen | 1 |
| 41 | screenshot |  | ok | screenshot runs-screen-360-step-41.png | 29 |

## Network: 77 requests, 20 failed

