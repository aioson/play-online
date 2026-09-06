# Browser walkthrough — qa-services-restart-handoff

- Verdict: **PASS** (23/23 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/qa-services-restart-handoff.json (sha256 c230ab56f82f)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/qa-services-restart-handoff.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (4 file(s), 97 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-01 | PASS | 0, 1, 2, 3 |  |
| AC-ASE-02 | PASS | 4, 5, 6, 7, 8 |  |
| AC-ASE-03 | PASS | 9 |  |
| AC-ASE-08 | PASS | 16, 17, 19 |  |
| AC-ASE-09 | PASS | 21, 22 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click role=button[name="Reiniciar"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 303
- State change: eval → no-secret-in-storage; eval → no-readable-token
- Visible result: visible: role=heading[name="Serviços"]; role=navigation[name="Primary"] contains "Serviços"; visible: role=heading[name="Auth"]; page shows "Ativo"; page shows "1.0.0"; page shows "HTTPS"; page shows "mysql"; page shows "https://auth.127-0-0-1.sslip.io"; hidden: text=Sinais de atenção; page shows "Reiniciar o serviço Auth"; page shows "Logins e sessões dos apps publicados ficam indisponíveis"; hidden: text=Reiniciar o serviço Auth; page shows "Ativo"; url contains "auth.127-0-0-1.sslip.io/auth/apps"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-ASE-01 | ok | navigated to https://play.127-0-0-1.sslip.io/services | 261 |
| 1 | expect | AC-ASE-01 | ok | role=heading[name="Serviços"] is visible | 68 |
| 2 | expect role=navigation[name="Primary"] | AC-ASE-01 | ok | text of role=navigation[name="Primary"] (1): "AppsCatálogoRepositórioDomíniosServiçosConfiguraçõesLogs" | 43 |
| 3 | expect | AC-ASE-01 | ok | role=heading[name="Auth"] is visible | 10 |
| 4 | expect | AC-ASE-02 | ok | "Ativo" found 2× | 7 |
| 5 | expect | AC-ASE-02 | ok | "1.0.0" found 2× | 5 |
| 6 | expect | AC-ASE-02 | ok | "HTTPS" found 4× | 4 |
| 7 | expect | AC-ASE-02 | ok | "mysql" found 2× | 3 |
| 8 | expect | AC-ASE-02 | ok | "https://auth.127-0-0-1.sslip.io" found 2× | 3 |
| 9 | expect | AC-ASE-03 | ok | text=Sinais de atenção is not visible | 6 |
| 10 | click role=button[name="Reiniciar"] |  | ok | click role=button[name="Reiniciar"] | 61 |
| 11 | expect |  | ok | "Reiniciar o serviço Auth" found 1× | 8 |
| 12 | expect |  | ok | "Logins e sessões dos apps publicados ficam indisponíveis" found 1× | 4 |
| 13 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 35 |
| 14 | expect |  | ok | text=Reiniciar o serviço Auth is not visible | 4 |
| 15 | expect |  | ok | "Ativo" found 1× | 5 |
| 16 | click role=button[name="Abrir gerenciador"] | AC-ASE-08 | ok | click role=button[name="Abrir gerenciador"] | 266 |
| 17 | wait | AC-ASE-08 | ok | url is https://auth.127-0-0-1.sslip.io/auth/handoff/_UqnvWylTaULeP8UmAI3B9nwY9YMuIND5let2i6bqdk/apps | 0 |
| 18 | snapshot |  | ok | aria snapshot: 5 lines | 84 |
| 19 | expect | AC-ASE-08 | ok | url is https://auth.127-0-0-1.sslip.io/auth/apps | 0 |
| 20 | screenshot |  | ok | screenshot qa-services-restart-handoff-step-20-qa-handoff-manager.png | 118 |
| 21 | eval | AC-ASE-09 | ok | eval → no-secret-in-storage | 4 |
| 22 | eval | AC-ASE-09 | ok | eval → no-readable-token | 2 |

## Network: 29 requests, 6 failed

