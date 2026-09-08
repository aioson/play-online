# Browser walkthrough — cloud-paid-cancelled

- Verdict: **PASS** (14/14 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-paid-cancelled.json (sha256 cbb2043842e2)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-paid-cancelled.json --slug=play-online-cloud`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-02 | PASS | 6, 7, 8, 9 |  |
| AC-CLOUD-03 | PASS | 12 |  |
| AC-CLOUD-04 | PASS | 13 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: "Assinatura deste app vencida" found 1×; role=button[name="Reinstalar versão atual"] count = 0; role=button[name="Atualizar"] count = 0; "status running" found 1×; "Assinatura deste app vencida" found 1×; role=link[name="Assine para instalar"] is visible
- Visible result: page shows "Assinatura deste app vencida"; role=button[name="Reinstalar versão atual"] = 0; role=button[name="Atualizar"] = 0; page shows "status running"; page shows "Assinatura deste app vencida"; visible: role=link[name="Assine para instalar"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 155 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 35 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 7 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 42 |
| 4 | wait |  | ok | waited 8000ms | 8010 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/paid-deck | 101 |
| 6 | expect | AC-CLOUD-02 | ok | "Assinatura deste app vencida" found 1× | 22 |
| 7 | expect role=button[name="Reinstalar versão atual"] | AC-CLOUD-02 | ok | role=button[name="Reinstalar versão atual"] count = 0 | 5 |
| 8 | expect role=button[name="Atualizar"] | AC-CLOUD-02 | ok | role=button[name="Atualizar"] count = 0 | 3 |
| 9 | expect | AC-CLOUD-02 | ok | "status running" found 1× | 4 |
| 10 | screenshot |  | ok | screenshot cloud-paid-cancelled-step-10-paid-assinatura-vencida.png | 52 |
| 11 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 58 |
| 12 | expect | AC-CLOUD-03 | ok | "Assinatura deste app vencida" found 1× | 18 |
| 13 | expect | AC-CLOUD-04 | ok | role=link[name="Assine para instalar"] is visible | 5 |

## Network: 77 requests, 15 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

