# Browser walkthrough — qa2-seat-contract-on-the-bench

- Verdict: **PASS** (10/10 steps executed ok)
- Target: http://localhost:15080/ (url, scope delivery)
- Browser: attached over CDP (Chrome/152.0.7977.76) Chrome/152.0.7977.76
- Script: .aioson/qa/walkthroughs/licenca-por-workspace/qa2-seat-contract-on-the-bench.json (sha256 04d4f7d54906)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/licenca-por-workspace/qa2-seat-contract-on-the-bench.json --url=http://localhost:15080 --slug=licenca-por-workspace --cdp=http://127.0.0.1:19230`
- Artifacts: the folder holds this run only (2 file(s), 47 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-LPW-03 | PASS | 2, 3, 9 |  |
| AC-LPW-04 | PASS | 2, 4, 5, 6, 7 |  |
| AC-LPW-08 | PASS | 8, 9 |  |

## Production-path smoke (derived)

- Entry: http://localhost:15080/
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: "aioson" found 9×; eval → {"meus":["qa2-func"],"em_uso":3,"max":3}; eval → ["maquina-nova","qa2-extra"]; eval → {"status":409,"erro":"seat_limit","max":3,"em_uso":3}; eval → {"status":403,"erro":"seat_not_yours"}; eval → {"liberou":200,"em_uso":2,"meus":0}; eval → {"duas_ativacoes":[true,true],"em_uso":3,"meus":["qa2-func-2"]}; eval → {"membro":true,"fora_do_workspace":false}; eval → {"status":403,"erro":"activation_denied"}
- Visible result: page shows "aioson"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://localhost:15080/ | 74 |
| 1 | expect |  | ok | "aioson" found 9× | 88 |
| 2 | eval | AC-LPW-03, AC-LPW-04 | ok | eval → {"meus":["qa2-func"],"em_uso":3,"max":3} | 53 |
| 3 | eval | AC-LPW-03 | ok | eval → ["maquina-nova","qa2-extra"] | 52 |
| 4 | eval | AC-LPW-04 | ok | eval → {"status":409,"erro":"seat_limit","max":3,"em_uso":3} | 59 |
| 5 | eval | AC-LPW-04 | ok | eval → {"status":403,"erro":"seat_not_yours"} | 63 |
| 6 | eval | AC-LPW-04 | ok | eval → {"liberou":200,"em_uso":2,"meus":0} | 106 |
| 7 | eval | AC-LPW-04 | ok | eval → {"duas_ativacoes":[true,true],"em_uso":3,"meus":["qa2-func-2"]} | 85 |
| 8 | eval | AC-LPW-08 | ok | eval → {"membro":true,"fora_do_workspace":false} | 119 |
| 9 | eval | AC-LPW-08, AC-LPW-03 | ok | eval → {"status":403,"erro":"activation_denied"} | 55 |

## Console: 4 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 (Not Found)
- [error] Failed to load resource: the server responded with a status of 409 (Conflict)
- [error] Failed to load resource: the server responded with a status of 403 (Forbidden)
- [error] Failed to load resource: the server responded with a status of 403 (Forbidden)

