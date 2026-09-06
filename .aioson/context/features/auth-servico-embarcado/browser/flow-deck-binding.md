# Browser walkthrough — flow-deck-binding

- Verdict: **PASS** (91/91 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json (sha256 5e0ad16c44e8)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/flow-deck-binding.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado`
- Artifacts: the folder holds this run only (9 file(s), 377 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-10 | PASS | 15, 17, 88, 89 |  |
| AC-ASE-11 | PASS | 19 |  |
| AC-ASE-12 | PASS | 28, 30, 31, 35, 39, 42, 49, 52, 64, 66, 70, 71, 72, 78, 81, 83, 84, 85 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=button[name="Instalar"]>>first
- Real boundary: POST https://play.127-0-0-1.sslip.io/install/wizard → 200; POST https://play.127-0-0-1.sslip.io/services → 303; POST /\/api\/auth\/[^/]+\/login/ → 200: answered 200; POST https://play.127-0-0-1.sslip.io/services → 200
- State change: "status running" found 1×; eval → authUrl=preenchido bindingId=preenchido alcancavel=true; "https://auth.127-0-0-1.sslip.io" found 1×; role=alert is visible; text of [data-service="auth"] (2): "AuthAtivoServiço de identidade embarcado — contas, sessões e vínculos dos apps publicados.Versão1.0.0Domíniohttps://auth…"; url is https://auth.127-0-0-1.sslip.io/auth/apps; "operador.simulacao@flow-deck.test" found 1×; "Flow Deck" found 1×; "Operação" found 1×; text of role=table (1): "PessoaPerfilEstadoConta de simulaçãooperador.simulacao@flow-deck.testOperaçãoactiveGerar link de redefiniçãoDesvincular"; role=heading[name="Entrar no Flow Deck"] is not visible; eval → sessao-guardada; "Reiniciar o serviço Auth" found 2×; text of [data-service="auth"] (1): "AuthAtivoServiço de identidade embarcado — contas, sessões e vínculos dos apps publicados.Versão1.0.0Domíniohttps://auth…"; "status running" found 1×; eval → mesmo-binding; eval → login-ok; eval → me=200 binding=mesmo; text of css=[data-card="auth-binding"] (1): "Vínculo com o AuthAtivoQuem entra neste app autentica no serviço de auth do VPS. O vínculo registra o app e as origens e…"; css=[data-binding-status="active"] is visible
- Visible result: url contains "/apps"; xpath=//a[@href='/apps/flow-deck'] = 0; page shows "Flow Deck"; url contains "/install/wizard"; page shows "Instalar flow-deck"; page shows "FLOW_DECK_BOARD_TITLE"; visible: css=[data-step="auth-binding"]; hidden: css=[data-binding-failure]; page shows "Revisão"; page shows "flow-deck.127-0-0-1.sslip.io"; page shows "status running"; page shows "https://auth.127-0-0-1.sslip.io"; visible: role=alert; [data-service="auth"] contains "Ativo"; url contains "/auth/apps"; page shows "operador.simulacao@flow-deck.test"; page shows "Flow Deck"; page shows "Operação"; role=table contains "operador.simulacao@flow-deck.test"; hidden: role=heading[name="Entrar no Flow Deck"]; page shows "Reiniciar o serviço Auth"; [data-service="auth"] contains "Ativo"; page shows "status running"; css=[data-card="auth-binding"] contains "Ativo"; visible: css=[data-binding-status="active"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 186 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 2 | expect xpath=//a[@href='/apps/flow-deck'] |  | ok | xpath=//a[@href='/apps/flow-deck'] count = 0 | 37 |
| 3 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 101 |
| 4 | expect |  | ok | "Flow Deck" found 1× | 41 |
| 5 | click role=button[name="Instalar"]>>first |  | ok | click role=button[name="Instalar"]>>first | 42 |
| 6 | wait |  | ok | waited 3000ms | 3000 |
| 7 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 1 |
| 8 | expect |  | ok | "Instalar flow-deck" found 1× | 2 |
| 9 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 10 |
| 10 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 38 |
| 11 | wait |  | ok | waited 12000ms | 12012 |
| 12 | expect |  | ok | "FLOW_DECK_BOARD_TITLE" found 1× | 5 |
| 13 | fill role=textbox[name="FLOW_DECK_BOARD_TITLE"] |  | ok | filled role=textbox[name="FLOW_DECK_BOARD_TITLE"] with "Quadro do time" | 9 |
| 14 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 52 |
| 15 | expect | AC-ASE-10 | ok | css=[data-step="auth-binding"] is visible | 110 |
| 16 | snapshot |  | ok | aria snapshot: 43 lines (preview 30) | 12 |
| 17 | click role=button[name="Criar vínculo"] | AC-ASE-10 | ok | click role=button[name="Criar vínculo"] | 143 |
| 18 | wait |  | ok | waited 4000ms | 4006 |
| 19 | expect | AC-ASE-11 | ok | css=[data-binding-failure] is not visible | 4 |
| 20 | expect |  | ok | "Revisão" found 2× | 3 |
| 21 | expect |  | ok | "flow-deck.127-0-0-1.sslip.io" found 1× | 1 |
| 22 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 35 |
| 23 | wait |  | ok | waited 45000ms | 45010 |
| 24 | snapshot |  | ok | aria snapshot: 55 lines | 12 |
| 25 | screenshot |  | ok | screenshot flow-deck-binding-step-25-instalacao.png | 86 |
| 26 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 115 |
| 27 | expect |  | ok | "status running" found 1× | 31 |
| 28 | goto | AC-ASE-12 | ok | navigated to https://flow-deck.127-0-0-1.sslip.io/ | 287 |
| 29 | wait role=heading[name="Entrar no Flow Deck"] |  | ok | role=heading[name="Entrar no Flow Deck"] is visible | 58 |
| 30 | eval | AC-ASE-12 | ok | eval → authUrl=preenchido bindingId=preenchido alcancavel=true | 9 |
| 31 | expect | AC-ASE-12 | ok | "https://auth.127-0-0-1.sslip.io" found 1× | 2 |
| 32 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "operador@aioson.test" | 11 |
| 33 | fill role=textbox[name="Senha"] |  | ok | filled role=textbox[name="Senha"] with (masked) | 8 |
| 34 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 36 |
| 35 | expect | AC-ASE-12 | ok | role=alert is visible | 217 |
| 36 | screenshot |  | ok | screenshot flow-deck-binding-step-36-sem-seed-nao-entra.png | 126 |
| 37 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 73 |
| 38 | expect [data-service="auth"] |  | ok | text of [data-service="auth"] (2): "AuthAtivoServiço de identidade embarcado — contas, sessões e vínculos dos apps publicados.Versão1.0.0Domíniohttps://auth…" | 30 |
| 39 | click role=button[name="Abrir gerenciador"] | AC-ASE-12 | ok | click role=button[name="Abrir gerenciador"] | 176 |
| 40 | wait |  | ok | "Apps conectados" appeared | 46 |
| 41 | expect |  | ok | url is https://auth.127-0-0-1.sslip.io/auth/apps | 0 |
| 42 | click role=link[name="Pessoas"] | AC-ASE-12 | ok | click role=link[name="Pessoas"] | 62 |
| 43 | wait role=button[name="Nova pessoa"] |  | ok | role=button[name="Nova pessoa"] is visible | 10 |
| 44 | click role=button[name="Nova pessoa"] |  | ok | click role=button[name="Nova pessoa"] | 43 |
| 45 | fill label=Nome[exact] |  | ok | filled label=Nome[exact] with "Conta de simulação" | 13 |
| 46 | fill label=E-mail[exact] |  | ok | filled label=E-mail[exact] with "operador.simulacao@flow-deck.test" | 9 |
| 47 | fill label=Senha |  | ok | filled label=Senha with (masked) | 10 |
| 48 | click role=button[name="Salvar"] |  | ok | click role=button[name="Salvar"] | 415 |
| 49 | expect | AC-ASE-12 | ok | "operador.simulacao@flow-deck.test" found 1× | 227 |
| 50 | click role=link[name="Apps"] |  | ok | click role=link[name="Apps"] | 46 |
| 51 | wait |  | ok | "Apps conectados" appeared | 28 |
| 52 | expect | AC-ASE-12 | ok | "Flow Deck" found 1× | 1 |
| 53 | click role=link[name="Gerenciar"]>>first |  | ok | click role=link[name="Gerenciar"]>>first | 45 |
| 54 | wait |  | ok | "Quem pode acessar" appeared | 25 |
| 55 | snapshot |  | ok | aria snapshot: 43 lines | 16 |
| 56 | click role=button[name="Novo perfil"] |  | ok | click role=button[name="Novo perfil"] | 29 |
| 57 | fill label=Nome[exact] |  | ok | filled label=Nome[exact] with "Operação" | 12 |
| 58 | click role=button[name="Criar perfil"] |  | ok | click role=button[name="Criar perfil"] | 422 |
| 59 | expect |  | ok | "Operação" found 1× | 112 |
| 60 | click role=button[name="Vincular pessoa"] |  | ok | click role=button[name="Vincular pessoa"] | 22 |
| 61 | fill label=Nome[exact] |  | ok | filled label=Nome[exact] with "Conta de simulação" | 6 |
| 62 | fill label=E-mail[exact] |  | ok | filled label=E-mail[exact] with "operador.simulacao@flow-deck.test" | 8 |
| 63 | click role=button[name="Vincular"][exact] |  | ok | click role=button[name="Vincular"][exact] | 385 |
| 64 | expect role=table | AC-ASE-12 | ok | text of role=table (1): "PessoaPerfilEstadoConta de simulaçãooperador.simulacao@flow-deck.testOperaçãoactiveGerar link de redefiniçãoDesvincular" | 140 |
| 65 | screenshot |  | ok | screenshot flow-deck-binding-step-65-operador-no-gerenciador.png | 83 |
| 66 | goto | AC-ASE-12 | ok | navigated to https://flow-deck.127-0-0-1.sslip.io/ | 65 |
| 67 | wait role=heading[name="Entrar no Flow Deck"] |  | ok | role=heading[name="Entrar no Flow Deck"] is visible | 58 |
| 68 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "operador.simulacao@flow-deck.test" | 9 |
| 69 | fill role=textbox[name="Senha"] |  | ok | filled role=textbox[name="Senha"] with (masked) | 9 |
| 70 | click role=button[name="Entrar"] | AC-ASE-12 | ok | click role=button[name="Entrar"] | 362 |
| 71 | expect | AC-ASE-12 | ok | role=heading[name="Entrar no Flow Deck"] is not visible | 3 |
| 72 | eval | AC-ASE-12 | ok | eval → sessao-guardada | 2 |
| 73 | screenshot |  | ok | screenshot flow-deck-binding-step-73-login-do-operador.png | 159 |
| 74 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 137 |
| 75 | click role=button[name="Reiniciar"] |  | ok | click role=button[name="Reiniciar"] | 144 |
| 76 | expect |  | ok | "Reiniciar o serviço Auth" found 2× | 2 |
| 77 | click role=button[name="Reiniciar o serviço"] |  | ok | click role=button[name="Reiniciar o serviço"] | 1255 |
| 78 | expect [data-service="auth"] | AC-ASE-12 | ok | text of [data-service="auth"] (1): "AuthAtivoServiço de identidade embarcado — contas, sessões e vínculos dos apps publicados.Versão1.0.0Domíniohttps://auth…" | 1897 |
| 79 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 106 |
| 80 | click role=button[name="Reiniciar"] |  | ok | click role=button[name="Reiniciar"] | 77 |
| 81 | expect | AC-ASE-12 | ok | "status running" found 1× | 6 |
| 82 | goto |  | ok | navigated to https://flow-deck.127-0-0-1.sslip.io/ | 55 |
| 83 | eval | AC-ASE-12 | ok | eval → mesmo-binding | 1021 |
| 84 | eval | AC-ASE-12 | ok | eval → login-ok | 231 |
| 85 | eval | AC-ASE-12 | ok | eval → me=200 binding=mesmo | 19 |
| 86 | screenshot |  | ok | screenshot flow-deck-binding-step-86-login-depois-do-reinicio.png | 114 |
| 87 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 106 |
| 88 | expect css=[data-card="auth-binding"] | AC-ASE-10 | ok | text of css=[data-card="auth-binding"] (1): "Vínculo com o AuthAtivoQuem entra neste app autentica no serviço de auth do VPS. O vínculo registra o app e as origens e…" | 31 |
| 89 | expect | AC-ASE-10 | ok | css=[data-binding-status="active"] is visible | 31 |
| 90 | screenshot |  | ok | screenshot flow-deck-binding-step-90-vinculo-no-detalhe.png | 103 |

## Console: 6 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 501 ()
- [error] Failed to load resource: the server responded with a status of 501 ()
- [error] Failed to load resource: the server responded with a status of 502 ()
- [error] Failed to load resource: the server responded with a status of 502 ()
- [error] Failed to load resource: the server responded with a status of 502 ()

## Network: 200 requests, 55 failed

