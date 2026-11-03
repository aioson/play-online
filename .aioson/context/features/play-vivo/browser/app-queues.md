# Browser walkthrough — app-queues

- Verdict: **PASS** (51/51 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/play-vivo/app-queues.json (sha256 a6bb42ea013a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/app-queues.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9443`
- Artifacts: the folder holds this run only (4 file(s), 82 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-34 | PASS | 8, 9, 10, 11, 12 |  |
| AC-PV-35 | PASS | 13, 14, 15, 17, 19, 21, 24, 25, 27, 29, 30, 32, 33, 35, 38, 39, 40, 41, 43, 45, 46 |  |
| AC-PV-36 | PASS | 49 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/apps/bg-probe/queues; [data-testid="app-background-tabs"] a[data-tab="queues"][aria-current="page"] count = 1; [data-testid="app-queue"][data-name="outbox"] count = 1; [data-testid="app-queue"][data-name="jobs"] count = 1; eval → true; eval → true; dialog[data-open="true"] [data-testid="background-confirm"] count = 1; [data-testid="queue-result"][data-outcome="ok"] count = 1; eval → 3; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] count = 1; eval → true; [data-testid="queue-result"][data-outcome="ok"] count = 1; [data-testid="app-queue"][data-name="outbox"][data-state="paused"] count = 1; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] count = 1; eval → true; [data-testid="queue-result"][data-outcome="ok"] count = 1; eval → true; [data-testid="app-queues-empty"][data-state="empty"] count = 1
- Visible result: url contains "/apps/bg-probe/queues"; [data-testid="app-background-tabs"] a[data-tab="queues"][aria-current="page"] >= 1; [data-testid="app-queue"][data-name="outbox"] >= 1; [data-testid="app-queue"][data-name="jobs"] >= 1; dialog[data-open="true"] [data-testid="background-confirm"] >= 1; [data-testid="queue-result"][data-outcome="ok"] >= 1; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] >= 1; [data-testid="queue-result"][data-outcome="ok"] >= 1; [data-testid="app-queue"][data-name="outbox"][data-state="paused"] >= 1; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] >= 1; [data-testid="queue-result"][data-outcome="ok"] >= 1; [data-testid="app-queues-empty"][data-state="empty"] >= 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 127 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 47 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 15 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 47 |
| 4 | wait |  | ok | waited 8000ms | 8003 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/queues | 106 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps/bg-probe/queues | 0 |
| 7 | snapshot |  | ok | aria snapshot: 81 lines (preview 60) | 69 |
| 8 | expect [data-testid="app-background-tabs"] a[data-tab="queues"][ari… | AC-PV-34 | ok | [data-testid="app-background-tabs"] a[data-tab="queues"][aria-current="page"] count = 1 | 4 |
| 9 | expect [data-testid="app-queue"][data-name="outbox"] | AC-PV-34 | ok | [data-testid="app-queue"][data-name="outbox"] count = 1 | 3 |
| 10 | expect [data-testid="app-queue"][data-name="jobs"] | AC-PV-34 | ok | [data-testid="app-queue"][data-name="jobs"] count = 1 | 4 |
| 11 | eval | AC-PV-34 | ok | eval → true | 7 |
| 12 | eval | AC-PV-34 | ok | eval → true | 3 |
| 13 | click css=[data-testid="app-queue"][data-name="outbox"] [data-act=… | AC-PV-35 | ok | click css=[data-testid="app-queue"][data-name="outbox"] [data-act="pause-queue"], [data-testid="app-queue"][data-name="outbox"] [data-act="resume-queue"] | 51 |
| 14 | expect dialog[data-open="true"] [data-testid="background-confirm"] | AC-PV-35 | ok | dialog[data-open="true"] [data-testid="background-confirm"] count = 1 | 3 |
| 15 | click css=dialog[data-open="true"] [data-act="confirm-cancel"] | AC-PV-35 | ok | click css=dialog[data-open="true"] [data-act="confirm-cancel"] | 46 |
| 16 | wait |  | ok | waited 1000ms | 1012 |
| 17 | click css=[data-testid="app-queue"][data-name="outbox"] [data-act=… | AC-PV-35 | ok | click css=[data-testid="app-queue"][data-name="outbox"] [data-act="pause-queue"], [data-testid="app-queue"][data-name="outbox"] [data-act="resume-queue"] | 20 |
| 18 | wait |  | ok | waited 1200ms | 1214 |
| 19 | click css=dialog[data-open="true"] [data-act="confirm-ok"] | AC-PV-35 | ok | click css=dialog[data-open="true"] [data-act="confirm-ok"] | 20 |
| 20 | wait |  | ok | waited 3000ms | 3009 |
| 21 | expect [data-testid="queue-result"][data-outcome="ok"] | AC-PV-35 | ok | [data-testid="queue-result"][data-outcome="ok"] count = 1 | 2 |
| 22 | snapshot |  | ok | aria snapshot: 82 lines (preview 40) | 11 |
| 23 | eval |  | ok | eval → 3 | 1 |
| 24 | click css=[data-testid="app-queue"][data-name="outbox"] [data-test… | AC-PV-35 | ok | click css=[data-testid="app-queue"][data-name="outbox"] [data-testid="queue-dead-item"]:first-child [data-act="discard-dead"] | 33 |
| 25 | expect dialog[data-open="true"] [data-testid="background-confirm"][… | AC-PV-35 | ok | dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] count = 1 | 2 |
| 26 | wait |  | ok | waited 1200ms | 1203 |
| 27 | click css=dialog[data-open="true"] [data-act="confirm-ok"] | AC-PV-35 | ok | click css=dialog[data-open="true"] [data-act="confirm-ok"] | 26 |
| 28 | wait |  | ok | waited 3000ms | 3003 |
| 29 | eval | AC-PV-35 | ok | eval → true | 2 |
| 30 | click css=[data-testid="app-queue"][data-name="outbox"] [data-act=… | AC-PV-35 | ok | click css=[data-testid="app-queue"][data-name="outbox"] [data-act="reprocess-queue"] | 29 |
| 31 | wait |  | ok | waited 3000ms | 3004 |
| 32 | expect [data-testid="queue-result"][data-outcome="ok"] | AC-PV-35 | ok | [data-testid="queue-result"][data-outcome="ok"] count = 1 | 2 |
| 33 | click css=[data-testid="app-queue"][data-name="outbox"] [data-act=… | AC-PV-35 | ok | click css=[data-testid="app-queue"][data-name="outbox"] [data-act="pause-queue"] | 33 |
| 34 | wait |  | ok | waited 1200ms | 1200 |
| 35 | click css=dialog[data-open="true"] [data-act="confirm-ok"] | AC-PV-35 | ok | click css=dialog[data-open="true"] [data-act="confirm-ok"] | 32 |
| 36 | wait |  | ok | waited 20000ms | 20002 |
| 37 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/queues | 78 |
| 38 | expect [data-testid="app-queue"][data-name="outbox"][data-state="pa… | AC-PV-35 | ok | [data-testid="app-queue"][data-name="outbox"][data-state="paused"] count = 1 | 30 |
| 39 | click css=[data-testid="app-queue"][data-name="outbox"] [data-act=… | AC-PV-35 | ok | click css=[data-testid="app-queue"][data-name="outbox"] [data-act="purge-queue"] | 60 |
| 40 | expect dialog[data-open="true"] [data-testid="background-confirm"][… | AC-PV-35 | ok | dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] count = 1 | 5 |
| 41 | eval | AC-PV-35 | ok | eval → true | 5 |
| 42 | wait |  | ok | waited 1200ms | 1203 |
| 43 | click css=dialog[data-open="true"] [data-act="confirm-ok"] | AC-PV-35 | ok | click css=dialog[data-open="true"] [data-act="confirm-ok"] | 21 |
| 44 | wait |  | ok | waited 3000ms | 3004 |
| 45 | expect [data-testid="queue-result"][data-outcome="ok"] | AC-PV-35 | ok | [data-testid="queue-result"][data-outcome="ok"] count = 1 | 2 |
| 46 | eval | AC-PV-35 | ok | eval → true | 1 |
| 47 | snapshot |  | ok | aria snapshot: 71 lines (preview 40) | 13 |
| 48 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck/queues | 58 |
| 49 | expect [data-testid="app-queues-empty"][data-state="empty"] | AC-PV-36 | ok | [data-testid="app-queues-empty"][data-state="empty"] count = 1 | 27 |
| 50 | snapshot |  | ok | aria snapshot: 59 lines (preview 30) | 17 |

## Network: 130 requests, 33 failed

