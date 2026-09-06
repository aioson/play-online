---
feature: auth-servico-embarcado
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: null
prototype_status: none
prototype_feature: null
identity: .aioson/context/identity.md
identity_status: project
---

# PRD — AIOSON Auth como serviço embarcado do Play Online

## Visão

O `aioson-auth` deixa de ser uma dependência escondida do instalador e passa a
ser o **serviço de autenticação do VPS**, publicado em `auth.dominio.com`,
visível no painel numa entrada própria chamada **Serviços**, e usado por todo
app instalado, seja do Catálogo ou do Repositório, em qualquer domínio ou
subdomínio que o painel publique. Quem opera o painel ativa o serviço, vê se
ele está de pé, e abre o gerenciador de pessoas já autenticado, sem SSH e sem
senha extra. Quem publica um app Node ou Next recebe um autenticador pronto,
com contas, perfis, 2FA e recuperação, em vez de reimplementar login em cada
projeto.

A referência de "completo" é a lista que os Starter Kits do Laravel entregam
hoje sobre o Fortify, não o Jetstream de 2020: o núcleo de conta (entrar,
registrar, recuperar, 2FA, perfil, senha, sessões) entra nesta feature; API
tokens, exclusão de conta, times, passkeys e login social ficam declarados
fora, por decisão do dono.

## Problema e usuários

O Auth já é instalado por `scripts/install.sh` (clone, build, banco
`aioson_auth` no mesmo MariaDB ou PostgreSQL do painel, unit systemd, rota
`auth.PLAY_DOMAIN` no Caddy). A simulação do Flow Deck de 02/set chegou até a
tela de login dele. O que não existe é a camada de produto por cima:

- O painel tem seis entradas de navegação (`apps/panel/lib/nav-items.ts`) e
  nenhuma mostra o serviço. Saber se ele caiu, qual versão roda ou reiniciá-lo
  exige SSH.
- Instalar um app pelo Repositório chama `POST /api/auth/admin/bindings` sem
  `Authorization` (`apps/panel/lib/install-actions.ts`), a rota exige
  `validateOwnerBearer` (`C:/dev/services/aioson-auth/src/routes/admin-bindings.ts`), o 401
  morre num `catch` e o app abre a tela de login sem ninguém que consiga entrar.
  A simulação só funcionou com `docker/dev-vps/seed-auth.sh`.
- O gerenciador do Auth exige contexto de owner que só o Play desktop envia; o
  painel online não tem como abri-lo autenticado.
- O bootstrap aceita credencial administrativa conhecida em desenvolvimento e
  guarda o token admin em `localStorage`. Num VPS público isso é tomada de
  instalação.
- As origens permitidas do Auth são gravadas uma vez, na instalação, por
  igualdade exata. Um segundo domínio vinculado depois em Domínios falha no
  CORS e no redirect do SSO.
- O SDK só conhece dois modos (`client` com `AIOSON_PLAY_HOST`, `standalone`
  com motor embedded). Um app Next no VPS apontando para `auth.dominio.com`
  cairia em embedded e criaria tabelas locais.
- A jornada do usuário final para no login: sem e-mail, sem verificação, sem
  telas de perfil, senha, sessões ou recovery codes.

**Quem sente:**

- **Dono do negócio (dev ou agência).** Publica apps com login no VPS do
  cliente e hoje paga seed manual por SSH ou reimplementa auth por app.
- **Cliente final (opera o painel).** Precisa cadastrar quem entra nos apps sem
  conhecer o Auth por dentro, e hoje não tem onde clicar.
- **Operador e usuário final dos apps.** Entra por `auth.dominio.com` e espera
  recuperar senha, ativar 2FA e ver as próprias sessões, como em qualquer
  produto atual.
- **Play desktop e apps embedded já publicados.** Consomem o mesmo binário e
  SDK e não podem regredir.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-ase-services-surface | O painel ganha a entrada de navegação Serviços; a página do Auth mostra estado, versão, domínio público, motor de banco, saúde, e abre pelos três sinais de atenção (serviço ou banco fora, apps com vínculo falhado, domínio de auth sem HTTPS) | Dono do painel abre Serviços | required | Decisões F1 e F13; sem isso o serviço continua invisível |
| CAP-ase-service-restart | Reiniciar e recuperar conexão do Auth a partir da página, com confirmação, por um privilégio mínimo que o instalador concede ao core sobre a unit do Auth e que funciona sob o endurecimento das units, sem relaxá-lo | Dono do painel aciona reiniciar ou recuperar conexão | required | Decisão F6, emendada pelo dono em 05/set/2026: o mecanismo passa a ser a unit disparada por socket e o endurecimento fica; "gerir sem SSH" exige ao menos reiniciar |
| CAP-ase-secure-bootstrap | Uma instalação nova não tem credencial default; até o primeiro owner só respondem setup, saúde e prontidão; em modo play-managed o primeiro handoff válido do dono completa o setup; a sessão administrativa é HttpOnly com CSRF | Instalador e primeiro acesso do dono | required | Risco 1 do briefing e F8; pré-requisito de publicar `auth.dominio.com` |
| CAP-ase-owner-handoff | A partir do painel, com sessão do dono ativa, "Abrir gerenciador" entra no Auth já autenticado por código de uso único e curta duração, sem expor o Bearer do aioson.com ao browser | Dono do painel clica em abrir gerenciador | required | Decisão do dono (papel do painel) e F7 |
| CAP-ase-app-binding | Instalar um app, pelo Catálogo ou pelo Repositório, cria o vínculo app ↔ Auth e a origem pública com o Bearer do dono; falha visível; sem seed fora de DEV/TEST; o Flow Deck é a prova | Instalação de app | required | Falha atual verificada; PROM-02 e PROM-07 |
| CAP-ase-origin-sync | Vincular, trocar o esquema ou remover um domínio de app em Domínios atualiza as origens e o redirect do vínculo no Auth; domínios existentes recebem backfill único | Ciclo de vida de domínio | required | F5; sem isso PROM-03 não se cumpre |
| CAP-ase-sso-multidomain | Um login em `auth.dominio.com` vale para apps em subdomínios e em apex distintos do mesmo VPS, por redirect, com cookies de cada app por host exato | Usuário entra num segundo app | required | PROM-03; o mecanismo existe e precisa ser provado no browser |
| CAP-ase-end-user-kit | Cada projeto tem páginas hospedadas de entrar, registrar (por política), esqueci e redefinir senha, 2FA com recovery codes, perfil, troca de senha e sessões ativas com revogação | Operador ou usuário final do app | required | Decisão F3 (núcleo); PROM-02 e PROM-08 |
| CAP-ase-email-transport | SMTP opcional configurado no gerenciador; com SMTP, reset por link e verificação de e-mail por projeto; sem SMTP, recuperação mediada pelo operador; o Docker de simulação sobe um servidor SMTP de teste | Administrador configura SMTP | required | Decisão F2 com a nota do dono |
| CAP-ase-sdk-service-mode | O SDK resolve um modo `service` por `AIOSON_AUTH_URL` quando `AIOSON_PLAY_HOST` está ausente; adapter Next e middleware Express autenticam por introspecção remota; embedded só por opt-in explícito | App Node ou Next no VPS inicia | required | F4; contradição de código verificada |
| CAP-ase-compat-preserved | Play desktop (modo client e federação), apps em modo embedded e os envs `VITE_AIOSON_AUTH_*` continuam funcionando sem mudança | Qualquer consumidor existente | required | PROM-09 e Risco 7 |
| CAP-ase-project-registration | Cadastro autônomo de projeto na UI do Auth com origens, política de registro, RBAC, snippets e token de provisionamento | Administrador do Auth | deferred | PROM-12; pertence ao modo standalone, fatia posterior (decisão do dono: Play-managed primeiro) |
| CAP-ase-delegated-admin | Administração delegada por projeto (project manager grants) e registro delegado | Administrador do Auth | deferred | PROM-13; depende de CAP-ase-secure-bootstrap estar em produção |
| CAP-ase-sdk-publish | SDK publicado com semver, `init` e exemplos Next e Express | Dev de app | deferred | PROM-14; o modo `service` entra agora, a publicação depois |
| CAP-ase-operations | Backup, restore, upgrade e rotação de chaves demonstrados | Operador do VPS | deferred | PROM-15; operação recuperável, fatia posterior |

## Source Coverage

| Promise | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| PROM-01 | required | CAP-ase-services-surface; AC-ase-01, AC-ase-02 | O serviço aparece e é operado pelo painel, publicado em `auth.dominio.com` pela rota que `scripts/install.sh` já cria |
| PROM-02 | required | CAP-ase-app-binding, CAP-ase-end-user-kit; AC-ase-10, AC-ase-18 | Autenticador dos apps instalados com o núcleo de conta (F3) |
| PROM-03 | required | CAP-ase-origin-sync, CAP-ase-sso-multidomain; AC-ase-14, AC-ase-16 | Todos os domínios: origens sincronizadas (F5) e SSO por redirect provado entre apex |
| PROM-04 | required | CAP-ase-services-surface; AC-ase-01, AC-ase-03 | Sexta entrada de navegação Serviços (F1) |
| PROM-05 | required | CAP-ase-secure-bootstrap, CAP-ase-app-binding; AC-ase-06, AC-ase-10 | O instalador já embarca o serviço; esta feature fecha o bootstrap e o vínculo para "funcional" ser verdade |
| PROM-06 | required | CAP-ase-services-surface; AC-ase-02 | v1 mostra o motor em uso (MariaDB, MySQL ou PostgreSQL); a escolha explícita com banco gerenciado é evolução declarada em Out of scope, por decisão do dono |
| PROM-07 | required | CAP-ase-app-binding; AC-ase-12 | Flow Deck instalado do zero no `docker/dev-vps` sem `vps-seed-auth` |
| PROM-08 | required | CAP-ase-end-user-kit, CAP-ase-sdk-service-mode; AC-ase-18, AC-ase-24 | Lista de paridade de `researchs/jetstream-auth-kit-2026/summary.md` como baseline; recorte F3 |
| PROM-09 | required | CAP-ase-compat-preserved; AC-ase-26, AC-ase-27 | Mesmo binário e envs; regressão coberta |
| PROM-10 | required | CAP-ase-owner-handoff; AC-ase-08 | Painel não duplica CRUD de pessoas; abre o gerenciador do Auth |
| PROM-11 | required | CAP-ase-secure-bootstrap; AC-ase-05, AC-ase-06, AC-ase-07 | Setup por token de uso único e sessão HttpOnly |
| PROM-12 | deferred | CAP-ase-project-registration | Fatia standalone posterior; PROM-16 inverte a ordem do plano |
| PROM-13 | deferred | CAP-ase-delegated-admin | Depende do bootstrap em produção; plano §10 |
| PROM-14 | deferred | CAP-ase-sdk-publish | O modo `service` entra agora (CAP-ase-sdk-service-mode); publicação com semver e exemplos depois |
| PROM-15 | deferred | CAP-ase-operations | Plano Fase 7; não bloqueia o Play-managed |
| PROM-16 | required | CAP-ase-secure-bootstrap, CAP-ase-app-binding; AC-ase-06, AC-ase-10, AC-ase-12 | Ordem Play-managed primeiro: a fatia 1 é provada pelo bootstrap, pelo vínculo e pelo Flow Deck antes de qualquer trabalho standalone |

Decisões de refinamento vinculantes (arquivos `refinement-feedback.applied-round1.json`, F1–F13, e `applied-round2.json`, F14): F1 → CAP-ase-services-surface; F2 → CAP-ase-email-transport; F3 → CAP-ase-end-user-kit e Out of scope; F4 → CAP-ase-sdk-service-mode; F5 → CAP-ase-origin-sync; F6 → CAP-ase-service-restart (opção selecionada `sudoers-restrito`, superada pelo dono em 05/set/2026 por uma opção fora do cartão: unit disparada por socket, endurecimento mantido — RULE-ase-14, BR-ase-17, AC-ase-04); F7 e F8 → CAP-ase-owner-handoff e CAP-ase-secure-bootstrap; F9 → Out of scope (portal); F10 → um PRD com `target_repo` por AC; F11 → vocabulário desta seção; F12 → prototype none; F13 → AC-ase-03; F14 → Visual identity e Out of scope.

## Current System Fit

Caminhos com o prefixo `C:/dev/services/aioson-auth/` pertencem ao repositório externo do serviço e do SDK, inspecionados em 04/set/2026; o verificador deste repositório os reporta como não encontrados por não conhecer o outro repo, e esse aviso é esperado.

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-ase-services-surface | `apps/panel/lib/nav-items.ts` fixa `NAV_ITEMS` com seis rotas (`/apps`, `/install`, `/repository`, `/domains`, `/settings`, `/apps?view=logs`) sob o namespace i18n `shell.nav`; nenhum router em `apps/core/src/api/routers/_root.ts` conhece o Auth; o instalador grava `AIOSON_AUTH_URL` no `.env` do painel e o serviço responde `/health` e `/ready` (com `databaseProvider`) em `C:/dev/services/aioson-auth/src/app.ts` | new | Entrada Serviços na navegação e página do Auth lendo saúde, versão e banco do próprio serviço; o serviço passa a publicar a versão em `/health` (hoje só devolve `status`); a fronteira inspecionada (`nav-items.ts`, routers) não tem conceito de serviço de plataforma; o modelo `Service` de PaaS no schema foi retirado do produto (F2 da refundação) e não é reaproveitado |
| CAP-ase-service-restart | `scripts/install.sh` instala `aioson-auth.service` com `User=$USER_NAME`; o core e o painel rodam sob o mesmo usuário; toda unit do Play Online é endurecida com `NoNewPrivileges=true` (`scripts/systemd/aioson-play-online.service:33` para o core; painel, portal e Auth em `scripts/install.sh`), o que impede o core de elevar privilégio por `sudo`; nenhum privilégio sobre o systemd é concedido; apps são reiniciados por PM2 (`apps/core/src/pm2-wrapper/ecosystem-builder.ts`) porque rodam sob o usuário | extend | O instalador concede ao core um privilégio mínimo sobre a unit do Auth — só reiniciar e status (RULE-ase-05) — por um caminho que funciona sob o endurecimento e sem relaxá-lo (RULE-ase-14); o painel expõe reiniciar e recuperar conexão com confirmação |
| CAP-ase-secure-bootstrap | `scripts/install.sh` não cria administrador; `docker/dev-vps/seed-auth.sh` roda `C:/dev/services/aioson-auth/prisma/seed.ts` (admin e cinco roles) só no Docker; o token admin fica em `localStorage` (`C:/dev/services/aioson-auth/src/client/lib/dashboard-owner-context.ts`); não existe `SetupAction` nem rota de setup (`C:/dev/services/aioson-auth/src/routes/` inspecionado) | new | Setup por token de uso único, owner único, sessão administrativa HttpOnly com CSRF e principal único; a fronteira inspecionada (`C:/dev/services/aioson-auth/src/routes/admin.ts`, `C:/dev/services/aioson-auth/src/actions/AdminAuthAction.ts`) só conhece admin JWT em Bearer |
| CAP-ase-owner-handoff | `C:/dev/services/aioson-auth/src/routes/admin-dashboard-context.ts` já emite um código de uso único (TTL 2 min, `validateOwnerBearer`) e `POST /consume` devolve o Bearer do aioson.com, `playId` e `ownerUserId` ao browser; `apps/panel/lib/owner-bearer.ts` resolve o Bearer do dono no servidor | extend | O painel emite o código com o Bearer resolvido no servidor e redireciona; o consumo passa a criar sessão administrativa HttpOnly vinculada ao principal `aioson_owner`, sem devolver o Bearer ao browser; a emissão e o TTL são reaproveitados |
| CAP-ase-app-binding | `apps/panel/lib/install-actions.ts` chama `POST /api/auth/admin/bindings` sem `Authorization` e engole a falha; `apps/core/src/lifecycle/install.ts` injeta `VITE_AIOSON_AUTH_URL` do ambiente e, com `requires_auth_embedded`, instala o SDK e liga o modo embedded; `docker/dev-vps/seed-auth.sh` cria vínculo, operador e origem à mão | extend | O vínculo é criado com o Bearer resolvido por `owner-bearer.ts`, nos dois canais, com a origem pública do app; a falha aparece na instalação; o seed fica atrás de DEV/TEST; apps com `requires_auth_embedded` mantêm o contrato embedded |
| CAP-ase-origin-sync | `scripts/install.sh` grava `ALLOWED_ORIGINS` (play e apex) por igualdade exata; `AppBinding.allowed_origins_json` é gravado na criação do vínculo; `apps/core/src/api/routers/domains.ts` e `apps/core/src/caddy/` não tocam o Auth ao vincular, trocar esquema ou remover `AppDomain`; `C:/dev/services/aioson-auth/src/lib/sso-redirect.ts` valida `redirect_uri` só contra `ALLOWED_ORIGINS` do ambiente, nunca contra o vínculo | extend | O ciclo de vida de `AppDomain` passa a atualizar as origens do vínculo no Auth, e o SSO passa a aceitar `redirect_uri` das origens do vínculo além das do ambiente; backfill único para domínios já vinculados |
| CAP-ase-sso-multidomain | `C:/dev/services/aioson-auth/src/routes/sso.ts` implementa `/sso/authorize` com cookie próprio (`sameSite: lax`, `secure` em produção) e entrega tokens por fragmento de URL; `C:/dev/services/aioson-auth/src/lib/sso-redirect.ts` valida `redirect_uri` por origem exata, mas apenas contra `ALLOWED_ORIGINS` do ambiente (play e apex gravados pelo instalador); decisão pré-fechada 13 do Play (cookie por host exato) | extend | O mecanismo de redirect e o cookie próprio ficam como estão; a validação de `redirect_uri` passa a incluir as origens do vínculo (mesmo delta de CAP-ase-origin-sync), e a prova no browser entre subdomínios e apex distintos vira critério de aceite |
| CAP-ase-end-user-kit | `C:/dev/services/aioson-auth/src/routes/auth.ts` tem registro, login, refresh, logout, esqueci e redefinir senha; `C:/dev/services/aioson-auth/src/actions/TwoFactorAction.ts` gera e verifica TOTP; `C:/dev/services/aioson-auth/src/actions/TokenRevocationAction.ts` revoga por usuário; `C:/dev/services/aioson-auth/src/client/pages/AuthPage.tsx` é a única página hospedada; não há recovery codes, listagem de sessões, perfil nem troca de senha self-service | extend | Páginas hospedadas por projeto para o núcleo (F3) e os endpoints que faltam (recovery codes, sessões ativas, perfil, troca de senha), preservando os fluxos atuais |
| CAP-ase-email-transport | `C:/dev/services/aioson-auth/src/routes/settings.ts` e `C:/dev/services/aioson-auth/src/actions/GlobalSettingsAction.ts` guardam host, porta, usuário, senha e remetente SMTP cifrados; nenhum cliente SMTP existe; `forgotPassword` gera `RecoveryToken` e apenas registra `console.info`; `docker/dev-vps/docker-compose.yml` tem os serviços `vps`, `marketplace` e `postgres` | extend | Transporte SMTP real ligado às configurações existentes; verificação de e-mail por projeto quando configurado; serviço SMTP de teste no compose de simulação |
| CAP-ase-sdk-service-mode | `C:/dev/services/aioson-auth/sdk/src/core/mode.ts` resolve `client` se `AIOSON_PLAY_HOST` existir, senão `standalone` (embedded); `C:/dev/services/aioson-auth/sdk/src/next/factory.ts` usa essa resolução; `C:/dev/services/aioson-auth/sdk/src/next/route-handler.ts` responde 500 sem host; `C:/dev/services/aioson-auth/sdk/src/types.ts` documenta `VITE_AIOSON_AUTH_EMBEDDED` só para o entry react | extend | Terceiro modo `service` por `AIOSON_AUTH_URL` (e aliases `VITE_`) sem `AIOSON_PLAY_HOST`; Next e Express autenticam por introspecção remota; embedded só com opt-in explícito |
| CAP-ase-compat-preserved | Phase 6 `sdk-embedded-auth` (`.aioson/plans/aioson-play-online/plan-sdk-embedded-auth.md`, `qa_approved`) fixa o contrato embedded; `federation-model.md` descreve o desktop usando o Auth do master por `AIOSON_PLAY_HOST`; `C:/dev/services/aioson-auth/src/routes/shell-login.ts` serve o login de shell do desktop | reuse | Nenhuma mudança; regressão vira critério de aceite nos dois modos |

## MVP scope

Uma feature em duas fatias verticais. Cada fatia deixa o painel e o Auth
funcionando pela entrada normal, e cada critério de aceite declara o
repositório onde é provado: `[play-online]` para `C:/dev/aioson-play-online`
e `[aioson-auth]` para `C:/dev/services/aioson-auth`.

**Fatia 1: Play-managed.** Bootstrap seguro e principal único no Auth;
handoff do painel; entrada Serviços com a página do Auth, sinais de atenção,
reiniciar e recuperar conexão; vínculo criado na instalação nos dois canais;
origens sincronizadas com o ciclo de vida dos domínios; Flow Deck instalado
do zero sem seed.

**Fatia 2: kit do usuário final e SDK.** Páginas hospedadas do núcleo;
SMTP opcional com verificação condicionada e servidor de teste na simulação;
modo `service` do SDK; prova de SSO entre subdomínios e apex distintos;
regressão do desktop e do embedded.

## Out of scope

- API tokens pessoais, exclusão de conta pelo próprio usuário, times,
  passkeys e login social (F3). Ficam registrados na tabela de paridade de
  `researchs/jetstream-auth-kit-2026/summary.md` como "depois" ou "fora".
- Escolha explícita do motor de banco no painel com banco gerenciado em
  container (decisão do dono de 04/set; evolução sobre o provisioner que já
  existe em `apps/core/src/database-services/provisioner.ts`).
- Portal do cliente (`apps/portal`) autenticando pelo Auth (F9). A dívida do
  cookie SSO sem verificação fica nomeada para a fatia seguinte.
- Renovação visual e de UX do gerenciador do Auth (Apps, Pessoas, RBAC
  legado, Configurações, navegação): feature própria
  `auth-gerenciador-renovado` no AIOSON do repo `aioson-auth` (F14). Esta
  feature aplica a identidade só aos ecrãs que cria ou toca.
- Migração do Auth para PM2 ou para o modelo `Service` de PaaS (F6).
- Cadastro autônomo de projeto, administração delegada, publicação do SDK e
  operação (backup, restore, upgrade, rotação): `deferred` na Capability Map.
- OAuth2/OIDC completo, SaaS multi-tenant entre empresas, substituir
  identidade ou billing do aioson.com, adapters fora de Node (plano §3).
- JWKS e validação offline de tokens (Open question 9 do briefing).
- Campo novo no manifest v2 para o app declarar que usa o serviço: v1 vincula
  todo app instalado que não seja embedded (RULE-ase-06); um sinal explícito
  no manifest fica para quando houver PR no `aioson-com`.

## User flows

**Fluxo 1: primeiro acesso ao serviço numa instalação nova.**
O instalador sobe o Auth sem administrador e imprime, uma vez, o token de
setup. O dono abre o painel, entra em Serviços e vê o Auth com estado
"aguardando setup". Clica em "Abrir gerenciador": o painel emite o código de
handoff com o Bearer resolvido no servidor e redireciona; o Auth consome o
código, cria o owner sem senha local e abre a sessão administrativa HttpOnly.
Sucesso: a lista de Apps do gerenciador aparece sem pedir senha. Falha:
código expirado ou já usado leva à página do Auth com a mensagem "abra de
novo pelo painel", nunca a um login com credencial default.

**Fluxo 2: ver e operar o serviço.**
Em Serviços, o dono vê estado (ativo, parado, erro, aguardando setup),
versão, `auth.dominio.com` com HTTPS ou aviso de HTTP, motor do banco, e os
três sinais de atenção no topo. "Reiniciar" abre um modal do design system
nomeando o serviço e a consequência (sessões ativas continuam válidas, apps
podem falhar por segundos); confirmar dispara o reinício e a página mostra
"reiniciando" até `/ready` voltar. "Recuperar conexão" refaz a rota do Caddy
e o backfill de origens; sucesso e falha aparecem na própria página.

**Fluxo 3: instalar um app que usa o Auth.**
Pelo Catálogo ou pelo Repositório, a instalação cria o vínculo e a origem
pública com o Bearer do dono. Sucesso: o `.env` do app traz URL e binding
não vazios e o detalhe do app mostra "vínculo com o Auth: ativo". Falha: a
instalação termina com o passo "vínculo com o Auth" em erro, com causa (sem
sessão do dono, Auth fora, Bearer recusado) e ação "tentar de novo"; o app
não fica no ar com login inoperante sem que o dono veja o motivo.

**Fluxo 4: vincular um segundo domínio.**
Em Domínios, o dono conecta `atendimento.com.br` a um app que já roda em
`app.loja.com`. Ao concluir, o painel atualiza as origens do vínculo no Auth.
Sucesso: entrar pelo novo domínio funciona sem edição manual. Falha: o
domínio fica vinculado no Caddy, mas o painel mostra "origem não registrada
no Auth" com "tentar de novo"; remover o domínio retira a origem.

**Fluxo 5: usuário final entra e cuida da conta.**
Em `auth.dominio.com`, para o projeto do app, a pessoa entra, ou registra-se
quando a política do projeto permite, recupera a senha (por link quando há
SMTP, pelo operador quando não há), ativa 2FA e guarda os recovery codes,
edita o perfil, troca a senha e revoga sessões de outros dispositivos. Cada
ação tem estado em curso, sucesso e erro inline; nenhuma resposta revela se
um e-mail existe.

**Fluxo 6: SSO entre dois apps.**
Autenticada em `app.loja.com`, a pessoa abre `painel.atendimento.com.br` no
mesmo VPS; o app redireciona para `auth.dominio.com`, que reconhece a sessão
própria e devolve tokens ao app por fragmento; sem nova senha. O cookie de
cada app continua por host exato.

**Fluxo 7: app Next.js no VPS usa o SDK.**
Um app Next com `AIOSON_AUTH_URL` e binding, sem `AIOSON_PLAY_HOST`, sobe em
modo `service`; rotas protegidas consultam o serviço; nenhuma tabela
embedded é criada.

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-ase-01 | Nenhuma credencial administrativa default existe numa instalação de produção; o setup é por token de uso único, com hash, TTL e owner único garantido por transação; em modo play-managed, a primeira requisição autenticada por Bearer válido do dono, seja o handoff ou a criação de um vínculo, completa o setup sem senha local | invariant | CAP-ase-secure-bootstrap, CAP-ase-app-binding | PROM-11, F8, plano §8.1 |
| RULE-ase-02 | O Bearer do aioson.com do dono nunca é gravado nem devolvido ao browser pelo Auth; o handoff troca um código de uso único por sessão HttpOnly | invariant | CAP-ase-owner-handoff | F7; `C:/dev/services/aioson-auth/src/routes/admin-dashboard-context.ts` hoje devolve o Bearer |
| RULE-ase-03 | Origens e redirects do vínculo são comparados por igualdade exata; nenhum wildcard em produção | invariant | CAP-ase-origin-sync, CAP-ase-sso-multidomain | Plano §13; `C:/dev/services/aioson-auth/src/lib/app-origin.ts` |
| RULE-ase-04 | Reiniciar e recuperar conexão só agem depois de confirmação num modal do design system; nunca diálogo nativo | rule | CAP-ase-service-restart | Regra `status-change-confirmation` |
| RULE-ase-05 | O privilégio concedido ao core sobre o systemd cobre exatamente `restart` e `status` da unit do Auth, nada mais | invariant | CAP-ase-service-restart | F6 |
| RULE-ase-06 | Todo app instalado recebe vínculo e origem no Auth, exceto quando o manifest declara `requires_auth_embedded`, que mantém o contrato embedded | rule | CAP-ase-app-binding | Phase 6 `qa_approved`; decisão de produto desta feature (sem campo novo no manifest) |
| RULE-ase-07 | O seed de operador (`vps-seed-auth`) só existe com DEV ou TEST explícito | invariant | CAP-ase-app-binding, CAP-ase-secure-bootstrap | Plano §11 Fase 6 |
| RULE-ase-08 | Respostas de login, recuperação e registro são uniformes em conteúdo e tempo; nenhuma revela se o e-mail existe | invariant | CAP-ase-end-user-kit | Plano §13 |
| RULE-ase-09 | Verificação de e-mail e reset por link só existem quando o SMTP está configurado; sem SMTP a recuperação é mediada pelo operador | rule | CAP-ase-email-transport | F2; decisão pré-fechada 14 |
| RULE-ase-10 | O modo `service` do SDK vale quando `AIOSON_AUTH_URL` existe e `AIOSON_PLAY_HOST` não; `client` quando `AIOSON_PLAY_HOST` existe; embedded só com `VITE_AIOSON_AUTH_EMBEDDED=true` ou sem URL alguma | rule | CAP-ase-sdk-service-mode, CAP-ase-compat-preserved | F4 |
| RULE-ase-11 | O gerenciador do Auth é a única superfície de pessoas, perfis e permissões; o painel não duplica esse CRUD | invariant | CAP-ase-owner-handoff | Decisão do dono de 04/set; plano §2 |
| RULE-ase-12 | Toda página hospedada e toda tela nova do Auth criada por esta feature usa a identidade `.aioson/context/identity.md`; telas existentes não tocadas ficam como estão | rule | CAP-ase-end-user-kit, CAP-ase-secure-bootstrap | F14 |
| RULE-ase-13 | Handoff, sessão administrativa e páginas hospedadas exigem HTTPS em `auth.dominio.com`; enquanto o domínio está em fallback HTTP, o painel bloqueia "Abrir gerenciador" com o aviso e a ação de tentar o certificado, e o Auth não emite cookie de sessão sem `Secure` | invariant | CAP-ase-services-surface, CAP-ase-owner-handoff, CAP-ase-end-user-kit | Decisão pré-fechada 2 do Play (fallback HTTP com retry até 24h) e cookies `Secure` do Auth em produção |
| RULE-ase-14 | O core nunca eleva privilégio para agir sobre a unit do Auth: `NoNewPrivileges=true` fica em toda unit do Play Online, o caminho de reinício funciona sem `sudo`, sem binário setuid e sem capacidade extra no processo do core, e nenhuma regra sudoers concedida por versões anteriores sobrevive a uma reexecução do instalador | invariant | CAP-ase-service-restart | Decisão do dono de 05/set/2026, superando o mecanismo de F6: sob `NoNewPrivileges` o `sudo` não eleva, e o dono escolheu manter o endurecimento e trocar o mecanismo (unit disparada por socket) |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-ase-01 | O Auth ainda não tem owner | Só setup, saúde e prontidão respondem sem Bearer do dono; qualquer rota administrativa sem Bearer válido devolve "aguardando setup" e a página Serviços mostra esse estado | AC-ase-05, AC-ase-06 |
| BR-ase-02 | O primeiro handoff válido chega antes de qualquer setup local | O owner é criado sem senha local e a sessão administrativa abre | AC-ase-06 |
| BR-ase-15 | Um app é instalado antes do primeiro handoff, com sessão do dono ativa | A criação do vínculo, autenticada pelo Bearer do dono, completa o setup e o vínculo é criado; a página Serviços sai de "aguardando setup" | AC-ase-06, AC-ase-10 |
| BR-ase-16 | `auth.dominio.com` está em fallback HTTP (certificado ainda não emitido) | Serviços mostra o sinal "sem HTTPS" com "tentar agora"; "Abrir gerenciador" fica bloqueado com aviso; vínculos continuam sendo criados; páginas hospedadas respondem com aviso de HTTPS pendente e sem cookie de sessão | AC-ase-30 |
| BR-ase-03 | O token de setup ou o código de handoff é reutilizado ou expirou | O Auth recusa com mensagem que manda voltar ao painel; nenhum owner novo é criado | AC-ase-07, AC-ase-09 |
| BR-ase-04 | A instalação de um app com vínculo obrigatório não consegue criar o vínculo | O passo aparece em erro com a causa; o app não é marcado como pronto sem aviso | AC-ase-11 |
| BR-ase-05 | O manifest declara `requires_auth_embedded` | Nenhum vínculo é criado; o contrato embedded da Phase 6 segue | AC-ase-13, AC-ase-27 |
| BR-ase-06 | Um domínio é vinculado, muda de esquema ou é removido enquanto o Auth está fora | O domínio fica no Caddy; o painel mostra "origem não registrada" com "tentar de novo" | AC-ase-15 |
| BR-ase-07 | O dono aciona reiniciar | Modal de confirmação; cancelar não reinicia; confirmar reinicia e a página mostra o estado em curso até `/ready` | AC-ase-04 |
| BR-ase-08 | SMTP não está configurado | Sem link de reset e sem verificação; recuperação mediada pelo operador; o formulário "esqueci a senha" informa isso sem revelar contas | AC-ase-21, AC-ase-22 |
| BR-ase-09 | SMTP está configurado e o projeto exige verificação | Registro cria conta não verificada e envia o link; login antes de verificar mostra o aviso e permite reenviar | AC-ase-22 |
| BR-ase-10 | O app roda com `AIOSON_PLAY_HOST` | O SDK fica em modo `client`, como hoje no desktop | AC-ase-26 |
| BR-ase-11 | O app roda sem `AIOSON_PLAY_HOST` e com `AIOSON_AUTH_URL` | Modo `service`; nenhuma tabela embedded é criada | AC-ase-24 |
| BR-ase-12 | O app roda sem URL alguma ou com `VITE_AIOSON_AUTH_EMBEDDED=true` | Modo embedded, como a Phase 6 | AC-ase-27 |
| BR-ase-13 | A pessoa entra num segundo app em outro apex com sessão válida no Auth | Redirect devolve tokens sem nova senha; cookies de cada app por host exato | AC-ase-16, AC-ase-17 |
| BR-ase-14 | A pessoa revoga as outras sessões | As demais sessões deixam de autenticar no próximo pedido; a atual continua | AC-ase-20 |
| BR-ase-17 | O caminho de privilégio do core sobre a unit do Auth não está disponível (host provisionado antes desta feature e não reprovisionado, ou o caminho parou) | A página mostra "reinício indisponível — reexecute o instalador" como causa, não acusa a unit, e o estado do serviço continua o que era; nenhum reinício parcial | AC-ase-04 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-ase-01 | CAP-ase-services-surface | `[play-online]` A navegação do painel mostra "Serviços" como entrada própria, marcada como atual quando aberta, em pt-BR e en; a página lista o Auth como serviço de plataforma | teste focado sobre `NAV_ITEMS` e os bundles i18n + smoke pela entrada normal |
| AC-ase-02 | CAP-ase-services-surface | `[play-online]` A página do Auth mostra estado (ativo, parado, erro, aguardando setup), versão lida de `/health`, `auth.dominio.com` com indicação de HTTPS ou HTTP, e o motor do banco lido de `/ready`; enquanto consulta, mostra estado em curso; com o serviço fora, mostra "parado" e não quebra | teste focado com respostas simuladas de `/health` e `/ready` (em curso, ativo, parado) + smoke no `docker/dev-vps` |
| AC-ase-03 | CAP-ase-services-surface | `[play-online]` A página abre pelos três sinais de atenção: serviço ou banco fora, apps com vínculo falhado (contagem que leva ao app) e domínio de auth sem HTTPS; um sinal ausente não ocupa espaço. Cumpre F13 | teste focado sobre a composição dos sinais + smoke com um vínculo falhado provocado |
| AC-ase-04 | CAP-ase-service-restart | `[play-online]` "Reiniciar" abre modal do design system nomeando o serviço e a consequência; cancelar não age; confirmar reinicia de fato a unit do Auth pelo privilégio mínimo que o instalador concede ao core, com `NoNewPrivileges=true` mantido na unit do core, e a página mostra "reiniciando" até `/ready` responder; se o caminho de privilégio não está disponível, a página diz que o reinício está indisponível e pede a reexecução do instalador, sem acusar a unit, e o serviço segue no estado em que estava. Cumpre RULE-ase-04, RULE-ase-05 e RULE-ase-14 | teste focado nos dois caminhos do modal e no estado "reinício indisponível" + smoke no `docker/dev-vps` confirmando pelo painel e conferindo que a unit do Auth reiniciou de verdade (processo principal e instante de ativação mudam), que a unit do core mantém `NoNewPrivileges=true` e que nenhuma regra do Auth permanece em `/etc/sudoers.d/` depois de o instalador rodar |
| AC-ase-05 | CAP-ase-secure-bootstrap | `[aioson-auth]` Numa instalação limpa, sem owner, só `/setup`, `/health` e `/ready` respondem sem Bearer do dono; rotas administrativas sem Bearer válido devolvem "aguardando setup"; nenhuma credencial default funciona. Cumpre RULE-ase-01 | teste de integração sobre `createApp()` + smoke de instalação limpa |
| AC-ase-06 | CAP-ase-secure-bootstrap | `[aioson-auth]` A primeira requisição com Bearer válido do dono, seja o handoff ou a criação de um vínculo, cria o owner sem senha local; o handoff abre sessão administrativa em cookie HttpOnly, Secure e SameSite; duas tentativas simultâneas não criam dois owners. Cumpre RULE-ase-01 | teste de integração com concorrência (handoff e vínculo em paralelo) + smoke pelo painel |
| AC-ase-07 | CAP-ase-secure-bootstrap | `[aioson-auth]` Toda mutação administrativa autenticada por cookie exige token CSRF; sem ele, 403; o Bearer administrativo legado continua aceito por uma versão e é registrado como depreciado | teste de integração das rotas administrativas |
| AC-ase-08 | CAP-ase-owner-handoff | `[play-online]` `[aioson-auth]` Com sessão do dono ativa, "Abrir gerenciador" leva à lista de Apps do Auth sem novo login; sem sessão do dono, o botão não aparece e a rota devolve o login do painel; o painel não oferece nenhuma tela de pessoas, perfis ou permissões. Cumpre RULE-ase-11 | teste focado na action do painel + teste de integração do consumo + smoke pela entrada normal |
| AC-ase-09 | CAP-ase-owner-handoff | `[aioson-auth]` O código de handoff é de uso único, expira em no máximo 120 s e o consumo não devolve o Bearer do aioson.com em corpo, cookie legível ou storage. Cumpre RULE-ase-02 | teste de integração do consumo (reuso, expiração, ausência do Bearer) |
| AC-ase-10 | CAP-ase-app-binding | `[play-online]` Instalar um app pelo Catálogo ou pelo Repositório cria o vínculo com `Authorization` do dono e a origem pública do domínio do app; o `.env` traz `VITE_AIOSON_AUTH_URL` e `VITE_AIOSON_AUTH_BINDING_ID` não vazios; o detalhe do app mostra "vínculo com o Auth: ativo" | teste focado em `install-actions` e no passo de instalação (header enviado, valores não vazios) + smoke no `docker/dev-vps` |
| AC-ase-11 | CAP-ase-app-binding | `[play-online]` Sem sessão do dono, com o Auth fora ou com Bearer recusado, o passo "vínculo com o Auth" termina em erro com a causa e "tentar de novo"; a falha nunca é engolida | teste focado nos três caminhos de falha + smoke com o Auth parado |
| AC-ase-12 | CAP-ase-app-binding | `[play-online]` O Flow Deck instalado do zero no `docker/dev-vps` serve `/config.json` com `authUrl` e `bindingId` não vazios e aceita o login de um operador criado no gerenciador, sem rodar `vps-seed-auth`; reiniciar o VPS e repetir o login funciona | smoke reproduzível no `docker/dev-vps` (walkthrough) |
| AC-ase-13 | CAP-ase-app-binding | `[play-online]` Um app com `requires_auth_embedded` não recebe vínculo e continua com o contrato embedded; `vps-seed-auth` recusa rodar sem DEV ou TEST explícito. Cumpre RULE-ase-06 e RULE-ase-07 | teste focado no passo de instalação + teste do script de seed |
| AC-ase-14 | CAP-ase-origin-sync | `[play-online]` Vincular um segundo domínio a um app com vínculo registra a origem e o redirect no Auth; entrar pelo novo domínio funciona sem edição manual; remover o domínio retira a origem e o login por ele passa a ser recusado. Cumpre RULE-ase-03 | teste focado no ciclo de vida de `AppDomain` chamando o Auth simulado + smoke com dois domínios no `docker/dev-vps` |
| AC-ase-15 | CAP-ase-origin-sync | `[play-online]` Com o Auth fora, a operação de domínio conclui no Caddy e o painel mostra "origem não registrada no Auth" com "tentar de novo"; "Recuperar conexão" em Serviços refaz o backfill de todos os domínios vinculados | teste focado no caminho de falha e no backfill + smoke |
| AC-ase-16 | CAP-ase-sso-multidomain | `[aioson-auth]` Com sessão válida em `auth.dominio.com`, abrir um app em subdomínio e outro em apex distinto no mesmo VPS autentica os dois por redirect sem nova senha | smoke no browser (walkthrough) com dois domínios no `docker/dev-vps` |
| AC-ase-17 | CAP-ase-sso-multidomain | `[aioson-auth]` O cookie de sessão de cada app fica por host exato e não é enviado ao outro app; o `redirect_uri` fora da allowlist do vínculo é recusado. Cumpre RULE-ase-03 | teste de integração de `sso.ts` + inspeção dos cookies no walkthrough |
| AC-ase-18 | CAP-ase-end-user-kit | `[aioson-auth]` Cada projeto tem páginas hospedadas de entrar, registrar (quando a política permite), esqueci a senha, redefinir senha, perfil, troca de senha, 2FA e sessões ativas, alcançáveis por URL própria do projeto, com textos em pt-BR | teste de integração das rotas + smoke no browser (walkthrough) |
| AC-ase-19 | CAP-ase-end-user-kit | `[aioson-auth]` Ativar 2FA exige um código válido antes de ligar e entrega recovery codes exibidos uma vez; um recovery code usado deixa de valer; desativar exige código ou recovery code | teste de integração de `TwoFactorAction` + walkthrough |
| AC-ase-20 | CAP-ase-end-user-kit | `[aioson-auth]` A página de sessões lista as sessões ativas com dispositivo e último uso; "sair das outras" revoga as demais e mantém a atual; a sessão revogada falha no próximo pedido | teste de integração de revogação + walkthrough |
| AC-ase-21 | CAP-ase-end-user-kit | `[aioson-auth]` Login, registro e recuperação respondem em conteúdo e tempo uniformes para e-mail existente e inexistente; tentativas excedidas recebem bloqueio temporário. Cumpre RULE-ase-08 | teste de integração (uniformidade e rate-limit) |
| AC-ase-22 | CAP-ase-email-transport | `[aioson-auth]` Com SMTP configurado no gerenciador, "esqueci a senha" envia link com token de uso único e TTL, e um projeto com verificação exige o link antes do primeiro acesso completo; sem SMTP, o formulário informa que a recuperação é feita pelo operador, e o operador gera no gerenciador um link de redefinição de uso único com TTL para entregar por fora. Cumpre RULE-ase-09 | teste de integração com transporte simulado + smoke no `docker/dev-vps` com o servidor SMTP de teste |
| AC-ase-23 | CAP-ase-email-transport | `[play-online]` O `docker/dev-vps` sobe um servidor SMTP de teste com caixa de entrada visível e o Auth da simulação já sai configurado para ele; um reset na simulação aparece nessa caixa | smoke no `docker/dev-vps` |
| AC-ase-24 | CAP-ase-sdk-service-mode | `[aioson-auth]` Um app Next de exemplo, sem `AIOSON_PLAY_HOST` e com `AIOSON_AUTH_URL` e binding, protege uma rota pelo serviço e nega uma permissão ausente; nenhuma tabela `aioson_auth_*` é criada no banco do app. Cumpre RULE-ase-10 | teste do SDK (`C:/dev/services/aioson-auth/sdk/`) para a resolução de modo + exemplo executável em `examples/nextjs` |
| AC-ase-25 | CAP-ase-sdk-service-mode | `[aioson-auth]` O middleware Express em modo `service` aceita `AIOSON_AUTH_URL` e os aliases `VITE_`, e `requireAuth` responde 401 com o serviço fora em vez de cair em embedded | teste do SDK para Express |
| AC-ase-26 | CAP-ase-compat-preserved | `[aioson-auth]` A suíte existente do SDK e do serviço continua verde; com `AIOSON_PLAY_HOST` o modo é `client` e o login de shell (`C:/dev/services/aioson-auth/src/routes/shell-login.ts`) responde igual; nenhum payload de JWT muda de forma | suíte existente (`npm test` no serviço e em `C:/dev/services/aioson-auth/sdk/`) + teste focado da resolução `client` |
| AC-ase-27 | CAP-ase-compat-preserved | `[play-online]` Um app com `requires_auth_embedded` instala e autentica como na Phase 6 (bootstrap, cookies por host exato, reset out-of-band) sem mudança de comportamento | suíte existente `apps/core/tests` do passo embedded + smoke |
| AC-ase-28 | CAP-ase-secure-bootstrap | `[aioson-auth]` As telas de setup e de handoff, e as páginas hospedadas novas, usam os tokens da identidade do projeto e funcionam com movimento reduzido e por teclado, com foco visível; telas do gerenciador não tocadas ficam como estão. Cumpre RULE-ase-12 | smoke visual das telas novas + inspeção de foco e movimento reduzido |
| AC-ase-29 | CAP-ase-services-surface | `[play-online]` Quem não tem sessão válida não alcança Serviços: a rota devolve o login, como as demais rotas do grupo autenticado | teste focado no gate de sessão |
| AC-ase-30 | CAP-ase-services-surface, CAP-ase-owner-handoff | `[play-online]` `[aioson-auth]` Com `auth.dominio.com` em fallback HTTP, Serviços mostra o sinal "sem HTTPS" com "tentar agora" (que aciona a nova tentativa de certificado já existente), "Abrir gerenciador" fica desabilitado com o aviso, a criação de vínculos continua funcionando, e o Auth não emite cookie de sessão administrativa nem de página hospedada sem `Secure`. Cumpre RULE-ase-13 | teste focado no estado sem HTTPS da página + teste de integração do Auth sob HTTP + smoke no `docker/dev-vps` antes do certificado |

## Prototype contract

- status: none
- prototype: none
- manifest: none
- identity: .aioson/context/identity.md

O dono dispensou o protótipo em 04/set/2026 ("Não precisa fazer o protótipo,
siga direto para o product"), registrado como F12 aceita e como
`prototype: not_applicable` no briefing. O baseline visual desta feature é o
painel v1 em produção: a entrada Serviços e a página do Auth nascem dos
padrões existentes de `apps/panel` (navegação, cards, modal do design
system) e o QA prova no painel real.

Excluded historical references:

- `.aioson/briefings/painel-peles/prototype.html` → owner `painel-peles`,
  status approved; é o protótipo das peles do painel e não governa esta
  feature.
- `.aioson/explorations/play-online-skins/` → exploração não canônica da
  feature `painel-peles`; não é protótipo.

## Visual identity

- identity: `.aioson/context/identity.md` (`identity_status: project`)

O registro do projeto (Design-DNA Tinta & Ouro, tema tinta, registro material)
constrange o que esta feature cria: a entrada e a página Serviços no painel,
que já roda sobre o contrato de slots de `painel-peles`, e as telas novas do
Auth (setup, handoff, páginas hospedadas do usuário final), que passam a
consumir os mesmos tokens. Não há protótipo, então a composição fica com o
design engine e com os padrões existentes do painel; a identidade define
paleta, tipografia, profundidade e movimento, nunca a composição. As telas do
gerenciador do Auth que esta feature não toca ficam fora, por decisão F14, e
são o objeto da feature `auth-gerenciador-renovado`.

## Success metrics

- Instalar o Flow Deck do zero no `docker/dev-vps` e entrar com um operador
  criado no gerenciador, sem `vps-seed-auth`: 0 passos manuais fora do painel
  e do gerenciador.
- Uma instalação limpa não aceita nenhuma credencial administrativa antes do
  primeiro handoff: 0 rotas administrativas abertas.
- Um segundo domínio vinculado em Domínios autentica sem edição manual:
  0 edições em `.env` ou no banco do Auth.
- Um app Next de exemplo autentica pelo serviço sem criar tabelas embedded:
  0 tabelas `aioson_auth_*` no banco do app.
- Suítes existentes do serviço, do SDK e do core seguem verdes depois das
  duas fatias.

## Open questions

| Questão | Dono | Bloqueante |
|---|---|---|
| O "Mailtrap" citado pelo dono é um serviço em nuvem; o equivalente em container para o `docker/dev-vps` é um servidor SMTP de teste com caixa visível (Mailpit ou similar). Confirmar que o dono aceita o equivalente | dono | não |
| Forma exata do privilégio mínimo sob o endurecimento — o dono escolheu a unit disparada por socket (05/set/2026): unit e socket, o que o core aciona, e como o instalador reaplica em instalações existentes que já receberam a regra sudoers | @planner | não |
| Onde vive o servidor SMTP de teste no compose e como o Auth da simulação recebe a configuração | @planner | não |
| Um sinal explícito no manifest v2 para o app declarar que usa o serviço (em vez de RULE-ase-06) exige PR no `aioson-com`; fica para a fatia standalone | @product, fatia seguinte | não |

Nenhuma questão de produto ficou aberta. As catorze decisões dos dois rounds
de refinamento estão aplicadas e são autoridade vinculante.

Revisão Sheldon (04/set/2026), reparos em lugar: o SSO passou a ser `extend`
porque `sso-redirect.ts` só valida contra `ALLOWED_ORIGINS` do ambiente
(CAP-ase-origin-sync e CAP-ase-sso-multidomain); a versão do serviço vem de
`/health`; o setup play-managed completa com a primeira requisição por Bearer
válido do dono, handoff ou vínculo (RULE-ase-01, BR-ase-15); o fallback HTTP
de `auth.dominio.com` ganhou regra, ramo e critério (RULE-ase-13, BR-ase-16,
AC-ase-30); a página do serviço declara o estado em curso; a recuperação sem
SMTP nomeia o link gerado pelo operador; as páginas hospedadas declaram o
idioma.

Emenda do dono (05/set/2026), depois do FAIL do QA em AC-ase-04: a regra
sudoers de F6 é inalcançável porque toda unit do Play Online roda sob
`NoNewPrivileges=true`, e o `sudo` não eleva sob essa flag. O dono decidiu
manter o endurecimento e trocar o mecanismo por uma unit disparada por
socket. A emenda toca só o mecanismo: CAP-ase-service-restart, a linha de
fit, AC-ase-04 e a questão aberta passam a linguagem neutra de mecanismo, e
RULE-ase-14 fixa o endurecimento como invariante. RULE-ase-05 (escopo do
privilégio: só reiniciar e status), BR-ase-07 e o comportamento que o
operador vê ficam iguais. O arquivo selado do refinamento fica intocado — F6
continua `accepted` como história; o mecanismo que ela nomeia é superado por
esta emenda, com o motivo registrado aqui.

Revisão Sheldon (05/set/2026), sobre a emenda: RULE-ase-14 reescrita para o
que se mede (`NoNewPrivileges=true` em toda unit, reinício sem `sudo`, setuid
ou capacidade extra, regra sudoers antiga não sobrevive ao instalador);
BR-ase-17 e a causa "reinício indisponível" em AC-ase-04 fecham o ramo que o
QA encontrou sem nome (o painel acusava a unit por uma falha de privilégio);
o rastro de F6 nomeia a opção selecionada que foi superada. Nenhuma outra
seção muda.
