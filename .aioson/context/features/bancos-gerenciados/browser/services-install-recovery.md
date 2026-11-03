# Browser walkthrough — services-install-recovery

- Verdict: **PASS** (24/24 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/services-install-recovery.json (sha256 2faaf3ed3196)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/services-install-recovery.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 125 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-21 | PASS | 7, 9, 14, 15, 16, 20, 22 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click css=[data-server-row="redis-cache"] [data-server-action="install"]
- Real boundary: (no boundary step proven)
- State change: eval → ok; eval → ok; eval → interrompida; eval → ok; eval → ok
- Visible result: css=[data-server-row="redis-cache"] + [data-server-job="succeeded"] contains "instalado e no ar"; css=[data-server-row="redis-queue"] + [data-server-job="interrupted"] contains "A operação foi interrompida por um reinício do Play."; visible: css=[data-server-row="redis-queue"] + [data-server-job="interrupted"] [data-server-action="retry"]; css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] contains "instalado e no ar"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 226 |
| 1 | wait |  | ok | waited 1500ms | 1506 |
| 2 | wait css=[data-server-row="redis-cache"][data-server-state="not_i… |  | ok | css=[data-server-row="redis-cache"][data-server-state="not_installed"] is visible | 38 |
| 3 | click css=[data-server-row="redis-cache"] [data-server-action="ins… |  | ok | click css=[data-server-row="redis-cache"] [data-server-action="install"] | 48 |
| 4 | wait |  | ok | waited 800ms | 802 |
| 5 | click css=[data-server-confirm="install"] |  | ok | click css=[data-server-confirm="install"] | 33 |
| 6 | eval |  | ok | eval → ok | 11082 |
| 7 | eval | AC-BGR-21 | ok | eval → ok | 1 |
| 8 | wait css=[data-server-row="redis-cache"] + [data-server-job="succ… |  | ok | css=[data-server-row="redis-cache"] + [data-server-job="succeeded"] is visible | 6 |
| 9 | expect css=[data-server-row="redis-cache"] + [data-server-job="succ… | AC-BGR-21 | ok | text of css=[data-server-row="redis-cache"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote redis-server da distribuiçãoInicializando redis-server@cache, escu… | 22 |
| 10 | screenshot |  | ok | screenshot services-install-recovery-step-10-services-recovery-followed.png | 92 |
| 11 | click css=[data-server-row="redis-queue"] [data-server-action="ins… |  | ok | click css=[data-server-row="redis-queue"] [data-server-action="install"] | 28 |
| 12 | wait |  | ok | waited 800ms | 807 |
| 13 | click css=[data-server-confirm="install"] |  | ok | click css=[data-server-confirm="install"] | 24 |
| 14 | eval | AC-BGR-21 | ok | eval → interrompida | 3015 |
| 15 | expect css=[data-server-row="redis-queue"] + [data-server-job="inte… | AC-BGR-21 | ok | text of css=[data-server-row="redis-queue"] + [data-server-job="interrupted"] (1): "A operação foi interrompida por um reinício do Play.Tentar de novo" | 4 |
| 16 | expect | AC-BGR-21 | ok | css=[data-server-row="redis-queue"] + [data-server-job="interrupted"] [data-server-action="retry"] is visible | 3 |
| 17 | screenshot |  | ok | screenshot services-install-recovery-step-17-services-recovery-interrupted.png | 122 |
| 18 | click css=[data-server-row="redis-queue"] + [data-server-job="inte… |  | ok | click css=[data-server-row="redis-queue"] + [data-server-job="interrupted"] [data-server-action="retry"] | 39 |
| 19 | eval |  | ok | eval → ok | 9035 |
| 20 | eval | AC-BGR-21 | ok | eval → ok | 2 |
| 21 | wait css=[data-server-row="redis-queue"] + [data-server-job="succ… |  | ok | css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] is visible | 4 |
| 22 | expect css=[data-server-row="redis-queue"] + [data-server-job="succ… | AC-BGR-21 | ok | text of css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote redis-server da distribuiçãoInicializando redis-server@queue, escu… | 4 |
| 23 | screenshot |  | ok | screenshot services-install-recovery-step-23-services-recovery-retried.png | 92 |

## Network: 67 requests, 45 failed

