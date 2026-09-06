# Browser walkthrough — sso-two-domains

- Verdict: **PASS** (49/49 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json (sha256 4ddef282a778)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/auth-servico-embarcado/sso-two-domains.json --url=https://play.127-0-0-1.sslip.io --slug=auth-servico-embarcado`
- Artifacts: the folder holds this run only (3 file(s), 125 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-ASE-16 | PASS | 29, 31, 34, 37, 40, 41, 42 |  |
| AC-ASE-17 | PASS | 38, 43, 46, 47 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps
- Trigger: click role=button[name="Abrir gerenciador"]
- Real boundary: POST https://play.127-0-0-1.sslip.io/services → 303; POST https://play.127-0-0-1.sslip.io/domains/connect → 200; POST /\/sso\/authenticate$/ → 200: answered 200
- State change: eval → status=201 segundo_app=registrado origem=true primeiro_app=conhecido; eval → abrindo=segundo-app; role=button[name="Conectar domínio"] is enabled; "Domínio conectado" found 2×; eval → primeiro_app=preenchido; url is https://auth.127-0-0-1.sslip.io/sso/login; eval → token=sim refresh=sim vinculo=primeiro-app; eval → cookie_do_auth=false cookies_do_app=aioson_locale; eval → segundo_app=conhecido; eval → token=sim vinculo=segundo-app pessoa=a-mesma; eval → cookie_do_auth=false sessao_do_primeiro_app=ausente; eval → origem_do_outro_app=403:redirect_uri_not_allowed sufixo_parecido=403:redirect_uri_not_allowed; eval → sessao_no_auth=true visivel_ao_script=false
- Visible result: url contains "/apps"; [data-service="auth"] contains "Ativo"; url contains "/auth/apps"; page shows "Operação"; role=table contains "operador.simulacao@flow-deck.test"; enabled: role=button[name="Conectar domínio"]; page shows "Domínio conectado"; url contains "/\/sso\/login\?binding_id=/"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/dev-login | 197 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 1 |
| 2 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 89 |
| 3 | expect [data-service="auth"] |  | ok | text of [data-service="auth"] (2): "AuthAtivoServiço de identidade embarcado — contas, sessões e vínculos dos apps publicados.Versão1.0.0Domíniohttps://auth…" | 47 |
| 4 | click role=button[name="Abrir gerenciador"] |  | ok | click role=button[name="Abrir gerenciador"] | 181 |
| 5 | wait |  | ok | "Apps conectados" appeared | 100 |
| 6 | expect |  | ok | url is https://auth.127-0-0-1.sslip.io/auth/apps | 0 |
| 7 | eval |  | ok | eval → status=201 segundo_app=registrado origem=true primeiro_app=conhecido | 43 |
| 8 | eval |  | ok | eval → abrindo=segundo-app | 1 |
| 9 | wait |  | ok | "Quem pode acessar" appeared | 233 |
| 10 | click role=button[name="Novo perfil"] |  | ok | click role=button[name="Novo perfil"] | 32 |
| 11 | fill label=Nome[exact] |  | ok | filled label=Nome[exact] with "Operação" | 12 |
| 12 | click role=button[name="Criar perfil"] |  | ok | click role=button[name="Criar perfil"] | 386 |
| 13 | expect |  | ok | "Operação" found 1× | 107 |
| 14 | click role=button[name="Vincular pessoa"] |  | ok | click role=button[name="Vincular pessoa"] | 26 |
| 15 | fill label=Nome[exact] |  | ok | filled label=Nome[exact] with "Conta de simulação" | 8 |
| 16 | fill label=E-mail[exact] |  | ok | filled label=E-mail[exact] with "operador.simulacao@flow-deck.test" | 8 |
| 17 | click role=button[name="Vincular"][exact] |  | ok | click role=button[name="Vincular"][exact] | 385 |
| 18 | expect role=table |  | ok | text of role=table (1): "PessoaPerfilEstadoConta de simulaçãooperador.simulacao@flow-deck.testOperaçãoactiveGerar link de redefiniçãoDesvincular" | 143 |
| 19 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/domains/connect | 186 |
| 20 | fill label=IP público do VPS |  | ok | filled label=IP público do VPS with "127.0.0.1" | 50 |
| 21 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "loja.127.0.0.1.nip.io" | 13 |
| 22 | select label=App que responderá neste domínio |  | ok | selected "flow-deck" in label=App que responderá neste domínio | 8 |
| 23 | click role=button[name="Revalidar"] |  | ok | click role=button[name="Revalidar"] | 52 |
| 24 | expect |  | ok | role=button[name="Conectar domínio"] is enabled | 359 |
| 25 | click role=button[name="Conectar domínio"] |  | ok | click role=button[name="Conectar domínio"] | 144 |
| 26 | expect |  | ok | "Domínio conectado" found 2× | 7 |
| 27 | screenshot |  | ok | screenshot sso-two-domains-step-27-segundo-apex-conectado.png | 103 |
| 28 | goto |  | ok | navigated to https://flow-deck.127-0-0-1.sslip.io/ | 57 |
| 29 | eval | AC-ASE-16 | ok | eval → primeiro_app=preenchido | 19 |
| 30 | wait role=button[name="Entrar"] |  | ok | role=button[name="Entrar"] is visible | 171 |
| 31 | expect | AC-ASE-16 | ok | url is https://auth.127-0-0-1.sslip.io/sso/login | 0 |
| 32 | fill label=Email[exact] |  | ok | filled label=Email[exact] with "operador.simulacao@flow-deck.test" | 10 |
| 33 | fill label=Senha[exact] |  | ok | filled label=Senha[exact] with (masked) | 8 |
| 34 | click role=button[name="Entrar"] | AC-ASE-16 | ok | click role=button[name="Entrar"] | 253 |
| 35 | wait |  | ok | url is https://flow-deck.127-0-0-1.sslip.io/ | 0 |
| 36 | wait |  | ok | waited 2500ms | 2511 |
| 37 | eval | AC-ASE-16 | ok | eval → token=sim refresh=sim vinculo=primeiro-app | 4 |
| 38 | eval | AC-ASE-17 | ok | eval → cookie_do_auth=false cookies_do_app=aioson_locale | 1 |
| 39 | goto |  | ok | navigated to https://auth.127-0-0-1.sslip.io/auth/apps | 49 |
| 40 | eval | AC-ASE-16 | ok | eval → segundo_app=conhecido | 8 |
| 41 | wait | AC-ASE-16 | ok | url is https://loja.127.0.0.1.nip.io/ | 217 |
| 42 | eval | AC-ASE-16 | ok | eval → token=sim vinculo=segundo-app pessoa=a-mesma | 15 |
| 43 | eval | AC-ASE-17 | ok | eval → cookie_do_auth=false sessao_do_primeiro_app=ausente | 2 |
| 44 | screenshot |  | ok | screenshot sso-two-domains-step-44-segundo-app-sem-nova-senha.png | 155 |
| 45 | goto |  | ok | navigated to https://auth.127-0-0-1.sslip.io/auth/apps | 75 |
| 46 | eval | AC-ASE-17 | ok | eval → origem_do_outro_app=403:redirect_uri_not_allowed sufixo_parecido=403:redirect_uri_not_allowed | 47 |
| 47 | eval | AC-ASE-17 | ok | eval → sessao_no_auth=true visivel_ao_script=false | 10 |
| 48 | screenshot |  | ok | screenshot sso-two-domains-step-48-sessao-unica-no-host-do-auth.png | 122 |

## Console: 6 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 501 ()
- [error] Failed to load resource: the server responded with a status of 501 ()
- [error] Failed to load resource: the server responded with a status of 501 ()
- [error] Failed to load resource: the server responded with a status of 501 ()
- [error] Failed to load resource: the server responded with a status of 403 ()
- [error] Failed to load resource: the server responded with a status of 403 ()

## Network: 128 requests, 12 failed

