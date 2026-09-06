# Browser walkthrough — end-user-kit-email

- Verdict: **PASS** (86/86 steps executed ok)
- Target: https://auth.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/151.0.7922.34) Chrome/151.0.7922.34
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit-email.json (sha256 302aceaa20b7)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/end-user-kit-email.json --url=https://auth.127-0-0-1.sslip.io --slug=auth-servico-embarcado --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (5 file(s), 172 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-22 | PASS | 10, 18, 19, 21, 22, 25, 43, 44, 46, 47, 50, 51, 53, 54, 58, 63, 64, 65, 67, 68, 70, 71, 76 |  |
| AC-ASE-23 | PASS | 20, 21, 48, 50 |  |
| AC-ASE-18 | PASS | 35, 36 |  |
| AC-ASE-21 | PASS | 77, 78, 84 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=button[name="Abrir gerenciador"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 303; PATCH /\/api\/auth\/admin\/bindings\/[^/]+\/policy/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/resend-verification/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/login/ → 200: answered 200; PATCH /\/api\/auth\/admin\/bindings\/[^/]+\/policy/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/me\/password/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/forgot-password/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/reset-password/ → 200: answered 200; POST /\/api\/auth\/[^/]+\/login/ → 200: answered 200; POST /\/api\/auth\/admin\/bindings\/[^/]+\/recovery-link/ → 201: answered 201; POST /\/api\/auth\/[^/]+\/reset-password/ → 200: answered 200
- State change: eval → binding=guardado; eval → voltando ao gerenciador; eval → sessao-local-apagada; eval → abrindo a página do projeto; eval → remetente=nao-responda@simulacao.aioson.test link=presente; "E-mail confirmado" found 1×; eval → voltando ao gerenciador; eval → abrindo a conta; "Senha alterada" found 1×; eval → caixa=limpa; eval → sessao-local-apagada; eval → abrindo a página do projeto; role=button[name="Enviar link de redefinição"] is visible; "Ele vale uma vez, por 1 hora" found 1×; eval → remetente=nao-responda@simulacao.aioson.test link=presente; "Senha redefinida" found 1×; eval → voltando ao gerenciador; "Vale uma única vez, por 1 hora" found 1×; eval → link=gerado; "Senha redefinida" found 1×; eval → reabrindo o mesmo link; "Este link não vale mais" found 1×; eval → conteudo=igual tempos=186/188ms proporcao=0.99; eval → bloqueado=sim tentativas=6; eval → abrindo a página do projeto; "Muitas tentativas" found 1×
- Visible result: url contains "/apps"; page shows "Confirme o seu e-mail antes do primeiro acesso"; page shows "E-mail confirmado"; page shows "Senha alterada"; visible: role=button[name="Enviar link de redefinição"]; page shows "Ele vale uma vez, por 1 hora"; page shows "Senha redefinida"; page shows "Vale uma única vez, por 1 hora"; page shows "Senha redefinida"; page shows "Este link não vale mais"; page shows "Muitas tentativas"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 203 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 2 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 95 |
| 3 | click role=button[name="Abrir gerenciador"] |  | ok | click role=button[name="Abrir gerenciador"] | 200 |
| 4 | wait |  | ok | "Apps conectados" appeared | 52 |
| 5 | click role=link[name="Gerenciar"]>>first |  | ok | click role=link[name="Gerenciar"]>>first | 65 |
| 6 | wait |  | ok | "Quem pode acessar" appeared | 28 |
| 7 | eval |  | ok | eval → binding=guardado | 4 |
| 8 | eval |  | ok | eval → voltando ao gerenciador | 1 |
| 9 | wait |  | ok | "Entrada de pessoas" appeared | 3 |
| 10 | check label=Exigir confirmação de e-mail | AC-ASE-22 | ok | check label=Exigir confirmação de e-mail | 151 |
| 11 | wait |  | ok | waited 1500ms | 1507 |
| 12 | eval |  | ok | eval → sessao-local-apagada | 4 |
| 13 | eval |  | ok | eval → abrindo a página do projeto | 1 |
| 14 | wait role=tab[name="Entrar"] |  | ok | role=tab[name="Entrar"] is visible | 274 |
| 15 | fill label=E-mail |  | ok | filled label=E-mail with "operador.simulacao@flow-deck.test" | 11 |
| 16 | fill label=Senha |  | ok | filled label=Senha with (masked) | 8 |
| 17 | click role=button[name="Entrar"][exact] |  | ok | click role=button[name="Entrar"][exact] | 41 |
| 18 | expect | AC-ASE-22 | ok | "Confirme o seu e-mail antes do primeiro acesso" found 1× | 118 |
| 19 | click role=button[name="Reenviar confirmação"] | AC-ASE-22 | ok | click role=button[name="Reenviar confirmação"] | 139 |
| 20 | goto | AC-ASE-23 | ok | navigated to http://127.0.0.1:8025/ | 209 |
| 21 | eval | AC-ASE-22, AC-ASE-23 | ok | eval → remetente=nao-responda@simulacao.aioson.test link=presente | 77 |
| 22 | expect | AC-ASE-22 | ok | "E-mail confirmado" found 1× | 316 |
| 23 | fill label=E-mail |  | ok | filled label=E-mail with "operador.simulacao@flow-deck.test" | 13 |
| 24 | fill label=Senha |  | ok | filled label=Senha with (masked) | 10 |
| 25 | click role=button[name="Entrar"][exact] | AC-ASE-22 | ok | click role=button[name="Entrar"][exact] | 151 |
| 26 | wait role=heading[name="Sessões ativas"] |  | ok | role=heading[name="Sessões ativas"] is visible | 4 |
| 27 | eval |  | ok | eval → voltando ao gerenciador | 3 |
| 28 | wait |  | ok | "Entrada de pessoas" appeared | 217 |
| 29 | uncheck label=Exigir confirmação de e-mail |  | ok | uncheck label=Exigir confirmação de e-mail | 131 |
| 30 | wait |  | ok | waited 1500ms | 1502 |
| 31 | eval |  | ok | eval → abrindo a conta | 6 |
| 32 | wait role=heading[name="Senha"] |  | ok | role=heading[name="Senha"] is visible | 218 |
| 33 | fill label=Senha atual |  | ok | filled label=Senha atual with (masked) | 8 |
| 34 | fill role=textbox[name="Senha nova"] |  | ok | filled role=textbox[name="Senha nova"] with (masked) | 8 |
| 35 | click role=button[name="Trocar senha"] | AC-ASE-18 | ok | click role=button[name="Trocar senha"] | 356 |
| 36 | expect | AC-ASE-18 | ok | "Senha alterada" found 1× | 2 |
| 37 | goto |  | ok | navigated to http://127.0.0.1:8025/ | 206 |
| 38 | eval |  | ok | eval → caixa=limpa | 101 |
| 39 | goto |  | ok | navigated to https://auth.127-0-0-1.sslip.io/setup | 60 |
| 40 | eval |  | ok | eval → sessao-local-apagada | 27 |
| 41 | eval |  | ok | eval → abrindo a página do projeto | 2 |
| 42 | wait role=tab[name="Esqueci a senha"] |  | ok | role=tab[name="Esqueci a senha"] is visible | 194 |
| 43 | click role=tab[name="Esqueci a senha"] | AC-ASE-22 | ok | click role=tab[name="Esqueci a senha"] | 20 |
| 44 | expect | AC-ASE-22 | ok | role=button[name="Enviar link de redefinição"] is visible | 2 |
| 45 | fill label=E-mail |  | ok | filled label=E-mail with "operador.simulacao@flow-deck.test" | 10 |
| 46 | click role=button[name="Enviar link de redefinição"] | AC-ASE-22 | ok | click role=button[name="Enviar link de redefinição"] | 148 |
| 47 | expect | AC-ASE-22 | ok | "Ele vale uma vez, por 1 hora" found 1× | 2 |
| 48 | goto | AC-ASE-23 | ok | navigated to http://127.0.0.1:8025/ | 265 |
| 49 | snapshot |  | ok | aria snapshot: 23 lines | 92 |
| 50 | eval | AC-ASE-22, AC-ASE-23 | ok | eval → remetente=nao-responda@simulacao.aioson.test link=presente | 142 |
| 51 | wait role=heading[name="Escolha uma senha nova"] | AC-ASE-22 | ok | role=heading[name="Escolha uma senha nova"] is visible | 227 |
| 52 | fill role=textbox[name="Senha nova"] |  | ok | filled role=textbox[name="Senha nova"] with (masked) | 14 |
| 53 | click role=button[name="Redefinir senha"] | AC-ASE-22 | ok | click role=button[name="Redefinir senha"] | 350 |
| 54 | expect | AC-ASE-22 | ok | "Senha redefinida" found 1× | 4 |
| 55 | wait role=tab[name="Entrar"] |  | ok | role=tab[name="Entrar"] is visible | 19 |
| 56 | fill label=E-mail |  | ok | filled label=E-mail with "operador.simulacao@flow-deck.test" | 7 |
| 57 | fill label=Senha |  | ok | filled label=Senha with (masked) | 6 |
| 58 | click role=button[name="Entrar"][exact] | AC-ASE-22 | ok | click role=button[name="Entrar"][exact] | 264 |
| 59 | wait role=heading[name="Sessões ativas"] |  | ok | role=heading[name="Sessões ativas"] is visible | 7 |
| 60 | screenshot |  | ok | screenshot end-user-kit-email-step-60-reset-por-email.png | 85 |
| 61 | eval |  | ok | eval → voltando ao gerenciador | 3 |
| 62 | wait |  | ok | "Quem pode acessar" appeared | 232 |
| 63 | click role=button[name="Gerar link de redefinição"]>>first | AC-ASE-22 | ok | click role=button[name="Gerar link de redefinição"]>>first | 142 |
| 64 | wait role=dialog[name="Link de redefinição"] | AC-ASE-22 | ok | role=dialog[name="Link de redefinição"] is visible | 4 |
| 65 | expect | AC-ASE-22 | ok | "Vale uma única vez, por 1 hora" found 1× | 2 |
| 66 | screenshot |  | ok | screenshot end-user-kit-email-step-66-link-do-operador.png | 132 |
| 67 | eval | AC-ASE-22 | ok | eval → link=gerado | 4 |
| 68 | wait role=heading[name="Escolha uma senha nova"] | AC-ASE-22 | ok | role=heading[name="Escolha uma senha nova"] is visible | 244 |
| 69 | fill role=textbox[name="Senha nova"] |  | ok | filled role=textbox[name="Senha nova"] with (masked) | 11 |
| 70 | click role=button[name="Redefinir senha"] | AC-ASE-22 | ok | click role=button[name="Redefinir senha"] | 365 |
| 71 | expect | AC-ASE-22 | ok | "Senha redefinida" found 1× | 3 |
| 72 | eval |  | ok | eval → reabrindo o mesmo link | 4 |
| 73 | wait role=heading[name="Escolha uma senha nova"] |  | ok | role=heading[name="Escolha uma senha nova"] is visible | 222 |
| 74 | fill role=textbox[name="Senha nova"] |  | ok | filled role=textbox[name="Senha nova"] with (masked) | 9 |
| 75 | click role=button[name="Redefinir senha"] |  | ok | click role=button[name="Redefinir senha"] | 44 |
| 76 | expect | AC-ASE-22 | ok | "Este link não vale mais" found 1× | 107 |
| 77 | eval | AC-ASE-21 | ok | eval → conteudo=igual tempos=186/188ms proporcao=0.99 | 378 |
| 78 | eval | AC-ASE-21 | ok | eval → bloqueado=sim tentativas=6 | 941 |
| 79 | eval |  | ok | eval → abrindo a página do projeto | 1 |
| 80 | wait role=tab[name="Entrar"] |  | ok | role=tab[name="Entrar"] is visible | 232 |
| 81 | fill label=E-mail |  | ok | filled label=E-mail with "operador.simulacao@flow-deck.test" | 8 |
| 82 | fill label=Senha |  | ok | filled label=Senha with (masked) | 8 |
| 83 | click role=button[name="Entrar"][exact] |  | ok | click role=button[name="Entrar"][exact] | 42 |
| 84 | expect | AC-ASE-21 | ok | "Muitas tentativas" found 1× | 115 |
| 85 | screenshot |  | ok | screenshot end-user-kit-email-step-85-bloqueio-temporario.png | 81 |

## Console: 11 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 403 ()
- [error] Failed to load resource: the server responded with a status of 400 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 401 ()
- [error] Failed to load resource: the server responded with a status of 429 ()
- [error] Failed to load resource: the server responded with a status of 429 ()

## Network: 167 requests, 6 failed

