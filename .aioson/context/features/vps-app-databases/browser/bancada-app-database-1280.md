# Browser walkthrough — bancada-app-database-1280

- Verdict: **PASS** (40/40 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Google Chrome (installed, channel=chrome) 158.0.8127.107
- Script: D:/WSL/vps-app-databases-evidence/phase7/bancada-app-database-1280.walkthrough.json (sha256 35efc9a4e04d)
- Replay: `aioson browser:run . --script=D:/WSL/vps-app-databases-evidence/phase7/bancada-app-database-1280.walkthrough.json --url=http://127.0.0.1:13003 --slug=vps-app-databases --browser=chrome`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-01 | PASS | 5, 6, 7 |  |
| AC-VAD-02 | PASS | 8, 9 |  |
| AC-VAD-06 | PASS | 10, 11 |  |
| AC-VAD-04 | PASS | 12 |  |
| AC-VAD-32 | PASS | 12 |  |
| AC-VAD-08 | PASS | 13, 14, 16, 17, 18, 19, 22, 23, 25, 26, 27, 30, 33, 34, 35, 36, 38, 39 |  |
| AC-VAD-34 | PASS | 19 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/api/workbench/execute → 200; POST http://127.0.0.1:13003/api/workbench/execute → 200; POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/api/workbench/execute → 200; POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/api/workbench/execute → 200
- State change: "Bancos dos apps" found 2×; role=button[name=/DB Probe MySQL [0-9]/] is visible; "Esse banco guarda os dados do painel e do Auth." found 1×; "Bancada pela rede do app" found 1×; "Fechado. Nenhuma porta aberta" found 1×; text of css=td[data-col="title"] (1): "after"; css=[data-workbench-result="refused-write"] is visible; css=[data-reauth-dialog="password"] is visible; css=[data-write-seal="unlocked"] is visible; css=table[data-editable="true"] is visible; text of css=td[data-pending="true"] (1): "editada pela Bancada"; css=[data-confirm-dialog="apply-edits"] is visible; text of css=tbody td[data-col="title"] (1): "editada pela Bancada"; css=[data-write-seal="protected"] is visible; text of css=tbody td[data-col="title"] (1): "editada pela Bancada"
- Visible result: url contains "/^(?!.*\/login).+$/"; page shows "Bancos dos apps"; visible: role=button[name=/DB Probe MySQL [0-9]/]; page shows "Esse banco guarda os dados do painel e do Auth."; page shows "Bancada pela rede do app"; page shows "Fechado. Nenhuma porta aberta"; css=td[data-col="title"] contains "after"; visible: css=[data-workbench-result="refused-write"]; visible: css=[data-reauth-dialog="password"]; visible: css=[data-write-seal="unlocked"]; visible: css=table[data-editable="true"]; css=td[data-pending="true"] contains "editada pela Bancada"; visible: css=[data-confirm-dialog="apply-edits"]; css=tbody td[data-col="title"] contains "editada pela Bancada"; visible: css=[data-write-seal="protected"]; css=tbody td[data-col="title"] contains "editada pela Bancada"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 639 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 37 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 25 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 103 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 311 |
| 5 | goto | AC-VAD-01 | ok | navigated to http://127.0.0.1:13003/workbench | 303 |
| 6 | expect | AC-VAD-01 | ok | "Bancos dos apps" found 2× | 251 |
| 7 | expect | AC-VAD-01 | ok | role=button[name=/DB Probe MySQL [0-9]/] is visible | 8 |
| 8 | click text=Por quê? | AC-VAD-02 | ok | click text=Por quê? | 14 |
| 9 | expect | AC-VAD-02 | ok | "Esse banco guarda os dados do painel e do Auth." found 1× | 1 |
| 10 | click css=[data-workbench-database="app:loja-pg"] | AC-VAD-06 | ok | click css=[data-workbench-database="app:loja-pg"] | 145 |
| 11 | expect | AC-VAD-06 | ok | "Bancada pela rede do app" found 1× | 2 |
| 12 | expect | AC-VAD-04, AC-VAD-32 | ok | "Fechado. Nenhuma porta aberta" found 1× | 2 |
| 13 | click css=[data-workbench-table="app:loja-pg|public.vad_workbench_… | AC-VAD-08 | ok | click css=[data-workbench-table="app:loja-pg\|public.vad_workbench_probe"] | 148 |
| 14 | expect css=td[data-col="title"] | AC-VAD-08 | ok | text of css=td[data-col="title"] (1): "after" | 14 |
| 15 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "UPDATE vad_workbench_probe SET title = 'unexpected' WHERE id = 1" | 9 |
| 16 | click css=[data-workbench-action="run"] | AC-VAD-08 | ok | click css=[data-workbench-action="run"] | 149 |
| 17 | expect | AC-VAD-08 | ok | css=[data-workbench-result="refused-write"] is visible | 2 |
| 18 | click css=[data-workbench-action="unlock"] | AC-VAD-08 | ok | click css=[data-workbench-action="unlock"] | 43 |
| 19 | expect | AC-VAD-08, AC-VAD-34 | ok | css=[data-reauth-dialog="password"] is visible | 112 |
| 20 | fill css=[data-reauth-field="name"] |  | ok | filled css=[data-reauth-field="name"] with "loja_pg" | 5 |
| 21 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 29 |
| 22 | click css=[data-reauth-submit] | AC-VAD-08 | ok | click css=[data-reauth-submit] | 258 |
| 23 | expect | AC-VAD-08 | ok | css=[data-write-seal="unlocked"] is visible | 2 |
| 24 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT id, title FROM public.vad_workbench_probe WHERE id = 1" | 8 |
| 25 | click css=[data-workbench-action="run"] | AC-VAD-08 | ok | click css=[data-workbench-action="run"] | 179 |
| 26 | expect | AC-VAD-08 | ok | css=table[data-editable="true"] is visible | 2 |
| 27 | dblclick css=tbody td[data-col="title"] | AC-VAD-08 | ok | dblclick css=tbody td[data-col="title"] | 39 |
| 28 | fill css=[data-workbench-cell-input] |  | ok | filled css=[data-workbench-cell-input] with "editada pela Bancada" | 5 |
| 29 | press css=[data-workbench-cell-input] |  | ok | pressed Enter on css=[data-workbench-cell-input] | 12 |
| 30 | expect css=td[data-pending="true"] | AC-VAD-08 | ok | text of css=td[data-pending="true"] (1): "editada pela Bancada" | 3 |
| 31 | click css=[data-workbench-action="apply"] |  | ok | click css=[data-workbench-action="apply"] | 36 |
| 32 | expect |  | ok | css=[data-confirm-dialog="apply-edits"] is visible | 1 |
| 33 | click css=[data-confirm-dialog="apply-edits"] [data-confirm-action… | AC-VAD-08 | ok | click css=[data-confirm-dialog="apply-edits"] [data-confirm-action="confirm"] | 151 |
| 34 | expect css=tbody td[data-col="title"] | AC-VAD-08 | ok | text of css=tbody td[data-col="title"] (1): "editada pela Bancada" | 110 |
| 35 | click css=[data-workbench-action="lock"] | AC-VAD-08 | ok | click css=[data-workbench-action="lock"] | 136 |
| 36 | expect | AC-VAD-08 | ok | css=[data-write-seal="protected"] is visible | 2 |
| 37 | reload |  | ok | reloaded | 143 |
| 38 | click css=[data-workbench-table="app:loja-pg|public.vad_workbench_… | AC-VAD-08 | ok | click css=[data-workbench-table="app:loja-pg\|public.vad_workbench_probe"] | 988 |
| 39 | expect css=tbody td[data-col="title"] | AC-VAD-08 | ok | text of css=tbody td[data-col="title"] (1): "editada pela Bancada" | 14 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
Also refused, with no page seen asking, usually the browser's own traffic: clients2.google.com, www.gstatic.com, www.google.com, accounts.google.com, content-autofill.googleapis.com, update.googleapis.com

