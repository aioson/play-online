# Browser walkthrough — qa-hostile-input-after

- Verdict: **PASS** (6/6 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: .aioson/qa/walkthroughs/canal-repositorio/qa-hostile-input-after.json (sha256 307ad736704a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/qa-hostile-input-after.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/repository
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → nfatal: '/var/tmp/crp/nao-existe.git' does not appear to be a git repository\nfatal: Could not read from remote reposito…; eval → :{"ok":false,"errorMessage":"[git_clone] git clone failed: Cloning into '/opt/aioson/play-online/apps/crp-internal'...\n…; eval → 0:{"a":"$@1","f":"","b":"WDW-Hp_4RmIcazjMkLzON"}
1:{"ok":true}
; eval → 0:{"a":"$@1","f":"","b":"WDW-Hp_4RmIcazjMkLzON"}
1:{"ok":false,"errorMessage":"[unknown] URL do repositório inválida.","…; eval → 0:{"a":"$@1","f":"","b":"WDW-Hp_4RmIcazjMkLzON"}
1:{"ok":true}

- Visible result: (no expect proven)

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 235 |
| 1 | eval |  | ok | eval → nfatal: '/var/tmp/crp/nao-existe.git' does not appear to be a git repository\nfatal: Could not read from remote reposito… | 155 |
| 2 | eval |  | ok | eval → :{"ok":false,"errorMessage":"[git_clone] git clone failed: Cloning into '/opt/aioson/play-online/apps/crp-internal'...\n… | 92 |
| 3 | eval |  | ok | eval → 0:{"a":"$@1","f":"","b":"WDW-Hp_4RmIcazjMkLzON"} 1:{"ok":true}  | 3579 |
| 4 | eval |  | ok | eval → 0:{"a":"$@1","f":"","b":"WDW-Hp_4RmIcazjMkLzON"} 1:{"ok":false,"errorMessage":"[unknown] URL do repositório inválida.","… | 20 |
| 5 | eval |  | ok | eval → 0:{"a":"$@1","f":"","b":"WDW-Hp_4RmIcazjMkLzON"} 1:{"ok":true}  | 3608 |

## Network: 33 requests, 9 failed

