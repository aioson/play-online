# Browser walkthrough — copies

- Verdict: **PASS** (21/21 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/vps-app-databases/copies.json (sha256 abcd7ece4128)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-app-databases/copies.json --url=http://127.0.0.1:13003 --slug=vps-app-databases`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-15 | PASS | 6, 10 |  |
| AC-VAD-14 | PASS | 7, 14, 15, 18, 19 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/apps/loja-pg → 200; POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200
- State change: text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoloja_pgM…"; css=[data-app-database-action="workbench"] is visible; url is http://127.0.0.1:13003/workbench; css=[data-app-copies] is visible; role=button[name="Fazer cópia agora"][exact] is enabled; text of css=[data-app-copies] li>>first (1): "02/12/2026, 22:17Manual5.028 bytesBaixar"; text of css=[data-app-copies] li>>first (1): "02/12/2026, 22:17Manual5.028 bytesBaixar"; css=[data-app-copies] is visible
- Visible result: url contains "/^(?!.*\/login).+$/"; css=[data-app-database-card] contains "Banco do app (contêiner)"; visible: css=[data-app-database-action="workbench"]; url contains "/workbench\?db=app(%3A|:)loja-pg/i"; visible: css=[data-app-copies]; enabled: role=button[name="Fazer cópia agora"][exact]; css=[data-app-copies] li>>first contains "Manual"; css=[data-app-copies] li>>first contains "Manual"; visible: css=[data-app-copies]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 1156 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 142 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 15 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 95 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 1286 |
| 5 | goto |  | ok | navigated to http://127.0.0.1:13003/apps/loja-pg | 503 |
| 6 | expect css=[data-app-database-card] | AC-VAD-15 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoloja_pgM…" | 64 |
| 7 | click css=[data-app-database-action="dump"] | AC-VAD-14 | ok | click css=[data-app-database-action="dump"] | 720 |
| 8 | expect |  | ok | css=[data-app-database-action="workbench"] is visible | 3 |
| 9 | click css=[data-app-database-action="workbench"] |  | ok | click css=[data-app-database-action="workbench"] | 40 |
| 10 | expect | AC-VAD-15 | ok | url is http://127.0.0.1:13003/workbench | 437 |
| 11 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 1437 |
| 12 | expect |  | ok | css=[data-app-copies] is visible | 2 |
| 13 | expect |  | ok | role=button[name="Fazer cópia agora"][exact] is enabled | 338 |
| 14 | click role=button[name="Fazer cópia agora"][exact] | AC-VAD-14 | ok | click role=button[name="Fazer cópia agora"][exact] | 914 |
| 15 | expect css=[data-app-copies] li>>first | AC-VAD-14 | ok | text of css=[data-app-copies] li>>first (1): "02/12/2026, 22:17Manual5.028 bytesBaixar" | 4 |
| 16 | reload |  | ok | reloaded | 194 |
| 17 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 900 |
| 18 | expect css=[data-app-copies] li>>first | AC-VAD-14 | ok | text of css=[data-app-copies] li>>first (1): "02/12/2026, 22:17Manual5.028 bytesBaixar" | 145 |
| 19 | click role=button[name="Baixar"][exact]>>first | AC-VAD-14 | ok | click role=button[name="Baixar"][exact]>>first | 135 |
| 20 | expect |  | ok | css=[data-app-copies] is visible | 50 |

## Network: 137 requests, 9 failed

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
