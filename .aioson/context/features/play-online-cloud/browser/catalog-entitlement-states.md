# Browser walkthrough — catalog-entitlement-states

- Verdict: **PASS** (136/136 steps executed ok)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/151.0.7922.34) Chrome/151.0.7922.34
- Script: .aioson/qa/walkthroughs/play-online-cloud/catalog-entitlement-states.json (sha256 e5bb9d956045)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-cloud/catalog-entitlement-states.json --url=https://play.127-0-0-1.sslip.io --slug=play-online-cloud --cdp=http://127.0.0.1:9222`

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-CLOUD-04 | PASS | 7, 8, 9, 10, 11, 12, 88, 91 |  |
| AC-CLOUD-01 | PASS | 20, 24, 34, 38, 49, 53, 64, 68, 74, 80, 81 |  |
| AC-CLOUD-02 | PASS | 21, 22, 23, 35, 36, 37, 50, 51, 52, 65, 66, 67, 97, 98, 99, 107, 108, 116, 117, 118, 122, 123, 124, 125, 126 |  |

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/login
- Trigger: filled role=textbox[name="Email"] with "cliente@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: eval → list; role=article count = 3; "Flow Deck" found 1×; role=button[name="Instalar"]>>first is visible; "Requer assinatura deste app" found 1×; role=link[name="Assine para instalar"] is visible; eval → paid_missing; url is https://play.127-0-0-1.sslip.io/install/wizard; "Este app precisa de assinatura" found 1×; css=[data-entitlement="no_subscription"] is visible; role=link[name="Assinar no aioson.com"] is visible; "Nada foi baixado" found 1×; eval → paid_expired; url is https://play.127-0-0-1.sslip.io/install/wizard; "Sua assinatura deste app venceu" found 1×; css=[data-entitlement="subscription_expired"] is visible; role=link[name="Renovar no aioson.com"] is visible; "Nada foi baixado" found 1×; eval → list; url is https://play.127-0-0-1.sslip.io/install/wizard; eval → identity_rejected; "Sua identidade não foi aceita ao baixar o build" found 1×; css=[data-entitlement="identity_rejected"] is visible; role=link[name="Entrar novamente"] is visible; "Nada foi baixado" found 1×; eval → list; url is https://play.127-0-0-1.sslip.io/install/wizard; eval → dead; "O aioson.com está indisponível" found 1×; css=[data-entitlement="aioson_unavailable"] is visible; role=button[name="Tentar de novo"] is visible; "Nada foi baixado" found 1×; eval → list; xpath=//a[@href='/apps/flow-deck'] count = 0; url is https://play.127-0-0-1.sslip.io/install/wizard; "FLOW_DECK_BOARD_TITLE" found 1×; css=[data-step="auth-binding"] is visible; "Revisão" found 2×; "status running" found 1×; role=button[name="Reinstalar versão atual"] is visible; eval → paid_missing; css=[data-entitlement="no_subscription"] is visible; "Este app precisa de assinatura" found 1×; role=button[name="Atualizar agora"] count = 0; eval → list; role=button[name="Reinstalar versão atual"] is visible; eval → identity_rejected; css=[data-entitlement="identity_rejected"] is visible; "Sua identidade não foi aceita ao baixar o build" found 1×; eval → list; role=button[name="Reinstalar versão atual"] is visible; eval → dead; css=[data-entitlement="aioson_unavailable"] is visible; "O aioson.com está indisponível" found 1×; role=button[name="Atualizar agora"] is visible; eval → paid_expired; css=[data-entitlement="subscription_expired"] is visible; "Assinatura deste app vencida" found 1×; role=button[name="Reinstalar versão atual"] count = 0; role=button[name="Atualizar"] count = 0; "O app segue rodando normalmente" found 1×; eval → list; xpath=//a[@href='/apps/free-deck'] count = 0
- Visible result: url contains "/apps"; role=article >= 3; page shows "Flow Deck"; visible: role=button[name="Instalar"]>>first; page shows "Requer assinatura deste app"; visible: role=link[name="Assine para instalar"]; url contains "/install/wizard"; page shows "Este app precisa de assinatura"; visible: css=[data-entitlement="no_subscription"]; visible: role=link[name="Assinar no aioson.com"]; page shows "Nada foi baixado"; url contains "/install/wizard"; page shows "Sua assinatura deste app venceu"; visible: css=[data-entitlement="subscription_expired"]; visible: role=link[name="Renovar no aioson.com"]; page shows "Nada foi baixado"; url contains "/install/wizard"; page shows "Sua identidade não foi aceita ao baixar o build"; visible: css=[data-entitlement="identity_rejected"]; visible: role=link[name="Entrar novamente"]; page shows "Nada foi baixado"; url contains "/install/wizard"; page shows "O aioson.com está indisponível"; visible: css=[data-entitlement="aioson_unavailable"]; visible: role=button[name="Tentar de novo"]; page shows "Nada foi baixado"; xpath=//a[@href='/apps/flow-deck'] = 0; url contains "/install/wizard"; page shows "FLOW_DECK_BOARD_TITLE"; visible: css=[data-step="auth-binding"]; page shows "Revisão"; page shows "status running"; visible: role=button[name="Reinstalar versão atual"]; visible: css=[data-entitlement="no_subscription"]; page shows "Este app precisa de assinatura"; role=button[name="Atualizar agora"] = 0; visible: role=button[name="Reinstalar versão atual"]; visible: css=[data-entitlement="identity_rejected"]; page shows "Sua identidade não foi aceita ao baixar o build"; visible: role=button[name="Reinstalar versão atual"]; visible: css=[data-entitlement="aioson_unavailable"]; page shows "O aioson.com está indisponível"; visible: role=button[name="Atualizar agora"]; visible: css=[data-entitlement="subscription_expired"]; page shows "Assinatura deste app vencida"; role=button[name="Reinstalar versão atual"] = 0; role=button[name="Atualizar"] = 0; page shows "O app segue rodando normalmente"; xpath=//a[@href='/apps/free-deck'] = 0

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | eval |  | ok | eval → list | 25 |
| 1 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/login | 214 |
| 2 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "cliente@simulacao.test" | 64 |
| 3 | fill label=Password |  | ok | filled label=Password with (masked) | 15 |
| 4 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 64 |
| 5 | wait |  | ok | waited 8000ms | 8014 |
| 6 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/apps | 0 |
| 7 | goto | AC-CLOUD-04 | ok | navigated to https://play.127-0-0-1.sslip.io/install | 86 |
| 8 | expect role=article | AC-CLOUD-04 | ok | role=article count = 3 | 36 |
| 9 | expect | AC-CLOUD-04 | ok | "Flow Deck" found 1× | 3 |
| 10 | expect | AC-CLOUD-04 | ok | role=button[name="Instalar"]>>first is visible | 8 |
| 11 | expect | AC-CLOUD-04 | ok | "Requer assinatura deste app" found 1× | 3 |
| 12 | expect | AC-CLOUD-04 | ok | role=link[name="Assine para instalar"] is visible | 4 |
| 13 | screenshot |  | ok | screenshot catalog-entitlement-states-step-13-catalogo-conta-gratuita.png | 107 |
| 14 | eval |  | ok | eval → paid_missing | 10 |
| 15 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 68 |
| 16 | click role=button[name="Instalar"]>>first |  | ok | click role=button[name="Instalar"]>>first | 68 |
| 17 | wait |  | ok | waited 3000ms | 3006 |
| 18 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 19 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 10 |
| 20 | click role=button[name="Continuar"] | AC-CLOUD-01 | ok | click role=button[name="Continuar"] | 45 |
| 21 | expect | AC-CLOUD-02 | ok | "Este app precisa de assinatura" found 1× | 120 |
| 22 | expect | AC-CLOUD-02 | ok | css=[data-entitlement="no_subscription"] is visible | 5 |
| 23 | expect | AC-CLOUD-02 | ok | role=link[name="Assinar no aioson.com"] is visible | 4 |
| 24 | expect | AC-CLOUD-01 | ok | "Nada foi baixado" found 1× | 1 |
| 25 | screenshot |  | ok | screenshot catalog-entitlement-states-step-25-instalacao-sem-assinatura.png | 82 |
| 26 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 38 |
| 27 | wait |  | ok | waited 3000ms | 3010 |
| 28 | eval |  | ok | eval → paid_expired | 11 |
| 29 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 69 |
| 30 | click role=button[name="Instalar"]>>first |  | ok | click role=button[name="Instalar"]>>first | 80 |
| 31 | wait |  | ok | waited 3000ms | 3015 |
| 32 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 33 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 12 |
| 34 | click role=button[name="Continuar"] | AC-CLOUD-01 | ok | click role=button[name="Continuar"] | 51 |
| 35 | expect | AC-CLOUD-02 | ok | "Sua assinatura deste app venceu" found 1× | 111 |
| 36 | expect | AC-CLOUD-02 | ok | css=[data-entitlement="subscription_expired"] is visible | 3 |
| 37 | expect | AC-CLOUD-02 | ok | role=link[name="Renovar no aioson.com"] is visible | 7 |
| 38 | expect | AC-CLOUD-01 | ok | "Nada foi baixado" found 1× | 2 |
| 39 | screenshot |  | ok | screenshot catalog-entitlement-states-step-39-instalacao-assinatura-vencida.png | 94 |
| 40 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 32 |
| 41 | wait |  | ok | waited 3000ms | 3008 |
| 42 | eval |  | ok | eval → list | 10 |
| 43 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 74 |
| 44 | click role=button[name="Instalar"]>>first |  | ok | click role=button[name="Instalar"]>>first | 76 |
| 45 | wait |  | ok | waited 3000ms | 3014 |
| 46 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 47 | eval |  | ok | eval → identity_rejected | 9 |
| 48 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 8 |
| 49 | click role=button[name="Continuar"] | AC-CLOUD-01 | ok | click role=button[name="Continuar"] | 52 |
| 50 | expect | AC-CLOUD-02 | ok | "Sua identidade não foi aceita ao baixar o build" found 1× | 105 |
| 51 | expect | AC-CLOUD-02 | ok | css=[data-entitlement="identity_rejected"] is visible | 3 |
| 52 | expect | AC-CLOUD-02 | ok | role=link[name="Entrar novamente"] is visible | 3 |
| 53 | expect | AC-CLOUD-01 | ok | "Nada foi baixado" found 1× | 1 |
| 54 | screenshot |  | ok | screenshot catalog-entitlement-states-step-54-instalacao-identidade-recusada.png | 79 |
| 55 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 40 |
| 56 | wait |  | ok | waited 3000ms | 3011 |
| 57 | eval |  | ok | eval → list | 8 |
| 58 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 65 |
| 59 | click role=button[name="Instalar"]>>first |  | ok | click role=button[name="Instalar"]>>first | 71 |
| 60 | wait |  | ok | waited 3000ms | 3013 |
| 61 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 62 | eval |  | ok | eval → dead | 9 |
| 63 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "flow-deck.127-0-0-1.sslip.io" | 8 |
| 64 | click role=button[name="Continuar"] | AC-CLOUD-01 | ok | click role=button[name="Continuar"] | 51 |
| 65 | expect | AC-CLOUD-02 | ok | "O aioson.com está indisponível" found 1× | 122 |
| 66 | expect | AC-CLOUD-02 | ok | css=[data-entitlement="aioson_unavailable"] is visible | 2 |
| 67 | expect | AC-CLOUD-02 | ok | role=button[name="Tentar de novo"] is visible | 2 |
| 68 | expect | AC-CLOUD-01 | ok | "Nada foi baixado" found 1× | 4 |
| 69 | screenshot |  | ok | screenshot catalog-entitlement-states-step-69-instalacao-aioson-indisponivel.png | 82 |
| 70 | click role=button[name="Cancelar"] |  | ok | click role=button[name="Cancelar"] | 33 |
| 71 | wait |  | ok | waited 3000ms | 3007 |
| 72 | eval |  | ok | eval → list | 1522 |
| 73 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 83 |
| 74 | expect xpath=//a[@href='/apps/flow-deck'] | AC-CLOUD-01 | ok | xpath=//a[@href='/apps/flow-deck'] count = 0 | 28 |
| 75 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/install | 89 |
| 76 | click role=button[name="Instalar"]>>nth=1 |  | ok | click role=button[name="Instalar"]>>nth=1 | 76 |
| 77 | wait |  | ok | waited 3000ms | 3009 |
| 78 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/install/wizard | 0 |
| 79 | fill placeholder=app.seudominio.com |  | ok | filled placeholder=app.seudominio.com with "free-deck.127-0-0-1.sslip.io" | 13 |
| 80 | click role=button[name="Continuar"] | AC-CLOUD-01 | ok | click role=button[name="Continuar"] | 45 |
| 81 | expect | AC-CLOUD-01 | ok | "FLOW_DECK_BOARD_TITLE" found 1× | 116 |
| 82 | fill role=textbox[name="FLOW_DECK_BOARD_TITLE"] |  | ok | filled role=textbox[name="FLOW_DECK_BOARD_TITLE"] with "Quadro do time" | 10 |
| 83 | click role=button[name="Continuar"] |  | ok | click role=button[name="Continuar"] | 38 |
| 84 | expect |  | ok | css=[data-step="auth-binding"] is visible | 108 |
| 85 | click role=button[name="Criar vínculo"] |  | ok | click role=button[name="Criar vínculo"] | 39 |
| 86 | wait |  | ok | waited 6000ms | 6011 |
| 87 | expect |  | ok | "Revisão" found 2× | 7 |
| 88 | click role=button[name="Instalar agora"] | AC-CLOUD-04 | ok | click role=button[name="Instalar agora"] | 15 |
| 89 | wait |  | ok | waited 60000ms | 60009 |
| 90 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/free-deck | 97 |
| 91 | expect | AC-CLOUD-04 | ok | "status running" found 1× | 41 |
| 92 | expect |  | ok | role=button[name="Reinstalar versão atual"] is visible | 9 |
| 93 | screenshot |  | ok | screenshot catalog-entitlement-states-step-93-app-free-instalado.png | 132 |
| 94 | eval |  | ok | eval → paid_missing | 17 |
| 95 | click role=button[name="Reinstalar versão atual"] |  | ok | click role=button[name="Reinstalar versão atual"] | 24 |
| 96 | click role=button[name="Atualizar agora"] |  | ok | click role=button[name="Atualizar agora"] | 35 |
| 97 | expect | AC-CLOUD-02 | ok | css=[data-entitlement="no_subscription"] is visible | 112 |
| 98 | expect | AC-CLOUD-02 | ok | "Este app precisa de assinatura" found 1× | 3 |
| 99 | expect role=button[name="Atualizar agora"] | AC-CLOUD-02 | ok | role=button[name="Atualizar agora"] count = 0 | 2 |
| 100 | screenshot |  | ok | screenshot catalog-entitlement-states-step-100-atualizacao-sem-assinatura.png | 91 |
| 101 | eval |  | ok | eval → list | 8 |
| 102 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/free-deck | 98 |
| 103 | expect |  | ok | role=button[name="Reinstalar versão atual"] is visible | 32 |
| 104 | eval |  | ok | eval → identity_rejected | 16 |
| 105 | click role=button[name="Reinstalar versão atual"] |  | ok | click role=button[name="Reinstalar versão atual"] | 35 |
| 106 | click role=button[name="Atualizar agora"] |  | ok | click role=button[name="Atualizar agora"] | 37 |
| 107 | expect | AC-CLOUD-02 | ok | css=[data-entitlement="identity_rejected"] is visible | 114 |
| 108 | expect | AC-CLOUD-02 | ok | "Sua identidade não foi aceita ao baixar o build" found 1× | 4 |
| 109 | screenshot |  | ok | screenshot catalog-entitlement-states-step-109-atualizacao-identidade-recusada.png | 99 |
| 110 | eval |  | ok | eval → list | 10 |
| 111 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/free-deck | 87 |
| 112 | expect |  | ok | role=button[name="Reinstalar versão atual"] is visible | 37 |
| 113 | eval |  | ok | eval → dead | 12 |
| 114 | click role=button[name="Reinstalar versão atual"] |  | ok | click role=button[name="Reinstalar versão atual"] | 37 |
| 115 | click role=button[name="Atualizar agora"] |  | ok | click role=button[name="Atualizar agora"] | 46 |
| 116 | expect | AC-CLOUD-02 | ok | css=[data-entitlement="aioson_unavailable"] is visible | 107 |
| 117 | expect | AC-CLOUD-02 | ok | "O aioson.com está indisponível" found 1× | 3 |
| 118 | expect | AC-CLOUD-02 | ok | role=button[name="Atualizar agora"] is visible | 3 |
| 119 | screenshot |  | ok | screenshot catalog-entitlement-states-step-119-atualizacao-aioson-indisponivel.png | 118 |
| 120 | eval |  | ok | eval → paid_expired | 7 |
| 121 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/free-deck | 81 |
| 122 | expect | AC-CLOUD-02 | ok | css=[data-entitlement="subscription_expired"] is visible | 40 |
| 123 | expect | AC-CLOUD-02 | ok | "Assinatura deste app vencida" found 1× | 4 |
| 124 | expect role=button[name="Reinstalar versão atual"] | AC-CLOUD-02 | ok | role=button[name="Reinstalar versão atual"] count = 0 | 7 |
| 125 | expect role=button[name="Atualizar"] | AC-CLOUD-02 | ok | role=button[name="Atualizar"] count = 0 | 8 |
| 126 | expect | AC-CLOUD-02 | ok | "O app segue rodando normalmente" found 1× | 3 |
| 127 | screenshot |  | ok | screenshot catalog-entitlement-states-step-127-atualizacao-assinatura-vencida.png | 84 |
| 128 | eval |  | ok | eval → list | 13 |
| 129 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps/free-deck | 86 |
| 130 | click role=button[name="Desinstalar"] |  | ok | click role=button[name="Desinstalar"] | 81 |
| 131 | fill role=textbox[name="Digite free-deck para confirmar a desinst… |  | ok | filled role=textbox[name="Digite free-deck para confirmar a desinstalação"] with "free-deck" | 9 |
| 132 | click role=button[name="Desinstalar permanentemente"] |  | ok | click role=button[name="Desinstalar permanentemente"] | 45 |
| 133 | wait |  | ok | waited 25000ms | 25007 |
| 134 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/apps | 68 |
| 135 | expect xpath=//a[@href='/apps/free-deck'] |  | ok | xpath=//a[@href='/apps/free-deck'] count = 0 | 27 |

## Network: 200 requests, 110 failed

