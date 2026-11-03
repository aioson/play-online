# Browser walkthrough — services-attention-uninstall

- Verdict: **PASS** (68/68 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/services-attention-uninstall.json (sha256 50d96e4aaa5e)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/services-attention-uninstall.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-25 | PASS | 2, 3, 4, 5, 6, 7, 12, 18, 21, 22, 23, 24, 45 |  |
| AC-BGR-20 | PASS | 8, 25 |  |
| AC-BGR-42 | PASS | 33, 37, 38, 43, 44, 51, 52, 58, 59, 64, 66 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click css=[data-signal="server_down"] [data-signal-action="logs"]
- Real boundary: (no boundary step proven)
- State change: eval → ok; text of css=[data-signal="redis_near_cap"][data-signal-target="redis-queue"] (1): "Redis · fila em 102% do tetoEste servidor nunca despeja chaves: no teto, novas escritas falham e os apps param de enfile…"; text of css=[data-signal="redis_near_cap"] (1): "Redis · fila em 102% do tetoEste servidor nunca despeja chaves: no teto, novas escritas falham e os apps param de enfile…"; css=[data-signal="redis_near_cap"] a[data-signal-action="queue_keys"][href="/workbench/redis?server=queue"] is visible; css=[data-signal="redis_near_cap"] [data-signal-action="detail"] is visible; text of css=[data-server-row="redis-queue"] (1): "Redis · fila127.0.0.1:6380 · nunca despeja, AOF a cada segundoperto do teto6.0.163 de 3 MBDetalhes"; text of css=[data-server-confirm="uninstall"] (1): "Gerar dump e apagar"; text of css=[data-server-error="uninstall"] (1): "O nome não confere. Digite redis-queue."; eval → true; eval → ok; text of css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoRemovendo o pacote redis-serverDesinstalado com os dados apagados (o dump ficou guardado…"; css=[data-signal-target="redis-queue"] is not visible; eval → true; text of css=[data-server-dialog="uninstall"] (1): "Desinstalar PostgreSQL?O pacote sai do VPS. Por padrão os dados ficam no disco, e instalar de novo volta a usá-los.O que…"; eval → ok; eval → ok; text of css=[data-server-row="postgresql"] (1): "PostgreSQLpacote postgresql da distribuiçãodesinstalado · dados guardados—Os dados ficaram no disco; instalar de novo vo…"; eval → ok; text of css=[data-server-row="postgresql"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote postgresql da distribuiçãoInicializando postgresql@14-main, escutand…"
- Visible result: visible: css=[data-server-attention][role="alert"]; css=[data-server-attention] contains "Pede atenção"; css=[data-signal="server_down"][data-signal-target="redis-queue"] contains "Redis · fila está fora"; css=[data-signal="server_down"][data-signal-target="redis-queue"] contains "Nenhum app usa este servidor agora."; visible: css=[data-signal="server_down"] [data-signal-action="restart"]; visible: css=[data-signal="server_down"] [data-signal-action="logs"]; css=[data-server-row="redis-queue"][data-server-state="stopped"] contains "fora"; visible: css=[data-server-drawer="redis-queue"] [data-server-log]; css=[data-signal="redis_near_cap"][data-signal-target="redis-queue"] contains "Redis · fila em"; css=[data-signal="redis_near_cap"] contains "novas escritas falham"; visible: css=[data-signal="redis_near_cap"] a[data-signal-action="queue_keys"][href="/workbench/redis?server=queue"]; visible: css=[data-signal="redis_near_cap"] [data-signal-action="detail"]; css=[data-server-row="redis-queue"] contains "perto do teto"; css=[data-server-confirm="uninstall"] contains "Gerar dump e apagar"; css=[data-server-error="uninstall"] contains "O nome não confere. Digite redis-queue."; css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] contains "Desinstalado com os dados apagados (o dump ficou guardado)."; hidden: css=[data-signal-target="redis-queue"]; css=[data-server-dialog="uninstall"] contains "o Play gera um dump de tudo e guarda por 7 dias"; css=[data-server-row="postgresql"] contains "desinstalado · dados guardados"; css=[data-server-row="postgresql"] + [data-server-job="succeeded"] contains "instalado e no ar"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 747 |
| 1 | wait css=[data-server-section] |  | ok | css=[data-server-section] is visible | 78 |
| 2 | expect | AC-BGR-25 | ok | css=[data-server-attention][role="alert"] is visible | 7 |
| 3 | expect css=[data-server-attention] | AC-BGR-25 | ok | text of css=[data-server-attention] (1): "Pede atenção1 sinalRedis · fila está foraNenhum app usa este servidor agora.ReiniciarVer log" | 35 |
| 4 | expect css=[data-signal="server_down"][data-signal-target="redis-qu… | AC-BGR-25 | ok | text of css=[data-signal="server_down"][data-signal-target="redis-queue"] (1): "Redis · fila está foraNenhum app usa este servidor agora.ReiniciarVer log" | 10 |
| 5 | expect css=[data-signal="server_down"][data-signal-target="redis-qu… | AC-BGR-25 | ok | text of css=[data-signal="server_down"][data-signal-target="redis-queue"] (1): "Redis · fila está foraNenhum app usa este servidor agora.ReiniciarVer log" | 3 |
| 6 | expect | AC-BGR-25 | ok | css=[data-signal="server_down"] [data-signal-action="restart"] is visible | 4 |
| 7 | expect | AC-BGR-25 | ok | css=[data-signal="server_down"] [data-signal-action="logs"] is visible | 4 |
| 8 | expect css=[data-server-row="redis-queue"][data-server-state="stopp… | AC-BGR-20 | ok | text of css=[data-server-row="redis-queue"][data-server-state="stopped"] (1): "Redis · fila127.0.0.1:6380 · nunca despeja, AOF a cada segundofora6.0.16ReiniciarDetalhes" | 3 |
| 9 | screenshot |  | ok | screenshot services-attention-uninstall-step-09-services-attention-down.png | 100 |
| 10 | click css=[data-signal="server_down"] [data-signal-action="logs"] |  | ok | click css=[data-signal="server_down"] [data-signal-action="logs"] | 56 |
| 11 | wait css=[data-server-log] |  | ok | css=[data-server-log] is visible | 840 |
| 12 | expect | AC-BGR-25 | ok | css=[data-server-drawer="redis-queue"] [data-server-log] is visible | 2 |
| 13 | press |  | ok | pressed Escape | 9 |
| 14 | click css=[data-signal="server_down"] [data-signal-action="restart… |  | ok | click css=[data-signal="server_down"] [data-signal-action="restart"] | 57 |
| 15 | wait css=[data-server-dialog="restart"] |  | ok | css=[data-server-dialog="restart"] is visible | 4 |
| 16 | wait |  | ok | waited 800ms | 805 |
| 17 | click css=[data-server-confirm="restart"] |  | ok | click css=[data-server-confirm="restart"] | 33 |
| 18 | eval | AC-BGR-25 | ok | eval → ok | 1018 |
| 19 | reload |  | ok | reloaded | 285 |
| 20 | wait css=[data-server-section] |  | ok | css=[data-server-section] is visible | 37 |
| 21 | expect css=[data-signal="redis_near_cap"][data-signal-target="redis… | AC-BGR-25 | ok | text of css=[data-signal="redis_near_cap"][data-signal-target="redis-queue"] (1): "Redis · fila em 102% do tetoEste servidor nunca despeja chaves: no teto, novas escritas falham e os apps param de enf… | 30 |
| 22 | expect css=[data-signal="redis_near_cap"] | AC-BGR-25 | ok | text of css=[data-signal="redis_near_cap"] (1): "Redis · fila em 102% do tetoEste servidor nunca despeja chaves: no teto, novas escritas falham e os apps param de enfile…" | 4 |
| 23 | expect | AC-BGR-25 | ok | css=[data-signal="redis_near_cap"] a[data-signal-action="queue_keys"][href="/workbench/redis?server=queue"] is visible | 2 |
| 24 | expect | AC-BGR-25 | ok | css=[data-signal="redis_near_cap"] [data-signal-action="detail"] is visible | 3 |
| 25 | expect css=[data-server-row="redis-queue"] | AC-BGR-20 | ok | text of css=[data-server-row="redis-queue"] (1): "Redis · fila127.0.0.1:6380 · nunca despeja, AOF a cada segundoperto do teto6.0.163 de 3 MBDetalhes" | 4 |
| 26 | screenshot |  | ok | screenshot services-attention-uninstall-step-26-services-attention-near-cap.png | 123 |
| 27 | click css=[data-signal="redis_near_cap"] [data-signal-action="deta… |  | ok | click css=[data-signal="redis_near_cap"] [data-signal-action="detail"] | 42 |
| 28 | wait css=[data-server-drawer="redis-queue"] |  | ok | css=[data-server-drawer="redis-queue"] is visible | 208 |
| 29 | click css=[data-server-action="uninstall"] |  | ok | click css=[data-server-action="uninstall"] | 100 |
| 30 | wait css=[data-server-dialog="uninstall"] |  | ok | css=[data-server-dialog="uninstall"] is visible | 6 |
| 31 | click css=[data-server-field="purge-data"] |  | ok | click css=[data-server-field="purge-data"] | 70 |
| 32 | wait css=[data-server-field="typed-server"] |  | ok | css=[data-server-field="typed-server"] is visible | 7 |
| 33 | expect css=[data-server-confirm="uninstall"] | AC-BGR-42 | ok | text of css=[data-server-confirm="uninstall"] (1): "Gerar dump e apagar" | 7 |
| 34 | fill css=[data-server-field="typed-server"] |  | ok | filled css=[data-server-field="typed-server"] with "redis" | 18 |
| 35 | wait |  | ok | waited 800ms | 805 |
| 36 | click css=[data-server-confirm="uninstall"] |  | ok | click css=[data-server-confirm="uninstall"] | 26 |
| 37 | expect css=[data-server-error="uninstall"] | AC-BGR-42 | ok | text of css=[data-server-error="uninstall"] (1): "O nome não confere. Digite redis-queue." | 4 |
| 38 | eval | AC-BGR-42 | ok | eval → true | 2 |
| 39 | screenshot |  | ok | screenshot services-attention-uninstall-step-39-services-attention-purge-mismatch.png | 114 |
| 40 | fill css=[data-server-field="typed-server"] |  | ok | filled css=[data-server-field="typed-server"] with "redis-queue" | 10 |
| 41 | click css=[data-server-confirm="uninstall"] |  | ok | click css=[data-server-confirm="uninstall"] | 39 |
| 42 | wait |  | ok | "Dump gerado; desinstalando Redis · fila e apagando os dados." appeared | 1360 |
| 43 | eval | AC-BGR-42 | ok | eval → ok | 8040 |
| 44 | expect css=[data-server-row="redis-queue"] + [data-server-job="succ… | AC-BGR-42 | ok | text of css=[data-server-row="redis-queue"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoRemovendo o pacote redis-serverDesinstalado com os dados apagados (o dump ficou guarda… | 5 |
| 45 | expect | AC-BGR-25 | ok | css=[data-signal-target="redis-queue"] is not visible | 2 |
| 46 | screenshot |  | ok | screenshot services-attention-uninstall-step-46-services-attention-purged.png | 88 |
| 47 | click css=[data-server-row="postgresql"] [data-server-action="deta… |  | ok | click css=[data-server-row="postgresql"] [data-server-action="detail"] | 50 |
| 48 | wait css=[data-server-drawer="postgresql"] |  | ok | css=[data-server-drawer="postgresql"] is visible | 209 |
| 49 | click css=[data-server-action="uninstall"] |  | ok | click css=[data-server-action="uninstall"] | 50 |
| 50 | wait css=[data-server-dialog="uninstall"] |  | ok | css=[data-server-dialog="uninstall"] is visible | 7 |
| 51 | eval | AC-BGR-42 | ok | eval → true | 2 |
| 52 | expect css=[data-server-dialog="uninstall"] | AC-BGR-42 | ok | text of css=[data-server-dialog="uninstall"] (1): "Desinstalar PostgreSQL?O pacote sai do VPS. Por padrão os dados ficam no disco, e instalar de novo volta a usá-los.O que…" | 7 |
| 53 | screenshot |  | ok | screenshot services-attention-uninstall-step-53-services-servers-uninstall-modal.png | 96 |
| 54 | wait |  | ok | waited 800ms | 810 |
| 55 | click css=[data-server-confirm="uninstall"] |  | ok | click css=[data-server-confirm="uninstall"] | 71 |
| 56 | wait |  | ok | "Desinstalando PostgreSQL; os dados ficam no disco." appeared | 111 |
| 57 | eval |  | ok | eval → ok | 7052 |
| 58 | eval | AC-BGR-42 | ok | eval → ok | 2 |
| 59 | expect css=[data-server-row="postgresql"] | AC-BGR-42 | ok | text of css=[data-server-row="postgresql"] (1): "PostgreSQLpacote postgresql da distribuiçãodesinstalado · dados guardados—Os dados ficaram no disco; instalar de novo vo…" | 3 |
| 60 | screenshot |  | ok | screenshot services-attention-uninstall-step-60-services-servers-postgresql-removed.png | 99 |
| 61 | click css=[data-server-row="postgresql"] [data-server-action="inst… |  | ok | click css=[data-server-row="postgresql"] [data-server-action="install"] | 30 |
| 62 | wait |  | ok | waited 800ms | 800 |
| 63 | click css=[data-server-confirm="install"] |  | ok | click css=[data-server-confirm="install"] | 32 |
| 64 | eval | AC-BGR-42 | ok | eval → ok | 16070 |
| 65 | wait css=[data-server-row="postgresql"] + [data-server-job="succe… |  | ok | css=[data-server-row="postgresql"] + [data-server-job="succeeded"] is visible | 4 |
| 66 | expect css=[data-server-row="postgresql"] + [data-server-job="succe… | AC-BGR-42 | ok | text of css=[data-server-row="postgresql"] + [data-server-job="succeeded"] (1): "Pedido ao auxiliar de instalaçãoInstalando o pacote postgresql da distribuiçãoInicializando postgresql@14-main, escutan… | 3 |
| 67 | screenshot |  | ok | screenshot services-attention-uninstall-step-67-services-attention-postgresql-reinstalled.png | 89 |

## Console: 2 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()
- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 115 requests, 70 failed

