# Browser walkthrough — do-play-app-detail

- Verdict: **PASS** (35/35 steps executed ok)
- Target: http://vps1.localhost:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/play-desktop-vps-bridge/do-play-app-detail.json (sha256 adbcd9c5b884)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-desktop-vps-bridge/do-play-app-detail.json --url=http://vps1.localhost:13003 --slug=play-desktop-vps-bridge`
- Artifacts: the folder holds this run only (5 file(s), 337 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PDVB-34 | PASS | 8, 11, 12, 13, 14, 16, 18, 20, 22, 24, 27, 28, 29, 30, 33 |  |

## Production-path smoke (derived)

- Entry: http://vps1.localhost:13003/login
- Trigger: filled role=textbox[name="Email"] with "dono-vps@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is http://vps1.localhost:13003/apps; eval → play:Do Play; text of css=h1 [data-app-origin="play"] (1): "Do Play"; text of css=[data-play-origin-notice] (1): "As versões deste app vêm do Play desktopUma versão nova é publicada pelo Play desktop, no projeto deste app. Aqui você a…"; text of css=[data-play-origin-notice] (1): "As versões deste app vêm do Play desktopUma versão nova é publicada pelo Play desktop, no projeto deste app. Aqui você a…"; eval → true; css=dialog[open] is visible; eval → no-alert; text of css=main (1): "Appsloja-pgDo Playv1.0.0 · status runningid #1As versões deste app vêm do Play desktopUma versão nova é publicada pelo P…"; role=button[name="Salvar .env"] is visible; eval → true; text of css=h1 [data-app-origin="play"] (1): "From Play"; text of css=[data-play-origin-notice] (1): "This app's versions come from Play desktopA new version is published from Play desktop, in this app's project. Here you …"; text of css=[data-play-origin-notice] (1): "This app's versions come from Play desktopA new version is published from Play desktop, in this app's project. Here you …"; eval → true; eval → play:From Play; eval → true
- Visible result: url contains "/apps"; url contains "/apps"; css=h1 [data-app-origin="play"] contains "Do Play"; css=[data-play-origin-notice] contains "As versões deste app vêm do Play desktop"; css=[data-play-origin-notice] contains "npm-pg-1.0.0"; visible: css=dialog[open]; css=main contains "status running"; visible: role=button[name="Salvar .env"]; css=h1 [data-app-origin="play"] contains "From Play"; css=[data-play-origin-notice] contains "This app's versions come from Play desktop"; css=[data-play-origin-notice] contains "Project in Play"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://vps1.localhost:13003/login | 260 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono-vps@simulacao.test" | 40 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 12 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 53 |
| 4 | wait |  | ok | url is http://vps1.localhost:13003/apps | 325 |
| 5 | expect |  | ok | url is http://vps1.localhost:13003/apps | 0 |
| 6 | goto |  | ok | navigated to http://vps1.localhost:13003/apps | 250 |
| 7 | expect |  | ok | url is http://vps1.localhost:13003/apps | 0 |
| 8 | eval | AC-PDVB-34 | ok | eval → play:Do Play | 13 |
| 9 | screenshot |  | ok | screenshot do-play-app-detail-step-09-list-pt-BR.png | 57 |
| 10 | goto |  | ok | navigated to http://vps1.localhost:13003/apps/loja-pg | 409 |
| 11 | expect css=h1 [data-app-origin="play"] | AC-PDVB-34 | ok | text of css=h1 [data-app-origin="play"] (1): "Do Play" | 38 |
| 12 | expect css=[data-play-origin-notice] | AC-PDVB-34 | ok | text of css=[data-play-origin-notice] (1): "As versões deste app vêm do Play desktopUma versão nova é publicada pelo Play desktop, no projeto deste app. Aqui você a…" | 4 |
| 13 | expect css=[data-play-origin-notice] | AC-PDVB-34 | ok | text of css=[data-play-origin-notice] (1): "As versões deste app vêm do Play desktopUma versão nova é publicada pelo Play desktop, no projeto deste app. Aqui você a…" | 8 |
| 14 | eval | AC-PDVB-34 | ok | eval → true | 1 |
| 15 | screenshot |  | ok | screenshot do-play-app-detail-step-15-detail-pt-BR.png | 49 |
| 16 | click role=button[name="Reiniciar"] | AC-PDVB-34 | ok | click role=button[name="Reiniciar"] | 83 |
| 17 | expect |  | ok | css=dialog[open] is visible | 4 |
| 18 | click css=dialog[open] button:has-text("Reiniciar") | AC-PDVB-34 | ok | click css=dialog[open] button:has-text("Reiniciar") | 886 |
| 19 | wait |  | ok | waited 8000ms | 8007 |
| 20 | eval | AC-PDVB-34 | ok | eval → no-alert | 2 |
| 21 | reload |  | ok | reloaded | 202 |
| 22 | expect css=main | AC-PDVB-34 | ok | text of css=main (1): "Appsloja-pgDo Playv1.0.0 · status runningid #1As versões deste app vêm do Play desktopUma versão nova é publicada pelo P…" | 35 |
| 23 | goto |  | ok | navigated to http://vps1.localhost:13003/apps/loja-pg/env | 386 |
| 24 | expect | AC-PDVB-34 | ok | role=button[name="Salvar .env"] is visible | 21 |
| 25 | eval |  | ok | eval → true | 2 |
| 26 | goto |  | ok | navigated to http://vps1.localhost:13003/apps/loja-pg | 208 |
| 27 | expect css=h1 [data-app-origin="play"] | AC-PDVB-34 | ok | text of css=h1 [data-app-origin="play"] (1): "From Play" | 31 |
| 28 | expect css=[data-play-origin-notice] | AC-PDVB-34 | ok | text of css=[data-play-origin-notice] (1): "This app's versions come from Play desktopA new version is published from Play desktop, in this app's project. Here you …" | 4 |
| 29 | expect css=[data-play-origin-notice] | AC-PDVB-34 | ok | text of css=[data-play-origin-notice] (1): "This app's versions come from Play desktopA new version is published from Play desktop, in this app's project. Here you …" | 6 |
| 30 | eval | AC-PDVB-34 | ok | eval → true | 4 |
| 31 | screenshot |  | ok | screenshot do-play-app-detail-step-31-detail-en.png | 49 |
| 32 | goto |  | ok | navigated to http://vps1.localhost:13003/apps | 239 |
| 33 | eval | AC-PDVB-34 | ok | eval → play:From Play | 9 |
| 34 | eval |  | ok | eval → true | 6 |

## Network: 200 requests, 28 failed

