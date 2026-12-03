# Browser walkthrough — services-docker-no-address

- Verdict: **PASS** (12/12 steps executed ok)
- Target: http://127.0.0.1:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: D:/WSL/vps-app-databases-evidence/phase5/services-no-address.json (sha256 f0c7dc116c9d)
- Replay: `aioson browser:run . --script=D:/WSL/vps-app-databases-evidence/phase5/services-no-address.json --url=http://127.0.0.1:13003 --slug=vps-app-databases`
- Artifacts: the folder holds this run only (1 file(s), 1 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-VAD-24 | PASS | 7, 8, 9, 10 |  |

## Production-path smoke (derived)

- Entry: http://127.0.0.1:13003/login
- Trigger: filled label=Email with (masked)
- Real boundary: (no boundary step proven)
- State change: css=[data-memory-summary] is visible; text=O Auth liga quando ganha um endereço. is visible; url is http://127.0.0.1:13003/settings; css=#platform-addresses is visible
- Visible result: url contains "/^(?!.*\/login).+$/"; visible: css=[data-memory-summary]; visible: text=O Auth liga quando ganha um endereço.; url contains "/settings#platform-addresses"; visible: css=#platform-addresses

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://127.0.0.1:13003/login | 657 |
| 1 | fill label=Email |  | ok | filled label=Email with (masked) | 44 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 11 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 53 |
| 4 | expect |  | ok | url is http://127.0.0.1:13003/apps | 547 |
| 5 | goto |  | ok | navigated to http://127.0.0.1:13003/services | 3861 |
| 6 | expect |  | ok | css=[data-memory-summary] is visible | 22 |
| 7 | expect | AC-VAD-24 | ok | text=O Auth liga quando ganha um endereço. is visible | 4 |
| 8 | click role=link[name="Dar um endereço"] | AC-VAD-24 | ok | click role=link[name="Dar um endereço"] | 40 |
| 9 | expect | AC-VAD-24 | ok | url is http://127.0.0.1:13003/settings | 546 |
| 10 | expect | AC-VAD-24 | ok | css=#platform-addresses is visible | 34 |
| 11 | snapshot css=#platform-addresses |  | ok | aria snapshot: 18 lines | 15 |

## Network: 65 requests, 5 failed

## Network

The pages of this run only reached loopback: anything else they asked for was refused before it left the machine. `request` and `judge` steps leave through the runner, outside this.
