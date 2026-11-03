# Browser walkthrough — workspace-coadmin-and-entitlement

- Verdict: **PASS** (79/79 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/workspace-coadmin-and-entitlement.json (sha256 dbbbd5335faf)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/workspace-coadmin-and-entitlement.json --url=https://play.127-0-0-1.sslip.io --slug=licenca-por-workspace --cdp=http://127.0.0.1:19222`
- Artifacts: the folder holds this run only (12 file(s), 453 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-09 | PASS | 7, 8, 10, 12 |  |
| AC-LPW-10 | PASS | 15, 16, 27, 31 |  |
| AC-LPW-11 | PASS | 17, 18 |  |
| AC-LPW-14 | PASS | 20, 21, 22 |  |
| AC-LPW-01 | PASS | 40 |  |
| AC-LPW-02 | PASS | 41, 43, 44, 48, 58, 65 |  |
| AC-LPW-15 | PASS | 68, 72, 73, 75, 77 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/firstrun
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/firstrun/workspace → 303
- State change: eval → list; "Workspace vinculado" found 1×; "admin@simulacao.test" found 1×; "Hostname do VPS" found 1×; eval → false; "Sessões do painel" found 2×; "Esta sessão" found 2×; css=[data-session-user="dono@simulacao.test"] is visible; url is https://play.127-0-0-1.sslip.io/login; url is https://play.127-0-0-1.sslip.io/login/ownership-rejection; url is https://play.127-0-0-1.sslip.io/apps; eval → active; "Paid Deck" found 1×; css=[data-catalog-slug="paid-deck"] button is visible; "Instalar paid-deck" found 1×; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "paid-deck" found 4×; eval → expired; css=[data-entitlement="subscription_expired"] is visible; "paid-deck" found 4×
- Visible result: url contains "/firstrun"; url contains "/firstrun/workspace"; page shows "Workspace local"; url contains "/apps"; page shows "Workspace vinculado"; page shows "admin@simulacao.test"; page shows "Hostname do VPS"; page shows "Sessões do painel"; page shows "Esta sessão"; visible: css=[data-session-user="dono@simulacao.test"]; url contains "/login"; url contains "/login/ownership-rejection"; url contains "/apps"; page shows "Paid Deck"; visible: css=[data-catalog-slug="paid-deck"] button; page shows "Instalar paid-deck"; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "paid-deck"; visible: css=[data-entitlement="subscription_expired"]; page shows "paid-deck"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | eval |  | ok | eval → list | 27 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 307 |
| 2 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/firstrun | 1 |
| 3 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 58 |
| 4 | fill label=Password |  | ok | filled label=Password with (masked) | 21 |
| 5 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 71 |
| 6 | wait |  | ok | waited 8000ms | 8004 |
| 7 | expect | AC-LPW-09 | ok | url is https://play.127-0-0-1.sslip.io/firstrun/workspace | 0 |
| 8 | expect | AC-LPW-09 | ok | "Workspace local" found 1× | 3 |
| 9 | click text=Workspace local |  | ok | click text=Workspace local | 26 |
| 10 | click role=button[name="Vincular e continuar"] | AC-LPW-09 | ok | click role=button[name="Vincular e continuar"] | 141 |
| 11 | wait |  | ok | waited 5000ms | 5004 |
| 12 | expect | AC-LPW-09 | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 13 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 173 |
| 14 | wait |  | ok | waited 3000ms | 3003 |
| 15 | expect | AC-LPW-10 | ok | "Workspace vinculado" found 1× | 30 |
| 16 | expect | AC-LPW-10 | ok | "admin@simulacao.test" found 1× | 5 |
| 17 | expect | AC-LPW-11 | ok | "Hostname do VPS" found 1× | 4 |
| 18 | eval | AC-LPW-11 | ok | eval → false | 4 |
| 19 | screenshot |  | ok | screenshot workspace-coadmin-and-entitlement-step-19-settings-workspace-e-hostname.png | 101 |
| 20 | expect | AC-LPW-14 | ok | "Sessões do painel" found 2× | 5 |
| 21 | expect | AC-LPW-14 | ok | "Esta sessão" found 2× | 3 |
| 22 | expect | AC-LPW-14 | ok | css=[data-session-user="dono@simulacao.test"] is visible | 5 |
| 23 | screenshot |  | ok | screenshot workspace-coadmin-and-entitlement-step-23-settings-sessoes.png | 94 |
| 24 | click role=button[name="Sair"] |  | ok | click role=button[name="Sair"] | 40 |
| 25 | wait |  | ok | waited 4000ms | 4012 |
| 26 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |
| 27 | fill role=textbox[name="Email"] | AC-LPW-10 | ok | filled role=textbox[name="Email"] with "estranho@simulacao.test" | 9 |
| 28 | fill label=Password |  | ok | filled label=Password with (masked) | 12 |
| 29 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 37 |
| 30 | wait |  | ok | waited 6000ms | 6013 |
| 31 | expect | AC-LPW-10 | ok | url is https://play.127-0-0-1.sslip.io/login/ownership-rejection | 0 |
| 32 | screenshot |  | ok | screenshot workspace-coadmin-and-entitlement-step-32-recusa-estranho.png | 69 |
| 33 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 86 |
| 34 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 35 |
| 35 | fill label=Password |  | ok | filled label=Password with (masked) | 11 |
| 36 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 44 |
| 37 | wait |  | ok | waited 8000ms | 8005 |
| 38 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 39 | goto |  | ok | navigated to http://localhost:15080/ | 58 |
| 40 | eval | AC-LPW-01 | ok | eval → active | 70 |
| 41 | goto | AC-LPW-02 | ok | navigated to https://play.127-0-0-1.sslip.io/install | 219 |
| 42 | wait |  | ok | waited 3000ms | 3000 |
| 43 | expect | AC-LPW-02 | ok | "Paid Deck" found 1× | 27 |
| 44 | expect | AC-LPW-02 | ok | css=[data-catalog-slug="paid-deck"] button is visible | 3 |
| 45 | screenshot |  | ok | screenshot workspace-coadmin-and-entitlement-step-45-catalogo-direito-do-workspace.png | 117 |
| 46 | click css=[data-catalog-slug="paid-deck"] button |  | ok | click css=[data-catalog-slug="paid-deck"] button | 53 |
| 47 | wait |  | ok | waited 4000ms | 4002 |
| 48 | expect | AC-LPW-02 | ok | "Instalar paid-deck" found 1× | 3 |
| 49 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "paid-deck.127-0-0-1.sslip.io" | 16 |
| 50 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 53 |
| 51 | wait |  | ok | waited 15000ms | 15012 |
| 52 | snapshot |  | ok | aria snapshot: 55 lines | 14 |
| 53 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 19 |
| 54 | wait |  | ok | waited 3000ms | 3014 |
| 55 | expect |  | ok | css=[data-step="auth-binding"] is visible | 3 |
| 56 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 21 |
| 57 | wait |  | ok | waited 8000ms | 8008 |
| 58 | expect | AC-LPW-02 | ok | "Revisão" found 2× | 3 |
| 59 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 45 |
| 60 | wait |  | ok | waited 45000ms | 45003 |
| 61 | snapshot |  | ok | aria snapshot: 55 lines | 9 |
| 62 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/paid-deck | 119 |
| 63 | wait |  | ok | waited 3000ms | 3012 |
| 64 | snapshot |  | ok | aria snapshot: 79 lines (preview 60) | 39 |
| 65 | expect | AC-LPW-02 | ok | "paid-deck" found 4× | 4 |
| 66 | screenshot |  | ok | screenshot workspace-coadmin-and-entitlement-step-66-app-do-workspace-instalado.png | 94 |
| 67 | goto |  | ok | navigated to http://localhost:15080/ | 97 |
| 68 | eval | AC-LPW-15 | ok | eval → expired | 37 |
| 69 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/paid-deck | 227 |
| 70 | wait |  | ok | waited 4000ms | 3999 |
| 71 | snapshot |  | ok | aria snapshot: 78 lines (preview 60) | 37 |
| 72 | expect | AC-LPW-15 | ok | css=[data-entitlement="subscription_expired"] is visible | 4 |
| 73 | expect | AC-LPW-15 | ok | "paid-deck" found 4× | 2 |
| 74 | screenshot |  | ok | screenshot workspace-coadmin-and-entitlement-step-74-direito-revogado-app-no-ar.png | 93 |
| 75 | goto | AC-LPW-15 | ok | navigated to https://paid-deck.127-0-0-1.sslip.io/ | 283 |
| 76 | wait |  | ok | waited 2000ms | 2007 |
| 77 | snapshot | AC-LPW-15 | ok | aria snapshot: 11 lines | 31 |
| 78 | screenshot |  | ok | screenshot workspace-coadmin-and-entitlement-step-78-app-no-ar-sem-direito.png | 65 |

## Console: 2 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()
- [error] Failed to load resource: the server responded with a status of 404 (Not Found)

## Network: 195 requests, 54 failed

