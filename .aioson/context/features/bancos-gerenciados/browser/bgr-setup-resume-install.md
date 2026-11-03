# Browser walkthrough — bgr-setup-resume-install

- Verdict: **PASS** (13/13 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/54e450a4-20da-4901-9449-fd18d2c8e91a/scratchpad/resume-install.json (sha256 694819c549aa)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/54e450a4-20da-4901-9449-fd18d2c8e91a/scratchpad/resume-install.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/install/wizard
- Trigger: click role=button[name="Instalar agora"]
- Real boundary: (no boundary step proven)
- State change: eval → true; "aioson_app_db_probe" found 2×
- Visible result: visible: css=[data-step="auth-binding"]; page shows "novo, no servidor do Play (MariaDB)"; page shows "Banco aioson_app_db_probe criado (MariaDB)"; page shows "aioson_app_db_probe"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 466 |
| 1 | wait |  | ok | waited 3000ms | 3003 |
| 2 | expect |  | ok | css=[data-step="auth-binding"] is visible | 51 |
| 3 | eval |  | ok | eval → true | 18 |
| 4 | wait |  | ok | waited 6000ms | 6015 |
| 5 | expect |  | ok | "novo, no servidor do Play (MariaDB)" found 1× | 9 |
| 6 | click role=button[name="Instalar agora"] |  | ok | click role=button[name="Instalar agora"] | 57 |
| 7 | wait |  | ok | "migration(s) aplicada(s)" appeared | 5997 |
| 8 | expect |  | ok | "Banco aioson_app_db_probe criado (MariaDB)" found 1× | 5 |
| 9 | wait |  | ok | waited 20000ms | 20005 |
| 10 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/db-probe | 275 |
| 11 | wait |  | ok | waited 2000ms | 2011 |
| 12 | expect |  | ok | "aioson_app_db_probe" found 2× | 49 |

## Network: 85 requests, 34 failed

