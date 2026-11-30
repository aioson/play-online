# Browser walkthrough — domain-connect

- Verdict: **PASS** (31/31 steps executed ok)
- Target: http://vps1.localhost:13003/ (url, scope delivery)
- Browser: Playwright Chromium (bundled) 151.0.7922.34
- Script: .aioson/qa/walkthroughs/play-desktop-vps-bridge/domain-connect.json (sha256 da2356d578dc)
- Replay: `aioson browser:run . --script=.aioson/qa/walkthroughs/play-desktop-vps-bridge/domain-connect.json --url=http://vps1.localhost:13003 --slug=play-desktop-vps-bridge`
- Artifacts: the folder holds this run only (5 file(s), 380 KB from the previous run cleared)

## Ids proven

| Id | Status | Steps | Error |
|---|---|---|---|
| AC-PDVB-37 | PASS | 7, 8, 14, 15, 17, 18, 24 |  |
| AC-PDVB-36 | PASS | 10, 12, 26, 28, 29 |  |

## Production-path smoke (derived)

- Entry: http://vps1.localhost:13003/login
- Trigger: filled role=textbox[name="Email"] with "dono-vps@simulacao.test"
- Real boundary: (no boundary step proven)
- State change: text of css=[data-platform-address="auth"] (1): "Sem endereço — não está rodando."; text of css=[data-platform-address="portal"] (1): "Sem endereço — não está rodando."; eval → true|Endereço inválido — use um nome como aut; text of css=[data-platform-address="auth"] (1): "auth.pdvb.test· no ar· certificado ainda não emitidoRemover endereço"; text of css=[data-platform-address="auth"] (1): "auth.pdvb.test· no ar· certificado ainda não emitidoRemover endereço"; css=dialog[open] is visible; text of css=[data-platform-address="auth"] (1): "Sem endereço — não está rodando."; text of css=[data-hostname-error="invalid"] (1): "Domínios .localhost não abrem na internet — use um nome como loja.seudominio.com.br."; eval → true
- Visible result: url contains "/apps"; css=[data-platform-address="auth"] contains "Sem endereço"; css=[data-platform-address="portal"] contains "Sem endereço"; css=[data-platform-address="auth"] contains "auth.pdvb.test"; css=[data-platform-address="auth"] contains "no ar"; visible: css=dialog[open]; css=[data-platform-address="auth"] contains "Sem endereço"; css=[data-hostname-error="invalid"] contains "Domínios .localhost não abrem na internet — use um nome como loja.seudominio.com.br"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to http://vps1.localhost:13003/login | 251 |
| 1 | fill role=textbox[name="Email"] |  | ok | filled role=textbox[name="Email"] with "dono-vps@simulacao.test" | 31 |
| 2 | fill label=Password |  | ok | filled label=Password with (masked) | 8 |
| 3 | click role=button[name="Entrar"] |  | ok | click role=button[name="Entrar"] | 41 |
| 4 | wait |  | ok | url is http://vps1.localhost:13003/apps | 321 |
| 5 | expect |  | ok | url is http://vps1.localhost:13003/apps | 0 |
| 6 | goto |  | ok | navigated to http://vps1.localhost:13003/settings | 331 |
| 7 | expect css=[data-platform-address="auth"] | AC-PDVB-37 | ok | text of css=[data-platform-address="auth"] (1): "Sem endereço — não está rodando." | 29 |
| 8 | expect css=[data-platform-address="portal"] | AC-PDVB-37 | ok | text of css=[data-platform-address="portal"] (1): "Sem endereço — não está rodando." | 4 |
| 9 | screenshot |  | ok | screenshot domain-connect-step-09-settings-addresses-empty.png | 53 |
| 10 | fill css=[data-platform-address="auth"] + form input | AC-PDVB-36 | ok | filled css=[data-platform-address="auth"] + form input with "auth" | 22 |
| 11 | click text=Endereços da plataforma >> nth=0 |  | ok | click text=Endereços da plataforma >> nth=0 | 32 |
| 12 | eval | AC-PDVB-36 | ok | eval → true\|Endereço inválido — use um nome como aut | 1 |
| 13 | screenshot |  | ok | screenshot domain-connect-step-13-settings-auth-invalid.png | 54 |
| 14 | fill css=[data-platform-address="auth"] + form input | AC-PDVB-37 | ok | filled css=[data-platform-address="auth"] + form input with "auth.pdvb.test" | 8 |
| 15 | click css=[data-platform-address="auth"] + form button[type="submi… | AC-PDVB-37 | ok | click css=[data-platform-address="auth"] + form button[type="submit"] | 37 |
| 16 | wait |  | ok | waited 55000ms | 55011 |
| 17 | expect css=[data-platform-address="auth"] | AC-PDVB-37 | ok | text of css=[data-platform-address="auth"] (1): "auth.pdvb.test· no ar· certificado ainda não emitidoRemover endereço" | 4 |
| 18 | expect css=[data-platform-address="auth"] | AC-PDVB-37 | ok | text of css=[data-platform-address="auth"] (1): "auth.pdvb.test· no ar· certificado ainda não emitidoRemover endereço" | 2 |
| 19 | screenshot |  | ok | screenshot domain-connect-step-19-settings-auth-running.png | 49 |
| 20 | click css=[data-platform-address="auth"] button:has-text("Remover … |  | ok | click css=[data-platform-address="auth"] button:has-text("Remover endereço") | 53 |
| 21 | expect |  | ok | css=dialog[open] is visible | 4 |
| 22 | click css=dialog[open] button:has-text("Remover endereço") |  | ok | click css=dialog[open] button:has-text("Remover endereço") | 40 |
| 23 | wait |  | ok | waited 8000ms | 8013 |
| 24 | expect css=[data-platform-address="auth"] | AC-PDVB-37 | ok | text of css=[data-platform-address="auth"] (1): "Sem endereço — não está rodando." | 3 |
| 25 | goto |  | ok | navigated to http://vps1.localhost:13003/domains/connect | 265 |
| 26 | fill role=textbox[name="Domínio"] | AC-PDVB-36 | ok | filled role=textbox[name="Domínio"] with "vps1.localhost" | 26 |
| 27 | click role=heading[name="Valide a propagação"] |  | ok | click role=heading[name="Valide a propagação"] | 42 |
| 28 | expect css=[data-hostname-error="invalid"] | AC-PDVB-36 | ok | text of css=[data-hostname-error="invalid"] (1): "Domínios .localhost não abrem na internet — use um nome como loja.seudominio.com.br." | 15 |
| 29 | eval | AC-PDVB-36 | ok | eval → true | 2 |
| 30 | screenshot |  | ok | screenshot domain-connect-step-30-domain-hostname-invalid.png | 35 |

## Network: 92 requests, 6 failed

