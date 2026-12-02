# Browser walkthrough — app-removal

- Verdict: **PASS** (34/34 steps executed ok)
- Target: http://vps1.localhost:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/play-desktop-vps-bridge/app-removal.json (sha256 8222e990c2a0)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-desktop-vps-bridge/app-removal.json --url=http://vps1.localhost:13003 --slug=play-desktop-vps-bridge`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PDVB-26 | PASS | 6, 7, 8, 9, 10, 11, 14, 15, 17, 18, 19, 20, 21, 23, 28, 29, 30, 31, 33 |  |

## Production-path smoke (derived)

- Entry: http://vps1.localhost:13003/login
- Trigger: filled role=textbox[name="Email"] with "dono-vps@simulacao.test"
- Real boundary: POST http://vps1.localhost:13003/apps/loja-sem-seed → 200
- State change: css=[data-uninstall-open] is visible; text of css=dialog[open] [data-uninstall-backup] (1): "Os bancos do app (PostgreSQL, MySQL, Redis e SQLite) são copiados antes de serem apagados.As outras pastas de dados são …"; text of css=dialog[open] [data-uninstall-backup] (1): "Os bancos do app (PostgreSQL, MySQL, Redis e SQLite) são copiados antes de serem apagados.As outras pastas de dados são …"; text of css=dialog[open] [data-uninstall-backup] (1): "Os bancos do app (PostgreSQL, MySQL, Redis e SQLite) são copiados antes de serem apagados.As outras pastas de dados são …"; css=dialog[open] [data-uninstall-confirm] is disabled; css=dialog[open] [data-uninstall-confirm] is enabled; css=dialog[open] is not visible; css=[data-uninstall-open] is visible; css=dialog[open] [data-uninstall-confirm] is disabled; css=dialog[open] is not visible; css=[data-uninstall-open] is visible; css=dialog[open] is visible; css=dialog[open] [data-uninstall-confirm] is enabled; text of css=[data-uninstall-notice] (1): "loja-sem-seed desinstalado. Cópia salva na VPS em /var/lib/aioson-play-online/backups/loja-sem-seed-XmvIE1/sqlite.tar."; text of css=[data-uninstall-notice] (1): "loja-sem-seed desinstalado. Cópia salva na VPS em /var/lib/aioson-play-online/backups/loja-sem-seed-XmvIE1/sqlite.tar."; role=heading[name="loja-sem-seed"] is not visible; role=heading[name="loja-sem-seed"] is not visible
- Visible result: url contains "/apps"; visible: css=[data-uninstall-open]; css=dialog[open] [data-uninstall-backup] contains "PostgreSQL, MySQL, Redis e SQLite"; css=dialog[open] [data-uninstall-backup] contains "As outras pastas de dados são apagadas sem cópia."; css=dialog[open] [data-uninstall-backup] contains "/var/lib/aioson-play-online/backups"; disabled: css=dialog[open] [data-uninstall-confirm]; enabled: css=dialog[open] [data-uninstall-confirm]; hidden: css=dialog[open]; visible: css=[data-uninstall-open]; disabled: css=dialog[open] [data-uninstall-confirm]; hidden: css=dialog[open]; visible: css=[data-uninstall-open]; visible: css=dialog[open]; enabled: css=dialog[open] [data-uninstall-confirm]; css=[data-uninstall-notice] contains "/var/lib/aioson-play-online/backups/loja-sem-seed-"; css=[data-uninstall-notice] contains "/sqlite.tar"; hidden: role=heading[name="loja-sem-seed"]; hidden: role=heading[name="loja-sem-seed"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://vps1.localhost:13003/login | 1253 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono-vps@simulacao.test" | 43 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 11 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 50 |
| 4 | expect |  | ok | url is http://vps1.localhost:13003/apps | 420 |
| 5 | goto |  | ok | navigated to http://vps1.localhost:13003/apps/loja-sem-seed | 350 |
| 6 | expect | AC-PDVB-26 | ok | css=[data-uninstall-open] is visible | 70 |
| 7 | click css=[data-uninstall-open] | AC-PDVB-26 | ok | click css=[data-uninstall-open] | 76 |
| 8 | expect css=dialog[open] [data-uninstall-backup] | AC-PDVB-26 | ok | text of css=dialog[open] [data-uninstall-backup] (1): "Os bancos do app (PostgreSQL, MySQL, Redis e SQLite) são copiados antes de serem apagados.As outras pastas de dados são …" | 30 |
| 9 | expect css=dialog[open] [data-uninstall-backup] | AC-PDVB-26 | ok | text of css=dialog[open] [data-uninstall-backup] (1): "Os bancos do app (PostgreSQL, MySQL, Redis e SQLite) são copiados antes de serem apagados.As outras pastas de dados são …" | 4 |
| 10 | expect css=dialog[open] [data-uninstall-backup] | AC-PDVB-26 | ok | text of css=dialog[open] [data-uninstall-backup] (1): "Os bancos do app (PostgreSQL, MySQL, Redis e SQLite) são copiados antes de serem apagados.As outras pastas de dados são …" | 3 |
| 11 | expect | AC-PDVB-26 | ok | css=dialog[open] [data-uninstall-confirm] is disabled | 4 |
| 12 | fill css=dialog[open] input |  | ok | filled css=dialog[open] input with "loja-sem-seed" | 14 |
| 13 | expect |  | ok | css=dialog[open] [data-uninstall-confirm] is enabled | 13 |
| 14 | click role=button[name="Cancelar"] | AC-PDVB-26 | ok | click role=button[name="Cancelar"] | 70 |
| 15 | expect | AC-PDVB-26 | ok | css=dialog[open] is not visible | 2 |
| 16 | reload |  | ok | reloaded | 332 |
| 17 | expect | AC-PDVB-26 | ok | css=[data-uninstall-open] is visible | 34 |
| 18 | click css=[data-uninstall-open] | AC-PDVB-26 | ok | click css=[data-uninstall-open] | 65 |
| 19 | expect | AC-PDVB-26 | ok | css=dialog[open] [data-uninstall-confirm] is disabled | 4 |
| 20 | press | AC-PDVB-26 | ok | pressed Escape | 12 |
| 21 | expect | AC-PDVB-26 | ok | css=dialog[open] is not visible | 2 |
| 22 | reload |  | ok | reloaded | 224 |
| 23 | expect | AC-PDVB-26 | ok | css=[data-uninstall-open] is visible | 34 |
| 24 | click css=[data-uninstall-open] |  | ok | click css=[data-uninstall-open] | 54 |
| 25 | expect |  | ok | css=dialog[open] is visible | 2 |
| 26 | fill css=dialog[open] input |  | ok | filled css=dialog[open] input with "loja-sem-seed" | 9 |
| 27 | expect |  | ok | css=dialog[open] [data-uninstall-confirm] is enabled | 3 |
| 28 | click css=dialog[open] [data-uninstall-confirm] | AC-PDVB-26 | ok | click css=dialog[open] [data-uninstall-confirm] | 156 |
| 29 | expect css=[data-uninstall-notice] | AC-PDVB-26 | ok | text of css=[data-uninstall-notice] (1): "loja-sem-seed desinstalado. Cópia salva na VPS em /var/lib/aioson-play-online/backups/loja-sem-seed-XmvIE1/sqlite.tar." | 1675 |
| 30 | expect css=[data-uninstall-notice] | AC-PDVB-26 | ok | text of css=[data-uninstall-notice] (1): "loja-sem-seed desinstalado. Cópia salva na VPS em /var/lib/aioson-play-online/backups/loja-sem-seed-XmvIE1/sqlite.tar." | 4 |
| 31 | expect | AC-PDVB-26 | ok | role=heading[name="loja-sem-seed"] is not visible | 5 |
| 32 | reload |  | ok | reloaded | 271 |
| 33 | expect | AC-PDVB-26 | ok | role=heading[name="loja-sem-seed"] is not visible | 31 |

## Network: 156 requests, 7 failed

