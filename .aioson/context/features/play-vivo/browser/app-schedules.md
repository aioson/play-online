# Browser walkthrough — app-schedules

- Verdict: **PASS** (63/63 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/play-vivo/app-schedules.json (sha256 883f827fbdbb)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/app-schedules.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9443`
- Artifacts: the folder holds this run only (4 file(s), 82 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-29 | PASS | 8, 9, 10, 11, 13 |  |
| AC-PV-30 | PASS | 14, 15, 18, 20, 21, 22, 24, 26, 27, 28, 29, 30, 32 |  |
| AC-PV-40 | PASS | 33, 35, 37, 38, 39, 40, 41, 42, 43, 45, 46, 48, 49, 51 |  |
| AC-PV-28 | PASS | 53 |  |
| AC-PV-31 | PASS | 58, 59 |  |
| AC-PV-32 | PASS | 61 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST /runs -> 200: answered 200
- State change: url is https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules; [data-testid="app-background-tabs"] a[data-tab="schedules"][aria-current="page"] count = 1; [data-testid="app-schedule"] count = 4; [data-testid="clock-staff"] count = 1; [data-testid="schedule-result"][data-outcome="ok"] count = 1; [data-testid="background-confirm"] count = 1; [data-testid="app-schedule"][data-name="tick"][data-state="paused"] count = 1; [data-testid="app-schedule"][data-name="tick"] [data-act="run-schedule"][disabled] count = 1; [data-testid="app-schedule"][data-name="tick"][data-state="active"] count = 1; [data-testid="schedule-adjust"] [data-field="cron"] count = 1; eval → 0; [data-testid="app-limits"] count = 1; [data-testid="app-limits"] input[name="maxSchedules"][aria-invalid="true"] count = 1; [data-error="maxSchedules"] count = 1; [data-testid="app-schedule"][data-name="tick"][data-state="paused"] count = 1; eval → 10|1|2; [data-testid="app-runs-section"][data-app="bg-probe"] [data-testid="run-row"] count = 20; text of [data-testid="run-row"] (20): "redirecionabg-probe · #3279062falhou03/10 04:4217 ms · tentativa 4 de 4 | falhabg-probe · #3279061falhou03/10 04:4250 ms…"; eval → true; [data-testid="app-schedules-empty"] + section [data-testid="manifest-example"] count = 1
- Visible result: url contains "/apps/bg-probe/schedules"; [data-testid="app-background-tabs"] a[data-tab="schedules"][aria-current="page"] >= 1; [data-testid="app-schedule"] >= 4; [data-testid="clock-staff"] >= 1; [data-testid="schedule-result"][data-outcome="ok"] >= 1; [data-testid="background-confirm"] >= 1; [data-testid="app-schedule"][data-name="tick"][data-state="paused"] >= 1; [data-testid="app-schedule"][data-name="tick"] [data-act="run-schedule"][disabled] >= 1; [data-testid="app-schedule"][data-name="tick"][data-state="active"] >= 1; [data-testid="schedule-adjust"] [data-field="cron"] >= 1; [data-testid="app-limits"] >= 1; [data-testid="app-limits"] input[name="maxSchedules"][aria-invalid="true"] >= 1; [data-error="maxSchedules"] >= 1; [data-testid="app-schedule"][data-name="tick"][data-state="paused"] >= 1; [data-testid="app-runs-section"][data-app="bg-probe"] [data-testid="run-row"] >= 1; [data-testid="run-row"] contains "redireciona"; [data-testid="app-schedules-empty"] + section [data-testid="manifest-example"] >= 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 166 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 60 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 12 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 42 |
| 4 | wait |  | ok | waited 8000ms | 8003 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 164 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 1 |
| 7 | snapshot |  | ok | aria snapshot: 85 lines (preview 80) | 68 |
| 8 | expect [data-testid="app-background-tabs"] a[data-tab="schedules"][… | AC-PV-29 | ok | [data-testid="app-background-tabs"] a[data-tab="schedules"][aria-current="page"] count = 1 | 7 |
| 9 | expect [data-testid="app-schedule"] | AC-PV-29 | ok | [data-testid="app-schedule"] count = 4 | 4 |
| 10 | expect [data-testid="clock-staff"] | AC-PV-29 | ok | [data-testid="clock-staff"] count = 1 | 224 |
| 11 | click css=[data-testid="app-schedule"][data-name="tick"] [data-act… | AC-PV-29 | ok | click css=[data-testid="app-schedule"][data-name="tick"] [data-act="run-schedule"] | 80 |
| 12 | wait |  | ok | waited 2000ms | 2013 |
| 13 | expect [data-testid="schedule-result"][data-outcome="ok"] | AC-PV-29 | ok | [data-testid="schedule-result"][data-outcome="ok"] count = 1 | 4 |
| 14 | click css=[data-testid="app-schedule"][data-name="tick"] [data-act… | AC-PV-30 | ok | click css=[data-testid="app-schedule"][data-name="tick"] [data-act="toggle-schedule"] | 40 |
| 15 | expect [data-testid="background-confirm"] | AC-PV-30 | ok | [data-testid="background-confirm"] count = 1 | 5 |
| 16 | snapshot |  | ok | aria snapshot: 99 lines (preview 30) | 24 |
| 17 | wait |  | ok | waited 1200ms | 1206 |
| 18 | click css=[data-act="confirm-ok"] | AC-PV-30 | ok | click css=[data-act="confirm-ok"] | 53 |
| 19 | wait |  | ok | waited 2000ms | 2006 |
| 20 | expect [data-testid="app-schedule"][data-name="tick"][data-state="p… | AC-PV-30 | ok | [data-testid="app-schedule"][data-name="tick"][data-state="paused"] count = 1 | 2 |
| 21 | expect [data-testid="app-schedule"][data-name="tick"] [data-act="ru… | AC-PV-30 | ok | [data-testid="app-schedule"][data-name="tick"] [data-act="run-schedule"][disabled] count = 1 | 2 |
| 22 | click css=[data-testid="app-schedule"][data-name="tick"] [data-act… | AC-PV-30 | ok | click css=[data-testid="app-schedule"][data-name="tick"] [data-act="toggle-schedule"] | 29 |
| 23 | wait |  | ok | waited 1200ms | 1209 |
| 24 | click css=[data-act="confirm-ok"] | AC-PV-30 | ok | click css=[data-act="confirm-ok"] | 40 |
| 25 | wait |  | ok | waited 2000ms | 2000 |
| 26 | expect [data-testid="app-schedule"][data-name="tick"][data-state="a… | AC-PV-30 | ok | [data-testid="app-schedule"][data-name="tick"][data-state="active"] count = 1 | 3 |
| 27 | click css=[data-testid="app-schedule"][data-name="tick"] [data-act… | AC-PV-30 | ok | click css=[data-testid="app-schedule"][data-name="tick"] [data-act="adjust-schedule"] | 39 |
| 28 | expect [data-testid="schedule-adjust"] [data-field="cron"] | AC-PV-30 | ok | [data-testid="schedule-adjust"] [data-field="cron"] count = 1 | 3 |
| 29 | select css=[data-testid="schedule-adjust"] select[name="timezone"] | AC-PV-30 | ok | selected "UTC" in css=[data-testid="schedule-adjust"] select[name="timezone"] | 11 |
| 30 | click css=[data-act="save-adjust"] | AC-PV-30 | ok | click css=[data-act="save-adjust"] | 48 |
| 31 | wait |  | ok | waited 2000ms | 2005 |
| 32 | eval | AC-PV-30 | ok | eval → 0 | 4 |
| 33 | click css=[data-act="open-limits"] | AC-PV-40 | ok | click css=[data-act="open-limits"] | 33 |
| 34 | wait |  | ok | waited 1500ms | 1510 |
| 35 | expect [data-testid="app-limits"] | AC-PV-40 | ok | [data-testid="app-limits"] count = 1 | 3 |
| 36 | snapshot |  | ok | aria snapshot: 113 lines (preview 40) | 18 |
| 37 | fill css=[data-testid="app-limits"] input[name="maxSchedules"] | AC-PV-40 | ok | filled css=[data-testid="app-limits"] input[name="maxSchedules"] with "2" | 8 |
| 38 | click css=[data-act="save-limits"] | AC-PV-40 | ok | click css=[data-act="save-limits"] | 43 |
| 39 | expect [data-testid="app-limits"] input[name="maxSchedules"][aria-i… | AC-PV-40 | ok | [data-testid="app-limits"] input[name="maxSchedules"][aria-invalid="true"] count = 1 | 1 |
| 40 | expect [data-error="maxSchedules"] | AC-PV-40 | ok | [data-error="maxSchedules"] count = 1 | 1 |
| 41 | fill css=[data-testid="app-limits"] input[name="maxSchedules"] | AC-PV-40 | ok | filled css=[data-testid="app-limits"] input[name="maxSchedules"] with "10" | 8 |
| 42 | select css=[data-testid="app-limits"] select[name="minIntervalMinut… | AC-PV-40 | ok | selected "5" in css=[data-testid="app-limits"] select[name="minIntervalMinutes"] | 6 |
| 43 | click css=[data-act="save-limits"] | AC-PV-40 | ok | click css=[data-act="save-limits"] | 32 |
| 44 | wait |  | ok | waited 3000ms | 3010 |
| 45 | expect [data-testid="app-schedule"][data-name="tick"][data-state="p… | AC-PV-40 | ok | [data-testid="app-schedule"][data-name="tick"][data-state="paused"] count = 1 | 4385 |
| 46 | click css=[data-act="open-limits"] | AC-PV-40 | ok | click css=[data-act="open-limits"] | 49 |
| 47 | wait |  | ok | waited 1500ms | 1502 |
| 48 | select css=[data-testid="app-limits"] select[name="minIntervalMinut… | AC-PV-40 | ok | selected "1" in css=[data-testid="app-limits"] select[name="minIntervalMinutes"] | 7 |
| 49 | click css=[data-act="save-limits"] | AC-PV-40 | ok | click css=[data-act="save-limits"] | 40 |
| 50 | wait |  | ok | waited 3000ms | 3002 |
| 51 | eval | AC-PV-40 | ok | eval → 10\|1\|2 | 2 |
| 52 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/runs | 79 |
| 53 | expect [data-testid="app-runs-section"][data-app="bg-probe"] [data-… | AC-PV-28 | ok | [data-testid="app-runs-section"][data-app="bg-probe"] [data-testid="run-row"] count = 20 | 151 |
| 54 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/runs | 75 |
| 55 | select role=combobox[name="App"][exact] |  | ok | selected "bg-probe" in role=combobox[name="App"][exact] | 205 |
| 56 | select role=combobox[name="Estado"][exact] |  | ok | selected "failed" in role=combobox[name="Estado"][exact] | 46 |
| 57 | fill role=searchbox[name="Texto"][exact] |  | ok | filled role=searchbox[name="Texto"][exact] with "redireciona" | 114 |
| 58 | expect [data-testid="run-row"] | AC-PV-31 | ok | text of [data-testid="run-row"] (20): "redirecionabg-probe · #3279062falhou03/10 04:4217 ms · tentativa 4 de 4 \| falhabg-probe · #3279061falhou03/10 04:4250 ms…" | 23 |
| 59 | eval | AC-PV-31 | ok | eval → true | 1 |
| 60 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck/schedules | 81 |
| 61 | expect [data-testid="app-schedules-empty"] + section [data-testid="… | AC-PV-32 | ok | [data-testid="app-schedules-empty"] + section [data-testid="manifest-example"] count = 1 | 28 |
| 62 | screenshot |  | ok | screenshot app-schedules-step-62.png | 68 |

## Network: 190 requests, 57 failed

