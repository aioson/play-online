# Browser walkthrough — catalog-install-database

- Verdict: **FAIL** (25/26 steps executed ok, stopped at step 25)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/153.0.8010.12) Chrome/153.0.8010.12
- Script: .aioson/qa/walkthroughs/banco-do-app/catalog-install-database.json (sha256 1e13b162d6a6)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/catalog-install-database.json --url=https://play.127-0-0-1.sslip.io --slug=bancos-gerenciados --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-BDA-01 | FAIL | 13, 14, 16, 17, 18, 25 | expected page shows "novo, no servidor do Play (MariaDB)"; "novo, no servidor do Play (MariaDB)" not on page |
| AC-BDA-05 | PASS | 18 |  |
| AC-BDA-03 | NOT_REACHED | 28, 29, 35, 39, 40 |  |
| AC-BDA-15 | NOT_REACHED | 30 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "dono@simulacao.test"
- Real boundary: POST https://play.127-0-0-1.sslip.io/install/wizard → 200
- State change: css=[data-catalog-slug="db-probe"] button is visible; "Instalar db-probe" found 1×; text of role=navigation[name="Install progress"] (1): "URLEnvsBanco de dadosAuthRevisão"; eval → true; css=[data-step="database"][data-database-plan="play_server"] is visible; "Um banco novo será criado para este app no servidor do Play (MariaDB)." found 1×; eval → 0; css=[data-step="auth-binding"] is visible; "Revisão" found 1×
- Visible result: visible: css=[data-catalog-slug="db-probe"] button; page shows "Instalar db-probe"; role=navigation[name="Install progress"] contains "Banco de dados"; visible: css=[data-step="database"][data-database-plan="play_server"]; page shows "Um banco novo será criado para este app no servidor do Play (MariaDB)."; visible: css=[data-step="auth-binding"]; page shows "Revisão"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 278 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono@simulacao.test" | 104 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 24 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 77 |
| 4 | wait |  | ok | waited 8000ms | 8008 |
| 5 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 192 |
| 6 | expect |  | ok | css=[data-catalog-slug="db-probe"] button is visible | 112 |
| 7 | click css=[data-catalog-slug="db-probe"] button |  | ok | click css=[data-catalog-slug="db-probe"] button | 126 |
| 8 | wait |  | ok | waited 3000ms | 2999 |
| 9 | expect |  | ok | "Instalar db-probe" found 1× | 7 |
| 10 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "db-probe.127-0-0-1.sslip.io" | 27 |
| 11 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 68 |
| 12 | wait |  | ok | "DB_PROBE_TITLE" appeared | 220 |
| 13 | expect role=navigation[name="Install progress"] | AC-BDA-01 | ok | text of role=navigation[name="Install progress"] (1): "URLEnvsBanco de dadosAuthRevisão" | 47 |
| 14 | eval | AC-BDA-01 | ok | eval → true | 2 |
| 15 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 54 |
| 16 | expect | AC-BDA-01 | ok | css=[data-step="database"][data-database-plan="play_server"] is visible | 130 |
| 17 | expect | AC-BDA-01 | ok | "Um banco novo será criado para este app no servidor do Play (MariaDB)." found 1× | 4 |
| 18 | eval | AC-BDA-01, AC-BDA-05 | ok | eval → 0 | 4 |
| 19 | screenshot |  | ok | screenshot catalog-install-database-step-19-database-step.png | 151 |
| 20 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 40 |
| 21 | expect |  | ok | css=[data-step="auth-binding"] is visible | 114 |
| 22 | click role=button[name="Criar vínculo e avançar"] |  | ok | click role=button[name="Criar vínculo e avançar"] | 278 |
| 23 | wait |  | ok | waited 4000ms | 4015 |
| 24 | expect |  | ok | "Revisão" found 1× | 7 |
| 25 | expect | AC-BDA-01 | FAIL | expected page shows "novo, no servidor do Play (MariaDB)"; "novo, no servidor do Play (MariaDB)" not on page | 45058 |

## Network: 66 requests, 18 failed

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
      - paragraph: Trabalho de fundo
      - link "Execuções":
        - /url: /runs
    - listitem:
      - link "Marca-passo":
        - /url: /heartbeat
- main:
  - heading "Instalar db-probe" [level=1]
  - paragraph: v0.1.0
  - navigation "Install progress": URL Envs Banco de dados Auth Revisão
  - heading "Vínculo com o Auth" [level=2]
  - paragraph: O app vai autenticar no serviço de auth deste VPS. Ao avançar, o painel cria o vínculo e registra o domínio do app como origem.
  - alert: O Auth recusou o pedido. Confira se o dono desta instalação é quem está conectado.
  - button "Cancelar"
  - button "Tentar de novo"
- alert
```

