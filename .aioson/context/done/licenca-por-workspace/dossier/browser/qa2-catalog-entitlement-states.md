# Browser walkthrough — qa2-catalog-entitlement-states

- Verdict: **PASS** (15/15 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-catalog-entitlement-states.json (sha256 11dbd24b1dde)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-catalog-entitlement-states.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19230`
- Artifacts: the folder holds this run only (4 file(s), 144 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-02 | PASS | 4, 8 |  |
| AC-LPW-12 | PASS | 5, 6 |  |
| AC-LPW-05 | PASS | 7 |  |
| AC-LPW-15 | PASS | 10, 12, 13 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/install; text of css=[data-catalog-slug="paid-deck"] (1): "Paid Deckpaid-deck · v0.1.0-vps.1PagoVPS parcialApp PAID de simulação (play-online-cloud): só instala com assinatura ati…"; eval → false; eval → false; eval → false; css=[data-catalog-slug="paid-deck"] button is visible; "paid-deck.127-0-0-1.sslip.io" found 1×; "Online" found 2×
- Visible result: url contains "/install"; css=[data-catalog-slug="paid-deck"] contains "Assinatura deste app ativa"; visible: css=[data-catalog-slug="paid-deck"] button; page shows "paid-deck.127-0-0-1.sslip.io"; page shows "Online"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 204 |
| 1 | wait |  | ok | waited 3000ms | 3010 |
| 2 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install | 0 |
| 3 | snapshot |  | ok | aria snapshot: 64 lines | 56 |
| 4 | expect css=[data-catalog-slug="paid-deck"] | AC-LPW-02 | ok | text of css=[data-catalog-slug="paid-deck"] (1): "Paid Deckpaid-deck · v0.1.0-vps.1PagoVPS parcialApp PAID de simulação (play-online-cloud): só instala com assinatura ati…" | 31 |
| 5 | eval | AC-LPW-12 | ok | eval → false | 3 |
| 6 | eval | AC-LPW-12 | ok | eval → false | 2 |
| 7 | eval | AC-LPW-05 | ok | eval → false | 1 |
| 8 | expect | AC-LPW-02 | ok | css=[data-catalog-slug="paid-deck"] button is visible | 6 |
| 9 | screenshot |  | ok | screenshot qa2-catalog-entitlement-states-step-09-qa2-catalogo-direito-ativo-pelo-workspace.png | 113 |
| 10 | goto | AC-LPW-15 | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 101 |
| 11 | wait |  | ok | waited 2500ms | 2513 |
| 12 | expect | AC-LPW-15 | ok | "paid-deck.127-0-0-1.sslip.io" found 1× | 26 |
| 13 | expect | AC-LPW-15 | ok | "Online" found 2× | 2 |
| 14 | screenshot |  | ok | screenshot qa2-catalog-entitlement-states-step-14-qa2-paid-deck-no-ar.png | 77 |

## Network: 45 requests, 10 failed

