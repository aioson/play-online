# Browser walkthrough — qa-credential-identity

- Verdict: **PASS** (15/15 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/qa-credential-identity.json (sha256 603f0b542bef)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/qa-credential-identity.json --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (4 file(s), 121 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-46 | PASS | 3, 6, 7, 10, 13, 14 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/workbench
- Trigger: filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT CURRENT_USER() AS quem"
- Real boundary: POST /api/workbench/execute -> 200: answered 200; POST /api/workbench/execute -> 200: answered 200
- State change: (no post-action state check)
- Visible result: role=table contains "/aioson_db_probe_[0-9a-f]+@/"; role=table contains "/aioson_queue_probe_[0-9a-f]+/"; visible: role=cell[name="f"][exact]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench | 597 |
| 1 | wait |  | ok | "Servidor do Play · MariaDB" appeared | 489 |
| 2 | fill role=textbox[name="SQL para aioson_app_db_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_db_probe"] with "SELECT CURRENT_USER() AS quem" | 296 |
| 3 | click role=button[name="Executar"] | AC-BGR-46 | ok | click role=button[name="Executar"] | 200 |
| 4 | wait |  | ok | "quem" appeared | 9 |
| 5 | snapshot role=table |  | ok | aria snapshot: 7 lines | 22 |
| 6 | expect role=table | AC-BGR-46 | ok | text of role=table (1): "quemaioson_db_probe_cdf20437@localhost" | 50 |
| 7 | click role=button[name="aioson_app_queue_probe app queue-probe Pro… | AC-BGR-46 | ok | click role=button[name="aioson_app_queue_probe app queue-probe Protegido"] | 72 |
| 8 | wait |  | ok | waited 2500ms | 2512 |
| 9 | fill role=textbox[name="SQL para aioson_app_queue_probe"] |  | ok | filled role=textbox[name="SQL para aioson_app_queue_probe"] with "SELECT current_user AS quem, (SELECT rolsuper FROM pg_roles WHERE rolname = curr…" | 30 |
| 10 | click role=button[name="Executar"] | AC-BGR-46 | ok | click role=button[name="Executar"] | 185 |
| 11 | wait |  | ok | "quem" appeared | 11 |
| 12 | snapshot role=table |  | ok | aria snapshot: 9 lines | 28 |
| 13 | expect role=table | AC-BGR-46 | ok | text of role=table (1): "quemsuperaioson_queue_probe_633eaa97f" | 11 |
| 14 | expect | AC-BGR-46 | ok | role=cell[name="f"][exact] is visible | 6 |

## Network: 36 requests, 8 failed

