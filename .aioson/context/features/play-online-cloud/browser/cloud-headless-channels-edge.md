# Browser walkthrough — cloud-headless-channels-edge

- Verdict: **PASS** (26/26 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-phase2.json (sha256 d13ef7b717ae)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-phase2.json --slug=play-online-cloud`
- Artifacts: the folder holds this run only (9 file(s), 301 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-05 | PASS | 0, 1, 4, 7 |  |
| AC-CLOUD-06 | PASS | 8, 9, 10, 12, 13, 21 |  |
| AC-CLOUD-07 | PASS | 16, 17, 18, 23 |  |
| AC-CLOUD-14 | PASS | 22 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "cliente@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/apps; text of role=navigation[name="Primary"] (1): "AppsCatálogoDomíniosServiçosConfiguraçõesLogs"; role=link[name="Repositório"] count = 0; role=link[name="Conectar Repositório"] count = 0; "indisponível nesta instalação" found 1×; "CNAME" found 4×; "edge.simulacao.test" found 2×; "v0.1.0-smoke" found 2×; "edge.simulacao.test" found 1×
- Visible result: url contains "/login"; url contains "/apps"; role=navigation[name="Primary"] contains "Catálogo"; role=link[name="Repositório"] = 0; role=link[name="Conectar Repositório"] = 0; page shows "indisponível nesta instalação"; page shows "CNAME"; page shows "edge.simulacao.test"; page shows "v0.1.0-smoke"; page shows "edge.simulacao.test"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto | AC-CLOUD-05 | ok | navigated to https://play.127-0-0-1.sslip.io/ | 140 |
| 1 | expect | AC-CLOUD-05 | ok | url is https://play.127-0-0-1.sslip.io/login | 0 |
| 2 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "cliente@simulacao.test" | 29 |
| 3 | fill label=Password |  | ok | filled label=Password with (masked) | 7 |
| 4 | click role=button[name="Entrar"] | AC-CLOUD-05 | ok | click role=button[name="Entrar"] | 41 |
| 5 | wait |  | ok | waited 8000ms | 8011 |
| 6 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 61 |
| 7 | expect | AC-CLOUD-05 | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 8 | expect role=navigation[name="Primary"] | AC-CLOUD-06 | ok | text of role=navigation[name="Primary"] (1): "AppsCatálogoDomíniosServiçosConfiguraçõesLogs" | 20 |
| 9 | expect role=link[name="Repositório"] | AC-CLOUD-06 | ok | role=link[name="Repositório"] count = 0 | 19 |
| 10 | expect role=link[name="Conectar Repositório"] | AC-CLOUD-06 | ok | role=link[name="Conectar Repositório"] count = 0 | 2 |
| 11 | screenshot |  | ok | screenshot cloud-headless-channels-edge-step-11-nav-so-catalogo.png | 44 |
| 12 | goto | AC-CLOUD-06 | ok | navigated to https://play.127-0-0-1.sslip.io/repository | 40 |
| 13 | expect | AC-CLOUD-06 | ok | "indisponível nesta instalação" found 1× | 16 |
| 14 | snapshot |  | ok | aria snapshot: 35 lines | 15 |
| 15 | screenshot |  | ok | screenshot cloud-headless-channels-edge-step-15-repositorio-indisponivel.png | 27 |
| 16 | goto | AC-CLOUD-07 | ok | navigated to https://play.127-0-0-1.sslip.io/domains/connect | 64 |
| 17 | expect | AC-CLOUD-07 | ok | "CNAME" found 4× | 15 |
| 18 | expect | AC-CLOUD-07 | ok | "edge.simulacao.test" found 2× | 3 |
| 19 | snapshot |  | ok | aria snapshot: 70 lines | 14 |
| 20 | screenshot |  | ok | screenshot cloud-headless-channels-edge-step-20-dominio-cname-borda.png | 43 |
| 21 | goto | AC-CLOUD-06 | ok | navigated to https://play.127-0-0-1.sslip.io/settings | 81 |
| 22 | expect | AC-CLOUD-14 | ok | "v0.1.0-smoke" found 2× | 26 |
| 23 | expect | AC-CLOUD-07 | ok | "edge.simulacao.test" found 1× | 4 |
| 24 | snapshot |  | ok | aria snapshot: 110 lines (preview 100) | 17 |
| 25 | screenshot |  | ok | screenshot cloud-headless-channels-edge-step-25-configuracoes-canais-borda-versao.png | 39 |

## Network: 119 requests, 22 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

