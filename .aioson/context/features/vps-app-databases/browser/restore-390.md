# Browser walkthrough — restore-390

- Verdict: **PASS** (42/42 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Google Chrome (installed, channel=chrome) 158.0.8127.107
- Script: D:/WSL/vps-app-databases-evidence/phase7/restore-390.walkthrough.json (sha256 4102a2bf4465)
- Replay: `aioson browser:run . --script=D:/WSL/vps-app-databases-evidence/phase7/restore-390.walkthrough.json --url=http://127.0.0.1:13003 --slug=vps-app-databases --browser=chrome`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-19 | PASS | 10, 11, 16, 18, 19, 20, 21, 22, 23, 24, 25, 27, 30 |  |
| AC-VAD-20 | PASS | 39, 40, 41 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200
- State change: role=button[name="Fazer cópia agora"][exact] is enabled; text of css=[data-app-copies] li>>first (1): "03/12/2026, 17:48Manual5.022 bytesBaixarRestaurar"; css=[data-restore-warnings] li count = 4; css=dialog[open] [data-reauth-field="secret"] is visible; text of css=dialog[open] [data-reauth-error="name"] (1): "O nome não confere. Digite loja_pg."; text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app"; text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app"; text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app"; text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app"; css=[data-restore-result="succeeded"] is visible; css=[data-restore-step][data-state="done"] count = 4; text of css=[data-restore-result="succeeded"] (1): "Pronto. Loja PG voltou para a cópia loja_pg-20261203-174846Z.dump. O Play guardou loja_pg-20261203-174847Z.dump como a c…"; text of css=[data-copy-reason="before_restore"]>>first (1): "03/12/2026, 17:48Antes de restaurar5.022 bytesBaixarRestaurar"; text of css=[data-copy-reason="before_restore"]>>first (1): "03/12/2026, 17:48Antes de restaurar5.022 bytesBaixarRestaurar"; url is http://127.0.0.1:13003/login; url is http://127.0.0.1:13003/apps; "Só o dono da instalação pode restaurar cópias." found 1×; role=button[name="Restaurar"][exact] count = 0; role=button[name="Baixar"][exact]>>first is visible
- Visible result: url contains "/^(?!.*\/login).+$/"; enabled: role=button[name="Fazer cópia agora"][exact]; css=[data-app-copies] li>>first contains "Manual"; css=[data-restore-warnings] li = 4; visible: css=dialog[open] [data-reauth-field="secret"]; css=dialog[open] [data-reauth-error="name"] contains "O nome não confere."; css=[data-restore-steps] contains "Copiando o banco atual"; css=[data-restore-steps] contains "Parando o app"; css=[data-restore-steps] contains "Restaurando"; css=[data-restore-steps] contains "Ligando o app"; visible: css=[data-restore-result="succeeded"]; css=[data-restore-step][data-state="done"] = 4; css=[data-restore-result="succeeded"] contains "Pronto."; css=[data-copy-reason="before_restore"]>>first contains "Antes de restaurar"; css=[data-copy-reason="before_restore"]>>first contains "Antes de restaurar"; url contains "/\/login/"; url contains "/^(?!.*\/login).+$/"; page shows "Só o dono da instalação pode restaurar cópias."; role=button[name="Restaurar"][exact] = 0; visible: role=button[name="Baixar"][exact]>>first

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 554 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 35 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 26 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 92 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 216 |
| 5 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 240 |
| 6 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 257 |
| 7 | expect |  | ok | role=button[name="Fazer cópia agora"][exact] is enabled | 117 |
| 8 | click role=button[name="Fazer cópia agora"][exact] |  | ok | click role=button[name="Fazer cópia agora"][exact] | 367 |
| 9 | expect css=[data-app-copies] li>>first |  | ok | text of css=[data-app-copies] li>>first (1): "03/12/2026, 17:48Manual5.022 bytesBaixarRestaurar" | 126 |
| 10 | click role=button[name="Restaurar"][exact]>>first | AC-VAD-19 | ok | click role=button[name="Restaurar"][exact]>>first | 48 |
| 11 | expect css=[data-restore-warnings] li | AC-VAD-19 | ok | css=[data-restore-warnings] li count = 4 | 3 |
| 12 | expect |  | ok | css=dialog[open] [data-reauth-field="secret"] is visible | 2 |
| 13 | fill css=dialog[open] [data-reauth-field="name"] |  | ok | filled css=dialog[open] [data-reauth-field="name"] with "wrong" | 7 |
| 14 | fill css=dialog[open] [data-reauth-field="secret"] |  | ok | filled css=dialog[open] [data-reauth-field="secret"] with (masked) | 73 |
| 15 | click css=dialog[open] [data-reauth-submit] |  | ok | click css=dialog[open] [data-reauth-submit] | 39 |
| 16 | expect css=dialog[open] [data-reauth-error="name"] | AC-VAD-19 | ok | text of css=dialog[open] [data-reauth-error="name"] (1): "O nome não confere. Digite loja_pg." | 2 |
| 17 | fill css=dialog[open] [data-reauth-field="name"] |  | ok | filled css=dialog[open] [data-reauth-field="name"] with "loja_pg" | 8 |
| 18 | click css=dialog[open] [data-reauth-submit] | AC-VAD-19 | ok | click css=dialog[open] [data-reauth-submit] | 246 |
| 19 | expect css=[data-restore-steps] | AC-VAD-19 | ok | text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app" | 5 |
| 20 | expect css=[data-restore-steps] | AC-VAD-19 | ok | text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app" | 2 |
| 21 | expect css=[data-restore-steps] | AC-VAD-19 | ok | text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app" | 3 |
| 22 | expect css=[data-restore-steps] | AC-VAD-19 | ok | text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app" | 3 |
| 23 | expect | AC-VAD-19 | ok | css=[data-restore-result="succeeded"] is visible | 21794 |
| 24 | expect css=[data-restore-step][data-state="done"] | AC-VAD-19 | ok | css=[data-restore-step][data-state="done"] count = 4 | 1 |
| 25 | expect css=[data-restore-result="succeeded"] | AC-VAD-19 | ok | text of css=[data-restore-result="succeeded"] (1): "Pronto. Loja PG voltou para a cópia loja_pg-20261203-174846Z.dump. O Play guardou loja_pg-20261203-174847Z.dump como a c…" | 2 |
| 26 | click role=button[name="Fechar"][exact] |  | ok | click role=button[name="Fechar"][exact] | 39 |
| 27 | expect css=[data-copy-reason="before_restore"]>>first | AC-VAD-19 | ok | text of css=[data-copy-reason="before_restore"]>>first (1): "03/12/2026, 17:48Antes de restaurar5.022 bytesBaixarRestaurar" | 2 |
| 28 | reload |  | ok | reloaded | 319 |
| 29 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 376 |
| 30 | expect css=[data-copy-reason="before_restore"]>>first | AC-VAD-19 | ok | text of css=[data-copy-reason="before_restore"]>>first (1): "03/12/2026, 17:48Antes de restaurar5.022 bytesBaixarRestaurar" | 131 |
| 31 | click role=button[name="Sair"][exact]>>first |  | ok | click role=button[name="Sair"][exact]>>first | 35 |
| 32 | expect |  | ok | url is http://127.0.0.1:13003/login | 102 |
| 33 | fill label=Email |  | ok | filled label=Email with (masked) | 9 |
| 34 | fill label=Password |  | ok | filled label=Password with (masked) | 21 |
| 35 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 36 |
| 36 | expect |  | ok | url is http://127.0.0.1:13003/apps | 212 |
| 37 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 193 |
| 38 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 261 |
| 39 | expect | AC-VAD-20 | ok | "Só o dono da instalação pode restaurar cópias." found 1× | 213 |
| 40 | expect role=button[name="Restaurar"][exact] | AC-VAD-20 | ok | role=button[name="Restaurar"][exact] count = 0 | 6 |
| 41 | expect | AC-VAD-20 | ok | role=button[name="Baixar"][exact]>>first is visible | 3 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
Also refused, with no page seen asking, usually the browser's own traffic: clients2.google.com, www.gstatic.com, www.google.com, accounts.google.com, content-autofill.googleapis.com, update.googleapis.com

