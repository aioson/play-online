# Browser walkthrough — support-install-queue-probe

- Verdict: **FAIL** (9/10 steps executed ok, stopped at step 9)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/bancos-gerenciados/support-install-queue-probe.json (sha256 4f20be1c78cf)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/bancos-gerenciados/support-install-queue-probe.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9334`

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: css=[data-catalog-slug="queue-probe"] button is visible
- Visible result: visible: css=[data-catalog-slug="queue-probe"] button

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 367 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 71 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 12 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 143 |
| 4 | wait |  | ok | waited 8000ms | 8007 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 105 |
| 6 | expect |  | ok | css=[data-catalog-slug="queue-probe"] button is visible | 34 |
| 7 | click css=[data-catalog-slug="queue-probe"] button |  | ok | click css=[data-catalog-slug="queue-probe"] button | 52 |
| 8 | wait |  | ok | waited 3000ms | 3007 |
| 9 | fill placeholder=app.seudominio.com |  | FAIL | locator.fill: Timeout 30000ms exceeded. | 30007 |

## Console: 1 errors, 0 warnings, 0 page errors

- [error] Failed to load resource: the server responded with a status of 404 ()

## Network: 63 requests, 19 failed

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
      - paragraph: Dados
      - link "Bancada":
        - /url: /workbench
    - listitem:
      - link "Visão do servidor":
        - /url: /workbench/server
    - listitem:
      - link "Redis":
        - /url: /workbench/redis
    - listitem:
      - paragraph: Trabalho de fundo
      - link "Execuções":
        - /url: /runs
    - listitem:
      - link "Marca-passo":
        - /url: /heartbeat
- main:
  - heading "Catálogo" [level=1]
  - paragraph: Apps oficiais e de terceiros publicados no aioson.com com suporte a VPS. O build é baixado e verificado por checksum antes de instalar.
  - list:
    - listitem:
      - article:
        - heading "BG Probe" [level=2]
        - paragraph: bg-probe · v0.1.0
        - text: Grátis
        - paragraph: "App de bancada do play-vivo: declara agendas, o worker probe-worker e as filas outbox e jobs no manifest 2.1 e registra cada chamada que o Play faz às rotas dele."
        - button "Instalar"
    - listitem:
      - article:
        - heading "DB Probe" [level=2]
        - paragraph: db-probe · v0.1.0
        - text: Grátis
        - paragraph: "App de bancada com Prisma/MySQL: grava e lê notas para provar o banco que o Play cria para o app."
        - button "Instalar"
    - listitem:
      - article:
        - heading "Flow Deck" [level=2]
        - paragraph: flow-deck · v0.1.5-vps.1
        - text: Grátis VPS parcial
        - paragraph: Kanban para equipes com workspaces, boards e memória em Markdown.
        - paragraph: "Build de simulação: serve a interface e conversa com o AIOSON Auth deste VPS, mas sem o backend Express + Prisma. Workspaces, boards e cartões não persistem nesta instalação."
        - button "Instalar"
    - listitem:
      - article:
        - heading "Free Deck" [level=2]
```

