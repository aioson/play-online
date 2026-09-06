# Browser walkthrough — clean-install-setup

- Verdict: **PASS** (25/25 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json (sha256 73d2c5809252)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/clean-install-setup.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado`
- Artifacts: the folder holds this run only (2 file(s), 4 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-05 | PASS | 6, 7, 9, 10, 11 |  |
| AC-ASE-06 | PASS | 12, 17, 18, 19, 20, 21, 22, 23 |  |
| AC-ASE-28 | PASS | 13, 14, 15 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=button[name="Abrir gerenciador"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 303
- State change: eval → awaiting_setup; eval → status=200 has_owner=false managed_by=play; eval → 401:setup_pending; eval → ok=false status=true; eval → nenhum; eval → #E8BA52; eval → foco=true contorno=2px solid; eval → true; eval → has_owner=true setup_available=false; eval → sessao_visivel=false storage=0; eval → status=200 kind=aioson_owner transport=session
- Visible result: url contains "/apps"; visible: role=heading[name="Serviços"]; [data-service="auth"] [data-state="awaiting_setup"] >= 1; [data-service="auth"] contains "Aguardando setup"; enabled: role=button[name="Abrir gerenciador"]; url contains "/auth\.127-0-0-1\.sslip\.io\/auth\/apps$/"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 223 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 2 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 139 |
| 3 | snapshot |  | ok | aria snapshot: 44 lines | 49 |
| 4 | expect |  | ok | role=heading[name="Serviços"] is visible | 4 |
| 5 | expect [data-service="auth"] [data-state="awaiting_setup"] |  | ok | [data-service="auth"] [data-state="awaiting_setup"] count = 1 | 117 |
| 6 | eval | AC-ASE-05 | ok | eval → awaiting_setup | 3 |
| 7 | expect [data-service="auth"] | AC-ASE-05 | ok | text of [data-service="auth"] (1): "AuthAguardando setupServiço de identidade embarcado — contas, sessões e vínculos dos apps publicados.Versão1.0.0Domínioh…" | 21 |
| 8 | goto |  | ok | navigated to https://auth.127-0-0-1.sslip.io/setup | 277 |
| 9 | eval | AC-ASE-05 | ok | eval → status=200 has_owner=false managed_by=play | 44 |
| 10 | eval | AC-ASE-05 | ok | eval → 401:setup_pending | 9 |
| 11 | eval | AC-ASE-05 | ok | eval → ok=false status=true | 13 |
| 12 | eval | AC-ASE-06 | ok | eval → nenhum | 1 |
| 13 | eval | AC-ASE-28 | ok | eval → #E8BA52 | 2 |
| 14 | eval | AC-ASE-28 | ok | eval → foco=true contorno=2px solid | 5 |
| 15 | eval | AC-ASE-28 | ok | eval → true | 2 |
| 16 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 143 |
| 17 | expect | AC-ASE-06 | ok | role=button[name="Abrir gerenciador"] is enabled | 152 |
| 18 | click role=button[name="Abrir gerenciador"] | AC-ASE-06 | ok | click role=button[name="Abrir gerenciador"] | 135 |
| 19 | wait | AC-ASE-06 | ok | "Apps conectados" appeared | 85 |
| 20 | expect | AC-ASE-06 | ok | url is https://auth.127-0-0-1.sslip.io/auth/apps | 0 |
| 21 | eval | AC-ASE-06 | ok | eval → has_owner=true setup_available=false | 9 |
| 22 | eval | AC-ASE-06 | ok | eval → sessao_visivel=false storage=0 | 1 |
| 23 | eval | AC-ASE-06 | ok | eval → status=200 kind=aioson_owner transport=session | 9 |
| 24 | screenshot |  | ok | screenshot clean-install-setup-step-24-handoff-abriu-o-gerenciador.png | 75 |

## Console: 2 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()

## Network: 84 requests, 7 failed

