# Browser walkthrough — end-user-kit

- Verdict: **PASS** (93/93 steps executed ok)
- Target: https://auth.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/151.0.7922.34) Chrome/151.0.7922.34
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json (sha256 b5fa98228a2a)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit.json --url=https://auth.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (3 file(s), 22 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-18 | PASS | 8, 12, 14, 15, 17, 20, 24, 28, 29, 38, 39, 40, 44, 45, 47 |  |
| AC-ASE-19 | PASS | 10, 48, 50, 53, 54, 55, 56, 57, 60, 61, 67, 69, 70, 71, 73, 76, 78, 79 |  |
| AC-ASE-21 | PASS | 16, 21 |  |
| AC-ASE-20 | PASS | 41, 81, 83, 84, 85, 87, 88, 89, 90, 91 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=button[name="Abrir gerenciador"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 303; PATCH /\/api\/auth\/admin\/bindings\/[^/]+\/policy/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/register/ → 201: answered 201; PATCH /\/api\/auth\/admin\/bindings\/[^/]+\/policy/ → 200: answered 200; PATCH /\/api\/auth\/admin\/bindings\/[^/]+\/policy/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/login/ → 200: answered 200; PATCH /\/api\/auth\/[^/]+\/me\/profile/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/2fa\/verify/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/login/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/2fa\/disable/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/me\/sessions\/revoke-others/ → 200: answered 200
- State change: eval → binding=guardado; eval → patch=200 two_factor_available=true; eval → abrindo a página do projeto; eval → iguais 201 {"ok":true,"verified":false,"verification_required":false}; eval → voltando ao gerenciador; eval → abrindo a página do projeto; eval → status=403 code=self_registration_disabled; eval → voltando ao gerenciador; eval → abrindo a página do projeto; role=heading[name="Conta de simulação do kit"] is visible; eval → chave=guardada qr=visivel; role=alert is visible; eval → codigo=gerado; "Guarde os recovery codes" found 1×; eval → quantidade=8 formato=ok; .mgmt-codes code count = 0; "8 recovery code(s) por usar" found 1×; "Informe o código do seu aplicativo autenticador" found 1×; eval → recovery-code=preenchido; eval → status=401 code=two_factor_invalid; "7 recovery code(s) por usar" found 1×; role=alert is visible; eval → codigo=gerado; "duas etapas desativada" found 1×; eval → restaurado=true; eval → segunda-sessao=aberta; .mgmt-list__item count = 2; "esta sessão" found 1×; "Último uso:" found 2×; "As outras sessões foram encerradas. Esta continua." found 1×; .mgmt-list__item count = 1; eval → status=401 code=refresh_invalid; eval → sessao-atual=viva
- Visible result: url contains "/apps"; visible: role=tab[name="Cadastrar"]; visible: role=tab[name="Esqueci a senha"]; page shows "Cadastro recebido"; role=tab[name="Cadastrar"] = 0; url contains "/\/account$/"; visible: role=heading[name="Sessões ativas"]; page shows "Perfil salvo"; visible: role=heading[name="Conta de simulação do kit"]; visible: role=alert; page shows "Guarde os recovery codes"; .mgmt-codes code = 0; page shows "8 recovery code(s) por usar"; page shows "Informe o código do seu aplicativo autenticador"; page shows "7 recovery code(s) por usar"; visible: role=alert; page shows "duas etapas desativada"; .mgmt-list__item = 2; page shows "esta sessão"; page shows "Último uso:"; page shows "As outras sessões foram encerradas. Esta continua."; .mgmt-list__item = 1

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 163 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 2 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 100 |
| 3 | click role=button[name="Abrir gerenciador"] |  | ok | click role=button[name="Abrir gerenciador"] | 199 |
| 4 | wait |  | ok | "Apps conectados" appeared | 45 |
| 5 | click role=link[name="Gerenciar"]>>first |  | ok | click role=link[name="Gerenciar"]>>first | 59 |
| 6 | wait |  | ok | "Quem pode acessar" appeared | 30 |
| 7 | eval |  | ok | eval → binding=guardado | 4 |
| 8 | select label=Política de registro | AC-ASE-18 | ok | selected "open" in label=Política de registro | 115 |
| 9 | wait |  | ok | waited 1500ms | 1502 |
| 10 | eval | AC-ASE-19 | ok | eval → patch=200 two_factor_available=true | 39 |
| 11 | eval |  | ok | eval → abrindo a página do projeto | 2 |
| 12 | wait role=tab[name="Entrar"] | AC-ASE-18 | ok | role=tab[name="Entrar"] is visible | 232 |
| 13 | snapshot |  | ok | aria snapshot: 13 lines | 14 |
| 14 | expect | AC-ASE-18 | ok | role=tab[name="Cadastrar"] is visible | 2 |
| 15 | expect | AC-ASE-18 | ok | role=tab[name="Esqueci a senha"] is visible | 2 |
| 16 | eval | AC-ASE-21 | ok | eval → iguais 201 {"ok":true,"verified":false,"verification_required":false} | 378 |
| 17 | click role=tab[name="Cadastrar"] | AC-ASE-18 | ok | click role=tab[name="Cadastrar"] | 31 |
| 18 | fill label=E-mail |  | ok | filled label=E-mail with "operador.simulacao@flow-deck.test" | 14 |
| 19 | fill label=Senha |  | ok | filled label=Senha with (masked) | 15 |
| 20 | click role=button[name="Criar conta"] | AC-ASE-18 | ok | click role=button[name="Criar conta"] | 253 |
| 21 | expect | AC-ASE-21 | ok | "Cadastro recebido" found 1× | 4 |
| 22 | eval |  | ok | eval → voltando ao gerenciador | 2 |
| 23 | wait |  | ok | "Quem pode acessar" appeared | 220 |
| 24 | select label=Política de registro | AC-ASE-18 | ok | selected "closed" in label=Política de registro | 114 |
| 25 | wait |  | ok | waited 1500ms | 1499 |
| 26 | eval |  | ok | eval → abrindo a página do projeto | 3 |
| 27 | wait role=tab[name="Entrar"] |  | ok | role=tab[name="Entrar"] is visible | 219 |
| 28 | expect role=tab[name="Cadastrar"] | AC-ASE-18 | ok | role=tab[name="Cadastrar"] count = 0 | 2 |
| 29 | eval | AC-ASE-18 | ok | eval → status=403 code=self_registration_disabled | 11 |
| 30 | eval |  | ok | eval → voltando ao gerenciador | 1 |
| 31 | wait |  | ok | "Quem pode acessar" appeared | 222 |
| 32 | select label=Política de registro |  | ok | selected "auto" in label=Política de registro | 117 |
| 33 | wait |  | ok | waited 1500ms | 1509 |
| 34 | eval |  | ok | eval → abrindo a página do projeto | 3 |
| 35 | wait role=tab[name="Entrar"] |  | ok | role=tab[name="Entrar"] is visible | 220 |
| 36 | fill label=E-mail |  | ok | filled label=E-mail with "operador.simulacao@flow-deck.test" | 6 |
| 37 | fill label=Senha |  | ok | filled label=Senha with (masked) | 9 |
| 38 | click role=button[name="Entrar"][exact] | AC-ASE-18 | ok | click role=button[name="Entrar"][exact] | 150 |
| 39 | wait role=heading[name="Perfil"] | AC-ASE-18 | ok | role=heading[name="Perfil"] is visible | 4 |
| 40 | expect | AC-ASE-18 | ok | url is https://auth.127-0-0-1.sslip.io/auth/cmtmju883000z5uemdv5mfyy2/account | 0 |
| 41 | expect | AC-ASE-20 | ok | role=heading[name="Sessões ativas"] is visible | 2 |
| 42 | snapshot |  | ok | aria snapshot: 29 lines | 11 |
| 43 | fill label=Nome |  | ok | filled label=Nome with "Conta de simulação do kit" | 9 |
| 44 | click role=button[name="Salvar perfil"] | AC-ASE-18 | ok | click role=button[name="Salvar perfil"] | 144 |
| 45 | expect | AC-ASE-18 | ok | "Perfil salvo" found 1× | 2 |
| 46 | reload |  | ok | reloaded | 45 |
| 47 | expect | AC-ASE-18 | ok | role=heading[name="Conta de simulação do kit"] is visible | 26 |
| 48 | click role=button[name="Ativar"][exact] | AC-ASE-19 | ok | click role=button[name="Ativar"][exact] | 44 |
| 49 | wait role=button[name="Confirmar e ativar"] |  | ok | role=button[name="Confirmar e ativar"] is visible | 91 |
| 50 | eval | AC-ASE-19 | ok | eval → chave=guardada qr=visivel | 3 |
| 51 | fill label=Código do aplicativo |  | ok | filled label=Código do aplicativo with "000000" | 8 |
| 52 | click role=button[name="Confirmar e ativar"] |  | ok | click role=button[name="Confirmar e ativar"] | 47 |
| 53 | expect | AC-ASE-19 | ok | role=alert is visible | 113 |
| 54 | eval | AC-ASE-19 | ok | eval → codigo=gerado | 3 |
| 55 | click role=button[name="Confirmar e ativar"] | AC-ASE-19 | ok | click role=button[name="Confirmar e ativar"] | 134 |
| 56 | expect | AC-ASE-19 | ok | "Guarde os recovery codes" found 1× | 2 |
| 57 | eval | AC-ASE-19 | ok | eval → quantidade=8 formato=ok | 2 |
| 58 | screenshot |  | ok | screenshot end-user-kit-step-58-recovery-codes-uma-vez.png | 111 |
| 59 | reload |  | ok | reloaded | 40 |
| 60 | expect .mgmt-codes code | AC-ASE-19 | ok | .mgmt-codes code count = 0 | 26 |
| 61 | expect | AC-ASE-19 | ok | "8 recovery code(s) por usar" found 1× | 2 |
| 62 | click role=button[name="Sair"][exact] |  | ok | click role=button[name="Sair"][exact] | 33 |
| 63 | wait role=tab[name="Entrar"] |  | ok | role=tab[name="Entrar"] is visible | 27 |
| 64 | fill label=E-mail |  | ok | filled label=E-mail with "operador.simulacao@flow-deck.test" | 9 |
| 65 | fill label=Senha |  | ok | filled label=Senha with (masked) | 10 |
| 66 | click role=button[name="Entrar"][exact] |  | ok | click role=button[name="Entrar"][exact] | 35 |
| 67 | expect | AC-ASE-19 | ok | "Informe o código do seu aplicativo autenticador" found 1× | 110 |
| 68 | eval |  | ok | eval → recovery-code=preenchido | 4 |
| 69 | click role=button[name="Entrar"][exact] | AC-ASE-19 | ok | click role=button[name="Entrar"][exact] | 137 |
| 70 | wait role=heading[name="Sessões ativas"] | AC-ASE-19 | ok | role=heading[name="Sessões ativas"] is visible | 4 |
| 71 | eval | AC-ASE-19 | ok | eval → status=401 code=two_factor_invalid | 19 |
| 72 | reload |  | ok | reloaded | 46 |
| 73 | expect | AC-ASE-19 | ok | "7 recovery code(s) por usar" found 1× | 29 |
| 74 | fill label=Código ou recovery code para desativar |  | ok | filled label=Código ou recovery code para desativar with "000000" | 9 |
| 75 | click role=button[name="Desativar"][exact] |  | ok | click role=button[name="Desativar"][exact] | 43 |
| 76 | expect | AC-ASE-19 | ok | role=alert is visible | 117 |
| 77 | eval |  | ok | eval → codigo=gerado | 5 |
| 78 | click role=button[name="Desativar"][exact] | AC-ASE-19 | ok | click role=button[name="Desativar"][exact] | 150 |
| 79 | expect | AC-ASE-19 | ok | "duas etapas desativada" found 1× | 3 |
| 80 | eval |  | ok | eval → restaurado=true | 26 |
| 81 | eval | AC-ASE-20 | ok | eval → segunda-sessao=aberta | 24 |
| 82 | reload |  | ok | reloaded | 45 |
| 83 | expect .mgmt-list__item | AC-ASE-20 | ok | .mgmt-list__item count = 2 | 26 |
| 84 | expect | AC-ASE-20 | ok | "esta sessão" found 1× | 3 |
| 85 | expect | AC-ASE-20 | ok | "Último uso:" found 2× | 1 |
| 86 | screenshot |  | ok | screenshot end-user-kit-step-86-sessoes-ativas.png | 95 |
| 87 | click role=button[name="Sair das outras"] | AC-ASE-20 | ok | click role=button[name="Sair das outras"] | 147 |
| 88 | expect | AC-ASE-20 | ok | "As outras sessões foram encerradas. Esta continua." found 1× | 2 |
| 89 | expect .mgmt-list__item | AC-ASE-20 | ok | .mgmt-list__item count = 1 | 1 |
| 90 | eval | AC-ASE-20 | ok | eval → status=401 code=refresh_invalid | 11 |
| 91 | eval | AC-ASE-20 | ok | eval → sessao-atual=viva | 11 |
| 92 | screenshot |  | ok | screenshot end-user-kit-step-92-kit-conta-concluido.png | 91 |

## Console: 5 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 403 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()

## Network: 134 requests, 7 failed

