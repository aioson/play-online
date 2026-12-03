# Browser walkthrough — accessibility-1280

- Verdict: **PASS** (74/74 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Google Chrome (installed, channel=chrome) 158.0.8127.107
- Script: D:/WSL/vps-app-databases-evidence/phase7/accessibility-1280.walkthrough.json (sha256 c8e5c2dc142c)
- Replay: `aioson browser:run . --script=D:/WSL/vps-app-databases-evidence/phase7/accessibility-1280.walkthrough.json --url=http://127.0.0.1:13003 --slug=vps-app-databases --browser=chrome`
- Scenario: 0 request(s) sent as the outside system, 4 loop item(s), Jev judgments 0 pass / 0 fail / 0 concern / 0 skipped

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-32 | PASS | 6, 9, 11, 12, 13, 16, 18, 27, 28 |  |
| AC-VAD-34 | PASS | 10, 21.1.2, 21.1.3, 21.1.5, 21.1.7, 21.1.9, 21.2.2, 21.2.3, 21.2.5, 21.2.7, 21.2.9, 21.3.2, 21.3.3, 21.3.5, 21.3.7, 21.3.9, 21.4.2, 21.4.3, 21.4.5, 21.4.7, 21.4.9, 23, 26, 32 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/services → 200
- State change: "Bancos dos apps" found 2×; eval → undefined; "Bancada pela rede do app" found 1×; eval → true; text of css=[data-workbench-reach] (1): "InternetFechado. Nenhuma porta abertaDentro da VPSBancada pela rede do appPelo Play no computadorTúnel SSH, só enquanto …"; eval → Consultar, Cópias, Credencial; eval → true; eval → dark; role=button[name=/^Tema (claro|escuro)$/] is enabled; eval → true; css=[data-workbench-reach] is visible; css=dialog[open] [data-reauth-dialog] is visible; eval → true; eval → true; eval → true; css=dialog[open] is not visible; css=dialog[open] [data-reauth-dialog] is visible; eval → true; eval → true; eval → true; css=dialog[open] is not visible; css=dialog[open] [data-reauth-dialog] is visible; eval → true; eval → true; eval → true; css=dialog[open] is not visible; css=dialog[open] [data-reauth-dialog] is visible; eval → true; eval → true; eval → true; css=dialog[open] is not visible; text of css=[data-workbench-state=stopped][role=status] (1): "O banco de DB Probe está paradoA Bancada abre quando o banco voltar. O estado dele aparece em Serviços.Ver em Serviços"; url is http://127.0.0.1:13003/services; text of css=[data-container=aioson-app-db-probe-db][data-service-state=stopped] [role=status] (1): "Parado"; css=[data-memory-summary] is visible; eval → true; eval → undefined; css=[data-memory-summary] is visible; eval → true
- Visible result: url contains "/^(?!.*\/login).+$/"; page shows "Bancos dos apps"; page shows "Bancada pela rede do app"; css=[data-workbench-reach] contains "Fechado. Nenhuma porta aberta"; enabled: role=button[name=/^Tema (claro|escuro)$/]; visible: css=[data-workbench-reach]; visible: css=dialog[open] [data-reauth-dialog]; hidden: css=dialog[open]; visible: css=dialog[open] [data-reauth-dialog]; hidden: css=dialog[open]; visible: css=dialog[open] [data-reauth-dialog]; hidden: css=dialog[open]; visible: css=dialog[open] [data-reauth-dialog]; hidden: css=dialog[open]; css=[data-workbench-state=stopped][role=status] contains "está parado"; url contains "/\/services$/"; css=[data-container=aioson-app-db-probe-db][data-service-state=stopped] [role=status] contains "Parado"; visible: css=[data-memory-summary]; visible: css=[data-memory-summary]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 560 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 44 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 31 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 93 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 208 |
| 5 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 201 |
| 6 | expect | AC-VAD-32 | ok | "Bancos dos apps" found 2× | 248 |
| 7 | eval |  | ok | eval → undefined | 4 |
| 8 | click css=[data-workbench-database="app:loja-pg"] |  | ok | click css=[data-workbench-database="app:loja-pg"] | 147 |
| 9 | expect | AC-VAD-32 | ok | "Bancada pela rede do app" found 1× | 3 |
| 10 | eval | AC-VAD-34 | ok | eval → true | 1 |
| 11 | expect css=[data-workbench-reach] | AC-VAD-32 | ok | text of css=[data-workbench-reach] (1): "InternetFechado. Nenhuma porta abertaDentro da VPSBancada pela rede do appPelo Play no computadorTúnel SSH, só enquanto …" | 14 |
| 12 | eval | AC-VAD-32 | ok | eval → Consultar, Cópias, Credencial | 1 |
| 13 | eval | AC-VAD-32 | ok | eval → true | 1 |
| 14 | screenshot |  | ok | screenshot accessibility-1280-step-14-workbench-before-theme.png | 74 |
| 15 | eval |  | ok | eval → dark | 1 |
| 16 | click role=button[name=/^Tema (claro|escuro)$/] | AC-VAD-32 | ok | click role=button[name=/^Tema (claro\|escuro)$/] | 136 |
| 17 | expect |  | ok | role=button[name=/^Tema (claro\|escuro)$/] is enabled | 4 |
| 18 | eval | AC-VAD-32 | ok | eval → true | 0 |
| 19 | expect |  | ok | css=[data-workbench-reach] is visible | 2 |
| 20 | screenshot |  | ok | screenshot accessibility-1280-step-20-workbench-after-theme.png | 64 |
| 21 | each |  | ok | 4/4 item(s) run, every step ok | 890 |
| 21.1.0 [query css=[data-workbench-action=unlock]] | click css=[data-workbench-section={{modal.section}}] |  | ok | click css=[data-workbench-section=query] | 43 |
| 21.1.1 [query css=[data-workbench-action=unlock]] | click {{modal.trigger}} |  | ok | click css=[data-workbench-action=unlock] | 36 |
| 21.1.2 [query css=[data-workbench-action=unlock]] | expect | AC-VAD-34 | ok | css=dialog[open] [data-reauth-dialog] is visible | 114 |
| 21.1.3 [query css=[data-workbench-action=unlock]] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.1.4 [query css=[data-workbench-action=unlock]] | press |  | ok | pressed Tab | 20 |
| 21.1.5 [query css=[data-workbench-action=unlock]] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.1.6 [query css=[data-workbench-action=unlock]] | press |  | ok | pressed Shift+Tab | 3 |
| 21.1.7 [query css=[data-workbench-action=unlock]] | eval | AC-VAD-34 | ok | eval → true | 2 |
| 21.1.8 [query css=[data-workbench-action=unlock]] | press |  | ok | pressed Escape | 7 |
| 21.1.9 [query css=[data-workbench-action=unlock]] | expect | AC-VAD-34 | ok | css=dialog[open] is not visible | 1 |
| 21.2.0 [copies role=button[name="Restaurar"][exa…] | click css=[data-workbench-section={{modal.section}}] |  | ok | click css=[data-workbench-section=copies] | 32 |
| 21.2.1 [copies role=button[name="Restaurar"][exa…] | click {{modal.trigger}} |  | ok | click role=button[name="Restaurar"][exact]>>first | 218 |
| 21.2.2 [copies role=button[name="Restaurar"][exa…] | expect | AC-VAD-34 | ok | css=dialog[open] [data-reauth-dialog] is visible | 1 |
| 21.2.3 [copies role=button[name="Restaurar"][exa…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.2.4 [copies role=button[name="Restaurar"][exa…] | press |  | ok | pressed Tab | 2 |
| 21.2.5 [copies role=button[name="Restaurar"][exa…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.2.6 [copies role=button[name="Restaurar"][exa…] | press |  | ok | pressed Shift+Tab | 4 |
| 21.2.7 [copies role=button[name="Restaurar"][exa…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.2.8 [copies role=button[name="Restaurar"][exa…] | press |  | ok | pressed Escape | 5 |
| 21.2.9 [copies role=button[name="Restaurar"][exa…] | expect | AC-VAD-34 | ok | css=dialog[open] is not visible | 1 |
| 21.3.0 [credential role=button[name="Mostrar cre…] | click css=[data-workbench-section={{modal.section}}] |  | ok | click css=[data-workbench-section=credential] | 30 |
| 21.3.1 [credential role=button[name="Mostrar cre…] | click {{modal.trigger}} |  | ok | click role=button[name="Mostrar credencial do app"][exact] | 35 |
| 21.3.2 [credential role=button[name="Mostrar cre…] | expect | AC-VAD-34 | ok | css=dialog[open] [data-reauth-dialog] is visible | 112 |
| 21.3.3 [credential role=button[name="Mostrar cre…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.3.4 [credential role=button[name="Mostrar cre…] | press |  | ok | pressed Tab | 2 |
| 21.3.5 [credential role=button[name="Mostrar cre…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.3.6 [credential role=button[name="Mostrar cre…] | press |  | ok | pressed Shift+Tab | 2 |
| 21.3.7 [credential role=button[name="Mostrar cre…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.3.8 [credential role=button[name="Mostrar cre…] | press |  | ok | pressed Escape | 4 |
| 21.3.9 [credential role=button[name="Mostrar cre…] | expect | AC-VAD-34 | ok | css=dialog[open] is not visible | 2 |
| 21.4.0 [credential role=button[name="Trocar senh…] | click css=[data-workbench-section={{modal.section}}] |  | ok | click css=[data-workbench-section=credential] | 35 |
| 21.4.1 [credential role=button[name="Trocar senh…] | click {{modal.trigger}} |  | ok | click role=button[name="Trocar senha"][exact] | 38 |
| 21.4.2 [credential role=button[name="Trocar senh…] | expect | AC-VAD-34 | ok | css=dialog[open] [data-reauth-dialog] is visible | 114 |
| 21.4.3 [credential role=button[name="Trocar senh…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.4.4 [credential role=button[name="Trocar senh…] | press |  | ok | pressed Tab | 1 |
| 21.4.5 [credential role=button[name="Trocar senh…] | eval | AC-VAD-34 | ok | eval → true | 0 |
| 21.4.6 [credential role=button[name="Trocar senh…] | press |  | ok | pressed Shift+Tab | 3 |
| 21.4.7 [credential role=button[name="Trocar senh…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 21.4.8 [credential role=button[name="Trocar senh…] | press |  | ok | pressed Escape | 3 |
| 21.4.9 [credential role=button[name="Trocar senh…] | expect | AC-VAD-34 | ok | css=dialog[open] is not visible | 2 |
| 22 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 144 |
| 23 | expect css=[data-workbench-state=stopped][role=status] | AC-VAD-34 | ok | text of css=[data-workbench-state=stopped][role=status] (1): "O banco de DB Probe está paradoA Bancada abre quando o banco voltar. O estado dele aparece em Serviços.Ver em Serviços" | 357 |
| 24 | click role=link[name="Ver em Serviços"] |  | ok | click role=link[name="Ver em Serviços"] | 39 |
| 25 | expect |  | ok | url is http://127.0.0.1:13003/services | 2728 |
| 26 | expect css=[data-container=aioson-app-db-probe-db][data-service-sta… | AC-VAD-34 | ok | text of css=[data-container=aioson-app-db-probe-db][data-service-state=stopped] [role=status] (1): "Parado" | 3 |
| 27 | expect | AC-VAD-32 | ok | css=[data-memory-summary] is visible | 1 |
| 28 | eval | AC-VAD-32 | ok | eval → true | 1 |
| 29 | eval |  | ok | eval → undefined | 1 |
| 30 | click role=button[name="Ler de novo"] |  | ok | click role=button[name="Ler de novo"] | 1981 |
| 31 | expect |  | ok | css=[data-memory-summary] is visible | 2 |
| 32 | eval | AC-VAD-34 | ok | eval → true | 0 |
| 33 | screenshot |  | ok | screenshot accessibility-1280-step-33-services.png | 57 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
Also refused, with no page seen asking, usually the browser's own traffic: clients2.google.com, www.gstatic.com, www.google.com, accounts.google.com, content-autofill.googleapis.com, update.googleapis.com

