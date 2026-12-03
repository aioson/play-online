# Browser walkthrough — removed-copies-1280

- Verdict: **PASS** (26/26 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Google Chrome (installed, channel=chrome) 158.0.8127.107
- Script: D:/WSL/vps-app-databases-evidence/phase7/removed-copies-1280.walkthrough.json (sha256 7d41de40cbd4)
- Replay: `aioson browser:run . --script=D:/WSL/vps-app-databases-evidence/phase7/removed-copies-1280.walkthrough.json --url=http://127.0.0.1:13003 --slug=vps-app-databases --browser=chrome`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-17 | PASS | 6, 25 |  |
| AC-VAD-18 | PASS | 7, 8, 9, 18, 22, 23 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/workbench/removed → 200; POST http://127.0.0.1:13003/workbench/removed → 200
- State change: css=[data-copy-slug="vad-walkthrough"] is not visible
- Visible result: url contains "/^(?!.*\/login).+$/"; visible: css=[data-copy-slug="vad-walkthrough"]>>first; page shows "Só o dono do painel pode apagar estas cópias. Você pode baixá-las."; hidden: role=button[name="Apagar"][exact]; url contains "/\/login/"; url contains "/^(?!.*\/login).+$/"; visible: css=[data-copy-slug="vad-walkthrough"]>>first; disabled: role=button[name="Apagar cópia"][exact]; enabled: role=button[name="Apagar cópia"][exact]; hidden: css=[data-copy-slug="vad-walkthrough"]; hidden: css=[data-copy-slug="vad-walkthrough"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 609 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 36 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 24 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 88 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 205 |
| 5 | click role=link[name="Cópias de apps removidos"]>>first |  | ok | click role=link[name="Cópias de apps removidos"]>>first | 113 |
| 6 | expect | AC-VAD-17 | ok | css=[data-copy-slug="vad-walkthrough"]>>first is visible | 220 |
| 7 | expect | AC-VAD-18 | ok | "Só o dono do painel pode apagar estas cópias. Você pode baixá-las." found 1× | 2 |
| 8 | expect | AC-VAD-18 | ok | role=button[name="Apagar"][exact] is not visible | 3 |
| 9 | click role=button[name="Baixar legacy.sql"][exact]>>first | AC-VAD-18 | ok | click role=button[name="Baixar legacy.sql"][exact]>>first | 134 |
| 10 | click role=button[name="Sair"][exact]>>first |  | ok | click role=button[name="Sair"][exact]>>first | 32 |
| 11 | expect |  | ok | url is http://127.0.0.1:13003/login | 212 |
| 12 | fill label=Email |  | ok | filled label=Email with (masked) | 7 |
| 13 | fill label=Password |  | ok | filled label=Password with (masked) | 20 |
| 14 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 59 |
| 15 | expect |  | ok | url is http://127.0.0.1:13003/apps | 221 |
| 16 | click role=link[name="Cópias de apps removidos"]>>first |  | ok | click role=link[name="Cópias de apps removidos"]>>first | 32 |
| 17 | expect |  | ok | css=[data-copy-slug="vad-walkthrough"]>>first is visible | 216 |
| 18 | click css=[data-copy-slug="vad-walkthrough"] button:has-text("Apag… | AC-VAD-18 | ok | click css=[data-copy-slug="vad-walkthrough"] button:has-text("Apagar")>>first | 39 |
| 19 | expect |  | ok | role=button[name="Apagar cópia"][exact] is disabled | 4 |
| 20 | fill css=dialog[open] input |  | ok | filled css=dialog[open] input with "vad-walkthrough" | 9 |
| 21 | expect |  | ok | role=button[name="Apagar cópia"][exact] is enabled | 3 |
| 22 | click role=button[name="Apagar cópia"][exact] | AC-VAD-18 | ok | click role=button[name="Apagar cópia"][exact] | 175 |
| 23 | expect | AC-VAD-18 | ok | css=[data-copy-slug="vad-walkthrough"] is not visible | 2 |
| 24 | reload |  | ok | reloaded | 173 |
| 25 | expect | AC-VAD-17 | ok | css=[data-copy-slug="vad-walkthrough"] is not visible | 26 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)

## Network: 92 requests, 1 failed

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
Also refused, with no page seen asking, usually the browser's own traffic: clients2.google.com, www.google.com, www.gstatic.com, accounts.google.com, content-autofill.googleapis.com, update.googleapis.com

