---
feature: panel-login-config
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: null
prototype_status: none
prototype_feature: null
identity: null
identity_status: none
---

# PRD — panel-login-config

## Visão e problema

O login do painel troca e-mail+senha com o aioson.com, que emite o Bearer que
**também** autoriza marketplace e vínculo de workspace. Esse é o modelo, e o
dono confirmou mantê-lo (decisão de 2026-09-07, Opção A). Dois atritos vivos,
nenhum deles uma mudança de modelo:

1. O cliente do login (`new HttpAiosonComClient()`, `auth-actions.ts:57`) é o
   **único** call-site do painel que ignora `AIOSON_COM_URL` e fixa
   `https://aioson.com`. Todo o resto do painel já honra a variável
   (`apps/panel/app/api/workspaces/route.ts:36`,
   `apps/panel/lib/aioson-com-client.ts:401`, `apps/panel/lib/auth-actions.ts:193`,
   `apps/panel/lib/owner-bearer.ts:66`, e a página de Configurações). Consequência:
   o login real não funciona no dev-vps, onde o
   aioson.com é inalcançável e o mock atende em `/api/app-auth/token`.
2. Como o login real não funciona no sim, existe o atalho `/dev-login`, que
   emite sessão de dono sem credencial, gated só por `PANEL_DEV_LOGIN=1`
   (SF-aioson-play-online-16). Com o login real funcionando no sim, o atalho
   perde a razão de existir.

O modelo de auth (aioson.com como autoridade única e emissor do Bearer)
**não muda**. Isto é consistência de configuração + remoção de um backdoor de
desenvolvimento.

## Usuários

- **Dono do painel** — entra com a conta aioson.com; em produção nada muda; no
  ambiente de simulação passa a entrar pelo login real com credencial de teste.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-plc-configurable-base | O cliente de troca de credencial do login resolve a base do aioson.com por `AIOSON_COM_URL`, com fallback `https://aioson.com`, igual ao resto do painel | Dono faz login | required | Único call-site que fixa a base; sem isso o login real não funciona no sim |
| CAP-plc-retire-dev-login | O `/dev-login` deixa de existir no build de produção; a entrada de desenvolvimento passa a ser o login real contra o aioson.com configurado (o mock, no dev-vps) | Deploy de produção / dono em dev | required | SF-aioson-play-online-16: backdoor de dono gated só por env, presente no build |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-plc-configurable-base | `apps/panel/lib/auth-actions.ts:57` instancia `new HttpAiosonComClient()` sem base; o construtor aceita `opts.baseURL` (`aioson-com-client.ts:68`) e cai em `DEFAULT_BASE_URL='https://aioson.com'` (`:51`). **Verificado (sheldon):** este é o único holdout VIVO — os demais call-sites de rede ao aioson.com já recebem a base do env (`registerPlayInstallation` ← `apps/panel/lib/auth-actions.ts:193`; `fetchWorkspaces` ← `apps/panel/app/api/workspaces/route.ts:36` e a página de Configurações; `apps/panel/lib/owner-bearer.ts:66`) | extend | O cliente do login passa `{ baseURL: process.env.AIOSON_COM_URL }`; `undefined` cai no default. Produção inalterada |
| CAP-plc-retire-dev-login | `apps/panel/app/dev-login/route.ts` gated por env em runtime (`isDevLoginEnabled`), mas presente no build (SF-16) | replace | Remover a rota (o arquivo sai); a entrada de dev vira o login real contra o aioson.com configurado. **Depende de CAP-plc-configurable-base** — sem o login real funcionando no sim, remover o atalho deixaria o dev sem entrada |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-plc-01 | CAP-plc-configurable-base | Com `AIOSON_COM_URL` definido, o login real submete a troca de credencial para essa base; sem a variável, para `https://aioson.com`, com o default de produção preservado (RULE-plc-01, BR-plc-02) | teste do cliente do login instanciado com e sem `AIOSON_COM_URL`, asserindo a base efetiva de `exchangeCredentials` em ambos os ramos |
| AC-plc-02 | CAP-plc-configurable-base | No dev-vps (`AIOSON_COM_URL` → mock), o login real com credencial de teste cria sessão de dono e passa do `/login`, exercitando rate-limit e 2FA reais (BR-plc-01) | smoke no dev-vps: login pela tela real, sessão emitida, `/apps` acessível |
| AC-plc-03 | CAP-plc-retire-dev-login | Em produção, `GET /dev-login` não existe (não é conveniência gated por env: a rota sai do build) e responde 404 (RULE-plc-02, BR-plc-03) | teste/inspeção do bundle de produção confirmando ausência da rota; smoke: requisição → 404 |
| AC-plc-04 | CAP-plc-retire-dev-login | O ambiente de simulação continua com uma porta de entrada — o login real contra o mock — documentada no `docker/dev-vps/README.md`, e o `/dev-login` só é removido depois disso funcionar (RULE-plc-03) | README atualizado; walkthrough de login pela tela real |

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-plc-01 | O default de produção permanece `https://aioson.com`; a ausência de `AIOSON_COM_URL` nunca muda o destino em produção | invariant | CAP-plc-configurable-base | Decisão do dono, 2026-09-07 (Opção A: modelo inalterado) |
| RULE-plc-02 | O `/dev-login` nunca deve existir num build de produção; a defesa deixa de ser um env var em runtime | invariant | CAP-plc-retire-dev-login | SF-aioson-play-online-16 |
| RULE-plc-03 | Remover o `/dev-login` só é válido depois de o login real funcionar contra o aioson.com configurado — o ambiente de simulação sempre mantém uma porta de entrada de dono | rule | CAP-plc-retire-dev-login | Sequenciamento verificado (sheldon): CAP-plc-retire-dev-login depende de CAP-plc-configurable-base |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-plc-01 | `AIOSON_COM_URL` definido | O login troca credencial contra essa base; no dev-vps, o mock, e o dono passa do `/login` | AC-plc-02 |
| BR-plc-02 | `AIOSON_COM_URL` ausente | O login troca contra `https://aioson.com`; produção inalterada | AC-plc-01 |
| BR-plc-03 | Build de produção | `GET /dev-login` não existe e responde 404 | AC-plc-03 |

## MVP scope

- CAP-plc-configurable-base e CAP-plc-retire-dev-login, ambos acima, nessa ordem
  (a remoção do atalho depende do login real configurável — RULE-plc-03).

## Out of scope (deferido — decisão do dono, 2026-09-07)

- Senha local de instalação como autoridade do painel (Opção B) — o Bearer do
  aioson.com continua necessário para marketplace; vira feature própria se e
  quando o dono quiser login offline.
- Modo degradado híbrido (Opção C) — v2.
- Validação de assinatura de JWT do aioson.com (decisão de arquitetura Phase 3:
  o painel confia no aioson.com como emissor único).

## User flows

- **Login em produção (inalterado):** dono → `/login` → e-mail+senha →
  aioson.com emite Bearer → sessão. Sucesso: `/apps`. Falha: causa tipada
  (`invalid_credentials`, `aioson_com_unavailable`), com rate-limit por
  e-mail+IP.
- **Login no dev-vps (novo caminho de teste):** `AIOSON_COM_URL` → mock; dono →
  `/login` → credencial de teste → mock emite Bearer → sessão. `/dev-login`
  não é mais necessário.

## Success metrics

- Login real funcional no dev-vps sem `/dev-login`.
- O cliente do login deixa de ser o holdout: nenhum caminho de rede VIVO ao
  aioson.com ignora `AIOSON_COM_URL`. (Nota sheldon: os defaults de parâmetro
  em `aioson-com-client.ts:298/317/457` são fixos mas já sobrescritos por todos
  os callers reais — não são holdouts vivos; alinhá-los ao env é opcional, não
  requerido.)
- SF-aioson-play-online-16 fechável por remoção da rota, não por env.

## Prototype contract

`prototype: none`, `manifest: none`. Sem superfície visual nova — a tela
`/login` já existe e não muda. Nenhuma referência histórica de protótipo.
`identity: none`.

## Open questions

Nenhuma bloqueante. Não-bloqueantes (achados da verificação sheldon, para o DEV):

- Semente de credencial no dev-vps: hoje o mock aceita qualquer e-mail em
  `/api/app-auth/token`. Fixar uma credencial de teste ou manter aberto é
  detalhe de ambiente, decidível no DEV.
- `aiosonClient()` cacheia o cliente num global (`auth-actions.ts:57`), então a
  base é lida uma vez, na primeira construção. Num processo PM2 de produção o
  env é fixo — sem impacto; é só uma nota para quem for testar troca de env em
  processo vivo (dev/HMR).
- `linkPlayToWorkspace` é importado em `auth-actions.ts:218` mas não é chamado
  (o `linkWorkspaceAction` do MVP só faz um `installation.update` local). Código
  morto adjacente; fora do escopo desta feature, apenas registrado.

## Visual identity

`identity: none` — mudança sem superfície visual nova; a tela de login
existente permanece sob a identidade já vigente do painel.

## Segurança

Toca auth (destino da credencial de login + remoção de um caminho de sessão).
O DEV aplica `secure-tdd` na fatia; `@qa` verifica AC-plc-01..04 e `@pentester`
re-sonda SF-aioson-play-online-16 (a rota deve responder 404 no build de
produção). Amarra em `.aioson/context/security-findings-aioson-play-online.json`.
