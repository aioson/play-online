# Browser walkthrough — qa-image-setup

- Verdict: **PASS** (27/27 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io:28443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-image-setup.json (sha256 313b267a030b)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-image-setup.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (3 file(s), 148 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-39 | PASS | 8, 9, 20 |  |
| AC-BGR-27 | PASS | 20 |  |
| AC-BGR-45 | PASS | 21, 22, 23 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io:28443/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: role=button[name=/^Instalar/] is not visible; text of css=main (1): "ServiçosServiços de plataforma que o painel opera nesta VPS.Servidores de bancoinstalados pelo pacote da distribuição, g…"; css=[data-catalog-slug="queue-probe"] button is visible; role=button[name=/^Instalar PostgreSQL/] is not visible; css=[data-redis-block] is visible; css=[data-redis-block] input[type=password] is visible; eval → off|url; css=[data-catalog-slug="queue-probe"] button is visible
- Visible result: hidden: role=button[name=/^Instalar/]; css=main contains "VPS"; visible: css=[data-catalog-slug="queue-probe"] button; hidden: role=button[name=/^Instalar PostgreSQL/]; visible: css=[data-redis-block]; visible: css=[data-redis-block] input[type=password]; visible: css=[data-catalog-slug="queue-probe"] button

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/login | 208 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 69 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 14 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 53 |
| 4 | wait |  | ok | waited 10000ms | 10009 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/services | 254 |
| 6 | wait |  | ok | waited 4000ms | 4014 |
| 7 | snapshot css=main |  | ok | aria snapshot: 57 lines | 509 |
| 8 | expect | AC-BGR-39 | ok | role=button[name=/^Instalar/] is not visible | 9 |
| 9 | expect css=main | AC-BGR-39 | ok | text of css=main (1): "ServiçosServiços de plataforma que o painel opera nesta VPS.Servidores de bancoinstalados pelo pacote da distribuição, g…" | 26 |
| 10 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/install | 166 |
| 11 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 70 |
| 12 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 51 |
| 13 | wait |  | ok | waited 3000ms | 3007 |
| 14 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 13 |
| 15 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 46 |
| 16 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 323 |
| 17 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 72 |
| 18 | wait |  | ok | waited 5000ms | 5009 |
| 19 | snapshot css=main |  | ok | aria snapshot: 25 lines | 15 |
| 20 | expect | AC-BGR-27, AC-BGR-39 | ok | role=button[name=/^Instalar PostgreSQL/] is not visible | 4 |
| 21 | expect | AC-BGR-45 | ok | css=[data-redis-block] is visible | 6 |
| 22 | expect | AC-BGR-45 | ok | css=[data-redis-block] input[type=password] is visible | 4 |
| 23 | eval | AC-BGR-45 | ok | eval → off\|url | 11 |
| 24 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 38 |
| 25 | wait |  | ok | waited 4000ms | 4013 |
| 26 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 3 |

## Network: 96 requests, 28 failed

