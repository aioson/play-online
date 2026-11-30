# Browser walkthrough — qa-login

- Verdict: **PASS** (8/8 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: .aioson/qa/walkthroughs/canal-repositorio/qa-login.json (sha256 0c8c4ac2e6fb)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/qa-login.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (1 file(s), 2 KB from the previous run cleared)

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/repository
- Visible result: url contains "/repository"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 270 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 67 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 30 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 44 |
| 4 | wait |  | ok | waited 6000ms | 6010 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 295 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/repository | 0 |
| 7 | snapshot |  | ok | aria snapshot: 72 lines (preview 40) | 146 |

## Network: 63 requests, 19 failed

