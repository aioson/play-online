# Browser walkthrough — qa-catalog-states

- Verdict: **PASS** (43/43 steps executed ok)
- Target: http://127.0.0.1:3003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/play-online-refoundation/catalog-states.json (sha256 2cdd00551c0b)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-refoundation/catalog-states.json --url=http://127.0.0.1:3003 --slug=play-online-refoundation`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-REFOUND-09 | PASS | 5, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 22, 23, 24, 25, 26, 27, 28, 30, 31, 32, 33, 34, 35, 37, 38, 39, 40, 41 |  |

## Production-path smoke (derived)

- Entry: http://localhost:3003/login
- Trigger: (none)
- Real boundary: GET /install -> 200: answered 200; GET /install -> 200: answered 200; GET /install -> 200: answered 200; GET /install -> 200: answered 200; GET /install -> 200: answered 200
- State change: url is http://127.0.0.1:3003/apps; role=link[name="Instalar do Catálogo"]>>first is visible; eval → 204; "RG Harness App" found 1×; "VPS parcial" found 1×; "publicada v2.0.0" found 1×; role=button[name="Atualizar"] is visible; eval → 204; "Sua identidade não foi aceita" found 1×; role=link[name="Entrar novamente"] is visible; text=Nenhum app publicado para VPS ainda is not visible; text=Catálogo indisponível is not visible; "Não foi possível consultar a versão publicada" found 1×; role=button[name="Atualizar"] is not visible; eval → 204; "Sua assinatura não dá acesso ao Catálogo" found 1×; role=link[name="Publicar pelo canal Repositório"] is visible; role=link[name="Entrar novamente"] is not visible; text=Nenhum app publicado para VPS ainda is not visible; role=button[name="Atualizar"] is not visible; eval → 204; "Nenhum app publicado para VPS ainda" found 1×; text=Catálogo indisponível is not visible; "Este app não aparece no Catálogo" found 1×; role=button[name="Atualizar"] is not visible; eval → 204; "Catálogo indisponível" found 1×; text=Nenhum app publicado para VPS ainda is not visible; role=button[name="Atualizar"] is not visible
- Visible result: url contains "/apps"; visible: role=link[name="Instalar do Catálogo"]>>first; page shows "RG Harness App"; page shows "VPS parcial"; page shows "publicada v2.0.0"; visible: role=button[name="Atualizar"]; page shows "Sua identidade não foi aceita"; visible: role=link[name="Entrar novamente"]; hidden: text=Nenhum app publicado para VPS ainda; hidden: text=Catálogo indisponível; page shows "Não foi possível consultar a versão publicada"; hidden: role=button[name="Atualizar"]; page shows "Sua assinatura não dá acesso ao Catálogo"; visible: role=link[name="Publicar pelo canal Repositório"]; hidden: role=link[name="Entrar novamente"]; hidden: text=Nenhum app publicado para VPS ainda; hidden: role=button[name="Atualizar"]; page shows "Nenhum app publicado para VPS ainda"; hidden: text=Catálogo indisponível; page shows "Este app não aparece no Catálogo"; hidden: role=button[name="Atualizar"]; page shows "Catálogo indisponível"; hidden: text=Nenhum app publicado para VPS ainda; hidden: role=button[name="Atualizar"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:3003/dev-login | 252 |
| 1 | goto |  | ok | navigated to http://127.0.0.1:3003/apps | 178 |
| 2 | expect |  | ok | url is http://127.0.0.1:3003/apps | 1 |
| 3 | expect |  | ok | role=link[name="Instalar do Catálogo"]>>first is visible | 46 |
| 4 | eval |  | ok | eval → 204 | 14 |
| 5 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/install | 79 |
| 6 | snapshot |  | ok | aria snapshot: 44 lines | 38 |
| 7 | expect | AC-REFOUND-09 | ok | "RG Harness App" found 1× | 3 |
| 8 | expect | AC-REFOUND-09 | ok | "VPS parcial" found 1× | 3 |
| 9 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/apps/rg-harness-app | 123 |
| 10 | expect | AC-REFOUND-09 | ok | "publicada v2.0.0" found 1× | 22 |
| 11 | expect | AC-REFOUND-09 | ok | role=button[name="Atualizar"] is visible | 6 |
| 12 | eval |  | ok | eval → 204 | 9 |
| 13 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/install | 73 |
| 14 | expect | AC-REFOUND-09 | ok | "Sua identidade não foi aceita" found 1× | 24 |
| 15 | expect | AC-REFOUND-09 | ok | role=link[name="Entrar novamente"] is visible | 7 |
| 16 | expect | AC-REFOUND-09 | ok | text=Nenhum app publicado para VPS ainda is not visible | 2 |
| 17 | expect | AC-REFOUND-09 | ok | text=Catálogo indisponível is not visible | 3 |
| 18 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/apps/rg-harness-app | 90 |
| 19 | expect | AC-REFOUND-09 | ok | "Não foi possível consultar a versão publicada" found 1× | 22 |
| 20 | expect | AC-REFOUND-09 | ok | role=button[name="Atualizar"] is not visible | 6 |
| 21 | eval |  | ok | eval → 204 | 8 |
| 22 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/install | 58 |
| 23 | expect | AC-REFOUND-09 | ok | "Sua assinatura não dá acesso ao Catálogo" found 1× | 22 |
| 24 | expect | AC-REFOUND-09 | ok | role=link[name="Publicar pelo canal Repositório"] is visible | 7 |
| 25 | expect | AC-REFOUND-09 | ok | role=link[name="Entrar novamente"] is not visible | 3 |
| 26 | expect | AC-REFOUND-09 | ok | text=Nenhum app publicado para VPS ainda is not visible | 2 |
| 27 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/apps/rg-harness-app | 80 |
| 28 | expect | AC-REFOUND-09 | ok | role=button[name="Atualizar"] is not visible | 38 |
| 29 | eval |  | ok | eval → 204 | 10 |
| 30 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/install | 57 |
| 31 | expect | AC-REFOUND-09 | ok | "Nenhum app publicado para VPS ainda" found 1× | 22 |
| 32 | expect | AC-REFOUND-09 | ok | text=Catálogo indisponível is not visible | 2 |
| 33 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/apps/rg-harness-app | 89 |
| 34 | expect | AC-REFOUND-09 | ok | "Este app não aparece no Catálogo" found 1× | 26 |
| 35 | expect | AC-REFOUND-09 | ok | role=button[name="Atualizar"] is not visible | 8 |
| 36 | eval |  | ok | eval → 204 | 8 |
| 37 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/install | 79 |
| 38 | expect | AC-REFOUND-09 | ok | "Catálogo indisponível" found 1× | 22 |
| 39 | expect | AC-REFOUND-09 | ok | text=Nenhum app publicado para VPS ainda is not visible | 2 |
| 40 | goto | AC-REFOUND-09 | ok | navigated to http://127.0.0.1:3003/apps/rg-harness-app | 99 |
| 41 | expect | AC-REFOUND-09 | ok | role=button[name="Atualizar"] is not visible | 25 |
| 42 | screenshot |  | ok | screenshot qa-catalog-states-step-42-catalog-unavailable-detail.png | 49 |

## Network: 200 requests, 17 failed

## Warnings

- step 0: landed on a login wall (http://localhost:3003/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

