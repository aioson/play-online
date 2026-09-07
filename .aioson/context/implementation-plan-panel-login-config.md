---
feature: panel-login-config
status: approved
source_prd: .aioson/context/prd-panel-login-config.md
source_briefing: null
sheldon_review: required
prototype: null
prototype_status: none
prototype_feature: null
execution: single
---

# Implementation Plan — panel-login-config

## Objective

O login real do painel passa a resolver a base do aioson.com por
`AIOSON_COM_URL` (funcionando no dev-vps contra o mock) e o `/dev-login` sai do
build — sem mudar o modelo de auth nem o default de produção.

## Repository evidence

- Production entry point: a tela `/login` do painel (`apps/panel/app/login/`),
  cuja Server Action `firstRunAction`/`loginAction` (`apps/panel/lib/auth-actions.ts:62,233`)
  chama `aiosonClient().exchangeCredentials(...)`.
- Existing patterns to reuse:
  - `apps/panel/lib/aioson-com-client.ts:66` — `HttpAiosonComClient` cujo
    construtor já aceita `opts.baseURL` (`:68`), com `DEFAULT_BASE_URL` (`:51`).
  - O padrão `process.env.AIOSON_COM_URL ?? 'https://aioson.com'` já em uso em
    `apps/panel/lib/auth-actions.ts:193`, `apps/panel/lib/owner-bearer.ts:66`,
    `apps/panel/lib/aioson-com-client.ts:401`, `apps/panel/app/api/workspaces/route.ts:36`.
  - Injeção de `fetch` no cliente (`opts.fetch`, `aioson-com-client.ts:74`) —
    o seam que o teste de base usa para capturar a URL efetiva.
  - `docker/dev-vps/simulate.sh:169` já grava `AIOSON_COM_URL` apontando ao mock.
- Test runner: `npm test` (vitest). QA reutiliza.

## Engineering Controls

| Concern | Evidence / trigger | Planned control | Verification | Recovery |
|---|---|---|---|---|
| compatibility (produção inalterada) | `aioson-com-client.ts:51` `DEFAULT_BASE_URL`; RULE-plc-01 | Passar `{ baseURL: process.env.AIOSON_COM_URL }`; `undefined` cai no default — o destino de produção não muda quando a env não existe | teste AC-plc-01 nos dois ramos (com e sem env) | reverter a linha de construção; sem estado persistente |
| security — auth surface (secure-tdd) | toca destino de credencial de login + remove caminho de sessão (`/dev-login`); SF-aioson-play-online-16 | Default preservado (credencial de produção nunca vai para base errada); rota removida por deleção, não por env; sem resíduo de `isDevLoginEnabled` | AC-plc-01 (default) + AC-plc-03 (404, ausência no bundle) + re-sonda do @pentester a SF-16 | git revert do arquivo removido; sem estado persistente |
| config/deployment do sim | `simulate.sh:170` liga `PANEL_DEV_LOGIN=1` | Remover a linha; o sim passa a entrar pelo login real (Fase 1 habilita isso) | AC-plc-02 (login real no dev-vps) + AC-plc-04 (README) | reverter `simulate.sh` |

Nenhum outro concern material: sem migração, sem nova dependência, sem
concorrência (a env é lida uma vez na construção do cliente), sem novo boundary
de dados. Boundaries inspecionados: `auth-actions.ts`, `aioson-com-client.ts`,
`app/dev-login/route.ts`, `docker/dev-vps/{simulate.sh,README.md}`.

## Implementation Delta

| CAP | Action | Existing evidence | Exact paths | Required change |
|---|---|---|---|---|
| CAP-plc-configurable-base | modify | `auth-actions.ts:57` `new HttpAiosonComClient()` sem base | apps/panel/lib/auth-actions.ts | Construir com `{ baseURL: process.env.AIOSON_COM_URL }`; default preservado pelo `?? DEFAULT_BASE_URL` do construtor |
| CAP-plc-configurable-base | modify | `aioson-com-client.test.ts` cobre o cliente com `fetch` injetado | apps/panel/tests/lib/auth-actions.test.ts | Asserir que o cliente do login é construído com a base de `AIOSON_COM_URL` e que, sem a env, usa `https://aioson.com` (resetando o singleton `globalForAioson`) |
| CAP-plc-retire-dev-login | retire | `app/dev-login/route.ts` emite sessão de dono sem credencial (SF-16) | apps/panel/app/dev-login/route.ts | Remover o arquivo da rota |
| CAP-plc-retire-dev-login | retire | `dev-login-gate.test.ts` testa `isDevLoginEnabled`, que sai junto | apps/panel/tests/lib/dev-login-gate.test.ts | Remover o teste do gate que deixa de existir |
| CAP-plc-retire-dev-login | modify | `simulate.sh:170` liga `PANEL_DEV_LOGIN=1` | docker/dev-vps/simulate.sh | Remover a linha `set_env_key PANEL_DEV_LOGIN 1`; a entrada do sim vira o login real |
| CAP-plc-retire-dev-login | modify | `README.md` do dev-vps instrui entrar por `/dev-login` | docker/dev-vps/README.md | Documentar a entrada pelo login real contra o mock; remover a instrução de `/dev-login` |

## Capability Delivery Plan

| CAP | Phase | Files | Verification |
|---|---|---|---|
| CAP-plc-configurable-base | 1 | apps/panel/lib/auth-actions.ts, apps/panel/tests/lib/auth-actions.test.ts | `npm test` (asserção da base nos dois ramos) + smoke: login real no dev-vps contra o mock |
| CAP-plc-retire-dev-login | 2 | apps/panel/app/dev-login/route.ts, apps/panel/tests/lib/dev-login-gate.test.ts, docker/dev-vps/simulate.sh, docker/dev-vps/README.md | `npm test` verde sem o gate; smoke: `GET /dev-login` → 404 no build de produção; login real segue sendo a porta do sim |

## Phase 1 — o login real funciona contra o aioson.com configurado

- CAP/AC: CAP-plc-configurable-base; AC-plc-01, AC-plc-02
- User-visible outcome: no dev-vps (`AIOSON_COM_URL` → mock), o dono entra pela
  tela `/login` real com credencial de teste, cria sessão e chega em `/apps`,
  passando pelo rate-limit e 2FA reais. Em produção, sem a env, nada muda.
- Implementation: em `auth-actions.ts:57`, trocar `new HttpAiosonComClient()`
  por `new HttpAiosonComClient({ baseURL: process.env.AIOSON_COM_URL })` — o
  construtor já cai em `DEFAULT_BASE_URL` quando `baseURL` é `undefined`.
- Create/modify/reuse/retire: modify `apps/panel/lib/auth-actions.ts`; modify
  `apps/panel/tests/lib/auth-actions.test.ts` (reset do singleton
  `globalForAioson`, asserção da base nos dois ramos, com `fetch` injetado).
- Verification: `npm test` (o teste novo passa nos dois ramos) + smoke real no
  dev-vps: `vps-sync panel`, abrir `https://play.<dominio>/login`, entrar com
  credencial de teste, confirmar sessão e `/apps`.
- Done when: o login real cria sessão no dev-vps sem `/dev-login`, e o teste
  prova base = env quando presente, `https://aioson.com` quando ausente.

## Phase 2 — o /dev-login sai do build

- CAP/AC: CAP-plc-retire-dev-login; AC-plc-03, AC-plc-04
- Depends on: Phase 1 (RULE-plc-03 — sem o login real no sim, remover o atalho
  deixaria o dev sem porta de entrada).
- User-visible outcome: em produção `GET /dev-login` responde 404 (a rota não
  existe no bundle); no dev-vps a entrada documentada passa a ser o login real
  contra o mock.
- Implementation: remover `app/dev-login/route.ts` e o teste do gate; remover
  `set_env_key PANEL_DEV_LOGIN 1` de `simulate.sh`; atualizar o `README.md` do
  dev-vps para instruir o login real.
- Create/modify/reuse/retire: retire `apps/panel/app/dev-login/route.ts`;
  retire `apps/panel/tests/lib/dev-login-gate.test.ts`; modify
  `docker/dev-vps/simulate.sh`; modify `docker/dev-vps/README.md`.
- Verification: `npm test` verde sem o gate; build de produção e `GET /dev-login`
  → 404 (AC-plc-03); no dev-vps, o login real (Fase 1) segue criando sessão e o
  README reflete isso (AC-plc-04). @pentester re-sonda SF-aioson-play-online-16.
- Done when: `/dev-login` não existe no bundle de produção (404), a suíte passa
  sem o gate, e o dev-vps entra pelo login real documentado.
