# Browser walkthrough — redis-workbench

- Verdict: **PASS** (134/134 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/redis-workbench.json (sha256 f43e6630a405)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/redis-workbench.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9334`
- Artifacts: the folder holds this run only (6 file(s), 720 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BGR-32 | PASS | 8, 10, 11, 12, 13, 14, 16, 17, 21, 22, 23, 24, 25, 26, 29, 31, 33, 38 |  |
| AC-BGR-41 | PASS | 9 |  |
| AC-BGR-33 | PASS | 39, 40, 41, 42, 71, 72, 76, 77, 86, 90, 91, 94, 95, 97, 100, 101, 104, 105, 109, 115, 119, 120, 124, 128, 129, 130, 133 |  |
| AC-BGR-34 | PASS | 47, 51, 55, 59, 63, 67, 68, 81, 113, 114, 115 |  |

## Production-path smoke (derived)

- Entry: https://queue-probe.127-0-0-1.sslip.io/
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-redis-workbench][data-redis-server="cache"][data-redis-prefix="queue-probe:"] is visible; eval → /workbench/redis; css=[data-redis-metrics="ok"] is visible; text of css=[data-redis-metrics] (1): "Chaves no servidor11 com o prefixo queue-probe:Memória875 KB de 256 MBAcertos no cache100 %desde o último reinício do se…"; text of css=[data-redis-metrics] (1): "Chaves no servidor11 com o prefixo queue-probe:Memória875 KB de 256 MBAcertos no cache100 %desde o último reinício do se…"; text of css=[data-redis-metrics] (1): "Chaves no servidor11 com o prefixo queue-probe:Memória875 KB de 256 MBAcertos no cache100 %desde o último reinício do se…"; css=[data-redis-key="queue-probe:cache:last-visit"] is visible; css=[data-redis-detail="ok"][data-redis-detail-key="queue-probe:cache:last-visit"] is visible; css=[data-redis-value="string"] is visible; css=[data-redis-workbench][data-redis-server="queue"] is visible; text of css=[data-redis-metrics] (1): "Chaves no servidor1414 com o prefixo queue-probe:Memória1,0 MB de 256 MBJobs BullMQ3 esperando2 falharamAo bater no teto…"; text of css=[data-redis-metrics] (1): "Chaves no servidor1414 com o prefixo queue-probe:Memória1,0 MB de 256 MBJobs BullMQ3 esperando2 falharamAo bater no teto…"; text of css=[data-redis-metrics] (1): "Chaves no servidor1414 com o prefixo queue-probe:Memória1,0 MB de 256 MBJobs BullMQ3 esperando2 falharamAo bater no teto…"; text of css=[data-redis-metrics] (1): "Chaves no servidor1414 com o prefixo queue-probe:Memória1,0 MB de 256 MBJobs BullMQ3 esperando2 falharamAo bater no teto…"; "chaves · lidas por SCAN, 200 por vez" found 1×; eval → ok; eval → ok; eval → ok; css=[data-redis-value="list"] is visible; eval → ok; css=[data-redis-value="hash"] is visible; css=[data-redis-action="edit-ttl"][disabled] is visible; css=[data-redis-action="delete-key"][disabled] is visible; css=[data-redis-action="flush-prefix"][disabled] is visible; "Apagar e mudar o TTL pedem a escrita liberada no topo." found 1×; text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory
(recusado) CONFIG não roda pela bancada."; text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory
(recusado) CONFIG não roda pela bancada.queue-probe:› KEYS *
(recusado) KEYS não roda…"; text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory
(recusado) CONFIG não roda pela bancada.queue-probe:› KEYS *
(recusado) KEYS não roda…"; text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory
(recusado) CONFIG não roda pela bancada.queue-probe:› KEYS *
(recusado) KEYS não roda…"; text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory
(recusado) CONFIG não roda pela bancada.queue-probe:› KEYS *
(recusado) KEYS não roda…"; text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory
(recusado) CONFIG não roda pela bancada.queue-probe:› KEYS *
(recusado) KEYS não roda…"; text of css=[data-toasts] (1): "Libere a escrita antes de esvaziar o servidor."; css=[data-reauth-dialog="password"] is visible; text of css=dialog[open] (1): "Liberar escrita em queue-probe: no servidor de fila?Por 10 minutos, você pode apagar chaves, mudar TTL, esvaziar o prefi…"; text of css=[data-write-seal="unlocked"] (1): "Escrita liberadaVocê pode mudar TTL, apagar e esvaziar queue-probe: no servidor de fila. Tudo vai para a auditoria.09:58…"; text of css=[data-toasts] (1): "Libere a escrita antes de esvaziar o servidor.Escrita liberada em queue-probe: por 10 minutos."; text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory
(recusado) CONFIG não roda pela bancada.queue-probe:› KEYS *
(recusado) KEYS não roda…"; css=[data-redis-detail-key="queue-probe:bancada:ttl"] is visible; css=[data-redis-dialog="ttl"] is visible; text of css=[data-redis-ttl-error] (1): "Use um número inteiro de 1 a 2592000 segundos."; eval → true; text of css=[data-toasts] (1): "TTL de queue-probe:bancada:ttl atualizado."; text of css=[data-redis-detail] (1): "queue-probe:bancada:ttlstringTTL3600 s (1 h)Servidorfila · 127.0.0.1:6380valorEditar TTLApagar chave"; text of css=[data-redis-dialog="delete"] (1): "Apagar queue-probe:bancada:ttl?A chave some na hora. O valor fica guardado por 10 segundos para você desfazer; depois di…"; text of css=[data-toasts] (1): "TTL de queue-probe:bancada:ttl atualizado.Chave queue-probe:bancada:ttl apagada. O valor fica guardado por 10 s para des…"; css=[data-redis-key="queue-probe:bancada:ttl"] is not visible; text of css=[data-toasts] (1): "TTL de queue-probe:bancada:ttl atualizado.Chave queue-probe:bancada:ttl de volta."; css=[data-redis-key="queue-probe:bancada:ttl"] is visible; text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory
(recusado) CONFIG não roda pela bancada.queue-probe:› KEYS *
(recusado) KEYS não roda…"; text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory
(recusado) CONFIG não roda pela bancada.queue-probe:› KEYS *
(recusado) KEYS não roda…"; css=[data-redis-dialog="flush-server"] is visible; text of css=[data-redis-dialog="flush-server"] (1): "Esvaziar o servidor de fila inteiro?Apaga as chaves de todos os apps neste servidor, não só de queue-probe:. Jobs espera…"; css=[data-redis-dialog="flush-server"] is not visible; text of css=[data-redis-dialog="flush-prefix"] (1): "Esvaziar queue-probe: no servidor de fila?Apaga as 16 chaves do prefixo neste servidor, inclusive 3 jobs esperando e 2 f…"; text of css=[data-redis-dialog="flush-prefix"] (1): "Esvaziar queue-probe: no servidor de fila?Apaga as 16 chaves do prefixo neste servidor, inclusive 3 jobs esperando e 2 f…"; text of css=[data-redis-dialog="flush-prefix"] (1): "Esvaziar queue-probe: no servidor de fila?Apaga as 16 chaves do prefixo neste servidor, inclusive 3 jobs esperando e 2 f…"; text of css=[data-toasts] (1): "Chave queue-probe:bancada:ttl de volta.Dump salvo em /opt/aioson/play-online/dumps/queue-probe-queue-20261014-060240Z.js…"; text of css=[data-toasts] (1): "Chave queue-probe:bancada:ttl de volta.Dump salvo em /opt/aioson/play-online/dumps/queue-probe-queue-20261014-060240Z.js…"; css=[data-redis-key="queue-probe:bull:parada:wait"] is not visible; css=[data-write-seal="protected"] is visible
- Visible result: visible: css=[data-redis-workbench][data-redis-server="cache"][data-redis-prefix="queue-probe:"]; visible: css=[data-redis-metrics="ok"]; css=[data-redis-metrics] contains "apaga as menos usadas"; css=[data-redis-metrics] contains "não grava no disco"; css=[data-redis-metrics] contains "Acertos no cache"; visible: css=[data-redis-key="queue-probe:cache:last-visit"]; visible: css=[data-redis-detail="ok"][data-redis-detail-key="queue-probe:cache:last-visit"]; visible: css=[data-redis-value="string"]; visible: css=[data-redis-workbench][data-redis-server="queue"]; css=[data-redis-metrics] contains "3 esperando"; css=[data-redis-metrics] contains "2 falharam"; css=[data-redis-metrics] contains "nunca apaga sozinho"; css=[data-redis-metrics] contains "grava no disco a cada segundo (AOF)"; page shows "chaves · lidas por SCAN, 200 por vez"; visible: css=[data-redis-value="list"]; visible: css=[data-redis-value="hash"]; visible: css=[data-redis-action="edit-ttl"][disabled]; visible: css=[data-redis-action="delete-key"][disabled]; visible: css=[data-redis-action="flush-prefix"][disabled]; page shows "Apagar e mudar o TTL pedem a escrita liberada no topo."; css=[data-redis-console-output] contains "(recusado) CONFIG não roda pela bancada."; css=[data-redis-console-output] contains "KEYS não roda pela bancada. Use SCAN."; css=[data-redis-console-output] contains "(integer) 3"; css=[data-redis-console-output] contains "(integer) -1"; css=[data-redis-console-output] contains "(recusado) DEL escreve. Libere a escrita no topo para rodar."; css=[data-redis-console-output] contains "Abrindo a confirmação de esvaziar o servidor."; css=[data-toasts] contains "Libere a escrita antes de esvaziar o servidor."; visible: css=[data-reauth-dialog="password"]; css=dialog[open] contains "Liberar escrita em queue-probe: no servidor de fila?"; css=[data-write-seal="unlocked"] contains "Escrita liberada"; css=[data-toasts] contains "Escrita liberada em queue-probe: por 10 minutos."; css=[data-redis-console-output] contains "OK"; visible: css=[data-redis-detail-key="queue-probe:bancada:ttl"]; visible: css=[data-redis-dialog="ttl"]; css=[data-redis-ttl-error] contains "Use um número inteiro de 1 a 2592000 segundos."; css=[data-toasts] contains "TTL de queue-probe:bancada:ttl atualizado."; css=[data-redis-detail] contains "3600 s"; css=[data-redis-dialog="delete"] contains "O valor fica guardado por 10 segundos"; css=[data-toasts] contains "Chave queue-probe:bancada:ttl apagada. O valor fica guardado por 10 s para desfazer."; hidden: css=[data-redis-key="queue-probe:bancada:ttl"]; css=[data-toasts] contains "Chave queue-probe:bancada:ttl de volta."; visible: css=[data-redis-key="queue-probe:bancada:ttl"]; css=[data-redis-console-output] contains "(integer) 3"; css=[data-redis-console-output] contains "Abrindo a confirmação de esvaziar o servidor."; visible: css=[data-redis-dialog="flush-server"]; css=[data-redis-dialog="flush-server"] contains "Digite redis-queue para confirmar"; hidden: css=[data-redis-dialog="flush-server"]; css=[data-redis-dialog="flush-prefix"] contains "Esvaziar queue-probe: no servidor de fila?"; css=[data-redis-dialog="flush-prefix"] contains "inclusive 3 jobs esperando e 2 falhos"; css=[data-redis-dialog="flush-prefix"] contains "O nome não confere. Digite queue-probe:."; css=[data-toasts] contains "Dump salvo em /opt/aioson/play-online/dumps/queue-probe-queue-"; css=[data-toasts] contains "chaves apagadas."; hidden: css=[data-redis-key="queue-probe:bull:parada:wait"]; visible: css=[data-write-seal="protected"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://queue-probe.127-0-0-1.sslip.io/ | 361 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 425 |
| 2 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 80 |
| 3 | fill label=Password |  | ok | filled label=Password with (masked) | 21 |
| 4 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 213 |
| 5 | wait |  | ok | waited 8000ms | 8005 |
| 6 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/workbench/redis | 202 |
| 7 | wait |  | ok | waited 2500ms | 2508 |
| 8 | expect | AC-BGR-32 | ok | css=[data-redis-workbench][data-redis-server="cache"][data-redis-prefix="queue-probe:"] is visible | 42 |
| 9 | eval | AC-BGR-41 | ok | eval → /workbench/redis | 6 |
| 10 | expect | AC-BGR-32 | ok | css=[data-redis-metrics="ok"] is visible | 4 |
| 11 | expect css=[data-redis-metrics] | AC-BGR-32 | ok | text of css=[data-redis-metrics] (1): "Chaves no servidor11 com o prefixo queue-probe:Memória875 KB de 256 MBAcertos no cache100 %desde o último reinício do se…" | 31 |
| 12 | expect css=[data-redis-metrics] | AC-BGR-32 | ok | text of css=[data-redis-metrics] (1): "Chaves no servidor11 com o prefixo queue-probe:Memória875 KB de 256 MBAcertos no cache100 %desde o último reinício do se…" | 5 |
| 13 | expect css=[data-redis-metrics] | AC-BGR-32 | ok | text of css=[data-redis-metrics] (1): "Chaves no servidor11 com o prefixo queue-probe:Memória875 KB de 256 MBAcertos no cache100 %desde o último reinício do se…" | 5 |
| 14 | expect | AC-BGR-32 | ok | css=[data-redis-key="queue-probe:cache:last-visit"] is visible | 3 |
| 15 | click css=[data-redis-key="queue-probe:cache:last-visit"] |  | ok | click css=[data-redis-key="queue-probe:cache:last-visit"] | 43 |
| 16 | expect | AC-BGR-32 | ok | css=[data-redis-detail="ok"][data-redis-detail-key="queue-probe:cache:last-visit"] is visible | 116 |
| 17 | expect | AC-BGR-32 | ok | css=[data-redis-value="string"] is visible | 4 |
| 18 | screenshot |  | ok | screenshot redis-workbench-step-18-redis-cache.png | 123 |
| 19 | click css=[data-redis-tab="queue"] |  | ok | click css=[data-redis-tab="queue"] | 51 |
| 20 | wait |  | ok | waited 2500ms | 2501 |
| 21 | expect | AC-BGR-32 | ok | css=[data-redis-workbench][data-redis-server="queue"] is visible | 3 |
| 22 | expect css=[data-redis-metrics] | AC-BGR-32 | ok | text of css=[data-redis-metrics] (1): "Chaves no servidor1414 com o prefixo queue-probe:Memória1,0 MB de 256 MBJobs BullMQ3 esperando2 falharamAo bater no teto…" | 4 |
| 23 | expect css=[data-redis-metrics] | AC-BGR-32 | ok | text of css=[data-redis-metrics] (1): "Chaves no servidor1414 com o prefixo queue-probe:Memória1,0 MB de 256 MBJobs BullMQ3 esperando2 falharamAo bater no teto…" | 4 |
| 24 | expect css=[data-redis-metrics] | AC-BGR-32 | ok | text of css=[data-redis-metrics] (1): "Chaves no servidor1414 com o prefixo queue-probe:Memória1,0 MB de 256 MBJobs BullMQ3 esperando2 falharamAo bater no teto…" | 4 |
| 25 | expect css=[data-redis-metrics] | AC-BGR-32 | ok | text of css=[data-redis-metrics] (1): "Chaves no servidor1414 com o prefixo queue-probe:Memória1,0 MB de 256 MBJobs BullMQ3 esperando2 falharamAo bater no teto…" | 7 |
| 26 | expect | AC-BGR-32 | ok | "chaves · lidas por SCAN, 200 por vez" found 1× | 4 |
| 27 | fill css=[data-redis-filter] |  | ok | filled css=[data-redis-filter] with "parada" | 18 |
| 28 | wait |  | ok | waited 1500ms | 1510 |
| 29 | eval | AC-BGR-32 | ok | eval → ok | 3 |
| 30 | eval |  | ok | eval → ok | 7 |
| 31 | eval | AC-BGR-32 | ok | eval → ok | 322 |
| 32 | click css=[data-redis-key="queue-probe:bull:parada:wait"] |  | ok | click css=[data-redis-key="queue-probe:bull:parada:wait"] | 62 |
| 33 | expect | AC-BGR-32 | ok | css=[data-redis-value="list"] is visible | 112 |
| 34 | fill css=[data-redis-filter] |  | ok | filled css=[data-redis-filter] with "" | 22 |
| 35 | eval |  | ok | eval → ok | 8 |
| 36 | wait |  | ok | waited 1500ms | 1511 |
| 37 | click css=[data-redis-key="queue-probe:bull:jobs:1"] |  | ok | click css=[data-redis-key="queue-probe:bull:jobs:1"] | 25 |
| 38 | expect | AC-BGR-32 | ok | css=[data-redis-value="hash"] is visible | 105 |
| 39 | expect | AC-BGR-33 | ok | css=[data-redis-action="edit-ttl"][disabled] is visible | 2 |
| 40 | expect | AC-BGR-33 | ok | css=[data-redis-action="delete-key"][disabled] is visible | 3 |
| 41 | expect | AC-BGR-33 | ok | css=[data-redis-action="flush-prefix"][disabled] is visible | 3 |
| 42 | expect | AC-BGR-33 | ok | "Apagar e mudar o TTL pedem a escrita liberada no topo." found 1× | 3 |
| 43 | screenshot |  | ok | screenshot redis-workbench-step-43-redis-queue-protected.png | 110 |
| 44 | fill css=[data-redis-console-input] |  | ok | filled css=[data-redis-console-input] with "CONFIG GET maxmemory" | 15 |
| 45 | click css=[data-redis-action="console-send"] |  | ok | click css=[data-redis-action="console-send"] | 48 |
| 46 | wait |  | ok | waited 1200ms | 1202 |
| 47 | expect css=[data-redis-console-output] | AC-BGR-34 | ok | text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory (recusado) CONFIG não roda pela bancada." | 7 |
| 48 | fill css=[data-redis-console-input] |  | ok | filled css=[data-redis-console-input] with "KEYS *" | 16 |
| 49 | click css=[data-redis-action="console-send"] |  | ok | click css=[data-redis-action="console-send"] | 61 |
| 50 | wait |  | ok | waited 1200ms | 1201 |
| 51 | expect css=[data-redis-console-output] | AC-BGR-34 | ok | text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory (recusado) CONFIG não roda pela bancada.queue-probe:› KEYS * (recusado) KEYS não roda…" | 4 |
| 52 | fill css=[data-redis-console-input] |  | ok | filled css=[data-redis-console-input] with "LLEN bull:parada:wait" | 9 |
| 53 | click css=[data-redis-action="console-send"] |  | ok | click css=[data-redis-action="console-send"] | 43 |
| 54 | wait |  | ok | waited 1200ms | 1210 |
| 55 | expect css=[data-redis-console-output] | AC-BGR-34 | ok | text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory (recusado) CONFIG não roda pela bancada.queue-probe:› KEYS * (recusado) KEYS não roda…" | 8 |
| 56 | fill css=[data-redis-console-input] |  | ok | filled css=[data-redis-console-input] with "TTL queue-probe:bull:jobs:1" | 14 |
| 57 | click css=[data-redis-action="console-send"] |  | ok | click css=[data-redis-action="console-send"] | 51 |
| 58 | wait |  | ok | waited 1200ms | 1206 |
| 59 | expect css=[data-redis-console-output] | AC-BGR-34 | ok | text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory (recusado) CONFIG não roda pela bancada.queue-probe:› KEYS * (recusado) KEYS não roda…" | 3 |
| 60 | fill css=[data-redis-console-input] |  | ok | filled css=[data-redis-console-input] with "DEL bull:jobs:1" | 9 |
| 61 | click css=[data-redis-action="console-send"] |  | ok | click css=[data-redis-action="console-send"] | 47 |
| 62 | wait |  | ok | waited 1200ms | 1200 |
| 63 | expect css=[data-redis-console-output] | AC-BGR-34 | ok | text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory (recusado) CONFIG não roda pela bancada.queue-probe:› KEYS * (recusado) KEYS não roda…" | 5 |
| 64 | fill css=[data-redis-console-input] |  | ok | filled css=[data-redis-console-input] with "FLUSHALL" | 14 |
| 65 | click css=[data-redis-action="console-send"] |  | ok | click css=[data-redis-action="console-send"] | 58 |
| 66 | wait |  | ok | waited 1200ms | 1207 |
| 67 | expect css=[data-redis-console-output] | AC-BGR-34 | ok | text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory (recusado) CONFIG não roda pela bancada.queue-probe:› KEYS * (recusado) KEYS não roda…" | 4 |
| 68 | expect css=[data-toasts] | AC-BGR-34 | ok | text of css=[data-toasts] (1): "Libere a escrita antes de esvaziar o servidor." | 2 |
| 69 | screenshot |  | ok | screenshot redis-workbench-step-69-redis-console-locked.png | 100 |
| 70 | click css=[data-redis-action="unlock"] |  | ok | click css=[data-redis-action="unlock"] | 38 |
| 71 | expect | AC-BGR-33 | ok | css=[data-reauth-dialog="password"] is visible | 115 |
| 72 | expect css=dialog[open] | AC-BGR-33 | ok | text of css=dialog[open] (1): "Liberar escrita em queue-probe: no servidor de fila?Por 10 minutos, você pode apagar chaves, mudar TTL, esvaziar o prefi…" | 5 |
| 73 | fill css=[data-reauth-field="name"] |  | ok | filled css=[data-reauth-field="name"] with "queue-probe:" | 12 |
| 74 | fill css=[data-reauth-field="secret"] |  | ok | filled css=[data-reauth-field="secret"] with (masked) | 15 |
| 75 | click css=[data-reauth-submit] |  | ok | click css=[data-reauth-submit] | 53 |
| 76 | expect css=[data-write-seal="unlocked"] | AC-BGR-33 | ok | text of css=[data-write-seal="unlocked"] (1): "Escrita liberadaVocê pode mudar TTL, apagar e esvaziar queue-probe: no servidor de fila. Tudo vai para a auditoria.09:58…" | 121 |
| 77 | expect css=[data-toasts] | AC-BGR-33 | ok | text of css=[data-toasts] (1): "Libere a escrita antes de esvaziar o servidor.Escrita liberada em queue-probe: por 10 minutos." | 7 |
| 78 | fill css=[data-redis-console-input] |  | ok | filled css=[data-redis-console-input] with "SET bancada:ttl valor" | 12 |
| 79 | click css=[data-redis-action="console-send"] |  | ok | click css=[data-redis-action="console-send"] | 331 |
| 80 | wait |  | ok | waited 1200ms | 1209 |
| 81 | expect css=[data-redis-console-output] | AC-BGR-34 | ok | text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory (recusado) CONFIG não roda pela bancada.queue-probe:› KEYS * (recusado) KEYS não roda…" | 4 |
| 82 | wait |  | ok | waited 1500ms | 1513 |
| 83 | click css=[data-redis-key="queue-probe:bancada:ttl"] |  | ok | click css=[data-redis-key="queue-probe:bancada:ttl"] | 41 |
| 84 | expect |  | ok | css=[data-redis-detail-key="queue-probe:bancada:ttl"] is visible | 119 |
| 85 | click css=[data-redis-action="edit-ttl"] |  | ok | click css=[data-redis-action="edit-ttl"] | 132 |
| 86 | expect | AC-BGR-33 | ok | css=[data-redis-dialog="ttl"] is visible | 8 |
| 87 | wait |  | ok | waited 600ms | 607 |
| 88 | fill css=[data-redis-ttl-input] |  | ok | filled css=[data-redis-ttl-input] with "0" | 17 |
| 89 | click css=[data-redis-confirm="ttl"] |  | ok | click css=[data-redis-confirm="ttl"] | 59 |
| 90 | expect css=[data-redis-ttl-error] | AC-BGR-33 | ok | text of css=[data-redis-ttl-error] (1): "Use um número inteiro de 1 a 2592000 segundos." | 4 |
| 91 | eval | AC-BGR-33 | ok | eval → true | 2 |
| 92 | fill css=[data-redis-ttl-input] |  | ok | filled css=[data-redis-ttl-input] with "3600" | 14 |
| 93 | click css=[data-redis-confirm="ttl"] |  | ok | click css=[data-redis-confirm="ttl"] | 52 |
| 94 | expect css=[data-toasts] | AC-BGR-33 | ok | text of css=[data-toasts] (1): "TTL de queue-probe:bancada:ttl atualizado." | 123 |
| 95 | expect css=[data-redis-detail] | AC-BGR-33 | ok | text of css=[data-redis-detail] (1): "queue-probe:bancada:ttlstringTTL3600 s (1 h)Servidorfila · 127.0.0.1:6380valorEditar TTLApagar chave" | 6 |
| 96 | click css=[data-redis-action="delete-key"] |  | ok | click css=[data-redis-action="delete-key"] | 43 |
| 97 | expect css=[data-redis-dialog="delete"] | AC-BGR-33 | ok | text of css=[data-redis-dialog="delete"] (1): "Apagar queue-probe:bancada:ttl?A chave some na hora. O valor fica guardado por 10 segundos para você desfazer; depois di…" | 9 |
| 98 | wait |  | ok | waited 600ms | 611 |
| 99 | click css=[data-redis-confirm="delete"] |  | ok | click css=[data-redis-confirm="delete"] | 54 |
| 100 | expect css=[data-toasts] | AC-BGR-33 | ok | text of css=[data-toasts] (1): "TTL de queue-probe:bancada:ttl atualizado.Chave queue-probe:bancada:ttl apagada. O valor fica guardado por 10 s para des…" | 121 |
| 101 | expect | AC-BGR-33 | ok | css=[data-redis-key="queue-probe:bancada:ttl"] is not visible | 3 |
| 102 | screenshot |  | ok | screenshot redis-workbench-step-102-redis-deleted-undo.png | 175 |
| 103 | click xpath=//*[@data-toasts]//button[normalize-space()='Desfazer'… |  | ok | click xpath=//*[@data-toasts]//button[normalize-space()='Desfazer'] | 41 |
| 104 | expect css=[data-toasts] | AC-BGR-33 | ok | text of css=[data-toasts] (1): "TTL de queue-probe:bancada:ttl atualizado.Chave queue-probe:bancada:ttl de volta." | 115 |
| 105 | expect | AC-BGR-33 | ok | css=[data-redis-key="queue-probe:bancada:ttl"] is visible | 113 |
| 106 | fill css=[data-redis-console-input] |  | ok | filled css=[data-redis-console-input] with "TTL bancada:ttl" | 17 |
| 107 | click css=[data-redis-action="console-send"] |  | ok | click css=[data-redis-action="console-send"] | 56 |
| 108 | wait |  | ok | waited 1200ms | 1215 |
| 109 | expect css=[data-redis-console-output] | AC-BGR-33 | ok | text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory (recusado) CONFIG não roda pela bancada.queue-probe:› KEYS * (recusado) KEYS não roda…" | 4 |
| 110 | fill css=[data-redis-console-input] |  | ok | filled css=[data-redis-console-input] with "FLUSHALL" | 9 |
| 111 | click css=[data-redis-action="console-send"] |  | ok | click css=[data-redis-action="console-send"] | 50 |
| 112 | wait |  | ok | waited 1200ms | 1212 |
| 113 | expect css=[data-redis-console-output] | AC-BGR-34 | ok | text of css=[data-redis-console-output] (1): "queue-probe:› CONFIG GET maxmemory (recusado) CONFIG não roda pela bancada.queue-probe:› KEYS * (recusado) KEYS não roda…" | 4 |
| 114 | expect | AC-BGR-34 | ok | css=[data-redis-dialog="flush-server"] is visible | 2 |
| 115 | expect css=[data-redis-dialog="flush-server"] | AC-BGR-33, AC-BGR-34 | ok | text of css=[data-redis-dialog="flush-server"] (1): "Esvaziar o servidor de fila inteiro?Apaga as chaves de todos os apps neste servidor, não só de queue-probe:. Jobs espera…" | 3 |
| 116 | click xpath=//*[@data-redis-dialog='flush-server']//button[normali… |  | ok | click xpath=//*[@data-redis-dialog='flush-server']//button[normalize-space()='Cancelar'] | 50 |
| 117 | expect |  | ok | css=[data-redis-dialog="flush-server"] is not visible | 3 |
| 118 | click css=[data-redis-action="flush-prefix"] |  | ok | click css=[data-redis-action="flush-prefix"] | 51 |
| 119 | expect css=[data-redis-dialog="flush-prefix"] | AC-BGR-33 | ok | text of css=[data-redis-dialog="flush-prefix"] (1): "Esvaziar queue-probe: no servidor de fila?Apaga as 16 chaves do prefixo neste servidor, inclusive 3 jobs esperando e 2 f…" | 6 |
| 120 | expect css=[data-redis-dialog="flush-prefix"] | AC-BGR-33 | ok | text of css=[data-redis-dialog="flush-prefix"] (1): "Esvaziar queue-probe: no servidor de fila?Apaga as 16 chaves do prefixo neste servidor, inclusive 3 jobs esperando e 2 f…" | 3 |
| 121 | wait |  | ok | waited 600ms | 613 |
| 122 | fill css=[data-redis-flush-input] |  | ok | filled css=[data-redis-flush-input] with "queue" | 8 |
| 123 | click css=[data-redis-confirm="flush-prefix"] |  | ok | click css=[data-redis-confirm="flush-prefix"] | 45 |
| 124 | expect css=[data-redis-dialog="flush-prefix"] | AC-BGR-33 | ok | text of css=[data-redis-dialog="flush-prefix"] (1): "Esvaziar queue-probe: no servidor de fila?Apaga as 16 chaves do prefixo neste servidor, inclusive 3 jobs esperando e 2 f…" | 2 |
| 125 | fill css=[data-redis-flush-input] |  | ok | filled css=[data-redis-flush-input] with "queue-probe:" | 11 |
| 126 | screenshot |  | ok | screenshot redis-workbench-step-126-redis-flush-prefix.png | 130 |
| 127 | click css=[data-redis-confirm="flush-prefix"] |  | ok | click css=[data-redis-confirm="flush-prefix"] | 51 |
| 128 | expect css=[data-toasts] | AC-BGR-33 | ok | text of css=[data-toasts] (1): "Chave queue-probe:bancada:ttl de volta.Dump salvo em /opt/aioson/play-online/dumps/queue-probe-queue-20261014-060240Z.js…" | 114 |
| 129 | expect css=[data-toasts] | AC-BGR-33 | ok | text of css=[data-toasts] (1): "Chave queue-probe:bancada:ttl de volta.Dump salvo em /opt/aioson/play-online/dumps/queue-probe-queue-20261014-060240Z.js…" | 2 |
| 130 | expect | AC-BGR-33 | ok | css=[data-redis-key="queue-probe:bull:parada:wait"] is not visible | 4 |
| 131 | screenshot |  | ok | screenshot redis-workbench-step-131-redis-flushed.png | 120 |
| 132 | click css=[data-redis-action="lock"] |  | ok | click css=[data-redis-action="lock"] | 49 |
| 133 | expect | AC-BGR-33 | ok | css=[data-write-seal="protected"] is visible | 122 |

## Console: 2 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()
- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 109 requests, 57 failed

