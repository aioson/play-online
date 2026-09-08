# Browser walkthrough — cloud-uninstall-probe

- Verdict: **PASS** (9/9 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-uninstall-probe.json (sha256 64ae235e0ca7)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-uninstall-probe.json --slug=play-online-cloud`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: (no post-action state check)
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 149 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 37 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 7 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 42 |
| 4 | wait |  | ok | waited 8000ms | 8007 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 94 |
| 6 | click role=button[name="Desinstalar"] |  | ok | click role=button[name="Desinstalar"] | 62 |
| 7 | wait |  | ok | waited 1500ms | 1500 |
| 8 | snapshot |  | ok | aria snapshot: 87 lines | 15 |

## Network: 54 requests, 15 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

