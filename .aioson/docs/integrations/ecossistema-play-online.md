---
description: Mapa de integração do ecossistema online — aioson.com como núcleo, Play Online como runtime, apps, Business Kit e Play desktop; identidade, IA, assinaturas e serviços de plataforma
triggers: [ecossistema, aioson.com dashboard, núcleo, business kit, assinatura de app, créditos de IA, conexões LLM, serviços da plataforma, terceiros, vendedor, comissão, play-online-service]
task_types: [planning, integration, review, implementation]
agents: [product, sheldon, planner, dev, qa, architect]
---

# Ecossistema online — como tudo se integra

> **Para quem decide e para quem implementa.** Mapa das peças (aioson.com,
> Play Online, Play desktop, apps, Business Kit), de quem manda em quê, de como
> o dinheiro circula e de quais serviços o painel oferece aos apps. Cada
> afirmação aponta o arquivo onde pode ser conferida.
>
> Levantado em **2026-09-10** lendo os cinco repositórios. Boa parte do que está
> descrito como "implementado" ainda está **sem commit e sem verificação em fluxo
> real** (§10). Contrato detalhado da IA: [`play-online-ai-gateway.md`](./play-online-ai-gateway.md).

---

## 0. TL;DR

```
aioson.com (+ /dashboard)  NÚCLEO — conta, workspace, catálogo, direito por app,
                           cobrança oficial, comissão de terceiros, concessões de IA
Play Online (este repo)    RUNTIME ONLINE — instala e opera apps; no modo hospedagem
                           também é o dono da conexão LLM e do saldo de IA
Play desktop               RUNTIME LOCAL — BYOK: a chave LLM do usuário vai para o app
Business Kit               LOJA DO VENDEDOR — cobra no Stripe do vendedor e reporta ao
                           aioson.com; também é o checkout dos pacotes de IA
Apps                       consomem identidade, IA e infraestrutura; não cobram sozinhos

Regra de ouro: o painel é livre e só EXIBE estado. Quem decide direito, cobrança e
licença é o aioson.com (RULE-cloud-01, RULE-cloud-06, RULE-lpw-01).
```

A pergunta "todos os clientes que eu instalar usam a mesma conexão LLM e eu
controlo tudo" já tem resposta **para Plays hospedados** (modo hospedagem) e
**ainda não tem para Plays em VPS próprio**. O dono decidiu em 2026-09-10 pelo
gateway central alcançável pela internet (§9, D-eco-1); a entrega é a feature
`gateway-ia-central`.

---

## 1. As peças e quem manda em quê

| Peça | Repositório | Papel | Não é dono de |
|---|---|---|---|
| **aioson.com** | `C:\dev\aioson-com` (o painel é `app/dashboard/`) | Identidade (conta, `ApiToken`, sessão); workspaces (`Project`, `ProjectMember`); registro de instalações (`AiosonPlayInstallation`, `HostedPlay`, `PlayProvisioningToken`); catálogo e publicação (`ServiceApp`, releases, `targets`); direito por app (`AppSubscription`, `AppLicense`, `lib/app-entitlements.ts`); cobrança oficial (Stripe da AIOSON); comissão de terceiros (`LicenseDebit`, 10%); concessões de IA (`AiCreditIntent`, `AiCreditGrant`); notificações | runtime de apps, chave de provedor LLM, saldo de IA em uso |
| **Play Online** | `C:\dev\aioson-play-online` | Instala, atualiza e opera apps num VPS (catálogo e repositório, domínio e TLS, bancos, Auth); vincula app à instalação (`appAccess.resolve`); **modo hospedagem** (`apps/hosting`): um Play isolado por cliente, gateway de IA, ledger de respostas | decisão de direito ou cobrança; o painel mostra o que o aioson.com responde |
| **Play desktop** | `C:\dev\aioson-play` | Runtime local (Tauri); Conexões LLM do usuário injetadas no app; ProductBridge (`:5180`) com TTS, conectores e registry; gate de licença no spawn | nada do lado online |
| **Business Kit** | `C:\dev\aioson-business-kit` | Loja de **um** vendedor: vitrine, checkout no Stripe dele, webhook, outbox de eventos assinados (HMAC) para o aioson.com; checkout dos pacotes de IA (o aioson.com aponta para um único `BUSINESS_KIT_URL`) | licença (quem emite é o aioson.com), IA (o Kit não chama LLM) |
| **Apps** | ex.: `C:\dev\sistems\atentimento-pwa` (atendimento PWA, online), `C:\dev\apps\aioson-atendimento` (atendimento desktop) | Regra de negócio; consomem os serviços da plataforma | chave de provedor, cobrança, licença |

> `C:\dev\aioson-dashboard` **não** é o aioson.com/dashboard. É o "AIOSON
> Command Center", um painel local de observabilidade parado desde 2026-03-25.
> O núcleo é `C:\dev\aioson-com\app\dashboard\`.

### Por que o aioson.com é o núcleo

Todo o resto confia nele e em nada mais:

- o Play Online só instala build PAID se o aioson.com entregar o download
  (`/api/aioson-play/apps/{slug}/versions/{v}/download`, gate por app);
- o app online só abre para quem o aioson.com valida **e** for dono da instalação
  (`appAccess.resolve` → `/api/auth/validate`);
- o saldo de IA só cresce com concessão publicada pelo aioson.com (feed
  `/api/apps/ai/grants`);
- a venda do vendedor só vira licença quando o aioson.com recebe o evento
  assinado (`/api/dev/events`).

---

## 2. Três formas de rodar o mesmo app

| | Play desktop | Play Online no VPS próprio | Play Online hospedado |
|---|---|---|---|
| Quem opera a máquina | o usuário | o dono do VPS (ou quem instalou para ele) | o operador (a AIOSON primeiro; qualquer um pode operar, RULE-cloud-06) |
| Identidade do dono | Bearer aioson.com no keyring | sessão do painel + Bearer aioson.com | idem, instância criada por token de provisionamento |
| Quem abre o app | login no próprio app / aioson-auth | `PLAY_APP_CREDENTIAL` + `appAccess.resolve` (conta validada e dona da instalação) | idem |
| Operadores do app (RBAC) | Play Service aioson-auth | Auth embarcado (`requires_auth_embedded`) ou serviço Auth do painel | idem |
| **LLM** | **BYOK**: `*_API_KEY` + `AIOSON_LLM_CHAIN` no env do app | **gateway do operador pela internet** (`install.sh --ai-gateway-url https://…`): as mesmas duas envs, credencial `pac2` por prova de posse; sem a flag, o app usa config própria | **gateway do operador**: `PLAY_AI_GATEWAY_URL` + `PLAY_AI_CREDENTIAL` (`pac1`, rede privada) |
| Medição de IA | nenhuma | ledger por (conta, app): franquia + extras, imposta pelo gateway | ledger por (conta, app): franquia + extras, imposta pelo gateway |
| App PAID | gate no spawn (`/api/licenses/validate`, 72 h offline) | gate no download e na atualização; app já instalado continua servindo (RULE-lpw-09) | idem + quota de apps FREE por conta |
| Worker persistente | processo filho do Play | `workers` do manifest 2.1 (e `runtime.worker` do 2.0) **supervisionados** pelo PM2: reinício, parada por crash-loop, logs (`play-vivo`) | idem |
| Agendador (cron) | — | `schedules` do manifest 2.1: o core chama a rota do app com `PLAY_BACKGROUND_SECRET` a cada batida do marca-passo (timer systemd de 1 min), com retentativa, tempo limite e histórico em Execuções; filas em `queues` (`play-vivo`) | idem, com a batida vinda do operador |
| Domínio | localhost | Caddy + TLS no domínio do dono | `cliente.play.aioson.com` ou CNAME na borda |

O contrato do app é um só (manifest v2 em `packages/shared/src/manifest/schema-v2.ts`);
o que muda é o que cada runtime injeta. Um app bem escrito descobre o modo pelo
ambiente e nunca pergunta ao usuário (ver ordem de resolução em
[`play-online-ai-gateway.md`](./play-online-ai-gateway.md) §6).

---

## 3. Identidades e credenciais

Existem nove credenciais diferentes em circulação. Confundir duas delas é a
origem mais comum de bug de integração.

| Credencial | Formato | Emite | Guarda | Abre | Deixa de valer quando |
|---|---|---|---|---|---|
| ApiToken aioson.com | opaco | aioson.com `POST /api/app-auth/token` | painel (sessão), desktop (keyring), app (login) | APIs do aioson.com como aquela conta | revogado. **Não expira e não tem refresh** (`prisma/schema.prisma`, `ApiToken`) |
| `PLAY_APP_CREDENTIAL` | `pas1.*` | core do Play Online (`INTERNAL_API_SECRET`) | env do app | só `appAccess.resolve` | app desinstalado ou `rotate-secret` |
| `PLAY_TENANT_SERVICE_TOKEN` | `pts1.*` | hosting (`HOSTING_API_KEY`) | env do tenant | só `/ai/credentials` (rede privada) | tenant suspenso ou removido |
| `PLAY_AI_CREDENTIAL` | `pac1.*` (hospedado) / `pac2.*` (VPS) | hosting (`HOSTING_API_KEY` / `HOSTING_AI_CREDENTIAL_KEY`) | env do app | `/ai/gateway`, `/ai/usage/*`, `/ai/credentials/revoke` | reemitida para a mesma (instalação, app), revogada na desinstalação/falha/cancelamento, tenant inativo, app fora de `HOSTING_AI_SERVED_APPS` ou posse perdida na revalidação |
| Prova de posse de IA | envelope Ed25519, uso único, 300 s | aioson.com `…/by-id/{id}/ai-proof` (sessão do dono) | ninguém: viaja painel → core → gateway uma vez | só `/ai/credentials/claim` do operador endereçado | usada, vencida ou de outra audiência |
| `AIOSON_COM_OPERATOR_BEARER` | ApiToken | aioson.com | env do hosting | feed de concessões de IA | revogado |
| Credencial de vendedor | API key + HMAC | aioson.com (`/api/dashboard/seller-credentials`) | `.env` do Business Kit | `/api/dev/*` (eventos, apps, faturas) | revogada |
| JWT de operador | JWT | aioson-auth / Auth embarcado | app via `@aioson/auth-sdk` | rotas do app com `binding_id` + `permissions[]` | TTL ou `TokenRevocation` |
| Token de licença | HMAC, 72 h | aioson.com `/api/licenses/validate` | cache do desktop | spawn de app PAID offline | 72 h sem revalidar |
| Token de provisionamento | opaco, uso único | aioson.com `/api/aioson-play/provisioning-tokens` | instalador do tenant | primeira instalação sem navegador | consumido ou expirado (60 min padrão, 24 h máx.) |

Segredos que **nunca** saem do próprio processo: `INTERNAL_API_SECRET`,
`HOSTING_API_KEY`, `HOSTING_LLM_ENCRYPTION_KEY`, chaves de provedor LLM do
operador. O provisioner recusa subir tenant que as carregue
(`assertNoPrivilegedSecrets`, RULE-cloud-05).

---

## 4. IA: conexões LLM

### 4.1 Dois modelos, por design

| | Desktop — BYOK | Online — gateway do operador |
|---|---|---|
| Onde fica a chave | com o app (env) | só no hosting, cifrada |
| Quem paga o provedor | o usuário | o operador, recuperado na assinatura do app + extras |
| Quem escolhe o modelo | o usuário, por operação (10 operações validadas) | o operador (uma conexão habilitada) |
| Fallback entre provedores | sim (`AIOSON_LLM_CHAIN`) | não (G2) |
| Medição | nenhuma | respostas por (conta, app) |
| Operações | as 10 do desktop, se o app implementar | `generate`, `embed`, `memory` |
| Onde configura | `Settings → Conexões LLM` (Play desktop) | `Configurações › Conexões LLM` (painel do operador) |
| Contrato | [`ai-app-integration.md`](./ai-app-integration.md) §7.1 | [`play-online-ai-gateway.md`](./play-online-ai-gateway.md) |

Os dois coexistem. Um app que roda nos dois lugares (o atendimento, por exemplo)
resolve na ordem: gateway da plataforma → env do desktop → config própria →
IA desligada com mensagem clara.

### 4.2 O que já está pronto

Feature `play-online-service` (PRD no repo do atendimento), fases 1 a 6 em
código em quatro repositórios:

- **Play Online:** gateway, credencial `pac1`, Conexões LLM cifradas, ledger,
  feed de concessões, env de vínculo no wizard, tela do operador.
- **Atendimento PWA:** `lib/llm-router.ts` em modo gateway, reserva e
  liquidação por recibo de entrega do WhatsApp.
- **aioson.com:** intenção de compra, concessões e o feed.
- **Business Kit:** checkout dos pacotes e evento `ai_credit.purchased`.

Nada disso foi verificado ponta a ponta (§10).

### 4.3 O que falta para "todos os meus clientes usam a mesma conexão"

Depende de onde o Play do cliente roda:

- **Play hospedado no seu modo hospedagem:** funciona. Cada tenant recebe o
  `pts1`, cada app instalado recebe o `pac1`, todos usam a sua conexão e cada
  (conta, app) tem saldo próprio.
- **Play no VPS do cliente** (mesmo que você tenha instalado): funciona desde a
  `gateway-ia-central` Fase 3, com a opção A abaixo. O VPS é instalado com
  `--ai-gateway-url https://<seu gateway>`; ao instalar um app, o painel pede ao
  aioson.com uma prova de posse com a sessão do dono e o core a troca por um
  `pac2` no seu `hosting-ai`. A revalidação da posse corta a IA de instalação
  removida ou que mudou de dono.

Caminhos que foram considerados para o VPS próprio (decisão D-eco-1, **A decidida**):

| Opção | Como | Controle central | Mudança no app |
|---|---|---|---|
| **A — gateway central pela internet** (recomendada) | a mesma hosting API `/ai/*` exposta em HTTPS; o Play em VPS vinculado ao operador (pela conta/workspace no aioson.com) recebe `pac1` por um caminho de emissão que não dependa do `pts1` | sim, igual ao hospedado | nenhuma: mesmas duas envs |
| B — gateway local no core (BYOK do dono do VPS) | o core expõe o mesmo `/ai/*` com a chave do próprio dono | não: cada VPS com a sua chave | nenhuma: mesmas duas envs |
| C — não fazer | app em VPS próprio usa config própria | não | nenhuma |

A é a que atende o pedido original. Um único contrato de app vale nos três
runtimes, e o controle de custo e de saldo fica num lugar só. G6 (medição no
próprio gateway) e G8 (limite de taxa) foram fechadas antes de o gateway ir à
internet, porque aí a credencial passa a trafegar fora da rede privada do host.
B pode vir depois como caminho gratuito para quem quer a própria chave; o
contrato do app não muda.

### 4.4 Prioridade das lacunas do gateway

As lacunas G1 a G12 estão em [`play-online-ai-gateway.md`](./play-online-ai-gateway.md) §7.
**G1, G6, G8 e G9 estão fechadas** (`gateway-ia-central`). Das que ficam, em ordem de valor:

1. **G3 + G4:** visão e embeddings independentes do provedor. O atendimento já
   manda imagem do WhatsApp e usa RAG.
2. **G2:** modelo por operação e fallback. Um provedor fora do ar hoje derruba a
   IA de todos os tenants.
3. **G10:** declarar no manifest que o app usa IA da plataforma.
4. **G5, G7, G12:** STT, custo por conta e streaming.
5. **G11:** feed de concessões por operador, para operador terceiro servindo
   app de outro vendedor.

---

## 5. Assinaturas e dinheiro

### 5.1 O que é grátis e o que é pago

| Item | Regra | Evidência |
|---|---|---|
| Painel Play Online (VPS próprio) | grátis, AGPL; exige conta aioson.com para entrar | `prd-play-online-cloud.md` (Vision) |
| Play hospedado | grátis; limite de apps FREE por conta na edição do operador | CAP-cloud-free-quota, `apps/panel/lib/free-app-quota.ts` |
| App FREE | instala para qualquer conta identificada | `play-online-vps-catalog.md` §3 |
| App PAID | assinatura **do app**; direito por (app, pessoa, workspace); o painel só mostra o estado | `lib/app-entitlements.ts` (aioson-com); RULE-cloud-02, RULE-lpw-01 |
| IA incluída | franquia por (conta, app), padrão 1.000 respostas por ciclo | `usage-ledger.ts` (`DEFAULT_MONTHLY_ALLOWANCE`) |
| IA extra | pacotes `extra_500` por R$ 29,90 e `extra_1000` por R$ 39,90 (valores de referência do dono, não preço publicado) | aioson-com `lib/ai-credit-grants.ts` |
| Planos da conta aioson.com | `free`, `dev`, `cockpit`, `pro`, `business`… Valem para o catálogo do desktop (gate PRO/BUSINESS) e para quem pode vender (`dev`, `business`) | aioson-com `lib/plan-utils.ts`, `app/api/dashboard/seller-credentials/route.ts` |

A revalidação da assinatura **em execução** ficou para uma fatia seguinte
(CAP-cloud-runtime-revalidation). Hoje um app PAID já instalado continua
servindo no Play Online depois que a assinatura vence; a IA dele, não (o ledger
recebe `subscription_status`).

### 5.2 Dois canais de venda de app

```
 OFICIAL (a AIOSON vende)
   cliente ─► aioson.com POST /api/apps/{slug}/subscription ─► Stripe da AIOSON (mensal)
           ◄─ webhook ─► AppSubscription + AppLicense                (sem comissão)

 TERCEIRO (o vendedor vende)
   comprador ─► Business Kit do vendedor ─► Stripe DO VENDEDOR
              ─► webhook no Kit ─► outbox ─► aioson.com POST /api/dev/events (HMAC)
              ─► AppLicense emitida + LicenseDebit de 10% ─► fatura mensal ao vendedor
```

- Não há Stripe Connect nem repasse. A comissão depende de o vendedor reportar
  a venda (risco registrado em
  `aioson-business-kit/researchs/stripe-connect-vs-direct-commission/`).
- **Hoje terceiro não publica app público.** Desde 2026-09-01 só `role=admin`
  publica FREE/PAID público; outros publicam só PRIVATE com convite
  (aioson-com `lib/store-publish-access.ts`). A visão "terceiros vendendo no
  catálogo do Play Online" depende de reverter ou flexibilizar essa decisão
  (D-eco-3).
- O comprador precisa ter conta aioson.com com o mesmo e-mail, e ninguém envia a
  chave de licença a ele: o Kit não manda e-mail (§7).

### 5.3 Cadeia da IA extra (IF-04)

```
 1. app (backend) ─► aioson.com POST /api/apps/ai/checkout-intents   (ApiToken do titular)
                  ◄─ intentId + checkoutUrl = {BUSINESS_KIT_URL}/api/checkout?intent=…
 2. titular paga no Stripe do Kit (o Kit busca a intenção servidor a servidor)
 3. Kit: webhook só com pagamento confirmado ─► outbox ─► evento ai_credit.purchased
 4. aioson.com /api/dev/events ─► AiCreditGrant (id único, conta, app, pacote, centavos)
 5. hosting do Play Online ─► GET /api/apps/ai/grants (a cada 60 s) ─► ledger.applyGrant
```

Renovação de ciclo e ativação/inativação da assinatura chegam pelo mesmo feed
(`renewal`, `subscription_status`). Retorno do checkout no navegador **não**
credita nada.

### 5.4 De quem é a franquia

A franquia é por **(conta, app)**, e a conta é a dona do Play (claim `acc`).
Se você instalar os Plays de vários clientes sob a **sua** conta, todos dividem
uma franquia só e todos aparecem como você no aioson.com. Cada cliente precisa
da própria conta. O modo hospedagem já faz assim: `HostedPlay` é um por conta e
o token de provisionamento cria a instalação na conta do cliente. Publicar em
Plays de clientes pela agência continua deferido (CAP-cloud-agency-publish-hosted).

---

## 6. Business Kit no ecossistema

**O que é:** loja de um vendedor só, sem multi-tenant (`architecture.md`), sem
usuário além do operador (argon2 em `OPERATOR_PASSWORD_HASH`), sem LLM. O
comprador nunca instala o Kit.

**Duas funções no ecossistema:**

1. **Loja de terceiro:** vende os apps do vendedor e reporta ao aioson.com (§5.2).
2. **Checkout da IA extra:** o aioson.com manda todo comprador de pacote para um
   único `BUSINESS_KIT_URL`, na prática o Kit operado pela AIOSON (§5.3).

**Instalar o Kit pelo Play Online** é a feature `play-online-install`, em
andamento no repo do Kit. O PRD está aprovado (`.aioson/context/prd-play-online-install.md`),
mas o `project-pulse.md` pede reemissão; o estado real precisa ser confirmado lá.
O que falta para instalar:

| Bloqueio | Evidência |
|---|---|
| `manifest.json` só tem `name` e `version`; não valida no schema v2 | `aioson-business-kit/manifest.json` |
| O iframe do shell é negado (`frame-ancestors 'none'` + `X-Frame-Options: DENY`) | `next.config.mjs` |
| `.env.example` fora do formato do parser do wizard | `sheldon-enrichment-play-online-install.md` |
| `@aioson/auth-sdk` fora do registro público quebra o passo 7.5 com `requires_auth_embedded: true` | `prd-play-online-install.md` (BR-01) |
| Pipeline do Play: build antes do migrate e do `.env`, sem `prisma generate`, healthcheck que não reprova | idem, §"Problems found with the Play pipeline" |

**Oportunidade:** o painel já está logado no aioson.com com a conta do vendedor.
Ele poderia criar a credencial de vendedor e preencher o wizard do Kit sozinho.
Hoje o vendedor gera essa credencial por uma chamada no console do navegador
(`tutorials/02-conectar-stripe-e-aioson.md`).

---

## 7. Serviços que o painel oferece (ou pode oferecer) aos apps

| Serviço | Estado no Play Online | Quem precisa agora | Recomendação |
|---|---|---|---|
| Vínculo app ↔ instalação (`appAccess.resolve`) | ✅ | atendimento | manter; é a base de "quem abre o app" |
| Auth de operadores (embarcado ou serviço Auth) | ✅ | apps com equipe | publicar o `@aioson/auth-sdk` no registro (bloqueia o Kit) |
| Gateway de IA + ledger | ✅ hospedado e VPS próprio (`--ai-gateway-url`) | atendimento | §4.3 e §4.4 |
| Banco por app + backup manual | ✅ (`apps/core/src/api/routers/databases.ts`) | Kit, atendimento | backup deve levar `.env` e a chave de cifra junto (tutorial 05 do Kit) |
| Domínio + TLS | ✅ | Kit (webhook Stripe), atendimento (webhook Meta) | — |
| Segredos gerados no wizard | ✅ (parser `SECRET`/`required`) | Kit | o Kit precisa reescrever o `.env.example` |
| **Worker persistente** | ✅ entregue pela `play-vivo`: `workers` no manifest 2.1 (o `runtime.worker` do 2.0 continua reconhecido), supervisionado com crash-loop em 5 quedas/60 s e ações do dono na aba Workers (`apps/core/src/background/worker-supervisor.ts`) | atendimento (Baileys, WhatsApp por QR) | o atendimento passa a declarar o worker no manifest 2.1 |
| **Agendador (cron)** | ✅ entregue pela `play-vivo`: `schedules` no manifest 2.1, chamados pelo core com `Authorization: Bearer <PLAY_BACKGROUND_SECRET>` a cada batida do marca-passo, com política de execução perdida e de sobreposição, retentativa em 1, 5 e 30 min e a tela Execuções; filas em `queues` (`apps/core/src/background/engine.ts`, `queue-service.ts`; contrato em `play-online-vps-catalog.md` §3.3) | atendimento (`/api/cron/process-queue` a cada minuto, hoje só no `vercel.json`), Kit (`/api/jobs/process-outbox`) | os apps migram a rota do `vercel.json` para `schedules` do manifest 2.1 |
| E-mail / SMTP | ❌ (decisão da v1: recuperação de senha sem SMTP) | Kit (a licença chega ao comprador à mão) | média: "Conexão SMTP do operador" no mesmo molde da Conexão LLM, com credencial por app |
| Contrato de saúde por app | ⚠️ healthcheck não reprova a instalação; sem forma comum de `/api/health` | operador, Kit | média: separar "processo vivo" de "integração não configurada" |
| STT / TTS | ❌ | atendimento (áudio vira "[Áudio recebido]") | média: operação `transcribe` no gateway (G5) |
| Notificações do aioson.com para o dono | ❌ no painel (o desktop tem) | dono | baixa |
| Push no navegador | do próprio app (VAPID) | atendimento | manter no app |
| Global Connectors, data bindings, ProductBridge | só desktop | — | fora do Play Online (fora de escopo no PRD do Kit) |

**Padrão sugerido:** a credencial por app (`pac1`) generaliza. IA, e-mail e
transcrição podem ser serviços do operador atrás do mesmo gateway, cada um com a
própria operação, limite e medição. O app nunca recebe a credencial do
fornecedor. Isto é recomendação, não decisão.

---

## 8. aioson.com/dashboard como núcleo — o que existe e o que falta

**Existe** (`app/dashboard/`, menu em `components/app-shell.tsx`):

- workspaces (Plays pareados, funcionários, convites);
- `/dashboard/apps` com os apps instalados, assinaturas por app e "Criar meu Play";
- licenças, compras, plano da conta, freelance e serviços.

**Falta para a visão "painel grátis + apps de terceiros + IA controlada":**

| Lacuna | Efeito |
|---|---|
| Publicação pública por terceiros (hoje só admin) | terceiro não entra no catálogo do Play Online (D-eco-3) |
| Área do vendedor (credenciais, vendas, comissões, faturas) | o vendedor opera por API e pelo console do navegador |
| Consumo de IA por app e cliente (franquia, extras, histórico) | o cliente só vê o saldo dentro do app; o operador, só no banco do hosting |
| Frota do operador (tenants, status, versão) | o operador usa a CLI do hosting |
| ApiToken sem expiração e sem refresh | um token vazado vale até alguém revogar |
| `PlayNotificationPlanType` sem `PRO` | notificação por plano ignora quem é PRO |

---

## 9. Decisões pendentes (do dono)

| ID | Decisão | Opções | Recomendação |
|---|---|---|---|
| **D-eco-1** ✔ | Onde mora a IA compartilhada para Plays fora do modo hospedagem | A gateway central pela internet · B gateway local BYOK · C não fazer (§4.3) | **Decidido pelo dono em 2026-09-10: A**, para Plays hospedados e em VPS próprio. Feature `gateway-ia-central` (`.aioson/context/prd-gateway-ia-central.md`), que também fecha G6, G8 e G9 |
| D-eco-2 | Abrir o gateway a apps de terceiros | não na v1 · sim com medição no gateway · sim com a chave do vendedor | **Não na v1**: sem G6 um app de terceiro consome a sua conta sem débito; falta também a regra de quem paga o LLM do app de outro vendedor |
| D-eco-3 | Terceiros publicam app público no catálogo | manter só admin · liberar com revisão · liberar para planos `dev`/`business` | decisão do aioson.com; sem ela o eixo "terceiros vendendo" não existe |
| D-eco-4 ✔ | Como o manifest declara serviços da plataforma (IA, cron, worker) | campos novos no schema v2 · bloco `platform` pass-through · só documentação | **Decidido pela `play-vivo`: campos novos** — `manifest_schema_version` "2.1" com `schedules`, `queues` e `workers` opcionais (`packages/shared/src/manifest/background-declarations.ts`); o 2.0 instala como antes e o `runtime.worker` dele continua reconhecido |
| D-eco-5 | Conta do cliente ou conta do instalador | cada cliente com conta própria · agência instala sob a própria conta | **cada cliente com conta própria** (§5.4) |
| D-eco-6 | Comissão reportada ou Stripe Connect | manter reportada · Connect com repasse | decisão do aioson.com e do Kit; hoje a comissão depende da honestidade do vendedor |

---

## 10. Riscos verificados

Achados por leitura de código em 2026-09-10. O repositório dono resolve.

| Gravidade | Repositório | Achado | Onde |
|---|---|---|---|
| **Crítico** | aioson-com | `POST /api/workspaces` é find-or-create por slug: se o slug já existe, **de qualquer dono**, quem chama vira `MEMBER`. Como a licença de workspace vale para membros (`licenca-por-workspace`), conhecer o slug do workspace de uma empresa dá acesso aos apps pagos dela | `app/api/workspaces/route.ts:59-80` + `lib/app-entitlements.ts:107-126` |
| Alto | aioson-com | Emitir token de provisionamento não confere se quem emite é operador: qualquer conta ativa emite para o e-mail de qualquer cliente. As respostas `customer_not_found`/`customer_inactive` ainda revelam se um e-mail tem conta | `lib/play-provisioning.ts:84-137` |
| Médio | aioson-com | A intenção de compra de IA não confere se o app existe, é pago ou tem assinatura ativa do titular | `lib/ai-credit-grants.ts:51-89` |
| Médio | aioson-com | O feed de concessões autentica qualquer ApiToken e devolve as concessões em que o chamador é o vendedor; não é por instalação como o IF-04 pede (G11) | `app/api/apps/ai/grants/route.ts` |
| Médio | play-online | Contabilidade de IA cooperativa (G6); desinstalar não revoga o `pac1` (G9) | `apps/hosting/src/llm/gateway.ts`; `wizard-router.ts` |
| Médio | quatro repos | `play-online-service` inteira sem commit e sem verificação real: VPS de homologação, compra Stripe de teste, aparelho pareado | `atentimento-pwa/.aioson/context/spec-play-online-service.md` |
| Baixo | aioson-play | Os docs do desktop prometem a injeção de `AIOSON_COM_TOKEN` e o AMP por HTTP (`/amp/publish`), mas nenhum dos dois existe no código | `ai-app-integration.md` §5 e §7 vs `draft_process.rs`, `bus.rs` |
| Baixo | play-online | As envs `PLAY_*` não estão na lista canônica de env; o `injected_env` do atendimento omite `PLAY_AI_*` | `ai-app-integration.md` §5; `atentimento-pwa/manifest.json` |

---

## 11. Onde mexer

| Assunto | Repositório | Caminho |
|---|---|---|
| Gateway, ledger, Conexões LLM do operador | play-online | `apps/hosting/src/llm/*`, `apps/hosting/src/api/server.ts` |
| Env de vínculo do app, credencial `pas1` | play-online | `apps/core/src/install-wizard/wizard-router.ts`, `apps/core/src/api/routers/app-access.ts` |
| Worker declarado | play-online | `apps/core/src/api/routers/apps.ts` (`readDeclaredWorker`), `apps/core/src/background/worker-supervisor.ts` |
| Agendas, filas, marca-passo e Execuções | play-online | `apps/core/src/background/*`, `apps/core/src/api/routers/background-runs.ts`, `app-schedules.ts`, `app-queues.ts`, `apps/panel/app/(panel)/runs/page.tsx` |
| Catálogo, download e direito no painel | play-online | `apps/panel/lib/aioson-com-client.ts`, `apps/core/src/install-wizard/marketplace-client.ts` |
| Direito por app e workspace | aioson-com | `lib/app-entitlements.ts`, `app/api/aioson-play/apps/*` |
| Assinatura oficial por app | aioson-com | `app/api/apps/[slug]/subscription/route.ts`, `app/api/stripe/webhook/route.ts` |
| Eventos do vendedor, comissão | aioson-com | `app/api/dev/events/route.ts`, `lib/dev-events.ts`, `lib/ledger.ts` |
| Intenção e concessão de IA | aioson-com | `lib/ai-credit-grants.ts`, `app/api/apps/ai/*` |
| Checkout e outbox do vendedor | business-kit | `app/api/checkout/route.ts`, `lib/services/webhook/handlers.ts`, `lib/services/outbox-processor.ts` |
| Resolução de LLM do app | atentimento-pwa | `lib/llm-router.ts`, `lib/ai-usage.ts` |
| Conexões LLM BYOK | aioson-play | `src/services/auth.ts`, `src/services/llmConfig.ts`, `src-tauri/src/draft_process.rs` (`apply_llm_env`) |

---

## Atualizações deste doc

- **2026-09-10** — Criação. Levantamento cruzado de aioson-play-online,
  aioson-play, aioson-com, aioson-business-kit e atentimento-pwa. Registra o
  gateway de IA da `play-online-service`, os dois canais de venda, a cadeia da IA
  extra, o catálogo de serviços de plataforma, as decisões D-eco-1 a D-eco-6 e os
  riscos verificados.
- **2026-09-10 (b)** — D-eco-1 decidida pelo dono (opção A); aberta a feature
  `gateway-ia-central`.
