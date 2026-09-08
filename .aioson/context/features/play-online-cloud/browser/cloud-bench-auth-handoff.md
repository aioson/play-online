# Browser walkthrough — cloud-bench-auth-handoff

- Verdict: **FAIL** (5/6 steps executed ok, stopped at step 5)
- Target: https://play.127-0-0-1.sslip.io/ (url, scope delivery)
- Browser: attached over CDP (Chrome/151.0.7922.34) Chrome/151.0.7922.34
- Script: ../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-auth-handoff-2.json (sha256 d4aac14262e6)
- Replay: `aioson browser:run . --script=../../Users/jaime/AppData/Local/Temp/claude/C--dev-aioson-play-online/82f58502-754c-4e28-8180-10a24a7c5164/scratchpad/wt-auth-handoff-2.json --slug=play-online-cloud --cdp=http://127.0.0.1:9222`
- Artifacts: the folder holds this run only (2 file(s), 64 KB from the previous run cleared)

## Production-path smoke (derived)

- Entry: https://play.127-0-0-1.sslip.io/services
- Trigger: click role=button[name="Tentar agora"]
- Real boundary: (no boundary step proven)
- State change: (no post-action state check)
- Visible result: url contains "/services"

## Steps

| # | Action | Ids | Result | Detail | ms |
|---|---|---|---|---|---|
| 0 | goto |  | ok | navigated to https://play.127-0-0-1.sslip.io/services | 149 |
| 1 | expect |  | ok | url is https://play.127-0-0-1.sslip.io/services | 1 |
| 2 | click role=button[name="Tentar agora"] |  | ok | click role=button[name="Tentar agora"] | 105 |
| 3 | wait |  | ok | waited 15000ms | 15010 |
| 4 | reload |  | ok | reloaded | 82 |
| 5 | expect |  | FAIL | expected enabled: role=button[name="Abrir gerenciador"]; role=button[name="Abrir gerenciador"] is disabled | 60107 |

## Network: 47 requests, 6 failed

## Page at failure (aria snapshot)

```
- banner:
  - text: AIOSON Play Online · ws:ws-local
  - region "Menu do usuário":
    - text: cliente@simulacao.test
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
  - heading "Serviços" [level=1]
  - paragraph: Serviços de plataforma que o painel opera nesta VPS.
  - heading "Auth" [level=3]
  - text: Ativo
  - paragraph: Serviço de identidade embarcado — contas, sessões e vínculos dos apps publicados.
  - term: Versão
  - definition: 1.0.0
  - term: Domínio
  - definition: https://auth.127-0-0-1.sslip.io HTTP
  - term: Banco
  - definition: mysql
  - heading "Sinais de atenção" [level=3]
  - list:
    - listitem:
      - text: auth.127-0-0-1.sslip.io está sem HTTPS — o certificado ainda não foi emitido. Sem HTTPS, o gerenciador fica bloqueado.
      - button "Tentar agora"
  - button "Reiniciar"
  - button "Recuperar conexão"
  - button "Abrir gerenciador" [disabled]
- alert
```

