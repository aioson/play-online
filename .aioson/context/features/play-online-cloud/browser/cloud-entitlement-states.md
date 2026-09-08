# Browser walkthrough — cloud-entitlement-states

- Verdict: **FAIL** (39/40 steps executed ok, stopped at step 39)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-states.json (sha256 6a5746e03ea1)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-states.json --slug=play-online-cloud`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-01 | PARTIAL | 18, 21, 64 |  |
| AC-CLOUD-02 | PARTIAL | 19, 20, 32, 33, 44, 45, 57, 58 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: xpath=//a[@href='/apps/flow-deck'] count = 0; eval → paid_missing; url is https://play.127-0-0-1.sslip.io/install/wizard; "Este app precisa de assinatura" found 1×; role=link[name="Assinar no aioson.com"] is visible; "Nada foi baixado" found 1×; eval → paid_expired; url is https://play.127-0-0-1.sslip.io/install/wizard; "Sua assinatura deste app venceu" found 1×; role=link[name="Renovar no aioson.com"] is visible; eval → identity_rejected
- Visible result: xpath=//a[@href='/apps/flow-deck'] = 0; url contains "/install/wizard"; page shows "Este app precisa de assinatura"; visible: role=link[name="Assinar no aioson.com"]; page shows "Nada foi baixado"; url contains "/install/wizard"; page shows "Sua assinatura deste app venceu"; visible: role=link[name="Renovar no aioson.com"]

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/ | 138 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 33 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 6 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 49 |
| 4 | wait |  | ok | waited 8000ms | 8005 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/flow-deck | 125 |
| 6 | click role=button[name="Desinstalar"] |  | ok | click role=button[name="Desinstalar"] | 73 |
| 7 | fill role=textbox[name="Digite flow-deck para confirmar a desinst… |  | ok | filled role=textbox[name="Digite flow-deck para confirmar a desinstalação"] with "flow-deck" | 12 |
| 8 | click role=button[name="Desinstalar permanentemente"] |  | ok | click role=button[name="Desinstalar permanentemente"] | 33 |
| 9 | wait |  | ok | waited 20000ms | 20001 |
| 10 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 60 |
| 11 | expect xpath=//a[@href='/apps/flow-deck'] |  | ok | xpath=//a[@href='/apps/flow-deck'] count = 0 | 27 |
| 12 | eval |  | ok | eval → paid_missing | 18 |
| 13 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 75 |
| 14 | click role=button[name="Instalar"]>>first |  | ok | click role=button[name="Instalar"]>>first | 52 |
| 15 | wait |  | ok | waited 3000ms | 3005 |
| 16 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 1 |
| 17 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 6 |
| 18 | click role=button[name="Continuar"] | AC-CLOUD-01 | ok | click role=button[name="Continuar"] | 35 |
| 19 | expect | AC-CLOUD-02 | ok | "Este app precisa de assinatura" found 1× | 116 |
| 20 | expect | AC-CLOUD-02 | ok | role=link[name="Assinar no aioson.com"] is visible | 3 |
| 21 | expect | AC-CLOUD-01 | ok | "Nada foi baixado" found 1× | 1 |
| 22 | screenshot |  | ok | screenshot cloud-entitlement-states-step-22-estado-sem-assinatura.png | 27 |
| 23 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 35 |
| 24 | wait |  | ok | waited 3000ms | 3004 |
| 25 | eval |  | ok | eval → paid_expired | 12 |
| 26 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 50 |
| 27 | click role=button[name="Instalar"]>>first |  | ok | click role=button[name="Instalar"]>>first | 54 |
| 28 | wait |  | ok | waited 3000ms | 3004 |
| 29 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 30 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 7 |
| 31 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 35 |
| 32 | expect | AC-CLOUD-02 | ok | "Sua assinatura deste app venceu" found 1× | 115 |
| 33 | expect | AC-CLOUD-02 | ok | role=link[name="Renovar no aioson.com"] is visible | 2 |
| 34 | screenshot |  | ok | screenshot cloud-entitlement-states-step-34-estado-assinatura-vencida.png | 31 |
| 35 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 70 |
| 36 | wait |  | ok | waited 3000ms | 3008 |
| 37 | eval |  | ok | eval → identity_rejected | 12 |
| 38 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 45 |
| 39 | click role=button[name="Instalar"]>>first |  | FAIL | locator.click: Timeout 30000ms exceeded. | 30005 |

## Network: 171 requests, 42 failed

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
  - paragraph: Sua identidade não foi aceita
  - paragraph: O aioson.com não reconheceu a sessão desta instalação ao consultar o Catálogo. Entre de novo para voltar a ver o Catálogo completo. O canal Repositório continua funcionando.
  - link "Entrar novamente":
    - /url: /login
- alert
```

