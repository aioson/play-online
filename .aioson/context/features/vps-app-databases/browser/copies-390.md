# Browser walkthrough — copies-390

- Verdict: **PASS** (21/21 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Google Chrome (installed, channel=chrome) 158.0.8127.107
- Script: D:/WSL/vps-app-databases-evidence/phase7/copies-390.walkthrough.json (sha256 d85153608cd1)
- Replay: `aioson browser:run . --script=D:/WSL/vps-app-databases-evidence/phase7/copies-390.walkthrough.json --url=http://127.0.0.1:13003 --slug=vps-app-databases --browser=chrome`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-15 | PASS | 6, 10 |  |
| AC-VAD-14 | PASS | 7, 14, 15, 18, 19 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/apps/loja-pg → 200; POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200
- State change: text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoloja_pgM…"; css=[data-app-database-action="workbench"] is visible; url is http://127.0.0.1:13003/workbench; css=[data-app-copies] is visible; role=button[name="Fazer cópia agora"][exact] is enabled; text of css=[data-app-copies] li>>first (1): "03/12/2026, 17:46Manual5.030 bytesBaixarRestaurar"; text of css=[data-app-copies] li>>first (1): "03/12/2026, 17:46Manual5.030 bytesBaixarRestaurar"; css=[data-app-copies] is visible
- Visible result: url contains "/^(?!.*\/login).+$/"; css=[data-app-database-card] contains "Banco do app (contêiner)"; visible: css=[data-app-database-action="workbench"]; url contains "/workbench\?db=app(%3A|:)loja-pg/i"; visible: css=[data-app-copies]; enabled: role=button[name="Fazer cópia agora"][exact]; css=[data-app-copies] li>>first contains "Manual"; css=[data-app-copies] li>>first contains "Manual"; visible: css=[data-app-copies]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 578 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 36 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 25 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 102 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 316 |
| 5 | goto |  | ok | navigated to http://127.0.0.1:13003/apps/loja-pg | 350 |
| 6 | expect css=[data-app-database-card] | AC-VAD-15 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoloja_pgM…" | 43 |
| 7 | click css=[data-app-database-action="dump"] | AC-VAD-14 | ok | click css=[data-app-database-action="dump"] | 164 |
| 8 | expect |  | ok | css=[data-app-database-action="workbench"] is visible | 3 |
| 9 | click css=[data-app-database-action="workbench"] |  | ok | click css=[data-app-database-action="workbench"] | 35 |
| 10 | expect | AC-VAD-15 | ok | url is http://127.0.0.1:13003/workbench | 425 |
| 11 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 277 |
| 12 | expect |  | ok | css=[data-app-copies] is visible | 3 |
| 13 | expect |  | ok | role=button[name="Fazer cópia agora"][exact] is enabled | 8 |
| 14 | click role=button[name="Fazer cópia agora"][exact] | AC-VAD-14 | ok | click role=button[name="Fazer cópia agora"][exact] | 144 |
| 15 | expect css=[data-app-copies] li>>first | AC-VAD-14 | ok | text of css=[data-app-copies] li>>first (1): "03/12/2026, 17:46Manual5.030 bytesBaixarRestaurar" | 4 |
| 16 | reload |  | ok | reloaded | 200 |
| 17 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 257 |
| 18 | expect css=[data-app-copies] li>>first | AC-VAD-14 | ok | text of css=[data-app-copies] li>>first (1): "03/12/2026, 17:46Manual5.030 bytesBaixarRestaurar" | 233 |
| 19 | click role=button[name="Baixar"][exact]>>first | AC-VAD-14 | ok | click role=button[name="Baixar"][exact]>>first | 130 |
| 20 | expect |  | ok | css=[data-app-copies] is visible | 2 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)

## Network: 157 requests, 2 failed

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
Also refused, with no page seen asking, usually the browser's own traffic: clients2.google.com, www.gstatic.com, www.google.com, accounts.google.com, content-autofill.googleapis.com, update.googleapis.com

