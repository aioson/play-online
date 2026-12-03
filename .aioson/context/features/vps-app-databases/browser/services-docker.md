# Browser walkthrough — services-docker

- Verdict: **PASS** (29/29 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/vps-app-databases/services-docker.json (sha256 9bd261d83f48)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-app-databases/services-docker.json --url=http://127.0.0.1:13003 --slug=vps-app-databases`
- Artifacts: the folder holds this run only (2 file(s), 123 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-22 | PASS | 8, 9, 12, 14 |  |
| AC-VAD-34 | PASS | 15 |  |
| AC-VAD-24 | PASS | 18, 19, 20, 21, 23 |  |
| AC-VAD-23 | PASS | 25, 27 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: POST http://127.0.0.1:13003/services → 200; POST http://127.0.0.1:13003/services → 200
- State change: role=heading[name="Serviços"] is visible; css=[data-memory-summary] is visible; text of css=[data-memory-summary] (1): "Memória em uso: 2.612 MB de 5.926 MB. Mais 960 MB em swap (reserva no disco).Lido agoraPlataforma 382 MBApps 67 MBSistem…"; eval → true; role=heading[name="Plataforma"] is visible; role=heading[name="Apps"][exact] is visible; text of css=[data-container="aioson-play-api"] (1): "API do PlayNo ar27,9 MBAtende o Play Desktop pelo túnel."; eval → undefined; eval → true; css=[data-memory-summary] is visible; text of css=details[open] (1): "Por que não aparece na Bancada?O banco da plataforma guarda os dados do painel e do Auth. Alterá-lo pode tirar o painel …"; text of css=[data-container="aioson-auth"][data-service-state="stopped"] (1): "AuthParadosem usoO contêiner do Auth está parado.Ligar"; text of css=[data-container="aioson-auth"][data-service-state="running"] (1): "AuthNo ar48,6 MBauth-vad-services.test"; text of css=[data-container="aioson-auth"][data-service-state="running"] (1): "AuthNo ar48,9 MBauth-vad-services.test"; css=[data-workbench] is visible; css=[data-workbench-database="app:loja-pg"][aria-current="true"] is visible
- Visible result: url contains "/^(?!.*\/login).+$/"; visible: role=heading[name="Serviços"]; visible: css=[data-memory-summary]; css=[data-memory-summary] contains "em swap"; visible: role=heading[name="Plataforma"]; visible: role=heading[name="Apps"][exact]; css=[data-container="aioson-play-api"] contains "API do Play"; visible: css=[data-memory-summary]; css=details[open] contains "O banco da plataforma guarda os dados do painel e do Auth."; css=[data-container="aioson-auth"][data-service-state="stopped"] contains "Parado"; css=[data-container="aioson-auth"][data-service-state="running"] contains "No ar"; css=[data-container="aioson-auth"][data-service-state="running"] contains "No ar"; visible: css=[data-workbench]; visible: css=[data-workbench-database="app:loja-pg"][aria-current="true"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 684 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 58 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 14 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 51 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 656 |
| 5 | goto |  | ok | navigated to http://127.0.0.1:13003/services | 3032 |
| 6 | expect |  | ok | role=heading[name="Serviços"] is visible | 50 |
| 7 | expect |  | ok | css=[data-memory-summary] is visible | 5 |
| 8 | expect css=[data-memory-summary] | AC-VAD-22 | ok | text of css=[data-memory-summary] (1): "Memória em uso: 2.612 MB de 5.926 MB. Mais 960 MB em swap (reserva no disco).Lido agoraPlataforma 382 MBApps 67 MBSistem…" | 22 |
| 9 | eval | AC-VAD-22 | ok | eval → true | 9 |
| 10 | expect |  | ok | role=heading[name="Plataforma"] is visible | 4 |
| 11 | expect |  | ok | role=heading[name="Apps"][exact] is visible | 4 |
| 12 | expect css=[data-container="aioson-play-api"] | AC-VAD-22 | ok | text of css=[data-container="aioson-play-api"] (1): "API do PlayNo ar27,9 MBAtende o Play Desktop pelo túnel." | 10 |
| 13 | eval |  | ok | eval → undefined | 1 |
| 14 | click role=button[name="Ler de novo"] | AC-VAD-22 | ok | click role=button[name="Ler de novo"] | 2107 |
| 15 | eval | AC-VAD-34 | ok | eval → true | 1 |
| 16 | expect |  | ok | css=[data-memory-summary] is visible | 2 |
| 17 | click text=Por que não aparece na Bancada?[exact] |  | ok | click text=Por que não aparece na Bancada?[exact] | 33 |
| 18 | expect css=details[open] | AC-VAD-24 | ok | text of css=details[open] (1): "Por que não aparece na Bancada?O banco da plataforma guarda os dados do painel e do Auth. Alterá-lo pode tirar o painel …" | 3 |
| 19 | expect css=[data-container="aioson-auth"][data-service-state="stopp… | AC-VAD-24 | ok | text of css=[data-container="aioson-auth"][data-service-state="stopped"] (1): "AuthParadosem usoO contêiner do Auth está parado.Ligar" | 3 |
| 20 | click role=button[name="Ligar"][exact] | AC-VAD-24 | ok | click role=button[name="Ligar"][exact] | 4521 |
| 21 | expect css=[data-container="aioson-auth"][data-service-state="runni… | AC-VAD-24 | ok | text of css=[data-container="aioson-auth"][data-service-state="running"] (1): "AuthNo ar48,6 MBauth-vad-services.test" | 3080 |
| 22 | reload |  | ok | reloaded | 2372 |
| 23 | expect css=[data-container="aioson-auth"][data-service-state="runni… | AC-VAD-24 | ok | text of css=[data-container="aioson-auth"][data-service-state="running"] (1): "AuthNo ar48,9 MBauth-vad-services.test" | 22 |
| 24 | screenshot |  | ok | screenshot services-docker-step-24-services-docker.png | 67 |
| 25 | click css=[data-container="aioson-app-loja-pg-db"] a | AC-VAD-23 | ok | click css=[data-container="aioson-app-loja-pg-db"] a | 75 |
| 26 | expect |  | ok | css=[data-workbench] is visible | 336 |
| 27 | expect | AC-VAD-23 | ok | css=[data-workbench-database="app:loja-pg"][aria-current="true"] is visible | 4252 |
| 28 | snapshot css=[data-workbench] |  | ok | aria snapshot: 29 lines | 15 |

## Network: 103 requests, 10 failed

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
