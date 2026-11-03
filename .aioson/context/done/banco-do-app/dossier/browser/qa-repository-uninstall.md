# Browser walkthrough — qa-repository-uninstall

- Verdict: **PASS** (10/10 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-repository-uninstall.json (sha256 7e21c66f02aa)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-repository-uninstall.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 48 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-12 | PASS | 1, 2, 3, 4, 5, 7, 9 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/repo-probe
- Trigger: click css=[data-uninstall-open]
- Real boundary: POST https://play.127-0-0-1.sslip.io/apps/repo-probe → 303
- State change: role=heading[name="flow-deck"] is visible
- Visible result: css=[data-uninstall-database="play_server"] contains "O banco app_repo_probe será apagado do servidor do Play, com todos os dados."; enabled: css=[data-uninstall-confirm]; hidden: css=a[href="/apps/repo-probe"]; visible: role=heading[name="flow-deck"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/repo-probe | 263 |
| 1 | click css=[data-uninstall-open] | AC-BDA-12 | ok | click css=[data-uninstall-open] | 158 |
| 2 | expect css=[data-uninstall-database="play_server"] | AC-BDA-12 | ok | text of css=[data-uninstall-database="play_server"] (1): "O banco app_repo_probe será apagado do servidor do Play, com todos os dados." | 38 |
| 3 | fill css=[data-uninstall-dialog] input | AC-BDA-12 | ok | filled css=[data-uninstall-dialog] input with "repo-probe" | 16 |
| 4 | expect | AC-BDA-12 | ok | css=[data-uninstall-confirm] is enabled | 3 |
| 5 | click css=[data-uninstall-confirm] | AC-BDA-12 | ok | click css=[data-uninstall-confirm] | 274 |
| 6 | wait |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 7 | expect | AC-BDA-12 | ok | css=a[href="/apps/repo-probe"] is not visible | 35 |
| 8 | reload |  | ok | reloaded | 102 |
| 9 | expect | AC-BDA-12 | ok | role=heading[name="flow-deck"] is visible | 60 |

## Network: 58 requests, 6 failed

