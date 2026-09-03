# Browser walkthrough — peles-do-painel

- Verdict: **PASS** (59/59 steps executed ok)
- Target: file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html (file, scope prototype)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/briefings/painel-peles/walkthrough-peles.json (sha256 36ff9a6d5899)
- Replay: `aioson browser:run . --script=.aioson/briefings/painel-peles/walkthrough-peles.json --file=.aioson/briefings/painel-peles/prototype.html --slug=painel-peles --prototype`
- Artifacts: the folder holds this run only (2 file(s), 134 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| PROM-PP-01 | PASS | 4 |  |
| PROM-PP-09 | PASS | 5, 40, 41 |  |
| PROM-PP-10 | PASS | 6 |  |
| PROM-PP-14 | PASS | 7, 8, 14, 15, 16, 17, 18, 19, 20, 22, 23, 24, 26 |  |
| PROM-PP-05 | PASS | 9, 42, 43 |  |
| PROM-PP-02 | PASS | 10 |  |
| PROM-PP-03 | PASS | 11 |  |
| PROM-PP-08 | PASS | 12, 56, 57 |  |
| PROM-PP-06 | PASS | 28, 29, 30, 31, 33, 34, 35, 36, 37 |  |
| PROM-PP-07 | PASS | 44, 47, 48, 49 |  |
| PROM-PP-04 | PASS | 51, 53 |  |

## Production-path smoke (derived)

- Entry: file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html
- Trigger: click role=button[name="Entendi"]
- Real boundary: (no boundary step proven)
- State change: eval → aioson; eval → dark; eval → #E8BA52; eval → 8; eval → papel; eval → Aioson; eval → aioson; eval → Aurora; eval → aurora; role=heading[name="Apps instalados"] is visible; eval → 4; "Online" found 10×; "Erro · crash-loop" found 1×; css=[data-aioson-id="card-deploy"] is visible; "3 entregas desde a última publicação" found 1×; role=heading[name=/Publicar em produção/] is visible; role=button[name="Publicar em produção"]>>last is disabled; eval → aioson/dark; eval → light; eval → #8A6512; role=heading[name="Contrato de tokens desta pele"] is visible; eval → 13; eval → 0; css=[data-aioson-id="lista-apps-vazia"] is visible; role=heading[name=/Entre com sua conta/] is visible; eval → #22C55E; eval → #0D1117
- Visible result: visible: role=dialog[name="O que dá para fazer aqui"]; hidden: role=dialog[name="O que dá para fazer aqui"]; visible: role=heading[name="Aparência"]; visible: role=radio[name=/Grafite/]; visible: role=radio[name=/Aurora/]; visible: role=radio[name=/Legado/]; hidden: css=[data-aioson-id="lista-apps"]; visible: css=[data-aioson-id="barra-previa"]; enabled: css=[data-aioson-id=acao-aplicar-pele]; disabled: css=[data-aioson-id=acao-aplicar-pele]; visible: role=heading[name="Apps instalados"]; page shows "Online"; page shows "Erro · crash-loop"; visible: css=[data-aioson-id="card-deploy"]; page shows "3 entregas desde a última publicação"; visible: role=heading[name=/Publicar em produção/]; disabled: role=button[name="Publicar em produção"]>>last; visible: role=heading[name="Contrato de tokens desta pele"]; visible: css=[data-aioson-id="lista-apps-vazia"]; visible: role=heading[name=/Entre com sua conta/]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html | 976 |
| 1 | expect |  | ok | role=dialog[name="O que dá para fazer aqui"] is visible | 69 |
| 2 | click role=button[name="Entendi"] |  | ok | click role=button[name="Entendi"] | 86 |
| 3 | expect |  | ok | role=dialog[name="O que dá para fazer aqui"] is not visible | 9 |
| 4 | eval | PROM-PP-01 | ok | eval → aioson | 9 |
| 5 | eval | PROM-PP-09 | ok | eval → dark | 1 |
| 6 | eval | PROM-PP-10 | ok | eval → #E8BA52 | 2 |
| 7 | click role=link[name="Configurações"] | PROM-PP-14 | ok | click role=link[name="Configurações"] | 90 |
| 8 | expect | PROM-PP-14 | ok | role=heading[name="Aparência"] is visible | 7 |
| 9 | eval | PROM-PP-05 | ok | eval → 8 | 24 |
| 10 | expect | PROM-PP-02 | ok | role=radio[name=/Grafite/] is visible | 12 |
| 11 | expect | PROM-PP-03 | ok | role=radio[name=/Aurora/] is visible | 8 |
| 12 | expect | PROM-PP-08 | ok | role=radio[name=/Legado/] is visible | 9 |
| 13 | expect |  | ok | css=[data-aioson-id="lista-apps"] is not visible | 10 |
| 14 | click css=[data-aioson-id="pele-papel"] | PROM-PP-14 | ok | click css=[data-aioson-id="pele-papel"] | 82 |
| 15 | expect | PROM-PP-14 | ok | css=[data-aioson-id="barra-previa"] is visible | 4 |
| 16 | expect | PROM-PP-14 | ok | css=[data-aioson-id=acao-aplicar-pele] is enabled | 9 |
| 17 | eval | PROM-PP-14 | ok | eval → papel | 6 |
| 18 | eval | PROM-PP-14 | ok | eval → Aioson | 6 |
| 19 | click css=[data-aioson-id="acao-cancelar-previa"] | PROM-PP-14 | ok | click css=[data-aioson-id="acao-cancelar-previa"] | 133 |
| 20 | eval | PROM-PP-14 | ok | eval → aioson | 7 |
| 21 | click css=[data-aioson-id="pele-aurora"] |  | ok | click css=[data-aioson-id="pele-aurora"] | 116 |
| 22 | click css=[data-aioson-id="acao-aplicar-pele"] | PROM-PP-14 | ok | click css=[data-aioson-id="acao-aplicar-pele"] | 102 |
| 23 | expect | PROM-PP-14 | ok | css=[data-aioson-id=acao-aplicar-pele] is disabled | 11 |
| 24 | eval | PROM-PP-14 | ok | eval → Aurora | 5 |
| 25 | reload |  | ok | reloaded | 139 |
| 26 | eval | PROM-PP-14 | ok | eval → aurora | 6 |
| 27 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html | 6 |
| 28 | expect | PROM-PP-06 | ok | role=heading[name="Apps instalados"] is visible | 45 |
| 29 | eval | PROM-PP-06 | ok | eval → 4 | 5 |
| 30 | expect | PROM-PP-06 | ok | "Online" found 10× | 11 |
| 31 | expect | PROM-PP-06 | ok | "Erro · crash-loop" found 1× | 11 |
| 32 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html | 4 |
| 33 | expect | PROM-PP-06 | ok | css=[data-aioson-id="card-deploy"] is visible | 32 |
| 34 | expect | PROM-PP-06 | ok | "3 entregas desde a última publicação" found 1× | 11 |
| 35 | click css=[data-aioson-id="acao-abrir-gate"] | PROM-PP-06 | ok | click css=[data-aioson-id="acao-abrir-gate"] | 86 |
| 36 | expect | PROM-PP-06 | ok | role=heading[name=/Publicar em produção/] is visible | 17 |
| 37 | expect | PROM-PP-06 | ok | role=button[name="Publicar em produção"]>>last is disabled | 13 |
| 38 | press |  | ok | pressed Escape | 15 |
| 39 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html | 6 |
| 40 | click css=[data-aioson-id="acao-restaurar-padrao"] | PROM-PP-09 | ok | click css=[data-aioson-id="acao-restaurar-padrao"] | 80 |
| 41 | eval | PROM-PP-09 | ok | eval → aioson/dark | 9 |
| 42 | click css=[data-aioson-id="acao-tema-topbar"] | PROM-PP-05 | ok | click css=[data-aioson-id="acao-tema-topbar"] | 93 |
| 43 | eval | PROM-PP-05 | ok | eval → light | 2 |
| 44 | eval | PROM-PP-07 | ok | eval → #8A6512 | 3 |
| 45 | click css=[data-aioson-id="acao-tema-topbar"] |  | ok | click css=[data-aioson-id="acao-tema-topbar"] | 89 |
| 46 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html | 13 |
| 47 | expect | PROM-PP-07 | ok | role=heading[name="Contrato de tokens desta pele"] is visible | 38 |
| 48 | eval | PROM-PP-07 | ok | eval → 13 | 9 |
| 49 | eval | PROM-PP-07 | ok | eval → 0 | 7 |
| 50 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html | 7 |
| 51 | expect | PROM-PP-04 | ok | css=[data-aioson-id="lista-apps-vazia"] is visible | 13 |
| 52 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html | 7 |
| 53 | expect | PROM-PP-04 | ok | role=heading[name=/Entre com sua conta/] is visible | 32 |
| 54 | screenshot |  | ok | screenshot peles-do-painel-step-54-login-na-pele-aioson.png | 136 |
| 55 | goto |  | ok | navigated to file:///C:/dev/aioson-play-online/.aioson/briefings/painel-peles/prototype.html | 6 |
| 56 | eval | PROM-PP-08 | ok | eval → #22C55E | 7 |
| 57 | eval | PROM-PP-08 | ok | eval → #0D1117 | 2 |
| 58 | screenshot |  | ok | screenshot peles-do-painel-step-58-painel-na-pele-legado.png | 94 |

