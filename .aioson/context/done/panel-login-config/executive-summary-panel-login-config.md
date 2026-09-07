---
feature: panel-login-config
generated_at: 2026-09-07T04:51:01.183Z
source_hash: 506415febb34ec91
acknowledged_by: ""
acknowledged_at: ""
---

# Resumo executivo — PRD — panel-login-config

> O que esta feature promete, o que ela entrega e como saberemos que funciona — em linguagem simples, a partir dos artefatos registrados.

## O que foi pedido

_Nenhuma promessa de origem foi registrada para esta feature._

## O que ela entrega

- **CAP-plc-configurable-base** (obrigatória) — O cliente de troca de credencial do login resolve a base do aioson.com por `AIOSON_COM_URL`, com fallback `https://aioson.com`, igual ao resto do painel
  - Verificada por: AC-plc-01, AC-plc-02
  - Arquivos planejados: apps/panel/lib/auth-actions.ts, apps/panel/tests/lib/auth-actions.test.ts
- **CAP-plc-retire-dev-login** (obrigatória) — O `/dev-login` deixa de existir no build de produção; a entrada de desenvolvimento passa a ser o login real contra o aioson.com configurado (o mock, no dev-vps)
  - Verificada por: AC-plc-03, AC-plc-04
  - Arquivos planejados: apps/panel/app/dev-login/route.ts, apps/panel/tests/lib/dev-login-gate.test.ts, docker/dev-vps/simulate.sh, docker/dev-vps/README.md

## Como saberemos que funciona

- **AC-plc-01** — Com `AIOSON_COM_URL` definido, o login real submete a troca de credencial para essa base; sem a variável, para `https://aioson.com`, com o default de produção preservado (RULE-plc-01, BR-plc-02) · Evidência: teste do cliente do login instanciado com e sem `AIOSON_COM_URL`, asserindo a base efetiva de `exchangeCredentials` em ambos os ramos
- **AC-plc-02** — No dev-vps (`AIOSON_COM_URL` → mock), o login real com credencial de teste cria sessão de dono e passa do `/login`, exercitando rate-limit e 2FA reais (BR-plc-01) · Evidência: smoke no dev-vps: login pela tela real, sessão emitida, `/apps` acessível
- **AC-plc-03** — Em produção, `GET /dev-login` não existe (não é conveniência gated por env: a rota sai do build) e responde 404 (RULE-plc-02, BR-plc-03) · Evidência: teste/inspeção do bundle de produção confirmando ausência da rota; smoke: requisição → 404
- **AC-plc-04** — O ambiente de simulação continua com uma porta de entrada — o login real contra o mock — documentada no `docker/dev-vps/README.md`, e o `/dev-login` só é removido depois disso funcionar (RULE-plc-03) · Evidência: README atualizado; walkthrough de login pela tela real

## Decisões

_Nenhuma decisão foi escalada._

## Código vs. plano

- Entregue fora do plano: M apps/panel/app/api/deliveries/route.ts, M docker/dev-vps/marketplace/server.mjs, M docker/dev-vps/walkthrough-flow-deck.json

## Lacunas que as ferramentas encontraram

Sem lacunas.

## Confirmação

Ainda não confirmado. Quando este resumo corresponder ao que você queria, registre:

```bash
aioson feature:acknowledge . --feature=panel-login-config --by="<your name>"
```

_Gerado em: 2026-09-07T04:51:01.183Z_
