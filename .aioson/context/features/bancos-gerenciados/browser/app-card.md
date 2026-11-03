# Browser walkthrough — app-card

- Verdict: **PASS** (24/24 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/app-card.json (sha256 f07b49645612)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/app-card.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (3 file(s), 155 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-19 | PASS | 6, 7, 8, 11, 14, 16, 17, 18 |  |
| AC-BGR-18 | PASS | 20, 21 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"; text of css=[data-app-database-pending="1"] (1): "Pendente:20261013000000_bench_extra"; css=[data-app-database-action="workbench"] is visible; text of css=[data-app-database-dialog="apply"] (1): "Aplicar migrations em db-probe?As migrations alteram o banco do app e não são desfeitas automaticamente. O app reinicia …"; text of css=[data-app-database-outcome="success"] (1): "1 migration aplicada"; text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…"; text of css=[data-app-database-none-pending] (1): "Nenhuma migration pendente"; css=[data-app-database-action="apply"] is disabled; text of css=[data-app-database-outcome="success"] (1): "Dump gerado: aioson_app_db_probe-20261013-053440Z.sql.gz. O download começa agora; o arquivo fica 7 dias no Play."; eval → true; url is https://play.127-0-0-1.sslip.io/apps/db-probe
- Visible result: css=[data-app-database-card] contains "1 pendente"; css=[data-app-database-pending="1"] contains "20261013000000_bench_extra"; visible: css=[data-app-database-action="workbench"]; css=[data-app-database-dialog="apply"] contains "20261013000000_bench_extra"; css=[data-app-database-outcome="success"] contains "1 migration aplicada"; css=[data-app-database-card] contains "nenhuma pendente"; css=[data-app-database-none-pending] contains "Nenhuma migration pendente"; disabled: css=[data-app-database-action="apply"]; css=[data-app-database-outcome="success"] contains "Dump gerado: aioson_app_db_probe-"; url contains "/apps/db-probe"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 310 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 86 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 19 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 83 |
| 4 | wait |  | ok | waited 8000ms | 8009 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 529 |
| 6 | expect css=[data-app-database-card] | AC-BGR-19 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 82 |
| 7 | expect css=[data-app-database-pending="1"] | AC-BGR-19 | ok | text of css=[data-app-database-pending="1"] (1): "Pendente:20261013000000_bench_extra" | 12 |
| 8 | expect | AC-BGR-19 | ok | css=[data-app-database-action="workbench"] is visible | 67 |
| 9 | screenshot |  | ok | screenshot app-card-step-09-card-pending.png | 179 |
| 10 | click css=[data-app-database-action="apply"] |  | ok | click css=[data-app-database-action="apply"] | 136 |
| 11 | expect css=[data-app-database-dialog="apply"] | AC-BGR-19 | ok | text of css=[data-app-database-dialog="apply"] (1): "Aplicar migrations em db-probe?As migrations alteram o banco do app e não são desfeitas automaticamente. O app reinicia …" | 8 |
| 12 | wait |  | ok | waited 800ms | 812 |
| 13 | click css=[data-app-database-confirm="apply"] |  | ok | click css=[data-app-database-confirm="apply"] | 66 |
| 14 | expect css=[data-app-database-outcome="success"] | AC-BGR-19 | ok | text of css=[data-app-database-outcome="success"] (1): "1 migration aplicada" | 5011 |
| 15 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 275 |
| 16 | expect css=[data-app-database-card] | AC-BGR-19 | ok | text of css=[data-app-database-card] (1): "Banco do appO banco de dados deste app: onde ele fica e as migrations dele. A senha fica só no .env do app.Bancoaioson_a…" | 62 |
| 17 | expect css=[data-app-database-none-pending] | AC-BGR-19 | ok | text of css=[data-app-database-none-pending] (1): "Nenhuma migration pendente" | 19 |
| 18 | expect | AC-BGR-19 | ok | css=[data-app-database-action="apply"] is disabled | 88 |
| 19 | click css=[data-app-database-action="dump"] |  | ok | click css=[data-app-database-action="dump"] | 75 |
| 20 | expect css=[data-app-database-outcome="success"] | AC-BGR-18 | ok | text of css=[data-app-database-outcome="success"] (1): "Dump gerado: aioson_app_db_probe-20261013-053440Z.sql.gz. O download começa agora; o arquivo fica 7 dias no Play." | 483 |
| 21 | eval | AC-BGR-18 | ok | eval → true | 6 |
| 22 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps/db-probe | 0 |
| 23 | screenshot |  | ok | screenshot app-card-step-23-card-dumped.png | 127 |

## Network: 117 requests, 45 failed

