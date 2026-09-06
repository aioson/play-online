---
slug: auth-servico-embarcado
created_at: 2026-09-04
updated_at: 2026-09-04
prototype: not_applicable
source_plans: ["plans/auth-online-subdomain.md", "conversational"]
---

# Briefing — AIOSON Auth como serviço embarcado do Play Online

## Context

O `aioson-auth` (repo `C:/dev/services/aioson-auth`) é o serviço central de autenticação do ecossistema AIOSON Play. No desktop ele roda como Play Service (porta fixa 3091, `service.json`), e o app `flow-deck` já autentica por ele com sucesso. O dono quer o mesmo serviço rodando **dentro do Play Online**, publicado em `auth.dominio.com`, como autenticador padrão de todos os apps instalados no VPS e de todos os domínios e subdomínios cadastrados no painel, com um kit de usuário final comparável ao que o Laravel Jetstream oferecia para o Laravel.

**Por que agora.** Na sessão de 04/set/2026 o dono observou que "ainda não tem uma parte de serviços no painel para ativar o sistema de auth ou um local específico para isso", apesar de já ter havido tentativa de arrumar. A evidência confirma as duas metades:

- **A tentativa existe e é detalhada.** `plans/auth-online-subdomain.md` (revisado em 03/set/2026, supersede a versão de 08/jul) descreve o Auth standalone em sete fases, com decisão de produto, personas, contrato funcional, segurança obrigatória e delta por repositório. O briefing aprovado `play-online-refoundation` (01/set) registrou o tema como "Theme 5 — Auth multi-máquina como camada transversal" e deixou a Open Question 6 aberta: "entra como camada base ou segue plano deferido?". O plano de implementação da refundação empurrou a capacidade `CAP-refound-auth-online` para "fase própria com PRD próprio". **Este briefing responde essa pergunta com sim.**
- **A infraestrutura está mais pronta do que a superfície.** O `scripts/install.sh` (seção "Phase 8 — built-in auth service") clona e builda o Auth em `/opt/aioson/auth-service`, cria o banco `aioson_auth` no mesmo MariaDB ou PostgreSQL do painel, gera `.env` com `JWT_SECRET`, `MASTER_KEY` e `AUTH_DATABASE_PROVIDER`, instala a unit systemd `aioson-auth.service`, publica a rota `auth.PLAY_DOMAIN` no Caddy pela admin API e grava `AIOSON_AUTH_URL` no `.env` do painel. O `apps/core/src/lifecycle/install.ts` injeta `VITE_AIOSON_AUTH_URL` e `VITE_AIOSON_AUTH_BINDING_ID` no app instalado. A simulação `simulacao-vps-flow-deck` (concluída em 02/set) chegou à tela de login do Auth em `https://auth.127-0-0-1.sslip.io` com o banco provisionado em MySQL.

**O que falta é a camada de produto**: o Auth não é modelado no Prisma do painel, não aparece na navegação (cinco rotas: `/apps`, `/install`, `/repository`, `/domains`, `/settings`), não passa pelo PM2 nem pelo alocador de portas, e o vínculo app ↔ Auth criado na instalação falha silenciosamente (a chamada de binding sai sem `Authorization`, o 401 morre num `catch`, e a simulação precisou do `vps-seed-auth`).

**Decisões do dono nesta sessão (04/set/2026):** (1) fatia Play-managed primeiro, invertendo a ordem standalone-first do plano; (2) o banco do Auth usa no v1 o motor que o VPS já tem, MariaDB, MySQL ou PostgreSQL; escolha explícita no painel com banco gerenciado em container fica como evolução; (3) o painel ativa, mostra saúde e abre o gerenciador do Auth; pessoas, perfis e permissões continuam no gerenciador do próprio Auth, como o plano já decidia.

Repos envolvidos: `aioson-play-online` (este), `aioson-auth` (serviço + SDK) e, por compatibilidade, `aioson-play` (desktop) que consome o mesmo binding e SDK.

**Vocabulário de sequenciamento (refinamento round 1, F11):** "fatia" é a unidade de entrega que o @product define no PRD; "Fase N" refere-se apenas à numeração do plano-fonte SRC-01 e aparece sempre como "plano §11 Fase N"; "Opção" refere-se apenas a `solution-options.md`.

## Problem

**JTBD do dono do negócio (dev/agência que publica apps no VPS do cliente):**

> Quando publico um app no Play Online que precisa de login de operadores ou usuários finais, quero que a instalação já entregue um autenticador pronto em `auth.dominio.com`, com contas, perfis, 2FA e recuperação funcionando para todos os domínios do VPS, para que eu não reimplemente autenticação em cada app Node/Next nem administre o serviço por SSH.

**JTBD do cliente final (opera o painel):**

> Quando abro o painel do meu VPS, quero ver o serviço de autenticação como parte do produto, com um lugar para ativar, ver saúde e abrir o gerenciador de pessoas, para que eu consiga cadastrar quem entra nos meus apps sem conhecer o Auth por dentro.

**O que não funciona hoje (concreto, verificado):**

- O Auth é instalado por shell script e gerido por systemd, invisível ao painel. Não há como saber se está no ar, qual versão roda, ou reiniciá-lo sem SSH.
- Instalar um app que exige Auth não cria o binding em produção. O `install-actions.ts` chama `POST /api/auth/admin/bindings` sem Bearer, a rota exige `validateOwnerBearer`, e o erro é engolido. A tela de login do app aparece sem operador que a aceite.
- O gerenciador do Auth aceita login administrativo local, mas as páginas novas de Apps e Pessoas exigem contexto de owner vindo do Play (`ownerFetch`), que o painel online nunca envia. Não há handoff.
- O bootstrap usa credencial administrativa conhecida em dev e token admin em `localStorage`. Numa VPS pública isso é tomada de instalação.
- A jornada do usuário final é incompleta: não há envio de e-mail (as configurações SMTP existem, a entrega é um `console.info`), não há verificação de e-mail, não há telas hospedadas de perfil, troca de senha, sessões ativas ou exclusão de conta. Auditoria administrativa e API tokens pessoais não existem.
- A escolha do banco é do instalador, não do usuário, embora o serviço suporte SQLite, MySQL e PostgreSQL com schema por fragmento e migrations espelhadas.

**Custo de não fazer.** Cada app publicado com login paga o seed manual ou reimplementa auth com o modo embedded (Phase 6, `qa_approved`), que isola contas por app e nega exatamente o que o dono quer: uma identidade por VPS valendo para todos os domínios.

## Proposed solution

Elevar o `aioson-auth` de "dependência do instalador" a **serviço de plataforma de primeira classe do Play Online**, com quatro compromissos:

1. **Superfície "Serviços" no painel.** Um lugar para ver o Auth como serviço embarcado: estado (ativo, parado, erro), versão, domínio público `auth.dominio.com`, saúde (`/health` e `/ready`), banco em uso, ações de ativar, reiniciar, recuperar conexão e **abrir o gerenciador** já autenticado por handoff de curta duração. **Forma decidida (round 1, F1): sexta entrada de navegação "Serviços"**, rota própria listando serviços de plataforma, com o Auth como primeiro item e detalhe de estado, versão, domínio, banco, saúde e ações. A página abre pelos três sinais de atenção (F13): serviço fora ou banco indisponível, apps com vínculo falhado (contagem com link para o app) e domínio `auth.dominio.com` sem HTTPS. Reiniciar e recuperar conexão usam a unit systemd existente por uma regra sudoers restrita (F6): o instalador concede NOPASSWD apenas para `systemctl restart|status aioson-auth`, e instalações existentes re-rodam o instalador. Sem protótipo por decisão do dono (F12): o baseline visual é o painel v1 em produção e a UX nasce dos padrões existentes do painel.
2. **Vínculo automático app ↔ Auth.** Instalar um app que declara Auth (manifest v2 `requires_auth_embedded` ou canal Repositório) cria binding e origem pública no Auth com o Bearer do dono resolvido no servidor (`owner-bearer.ts`), falha visível quando o app exige Auth, `.env` sem valores vazios, e nenhuma dependência de `vps-seed-auth` fora de DEV/TEST. A origem pública acompanha o ciclo de vida do domínio (F5): ao vincular, trocar o esquema ou remover um domínio de app em Domínios, o core atualiza a allowlist de origens e de redirect do binding no Auth, com falha visível quando o Auth não responde; domínios vinculados antes desta feature recebem um backfill único.
3. **Bootstrap e administração seguros.** Setup de uso único por token (hash, TTL, transação de owner único), sessão administrativa HttpOnly + Secure + SameSite com CSRF, e um `ManagementPrincipal` único que aceita admin local, handoff do Play e token de serviço com escopos. Esse contrato é o mesmo do plano (§8.1 e §10) e é pré-requisito de qualquer ordem de entrega. O handoff é contrato novo no Auth (F7), não reuso: o painel, com sessão do dono ativa, emite um token assinado de uso único com TTL curto (60 s) e redireciona para uma rota do Auth que o troca por sessão administrativa HttpOnly, vinculando o principal `aioson_owner` ao `ManagementPrincipal`. Em modo play-managed o primeiro handoff válido do dono completa o setup sem senha local (F8); o instalador nunca grava credencial default, o seed só existe com DEV/TEST explícito e, até o primeiro handoff, o Auth responde apenas em `/setup`, `/health` e `/ready`.
4. **Kit completo para o usuário final, medido pela lista Fortify/Jetstream de 2026.** **Recorte do v1 (round 1, F3): o núcleo**: login, registro por política do projeto, esqueci/redefinir senha, 2FA TOTP com recovery codes, perfil e troca de senha, sessões ativas com revogação. **E-mail (F2): SMTP opcional**, configurado no gerenciador do Auth; sem SMTP a recuperação é mediada pelo operador como na decisão 14, com SMTP entram reset por link e verificação de e-mail por projeto. No ambiente Docker de simulação (`docker/dev-vps`) um Mailtrap local serve como transporte de teste (nota do dono no round 1). Ficam fora do v1: API tokens pessoais, exclusão de conta pelo próprio usuário, teams, passkeys e login social. O SDK `@aioson/auth-sdk` (core, react, express, next, embedded) é o caminho de integração para Node/Next, com snippets gerados pelo próprio Auth ao cadastrar um projeto. O SDK ganha um modo `service` (F4): hoje `sdk/src/core/mode.ts` resolve apenas `client` (com `AIOSON_PLAY_HOST`) ou `standalone` (motor embedded), e um app Next no VPS cairia em embedded mesmo apontando para `auth.dominio.com`. O modo `service` é resolvido por `AIOSON_AUTH_URL` (e aliases `VITE_`) quando `AIOSON_PLAY_HOST` está ausente; o adapter Next e o middleware Express usam introspecção remota contra esse URL; embedded só com `VITE_AIOSON_AUTH_EMBEDDED=true` ou sem URL. Prova: app Next de exemplo no VPS protege rota pelo serviço sem criar tabelas locais.

**Princípios herdados do plano e mantidos:** mesmo binário do desktop, contrato do app inalterado (envs `VITE_AIOSON_AUTH_URL` e `VITE_AIOSON_AUTH_BINDING_ID` continuam válidas); o gerenciador pertence ao Auth e o Play não duplica CRUD de pessoas; bindingId é público, credenciais administrativas são separadas e escopadas.

**Como o SSO cobre "todos os domínios e subdomínios".** O Auth já implementa `/sso/authorize` com cookie de sessão próprio em `auth.dominio.com` e entrega de tokens ao app por fragmento de URL, validando `redirect_uri` contra a allowlist do binding. Isso funciona entre subdomínios **e entre apex distintos** (`loja.com` e `atendimento.com.br` no mesmo VPS), sem cookie compartilhado. A decisão pré-fechada 13 do Play Online (cookie `Domain=host exato`, sem ponto) continua válida e é compatível: cada app guarda a sua sessão, o Auth guarda a dele.

**Ordem de entrega decidida pelo dono:** a fatia Play-managed vem primeiro (compromissos 1, 2 e 3 sobre a infra existente, com o Flow Deck como sujeito de prova), depois a paridade de kit (4) e o SDK público. O modo standalone continua sendo resultado esperado do produto, mas a prova inicial acontece dentro do Play Online. O PRD é único, neste repositório, com delta por repositório e `target_repo` nos critérios de aceite, como a Phase 6 `sdk-embedded-auth` (F10).

**Renovação do gerenciador do Auth (decisão do dono, 04/set/2026, F14):** esta feature aplica o sistema visual novo (Design-DNA Tinta & Ouro, `.aioson/context/identity.md`) apenas aos ecrãs que cria ou toca no Auth (Setup, cadastro de projeto, handoff, páginas hospedadas do usuário final). A renovação do restante do gerenciador (Apps, Pessoas, RBAC legado, Configurações, navegação) é feature própria, `auth-gerenciador-renovado`, rodada no AIOSON do repo `aioson-auth` com a identidade exportada para lá e protótipo próprio.

Três formas materialmente distintas foram exploradas em `solution-options.md`; a recomendada é a **Opção A — Serviço gerido pelo painel com handoff**.

## Themes

### Theme 1 — Serviço embarcado gerido pelo painel
Modelar o Auth como serviço de plataforma no painel: estado, versão, domínio, banco, saúde, ações. Runtime decidido (F6): o Auth continua como unit systemd; reiniciar e status pelo painel passam por regra sudoers restrita instalada pelo instalador. Forma decidida (F1): sexta entrada de navegação "Serviços". Cobre PROM-01, PROM-04, PROM-05.

### Theme 2 — Vínculo automático app ↔ Auth
Binding e origem pública criados na instalação com Bearer do dono, falha visível, `.env` correto, seed apenas em DEV/TEST. Flow Deck como prova. Cobre PROM-02, PROM-07.

### Theme 3 — Bootstrap, sessão administrativa e handoff seguros
Setup token de uso único, owner único, sessão HttpOnly + CSRF, `ManagementPrincipal` com admin local, handoff do Play e token de serviço. Cobre PROM-11 e a exigência "precisa ser seguro" herdada da refundação (PROM-12 daquele briefing). O handoff é contrato novo no Auth (token assinado de uso único, TTL 60 s, troca por sessão HttpOnly; F7); em play-managed o primeiro handoff do dono completa o setup e o instalador nunca grava credencial default (F8).

### Theme 4 — Kit completo para o usuário final (paridade Fortify/Jetstream 2026)
Telas hospedadas por projeto: login, registro por política, recuperação, 2FA com recovery codes, perfil, troca de senha, sessões ativas, verificação de e-mail condicionada a transporte. Branding limitado por projeto. Recorte v1: o núcleo (F3); SMTP opcional com Mailtrap no Docker de simulação (F2). Cobre PROM-02, PROM-08.

### Theme 5 — SDK e onboarding Node/Next
Estabilizar e publicar `@aioson/auth-sdk`, snippets gerados pelo Auth no cadastro do projeto, exemplos executáveis Next e Express. Inclui o modo `service` do SDK resolvido por `AIOSON_AUTH_URL` (F4). Cobre PROM-08, PROM-12, PROM-14.

### Theme 6 — Banco, operação e recuperação
Provider por instalação (v1: motor do VPS), diagnóstico de banco já existente no serviço, backup/restore/upgrade, rotação de chaves. Cobre PROM-06, PROM-15.

### Theme 7 — SSO multi-domínio e compatibilidade desktop
Provar o fluxo redirect entre apex distintos no browser, manter o mesmo binding e SDK funcionando no `aioson-play` desktop e no modo embedded já aprovado. Inclui a sincronização de origens do binding com o ciclo de vida dos domínios (F5). Cobre PROM-03, PROM-09.

## Risks

1. **[Safety] Tomada de instalação no primeiro acesso.** Hoje existe credencial administrativa default em dev e token admin em `localStorage`. Publicar `auth.dominio.com` sem o bootstrap por setup token expõe o VPS inteiro. Mitigação: Theme 3 é pré-requisito da fatia 1, não fase posterior.
2. **[Feasibility] Dois runtimes para o mesmo serviço.** O Auth roda por systemd via script; apps rodam por PM2 com porta alocada. Gerir o Auth pelo painel exige escolher um dos dois e migrar instalações existentes sem derrubar sessões. Owner: @architect (Open Question 6).
3. **[Value] "Completo" sem recorte vira o Jetstream inteiro.** A lista Fortify/Jetstream inclui API tokens, teams, exclusão de conta, passkeys, social. Sem recorte explícito o v1 não fecha. Mitigação: Open Question 8 obriga @product a marcar cada item como v1, depois ou fora.
4. **[Feasibility] Dependência de e-mail.** Verificação de e-mail e reset por link exigem transporte SMTP que hoje é stub. A decisão pré-fechada 14 (recovery sem SMTP, out-of-band) resolve o embedded, não o serviço. Open Question 4.
5. **[Viability] Coordenação entre três repositórios.** Serviço e SDK vivem em `aioson-auth`; painel e instalador aqui; desktop consome o mesmo contrato. Um PRD por repo ou um PRD com delta por repo, como o plano §12 já faz, precisa ser decidido pelo @product.
6. **[Usability] Referência enganosa.** O Jetstream foi superado pelos Starter Kits sobre Fortify; comparar com "o Jetstream de hoje" é comparar com um pacote em manutenção. A lista de paridade correta está em `researchs/jetstream-auth-kit-2026/summary.md`.
7. **[Feasibility] Regressão no desktop e no embedded.** O mesmo binário e SDK servem o `aioson-play` (federação master-como-servidor) e o modo embedded `qa_approved`. Mudanças no `ManagementPrincipal` e nas rotas de bindings precisam manter `validateOwnerBearer` como provider, não removê-lo (plano §14).
8. **[Usability] Expectativa de cookie único.** O dono descreve "autenticar todos os domínios"; o mecanismo é redirect SSO, não cookie compartilhado. Se o protótipo e a documentação não mostrarem o redirect, o comportamento vai parecer bug. Open Question 11.
9. **Custo de não fazer.** Cada app com login paga seed manual por SSH, e a promessa "instalar e funcionar" do cenário cliente-VPS (PROM-10 e PROM-11 da refundação) fica quebrada exatamente no primeiro app que exige login.

## Identified gaps

- **Superfície no painel** — Current: nenhuma; Auth invisível, cinco rotas de navegação. Desired: serviço visível com estado, saúde, domínio, banco e ações. Delta: superfície nova de verdade como sexta entrada de navegação "Serviços" (F1), sem protótipo por decisão do dono (F12), abrindo pelos três sinais de atenção: serviço fora ou banco indisponível, apps com vínculo falhado, domínio de auth sem HTTPS (F13).
- **Modelo do serviço no runtime** — Current: systemd + shell, fora de Prisma, PM2 e alocador de portas. Desired: serviço conhecido pelo core com ciclo de vida observável. Delta: manter systemd e conceder regra sudoers restrita ao core para `systemctl restart|status aioson-auth` (F6).
- **Binding na instalação** — Current: chamada sem Bearer, 401 engolido, seed manual. Desired: binding e origem criados com Bearer do dono, falha visível. Delta: `install-actions.ts`, `owner-bearer.ts`, `install.ts`; teste negativo obrigatório (Open Question 7).
- **Handoff painel → gerenciador** — Current: inexistente; páginas Apps e Pessoas exigem `ownerFetch` que só o desktop envia. Desired: abrir o gerenciador já autenticado a partir do painel. Delta: helper server-side no painel + rota nova de troca de handoff e `ManagementPrincipal` no Auth (F7; criação, não reuso).
- **Modo `service` do SDK** — Current: `sdk/src/core/mode.ts` só distingue `client` e `standalone` (embedded). Desired: modo `service` por `AIOSON_AUTH_URL`. Delta: SDK core, adapter Next e middleware Express (F4).
- **Origens do binding × domínios** — Current: gravadas só na instalação, comparação exata. Desired: sincronizadas ao vincular, trocar esquema ou remover domínio. Delta: core (routers de domínio e Caddy) chamando o Auth, com backfill único (F5).
- **Bootstrap seguro** — Current: credencial default em dev, token admin em `localStorage`. Desired: `/setup` por token de uso único, sessão HttpOnly + CSRF. Delta: plano §8.1 e §11 Fase 1.
- **Kit do usuário final** — Current: login, registro, refresh, logout, 2FA, rate-limit, RBAC, reset com token sem entrega. Desired: lista de paridade da pesquisa. Delta: e-mail, verificação, perfil, sessões ativas, recovery codes a confirmar, exclusão de conta (recorte em Open Question 8).
- **Escolha do banco** — Current: instalador escolhe o motor do VPS; serviço suporta três providers. Desired v1: igual, mas visível no painel; evolução: escolha explícita com banco gerenciado em container. Delta: exibição no v1; provisioner `database-services` já existe para a evolução.
- **SDK** — Current: `@aioson/auth-sdk` 0.2.0 consumido por file path; modo `client`/`standalone`; sem `init`, sem exemplos publicados. Desired: pacote publicado com semver, `npx init`, exemplos Next e Express. Delta: plano Fase 5.
- **Auditoria administrativa** — Current: nenhuma tabela; logs estruturados pontuais. Desired: trilha de mutações administrativas sem segredo. Delta: modelo novo no Auth.
- **Portal do cliente** — Current: `apps/portal` lê cookie `aioson_sso_token` sem verificar assinatura, sem referência ao Auth. Desired: fora do v1; decidir na fatia seguinte (F9).

## Sources

Artefatos consultados nesta sessão (leitura integral, salvo indicado):

- `plans/auth-online-subdomain.md` — plano de sete fases do Auth standalone (fonte principal, SRC-01)
- `.aioson/briefings/play-online-refoundation/briefings.md` — leitura dirigida: Theme 5, PROM-06/07, Open Question 6, Risks 7–8
- `.aioson/context/implementation-plan-play-online-refoundation.md` — leitura dirigida: deferimento de `CAP-refound-auth-online`, padrão `owner-bearer.ts`, fase de segurança do painel
- `.aioson/plans/aioson-play-online/plan-sdk-embedded-auth.md` — Phase 6 `qa_approved` (modo embedded, cookies por host exato)
- `.aioson/plans/aioson-play-online/manifest.md` — decisões pré-fechadas 13 e 14
- `.aioson/context/architecture-auth-hierarchy.md` — seções 1–3, 6, 10–11 (hierarquia aioson.com → Play → apps; Auth built-in)
- `.aioson/context/simple-plans/simulacao-vps-flow-deck.md` — simulação concluída em 02/set com os sete consertos e o finding do binding
- `.aioson/docs/integrations/play-service-protocol.md` — conceito de Play Service no desktop (`service.json`, porta fixa)
- `.aioson/docs/integrations/auth-integration-gaps.md` — TL;DR e slices entregues (permissions no JWT, CORS, SDK)
- `.aioson/docs/integrations/federation-model.md` — master-como-servidor no desktop
- `scripts/install.sh` — seção do Auth (clone, banco, `.env`, systemd, rota Caddy, backfill)
- `docker/dev-vps/seed-auth.sh` — cabeçalho explicando por que o seed existe
- Código do `aioson-play-online` (survey delegado, somente leitura): `packages/shared/src/manifest/schema-v2.ts`, `apps/core/src/lifecycle/install.ts`, `apps/panel/lib/install-actions.ts`, `apps/panel/lib/nav-items.ts`, `apps/core/prisma/schema.prisma`, `apps/core/src/caddy/`, `apps/core/src/pm2-wrapper/ecosystem-builder.ts`, `apps/core/src/database-services/provisioner.ts`, `apps/panel/lib/owner-bearer.ts`, `apps/portal/lib/sso-session.ts`
- Código do `aioson-auth` (survey delegado, somente leitura; nenhum `.env` ou banco aberto): `src/server.ts`, `src/app.ts`, `service.json`, `prisma/schema.template.prisma`, `prisma/fragments/`, `scripts/build-prisma-schema.ts`, `src/services/database-provider-registry.ts`, `src/routes/{auth,sso,rbac,bindings}.ts`, `src/actions/{AuthAction,TwoFactorAction,TokenRevocationAction,AppManagementAction,GlobalSettingsAction}.ts`, `src/middleware/auth-rate-limit.ts`, `src/lib/{app-origin,sso-redirect,jwt-secret}.ts`, `sdk/package.json`, `sdk/src/core/mode.ts`, `test/*.test.mjs`

Pesquisa web (04/set/2026, 2 buscas + 3 páginas consultadas), persistida em `researchs/jetstream-auth-kit-2026/summary.md`: `laravel.com/docs/12.x/starter-kits` (oficial), `jetstream.laravel.com/introduction.html`, `jetstream.laravel.com/concept-overview.html`, `workos.com/blog/laravel-authentication-guide-2026`.

### Source Inventory

O arquivo solto sob `plans/` não recebe `fingerprint` de `briefing:sources` (só packs de diretório recebem); o SHA-256 abaixo foi calculado com `sha256sum` sobre o arquivo no disco em 04/set/2026. O briefing `play-online-refoundation` registrou a versão anterior do mesmo arquivo com `sha256:8f121f4a…`; a revisão de 03/set mudou o conteúdo.

| SRC | Path | Type | Role | Fingerprint | Purpose | Usage |
|---|---|---|---|---|---|---|
| SRC-01 | plans/auth-online-subdomain.md | documentation | primary plan | sha256:7ffdf885fe16b78e07dc2b644004599aa44365d92f3f4e065d702f8bb9a72e61 | plano de sete fases do Auth standalone e play-managed; alimenta Themes 1–7 e PROM-09..PROM-15 | consulted |
| SRC-02 | researchs/jetstream-auth-kit-2026/summary.md | research | reference baseline | sha256:bdaf5d143b7406f1dfd5f108ccbe055f649f43f1c10c77d31e5f8570efda49f1 | estado do Jetstream em 2026 e lista de paridade Fortify/Starter Kits; alimenta Theme 4 e PROM-08 | consulted |

### Source Promise Map

| PROM | Resumo | Source | Locator | Intent | State |
|---|---|---|---|---|---|
| PROM-01 | O Auth roda como serviço dentro do Play Online, publicado em `auth.dominio.com` configurado pelo painel | conversa direta (dono, 04/set/2026) | mensagem de ativação, "servindo como serviço como um sub-domínio" | serviço de plataforma, não app do catálogo; Theme 1 | required |
| PROM-02 | O Auth é o autenticador dos apps instalados, com usuários padrão do site, "completo" como o Jetstream para o Laravel | conversa direta (dono, 04/set/2026) | mensagem de ativação, "equivalente como seria o jetstream" | kit de usuário final por projeto; Themes 2 e 4 | required |
| PROM-03 | Autentica todos os domínios e subdomínios dos domínios cadastrados no Play Online | conversa direta (dono, 04/set/2026) | mensagem de ativação, "autenticar todos os domínios e sub-domínios" | SSO por redirect entre subdomínios e apex distintos; Theme 7 | required |
| PROM-04 | O painel ganha um local específico (seção de serviços) para ativar e gerir o sistema de auth | conversa direta (dono, 04/set/2026) | mensagem de ativação, "parte de serviços no painel para ativar" | superfície Serviços: ativar, saúde, abrir gerenciador; Theme 1 | required |
| PROM-05 | O Play Online já vem embarcado com a opção implementada e funcional | conversa direta (dono, 04/set/2026) | mensagem de ativação, "já iria vir embarcado" | instalação do painel entrega o Auth pronto; reaproveita `install.sh`; Theme 1 | required |
| PROM-06 | O Auth usa MariaDB, MySQL ou PostgreSQL conforme a preferência do usuário | conversa direta (dono, 04/set/2026) + decisão de 04/set | mensagem de ativação, "banco de dados que poderia ser mariadb ou mysql ou postgre"; resposta "esse está ótimo" ao default (a) | v1: motor que o VPS já tem, visível no painel; escolha explícita com banco gerenciado é evolução; Theme 6 | required |
| PROM-07 | O Flow Deck, que já usa o Auth no desktop, é o sujeito de prova no Play Online | conversa direta (dono, 04/set/2026) | mensagem de ativação, "app flow-deck que usa o aioson-auth" | walkthrough instalar → binding → login sem seed; Theme 2 | required |
| PROM-08 | Reanalisar o Auth contra o Jetstream de hoje, com foco em ser completo e fácil para Node/Next | conversa direta (dono, 04/set/2026) + SRC-02 | mensagem de ativação, "reanalisar ele com base como é o jetstream hoje"; SRC-02 tabela de paridade | lista de paridade Fortify/Starter Kits como baseline de gap; Themes 4 e 5 | required |
| PROM-09 | Mesmo binário do desktop; contrato do app (envs `VITE_AIOSON_AUTH_*`) não muda | SRC-01 | `## 1. Resultado pretendido` e `## 4. Modos de operação` | compatibilidade desktop ↔ online; Theme 7 | required |
| PROM-10 | O gerenciador pertence ao Auth; o Play instala, registra apps, entrega binding, abre por handoff e mostra saúde | SRC-01 + decisão de 04/set | `## 2. Decisão de produto`; resposta "esse está ótimo" ao default (3) | painel sem CRUD de pessoas; Themes 1 e 3 | required |
| PROM-11 | Primeiro acesso por setup token de uso único, sem credencial default; sessão administrativa HttpOnly | SRC-01 | `### 8.1 Primeiro acesso` e `## 10. Modelo de autorização administrativa` | pré-requisito de segurança da fatia 1; Theme 3 | required |
| PROM-12 | Cadastro de projeto na UI do Auth com origens, política de registro, RBAC e snippets Next/Express gerados | SRC-01 | `### 8.2 Cadastro de projeto` | onboarding sem copiar chamadas HTTP; Theme 5 | deferred |
| PROM-13 | Administração delegada por projeto (project manager grants) e registro delegado | SRC-01 | `## 5. Personas` e `## 10.` (`AdminBindingGrant`) | herda PROM-07 da refundação; entra depois da fatia 1 | deferred |
| PROM-14 | SDK publicado com semver, `npx @aioson/auth-sdk init`, exemplos Next e Express | SRC-01 | `### Fase 5 — SDK público e onboarding Node.js` | Theme 5; depois da prova play-managed | deferred |
| PROM-15 | Backup, restore, upgrade e rotação de chaves documentados e demonstrados | SRC-01 | `### Fase 7 — operação, atualização e recuperação` | Theme 6; operação recuperável | deferred |
| PROM-16 | Fatia Play-managed primeiro; standalone segue como resultado do produto, provado depois | conversa direta (dono, 04/set/2026) | resposta "esse está ótimo" ao default (1) | inverte a ordem do SRC-01 `## 16.`; Theme 2 antes de Theme 5 | required |

Nenhuma promessa material do plano foi descartada; as marcadas `deferred` continuam no produto e entram em fatias posteriores, a definir pelo @product.

## Open questions

1. `[decision-required]` ✔ **Resolvida (04/set/2026).** Ordem: fatia Play-managed primeiro (Serviços, binding sem seed, handoff), com bootstrap seguro como pré-requisito; standalone provado depois.
2. `[decision-required]` ✔ **Resolvida (04/set/2026).** Banco do Auth no v1 usa o motor que o VPS já tem; escolha explícita com banco gerenciado em container é evolução.
3. `[decision-required]` ✔ **Resolvida (04/set/2026).** O painel ativa, mostra saúde e abre o gerenciador; pessoas e permissões ficam no Auth.
4. `[decision-required]` ✔ **Resolvida (round 1, F2).** SMTP opcional configurado no gerenciador do Auth; verificação de e-mail e reset por link ligados só quando configurado; sem SMTP, recuperação mediada pelo operador (decisão 14). Nota do dono: no Docker de simulação, instalar um Mailtrap local como transporte de teste.
5. `[decision-required]` ✔ **Resolvida (round 1, F1).** Sexta entrada de navegação "Serviços", extensível a outros serviços de plataforma; o Auth é o primeiro item. Sem protótipo (F12): baseline visual é o painel v1.
6. `[decision-required]` ✔ **Resolvida (round 1, F6).** O Auth continua como unit systemd; o instalador concede regra sudoers restrita (NOPASSWD apenas para `systemctl restart|status aioson-auth`) e o core a usa nas ações de reiniciar e recuperar conexão. Migração para PM2 e modelo `Service` ficam descartados nesta feature.
7. `[testable]` **Binding com Bearer na instalação.** Teste negativo: instalar app que exige Auth sem Bearer válido deve falhar visivelmente; com Bearer, `/config.json` do app traz `authUrl` e `bindingId` não vazios, sem `vps-seed-auth`.
8. `[decision-required]` ✔ **Resolvida (round 1, F3).** v1 = núcleo: login, registro por política, recuperação, 2FA com recovery codes, perfil, troca de senha, sessões ativas; verificação de e-mail condicionada ao SMTP (F2). Fora do v1: API tokens pessoais, exclusão de conta, teams, passkeys e login social.
9. `[research-able]` **JWKS e validação offline.** O plano deixa introspecção remota como caminho v1; decidir quando tokens assimétricos entram. Owner: @architect, fora da fatia 1.
10. `[out-of-scope]` **OAuth2/OIDC completo, SaaS multi-tenant entre empresas, substituir identidade ou billing do aioson.com, adapters não Node.** Herdado do plano §3.
11. `[testable]` **SSO entre apex distintos.** Walkthrough no browser: dois apps em domínios diferentes no mesmo VPS, um login em `auth.dominio.com`, o segundo app entra sem nova senha via redirect; cookies de cada app permanecem por host exato.
12. `[decision-required]` ✔ **Resolvida (round 1, F9).** Portal fora do v1; a dívida (cookie SSO sem verificação em `apps/portal`) fica registrada para a fatia seguinte.
13. `[research-able]` **Paridade com o desktop.** Passe de evidência curto no repo `aioson-play` (federação master-como-servidor, `resolve_shell_auth_url`, injeção de `VITE_AIOSON_AUTH_URL`) para garantir que `ManagementPrincipal` e as rotas de bindings novas não quebram o Play desktop. Owner: @analyst, após aprovação.
14. `[decision-required]` ✔ **Resolvida (round 1, F10).** PRD único neste repositório, com delta por repositório e `target_repo` nos critérios de aceite, como a Phase 6 `sdk-embedded-auth`.
15. `[decision-required]` ✔ **Resolvida (round 1, F12; instrução do dono em 04/set/2026: "Não precisa fazer o protótipo, siga direto para o product").** Protótipo dispensado; o briefing registra `prototype: not_applicable` e o baseline visual é o painel v1 em produção.
16. `[decision-required]` ✔ **Resolvida (F14, chat de 04/set/2026: dono aceitou a opção recomendada).** Renovação visual e de UX do gerenciador do Auth em feature própria `auth-gerenciador-renovado`, no AIOSON do repo `aioson-auth`, com a identidade Tinta & Ouro exportada e protótipo próprio; esta feature aplica a identidade só aos ecrãs que cria ou toca.
17. `[testable]` **Modo `service` do SDK (F4).** App Next de exemplo no VPS, sem `AIOSON_PLAY_HOST` e com `AIOSON_AUTH_URL`, protege rota pelo serviço e não cria tabelas embedded no próprio banco.
18. `[testable]` **Origens acompanham domínios (F5).** Vincular um segundo domínio a um app com Auth e fazer login por ele sem edição manual; remover o domínio e confirmar que a origem deixa de ser aceita.

## Additional files

- `solution-options.md` — três formas materialmente distintas (A–C) com superfície operacional e comparação; A recomendada.
