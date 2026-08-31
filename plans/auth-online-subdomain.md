---
title: Auth online por subdomínio (auth.dominio.com) — modo multi-máquina
status: planejado (implementar depois) — decisão de rumo tomada em conversa 2026-07-08
origin: conversa dono ↔ AIOSON no repo aioson-play (desktop) sobre auth local × online
depends_on:
  - .aioson/context/architecture-auth-hierarchy.md   # o design canônico das 3 camadas (já existe neste repo)
  - aioson-play (desktop) — injeção de VITE_AIOSON_AUTH_URL/BINDING_ID + receita de login no app (feito 2026-07-08)
scope: aioson-play-online (VPS) + aioson-auth (deploy) — SEM tocar no contrato do app
---

# Auth online por subdomínio — `auth.dominio.com`

## Por que este plano existe

O aioson-auth hoje roda como **Play Service local** (SQLite, `127.0.0.1:3091`) — ótimo pra
**um usuário numa máquina**. O problema que o dono levantou: se a "máquina-servidor" da
empresa desliga/quebra, ou o usuário quer acessar **de casa / de outra máquina**, o modelo
local (e o modelo desktop "master-como-servidor", em que um PC vira servidor dos outros)
**cai** — o servidor não está sempre disponível.

A solução **não** é "banco compartilhado" (cada Play apontando pro mesmo Postgres — isso é
o código vestigial descrito em `aioson-play/.aioson/docs/integrations/federation-model.md`
§5). A solução é **hospedar o próprio serviço aioson-auth num host sempre-ligado** (VPS),
exposto em `auth.dominio.com`. É o **mesmo binário aioson-auth**, só num deploy diferente:

| Modo | Onde roda o aioson-auth | Pra quem |
|---|---|---|
| **Local (solo)** | Play Service local (`127.0.0.1:3091`) | 1 usuário, 1 máquina |
| **Online (multi-máquina)** | VPS via Play Online (`auth.dominio.com`, PM2) | Várias máquinas / acesso remoto |

Isso já está desenhado em detalhe em **`.aioson/context/architecture-auth-hierarchy.md`**
(3 camadas: aioson.com → Play Online → apps; install.sh sobe o auth built-in; SSO). Este
arquivo **não duplica** aquele — ele registra as decisões/nuances que saíram da conversa de
2026-07-08 e amarra com o que já foi feito no Play desktop.

## Decisões da conversa (2026-07-08)

1. **Dois deploys do mesmo auth, não dois produtos.** Local = Play Service; Online = VPS.
   O Play desktop só precisa saber **qual URL** falar (`resolve_shell_auth_url` já abstrai
   local vs remoto). No modo online, o desktop aponta pra `https://auth.dominio.com`.

2. **Quem loga com o quê (confirmado, = architecture-auth-hierarchy.md §2):**
   - **Owner / co-admins** (gerenciam) → conta **aioson.com** (licença/billing/workspace).
   - **Staff / usuários finais** (usam os apps) → conta **aioson-auth** (email+senha / SSO),
     **não** precisam de conta aioson.com. Confirma a intuição do dono ("federados logam
     com a conta do auth, não do aioson.com").

3. **"Master = o primeiro que configura."** Encaixa no owner do workspace no aioson.com +
   o admin do auth criado no bootstrap (install.sh cria admin com o e-mail do owner).

4. **Registro delegado ("techlead pode cadastrar usuários") — REQUISITO NOVO.** Hoje só o
   owner (Bearer aioson.com) ou o token do painel admin gerencia usuários RBAC; um operador
   comum não pode. A ideia de o master *liberar* certas contas pra cadastrarem outros
   usuários é uma **permissão delegável nova** (ex.: `auth:users:manage`) no binding `shell`.
   NÃO existe ainda. Detalhar quando este plano entrar em execução.

5. **O contrato do app NÃO muda entre local e online.** O app recebe as mesmas env
   `VITE_AIOSON_AUTH_URL` + `VITE_AIOSON_AUTH_BINDING_ID` e usa a **mesma receita de tela de
   login** (`@aioson/auth-sdk`, gate de sessão) documentada em
   `aioson-play/.aioson/docs/integrations/ai-app-integration.md` §6. Feito no desktop em
   2026-07-08; no online é idêntico, só muda o valor da URL (subdomínio em vez de localhost).

## O que já está pronto (não refazer)

- **Design das 3 camadas + bootstrap + install.sh + SSO** → `.aioson/context/architecture-auth-hierarchy.md` (Gates A/B/C aprovados).
- **aioson-auth**: SSO flow (`/sso/authorize` + callback), RBAC, SDK — o doc de hierarquia diz "nenhuma mudança necessária" pro caso base.
- **Play desktop (2026-07-08)**: injeta `VITE_AIOSON_AUTH_URL`/`BINDING_ID` em todos os caminhos de spawn + receita de login do app nos docs de integração. Reaproveitado 100% no modo online.

## O que falta construir (deferido — implementar depois)

Segue a sequência da §9 de `architecture-auth-hierarchy.md`, com os deltas da conversa:

1. **`install.sh`: subir o aioson-auth como serviço built-in** no VPS (clone + build + PM2 +
   `.env` com `DATABASE_URL`, `JWT_SECRET` gerado, `ALLOWED_ORIGINS`) + rota Caddy
   `auth.dominio.com → 127.0.0.1:<porta>`. **Decisão de DB aqui:** SQLite no servidor
   (`file:/opt/aioson/.../auth.db`, default do doc) **ou** Postgres/MySQL gerenciado — SQLite
   basta pra começar; subir de tier só se houver concorrência de escrita real.
2. **Bootstrap do admin do auth** com o e-mail do owner (install cria o 1º usuário).
3. **Login multi-user no painel** (owner + membros do workspace via aioson.com token exchange).
4. **Vincular Play Online ↔ workspace** (FirstRun step "escolher workspace" + PATCH installation no aioson.com).
5. **Auto-criar binding + injetar env no install de cada app** (`VITE_AIOSON_AUTH_URL=https://auth.dominio.com` + binding gerado).
6. **[NOVO] Permissão delegada `auth:users:manage`** no binding `shell` → habilita a UI de
   "techlead cadastra usuários" sem ser owner. (Item que não está no doc de hierarquia.)
7. **E2E cross-máquina**: owner + co-admin + staff logando de máquinas diferentes contra
   `auth.dominio.com`.

## Riscos / decisões em aberto

- **aioson.com fora do ar** → login de owner/co-admin no painel falha. Mitigação: cache do
  último login + degraded mode (já previsto no doc de hierarquia §11). Staff (aioson-auth)
  não depende do aioson.com pra logar.
- **App PAGO em máquina sem aioson.com**: licença é por conta que paga (workspace/owner).
  Validação de licença de app pago via assinatura do workspace ainda precisa ser desenhada
  se houver satélite/usuário sem nenhuma sessão aioson.com. App grátis + auth: OK sem isso.
- **Rotação de `JWT_SECRET`** do auth invalida todas as sessões dos apps (CLI
  `play-online rotate-auth-secret`, previsto no doc §11).

## Como retomar

Ler primeiro `.aioson/context/architecture-auth-hierarchy.md` (design completo). Este arquivo
é o "por quê + deltas de 2026-07-08". A frente de execução é a §9 daquele doc + o item 6
(permissão delegada) acima. O modo local no Play desktop já está funcional e independe disto.
