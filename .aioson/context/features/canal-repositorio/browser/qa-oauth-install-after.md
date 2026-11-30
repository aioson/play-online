# Browser walkthrough — qa-oauth-install-after

- Verdict: **FAIL** (13/14 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/156.0.8078.4) Chrome/156.0.8078.4
- Script: .aioson/qa/walkthroughs/canal-repositorio/qa-oauth-install-after.json (sha256 09b70df65990)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/qa-oauth-install-after.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (4 file(s), 67 KB from the previous run cleared)

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/repository
- Trigger: click css=a[href*="login/oauth/authorize"]
- Real boundary: (no boundary step proven)
- State change: "Repositórios de @qa-owner" found 1×; eval → ssage":"[git_clone] git clone failed: Cloning into '/opt/aioson/play-online/apps/crp-evil'...\nfatal: could not read Use…; eval → lookalike' already exists and is not an empty directory.\n","step":"git_clone"}
; eval → 0:{"a":"$@1","f":"","b":"WDW-Hp_4RmIcazjMkLzON"}
1:{"ok":true}

- Visible result: page shows "Repositórios de @qa-owner"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 228 |
| 1 | click css=a[href*="login/oauth/authorize"] |  | ok | click css=a[href*="login/oauth/authorize"] | 202 |
| 2 | wait |  | ok | waited 4000ms | 4011 |
| 3 | expect |  | FAIL | expected url contains "/install"; url is chrome-error://chromewebdata/ | 58060 |
| 4 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 232 |
| 5 | expect |  | ok | "Repositórios de @qa-owner" found 1× | 59 |
| 6 | eval |  | ok | eval → ssage":"[git_clone] git clone failed: Cloning into '/opt/aioson/play-online/apps/crp-evil'...\nfatal: could not read Use… | 295 |
| 7 | eval |  | ok | eval → lookalike' already exists and is not an empty directory.\n","step":"git_clone"}  | 67 |
| 8 | eval |  | ok | eval → 0:{"a":"$@1","f":"","b":"WDW-Hp_4RmIcazjMkLzON"} 1:{"ok":true}  | 3998 |
| 9 | goto |  | ok | navigated to https://github.com/qa/attacker-link | 37 |
| 10 | click css=#go |  | ok | click css=#go | 150 |
| 11 | wait |  | ok | waited 3000ms | 3004 |
| 12 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 275 |
| 13 | snapshot |  | ok | aria snapshot: 75 lines | 110 |

## Network: 93 requests, 22 failed

## Page at failure (aria snapshot)

```
- heading "Não é possível acessar esse site" [level=1]
- paragraph:
  - text: A página
  - strong: https://0.0.0.0:3003/install?github=connected&account=qa-owner
  - text: pode estar temporariamente indisponível ou pode ter sido movida permanentemente para um novo endereço da Web.
- text: ERR_ADDRESS_INVALID
```

