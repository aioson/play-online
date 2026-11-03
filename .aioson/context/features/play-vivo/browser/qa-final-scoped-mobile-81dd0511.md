# Browser walkthrough — qa-final-scoped-mobile-81dd0511

- Verdict: **PASS** (32/32 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/play-vivo/qa-final-scoped-mobile-81dd0511.json (sha256 9ffc6e4a933a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/qa-final-scoped-mobile-81dd0511.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9443`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-43 | PASS | 3, 4, 5, 10, 11, 12, 17, 18, 19, 22, 23, 24, 25, 26, 28, 29, 31 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules
- Trigger: click role=button[name="Limites"]
- Real boundary: POST /apps/bg-probe/schedules -> 200: answered 200
- State change: eval → [{"tag":"A","label":"bg-probe","width":80.34375,"height":44},{"tag":"A","label":"Agendas4","width":111.25,"height":44},{…; eval → 0; eval → true; eval → [{"tag":"BUTTON","label":"Testar batida agora","width":195.515625,"height":44},{"tag":"BUTTON","label":"Rodar agora","wi…; eval → 0; eval → true; eval → [{"tag":"A","label":"Marca-passo","width":123.875,"height":44},{"tag":"SELECT","label":"Todosrodandona filaretentandookf…; eval → 0; eval → true; eval → [{"tag":"A","label":"bg-probe","width":80.34375,"height":44},{"tag":"A","label":"Agendas4","width":111.25,"height":44},{…; eval → 0; eval → true; eval → 360; eval → true
- Visible result: url contains "/apps/bg-probe/schedules"; url contains "/heartbeat"; url contains "/runs"; css=dialog[open] >= 1; hidden: css=dialog[open]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 249 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 1 |
| 2 | wait css=[data-testid="clock-staff"] svg |  | ok | css=[data-testid="clock-staff"] svg is visible | 259 |
| 3 | eval | AC-PV-43 | ok | eval → [{"tag":"A","label":"bg-probe","width":80.34375,"height":44},{"tag":"A","label":"Agendas4","width":111.25,"height":44},{… | 4 |
| 4 | eval | AC-PV-43 | ok | eval → 0 | 2 |
| 5 | eval | AC-PV-43 | ok | eval → true | 1 |
| 6 | screenshot |  | ok | screenshot qa-final-scoped-mobile-81dd0511-step-06-qa-final-mobile-schedules.png | 83 |
| 7 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/heartbeat | 121 |
| 8 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/heartbeat | 0 |
| 9 | wait css=[data-testid="heartbeat-status"] |  | ok | css=[data-testid="heartbeat-status"] is visible | 40 |
| 10 | eval | AC-PV-43 | ok | eval → [{"tag":"BUTTON","label":"Testar batida agora","width":195.515625,"height":44},{"tag":"BUTTON","label":"Rodar agora","wi… | 3 |
| 11 | eval | AC-PV-43 | ok | eval → 0 | 1 |
| 12 | eval | AC-PV-43 | ok | eval → true | 1 |
| 13 | screenshot |  | ok | screenshot qa-final-scoped-mobile-81dd0511-step-13-qa-final-mobile-heartbeat.png | 116 |
| 14 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/runs | 72 |
| 15 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/runs | 0 |
| 16 | wait css=[data-testid="run-filters"] |  | ok | css=[data-testid="run-filters"] is visible | 25 |
| 17 | eval | AC-PV-43 | ok | eval → [{"tag":"A","label":"Marca-passo","width":123.875,"height":44},{"tag":"SELECT","label":"Todosrodandona filaretentandookf… | 2 |
| 18 | eval | AC-PV-43 | ok | eval → 0 | 2 |
| 19 | eval | AC-PV-43 | ok | eval → true | 2 |
| 20 | screenshot |  | ok | screenshot qa-final-scoped-mobile-81dd0511-step-20-qa-final-mobile-runs.png | 63 |
| 21 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 103 |
| 22 | click role=button[name="Limites"] | AC-PV-43 | ok | click role=button[name="Limites"] | 200 |
| 23 | expect css=dialog[open] | AC-PV-43 | ok | css=dialog[open] count = 1 | 3 |
| 24 | eval | AC-PV-43 | ok | eval → [{"tag":"A","label":"bg-probe","width":80.34375,"height":44},{"tag":"A","label":"Agendas4","width":111.25,"height":44},{… | 5 |
| 25 | eval | AC-PV-43 | ok | eval → 0 | 3 |
| 26 | eval | AC-PV-43 | ok | eval → true | 2 |
| 27 | screenshot |  | ok | screenshot qa-final-scoped-mobile-81dd0511-step-27-qa-final-mobile-drawer.png | 71 |
| 28 | eval | AC-PV-43 | ok | eval → 360 | 1 |
| 29 | eval | AC-PV-43 | ok | eval → true | 1 |
| 30 | press |  | ok | pressed Escape | 8 |
| 31 | expect | AC-PV-43 | ok | css=dialog[open] is not visible | 2 |

## Network: 124 requests, 36 failed

