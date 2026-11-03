# Browser walkthrough — overflow-360

- Verdict: **PASS** (3/3 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/a2184e6e-07d8-43de-8c05-4a50893e8397/scratchpad/overflow-360.json (sha256 37ddbde2509b)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/a2184e6e-07d8-43de-8c05-4a50893e8397/scratchpad/overflow-360.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9222`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/runs
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → client=345 | div.flex items-center gap-3 right=444 w=416 || button.inline-flex items-center justify-center rounded-sm fo…
- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/runs | 208 |
| 1 | wait |  | ok | waited 2500ms | 2504 |
| 2 | eval |  | ok | eval → client=345 \| div.flex items-center gap-3 right=444 w=416 \|\| button.inline-flex items-center justify-center rounded-sm fo… | 7 |

## Network: 30 requests, 10 failed

