# Browser walkthrough — app-workers

- Verdict: **PASS** (61/61 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/play-vivo/app-workers.json (sha256 f6f78e0509bb)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/app-workers.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9443`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-39 | PASS | 8, 9, 10, 11, 13, 17, 18, 19, 21, 22, 24, 26, 30, 31 |  |
| AC-PV-21 | PASS | 35, 37, 39, 42, 43, 45, 47, 52, 53, 54, 56, 59 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/apps/bg-probe/workers; [data-testid="app-background-tabs"] a[data-tab="workers"][aria-current="page"] count = 1; [data-testid="app-worker"][data-name="probe-worker"][data-state="running"] count = 1; eval → true; dialog[data-open="true"] #worker-logs-title count = 1; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] count = 1; [data-testid="app-worker"][data-name="probe-worker"][data-state="running"] count = 1; [data-testid="worker-result"][data-outcome="ok"] count = 1; [data-testid="app-worker"][data-name="probe-worker"][data-state="crash_loop"] count = 1; [data-testid="crash-loop-note"] count = 1; [data-testid="attention-block"] [data-att="worker_crash_loop:probe-worker"] count = 1; dialog[data-open="true"] #worker-logs-title count = 1; eval → true; [data-testid="worker-decision"][data-outcome="ok"] count = 1; [data-att="worker_crash_loop:probe-worker"] count = 1; eval → 1; [data-testid="worker-decision"][data-outcome="ok"] count = 1; eval → 0
- Visible result: url contains "/apps/bg-probe/workers"; [data-testid="app-background-tabs"] a[data-tab="workers"][aria-current="page"] >= 1; [data-testid="app-worker"][data-name="probe-worker"][data-state="running"] >= 1; dialog[data-open="true"] #worker-logs-title >= 1; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] >= 1; [data-testid="app-worker"][data-name="probe-worker"][data-state="running"] >= 1; [data-testid="worker-result"][data-outcome="ok"] >= 1; [data-testid="app-worker"][data-name="probe-worker"][data-state="crash_loop"] >= 1; [data-testid="crash-loop-note"] >= 1; [data-testid="attention-block"] [data-att="worker_crash_loop:probe-worker"] >= 1; dialog[data-open="true"] #worker-logs-title >= 1; [data-testid="worker-decision"][data-outcome="ok"] >= 1; [data-att="worker_crash_loop:probe-worker"] >= 1; [data-testid="worker-decision"][data-outcome="ok"] >= 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 234 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 93 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 32 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 98 |
| 4 | wait |  | ok | waited 8000ms | 8000 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/workers | 240 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps/bg-probe/workers | 2 |
| 7 | snapshot |  | ok | aria snapshot: 65 lines (preview 60) | 92 |
| 8 | expect [data-testid="app-background-tabs"] a[data-tab="workers"][ar… | AC-PV-39 | ok | [data-testid="app-background-tabs"] a[data-tab="workers"][aria-current="page"] count = 1 | 16 |
| 9 | expect [data-testid="app-worker"][data-name="probe-worker"][data-st… | AC-PV-39 | ok | [data-testid="app-worker"][data-name="probe-worker"][data-state="running"] count = 1 | 11 |
| 10 | eval | AC-PV-39 | ok | eval → true | 9 |
| 11 | click css=[data-testid="app-worker"][data-name="probe-worker"] [da… | AC-PV-39 | ok | click css=[data-testid="app-worker"][data-name="probe-worker"] [data-act="logs-worker"] | 98 |
| 12 | wait |  | ok | waited 2000ms | 2010 |
| 13 | expect dialog[data-open="true"] #worker-logs-title | AC-PV-39 | ok | dialog[data-open="true"] #worker-logs-title count = 1 | 4 |
| 14 | snapshot |  | ok | aria snapshot: 71 lines (preview 30) | 16 |
| 15 | click css=dialog[data-open="true"] [data-act="logs-close"] |  | ok | click css=dialog[data-open="true"] [data-act="logs-close"] | 34 |
| 16 | wait |  | ok | waited 800ms | 811 |
| 17 | click css=[data-testid="app-worker"][data-name="probe-worker"] [da… | AC-PV-39 | ok | click css=[data-testid="app-worker"][data-name="probe-worker"] [data-act="stop-worker"] | 138 |
| 18 | expect dialog[data-open="true"] [data-testid="background-confirm"][… | AC-PV-39 | ok | dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] count = 1 | 26 |
| 19 | click css=dialog[data-open="true"] [data-act="confirm-cancel"] | AC-PV-39 | ok | click css=dialog[data-open="true"] [data-act="confirm-cancel"] | 269 |
| 20 | wait |  | ok | waited 1000ms | 1014 |
| 21 | expect [data-testid="app-worker"][data-name="probe-worker"][data-st… | AC-PV-39 | ok | [data-testid="app-worker"][data-name="probe-worker"][data-state="running"] count = 1 | 3 |
| 22 | click css=[data-testid="app-worker"][data-name="probe-worker"] [da… | AC-PV-39 | ok | click css=[data-testid="app-worker"][data-name="probe-worker"] [data-act="restart-worker"] | 28 |
| 23 | wait |  | ok | waited 1200ms | 1209 |
| 24 | click css=dialog[data-open="true"] [data-act="confirm-ok"] | AC-PV-39 | ok | click css=dialog[data-open="true"] [data-act="confirm-ok"] | 45 |
| 25 | wait |  | ok | waited 3000ms | 3005 |
| 26 | expect [data-testid="worker-result"][data-outcome="ok"] | AC-PV-39 | ok | [data-testid="worker-result"][data-outcome="ok"] count = 1 | 8 |
| 27 | wait |  | ok | waited 55000ms | 55005 |
| 28 | wait |  | ok | waited 30000ms | 30011 |
| 29 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/workers | 105 |
| 30 | expect [data-testid="app-worker"][data-name="probe-worker"][data-st… | AC-PV-39 | ok | [data-testid="app-worker"][data-name="probe-worker"][data-state="crash_loop"] count = 1 | 36 |
| 31 | expect [data-testid="crash-loop-note"] | AC-PV-39 | ok | [data-testid="crash-loop-note"] count = 1 | 2 |
| 32 | snapshot |  | ok | aria snapshot: 66 lines (preview 60) | 23 |
| 33 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/runs | 143 |
| 34 | wait |  | ok | waited 2000ms | 2015 |
| 35 | expect [data-testid="attention-block"] [data-att="worker_crash_loop… | AC-PV-21 | ok | [data-testid="attention-block"] [data-att="worker_crash_loop:probe-worker"] count = 1 | 29 |
| 36 | snapshot |  | ok | aria snapshot: 248 lines (preview 40) | 40 |
| 37 | click css=[data-att="worker_crash_loop:probe-worker"] [data-act="a… | AC-PV-21 | ok | click css=[data-att="worker_crash_loop:probe-worker"] [data-act="att-view_logs"] | 64 |
| 38 | wait |  | ok | waited 2000ms | 2011 |
| 39 | expect dialog[data-open="true"] #worker-logs-title | AC-PV-21 | ok | dialog[data-open="true"] #worker-logs-title count = 1 | 4 |
| 40 | click css=dialog[data-open="true"] [data-act="logs-close"] |  | ok | click css=dialog[data-open="true"] [data-act="logs-close"] | 47 |
| 41 | wait |  | ok | waited 800ms | 804 |
| 42 | click css=[data-att="worker_crash_loop:probe-worker"] [data-act="a… | AC-PV-21 | ok | click css=[data-att="worker_crash_loop:probe-worker"] [data-act="att-restart"] | 45 |
| 43 | eval | AC-PV-21 | ok | eval → true | 7 |
| 44 | wait |  | ok | waited 1200ms | 1210 |
| 45 | click css=dialog[data-open="true"] [data-act="confirm-ok"] | AC-PV-21 | ok | click css=dialog[data-open="true"] [data-act="confirm-ok"] | 30 |
| 46 | wait |  | ok | waited 3000ms | 3004 |
| 47 | expect [data-testid="worker-decision"][data-outcome="ok"] | AC-PV-21 | ok | [data-testid="worker-decision"][data-outcome="ok"] count = 1 | 4 |
| 48 | wait |  | ok | waited 55000ms | 55001 |
| 49 | wait |  | ok | waited 30000ms | 30000 |
| 50 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/runs | 88 |
| 51 | wait |  | ok | waited 2000ms | 2003 |
| 52 | expect [data-att="worker_crash_loop:probe-worker"] | AC-PV-21 | ok | [data-att="worker_crash_loop:probe-worker"] count = 1 | 27 |
| 53 | eval | AC-PV-21 | ok | eval → 1 | 3 |
| 54 | click css=[data-att="worker_crash_loop:probe-worker"] [data-act="a… | AC-PV-21 | ok | click css=[data-att="worker_crash_loop:probe-worker"] [data-act="att-keep_stopped"] | 45 |
| 55 | wait |  | ok | waited 3000ms | 3009 |
| 56 | expect [data-testid="worker-decision"][data-outcome="ok"] | AC-PV-21 | ok | [data-testid="worker-decision"][data-outcome="ok"] count = 1 | 2 |
| 57 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/runs | 71 |
| 58 | wait |  | ok | waited 2000ms | 2005 |
| 59 | eval | AC-PV-21 | ok | eval → 0 | 3 |
| 60 | snapshot |  | ok | aria snapshot: 243 lines (preview 40) | 64 |

## Network: 200 requests, 77 failed

