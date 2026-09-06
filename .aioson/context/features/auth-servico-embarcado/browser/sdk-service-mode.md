# Browser walkthrough — sdk-service-mode

- Verdict: **PASS** (23/23 steps executed ok)
- Target: http://127.0.0.1:3400/ (url, scope delivery)
- Browser: attached over CDP (Chrome/151.0.7922.34) Chrome/151.0.7922.34
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json (sha256 22c4164ec4c4)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/sdk-service-mode.json --url=http://127.0.0.1:3400 --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (3 file(s), 16 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-24 | PASS | 2, 3, 4, 5, 6, 7, 10, 12, 13, 14, 15, 18, 21 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:3400/
- Trigger: click role=link[name="Abrir a rota protegida"]
- Real boundary: POST /\/sso\/authenticate$/ → 200: answered 200; POST /\/api\/auth\/logout$/ → 200: answered 200
- State change: eval → service; eval → Sem sessão.; eval → status=409 erro=service_mode destino=servico; eval → hospedeiro=https://auth.127-0-0-1.sslip.io binding=preenchido volta=callback-do-app; eval → me=200 vinculo=presente cookie_visivel_ao_script=false; text of css=[data-testid="session-state"] (1): "Sessão ativa: operador.simulacao@flow-deck.test"
- Visible result: css=[data-testid="protected-user"] contains "operador.simulacao@flow-deck.test"; visible: role=alert; css=[data-testid="permission-state"] contains "negada"; css=[data-testid="session-state"] contains "Sessão ativa"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:3400/ | 1750 |
| 1 | snapshot |  | ok | aria snapshot: 10 lines | 78 |
| 2 | eval | AC-ASE-24 | ok | eval → service | 9 |
| 3 | eval | AC-ASE-24 | ok | eval → Sem sessão. | 3 |
| 4 | eval | AC-ASE-24 | ok | eval → status=409 erro=service_mode destino=servico | 1066 |
| 5 | click role=link[name="Abrir a rota protegida"] | AC-ASE-24 | ok | click role=link[name="Abrir a rota protegida"] | 367 |
| 6 | wait role=button[name="Entrar"] | AC-ASE-24 | ok | role=button[name="Entrar"] is visible | 36 |
| 7 | eval | AC-ASE-24 | ok | eval → hospedeiro=https://auth.127-0-0-1.sslip.io binding=preenchido volta=callback-do-app | 4 |
| 8 | fill label=Email[exact] |  | ok | filled label=Email[exact] with "operador.simulacao@flow-deck.test" | 21 |
| 9 | fill label=Senha[exact] |  | ok | filled label=Senha[exact] with (masked) | 16 |
| 10 | click role=button[name="Entrar"] | AC-ASE-24 | ok | click role=button[name="Entrar"] | 253 |
| 11 | wait |  | ok | url is http://127.0.0.1:3400/protected | 747 |
| 12 | expect css=[data-testid="protected-user"] | AC-ASE-24 | ok | text of css=[data-testid="protected-user"] (1): "Você entrou como operador.simulacao@flow-deck.test." | 29 |
| 13 | expect | AC-ASE-24 | ok | role=alert is visible | 30 |
| 14 | expect css=[data-testid="permission-state"] | AC-ASE-24 | ok | text of css=[data-testid="permission-state"] (1): "Permissão example.admin ausente: esta ação foi negada." | 4 |
| 15 | eval | AC-ASE-24 | ok | eval → me=200 vinculo=presente cookie_visivel_ao_script=false | 63 |
| 16 | screenshot |  | ok | screenshot sdk-service-mode-step-16-rota-protegida-pelo-servico.png | 236 |
| 17 | goto |  | ok | navigated to http://127.0.0.1:3400/ | 497 |
| 18 | expect css=[data-testid="session-state"] | AC-ASE-24 | ok | text of css=[data-testid="session-state"] (1): "Sessão ativa: operador.simulacao@flow-deck.test" | 46 |
| 19 | click role=button[name="Sair"] |  | ok | click role=button[name="Sair"] | 164 |
| 20 | goto |  | ok | navigated to http://127.0.0.1:3400/protected | 98 |
| 21 | wait role=button[name="Entrar"] | AC-ASE-24 | ok | role=button[name="Entrar"] is visible | 47 |
| 22 | screenshot |  | ok | screenshot sdk-service-mode-step-22-guarda-rearmado-apos-sair.png | 100 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 409 (Conflict)

## Warnings

- step 20: landed on a login wall (https://auth.127-0-0-1.sslip.io/sso/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

