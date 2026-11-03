# Browser walkthrough — correction-restore-queue-probe

- Verdict: **PASS** (22/22 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/correction-restore-queue-probe.json (sha256 280fd1bcbe2e)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/correction-restore-queue-probe.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-26 | PASS | 8 |  |
| AC-BGR-30 | PASS | 9 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install
- Trigger: click css=[data-catalog-slug="queue-probe"] button
- Real boundary: (no boundary step proven)
- State change: css=[data-app-database-card][data-kind="installed_server"] is visible; css=[data-app-redis-card][data-kind="managed"] is visible
- Visible result: visible: css=[data-catalog-slug="queue-probe"] button; visible: css=[data-step="database"][data-database-plan="managed_server"]; visible: css=[data-redis-block][data-redis-plan="managed"]; visible: css=[data-step="auth-binding"]; page shows "Revisão"; visible: css=[data-app-database-card][data-kind="installed_server"]; visible: css=[data-app-redis-card][data-kind="managed"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 224 |
| 1 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 64 |
| 2 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 72 |
| 3 | wait |  | ok | waited 3000ms | 3013 |
| 4 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 13 |
| 5 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 50 |
| 6 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 207 |
| 7 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 41 |
| 8 | expect | AC-BGR-26 | ok | css=[data-step="database"][data-database-plan="managed_server"] is visible | 114 |
| 9 | expect | AC-BGR-30 | ok | css=[data-redis-block][data-redis-plan="managed"] is visible | 2 |
| 10 | click css=[data-database-action="next"] |  | ok | click css=[data-database-action="next"] | 35 |
| 11 | expect |  | ok | css=[data-step="auth-binding"] is visible | 119 |
| 12 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 47 |
| 13 | wait |  | ok | waited 4000ms | 4006 |
| 14 | expect |  | ok | "Revisão" found 2× | 3 |
| 15 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 26 |
| 16 | wait |  | ok | "migration(s) aplicada(s)" appeared | 8553 |
| 17 | wait |  | ok | waited 30000ms | 30001 |
| 18 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 184 |
| 19 | wait |  | ok | waited 2000ms | 2009 |
| 20 | expect |  | ok | css=[data-app-database-card][data-kind="installed_server"] is visible | 28 |
| 21 | expect |  | ok | css=[data-app-redis-card][data-kind="managed"] is visible | 5 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 93 requests, 28 failed

