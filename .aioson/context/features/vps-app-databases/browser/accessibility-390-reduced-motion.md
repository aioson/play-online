# Browser walkthrough — accessibility-390-reduced-motion

- Verdict: **PASS** (75/75 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Google Chrome (installed, channel=chrome) 158.0.8127.107
- Script: D:/WSL/vps-app-databases-evidence/phase7/accessibility-390-reduced-motion.walkthrough.json (sha256 33413988e476)
- Replay: `aioson browser:run . --script=D:/WSL/vps-app-databases-evidence/phase7/accessibility-390-reduced-motion.walkthrough.json --url=http://127.0.0.1:13003 --slug=vps-app-databases --browser=chrome`
- Scenario: 0 request(s) sent as the outside system, 4 loop item(s), Jev judgments 0 pass / 0 fail / 0 concern / 0 skipped

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-34 | PASS | 5, 11, 22.1.2, 22.1.3, 22.1.5, 22.1.7, 22.1.9, 22.2.2, 22.2.3, 22.2.5, 22.2.7, 22.2.9, 22.3.2, 22.3.3, 22.3.5, 22.3.7, 22.3.9, 22.4.2, 22.4.3, 22.4.5, 22.4.7, 22.4.9, 24, 27, 33 |  |
| AC-VAD-32 | PASS | 7, 10, 12, 13, 14, 17, 19, 28, 29 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/workbench → 200; POST http://127.0.0.1:13003/services → 200
- State change: eval → true; "Bancos dos apps" found 2×; eval → undefined; "Bancada pela rede do app" found 1×; eval → true; text of css=[data-workbench-reach] (1): "InternetFechado. Nenhuma porta abertaDentro da VPSBancada pela rede do appPelo Play no computadorTúnel SSH, só enquanto …"; eval → Consultar, Cópias, Credencial; eval → true; eval → dark; role=button[name=/^Tema (claro|escuro)$/] is enabled; eval → true; css=[data-workbench-reach] is visible; css=dialog[open] [data-reauth-dialog] is visible; eval → true; eval → true; eval → true; css=dialog[open] is not visible; css=dialog[open] [data-reauth-dialog] is visible; eval → true; eval → true; eval → true; css=dialog[open] is not visible; css=dialog[open] [data-reauth-dialog] is visible; eval → true; eval → true; eval → true; css=dialog[open] is not visible; css=dialog[open] [data-reauth-dialog] is visible; eval → true; eval → true; eval → true; css=dialog[open] is not visible; text of css=[data-workbench-state=stopped][role=status] (1): "O banco de DB Probe está paradoA Bancada abre quando o banco voltar. O estado dele aparece em Serviços.Ver em Serviços"; url is http://127.0.0.1:13003/services; text of css=[data-container=aioson-app-db-probe-db][data-service-state=stopped] [role=status] (1): "Parado"; css=[data-memory-summary] is visible; eval → true; eval → undefined; css=[data-memory-summary] is visible; eval → true
- Visible result: url contains "/^(?!.*\/login).+$/"; page shows "Bancos dos apps"; page shows "Bancada pela rede do app"; css=[data-workbench-reach] contains "Fechado. Nenhuma porta aberta"; enabled: role=button[name=/^Tema (claro|escuro)$/]; visible: css=[data-workbench-reach]; visible: css=dialog[open] [data-reauth-dialog]; hidden: css=dialog[open]; visible: css=dialog[open] [data-reauth-dialog]; hidden: css=dialog[open]; visible: css=dialog[open] [data-reauth-dialog]; hidden: css=dialog[open]; visible: css=dialog[open] [data-reauth-dialog]; hidden: css=dialog[open]; css=[data-workbench-state=stopped][role=status] contains "está parado"; url contains "/\/services$/"; css=[data-container=aioson-app-db-probe-db][data-service-state=stopped] [role=status] contains "Parado"; visible: css=[data-memory-summary]; visible: css=[data-memory-summary]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 586 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 38 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 30 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 89 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 223 |
| 5 | eval | AC-VAD-34 | ok | eval → true | 6 |
| 6 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 225 |
| 7 | expect | AC-VAD-32 | ok | "Bancos dos apps" found 2× | 255 |
| 8 | eval |  | ok | eval → undefined | 2 |
| 9 | click css=[data-workbench-database="app:loja-pg"] |  | ok | click css=[data-workbench-database="app:loja-pg"] | 151 |
| 10 | expect | AC-VAD-32 | ok | "Bancada pela rede do app" found 1× | 3 |
| 11 | eval | AC-VAD-34 | ok | eval → true | 1 |
| 12 | expect css=[data-workbench-reach] | AC-VAD-32 | ok | text of css=[data-workbench-reach] (1): "InternetFechado. Nenhuma porta abertaDentro da VPSBancada pela rede do appPelo Play no computadorTúnel SSH, só enquanto …" | 13 |
| 13 | eval | AC-VAD-32 | ok | eval → Consultar, Cópias, Credencial | 2 |
| 14 | eval | AC-VAD-32 | ok | eval → true | 0 |
| 15 | screenshot |  | ok | screenshot accessibility-390-reduced-motion-step-15-workbench-before-theme.png | 50 |
| 16 | eval |  | ok | eval → dark | 1 |
| 17 | click role=button[name=/^Tema (claro|escuro)$/] | AC-VAD-32 | ok | click role=button[name=/^Tema (claro\|escuro)$/] | 147 |
| 18 | expect |  | ok | role=button[name=/^Tema (claro\|escuro)$/] is enabled | 51 |
| 19 | eval | AC-VAD-32 | ok | eval → true | 19 |
| 20 | expect |  | ok | css=[data-workbench-reach] is visible | 12 |
| 21 | screenshot |  | ok | screenshot accessibility-390-reduced-motion-step-21-workbench-after-theme.png | 36 |
| 22 | each |  | ok | 4/4 item(s) run, every step ok | 913 |
| 22.1.0 [query css=[data-workbench-action=unlock]] | click css=[data-workbench-section={{modal.section}}] |  | ok | click css=[data-workbench-section=query] | 26 |
| 22.1.1 [query css=[data-workbench-action=unlock]] | click {{modal.trigger}} |  | ok | click css=[data-workbench-action=unlock] | 34 |
| 22.1.2 [query css=[data-workbench-action=unlock]] | expect | AC-VAD-34 | ok | css=dialog[open] [data-reauth-dialog] is visible | 105 |
| 22.1.3 [query css=[data-workbench-action=unlock]] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 22.1.4 [query css=[data-workbench-action=unlock]] | press |  | ok | pressed Tab | 21 |
| 22.1.5 [query css=[data-workbench-action=unlock]] | eval | AC-VAD-34 | ok | eval → true | 3 |
| 22.1.6 [query css=[data-workbench-action=unlock]] | press |  | ok | pressed Shift+Tab | 3 |
| 22.1.7 [query css=[data-workbench-action=unlock]] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 22.1.8 [query css=[data-workbench-action=unlock]] | press |  | ok | pressed Escape | 8 |
| 22.1.9 [query css=[data-workbench-action=unlock]] | expect | AC-VAD-34 | ok | css=dialog[open] is not visible | 4 |
| 22.2.0 [copies role=button[name="Restaurar"][exa…] | click css=[data-workbench-section={{modal.section}}] |  | ok | click css=[data-workbench-section=copies] | 41 |
| 22.2.1 [copies role=button[name="Restaurar"][exa…] | click {{modal.trigger}} |  | ok | click role=button[name="Restaurar"][exact]>>first | 220 |
| 22.2.2 [copies role=button[name="Restaurar"][exa…] | expect | AC-VAD-34 | ok | css=dialog[open] [data-reauth-dialog] is visible | 1 |
| 22.2.3 [copies role=button[name="Restaurar"][exa…] | eval | AC-VAD-34 | ok | eval → true | 4 |
| 22.2.4 [copies role=button[name="Restaurar"][exa…] | press |  | ok | pressed Tab | 3 |
| 22.2.5 [copies role=button[name="Restaurar"][exa…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 22.2.6 [copies role=button[name="Restaurar"][exa…] | press |  | ok | pressed Shift+Tab | 3 |
| 22.2.7 [copies role=button[name="Restaurar"][exa…] | eval | AC-VAD-34 | ok | eval → true | 0 |
| 22.2.8 [copies role=button[name="Restaurar"][exa…] | press |  | ok | pressed Escape | 6 |
| 22.2.9 [copies role=button[name="Restaurar"][exa…] | expect | AC-VAD-34 | ok | css=dialog[open] is not visible | 3 |
| 22.3.0 [credential role=button[name="Mostrar cre…] | click css=[data-workbench-section={{modal.section}}] |  | ok | click css=[data-workbench-section=credential] | 40 |
| 22.3.1 [credential role=button[name="Mostrar cre…] | click {{modal.trigger}} |  | ok | click role=button[name="Mostrar credencial do app"][exact] | 52 |
| 22.3.2 [credential role=button[name="Mostrar cre…] | expect | AC-VAD-34 | ok | css=dialog[open] [data-reauth-dialog] is visible | 114 |
| 22.3.3 [credential role=button[name="Mostrar cre…] | eval | AC-VAD-34 | ok | eval → true | 0 |
| 22.3.4 [credential role=button[name="Mostrar cre…] | press |  | ok | pressed Tab | 2 |
| 22.3.5 [credential role=button[name="Mostrar cre…] | eval | AC-VAD-34 | ok | eval → true | 2 |
| 22.3.6 [credential role=button[name="Mostrar cre…] | press |  | ok | pressed Shift+Tab | 5 |
| 22.3.7 [credential role=button[name="Mostrar cre…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 22.3.8 [credential role=button[name="Mostrar cre…] | press |  | ok | pressed Escape | 6 |
| 22.3.9 [credential role=button[name="Mostrar cre…] | expect | AC-VAD-34 | ok | css=dialog[open] is not visible | 1 |
| 22.4.0 [credential role=button[name="Trocar senh…] | click css=[data-workbench-section={{modal.section}}] |  | ok | click css=[data-workbench-section=credential] | 27 |
| 22.4.1 [credential role=button[name="Trocar senh…] | click {{modal.trigger}} |  | ok | click role=button[name="Trocar senha"][exact] | 49 |
| 22.4.2 [credential role=button[name="Trocar senh…] | expect | AC-VAD-34 | ok | css=dialog[open] [data-reauth-dialog] is visible | 105 |
| 22.4.3 [credential role=button[name="Trocar senh…] | eval | AC-VAD-34 | ok | eval → true | 0 |
| 22.4.4 [credential role=button[name="Trocar senh…] | press |  | ok | pressed Tab | 2 |
| 22.4.5 [credential role=button[name="Trocar senh…] | eval | AC-VAD-34 | ok | eval → true | 1 |
| 22.4.6 [credential role=button[name="Trocar senh…] | press |  | ok | pressed Shift+Tab | 2 |
| 22.4.7 [credential role=button[name="Trocar senh…] | eval | AC-VAD-34 | ok | eval → true | 2 |
| 22.4.8 [credential role=button[name="Trocar senh…] | press |  | ok | pressed Escape | 5 |
| 22.4.9 [credential role=button[name="Trocar senh…] | expect | AC-VAD-34 | ok | css=dialog[open] is not visible | 1 |
| 23 | goto |  | ok | navigated to http://127.0.0.1:13003/workbench | 194 |
| 24 | expect css=[data-workbench-state=stopped][role=status] | AC-VAD-34 | ok | text of css=[data-workbench-state=stopped][role=status] (1): "O banco de DB Probe está paradoA Bancada abre quando o banco voltar. O estado dele aparece em Serviços.Ver em Serviços" | 348 |
| 25 | click role=link[name="Ver em Serviços"] |  | ok | click role=link[name="Ver em Serviços"] | 48 |
| 26 | expect |  | ok | url is http://127.0.0.1:13003/services | 2726 |
| 27 | expect css=[data-container=aioson-app-db-probe-db][data-service-sta… | AC-VAD-34 | ok | text of css=[data-container=aioson-app-db-probe-db][data-service-state=stopped] [role=status] (1): "Parado" | 2 |
| 28 | expect | AC-VAD-32 | ok | css=[data-memory-summary] is visible | 1 |
| 29 | eval | AC-VAD-32 | ok | eval → true | 1 |
| 30 | eval |  | ok | eval → undefined | 1 |
| 31 | click role=button[name="Ler de novo"] |  | ok | click role=button[name="Ler de novo"] | 2085 |
| 32 | expect |  | ok | css=[data-memory-summary] is visible | 2 |
| 33 | eval | AC-VAD-34 | ok | eval → true | 1 |
| 34 | screenshot |  | ok | screenshot accessibility-390-reduced-motion-step-34-services.png | 24 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
Also refused, with no page seen asking, usually the browser's own traffic: clients2.google.com, www.gstatic.com, www.google.com, accounts.google.com, content-autofill.googleapis.com, update.googleapis.com

