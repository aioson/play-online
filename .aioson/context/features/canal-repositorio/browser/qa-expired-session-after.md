# Browser walkthrough — qa-expired-session-after

- Verdict: **FAIL** (2/3 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: .aioson/qa/walkthroughs/canal-repositorio/qa-expired-session-after.json (sha256 50be92fabcf3)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/qa-expired-session-after.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → chrome-error://chromewebdata/
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 175 |
| 1 | goto |  | FAIL | page.goto: net::ERR_ADDRESS_INVALID at https://play.127-0-0-1.sslip.io/api/github/callback?code=owner-2 | 61 |
| 2 | eval |  | ok | eval → chrome-error://chromewebdata/ | 3 |

## Network: 20 requests, 1 failed

## Page at failure (aria snapshot)

```
- heading "Não é possível acessar esse site" [level=1]
- paragraph:
  - text: A página
  - strong: https://0.0.0.0:3003/login
  - text: pode estar temporariamente indisponível ou pode ter sido movida permanentemente para um novo endereço da Web.
- text: ERR_ADDRESS_INVALID
```

