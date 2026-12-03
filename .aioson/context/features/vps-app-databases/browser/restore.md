# Browser walkthrough — restore

- Verdict: **PASS** (42/42 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/vps-app-databases/restore.json (sha256 a7ffc13a0293)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-app-databases/restore.json --url=http://127.0.0.1:13003 --slug=vps-app-databases`
- Artifacts: the folder holds this run only (2 file(s), 0 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-19 | PASS | 10, 11, 16, 18, 19, 20, 21, 22, 23, 24, 25, 27, 30 |  |
| AC-VAD-20 | PASS | 39, 40, 41 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200
- State change: role=button[name="Fazer cópia agora"][exact] is enabled; text of css=[data-app-copies] li>>first (1): "03/12/2026, 03:28Manual5.028 bytesBaixarRestaurar"; css=[data-restore-warnings] li count = 4; css=dialog[open] [data-reauth-field="secret"] is visible; text of css=dialog[open] [data-reauth-error="name"] (1): "O nome não confere. Digite loja_pg."; text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app"; text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app"; text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app"; text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app"; css=[data-restore-result="succeeded"] is visible; css=[data-restore-step][data-state="done"] count = 4; text of css=[data-restore-result="succeeded"] (1): "Pronto. Loja PG voltou para a cópia loja_pg-20261203-032756Z.dump. O Play guardou loja_pg-20261203-032803Z.dump como a c…"; text of css=[data-copy-reason="before_restore"]>>first (1): "03/12/2026, 00:38Antes de restaurar5.028 bytesBaixarRestaurar"; text of css=[data-copy-reason="before_restore"]>>first (1): "03/12/2026, 03:28Antes de restaurar5.028 bytesBaixar"; url is http://127.0.0.1:13003/login; url is http://127.0.0.1:13003/apps; "Só o dono da instalação pode restaurar cópias." found 1×; role=button[name="Restaurar"][exact] count = 0; role=button[name="Baixar"][exact]>>first is visible
- Visible result: url contains "/^(?!.*\/login).+$/"; enabled: role=button[name="Fazer cópia agora"][exact]; css=[data-app-copies] li>>first contains "Manual"; css=[data-restore-warnings] li = 4; visible: css=dialog[open] [data-reauth-field="secret"]; css=dialog[open] [data-reauth-error="name"] contains "O nome não confere."; css=[data-restore-steps] contains "Copiando o banco atual"; css=[data-restore-steps] contains "Parando o app"; css=[data-restore-steps] contains "Restaurando"; css=[data-restore-steps] contains "Ligando o app"; visible: css=[data-restore-result="succeeded"]; css=[data-restore-step][data-state="done"] = 4; css=[data-restore-result="succeeded"] contains "Pronto."; css=[data-copy-reason="before_restore"]>>first contains "Antes de restaurar"; css=[data-copy-reason="before_restore"]>>first contains "Antes de restaurar"; url contains "/\/login/"; url contains "/^(?!.*\/login).+$/"; page shows "Só o dono da instalação pode restaurar cópias."; role=button[name="Restaurar"][exact] = 0; visible: role=button[name="Baixar"][exact]>>first

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 5103 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 164 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 16 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 104 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 5582 |
| 5 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 628 |
| 6 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 2917 |
| 7 | expect |  | ok | role=button[name="Fazer cópia agora"][exact] is enabled | 3947 |
| 8 | click role=button[name="Fazer cópia agora"][exact] |  | ok | click role=button[name="Fazer cópia agora"][exact] | 256 |
| 9 | expect css=[data-app-copies] li>>first |  | ok | text of css=[data-app-copies] li>>first (1): "03/12/2026, 03:28Manual5.028 bytesBaixarRestaurar" | 7023 |
| 10 | click role=button[name="Restaurar"][exact]>>first | AC-VAD-19 | ok | click role=button[name="Restaurar"][exact]>>first | 70 |
| 11 | expect css=[data-restore-warnings] li | AC-VAD-19 | ok | css=[data-restore-warnings] li count = 4 | 4 |
| 12 | expect |  | ok | css=dialog[open] [data-reauth-field="secret"] is visible | 3 |
| 13 | fill css=dialog[open] [data-reauth-field="name"] |  | ok | filled css=dialog[open] [data-reauth-field="name"] with "wrong" | 8 |
| 14 | fill css=dialog[open] [data-reauth-field="secret"] |  | ok | filled css=dialog[open] [data-reauth-field="secret"] with (masked) | 12 |
| 15 | click css=dialog[open] [data-reauth-submit] |  | ok | click css=dialog[open] [data-reauth-submit] | 39 |
| 16 | expect css=dialog[open] [data-reauth-error="name"] | AC-VAD-19 | ok | text of css=dialog[open] [data-reauth-error="name"] (1): "O nome não confere. Digite loja_pg." | 3 |
| 17 | fill css=dialog[open] [data-reauth-field="name"] |  | ok | filled css=dialog[open] [data-reauth-field="name"] with "loja_pg" | 12 |
| 18 | click css=dialog[open] [data-reauth-submit] | AC-VAD-19 | ok | click css=dialog[open] [data-reauth-submit] | 355 |
| 19 | expect css=[data-restore-steps] | AC-VAD-19 | ok | text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app" | 3 |
| 20 | expect css=[data-restore-steps] | AC-VAD-19 | ok | text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app" | 2 |
| 21 | expect css=[data-restore-steps] | AC-VAD-19 | ok | text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app" | 3 |
| 22 | expect css=[data-restore-steps] | AC-VAD-19 | ok | text of css=[data-restore-steps] (1): "Copiando o banco atualParando o appRestaurandoLigando o app" | 2 |
| 23 | expect | AC-VAD-19 | ok | css=[data-restore-result="succeeded"] is visible | 40817 |
| 24 | expect css=[data-restore-step][data-state="done"] | AC-VAD-19 | ok | css=[data-restore-step][data-state="done"] count = 4 | 2 |
| 25 | expect css=[data-restore-result="succeeded"] | AC-VAD-19 | ok | text of css=[data-restore-result="succeeded"] (1): "Pronto. Loja PG voltou para a cópia loja_pg-20261203-032756Z.dump. O Play guardou loja_pg-20261203-032803Z.dump como a c…" | 3 |
| 26 | click role=button[name="Fechar"][exact] |  | ok | click role=button[name="Fechar"][exact] | 47 |
| 27 | expect css=[data-copy-reason="before_restore"]>>first | AC-VAD-19 | ok | text of css=[data-copy-reason="before_restore"]>>first (1): "03/12/2026, 00:38Antes de restaurar5.028 bytesBaixarRestaurar" | 5 |
| 28 | reload |  | ok | reloaded | 336 |
| 29 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 372 |
| 30 | expect css=[data-copy-reason="before_restore"]>>first | AC-VAD-19 | ok | text of css=[data-copy-reason="before_restore"]>>first (1): "03/12/2026, 03:28Antes de restaurar5.028 bytesBaixar" | 136 |
| 31 | click role=button[name="Sair"][exact]>>first |  | ok | click role=button[name="Sair"][exact]>>first | 45 |
| 32 | expect |  | ok | url is http://127.0.0.1:13003/login | 435 |
| 33 | fill label=Email |  | ok | filled label=Email with (masked) | 9 |
| 34 | fill label=Password |  | ok | filled label=Password with (masked) | 8 |
| 35 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 42 |
| 36 | expect |  | ok | url is http://127.0.0.1:13003/apps | 1961 |
| 37 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 187 |
| 38 | click css=[data-workbench-section="copies"] |  | ok | click css=[data-workbench-section="copies"] | 870 |
| 39 | expect | AC-VAD-20 | ok | "Só o dono da instalação pode restaurar cópias." found 1× | 222 |
| 40 | expect role=button[name="Restaurar"][exact] | AC-VAD-20 | ok | role=button[name="Restaurar"][exact] count = 0 | 9 |
| 41 | expect | AC-VAD-20 | ok | role=button[name="Baixar"][exact]>>first is visible | 5 |

## Network: 200 requests, 4 failed

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
