# Browser walkthrough — cloud-paid-subscribe-cancel

- Verdict: **FAIL** (8/9 steps executed ok, stopped at step 8)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-paid-flow.json (sha256 264dcdc2c364)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-paid-flow.json --slug=play-online-cloud`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-04 | PARTIAL | 7, 11, 39 |  |
| AC-CLOUD-03 | FAIL | 8, 10, 31 | page.evaluate: TypeError: Failed to fetch
    at eval (eval at evaluate (:311:30), <anonymous>:1:26)
    at eval (eval at evaluate (:311:30), <anonymous>:1:358)… |
| AC-CLOUD-01 | NOT_REACHED | 12, 17, 18, 28 |  |
| AC-CLOUD-02 | NOT_REACHED | 33, 34, 35, 36 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: text of role=article (2): "Flow Deckflow-deck · v0.1.5-vps.1GrátisVPS parcialKanban para equipes com workspaces, boards e memória em Markdown.Build…"; role=link[name="Assine para instalar"] is visible
- Visible result: role=article contains "Paid Deck"; visible: role=link[name="Assine para instalar"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 163 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 39 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 7 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 39 |
| 4 | wait |  | ok | waited 8000ms | 8003 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 73 |
| 6 | expect role=article |  | ok | text of role=article (2): "Flow Deckflow-deck · v0.1.5-vps.1GrátisVPS parcialKanban para equipes com workspaces, boards e memória em Markdown.Build…" | 20 |
| 7 | expect | AC-CLOUD-04 | ok | role=link[name="Assine para instalar"] is visible | 21 |
| 8 | eval | AC-CLOUD-03 | FAIL | page.evaluate: TypeError: Failed to fetch     at eval (eval at evaluate (:311:30), <anonymous>:1:26)     at eval (eval at evaluate (:311:30), <anonymous>:1:358)     at eval (<anonymous>)     at Utilit… | 20 |

## Console: 2 errors, 0 warnings, 0 page errors

- [error] Access to fetch at 'http://localhost:15080/api/apps/paid-deck/subscription' from origin 'https://play.127-0-0-1.sslip.io' has been blocked by CORS policy: Response to preflight request doesn't pass ac…
- [error] Failed to load resource: net::ERR_FAILED

## Network: 52 requests, 12 failed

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
        - paragraph: Requer assinatura deste app
        - link "Assine para instalar":
          - /url: http://marketplace:8080/apps/paid-deck/subscribe
- alert
```

