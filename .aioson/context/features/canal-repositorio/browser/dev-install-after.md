# Browser walkthrough — dev-install-after

- Verdict: **PASS** (4/4 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/ae1ca0e8-9069-448a-a220-f6be92297d9a/scratchpad/dev-install-after.json (sha256 d5b905ad3893)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/ae1ca0e8-9069-448a-a220-f6be92297d9a/scratchpad/dev-install-after.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/repository
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: "Repositórios de @qa-owner" found 1×; eval → 0:{"a":"$@1","f":"","b":"cPq8MTOoSiws7g_I0kf7B"}
1:{"ok":true}
; eval → oning into '/opt/aioson/play-online/apps/crp-evil'...\nfatal: could not read Username for 'https://evil.test': terminal …
- Visible result: page shows "Repositórios de @qa-owner"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 221 |
| 1 | expect |  | ok | "Repositórios de @qa-owner" found 1× | 55 |
| 2 | eval |  | ok | eval → 0:{"a":"$@1","f":"","b":"cPq8MTOoSiws7g_I0kf7B"} 1:{"ok":true}  | 4075 |
| 3 | eval |  | ok | eval → oning into '/opt/aioson/play-online/apps/crp-evil'...\nfatal: could not read Username for 'https://evil.test': terminal … | 177 |

## Network: 30 requests, 9 failed

