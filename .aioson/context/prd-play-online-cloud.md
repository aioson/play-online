---
feature: play-online-cloud
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
sheldon_reviewed_at: "2026-09-07"
prototype: null
prototype_status: none
prototype_feature: null
identity: .aioson/context/identity.md
identity_status: project
briefing: .aioson/briefings/play-online-cloud/briefings.md
refinement_report: .aioson/briefings/play-online-cloud/refinement-report.md
applied_feedback: .aioson/briefings/play-online-cloud/refinement-feedback.applied-round1.json
created: 2026-09-07
---

# PRD — Play Online Cloud: modo hospedagem público sobre o painel livre

## Vision

O Play Online continua sendo um painel livre, AGPL, instalado em qualquer VPS. Esta feature acrescenta ao mesmo repositório um **modo hospedagem**: um componente que provisiona um Play isolado por cliente, roteia `cliente.play.aioson.com` e domínios próprios numa borda comum e deixa qualquer operador, a AIOSON em primeiro lugar, oferecer "Criar meu Play" sem que o cliente contrate um servidor. O painel hospedado é gratuito. O que se paga são os apps, e o direito a cada app PAID é imposto pelo aioson.com no download do build, nunca pelo painel. Nada fica em código fechado: a edição oficial é a AIOSON operando o mesmo componente que qualquer pessoa pode operar; o que a distingue é a operação e a marca.

Uma única linha de desenvolvimento serve as duas formas de operar: quem hospeda sozinho roda o instalador; o modo hospedagem consome a mesma release. Nenhum código é portado entre edições porque não existem duas edições de código.

## Problem and users

**Dono do produto (AIOSON).** Quer cobrar por app instalado e oferecer Plays hospedados sem duplicar desenvolvimento e sem depender de código fechado. Hoje não existe caminho sem VPS, o painel não conhece direito por app, o `marketplace-client` baixa qualquer build publicado sem autorização, e a instalação exige um navegador para o primeiro acesso: o instalador aceita flags de release, repositório, banco, portas e domínio, mas nenhuma cria a instalação nem vincula o dono (correção do Sheldon sobre o briefing, que dizia "apenas `--domain`").

**Cliente consumidor.** Quer usar um app AIOSON como site ou serviço no próprio domínio sem operar servidor: criar conta, instalar, apontar o domínio e pagar só o app.

**Operador terceiro (agência, empresa de hospedagem).** Quer rodar o modo hospedagem na própria infraestrutura e provisionar um Play para cada cliente pequeno, vendendo operação enquanto os clientes pagam os apps à AIOSON.

**Dono do negócio / agência que publica nos Plays dos clientes.** Persona da refundação; o fluxo agência→cliente para Plays hospedados fica fora deste PRD (`CAP-refound-agency-publish`, deferido).

**Vocabulário canônico (strings de interface e nomes de domínio):** "Catálogo", "Instalar do Catálogo", "Conectar Repositório", "Criar meu Play", "assinatura do app", "modo hospedagem", "edição oficial", "operador", "instância". Os nomes de código seguem `source-code-language-convention` e não são fixados aqui.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-cloud-entitlement-download | O painel envia a identidade do dono ao baixar e atualizar builds; o aioson.com recusa build PAID sem assinatura ativa do app; o painel mostra a recusa como estado e nunca decide localmente | Dono da instalação → "Instalar do Catálogo" / "Atualizar" | required | PROM-06, PROM-12, PROM-14; F2 (gate no download); fecha o download anônimo (Risk 11 do briefing) |
| CAP-cloud-catalog-free-account | Conta gratuita vê o Catálogo VPS; app FREE instala; app PAID exige assinatura do próprio app; o gate por plano de 02/set/2026 deixa de existir nas duas edições | Dono da instalação → Catálogo | required | PROM-06, PROM-12; F5 (substitui RULE-refound-07) |
| CAP-cloud-app-subscription | O cliente assina e cancela um app-serviço por app na conta aioson.com; o direito é consultável por conta e app | Cliente → aioson.com "assinar app" | required | PROM-02; base do gate de download; delta no `aioson-com` |
| CAP-cloud-headless-first-run | Um token de provisionamento cria a instalação já vinculada ao dono e ao workspace sem navegador, registrada no aioson.com | Operador ou instalador → instalação com token | required | Pré-requisito do provisionamento em escala; serve agências que montam VPS |
| CAP-cloud-channel-config | O canal Repositório pode ser desligado por configuração da instalação, fora do alcance do tenant; o estado vazio e a navegação mostram só os canais ativos | Operador → configuração da instalação | required | F3 (edição oficial v1 só Catálogo); Risk 3 |
| CAP-cloud-managed-hint | Quando um destino de borda está configurado, o guia de domínio mostra esse destino em vez do IP público da máquina | Dono da instalação → vincular domínio | required | PROM-03 em instância hospedada; CAP-refound-dns-onboarding continua para VPS próprio |
| CAP-cloud-health-version | A instalação expõe saúde e versão consultáveis de fora com autenticação, para o operador acompanhar a frota | Operador / modo hospedagem → sonda | required | Ciclo de vida da instância; hoje só `/health` sem versão em loopback |
| CAP-cloud-release-artifact | Cada tag do repositório produz uma imagem OCI reproduzível do painel, consumida pelo modo hospedagem | Dono do produto → tag de release | required | PROM-05 (uma release, duas formas de operar); instância por cliente exige artefato |
| CAP-cloud-hosting-provision | "Criar meu Play" provisiona uma instância isolada por cliente rodando a release, registrada como instalação do cliente, acessível com HTTPS em `cliente.play.aioson.com` e, por CNAME, no domínio próprio do cliente; o operador suspende, retoma e remove instâncias; instâncias continuam servindo com o modo hospedagem fora do ar | Cliente → "Criar meu Play"; operador → console/CLI | required | PROM-01, PROM-03, PROM-08, PROM-10, PROM-14; F1 (público, neste repositório) |
| CAP-cloud-operator-config | O modo hospedagem é configurado por operador: conta aioson.com do operador, domínio base, limites; a AIOSON é um operador entre outros | Operador → configuração do modo hospedagem | required | F6 (persona operador terceiro); PROM-14 |
| CAP-cloud-free-quota | Cada conta tem um limite de apps FREE hospedados na edição do operador; exceder nega a instalação com explicação e sem estado parcial | Cliente → "Instalar do Catálogo" num Play hospedado | required | PROM-02; F4 (quota); viabilidade da edição oficial |
| CAP-cloud-runtime-revalidation | O build oficial do app revalida a assinatura em execução com janela offline e para de servir quando ela vence, mesmo num painel modificado | App em execução → aioson.com | deferred | F2 aceito, mas exige contrato no SDK ou nas envs canônicas e republicação dos apps (Open question OQ-3); fatia seguinte |
| CAP-cloud-idle-sleep | Instância hospedada adormece por ociosidade e acorda no primeiro acesso | Modo hospedagem → temporizador | deferred | F4 aceito; a quota simples já limita o custo da primeira fatia; adormecer exige borda com fila de despertar |
| CAP-cloud-dunning | Carência, somente-leitura, suspensão e remoção quando a assinatura do app vence | aioson.com → instância | deferred | Open question 13 do briefing sem decisão; depende da revalidação |
| CAP-cloud-portability | Exportar uma instância hospedada para VPS próprio e o inverso | Cliente → exportar/importar | deferred | F7: compromisso de produto entregue em fatia posterior; o modelo de dados fica exportável desde já (RULE-cloud-08) |
| CAP-cloud-official-git-channel | Canal Repositório na edição oficial | Cliente hospedado → "Conectar Repositório" | deferred | F3: fora da v1 oficial; exige decisão própria de isolamento |
| CAP-cloud-agency-publish-hosted | Agência publica em Plays hospedados dos clientes | Dono do negócio → workspace | deferred | Open question 9 do briefing; `CAP-refound-agency-publish` ainda deferido |
| CAP-cloud-fleet-updates | Atualização das instâncias em ondas com canário e rollback por instância | Operador → release nova | deferred | Fora da menor fatia; a primeira fatia atualiza instância a instância |

## Source Coverage

| Promise | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| PROM-01 | required | CAP-cloud-hosting-provision / AC-cloud-09, AC-cloud-10 | "Criar meu Play" na conta do cliente cria um Play na estrutura do operador oficial; painel idêntico ao de VPS |
| PROM-02 | required | CAP-cloud-app-subscription, CAP-cloud-free-quota / AC-cloud-03, AC-cloud-13 | Painel hospedado gratuito; assinatura por app; FREE com quota (F4) |
| PROM-03 | required | CAP-cloud-hosting-provision, CAP-cloud-managed-hint / AC-cloud-11, AC-cloud-07 | Domínio próprio por CNAME na borda com HTTPS; guia mostra o destino da borda |
| PROM-04 | not_applicable | — | Rebaixada pelo dono no round 1 (F1 aceito): "pode tudo ficar aqui mesmo e continuar free o painel"; a exclusividade passou a ser de operação e marca (RULE-cloud-06) |
| PROM-05 | required | CAP-cloud-release-artifact / AC-cloud-08; RULE-cloud-03 | Uma release, duas formas de operar; o modo hospedagem consome a mesma imagem |
| PROM-06 | required | CAP-cloud-catalog-free-account, CAP-cloud-entitlement-download / AC-cloud-01, AC-cloud-02, AC-cloud-04 | Quem consome não assina o Play; assina o app; gate no aioson.com |
| PROM-07 | already_satisfied | CAP-cloud-catalog-free-account / AC-cloud-04 | Publicação de apps FREE/PAID por role admin e `targets: vps` já existem (memória `publicar-apps-publicos-free-paid-entram`, manifest v2); este PRD só muda quem vê o catálogo |
| PROM-08 | required | CAP-cloud-hosting-provision / AC-cloud-10; RULE-cloud-03 | O Play hospedado é o mesmo painel; nenhuma tela nova para o tenant |
| PROM-09 | not_applicable | — | Promessa de processo já cumprida por decisão do usuário: o dono confirmou o slug `play-online-cloud` em 07/set/2026 antes da primeira escrita do briefing; não há comportamento de produto a especificar |
| PROM-10 | required | CAP-cloud-hosting-provision / AC-cloud-09; RULE-cloud-05 | Instância isolada por cliente, painel intocado; Opção D fora |
| PROM-11 | not_applicable | — | Rebaixada pelo dono no round 1 (F1 aceito); substituída por PROM-14 |
| PROM-12 | required | CAP-cloud-catalog-free-account, CAP-cloud-entitlement-download / AC-cloud-01, AC-cloud-04; RULE-cloud-02 | Gate por app nas duas edições; substitui RULE-refound-07 e BR-refound-10 |
| PROM-13 | deferred | — | "Opção multi tenant" atendida por vários tenants isolados (PROM-10); multi-tenant compartilhado permanece apenas como alternativa em `solution-options.md` (Opção D) |
| PROM-14 | required | CAP-cloud-hosting-provision, CAP-cloud-operator-config, CAP-cloud-entitlement-download / AC-cloud-09, AC-cloud-12, AC-cloud-01; RULE-cloud-06 | Modo hospedagem público neste repositório; painel free; valor imposto no aioson.com |
| PROM-15 | not_applicable | — | Decisão do usuário em 07/set/2026 ("poderia seguir sem a criação de prototype"), confirmada pelo Refiner (F9): `prototype: none`; as superfícies deste repositório são estados novos em telas existentes do painel v1, cobertos por AC-cloud-02, AC-cloud-06, AC-cloud-07 e AC-cloud-15 |

Decisões vinculantes do round 1 carregadas por ID (archive `refinement-feedback.applied-round1.json`, hash aplicado `30eb7377…`): F1 `public-fleet-in-repo`; F2 `download-gate-aioson-com` + `app-runtime-revalidation`; F3 `catalog-only-official-v1`; F4 `quota-idle-policy`; F5 `replace-plan-gate-both-editions`; F6 `add-operator-persona`; F7 `commit-later-slice`; F8 e F9 recomendações aceitas.

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-cloud-entitlement-download | `apps/core/src/install-wizard/marketplace-client.ts` baixa o build em `/api/marketplace/apps/{slug}/versions/{version}/download` sem cabeçalho Authorization; a única verificação é `x-checksum-sha256`. O painel já detém o Bearer do dono na sessão (`apps/panel/lib/owner-bearer.ts`) e já o envia nas outras chamadas ao aioson.com (`apps/panel/lib/aioson-com-client.ts`: token, instalações, catálogo). O card de atualização já trata versão-alvo desconhecida (RULE-refound-08) | extend | Enviar o Bearer no download e na atualização; tratar 401, 403 e indisponibilidade como estados distintos e visíveis; nenhuma decisão local. No `aioson-com` (target_repo), o endpoint de download passa a exigir identidade e assinatura ativa para build PAID (Open question OQ-1) |
| CAP-cloud-catalog-free-account | `fetchMarketplaceCatalog` em `apps/panel/lib/aioson-com-client.ts` já consulta sob o Bearer do dono e modela cinco estados (AC-refound-09 no `prd-play-online-refoundation.md`); o `aioson-com` filtra por plano e responde 403 para conta sem direito (`play-online-vps-catalog.md` §5) | extend | O estado (d) passa a significar "app sem assinatura" por linha, não catálogo negado; conta gratuita recebe a lista completa elegível a VPS com marcação FREE/PAID e direito por app. Delta no `aioson-com` (target_repo): remover o gate por plano do catálogo VPS e devolver o direito por app na listagem |
| CAP-cloud-app-subscription | O aioson.com já tem trial e billing por app para o desktop (`.aioson/docs/integrations/platform-architecture.md` §1.4: `/api/apps/:slug/install`, `/status`; §4: `POST /api/licenses/validate`, `activate`) e identidade do dono por Bearer. Neste repositório, o único consumidor do aioson.com para apps é `apps/panel/lib/aioson-com-client.ts` (token, instalações, catálogo) e `apps/core/src/install-wizard/marketplace-client.ts` (download); nenhum deles assina ou consulta direito por app hoje | new | No `aioson-com` (target_repo): assinatura recorrente por app com consulta de direito por conta e app; a fronteira inspecionada (licenças por app do desktop) é o ponto de extensão natural, mas se ela é extensão ou modelo novo é a Open question OQ-1 |
| CAP-cloud-headless-first-run | `scripts/install.sh` aceita `--release`, `--repo`, `--db`, `--user`, `--port`, `--domain` e portas de auth, painel e portal (linhas 70–84), mas nenhuma flag cria a instalação nem vincula o dono; o primeiro acesso cria `Installation` e `OwnerSession` pelo navegador (`apps/panel/lib/auth-actions.ts`, `session-store.ts`); o registro no aioson.com e o vínculo ao workspace já existem como funções (`registerPlayInstallation`, `linkPlayToWorkspace` em `aioson-com-client.ts`) | extend | Aceitar um token de provisionamento por variável de ambiente ou flag; com ele, a instalação registra-se, vincula-se ao dono e ao workspace e fica pronta sem navegador; o token é de uso único e expira |
| CAP-cloud-channel-config | Os dois canais são fixos: `apps/panel/lib/nav-items.ts` lista `/install` (Catálogo) e `/repository`; a página de apps do painel renderiza os CTAs "Instalar do Catálogo" e "Conectar Repositório" (strings em `apps/panel/i18n/messages/pt-BR.json`) sobre `apps/panel/components/features/EmptyState.tsx`; nenhum campo de configuração de canal em `Installation` (`apps/core/prisma/schema.prisma`) nem na leitura da instalação (`apps/panel/lib/installation-store.ts`); a página de Configurações mostra só instalação, contagens e runtime | extend | Configuração da instalação que desliga o canal Repositório; navegação, estado vazio e rotas do canal respondem à configuração; o tenant não consegue religar |
| CAP-cloud-managed-hint | `apps/core/src/install-wizard/public-ip.ts` detecta o IP público; `apps/panel/lib/domain-actions.ts` o entrega à página de vincular domínio, que o exibe com instruções e validação de propagação (`apps/core/src/install-wizard/dns-probe.ts`; CAP-refound-dns-onboarding) | extend | Quando um destino de borda está configurado na instalação, o guia mostra o CNAME para esse destino em vez do IP; a validação de propagação passa a aceitar CNAME para a borda |
| CAP-cloud-health-version | `apps/core/src/api/server.ts:46` expõe `GET /health` sem autenticação, em `127.0.0.1:5181`, respondendo apenas `{ ok: true }`; a versão da instalação vive em `Installation.version` (`schema.prisma`) e é exibida em Configurações | extend | Endpoint autenticado consultável pelo operador com saúde dos componentes e versão da instalação; `/health` em loopback permanece |
| CAP-cloud-release-artifact | `.github/workflows/ci.yml` faz typecheck, build, testes e migrations, sem publicar artefato; `docker/dev-vps/Dockerfile` constrói uma imagem de simulação (Ubuntu + systemd) e não uma imagem de release; instalação em VPS clona e builda no destino (`scripts/install.sh`; gotcha `vps-sync-nao-invalida-tsbuildinfo`) | new | Imagem OCI do painel construída por tag no CI, com versão gravada, consumida pelo modo hospedagem; o instalador VPS continua clonando nesta fatia (mudá-lo é fatia posterior) |
| CAP-cloud-hosting-provision | Não existe componente de hospedagem. A fronteira inspecionada: `Installation` e `PortalConfig` são singletons `id = 1` em `apps/core/prisma/schema.prisma` (ADR-05); `apps/core` roda um host, um Caddy (`apps/core/src/caddy/prisma-adapter.ts`, admin API 127.0.0.1:2019) e um PM2; `docker/dev-vps/docker-compose.yml` prova o painel completo em container com Caddy e banco; `researchs/agency-client-deploy-2026/summary.md` documenta o modelo plano de controle → plano de dados. Nada disso provisiona várias instalações nem roteia hosts entre elas | new | Componente novo do monorepo com diretório de tenants, provisionamento de um container por tenant rodando a imagem da release, registro da instalação no aioson.com em nome do cliente, borda TLS com roteamento por host para `cliente.play.aioson.com` e domínios CNAME, e ações suspender, retomar, remover; sem dependência em tempo de execução |
| CAP-cloud-operator-config | Nenhuma configuração de operador existe; o painel conhece apenas a base do aioson.com (`apps/panel/lib/owner-bearer.ts`, resolvida de `AIOSON_COM_URL` pela feature `panel-login-config`, fechada em 07/set) e a sessão do dono; o instalador (`scripts/install.sh`) recebe release, repositório, banco, portas e domínio, nada sobre operador, domínio base ou limites | new | Configuração do modo hospedagem por operador: credencial de operador no aioson.com, domínio base, limite de apps FREE por conta; a edição oficial é a configuração da AIOSON |
| CAP-cloud-free-quota | O pipeline de instalação (`apps/core/src/lifecycle/install.ts`, 13 passos com rollback) não consulta nenhum limite; `Installation` não conhece conta hospedada nem limites | extend | Antes do passo 1 da instalação num Play hospedado, o modo hospedagem informa o limite da conta e a instalação de app FREE além dele é negada com explicação, sem estado parcial |

## MVP scope

1. Gate real no aioson.com e estados no painel: CAP-cloud-entitlement-download, CAP-cloud-catalog-free-account, CAP-cloud-app-subscription.
2. Fundação operável de fora: CAP-cloud-headless-first-run, CAP-cloud-channel-config, CAP-cloud-managed-hint, CAP-cloud-health-version.
3. Release como artefato: CAP-cloud-release-artifact.
4. Modo hospedagem mínimo: CAP-cloud-hosting-provision, CAP-cloud-operator-config, CAP-cloud-free-quota, num único host, com subdomínio e domínio próprio por CNAME.

A ordem 1 → 4 é uma sugestão de valor, não um plano: o item 1 é o que torna a forma aberta sustentável e pode ser entregue e verificado antes de qualquer instância hospedada existir.

## Out of scope

- Revalidação em execução pelo app, adormecimento por ociosidade, inadimplência, portabilidade, canal Repositório na edição oficial, publicação de agência em Plays hospedados e atualização em ondas: capacidades `deferred` na tabela, cada uma com rationale.
- Multi-tenant compartilhado com coluna de tenant (Opção D): descartado.
- Vários hosts para o modo hospedagem: a primeira fatia roda num host.
- Instalador VPS consumindo a imagem OCI: o VPS próprio continua clonando nesta fatia.
- Política de marca "AIOSON Play" para operadores terceiros: decisão do dono fora do produto (Open question OQ-5).
- Console visual do operador: nesta fatia o operador usa CLI e configuração; uma tela de frota é evolução.
- Qualquer mudança no contrato do app (manifest, envs canônicas, `/api/aioson-play`): RULE-refound-01 permanece.

## User flows

**Fluxo 1 — Consumidor cria um Play e instala um app FREE.** Cria conta no aioson.com → "Criar meu Play" → a instância é provisionada (estado "provisionando" com progresso; falha faz rollback e mostra motivo, sem instância fantasma) → o cliente entra em `cliente.play.aioson.com` com o mesmo login, sem primeiro acesso manual → vê o Catálogo com apps FREE e PAID marcados → "Instalar do Catálogo" de um app FREE → app em `app.cliente.play.aioson.com` com HTTPS. Estado vazio mostra apenas "Instalar do Catálogo": "Conectar Repositório" não existe na edição oficial.

**Fluxo 2 — Consumidor instala um app PAID.** No Catálogo, o app PAID sem assinatura mostra "Assine para instalar" com saída para o aioson.com → assina → volta ao painel → "Instalar do Catálogo" → o painel baixa o build com a identidade do dono → instala. Se tentar instalar sem assinar, o painel mostra o estado "sem assinatura deste app" e não baixa nada. Se o aioson.com estiver fora, o painel mostra "aioson.com indisponível" e oferece tentar de novo; nunca instala às cegas.

**Fluxo 3 — Assinatura cancelada.** O cliente cancela no aioson.com → a próxima atualização do app é recusada com estado "assinatura vencida" e o painel não oferece "Atualizar" para ele. O app já instalado continua rodando nesta fatia (a revalidação em execução é `deferred` e está declarada como tal ao dono).

**Fluxo 4 — Cliente de VPS próprio com conta gratuita.** No VPS dele, o dono com conta gratuita abre o Catálogo e vê a lista completa elegível a VPS; instala FREE; para PAID passa pelo Fluxo 2. O 403 de "assinatura sem direito ao Catálogo" deixa de existir.

**Fluxo 5 — Operador provisiona sem navegador.** O operador gera um token de provisionamento para uma conta cliente → instala a release com o token → a instalação registra-se no aioson.com em nome do cliente, vincula-se ao workspace quando houver e responde saúde e versão → o cliente entra direto. Token reutilizado ou expirado é recusado com registro de auditoria.

**Fluxo 6 — Domínio próprio no Play hospedado.** Em Domínios, o guia mostra "aponte um CNAME para `borda-do-operador`" em vez do IP → valida a propagação → a borda emite o certificado sob demanda → o app responde no domínio do cliente. Falha de TLS na borda cai em HTTP-only visível com retry, o mesmo padrão do painel.

**Fluxo 7 — Quota de apps FREE.** Ao instalar o app FREE além do limite da conta, o painel nega antes de baixar qualquer coisa, explica o limite e aponta a saída (assinar um app PAID ou remover um app FREE). Nenhum estado parcial.

**Fluxo 8 — Modo hospedagem fora do ar.** Painéis e apps dos clientes continuam servindo; "Criar meu Play", suspender e remover ficam indisponíveis com mensagem clara no aioson.com; ao voltar, o modo hospedagem reconcilia o diretório de tenants com as instâncias reais.

## Success metrics

- Do "Criar meu Play" ao primeiro app FREE no ar com HTTPS em `app.cliente.play.aioson.com`: até 10 minutos na edição oficial.
- Builds PAID entregues pelo aioson.com sem assinatura ativa: zero, medido nos logs do endpoint de download após o gate.
- Instalações headless bem-sucedidas sem nenhuma interação de navegador: 100% das provisionadas pelo modo hospedagem na simulação.
- Uma única release por tag consumida pelo modo hospedagem; zero código exclusivo fora do repositório público.
- A suíte existente de lifecycle PM2/Caddy e dos cinco estados do catálogo continua verde (RULE-refound-02 herdada).

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-cloud-01 | O painel nunca decide o direito a um app localmente; ele consulta o aioson.com e mostra o resultado como estado | invariant | CAP-cloud-entitlement-download, CAP-cloud-catalog-free-account | F2; Open question 7 do briefing resolvida |
| RULE-cloud-02 | O gate do Catálogo VPS é por app, nas duas edições: conta gratuita vê o Catálogo; app PAID exige assinatura do app. Supera RULE-refound-07 e BR-refound-10 do `prd-play-online-refoundation.md` | rule | CAP-cloud-catalog-free-account | F5; PROM-12 |
| RULE-cloud-03 | O painel single-tenant nunca depende do modo hospedagem; o modo hospedagem consome a release do painel como qualquer operador. Uma capacidade só entra no painel se servir a quem hospeda sozinho | invariant | feature-wide | Theme 1 do briefing; PROM-05, PROM-08 |
| RULE-cloud-04 | Um canal desligado pela configuração da instalação não pode ser religado pelo tenant a partir do painel | invariant | CAP-cloud-channel-config | F3; Risk 3 |
| RULE-cloud-05 | Cada cliente hospedado é uma instalação isolada com o próprio `aioson_play_id`, banco e processos; nenhuma tabela ganha coluna de tenant | invariant | CAP-cloud-hosting-provision | PROM-10; ADR-05 |
| RULE-cloud-06 | Nenhuma capacidade do modo hospedagem vive fora do repositório público; a edição oficial é a configuração da AIOSON no mesmo componente | invariant | feature-wide | F1; PROM-14 |
| RULE-cloud-07 | Instâncias hospedadas continuam servindo painel e apps quando o modo hospedagem está indisponível | invariant | CAP-cloud-hosting-provision | Proposed solution do briefing; `researchs/agency-client-deploy-2026` |
| RULE-cloud-08 | O modelo de dados e o layout de arquivos de uma instância permanecem exportáveis: nenhum dado do tenant vive só no modo hospedagem | invariant | CAP-cloud-hosting-provision | F7 (portabilidade em fatia posterior) |
| RULE-cloud-09 | Uma recusa do aioson.com (sem assinatura, identidade não aceita, indisponível) nunca é apresentada como catálogo vazio nem como falha genérica; cada causa tem estado próprio | invariant | CAP-cloud-entitlement-download, CAP-cloud-catalog-free-account | Herda RULE-refound-07 (lista vazia nunca é erro) e AC-refound-09 |
| RULE-cloud-10 | Quota excedida nega a instalação antes de qualquer download e sem estado parcial | rule | CAP-cloud-free-quota | F4 |
| RULE-cloud-11 | O contrato do app (manifest, envs canônicas, `/api/aioson-play`) não muda | invariant | feature-wide | RULE-refound-01 herdada |
| RULE-cloud-12 | Nesta fatia, uma conta tem no máximo um Play hospedado por operador; "Criar meu Play" é idempotente por conta | rule | CAP-cloud-hosting-provision, CAP-cloud-free-quota | Inferência do Sheldon a partir da menor fatia coerente do briefing e da quota por conta (F4); vários Plays por conta ficam como evolução |
| RULE-cloud-13 | A borda só emite certificado para hosts registrados por um tenant; host desconhecido nunca dispara emissão | invariant | CAP-cloud-hosting-provision | Risk 4 do briefing (borda como superfície crítica); proteção contra emissão abusiva |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-cloud-01 | Download de build PAID com assinatura ativa | aioson.com entrega o build com checksum; instalação segue | AC-cloud-01 |
| BR-cloud-02 | Download de build PAID sem assinatura do app | aioson.com responde recusa por direito; painel mostra "sem assinatura deste app" com saída para assinar; nada é baixado | AC-cloud-01, AC-cloud-02 |
| BR-cloud-03 | Identidade do dono não aceita no download | Painel mostra "identidade não aceita" com saída de reautenticação (mesmo padrão de BR-refound-09) | AC-cloud-02 |
| BR-cloud-04 | aioson.com indisponível no download | Painel mostra "aioson.com indisponível" com tentar de novo; nenhuma instalação parcial | AC-cloud-02 |
| BR-cloud-05 | Atualização de app PAID com assinatura vencida | Painel não oferece "Atualizar"; mostra "assinatura vencida"; app segue rodando nesta fatia | AC-cloud-02 |
| BR-cloud-06 | Conta gratuita abre o Catálogo | Lista completa elegível a VPS com FREE/PAID e direito por app; nenhum 403 de catálogo | AC-cloud-04 |
| BR-cloud-07 | Token de provisionamento válido | Instalação registrada, vinculada e pronta sem navegador | AC-cloud-05 |
| BR-cloud-08 | Token reutilizado, expirado ou inválido | Instalação recusada com auditoria; nenhuma sessão criada | AC-cloud-05 |
| BR-cloud-09 | Canal Repositório desligado na configuração | Navegação, estado vazio e rotas do canal não respondem; tentativa direta de rota devolve estado "canal indisponível nesta instalação" | AC-cloud-06 |
| BR-cloud-10 | Destino de borda configurado | Guia de domínio mostra CNAME para a borda; sem destino, mostra IP público como hoje | AC-cloud-07 |
| BR-cloud-11 | Provisionamento falha em qualquer passo | Rollback da instância, diretório de tenants sem instância fantasma, motivo visível ao cliente | AC-cloud-09 |
| BR-cloud-12 | Host desconhecido chega à borda | Resposta de "Play não encontrado" sem revelar outros tenants | AC-cloud-11 |
| BR-cloud-13 | Falha de TLS sob demanda para domínio próprio | HTTP-only visível com retry, como o painel já faz | AC-cloud-11 |
| BR-cloud-14 | Instalação de app FREE além da quota da conta | Negada antes do download, com explicação e saída; sem estado parcial | AC-cloud-13 |
| BR-cloud-15 | Modo hospedagem fora do ar | Instâncias continuam servindo; ações de ciclo de vida indisponíveis com mensagem; reconciliação ao voltar | AC-cloud-09 |
| BR-cloud-16 | Conta já tem um Play hospedado no operador e aciona "Criar meu Play" de novo | Nenhuma instância nova; a conta é levada ao Play existente | AC-cloud-09 |
| BR-cloud-17 | Operador suspende uma instância durante uma instalação de app em andamento | A instalação em curso termina ou faz rollback pelo pipeline existente antes de a instância parar; a suspensão nunca deixa app em estado parcial | AC-cloud-15 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-cloud-01 | CAP-cloud-entitlement-download | O download e a atualização de builds enviam a identidade do dono; com assinatura ativa o build PAID é entregue com checksum e a instalação segue; sem assinatura o aioson.com recusa por direito e o painel não baixa nada nem decide por conta própria (RULE-cloud-01). `target_repo: aioson-play-online` (envio e tratamento) e `aioson-com` (recusa no endpoint de download) | testes focados do `marketplace-client` com servidor simulado cobrindo entrega e recusa; smoke no `docker/dev-vps` com o marketplace simulado exigindo identidade |
| AC-cloud-02 | CAP-cloud-entitlement-download | Quatro estados textualmente distintos na instalação e na atualização: sem assinatura deste app (com saída para assinar), identidade não aceita (com reautenticação), aioson.com indisponível (com tentar de novo), assinatura vencida (sem "Atualizar"); nenhum deles aparece como falha genérica nem como catálogo vazio (RULE-cloud-09) | testes focados das actions do painel para os quatro estados; smoke visual no painel real |
| AC-cloud-03 | CAP-cloud-app-subscription | Na conta aioson.com o cliente assina e cancela um app; a consulta de direito por conta e app reflete a mudança imediatamente; um app FREE nunca exige assinatura. `target_repo: aioson-com` | testes do `aioson-com` citando este AC; smoke com conta de teste |
| AC-cloud-04 | CAP-cloud-catalog-free-account | Conta gratuita vê no Catálogo a lista completa elegível a VPS com marcação FREE/PAID e o direito por app por linha; o estado (d) de AC-refound-09 passa a ser por app e o 403 de catálogo deixa de existir (RULE-cloud-02); um app FREE instala sem nenhuma assinatura; os demais estados de AC-refound-09 permanecem. `target_repo: aioson-com` (listagem) e `aioson-play-online` (estados) | testes focados da função real de consulta e do estado por linha; smoke no painel real com conta gratuita |
| AC-cloud-05 | CAP-cloud-headless-first-run | Instalar com um token de provisionamento cria a instalação registrada no aioson.com em nome do cliente, vinculada ao workspace quando informado, e o cliente entra no painel sem primeiro acesso manual; token reutilizado, expirado ou inválido é recusado com registro de auditoria e sem sessão | teste focado do bootstrap com token (válido, reutilizado, expirado); smoke no `docker/dev-vps` sem abrir navegador até o login do cliente |
| AC-cloud-06 | CAP-cloud-channel-config | Com o canal Repositório desligado na configuração da instalação, a navegação e o estado vazio mostram só "Instalar do Catálogo", as rotas do canal respondem com "canal indisponível nesta instalação", e nenhuma ação do painel religa o canal (RULE-cloud-04); com o canal ligado, AC-refound-01 permanece inalterado | testes de página e rotas com a configuração nos dois valores; smoke visual no painel real |
| AC-cloud-07 | CAP-cloud-managed-hint | Com destino de borda configurado, o guia de domínio mostra o CNAME para a borda e valida a propagação do CNAME; sem destino, mostra o IP público como hoje (AC-refound-04 preservado) | testes focados do guia e da validação nos dois modos; smoke manual com domínio real |
| AC-cloud-08 | CAP-cloud-release-artifact | Uma tag no repositório produz uma imagem OCI do painel com a versão gravada e consultável (AC-cloud-14); a mesma imagem sobe no `docker/dev-vps` sozinha, sem o modo hospedagem, e completa o Fluxo 1 (RULE-cloud-03) | pipeline de CI com job de imagem por tag; smoke na simulação usando a imagem publicada |
| AC-cloud-09 | CAP-cloud-hosting-provision | "Criar meu Play" provisiona uma instância isolada por cliente a partir da imagem da release; uma conta tem no máximo um Play hospedado por operador nesta fatia, e um segundo "Criar meu Play" leva ao Play existente em vez de criar outro (RULE-cloud-12); a instância nasce com `aioson_play_id`, banco e processos próprios (RULE-cloud-05), registrada no aioson.com em nome do cliente; todo dado do tenant vive na própria instância, e o diretório de tenants guarda só referências (RULE-cloud-08); falha em qualquer passo faz rollback sem instância fantasma e mostra o motivo; com o modo hospedagem parado, as instâncias existentes continuam servindo (RULE-cloud-07) e ao voltar o diretório é reconciliado | testes do provisionador com falha injetada em cada passo; teste de integração Docker ou skip documentado; smoke: parar o modo hospedagem e verificar os apps no ar |
| AC-cloud-10 | CAP-cloud-hosting-provision | O cliente entra em `cliente.play.aioson.com` com o mesmo login aioson.com e encontra o painel v1 idêntico ao de VPS, sem tela exclusiva de tenant; instala um app FREE do mesmo build publicado, com o contrato do app inalterado (RULE-cloud-11), e o app responde em `app.cliente.play.aioson.com` com HTTPS | smoke no painel real via borda; suíte lifecycle PM2/Caddy existente citando este AC |
| AC-cloud-11 | CAP-cloud-hosting-provision | A borda roteia por host para a instância certa com TLS: subdomínio padrão e domínio próprio por CNAME com certificado sob demanda emitido apenas para hosts que um tenant registrou (RULE-cloud-13); host desconhecido devolve "Play não encontrado" sem revelar outros tenants e sem emitir certificado; falha de TLS cai em HTTP-only visível com retry | testes do roteamento por host (conhecido, desconhecido, CNAME); smoke manual com domínio real |
| AC-cloud-12 | CAP-cloud-operator-config | O modo hospedagem sobe com a configuração de um operador (credencial no aioson.com, domínio base, limite de apps FREE por conta) e um segundo operador com configuração própria provisiona instâncias no próprio domínio base sem tocar no código, a partir do mesmo repositório público (RULE-cloud-06) | teste focado da carga de configuração com dois operadores; smoke na simulação com domínio base alternativo |
| AC-cloud-13 | CAP-cloud-free-quota | Num Play hospedado, instalar app FREE além do limite da conta é negado antes de qualquer download, com explicação e saída (assinar um app PAID ou remover um FREE), sem estado parcial (RULE-cloud-10); apps PAID com assinatura não contam na quota | testes focados do pré-passo de instalação; smoke no painel real |
| AC-cloud-14 | CAP-cloud-health-version | A instalação responde a uma sonda autenticada com saúde dos componentes e a versão instalada; sem autenticação a sonda é recusada; `/health` em loopback continua respondendo | testes focados do endpoint (autenticado, sem auth, loopback); smoke via modo hospedagem |
| AC-cloud-15 | CAP-cloud-hosting-provision | O operador suspende, retoma e remove uma instância; suspender durante uma instalação de app espera o pipeline terminar ou fazer rollback, sem estado parcial (BR-cloud-17); suspensa, ela devolve página de bloqueio com motivo em vez do painel, renderizada nos dois temas do painel com a identidade do projeto; removida, o diretório e a borda deixam de conhecê-la e os dados são descartados só após confirmação explícita do operador (modal do sistema de design, `status-change-confirmation`) | testes do ciclo de vida no provisionador; smoke na simulação |

## Prototype contract

- `prototype: none`
- `manifest: none`
- `prototype_feature: null`
- `identity: .aioson/context/identity.md` (`identity_status: project`)
- Rationale: o dono decidiu seguir sem protótipo (07/set/2026, PROM-15) e o Refiner confirmou `prototype: not_applicable` no round 1 (F9). As superfícies deste repositório são estados novos em telas existentes do painel v1: estados de direito por app no Catálogo e na atualização, destino da borda no guia de domínio, estado vazio e navegação com um canal só, página de bloqueio de instância suspensa. "Criar meu Play" e a assinatura de app vivem no aioson.com, fora deste repositório.
- Excluded historical references: `.aioson/briefings/painel-peles/` (prototipagem visual das peles do painel, feature própria, aprovada em 03/set) e `.aioson/briefings/auth-servico-embarcado/` (sem protótipo por decisão do dono). Nenhum deles governa esta feature; o comportamento do repositório é a linha de base.

## Visual identity

Vínculo `project`: `.aioson/context/identity.md` (Design-DNA Tinta & Ouro, gerado em 03/set/2026, tema escuro, registro material, unidade base 4px). Constrange: os estados novos usam os componentes e tokens já existentes do painel v1 (cards de estado do Catálogo, `EmptyState`, modais de confirmação do sistema de design); nenhuma composição nova é desenhada neste PRD. A página de bloqueio de instância suspensa e a resposta "Play não encontrado" da borda seguem a mesma identidade e declaram tema claro e escuro. Sem protótipo, o passe visual acontece na implementação sobre o painel em produção, com estados de carregamento, vazio, erro e sucesso visíveis para cada AC de painel.

## Open questions

| OQ | Question | Owner | Blocking |
|---|---|---|---|
| OQ-1 | O endpoint de download do `aioson-com` aceita identidade hoje e existe alguma verificação de plano ou licença nele? Assinatura recorrente por app é extensão das licenças do desktop (`licenses/validate`, `activate`) ou modelo novo? (Open questions 8 e 17 do briefing) | @analyst, passe de evidência no `aioson-com` antes do plano | não para o PRD; sim para o plano do delta `aioson-com` |
| OQ-2 | Unidade de isolamento por tenant na primeira fatia: container no mesmo host é a hipótese; microVM e VPS por API ficam para pesquisa (Open question 3 do briefing) e densidade medida (Open question 12) | @architect | não |
| OQ-3 | Onde vive o contrato de revalidação em execução (SDK `@aioson/auth-sdk`, envs canônicas ou ambos) e como apps PAID publicados são republicados com ele (Open question 18 do briefing) | @architect com input do dono | não (capacidade `deferred`) |
| OQ-4 | Nome público e domínio base da edição oficial ("Play Cloud", `play.aioson.com`) e como operadores terceiros nomeiam o próprio serviço (Open question 6 do briefing) | dono | não; a AC usa `play.aioson.com` como valor de configuração, não como nome fixo |
| OQ-5 | Política de marca "AIOSON Play" para operadores terceiros e governança de contribuições externas (Open question 4 do briefing) | dono | não |
| OQ-6 | Política de degradação quando o aioson.com está fora: o download já é bloqueado por RULE-cloud-09; falta a janela offline da revalidação, que acompanha OQ-3 | @architect | não |
| OQ-7 | Inadimplência: carência, somente-leitura, suspensão e remoção (Open question 13 do briefing) | dono | não (capacidade `deferred`) |
| OQ-8 | Agências publicando em Plays hospedados (Open question 9 do briefing) | dono | não (capacidade `deferred`) |

Nenhuma pergunta bloqueia o PRD. OQ-1 precisa de resposta antes de o @planner detalhar o delta do `aioson-com`.
