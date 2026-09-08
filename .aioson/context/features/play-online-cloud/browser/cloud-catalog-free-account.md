# Browser walkthrough — cloud-catalog-free-account

- Verdict: **FAIL** (17/18 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-catalog.json (sha256 1f4c7fd5cd22)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-catalog.json --slug=play-online-cloud`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-04 | FAIL | 7, 8, 9, 10, 11, 12, 13 | expected page shows "Requer assinatura deste app"; "Requer assinatura deste app" not on page |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: url is https://play.127-0-0-1.sslip.io/apps; "Flow Deck" found 1×; "Paid Deck" found 1×; "Grátis" found 1×; "Pago" found 1×; role=link[name="Assine para instalar"] is visible
- Visible result: url contains "/apps"; page shows "Flow Deck"; page shows "Paid Deck"; page shows "Grátis"; page shows "Pago"; visible: role=link[name="Assine para instalar"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 3067 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 31 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 8 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 39 |
| 4 | wait |  | ok | waited 8000ms | 8008 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 66 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 7 | goto | AC-CLOUD-04 | ok | navigated to https://play.127-0-0-1.sslip.io/install | 102 |
| 8 | expect | AC-CLOUD-04 | ok | "Flow Deck" found 1× | 21 |
| 9 | expect | AC-CLOUD-04 | ok | "Paid Deck" found 1× | 2 |
| 10 | expect | AC-CLOUD-04 | ok | "Grátis" found 1× | 2 |
| 11 | expect | AC-CLOUD-04 | ok | "Pago" found 1× | 2 |
| 12 | expect | AC-CLOUD-04 | FAIL | expected page shows "Requer assinatura deste app"; "Requer assinatura deste app" not on page | 30093 |
| 13 | expect | AC-CLOUD-04 | ok | role=link[name="Assine para instalar"] is visible | 3 |
| 14 | snapshot |  | ok | aria snapshot: 57 lines | 7 |
| 15 | screenshot |  | ok | screenshot cloud-catalog-free-account-step-15-catalogo-conta-gratuita.png | 42 |
| 16 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 110 |
| 17 | snapshot |  | ok | aria snapshot: 80 lines | 50 |

## Network: 97 requests, 19 failed

## Warnings

- step 0: landed on a login wall (https://play.127-0-0-1.sslip.io/login); attach to the operator's signed-in browser with --cdp instead of scripting credentials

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
- main:
  - heading "Catálogo" [level=1]
  - paragraph: Apps oficiais e de terceiros publicados no aioson.com com suporte a VPS. O build é baixado e verificado por checksum antes de instalar.
  - list:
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
        - heading "Paid Deck" [level=2]
        - paragraph: paid-deck · v0.1.0-vps.1
        - text: Pago VPS parcial
        - paragraph: "App PAID de simulação (play-online-cloud): só instala com assinatura ativa na conta."
        - paragraph: "Build de simulação: serve só a interface de aviso, sem backend."
        - paragraph: Assinatura deste app vencida
        - link "Assine para instalar":
          - /url: http://marketplace:8080/apps/paid-deck/subscribe
- alert
```

