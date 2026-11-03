# Browser walkthrough — qa-wizard-install-postgres

- Verdict: **PASS** (31/31 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-wizard-install-postgres.json (sha256 190ac136d2b8)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-wizard-install-postgres.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 3 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-30 | PASS | 7, 17, 23, 24, 30 |  |
| AC-BGR-26 | PASS | 9, 10, 12, 15, 22, 23, 28, 29 |  |
| AC-BGR-21 | PASS | 12, 13, 14 |  |
| AC-BGR-44 | PASS | 30 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install
- Trigger: click css=[data-catalog-slug="queue-probe"] button
- Real boundary: (no boundary step proven)
- State change: eval → 0; text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #20AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…"; text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #20AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…"; text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #20AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…"
- Visible result: visible: css=[data-catalog-slug="queue-probe"] button; disabled: css=[data-database-action="next"]; visible: css=[data-redis-block][data-redis-plan="managed"]; visible: css=[data-step="auth-binding"]; page shows "novo, no PostgreSQL deste Play (aioson_app_queue_probe)"; css=main contains "PostgreSQL deste Play"; css=main contains "1 aplicada · nenhuma pendente"; css=main contains "queue-probe (ACL, só o prefixo)"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 236 |
| 1 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 58 |
| 2 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 81 |
| 3 | wait |  | ok | waited 3000ms | 3005 |
| 4 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 16 |
| 5 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 42 |
| 6 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 214 |
| 7 | eval | AC-BGR-30 | ok | eval → 0 | 6 |
| 8 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 42 |
| 9 | wait | AC-BGR-26 | ok | "Este app usa PostgreSQL, e o PostgreSQL ainda não está instalado neste Play" appeared | 93 |
| 10 | expect | AC-BGR-26 | ok | css=[data-database-action="next"] is disabled | 4 |
| 11 | snapshot css=main |  | ok | aria snapshot: 30 lines | 17 |
| 12 | click css=[data-database-action="install-server"] | AC-BGR-26, AC-BGR-21 | ok | click css=[data-database-action="install-server"] | 39 |
| 13 | wait | AC-BGR-21 | ok | "Pedido ao auxiliar de instalação" appeared | 96 |
| 14 | wait | AC-BGR-21 | ok | "/PostgreSQL 14\.[0-9]+ instalado e no ar/" appeared | 15166 |
| 15 | wait | AC-BGR-26 | ok | "Um banco novo será criado no PostgreSQL deste Play" appeared | 5 |
| 16 | snapshot css=main |  | ok | aria snapshot: 33 lines | 12 |
| 17 | expect | AC-BGR-30 | ok | css=[data-redis-block][data-redis-plan="managed"] is visible | 5 |
| 18 | click css=[data-database-action="next"] |  | ok | click css=[data-database-action="next"] | 49 |
| 19 | expect |  | ok | css=[data-step="auth-binding"] is visible | 110 |
| 20 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 37 |
| 21 | wait |  | ok | "Instalar agora" appeared | 199 |
| 22 | expect | AC-BGR-26 | ok | "novo, no PostgreSQL deste Play (aioson_app_queue_probe)" found 1× | 4 |
| 23 | click role=button[name="Instalar agora"] | AC-BGR-26, AC-BGR-30 | ok | click role=button[name="Instalar agora"] | 46 |
| 24 | wait | AC-BGR-30 | ok | "Usuário Redis queue-probe criado" appeared | 11091 |
| 25 | wait |  | ok | waited 30000ms | 30004 |
| 26 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 193 |
| 27 | wait |  | ok | "Banco do app" appeared | 60 |
| 28 | expect css=main | AC-BGR-26 | ok | text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #20AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…" | 33 |
| 29 | expect css=main | AC-BGR-26 | ok | text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #20AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…" | 6 |
| 30 | expect css=main | AC-BGR-30, AC-BGR-44 | ok | text of css=main (1): "Appsqueue-probev0.2.1 · status runningid #20AçõesIniciarPararReiniciarLogsEditar .envTrabalho de fundoAgendasFilasWorker…" | 4 |

## Network: 91 requests, 28 failed

