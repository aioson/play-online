# Browser walkthrough — wizard-redis-external

- Verdict: **PASS** (62/62 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/wizard-redis-external.json (sha256 d0e5d11e1166)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/wizard-redis-external.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-45 | PASS | 13, 14, 15, 16, 17, 20, 21, 22, 23, 27, 28, 34, 35, 37, 38, 42, 49, 51, 53, 57, 61 |  |
| AC-BGR-44 | PASS | 42, 43, 44 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-catalog-slug="queue-probe"] button is visible; css=[data-redis-summary="external"][data-redis-reason="helper_missing"] is visible; "Este VPS foi instalado antes dos servidores Redis: rode o install.sh de novo para o Play instalá-los" found 1×; "O Play entrega a URL nas quatro variáveis que o app espera, com o prefixo queue-probe:." found 1×; eval → password|off|url|512; "Informe a URL do Redis externo para continuar" found 1×; css=[data-redis-url-error] is visible; "A URL não está no formato redis://usuário:senha@host:porta." found 1×; css=[data-redis-url-field] input[aria-invalid="true"] is visible; css=[data-database-action="next"][disabled] is visible; css=[data-redis-url-error] is not visible; css=[data-database-action="next"][disabled] is not visible; css=[data-step="auth-binding"] is visible; "Redis externo em 127.0.0.1" found 1×; eval → true; eval → true; css=[data-app-redis-card][data-kind="external"] is visible; text of css=[data-app-redis-card] (1): "Redis do appexternoO usuário e o prefixo que o Play criou para este app nos servidores Redis.Prefixoqueue-probe:*Servido…"; css=[data-app-redis-action="workbench"] is not visible; eval → ok; eval → mascaradas; "redis":"ok" found 1×; eval → processado; text of css=[data-uninstall-redis="external"] (1): "O Redis externo em 127.0.0.1 não será tocado; o Play só deixa de entregar a URL."; eval → true
- Visible result: visible: css=[data-catalog-slug="queue-probe"] button; visible: css=[data-redis-summary="external"][data-redis-reason="helper_missing"]; page shows "Este VPS foi instalado antes dos servidores Redis: rode o install.sh de novo para o Play instalá-los"; page shows "O Play entrega a URL nas quatro variáveis que o app espera, com o prefixo queue-probe:."; page shows "Informe a URL do Redis externo para continuar"; visible: css=[data-redis-url-error]; page shows "A URL não está no formato redis://usuário:senha@host:porta."; visible: css=[data-redis-url-field] input[aria-invalid="true"]; visible: css=[data-database-action="next"][disabled]; hidden: css=[data-redis-url-error]; hidden: css=[data-database-action="next"][disabled]; visible: css=[data-step="auth-binding"]; page shows "Redis externo em 127.0.0.1"; visible: css=[data-app-redis-card][data-kind="external"]; css=[data-app-redis-card] contains "Redis externo em 127.0.0.1"; hidden: css=[data-app-redis-action="workbench"]; page shows "redis":"ok"; css=[data-uninstall-redis="external"] contains "O Redis externo em 127.0.0.1 não será tocado"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 148 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 54 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 11 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 57 |
| 4 | wait |  | ok | waited 8000ms | 8001 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 85 |
| 6 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 31 |
| 7 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 39 |
| 8 | wait |  | ok | waited 3000ms | 3011 |
| 9 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "queue-probe.127-0-0-1.sslip.io" | 9 |
| 10 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 44 |
| 11 | wait |  | ok | "QUEUE_PROBE_TITLE" appeared | 201 |
| 12 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 31 |
| 13 | expect | AC-BGR-45 | ok | css=[data-redis-summary="external"][data-redis-reason="helper_missing"] is visible | 110 |
| 14 | expect | AC-BGR-45 | ok | "Este VPS foi instalado antes dos servidores Redis: rode o install.sh de novo para o Play instalá-los" found 1× | 2 |
| 15 | expect | AC-BGR-45 | ok | "O Play entrega a URL nas quatro variáveis que o app espera, com o prefixo queue-probe:." found 1× | 2 |
| 16 | eval | AC-BGR-45 | ok | eval → password\|off\|url\|512 | 4 |
| 17 | expect | AC-BGR-45 | ok | "Informe a URL do Redis externo para continuar" found 1× | 1 |
| 18 | fill css=[data-redis-url-field] input |  | ok | filled css=[data-redis-url-field] input with (masked) | 8 |
| 19 | click css=[data-redis-block] h3 |  | ok | click css=[data-redis-block] h3 | 39 |
| 20 | expect | AC-BGR-45 | ok | css=[data-redis-url-error] is visible | 2 |
| 21 | expect | AC-BGR-45 | ok | "A URL não está no formato redis://usuário:senha@host:porta." found 1× | 2 |
| 22 | expect | AC-BGR-45 | ok | css=[data-redis-url-field] input[aria-invalid="true"] is visible | 2 |
| 23 | expect | AC-BGR-45 | ok | css=[data-database-action="next"][disabled] is visible | 2 |
| 24 | screenshot |  | ok | screenshot wizard-redis-external-step-24-wizard-redis-external-invalid.png | 120 |
| 25 | fill css=[data-redis-url-field] input |  | ok | filled css=[data-redis-url-field] input with (masked) | 11 |
| 26 | click css=[data-redis-block] h3 |  | ok | click css=[data-redis-block] h3 | 43 |
| 27 | expect | AC-BGR-45 | ok | css=[data-redis-url-error] is not visible | 1 |
| 28 | expect | AC-BGR-45 | ok | css=[data-database-action="next"][disabled] is not visible | 1 |
| 29 | screenshot |  | ok | screenshot wizard-redis-external-step-29-wizard-redis-external-valid.png | 101 |
| 30 | click css=[data-database-action="next"] |  | ok | click css=[data-database-action="next"] | 33 |
| 31 | expect |  | ok | css=[data-step="auth-binding"] is visible | 115 |
| 32 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 35 |
| 33 | wait |  | ok | waited 4000ms | 4012 |
| 34 | expect | AC-BGR-45 | ok | "Redis externo em 127.0.0.1" found 1× | 2 |
| 35 | eval | AC-BGR-45 | ok | eval → true | 1 |
| 36 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 16 |
| 37 | wait | AC-BGR-45 | ok | "Usando o Redis externo em 127.0.0.1, prefixo queue-probe:" appeared | 5930 |
| 38 | eval | AC-BGR-45 | ok | eval → true | 1 |
| 39 | wait |  | ok | waited 25000ms | 25012 |
| 40 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 118 |
| 41 | wait |  | ok | waited 2000ms | 2011 |
| 42 | expect | AC-BGR-44, AC-BGR-45 | ok | css=[data-app-redis-card][data-kind="external"] is visible | 22 |
| 43 | expect css=[data-app-redis-card] | AC-BGR-44 | ok | text of css=[data-app-redis-card] (1): "Redis do appexternoO usuário e o prefixo que o Play criou para este app nos servidores Redis.Prefixoqueue-probe:*Servido…" | 22 |
| 44 | expect | AC-BGR-44 | ok | css=[data-app-redis-action="workbench"] is not visible | 2 |
| 45 | eval |  | ok | eval → ok | 1 |
| 46 | screenshot |  | ok | screenshot wizard-redis-external-step-46-wizard-redis-external-card.png | 81 |
| 47 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe/env | 79 |
| 48 | wait |  | ok | waited 2000ms | 2007 |
| 49 | eval | AC-BGR-45 | ok | eval → mascaradas | 3 |
| 50 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/api/health | 31 |
| 51 | expect | AC-BGR-45 | ok | "redis":"ok" found 1× | 22 |
| 52 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/ | 24 |
| 53 | eval | AC-BGR-45 | ok | eval → processado | 14 |
| 54 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/queue-probe | 101 |
| 55 | wait |  | ok | waited 2000ms | 2006 |
| 56 | click css=[data-uninstall-open] |  | ok | click css=[data-uninstall-open] | 52 |
| 57 | expect css=[data-uninstall-redis="external"] | AC-BGR-45 | ok | text of css=[data-uninstall-redis="external"] (1): "O Redis externo em 127.0.0.1 não será tocado; o Play só deixa de entregar a URL." | 21 |
| 58 | fill css=[data-uninstall-dialog] input |  | ok | filled css=[data-uninstall-dialog] input with "queue-probe" | 6 |
| 59 | click css=[data-uninstall-confirm] |  | ok | click css=[data-uninstall-confirm] | 33 |
| 60 | wait |  | ok | "queue-probe desinstalado" appeared | 830 |
| 61 | eval | AC-BGR-45 | ok | eval → true | 1 |

## Network: 200 requests, 64 failed

