# Browser walkthrough — qa-refoundation

- Verdict: **PASS** (74/74 steps executed ok)
- Target: http://127.0.0.1:3003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/play-online-refoundation/qa-refoundation.json (sha256 5a521b8fa00d)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-refoundation/qa-refoundation.json --url=http://127.0.0.1:3003 --slug=play-online-refoundation`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-REFOUND-01 | PASS | 1, 3, 4, 5, 6, 7, 8, 9 |  |
| AC-REFOUND-02 | PASS | 11, 12, 13, 39, 43 |  |
| AC-REFOUND-03 | PASS | 16, 17, 18 |  |
| AC-REFOUND-04 | PASS | 19, 21, 22, 23, 25, 26, 27, 28, 29, 32 |  |
| AC-REFOUND-05 | PASS | 34, 35, 36, 37, 38 |  |
| AC-REFOUND-06 | PASS | 39, 41, 42, 44, 45, 46, 48, 49, 50, 51, 52, 53, 54, 55, 56, 59, 60, 62, 63, 64, 66, 68, 69, 70, 71, 73 |  |

## Production-path smoke (derived)

- Entry: http://localhost:3003/login
- Trigger: click role=link[name="Instalar do Catálogo"]>>first
- Real boundary: GET http://127.0.0.1:3003/install → 200; GET http://127.0.0.1:3003/repository → 200
- State change: eval → 0; url is http://127.0.0.1:3003/repository; "GitHub" found 3×; eval → Conectar domínio; eval → false; "IP público do VPS" found 1×; "Valide a propagação" found 2×; "example.com" found 1×; role=button[name="Ativar 2FA"] count = 1; eval → false; eval → 0; "Banco gerenciado" found 3×; "Sem porta pública" found 1×; "Atualizações do Catálogo" found 1×; "Credenciais do banco" found 1×; eval → loopback; "127.0.0.1:" found 1×; "Remover o banco" found 1×; true is disabled; "Banco removido" found 1×; "ainda não tem banco gerenciado" found 1×; role=button[name="Criar banco gerenciado"] count = 1; "Credenciais do banco" found 1×; eval → loopback; "127.0.0.1:" found 1×; "Banco removido" found 1×; "ainda não tem banco gerenciado" found 1×
- Visible result: role=link[name="Instalar do Catálogo"] >= 1; role=link[name="Conectar Repositório"] >= 1; page shows "Página não encontrada"; page shows "Página não encontrada"; url contains "/install"; page shows "Catálogo"; url contains "/repository"; page shows "GitHub"; page shows "IP público do VPS"; page shows "Valide a propagação"; page shows "example.com"; role=button[name="Ativar 2FA"] = 1; page shows "Banco gerenciado"; page shows "Sem porta pública"; page shows "Atualizações do Catálogo"; page shows "Credenciais do banco"; page shows "127.0.0.1:"; page shows "Remover o banco"; disabled: true; page shows "Banco removido"; page shows "ainda não tem banco gerenciado"; role=button[name="Criar banco gerenciado"] >= 1; page shows "Credenciais do banco"; page shows "127.0.0.1:"; page shows "Banco removido"; page shows "ainda não tem banco gerenciado"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:3003/dev-login | 183 |
| 1 | goto | AC-REFOUND-01 | ok | navigated to http://127.0.0.1:3003/apps | 125 |
| 2 | snapshot |  | ok | aria snapshot: 47 lines | 43 |
| 3 | expect role=link[name="Instalar do Catálogo"] | AC-REFOUND-01 | ok | role=link[name="Instalar do Catálogo"] count = 2 | 4 |
| 4 | expect role=link[name="Conectar Repositório"] | AC-REFOUND-01 | ok | role=link[name="Conectar Repositório"] count = 1 | 2 |
| 5 | eval | AC-REFOUND-01 | ok | eval → 0 | 3 |
| 6 | goto | AC-REFOUND-01 | ok | navigated to http://127.0.0.1:3003/projects | 60 |
| 7 | expect | AC-REFOUND-01 | ok | "Página não encontrada" found 1× | 16 |
| 8 | goto | AC-REFOUND-01 | ok | navigated to http://127.0.0.1:3003/projects/whatever | 38 |
| 9 | expect | AC-REFOUND-01 | ok | "Página não encontrada" found 1× | 13 |
| 10 | goto |  | ok | navigated to http://127.0.0.1:3003/apps | 58 |
| 11 | click role=link[name="Instalar do Catálogo"]>>first | AC-REFOUND-02 | ok | click role=link[name="Instalar do Catálogo"]>>first | 54 |
| 12 | expect | AC-REFOUND-02 | ok | url is http://127.0.0.1:3003/install | 218 |
| 13 | expect | AC-REFOUND-02 | ok | "Catálogo" found 3× | 3 |
| 14 | snapshot |  | ok | aria snapshot: 38 lines | 9 |
| 15 | goto |  | ok | navigated to http://127.0.0.1:3003/apps | 44 |
| 16 | click role=link[name="Conectar Repositório"]>>first | AC-REFOUND-03 | ok | click role=link[name="Conectar Repositório"]>>first | 55 |
| 17 | expect | AC-REFOUND-03 | ok | url is http://127.0.0.1:3003/repository | 107 |
| 18 | expect | AC-REFOUND-03 | ok | "GitHub" found 3× | 3 |
| 19 | goto | AC-REFOUND-04 | ok | navigated to http://127.0.0.1:3003/domains | 51 |
| 20 | snapshot |  | ok | aria snapshot: 41 lines (preview 40) | 28 |
| 21 | eval | AC-REFOUND-04 | ok | eval → Conectar domínio | 3 |
| 22 | eval | AC-REFOUND-04 | ok | eval → false | 1 |
| 23 | goto | AC-REFOUND-04 | ok | navigated to http://127.0.0.1:3003/domains/connect | 79 |
| 24 | snapshot |  | ok | aria snapshot: 71 lines | 28 |
| 25 | expect | AC-REFOUND-04 | ok | "IP público do VPS" found 1× | 2 |
| 26 | expect | AC-REFOUND-04 | ok | "Valide a propagação" found 2× | 2 |
| 27 | fill placeholder=203.0.113.10 | AC-REFOUND-04 | ok | filled placeholder=203.0.113.10 with "203.0.113.10" | 12 |
| 28 | fill placeholder=app.seudominio.com | AC-REFOUND-04 | ok | filled placeholder=app.seudominio.com with "example.com" | 7 |
| 29 | click role=button[name="Revalidar"] | AC-REFOUND-04 | ok | click role=button[name="Revalidar"] | 46 |
| 30 | wait |  | ok | waited 4000ms | 4016 |
| 31 | snapshot css=main |  | ok | aria snapshot: 42 lines | 7 |
| 32 | expect | AC-REFOUND-04 | ok | "example.com" found 1× | 2 |
| 33 | screenshot |  | ok | screenshot qa-refoundation-step-33-domain-guide-after-probe.png | 41 |
| 34 | goto | AC-REFOUND-05 | ok | navigated to http://127.0.0.1:3003/settings | 65 |
| 35 | expect role=button[name="Ativar 2FA"] | AC-REFOUND-05 | ok | role=button[name="Ativar 2FA"] count = 1 | 18 |
| 36 | eval | AC-REFOUND-05 | ok | eval → false | 2 |
| 37 | goto | AC-REFOUND-05 | ok | navigated to http://127.0.0.1:3003/login | 45 |
| 38 | eval | AC-REFOUND-05 | ok | eval → 0 | 4 |
| 39 | goto | AC-REFOUND-06, AC-REFOUND-02 | ok | navigated to http://127.0.0.1:3003/apps/qa-refound-app | 232 |
| 40 | snapshot |  | ok | aria snapshot: 69 lines | 25 |
| 41 | expect | AC-REFOUND-06 | ok | "Banco gerenciado" found 3× | 2 |
| 42 | expect | AC-REFOUND-06 | ok | "Sem porta pública" found 1× | 2 |
| 43 | expect | AC-REFOUND-02 | ok | "Atualizações do Catálogo" found 1× | 2 |
| 44 | click role=button[name="Criar banco gerenciado"] | AC-REFOUND-06 | ok | click role=button[name="Criar banco gerenciado"] | 53 |
| 45 | expect | AC-REFOUND-06 | ok | "Credenciais do banco" found 1× | 885 |
| 46 | eval | AC-REFOUND-06 | ok | eval → loopback | 3 |
| 47 | screenshot |  | ok | screenshot qa-refoundation-step-47-managed-db-credentials.png | 29 |
| 48 | reload | AC-REFOUND-06 | ok | reloaded | 186 |
| 49 | expect | AC-REFOUND-06 | ok | "127.0.0.1:" found 1× | 28 |
| 50 | click role=button[name="Remover"]>>first | AC-REFOUND-06 | ok | click role=button[name="Remover"]>>first | 37 |
| 51 | expect | AC-REFOUND-06 | ok | "Remover o banco" found 1× | 2 |
| 52 | fill css=div[role="dialog"] input[type="text"] | AC-REFOUND-06 | ok | filled css=div[role="dialog"] input[type="text"] with "DELETE errado" | 7 |
| 53 | expect role=button[name="Remover permanentemente"] | AC-REFOUND-06 | ok | true is disabled | 1 |
| 54 | fill css=div[role="dialog"] input[type="text"] | AC-REFOUND-06 | ok | filled css=div[role="dialog"] input[type="text"] with "DELETE qa-refound-app-db" | 6 |
| 55 | click role=button[name="Remover permanentemente"] | AC-REFOUND-06 | ok | click role=button[name="Remover permanentemente"] | 33 |
| 56 | expect | AC-REFOUND-06 | ok | "Banco removido" found 1× | 874 |
| 57 | reload |  | ok | reloaded | 191 |
| 58 | snapshot css=main |  | ok | aria snapshot: 37 lines | 29 |
| 59 | expect | AC-REFOUND-06 | ok | "ainda não tem banco gerenciado" found 1× | 3 |
| 60 | expect role=button[name="Criar banco gerenciado"] | AC-REFOUND-06 | ok | role=button[name="Criar banco gerenciado"] count = 1 | 3 |
| 61 | screenshot |  | ok | screenshot qa-refoundation-step-61-managed-db-after-remove.png | 32 |
| 62 | click role=button[name="Criar banco gerenciado"] | AC-REFOUND-06 | ok | click role=button[name="Criar banco gerenciado"] | 33 |
| 63 | expect | AC-REFOUND-06 | ok | "Credenciais do banco" found 1× | 879 |
| 64 | eval | AC-REFOUND-06 | ok | eval → loopback | 2 |
| 65 | reload |  | ok | reloaded | 170 |
| 66 | expect | AC-REFOUND-06 | ok | "127.0.0.1:" found 1× | 27 |
| 67 | screenshot |  | ok | screenshot qa-refoundation-step-67-managed-db-second-cycle.png | 40 |
| 68 | click role=button[name="Remover"]>>first | AC-REFOUND-06 | ok | click role=button[name="Remover"]>>first | 33 |
| 69 | fill css=div[role="dialog"] input[type="text"] | AC-REFOUND-06 | ok | filled css=div[role="dialog"] input[type="text"] with "DELETE qa-refound-app-db" | 7 |
| 70 | click role=button[name="Remover permanentemente"] | AC-REFOUND-06 | ok | click role=button[name="Remover permanentemente"] | 42 |
| 71 | expect | AC-REFOUND-06 | ok | "Banco removido" found 1× | 753 |
| 72 | reload |  | ok | reloaded | 193 |
| 73 | expect | AC-REFOUND-06 | ok | "ainda não tem banco gerenciado" found 1× | 21 |

## Console: 2 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)
- [error] Failed to load resource: the server responded with a status of 404 (Not Found)

## Network: 200 requests, 6 failed

## Warnings

- step 0: landed on a login wall (http://localhost:3003/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

