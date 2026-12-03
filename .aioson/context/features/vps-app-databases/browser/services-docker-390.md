# Browser walkthrough — services-docker-390

- Verdict: **PASS** (29/29 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Google Chrome (installed, channel=chrome) 158.0.8127.107
- Script: D:/WSL/vps-app-databases-evidence/phase7/services-docker-390.walkthrough.json (sha256 f4567c23415d)
- Replay: `aioson browser:run . --script=D:/WSL/vps-app-databases-evidence/phase7/services-docker-390.walkthrough.json --url=http://127.0.0.1:13003 --slug=vps-app-databases --browser=chrome`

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
- State change: role=heading[name="Serviços"] is visible; css=[data-memory-summary] is visible; text of css=[data-memory-summary] (1): "Memória em uso: 2.287 MB de 5.926 MB. Mais 126 MB em swap (reserva no disco).Lido agoraPlataforma 512 MBApps 526 MBSiste…"; eval → true; role=heading[name="Plataforma"] is visible; role=heading[name="Apps"][exact] is visible; text of css=[data-container="aioson-play-api"] (1): "API do PlayNo ar35,2 MBAtende o Play Desktop pelo túnel."; eval → undefined; eval → true; css=[data-memory-summary] is visible; text of css=details[open] (1): "Por que não aparece na Bancada?O banco da plataforma guarda os dados do painel e do Auth. Alterá-lo pode tirar o painel …"; text of css=[data-container="aioson-auth"][data-service-state="stopped"] (1): "AuthParadosem usoO contêiner do Auth está parado.Ligar"; text of css=[data-container="aioson-auth"][data-service-state="running"] (1): "AuthNo ar46,8 MBauth.vad-walkthrough.test"; text of css=[data-container="aioson-auth"][data-service-state="running"] (1): "AuthNo ar46,3 MBauth.vad-walkthrough.test"; css=[data-workbench] is visible; css=[data-workbench-database="app:loja-pg"][aria-current="true"] is visible
- Visible result: url contains "/^(?!.*\/login).+$/"; visible: role=heading[name="Serviços"]; visible: css=[data-memory-summary]; css=[data-memory-summary] contains "em swap"; visible: role=heading[name="Plataforma"]; visible: role=heading[name="Apps"][exact]; css=[data-container="aioson-play-api"] contains "API do Play"; visible: css=[data-memory-summary]; css=details[open] contains "O banco da plataforma guarda os dados do painel e do Auth."; css=[data-container="aioson-auth"][data-service-state="stopped"] contains "Parado"; css=[data-container="aioson-auth"][data-service-state="running"] contains "No ar"; css=[data-container="aioson-auth"][data-service-state="running"] contains "No ar"; visible: css=[data-workbench]; visible: css=[data-workbench-database="app:loja-pg"][aria-current="true"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 698 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 37 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 26 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 99 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 213 |
| 5 | goto |  | ok | navigated to http://127.0.0.1:13003/services | 2758 |
| 6 | expect |  | ok | role=heading[name="Serviços"] is visible | 21 |
| 7 | expect |  | ok | css=[data-memory-summary] is visible | 5 |
| 8 | expect css=[data-memory-summary] | AC-VAD-22 | ok | text of css=[data-memory-summary] (1): "Memória em uso: 2.287 MB de 5.926 MB. Mais 126 MB em swap (reserva no disco).Lido agoraPlataforma 512 MBApps 526 MBSiste…" | 21 |
| 9 | eval | AC-VAD-22 | ok | eval → true | 1 |
| 10 | expect |  | ok | role=heading[name="Plataforma"] is visible | 3 |
| 11 | expect |  | ok | role=heading[name="Apps"][exact] is visible | 3 |
| 12 | expect css=[data-container="aioson-play-api"] | AC-VAD-22 | ok | text of css=[data-container="aioson-play-api"] (1): "API do PlayNo ar35,2 MBAtende o Play Desktop pelo túnel." | 6 |
| 13 | eval |  | ok | eval → undefined | 1 |
| 14 | click role=button[name="Ler de novo"] | AC-VAD-22 | ok | click role=button[name="Ler de novo"] | 1991 |
| 15 | eval | AC-VAD-34 | ok | eval → true | 1 |
| 16 | expect |  | ok | css=[data-memory-summary] is visible | 2 |
| 17 | click text=Por que não aparece na Bancada?[exact] |  | ok | click text=Por que não aparece na Bancada?[exact] | 36 |
| 18 | expect css=details[open] | AC-VAD-24 | ok | text of css=details[open] (1): "Por que não aparece na Bancada?O banco da plataforma guarda os dados do painel e do Auth. Alterá-lo pode tirar o painel …" | 3 |
| 19 | expect css=[data-container="aioson-auth"][data-service-state="stopp… | AC-VAD-24 | ok | text of css=[data-container="aioson-auth"][data-service-state="stopped"] (1): "AuthParadosem usoO contêiner do Auth está parado.Ligar" | 1 |
| 20 | click role=button[name="Ligar"][exact] | AC-VAD-24 | ok | click role=button[name="Ligar"][exact] | 4391 |
| 21 | expect css=[data-container="aioson-auth"][data-service-state="runni… | AC-VAD-24 | ok | text of css=[data-container="aioson-auth"][data-service-state="running"] (1): "AuthNo ar46,8 MBauth.vad-walkthrough.test" | 2627 |
| 22 | reload |  | ok | reloaded | 2017 |
| 23 | expect css=[data-container="aioson-auth"][data-service-state="runni… | AC-VAD-24 | ok | text of css=[data-container="aioson-auth"][data-service-state="running"] (1): "AuthNo ar46,3 MBauth.vad-walkthrough.test" | 17 |
| 24 | screenshot |  | ok | screenshot services-docker-390-step-24-services-docker.png | 56 |
| 25 | click css=[data-container="aioson-app-loja-pg-db"] a | AC-VAD-23 | ok | click css=[data-container="aioson-app-loja-pg-db"] a | 50 |
| 26 | expect |  | ok | css=[data-workbench] is visible | 225 |
| 27 | expect | AC-VAD-23 | ok | css=[data-workbench-database="app:loja-pg"][aria-current="true"] is visible | 215 |
| 28 | snapshot css=[data-workbench] |  | ok | aria snapshot: 29 lines | 18 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
Also refused, with no page seen asking, usually the browser's own traffic: clients2.google.com, www.gstatic.com, www.google.com, accounts.google.com, content-autofill.googleapis.com, update.googleapis.com

