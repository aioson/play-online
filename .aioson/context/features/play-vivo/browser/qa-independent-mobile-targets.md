# Browser walkthrough — qa-independent-mobile-targets

- Verdict: **FAIL** (7/8 steps executed ok, stopped at step 7)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/play-vivo/qa-independent-mobile-targets.json (sha256 3ce66fcde96b)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-vivo/qa-independent-mobile-targets.json --url=https://play.127-0-0-1.sslip.io --slug=play-vivo --cdp=http://127.0.0.1:9443`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PV-43 | FAIL | 6, 7 | eval returned 21, expected 0 |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules
- Trigger: (none)
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules; eval → [{"tag":"SELECT","action":null,"label":"Trocar idioma","width":157,"height":29},{"tag":"BUTTON","action":null,"label":"T…; eval → true
- Visible result: url contains "/apps/bg-probe/schedules"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 186 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps/bg-probe/schedules | 1 |
| 2 | wait css=[data-testid="clock-staff"] svg |  | ok | css=[data-testid="clock-staff"] svg is visible | 253 |
| 3 | snapshot |  | ok | aria snapshot: 92 lines | 21 |
| 4 | eval |  | ok | eval → [{"tag":"SELECT","action":null,"label":"Trocar idioma","width":157,"height":29},{"tag":"BUTTON","action":null,"label":"T… | 3 |
| 5 | screenshot |  | ok | screenshot qa-independent-mobile-targets-step-05-qa-360-small-targets.png | 87 |
| 6 | eval | AC-PV-43 | ok | eval → true | 2 |
| 7 | eval | AC-PV-43 | FAIL | eval returned 21, expected 0 | 1 |

## Network: 33 requests, 12 failed

## Page at failure (aria snapshot)

```
- banner:
  - text: AIOSON Play Online · aioson-vps
  - region "Menu do usuário":
    - text: dono@simulacao.test
    - combobox "Trocar idioma":
      - option "Português (Brasil)" [selected]
      - option "English"
    - button "Tema claro":
      - img
    - button "Sair":
      - img
- navigation "Primary":
  - list:
    - listitem:
      - link "Apps":
        - /url: /apps
    - listitem:
      - link "Catálogo":
        - /url: /install
    - listitem:
      - link "Repositório":
        - /url: /repository
    - listitem:
      - link "Domínios":
        - /url: /domains
    - listitem:
      - link "Serviços":
        - /url: /services
    - listitem:
      - link "Configurações":
        - /url: /settings
    - listitem:
      - link "Logs":
        - /url: /apps?view=logs
    - listitem:
      - link "Execuções":
        - /url: /runs
    - listitem:
      - link "Marca-passo":
        - /url: /heartbeat
- main:
  - link "bg-probe":
    - /url: /apps/bg-probe
  - heading "bg-probe" [level=1]
  - paragraph: v0.1.0 · status running
  - navigation "Seções do app":
    - link "Agendas 4":
      - /url: /apps/bg-probe/schedules
    - link "Filas":
      - /url: /apps/bg-probe/queues
    - link "Workers":
      - /url: /apps/bg-probe/workers
    - link "Execuções":
      - /url: /apps/bg-probe/runs
  - button "Limites"
  - region "Pauta do relógio · últimos 60 min":
    - paragraph: Pauta do relógio · últimos 60 min
    - paragraph: 92 execuções 60 ok 3 falharam 20 puladas ou perdidas
    - paragraph: Cada risco é uma batida do marca-passo, o agendador do sistema chamando o Play a cada minuto. Cada bolinha é algo que rodou nesta VPS.
    - 'img "Pauta do relógio, últimos 60 minutos: 59 batidas, 1 minutos sem batida, 92 execuções."': 05:24 06:23 agora
    - list "Pauta do relógio · últimos 60 min":
      - listitem: ok
      - listitem: falhou
      - listitem: retentando
      - listitem: pulada ou perdida
      - listitem: batida não chegou
  - region "Agendas declaradas":
    - paragraph: Agendas declaradas
    - list:
      - listitem:
        - text: tick /jobs/tick a cada minuto * * * * * · UTC 06:24 ok às 06:23 ativa
        - button "Rodar agora"
        - button "Pausar"
        - button "Ajustar tick"
      - listitem:
        - text: falha /jobs/falha a cada 5 min */5 * * * * · Sao Paulo 06:25 pulada às 06:20 ativa
        - button "Rodar agora"
        - button "Pausar"
        - button "Ajustar falha"
      - listitem:
```

