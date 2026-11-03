# Browser walkthrough — services-legacy-vps

- Verdict: **PASS** (7/7 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/services-legacy-vps.json (sha256 23e50e2e706a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/services-legacy-vps.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 127 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-23 | PASS | 3, 4, 5 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: css=[data-server-section][data-install-form="legacy_vps"] is visible; text of css=[data-server-form-note="legacy_vps"] (1): "Este VPS foi instalado antes dos servidores de banco: rode o install.sh de novo para instalar servidores pelo painel. Na…"; eval → 0
- Visible result: visible: css=[data-server-section][data-install-form="legacy_vps"]; css=[data-server-form-note="legacy_vps"] contains "rode o install.sh de novo para instalar servidores pelo painel"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 758 |
| 1 | wait |  | ok | waited 1500ms | 1513 |
| 2 | wait css=[data-server-section] |  | ok | css=[data-server-section] is visible | 35 |
| 3 | expect | AC-BGR-23 | ok | css=[data-server-section][data-install-form="legacy_vps"] is visible | 4 |
| 4 | expect css=[data-server-form-note="legacy_vps"] | AC-BGR-23 | ok | text of css=[data-server-form-note="legacy_vps"] (1): "Este VPS foi instalado antes dos servidores de banco: rode o install.sh de novo para instalar servidores pelo painel. Na…" | 27 |
| 5 | eval | AC-BGR-23 | ok | eval → 0 | 1 |
| 6 | screenshot |  | ok | screenshot services-legacy-vps-step-06-services-legacy-vps.png | 93 |

## Network: 28 requests, 9 failed

