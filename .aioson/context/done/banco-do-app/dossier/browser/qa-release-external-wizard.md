# Browser walkthrough — qa-release-external-wizard

- Verdict: **PASS** (64/64 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io:28443/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/qa-release-external-wizard.json (sha256 3c70ab07f6c3)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/qa-release-external-wizard.json --url=https://play.127-0-0-1.sslip.io:28443 --slug=banco-do-app --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-05 | PASS | 6, 8, 9, 10, 58, 59, 62, 63 |  |
| AC-BDA-06 | PASS | 11, 12, 13, 14, 15, 17, 19, 20, 21, 24, 26, 27, 31, 35, 39, 40, 44, 45, 46, 48, 52, 55, 56 |  |
| AC-BDA-15 | PASS | 56, 60 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io:28443/install
- Trigger: click css=[data-catalog-slug="db-probe"] button
- Real boundary: POST https://play.127-0-0-1.sslip.io:28443/install/wizard → 200; POST https://play.127-0-0-1.sslip.io:28443/install/wizard → 200; POST https://play.127-0-0-1.sslip.io:28443/install/wizard → 200
- State change: eval → 0; eval → true|true; eval → password|off|false|2048|true; eval → text; eval → password; eval → true|true; eval → observing; eval → loading-shown; eval → true; eval → false; eval → true; eval → clean; eval → clean; "database":"ok" found 1×; "extdb" found 1×
- Visible result: page shows "Instalar db-probe"; visible: css=[data-step="database"][data-database-plan="external"]; css=[data-database-reason="no_privilege"] contains "Este Play não tem permissão para criar bancos no servidor. Informe um banco externo."; hidden: css=[data-database-summary="play_server"]; page shows "Formato: mysql://usuário:senha@host:porta/banco ou postgresql://usuário:senha@host:porta/banco."; css=[data-connection-result="invalid_format"] contains "Formato inválido. Use mysql://usuário:senha@host:porta/banco"; css=[data-connection-result="unreachable"] contains "O servidor de banco não respondeu nesse endereço."; css=[data-connection-result="forbidden_target"] contains "Esse endereço não pode ser usado"; css=[data-connection-result="engine_mismatch"] contains "Essa conexão é de outro motor. Este app usa MySQL."; css=[data-connection-result="auth_failed"] contains "O servidor recusou o usuário ou a senha."; css=[data-connection-result="ok"] contains "Conectado: MariaDB"; css=[data-connection-result="ok"] contains "em play-image-db"; visible: css=[data-step="auth-binding"]; page shows "conexão externa em play-image-db"; page shows "database":"ok"; page shows "extdb"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io:28443/install | 233 |
| 1 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 117 |
| 2 | expect |  | ok | "Instalar db-probe" found 1× | 116 |
| 3 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 16 |
| 4 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 45 |
| 5 | wait |  | ok | "DB_PROBE_TITLE" appeared | 203 |
| 6 | eval | AC-BDA-05 | ok | eval → 0 | 4 |
| 7 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 32 |
| 8 | expect | AC-BDA-05 | ok | css=[data-step="database"][data-database-plan="external"] is visible | 119 |
| 9 | expect css=[data-database-reason="no_privilege"] | AC-BDA-05 | ok | text of css=[data-database-reason="no_privilege"] (1): "Este Play não tem permissão para criar bancos no servidor. Informe um banco externo." | 26 |
| 10 | expect | AC-BDA-05 | ok | css=[data-database-summary="play_server"] is not visible | 2 |
| 11 | eval | AC-BDA-06 | ok | eval → true\|true | 1 |
| 12 | eval | AC-BDA-06 | ok | eval → password\|off\|false\|2048\|true | 3 |
| 13 | expect | AC-BDA-06 | ok | "Formato: mysql://usuário:senha@host:porta/banco ou postgresql://usuário:senha@host:porta/banco." found 1× | 2 |
| 14 | click css=[data-database-connection-field] button[aria-controls] | AC-BDA-06 | ok | click css=[data-database-connection-field] button[aria-controls] | 50 |
| 15 | eval | AC-BDA-06 | ok | eval → text | 1 |
| 16 | click css=[data-database-connection-field] button[aria-controls] |  | ok | click css=[data-database-connection-field] button[aria-controls] | 44 |
| 17 | eval | AC-BDA-06 | ok | eval → password | 2 |
| 18 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with "postgres:/sem-host" | 9 |
| 19 | click role=button[name="Testar conexão"] | AC-BDA-06 | ok | click role=button[name="Testar conexão"] | 44 |
| 20 | expect css=[data-connection-result="invalid_format"] | AC-BDA-06 | ok | text of css=[data-connection-result="invalid_format"] (1): "Formato inválido. Use mysql://usuário:senha@host:porta/banco ou postgresql://usuário:senha@host:porta/banco." | 3 |
| 21 | eval | AC-BDA-06 | ok | eval → true\|true | 1 |
| 22 | eval |  | ok | eval → observing | 1 |
| 23 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 10 |
| 24 | click role=button[name="Testar conexão"] | AC-BDA-06 | ok | click role=button[name="Testar conexão"] | 152 |
| 25 | wait css=[data-connection-result="unreachable"] |  | ok | css=[data-connection-result="unreachable"] is visible | 4 |
| 26 | expect css=[data-connection-result="unreachable"] | AC-BDA-06 | ok | text of css=[data-connection-result="unreachable"] (1): "O servidor de banco não respondeu nesse endereço." | 3 |
| 27 | eval | AC-BDA-06 | ok | eval → loading-shown | 1 |
| 28 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 7 |
| 29 | click role=button[name="Testar conexão"] |  | ok | click role=button[name="Testar conexão"] | 48 |
| 30 | wait css=[data-connection-result="forbidden_target"] |  | ok | css=[data-connection-result="forbidden_target"] is visible | 33 |
| 31 | expect css=[data-connection-result="forbidden_target"] | AC-BDA-06 | ok | text of css=[data-connection-result="forbidden_target"] (1): "Esse endereço não pode ser usado: é o banco do próprio Play ou um endereço reservado da rede." | 2 |
| 32 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 9 |
| 33 | click role=button[name="Testar conexão"] |  | ok | click role=button[name="Testar conexão"] | 38 |
| 34 | wait css=[data-connection-result="engine_mismatch"] |  | ok | css=[data-connection-result="engine_mismatch"] is visible | 28 |
| 35 | expect css=[data-connection-result="engine_mismatch"] | AC-BDA-06 | ok | text of css=[data-connection-result="engine_mismatch"] (1): "Essa conexão é de outro motor. Este app usa MySQL." | 3 |
| 36 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 8 |
| 37 | click role=button[name="Testar conexão"] |  | ok | click role=button[name="Testar conexão"] | 45 |
| 38 | wait css=[data-connection-result="auth_failed"] |  | ok | css=[data-connection-result="auth_failed"] is visible | 98 |
| 39 | expect css=[data-connection-result="auth_failed"] | AC-BDA-06 | ok | text of css=[data-connection-result="auth_failed"] (1): "O servidor recusou o usuário ou a senha." | 3 |
| 40 | eval | AC-BDA-06 | ok | eval → true | 1 |
| 41 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 7 |
| 42 | click role=button[name="Testar conexão"] |  | ok | click role=button[name="Testar conexão"] | 40 |
| 43 | wait css=[data-connection-result="ok"] |  | ok | css=[data-connection-result="ok"] is visible | 89 |
| 44 | expect css=[data-connection-result="ok"] | AC-BDA-06 | ok | text of css=[data-connection-result="ok"] (1): "Conectado: MariaDB 11.8 em play-image-db" | 4 |
| 45 | expect css=[data-connection-result="ok"] | AC-BDA-06 | ok | text of css=[data-connection-result="ok"] (1): "Conectado: MariaDB 11.8 em play-image-db" | 2 |
| 46 | eval | AC-BDA-06 | ok | eval → false | 0 |
| 47 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 8 |
| 48 | eval | AC-BDA-06 | ok | eval → true | 1 |
| 49 | fill css=[data-database-connection-field] input |  | ok | filled css=[data-database-connection-field] input with (masked) | 6 |
| 50 | click role=button[name="Testar conexão"] |  | ok | click role=button[name="Testar conexão"] | 39 |
| 51 | wait css=[data-connection-result="ok"] |  | ok | css=[data-connection-result="ok"] is visible | 96 |
| 52 | click role=button[name="Continuar"] | AC-BDA-06 | ok | click role=button[name="Continuar"] | 140 |
| 53 | expect |  | ok | css=[data-step="auth-binding"] is visible | 3 |
| 54 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 154 |
| 55 | expect | AC-BDA-06 | ok | "conexão externa em play-image-db" found 1× | 3 |
| 56 | eval | AC-BDA-06, AC-BDA-15 | ok | eval → clean | 2 |
| 57 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 36 |
| 58 | wait | AC-BDA-05 | ok | "Usando o banco externo extdb em play-image-db" appeared | 3402 |
| 59 | wait | AC-BDA-05 | ok | "App instalado" appeared | 1848 |
| 60 | eval | AC-BDA-15 | ok | eval → clean | 1 |
| 61 | goto |  | ok | navigated to https://db-probe.127-0-0-1.sslip.io:28443/api/health | 275 |
| 62 | expect | AC-BDA-05 | ok | "database":"ok" found 1× | 25 |
| 63 | expect | AC-BDA-05 | ok | "extdb" found 1× | 1 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 42 requests, 21 failed

