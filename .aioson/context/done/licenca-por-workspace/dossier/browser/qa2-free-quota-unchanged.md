# Browser walkthrough — qa2-free-quota-unchanged

- Verdict: **PASS** (8/8 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-free-quota-unchanged.json (sha256 7b44797b9cc5)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-free-quota-unchanged.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19230`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-13 | PASS | 3, 4, 5, 6 |  |
| AC-LPW-05 | PASS | 3 |  |
| AC-LPW-02 | PASS | 6 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/install; "0 de 1 app gratuito da sua conta em uso" found 1×; eval → false; eval → 3; text of css=[data-catalog-slug="paid-deck"] (1): "Paid Deckpaid-deck · v0.1.0-vps.1PagoVPS parcialApp PAID de simulação (play-online-cloud): só instala com assinatura ati…"
- Visible result: url contains "/install"; page shows "0 de 1 app gratuito da sua conta em uso"; css=[data-catalog-slug="paid-deck"] contains "Assinatura deste app ativa"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 194 |
| 1 | wait |  | ok | waited 3000ms | 3008 |
| 2 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install | 1 |
| 3 | expect | AC-CLOUD-13, AC-LPW-05 | ok | "0 de 1 app gratuito da sua conta em uso" found 1× | 32 |
| 4 | eval | AC-CLOUD-13 | ok | eval → false | 5 |
| 5 | eval | AC-CLOUD-13 | ok | eval → 3 | 2 |
| 6 | expect css=[data-catalog-slug="paid-deck"] | AC-CLOUD-13, AC-LPW-02 | ok | text of css=[data-catalog-slug="paid-deck"] (1): "Paid Deckpaid-deck · v0.1.0-vps.1PagoVPS parcialApp PAID de simulação (play-online-cloud): só instala com assinatura ati…" | 30 |
| 7 | screenshot |  | ok | screenshot qa2-free-quota-unchanged-step-07-qa2-quota-free-com-app-pago-instalado.png | 109 |

## Network: 22 requests, 5 failed

