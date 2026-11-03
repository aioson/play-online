# Browser walkthrough — qa2-entitlement-refusals

- Verdict: **PASS** (23/23 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-entitlement-refusals.json (sha256 c58641bd541e)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-entitlement-refusals.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19230`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-12 | PASS | 3, 4, 9, 10 |  |
| AC-LPW-13 | PASS | 16, 17 |  |
| AC-LPW-05 | PASS | 22 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: eval → paid_expired; text of css=[data-catalog-slug="paid-deck"] (1): "Paid Deckpaid-deck · v0.1.0-vps.1PagoVPS parcialApp PAID de simulação (play-online-cloud): só instala com assinatura ati…"; eval → false; eval → paid_missing; text of css=[data-catalog-slug="paid-deck"] (1): "Paid Deckpaid-deck · v0.1.0-vps.1PagoVPS parcialApp PAID de simulação (play-online-cloud): só instala com assinatura ati…"; eval → false; eval → invalid; eval → true; eval → false; eval → list; eval → false
- Visible result: css=[data-catalog-slug="paid-deck"] contains "Assinatura deste app vencida"; css=[data-catalog-slug="paid-deck"] contains "Requer assinatura deste app"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | eval |  | ok | eval → paid_expired | 27 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 212 |
| 2 | wait |  | ok | waited 3000ms | 3001 |
| 3 | expect css=[data-catalog-slug="paid-deck"] | AC-LPW-12 | ok | text of css=[data-catalog-slug="paid-deck"] (1): "Paid Deckpaid-deck · v0.1.0-vps.1PagoVPS parcialApp PAID de simulação (play-online-cloud): só instala com assinatura ati…" | 38 |
| 4 | eval | AC-LPW-12 | ok | eval → false | 2 |
| 5 | screenshot |  | ok | screenshot qa2-entitlement-refusals-step-05-qa2-direito-vencido.png | 113 |
| 6 | eval |  | ok | eval → paid_missing | 16 |
| 7 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 81 |
| 8 | wait |  | ok | waited 3000ms | 3005 |
| 9 | expect css=[data-catalog-slug="paid-deck"] | AC-LPW-12 | ok | text of css=[data-catalog-slug="paid-deck"] (1): "Paid Deckpaid-deck · v0.1.0-vps.1PagoVPS parcialApp PAID de simulação (play-online-cloud): só instala com assinatura ati…" | 29 |
| 10 | eval | AC-LPW-12 | ok | eval → false | 2 |
| 11 | screenshot |  | ok | screenshot qa2-entitlement-refusals-step-11-qa2-direito-ausente.png | 102 |
| 12 | eval |  | ok | eval → invalid | 10 |
| 13 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 77 |
| 14 | wait |  | ok | waited 3000ms | 3008 |
| 15 | snapshot |  | ok | aria snapshot: 41 lines | 45 |
| 16 | eval | AC-LPW-13 | ok | eval → true | 4 |
| 17 | eval | AC-LPW-13 | ok | eval → false | 2 |
| 18 | screenshot |  | ok | screenshot qa2-entitlement-refusals-step-18-qa2-resposta-malformada.png | 99 |
| 19 | eval |  | ok | eval → list | 12 |
| 20 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 98 |
| 21 | wait |  | ok | waited 3000ms | 3013 |
| 22 | eval | AC-LPW-05 | ok | eval → false | 4 |

## Network: 92 requests, 20 failed

