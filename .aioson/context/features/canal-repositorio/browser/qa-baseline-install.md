# Browser walkthrough — qa-baseline-install

- Verdict: **PASS** (3/3 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/132e15e2-ac60-4206-a4e6-b30f81c91105/scratchpad/crp/qa-baseline-install.json (sha256 c94f25af6b56)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/132e15e2-ac60-4206-a4e6-b30f81c91105/scratchpad/crp/qa-baseline-install.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/repository
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → 200 0:{"a":"$@1","f":"","b":"PDi8h7Smr1RZOCBH-YAxk"}
1:{"ok":true}
; eval → 200 0:{"a":"$@1","f":"","b":"PDi8h7Smr1RZOCBH-YAxk"}
1:{"ok":true}

- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 205 |
| 1 | eval |  | ok | eval → 200 0:{"a":"$@1","f":"","b":"PDi8h7Smr1RZOCBH-YAxk"} 1:{"ok":true}  | 3970 |
| 2 | eval |  | ok | eval → 200 0:{"a":"$@1","f":"","b":"PDi8h7Smr1RZOCBH-YAxk"} 1:{"ok":true}  | 3706 |

## Network: 30 requests, 8 failed

