# Browser walkthrough — heartbeat

- Verdict: **PASS** (31/31 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/play-vivo/heartbeat.json (sha256 2455039b8868)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/heartbeat.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9443`
- Artifacts: the folder holds this run only (2 file(s), 8 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-03 | PASS | 8 |  |
| AC-PV-04 | PASS | 9 |  |
| AC-PV-05 | PASS | 10, 11 |  |
| AC-PV-16 | PASS | 12 |  |
| AC-PV-17 | PASS | 13, 14, 15, 16, 17, 20, 21, 22, 25, 26, 27, 28, 29 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/heartbeat; [data-testid="heartbeat-status"][data-state="stopped"] count = 1; [data-testid="repair-command"] count = 1; [data-testid="test-beat-result"][data-outcome="ok"] count = 1; [data-testid="system-tasks"] [data-testid="system-task"] count = 5; eval → 0; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] count = 1; [data-testid="system-task"][data-key="audit_retention"][data-state="active"] count = 1; [data-testid="system-task"][data-key="audit_retention"][data-state="paused"] count = 1; [data-testid="system-task"][data-key="audit_retention"] [data-act="run-task"][disabled] count = 1; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="false"] count = 1; [data-testid="system-task"][data-key="audit_retention"][data-state="active"] count = 1; [data-testid="system-task-result"][data-outcome="ok"] count = 1
- Visible result: url contains "/heartbeat"; [data-testid="heartbeat-status"][data-state="stopped"] >= 1; [data-testid="repair-command"] >= 1; [data-testid="test-beat-result"][data-outcome="ok"] >= 1; [data-testid="system-tasks"] [data-testid="system-task"] >= 3; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] >= 1; [data-testid="system-task"][data-key="audit_retention"][data-state="active"] >= 1; [data-testid="system-task"][data-key="audit_retention"][data-state="paused"] >= 1; [data-testid="system-task"][data-key="audit_retention"] [data-act="run-task"][disabled] >= 1; dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="false"] >= 1; [data-testid="system-task"][data-key="audit_retention"][data-state="active"] >= 1; [data-testid="system-task-result"][data-outcome="ok"] >= 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 235 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 96 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 20 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 74 |
| 4 | wait |  | ok | waited 8000ms | 8011 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/heartbeat | 1025 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/heartbeat | 2 |
| 7 | snapshot |  | ok | aria snapshot: 109 lines (preview 80) | 146 |
| 8 | expect [data-testid="heartbeat-status"][data-state="stopped"] | AC-PV-03 | ok | [data-testid="heartbeat-status"][data-state="stopped"] count = 1 | 6 |
| 9 | expect [data-testid="repair-command"] | AC-PV-04 | ok | [data-testid="repair-command"] count = 1 | 6 |
| 10 | click css=[data-act="test-beat"] | AC-PV-05 | ok | click css=[data-act="test-beat"] | 54 |
| 11 | expect [data-testid="test-beat-result"][data-outcome="ok"] | AC-PV-05 | ok | [data-testid="test-beat-result"][data-outcome="ok"] count = 1 | 2061 |
| 12 | expect [data-testid="system-tasks"] [data-testid="system-task"] | AC-PV-16 | ok | [data-testid="system-tasks"] [data-testid="system-task"] count = 5 | 8 |
| 13 | eval | AC-PV-17 | ok | eval → 0 | 25 |
| 14 | click css=[data-testid="system-task"][data-key="audit_retention"] … | AC-PV-17 | ok | click css=[data-testid="system-task"][data-key="audit_retention"] [data-act="toggle-task"] | 126 |
| 15 | expect dialog[data-open="true"] [data-testid="background-confirm"][… | AC-PV-17 | ok | dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="true"] count = 1 | 9 |
| 16 | click css=dialog[data-open="true"] [data-act="confirm-cancel"] | AC-PV-17 | ok | click css=dialog[data-open="true"] [data-act="confirm-cancel"] | 103 |
| 17 | expect [data-testid="system-task"][data-key="audit_retention"][data… | AC-PV-17 | ok | [data-testid="system-task"][data-key="audit_retention"][data-state="active"] count = 1 | 3 |
| 18 | click css=[data-testid="system-task"][data-key="audit_retention"] … |  | ok | click css=[data-testid="system-task"][data-key="audit_retention"] [data-act="toggle-task"] | 96 |
| 19 | wait |  | ok | waited 800ms | 811 |
| 20 | click css=dialog[data-open="true"] [data-act="confirm-ok"] | AC-PV-17 | ok | click css=dialog[data-open="true"] [data-act="confirm-ok"] | 65 |
| 21 | expect [data-testid="system-task"][data-key="audit_retention"][data… | AC-PV-17 | ok | [data-testid="system-task"][data-key="audit_retention"][data-state="paused"] count = 1 | 330 |
| 22 | expect [data-testid="system-task"][data-key="audit_retention"] [dat… | AC-PV-17 | ok | [data-testid="system-task"][data-key="audit_retention"] [data-act="run-task"][disabled] count = 1 | 7 |
| 23 | click css=[data-testid="system-task"][data-key="audit_retention"] … |  | ok | click css=[data-testid="system-task"][data-key="audit_retention"] [data-act="toggle-task"] | 56 |
| 24 | wait |  | ok | waited 800ms | 807 |
| 25 | expect dialog[data-open="true"] [data-testid="background-confirm"][… | AC-PV-17 | ok | dialog[data-open="true"] [data-testid="background-confirm"][data-destructive="false"] count = 1 | 4 |
| 26 | click css=dialog[data-open="true"] [data-act="confirm-ok"] | AC-PV-17 | ok | click css=dialog[data-open="true"] [data-act="confirm-ok"] | 49 |
| 27 | expect [data-testid="system-task"][data-key="audit_retention"][data… | AC-PV-17 | ok | [data-testid="system-task"][data-key="audit_retention"][data-state="active"] count = 1 | 232 |
| 28 | click css=[data-testid="system-task"][data-key="runs_retention"] [… | AC-PV-17 | ok | click css=[data-testid="system-task"][data-key="runs_retention"] [data-act="run-task"] | 63 |
| 29 | expect [data-testid="system-task-result"][data-outcome="ok"] | AC-PV-17 | ok | [data-testid="system-task-result"][data-outcome="ok"] count = 1 | 3 |
| 30 | snapshot |  | ok | aria snapshot: 111 lines (preview 80) | 31 |

## Network: 65 requests, 21 failed

