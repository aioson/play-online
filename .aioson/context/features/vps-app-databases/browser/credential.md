# Browser walkthrough — credential

- Verdict: **PASS** (38/38 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/vps-app-databases/credential.json (sha256 035ccdbfe52b)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-app-databases/credential.json --url=http://127.0.0.1:13003 --slug=vps-app-databases`
- Artifacts: the folder holds this run only (2 file(s), 4 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-07 | PASS | 7, 15, 16 |  |
| AC-VAD-11 | PASS | 11, 26 |  |
| AC-VAD-10 | PASS | 20, 21, 23, 24, 30, 33, 34, 37 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200
- State change: role=button[name="Trocar senha"] is disabled; "Trocar esta senha interromperia o acesso do app." found 1×; "Neste app, o usuário do app é o administrador deste banco." found 1×; css=dialog[open] [data-reauth-dialog] is visible; "Senha da Bancada trocada." found 1×; css=dialog[open] [data-reauth-error="invalid"] is visible; css=[data-app-credential-result] is not visible; css=[data-app-credential-result] is visible; text of css=[data-app-password] (1): "••••••••••••"; text of css=[data-app-credential-result] (1): "Usuárioloja_pgCopiarSenha••••••••••••RevelarCopiarBancoloja_pgNeste app, o usuário do app é o administrador deste banco.…"; css=[data-app-credential-result] is not visible; css=[data-app-credential-result] is visible; text of css=[data-app-password] (1): "••••••••••••"; css=[data-app-credential-result] is not visible
- Visible result: url contains "/^(?!.*\/login).+$/"; disabled: role=button[name="Trocar senha"]; page shows "Trocar esta senha interromperia o acesso do app."; page shows "Neste app, o usuário do app é o administrador deste banco."; visible: css=dialog[open] [data-reauth-dialog]; page shows "Senha da Bancada trocada."; visible: css=dialog[open] [data-reauth-error="invalid"]; hidden: css=[data-app-credential-result]; visible: css=[data-app-credential-result]; css=[data-app-password] contains "••••"; css=[data-app-credential-result] contains "administrador deste banco"; hidden: css=[data-app-credential-result]; visible: css=[data-app-credential-result]; css=[data-app-password] contains "••••"; hidden: css=[data-app-credential-result]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 3130 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 148 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 14 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 101 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 7506 |
| 5 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 6695 |
| 6 | click css=[data-workbench-section="credential"] |  | ok | click css=[data-workbench-section="credential"] | 12666 |
| 7 | expect | AC-VAD-07 | ok | role=button[name="Trocar senha"] is disabled | 10 |
| 8 | expect |  | ok | "Trocar esta senha interromperia o acesso do app." found 1× | 3 |
| 9 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 962 |
| 10 | click css=[data-workbench-section="credential"] |  | ok | click css=[data-workbench-section="credential"] | 1387 |
| 11 | expect | AC-VAD-11 | ok | "Neste app, o usuário do app é o administrador deste banco." found 1× | 2 |
| 12 | click role=button[name="Trocar senha"] |  | ok | click role=button[name="Trocar senha"] | 1420 |
| 13 | expect |  | ok | css=dialog[open] [data-reauth-dialog] is visible | 340 |
| 14 | fill css=dialog[open] [data-reauth-field="secret"] |  | ok | filled css=dialog[open] [data-reauth-field="secret"] with (masked) | 11 |
| 15 | click css=dialog[open] [data-reauth-submit] | AC-VAD-07 | ok | click css=dialog[open] [data-reauth-submit] | 914 |
| 16 | expect | AC-VAD-07 | ok | "Senha da Bancada trocada." found 1× | 4 |
| 17 | click role=button[name="Mostrar credencial do app"] |  | ok | click role=button[name="Mostrar credencial do app"] | 24 |
| 18 | fill css=dialog[open] [data-reauth-field="secret"] |  | ok | filled css=dialog[open] [data-reauth-field="secret"] with (masked) | 86 |
| 19 | click css=dialog[open] [data-reauth-submit] |  | ok | click css=dialog[open] [data-reauth-submit] | 150 |
| 20 | expect | AC-VAD-10 | ok | css=dialog[open] [data-reauth-error="invalid"] is visible | 2 |
| 21 | expect | AC-VAD-10 | ok | css=[data-app-credential-result] is not visible | 3 |
| 22 | fill css=dialog[open] [data-reauth-field="secret"] |  | ok | filled css=dialog[open] [data-reauth-field="secret"] with (masked) | 9 |
| 23 | click css=dialog[open] [data-reauth-submit] | AC-VAD-10 | ok | click css=dialog[open] [data-reauth-submit] | 156 |
| 24 | expect | AC-VAD-10 | ok | css=[data-app-credential-result] is visible | 4 |
| 25 | expect css=[data-app-password] |  | ok | text of css=[data-app-password] (1): "••••••••••••" | 19 |
| 26 | expect css=[data-app-credential-result] | AC-VAD-11 | ok | text of css=[data-app-credential-result] (1): "Usuárioloja_pgCopiarSenha••••••••••••RevelarCopiarBancoloja_pgNeste app, o usuário do app é o administrador deste banco.…" | 3 |
| 27 | click role=button[name="Revelar"] |  | ok | click role=button[name="Revelar"] | 33 |
| 28 | click role=button[name="Ocultar"] |  | ok | click role=button[name="Ocultar"] | 45 |
| 29 | press role=button[name="Fechar"] |  | ok | pressed Escape on role=button[name="Fechar"] | 17 |
| 30 | expect | AC-VAD-10 | ok | css=[data-app-credential-result] is not visible | 2 |
| 31 | click role=button[name="Mostrar credencial do app"] |  | ok | click role=button[name="Mostrar credencial do app"] | 51 |
| 32 | fill css=dialog[open] [data-reauth-field="secret"] |  | ok | filled css=dialog[open] [data-reauth-field="secret"] with (masked) | 82 |
| 33 | click css=dialog[open] [data-reauth-submit] | AC-VAD-10 | ok | click css=dialog[open] [data-reauth-submit] | 147 |
| 34 | expect | AC-VAD-10 | ok | css=[data-app-credential-result] is visible | 2 |
| 35 | expect css=[data-app-password] |  | ok | text of css=[data-app-password] (1): "••••••••••••" | 2 |
| 36 | click role=button[name="Fechar"] |  | ok | click role=button[name="Fechar"] | 36 |
| 37 | expect | AC-VAD-10 | ok | css=[data-app-credential-result] is not visible | 1 |

## Network: 107 requests, 10 failed

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
