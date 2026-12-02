# Browser walkthrough — bancada-app-database

- Verdict: **PASS** (40/40 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/vps-app-databases/bancada-app-database.json (sha256 45c0fec074de)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-app-databases/bancada-app-database.json --url=http://127.0.0.1:13003 --slug=vps-app-databases`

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
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 325 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 39 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 10 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 54 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 323 |
| 5 | goto | AC-VAD-01 | ok | navigated to http://127.0.0.1:13003/workbench | 345 |
| 6 | expect | AC-VAD-01 | ok | "Bancos dos apps" found 2× | 349 |
| 7 | expect | AC-VAD-01 | ok | role=button[name=/DB Probe MySQL [0-9]/] is visible | 6 |
| 8 | click text=Por quê? | AC-VAD-02 | ok | click text=Por quê? | 14 |
| 9 | expect | AC-VAD-02 | ok | "Esse banco guarda os dados do painel e do Auth." found 1× | 2 |
| 10 | click css=[data-workbench-database="app:loja-pg"] | AC-VAD-06 | ok | click css=[data-workbench-database="app:loja-pg"] | 147 |
| 11 | expect | AC-VAD-06 | ok | "Bancada pela rede do app" found 1× | 4 |
| 12 | expect | AC-VAD-04, AC-VAD-32 | ok | "Fechado. Nenhuma porta aberta" found 1× | 3 |
| 13 | click css=[data-workbench-table="app:loja-pg|public.vad_workbench_… | AC-VAD-08 | ok | click css=[data-workbench-table="app:loja-pg\|public.vad_workbench_probe"] | 150 |
| 14 | expect css=td[data-col="title"] | AC-VAD-08 | ok | text of css=td[data-col="title"] (1): "after" | 16 |
| 15 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "UPDATE vad_workbench_probe SET title = 'unexpected' WHERE id = 1" | 9 |
| 16 | click css=[data-workbench-action="run"] | AC-VAD-08 | ok | click css=[data-workbench-action="run"] | 146 |
| 17 | expect | AC-VAD-08 | ok | css=[data-workbench-result="refused-write"] is visible | 3 |
| 18 | click css=[data-workbench-action="unlock"] | AC-VAD-08 | ok | click css=[data-workbench-action="unlock"] | 38 |
| 19 | expect | AC-VAD-08, AC-VAD-34 | ok | css=[data-reauth-dialog="password"] is visible | 118 |
| 20 | fill css=[data-reauth-field="name"] |  | ok | filled css=[data-reauth-field="name"] with "loja_pg" | 5 |
| 21 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 9 |
| 22 | click css=[data-reauth-submit] | AC-VAD-08 | ok | click css=[data-reauth-submit] | 248 |
| 23 | expect | AC-VAD-08 | ok | css=[data-write-seal="unlocked"] is visible | 2 |
| 24 | fill css=[data-workbench-editor] |  | ok | filled css=[data-workbench-editor] with "SELECT id, title FROM public.vad_workbench_probe WHERE id = 1" | 6 |
| 25 | click css=[data-workbench-action="run"] | AC-VAD-08 | ok | click css=[data-workbench-action="run"] | 147 |
| 26 | expect | AC-VAD-08 | ok | css=table[data-editable="true"] is visible | 2 |
| 27 | dblclick css=tbody td[data-col="title"] | AC-VAD-08 | ok | dblclick css=tbody td[data-col="title"] | 31 |
| 28 | fill css=[data-workbench-cell-input] |  | ok | filled css=[data-workbench-cell-input] with "editada pela Bancada" | 5 |
| 29 | press css=[data-workbench-cell-input] |  | ok | pressed Enter on css=[data-workbench-cell-input] | 13 |
| 30 | expect css=td[data-pending="true"] | AC-VAD-08 | ok | text of css=td[data-pending="true"] (1): "editada pela Bancada" | 2 |
| 31 | click css=[data-workbench-action="apply"] |  | ok | click css=[data-workbench-action="apply"] | 37 |
| 32 | expect |  | ok | css=[data-confirm-dialog="apply-edits"] is visible | 5 |
| 33 | click css=[data-confirm-dialog="apply-edits"] [data-confirm-action… | AC-VAD-08 | ok | click css=[data-confirm-dialog="apply-edits"] [data-confirm-action="confirm"] | 248 |
| 34 | expect css=tbody td[data-col="title"] | AC-VAD-08 | ok | text of css=tbody td[data-col="title"] (1): "editada pela Bancada" | 3 |
| 35 | click css=[data-workbench-action="lock"] | AC-VAD-08 | ok | click css=[data-workbench-action="lock"] | 153 |
| 36 | expect | AC-VAD-08 | ok | css=[data-write-seal="protected"] is visible | 2 |
| 37 | reload |  | ok | reloaded | 177 |
| 38 | click css=[data-workbench-table="app:loja-pg|public.vad_workbench_… | AC-VAD-08 | ok | click css=[data-workbench-table="app:loja-pg\|public.vad_workbench_probe"] | 975 |
| 39 | expect css=tbody td[data-col="title"] | AC-VAD-08 | ok | text of css=tbody td[data-col="title"] (1): "editada pela Bancada" | 14 |

## Network: 109 requests, 10 failed

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
