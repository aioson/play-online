# Browser walkthrough — removed-copies

- Verdict: **PASS** (26/26 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/vps-app-databases/removed-copies.json (sha256 33cc80ac5be5)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-app-databases/removed-copies.json --url=http://127.0.0.1:13003 --slug=vps-app-databases`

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
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 690 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 49 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 11 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 60 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 312 |
| 5 | click role=link[name="Cópias de apps removidos"]>>first |  | ok | click role=link[name="Cópias de apps removidos"]>>first | 29 |
| 6 | expect | AC-VAD-17 | ok | css=[data-copy-slug="vad-walkthrough"]>>first is visible | 334 |
| 7 | expect | AC-VAD-18 | ok | "Só o dono do painel pode apagar estas cópias. Você pode baixá-las." found 1× | 3 |
| 8 | expect | AC-VAD-18 | ok | role=button[name="Apagar"][exact] is not visible | 2 |
| 9 | click role=button[name="Baixar legacy.sql"][exact]>>first | AC-VAD-18 | ok | click role=button[name="Baixar legacy.sql"][exact]>>first | 148 |
| 10 | click role=button[name="Sair"][exact]>>first |  | ok | click role=button[name="Sair"][exact]>>first | 44 |
| 11 | expect |  | ok | url is http://127.0.0.1:13003/login | 324 |
| 12 | fill label=Email |  | ok | filled label=Email with (masked) | 12 |
| 13 | fill label=Password |  | ok | filled label=Password with (masked) | 16 |
| 14 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 44 |
| 15 | expect |  | ok | url is http://127.0.0.1:13003/apps | 222 |
| 16 | click role=link[name="Cópias de apps removidos"]>>first |  | ok | click role=link[name="Cópias de apps removidos"]>>first | 32 |
| 17 | expect |  | ok | css=[data-copy-slug="vad-walkthrough"]>>first is visible | 218 |
| 18 | click css=[data-copy-slug="vad-walkthrough"] button:has-text("Apag… | AC-VAD-18 | ok | click css=[data-copy-slug="vad-walkthrough"] button:has-text("Apagar")>>first | 59 |
| 19 | expect |  | ok | role=button[name="Apagar cópia"][exact] is disabled | 5 |
| 20 | fill css=dialog[open] input |  | ok | filled css=dialog[open] input with "vad-walkthrough" | 7 |
| 21 | expect |  | ok | role=button[name="Apagar cópia"][exact] is enabled | 4 |
| 22 | click role=button[name="Apagar cópia"][exact] | AC-VAD-18 | ok | click role=button[name="Apagar cópia"][exact] | 154 |
| 23 | expect | AC-VAD-18 | ok | css=[data-copy-slug="vad-walkthrough"] is not visible | 3 |
| 24 | reload |  | ok | reloaded | 194 |
| 25 | expect | AC-VAD-17 | ok | css=[data-copy-slug="vad-walkthrough"] is not visible | 32 |

## Network: 74 requests, 7 failed

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
