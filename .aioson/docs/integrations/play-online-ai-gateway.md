---
description: Contrato de IA da plataforma para apps instalados no Play Online — gateway do operador, credencial por app, franquia e extras
triggers: [LLM, conexão LLM, conexões LLM, gateway de IA, PLAY_AI_CREDENTIAL, PLAY_AI_GATEWAY_URL, franquia de IA, créditos de IA, ai/usage, play-online-service]
task_types: [implementation, integration, planning, review]
agents: [product, sheldon, planner, dev, qa]
---

# Gateway de IA do Play Online — contrato para apps

> **Estado em 2026-09-10.** Nasceu na feature `play-online-service` (fases 3
> e 4; PRD em `C:\dev\sistems\atentimento-pwa\.aioson\context\prd-play-online-service.md`)
> e foi fechado pela feature **`gateway-ia-central`**
> (`.aioson/context/prd-gateway-ia-central.md`): medição imposta pelo próprio
> gateway, limites de taxa, matriz de recusas, revogação na desinstalação,
> seção Consumo do operador, cartão "IA da plataforma" do dono e o caminho de
> **Play em VPS próprio** (prova de posse do aioson.com → credencial `pac2`).
> Ainda **não commitado**; provado em bancada (`docker/hosting` e
> `docker/dev-vps`), não em VPS de homologação.
>
> Este doc descreve o contrato **como está no código**. Onde o código e a
> intenção divergem, a divergência aparece no §7.
>
> Visão do ecossistema inteiro (quem cobra, quem licencia, onde cada peça mora):
> [`ecossistema-play-online.md`](./ecossistema-play-online.md).

---

## 0. TL;DR

```
No Play desktop a chave do provedor vai PARA o app (env *_API_KEY +
AIOSON_LLM_CHAIN — ver ai-app-integration.md §7.1).

No Play Online a chave NUNCA sai do serviço do operador. O app recebe
uma URL e uma credencial restrita, e pede uma operação:

  PLAY_AI_GATEWAY_URL   onde fica o gateway
  PLAY_AI_CREDENTIAL    pac1.* (hospedado) ou pac2.* (VPS) — vale para
                        (conta, instalação, app)

  POST {PLAY_AI_GATEWAY_URL}/ai/gateway   generate | embed | memory
  POST {PLAY_AI_GATEWAY_URL}/ai/usage/*   balance | reserve | settle | release

Quem escolhe provedor e modelo é o operador. Quem escolhe conta e app é a
credencial, nunca o corpo da requisição. As MESMAS duas envs e as MESMAS
rotas nos dois modos (RULE-gic-03): o app não sabe onde o Play roda.

Dois caminhos até a credencial, o app não vê nenhum deles:
  hospedado  o provisioner injeta o gateway da rede privada + pts1;
             o core troca o pts1 por uma pac1.
  VPS        install.sh --ai-gateway-url https://…; o painel pede ao
             aioson.com uma prova de posse com a sessão do dono, e o core
             troca a prova por uma pac2 no gateway público do operador.
             O token de conta do dono nunca sai do Play.

Todo `generate` concedido debita uma unidade — com ou sem `reserve`.
```

---

## 1. Por que existe

O dono de um app de atendimento quer que **todo cliente instalado use a mesma
conexão LLM**, sem entregar a chave a ninguém, e quer vender a IA incluída na
assinatura com controle de consumo por cliente. O modelo do desktop ("o Play
expõe a chave, o app resolve") não serve para isso, porque:

- a instância é do cliente: uma chave injetada por env é uma chave entregue;
- não há como medir nem cortar consumo de uma chave que já está com o app;
- a mesma chave em N instâncias é um vazamento esperando acontecer.

O gateway inverte a relação: a instância apresenta uma credencial que só abre o
gateway, e o gateway fala com o provedor em nome dela.

---

## 2. Onde roda e como a credencial nasce

```
 OPERADOR (ex.: AIOSON)                          TENANT (Play de um cliente)
 ┌──────────────────────────────────┐            ┌────────────────────────────────┐
 │ apps/hosting — hosting API       │            │ Play Online (core + painel)    │
 │                                  │  1. provisiona com                          │
 │  provisioner ────────────────────┼──► PLAY_AI_GATEWAY_URL                      │
 │                                  │    PLAY_TENANT_SERVICE_TOKEN (pts1.*)       │
 │                                  │            │                               │
 │  POST /ai/credentials ◄──────────┼── 2. wizard, ao instalar um app            │
 │   (pts1 → emite pac1)            │            │   grava no env do app:        │
 │                                  │            │   PLAY_AI_GATEWAY_URL         │
 │                                  │            │   PLAY_AI_CREDENTIAL (pac1.*) │
 │  POST /ai/gateway    ◄───────────┼── 3. app instalado (backend)              │
 │  POST /ai/usage/*    ◄───────────┼──    app instalado (backend)              │
 │                                  │            └────────────────────────────────┘
 │  /admin/llm/connections ◄── painel do operador (HOSTING_ADMIN_SURFACE=true)
 │  llm_connections (chave cifrada AES-256-GCM)
 │                                  │
 │  feed de concessões (60s) ───────┼──► aioson.com GET /api/apps/ai/grants
 └──────────────────────────────────┘
```

| Passo | O que acontece | Onde |
|---|---|---|
| 1 | O provisioner sobe o container do tenant com `PLAY_AI_GATEWAY_URL` (nome do container da hosting API na rede privada do tenant) e `PLAY_TENANT_SERVICE_TOKEN` (`pts1.*`, HMAC derivado de `HOSTING_API_KEY`, com as claims conta e slug). Ele **recusa provisionar** se o env do tenant carregar a chave de hosting, o bearer do operador, `OPENAI_API_KEY`/`ANTHROPIC_API_KEY`/`OPENROUTER_API_KEY`, `HOSTING_AI_CREDENTIAL_KEY`, `HOSTING_LLM_ENCRYPTION_KEY` ou `AIOSON_COM_OPERATOR_BEARER` (`assertNoPrivilegedSecrets`) | `apps/hosting/src/provisioner.ts` (`instanceEnvArgs`, `mintTenantServiceToken`) |
| 2 | Ao instalar um app, o wizard monta o ambiente de vínculo: `PLAY_HOSTED`, `PLAY_CORE_URL`, `PLAY_APP_CREDENTIAL` (`pas1.*`) e, se o Play tem gateway, pede a credencial do app e grava `PLAY_AI_GATEWAY_URL` **só junto com** `PLAY_AI_CREDENTIAL`. Toda chamada tem prazo de 10 s; **falha no gateway não derruba a instalação**: o app sobe sem IA da plataforma e o cartão do app mostra "Sem credencial" com "Reconectar IA" | `apps/core/src/install-wizard/wizard-router.ts` (`playBindingEnv`), `apps/core/src/ai-platform/{credential-client,status}.ts` |
| 3 | O backend do app chama o gateway com a credencial | contrato abaixo |
| 4 | Desinstalar o app, falhar ou cancelar a instalação **revoga** a credencial (`POST /ai/credentials/revoke`). Gateway fora do ar: a revogação entra numa fila cifrada e é tentada a cada 10 min por até 24 h, com auditoria | `apps/core/src/ai-platform/revocation.ts`, `apps/core/src/lifecycle/uninstall.ts` |

**Caminho hospedado** — `pac1.<base64url(JSON {acc, tenant, app, inst, iat})>.<HMAC>`,
raiz derivada de `HOSTING_API_KEY`, emitida por `POST /ai/credentials`
(`{tenantToken, appSlug, installationId}`) e aceita **só na rede privada** do
host (`hosting-api:5191`).

**Caminho VPS** (IF-gic-03) — `pac2.<base64url(JSON {acc, inst, app, kind:'vps', iat})>.<HMAC>`,
raiz `HOSTING_AI_CREDENTIAL_KEY`, emitida pela superfície pública (`hosting-ai`,
atrás da borda, só HTTPS) em troca de uma **prova de posse**:

```
 painel do Play (sessão do dono)                       aioson.com
   GET core apps.aiProofTarget ─► { audience, aiosonPlayId }  (só em VPS)
   POST /api/aioson-play/installations/by-id/{id}/ai-proof  ─────►  Bearer do dono
        { app_slug, audience }                                  201 { proof, expires_at }
   core installWizard.advance / apps.reconnectAiPlatform { aiProof }   (nunca o Bearer)
        │
        ▼  gateway público do operador
   POST {PLAY_AI_GATEWAY_URL}/ai/credentials/claim
        { proof, installationId, accountId, appSlug }  ─► 201 { credential: "pac2.…" }
```

A prova é um envelope Ed25519 `{version, kid, payload, signature}` com
`typ: 'ai_gateway_proof'`, `jti`, `aioson_play_id`, `account_id`, `app_slug`,
`aud` (a origem HTTPS do gateway), `iat`, `exp` (300 s) e `email` só quando o
operador de destino vende o app. O gateway confere `kid`, assinatura, `aud`,
validade (folga de 60 s), instalação, conta e app do corpo contra a prova, a
lista de apps servidos e o `jti` (uso único). Recusas: `proof_invalid`,
`proof_expired`, `proof_reused`, `proof_wrong_audience`, `proof_mismatch`
(`detail`: `installation` | `account` | `app`), `app_not_served` — nenhuma mexe
na credencial em uso. O aioson.com responde **igual** (404
`installation_unavailable`) para instalação não registrada e de outra conta.

Nos dois caminhos o selo prova **origem**, não **permissão**: toda chamada
confere o registro `app_ai_credentials` (hash SHA-256, não revogada, instalação
e app batendo; tenant `active` no hospedado). A chave do registro é
**(instalação, app)**: reemitir aposenta só a credencial daquela instalação e
app, e duas instalações da mesma conta e app têm cada uma a sua (RULE-gic-18).
Uma superfície aceita um formato só: `pac1` na privada, `pac2` na pública.

**Revalidação da posse (RULE-gic-13)** — a cada `HOSTING_AI_REVALIDATE_MINUTES`
(padrão 60, máximo 1.440) o `hosting-api` pergunta ao aioson.com, com o bearer
do operador, em lotes de até 200 (`POST /api/aioson-play/ai-gateway/revalidate`),
se cada instalação de VPS segue ativa sob a mesma conta. `lost` revoga as
credenciais dela com `detail: ownership_lost`; aioson.com fora do ar não revoga
nada.

---

## 3. Contrato do app — `POST /ai/gateway`

### Requisição

```json
{
  "credential": "pac1....",
  "operation": "generate",
  "systemPrompt": "Você é o atendente da Lanchonete X...",
  "messages": [
    { "role": "user", "content": "Tem cachorro-quente?" }
  ]
}
```

`embed` usa `text` em vez de `messages`:

```json
{ "credential": "pac1....", "operation": "embed", "text": "Horário: 18h às 23h" }
```

`reservationId` (opcional, em `generate`) diz qual reserva cobre esta geração —
ver §4. `content` é texto ou partes tipadas `{type:'text', text}` e
`{type:'image_url', image_url:{url}}`; qualquer outra forma é 400. O corpo
inteiro tem teto de 1 MiB, recusado com 413 **antes** de autenticar.

### Operações e limites

| Operação | Uso | Conta na franquia? | Entrada máx. | Saída máx. |
|---|---|---|---|---|
| `generate` | resposta ao cliente final | **sim** (é a unidade comercial) | 24.000 caracteres (`systemPrompt` + `JSON(messages)`) | 1.024 tokens |
| `memory` | extrair um fato curto sobre o cliente | não | 8.000 caracteres | 256 tokens |
| `embed` | vetor para busca (RAG) | não | 8.000 caracteres | — |

`memory` tem teto baixo de propósito: sem ele, "memória" viraria um gerador de
texto grátis por outro nome (`gateway.ts`, `OPERATION_LIMITS`). O corpo HTTP
também é limitado pelo schema da rota (`systemPrompt` e `text` até 40.000
caracteres, até 200 mensagens).

### Resposta

`200` quando concedido:

```json
{
  "ok": true,
  "operation": "generate",
  "billable": true,
  "text": "Temos sim! ...",
  "model": "deepseek/deepseek-chat",
  "attribution": { "accountId": "...", "appSlug": "atendimento-pwa", "installationId": "..." },
  "reservationId": "..."
}
```

`embed` devolve `embedding: number[]` no lugar de `text`. `reservationId` é a
reserva que cobriu a geração (a do app, ou a que o gateway segurou).

`403` quando recusado (`429` no limite de taxa). A recusa é um resultado, não
um erro opaco, porque o app precisa dizer a coisa certa na tela:

| `reason` | Significado | O que o app faz |
|---|---|---|
| `unauthenticated` | credencial malformada ou de outro emissor | IA da plataforma indisponível; o dono usa "Reconectar IA" no cartão do app |
| `credential_revoked` | revogada, órfã, tenant não ativo, posse perdida ou app que o operador deixou de servir; o motivo vem em `detail` (`revoked`, `orphan`, `tenant_inactive`, `ownership_lost`, `app_not_served`) | idem |
| `operation_not_allowed` | operação fora da lista | bug do app |
| `input_too_large` | passou do limite da operação | encurtar histórico/contexto |
| `no_connection` | o operador não habilitou nenhuma Conexão LLM | "IA indisponível no momento", sem culpar o cliente |
| `provider_unavailable` | o provedor falhou (a unidade segurada volta) | tentar de novo com backoff limitado |
| `exhausted` | franquia e extras esgotados | **pausar só a IA**; atendimento manual continua; oferecer extras |
| `subscription_inactive` | assinatura inativa | IA desligada **mesmo com extras** (extras ficam guardados) |
| `operator_suspended` | o operador pausou a IA deste (conta, app) | "IA pausada pelo fornecedor"; atendimento manual continua |
| `rate_limited` | limite de chamadas por minuto por (instalação, app); `retryAfterSeconds` e cabeçalho `retry-after` | esperar e tentar de novo; não toca no saldo |

`400` é corpo inválido (validação Zod); `413`, corpo acima de 1 MiB.

**Matriz estado × rota (RULE-gic-14).** `embed` e `memory` seguem com a
franquia esgotada (o atendimento manual não perde busca nem contexto), mas não
com assinatura inativa nem pausa do operador. `balance`, `settle` e `release`
respondem em todo estado, menos credencial revogada — o app precisa ver o saldo
e liquidar o que já entregou.

| Estado | `generate` | `embed`/`memory` | `reserve` | `settle`/`release`/`balance` |
|---|---|---|---|---|
| ativa | 200 | 200 | 200 | 200 |
| `exhausted` | 403 | 200 | 409 | 200 |
| `subscription_inactive` | 403 | 403 | 409 | 200 |
| `operator_suspended` | 403 | 403 | 409 | 200 |
| `rate_limited` | 429 | 429 | 429 | 200 |
| `credential_revoked` | 403 | 403 | 403 | 403 |

Mensagens de recusa nunca carregam chave, credencial ou o erro cru do provedor,
que pode ecoar a chave numa URL ou header.

### O que o app **não** escolhe

Provedor, modelo, chave, conta, saldo, endpoint do provedor. O gateway usa a
**única** Conexão LLM habilitada pelo operador e devolve o `model` usado, só
para registro.

---

## 4. Franquia e extras — `POST /ai/usage/*`

Todas recebem `{ credential, reservationId?, messageRef? }`. Conta e app saem
da credencial; nunca do corpo.

A regra que organiza tudo: **reserva não é cobrança** — mas **toda geração
concedida é coberta por uma unidade**, e quem garante isso é o gateway, não o
app (RULE-gic-04, fecha G6).

```
 app decide responder
   │
   ├─ POST /ai/usage/reserve {reservationId, messageRef}
   │     franquia do ciclo primeiro, extras depois
   │     409 exhausted | subscription_inactive | operator_suspended | duplicate_message
   │
   ├─ POST /ai/gateway {operation: "generate", reservationId}
   │     o gateway vincula a geração à reserva, dentro da mesma transação
   │
   ├─ envia pelo canal (WhatsApp etc.)
   │
   ├─ recibo de ENTREGA chega ──► POST /ai/usage/settle   (débito definitivo, idempotente)
   └─ falha COMPROVADA      ──► POST /ai/usage/release  (devolve a unidade — só se
      incerteza             ──► fica reservada          nenhuma geração a usou)
```

Como o gateway cobre um `generate` concedido (OQ-4), nesta ordem:

1. a reserva viva e ainda não usada que o app mandou em `reservationId`;
2. senão, a reserva viva não usada mais antiga do mesmo (conta, app) criada nos
   últimos 120 s — é o que mantém a sequência antiga (reservar → gerar sem id →
   liquidar pelo recibo) cobrando uma unidade só;
3. senão, uma unidade nova que o próprio gateway segura (`auto_held`), pendente
   até a liquidação.

Uma reserva cobre no máximo uma geração. Falha do provedor ou qualquer recusa
desfaz o vínculo e devolve a unidade auto-segurada. **`release` de uma reserva
que já cobriu uma geração concedida responde `released` sem devolver a
unidade**: sem isso, reservar → gerar → liberar em laço seria IA sem fim.

| Rota | Faz | Idempotência |
|---|---|---|
| `balance` | devolve `allowanceTotal`, `allowanceRemaining`, `extraRemaining`, `pendingDeliveries`, ciclo, `subscriptionActive`, `exhausted`, `operatorSuspended`, e `connectionReady` (o operador tem Conexão LLM habilitada) | leitura |
| `reserve` | segura uma unidade (franquia → extra) | mesmo `reservationId` não segura duas; mesmo `messageRef` recusa com `duplicate_message` |
| `settle` | liquida por `reservationId` ou `messageRef` | recibo repetido cobra uma vez só |
| `release` | devolve extra sempre; devolve franquia só se o ciclo da reserva ainda for o atual | liberar reserva de ciclo que já virou não devolve nada |

Regras comerciais que o ledger impõe (`apps/hosting/src/llm/usage-ledger.ts`):

- Franquia padrão: **1.000 respostas por ciclo**, por (conta, app).
- Renovar **repõe, não soma**: 200 usados + 499 extras viram 1.000 + 499.
- Extras acumulam entre ciclos e só são usados depois da franquia.
- Assinatura inativa bloqueia IA nova e **preserva** os extras.
- Entrega que chega depois da renovação liquida a reserva do ciclo em que nasceu,
  sem comer a franquia nova.
- Concorrência: a transação trava a linha (`SELECT … FOR UPDATE`) por (conta, app).

### De onde vêm renovação, extras e status

O app não credita nada. O hosting puxa, a cada 60 s, um feed autenticado do
aioson.com (só liga se `AIOSON_COM_OPERATOR_BEARER` estiver definido):

```
GET {AIOSON_COM_URL}/api/apps/ai/grants?cursor=<n>&limit=100
Authorization: Bearer <credencial do operador>

{ "items": [
    { "eventId": "...", "kind": "renewal", "accountId": "...", "appSlug": "...",
      "cycleStart": "2026-09-10T00:00:00Z", "cycleEnd": "2026-10-10T00:00:00Z", "amount": 1000 },
    { "eventId": "...", "kind": "grant", "accountId": "...", "appSlug": "...", "amount": 500 },
    { "eventId": "...", "kind": "subscription_status", "accountId": "...", "appSlug": "...", "active": false }
  ],
  "nextCursor": "123" }
```

Cada `eventId` é aplicado uma vez só; o cursor só avança depois da página
inteira aplicada (`apps/hosting/src/llm/billing-events.ts`). A cadeia de
compra que alimenta esse feed está em
[`ecossistema-play-online.md`](./ecossistema-play-online.md) §5.3.

---

## 5. Superfície do operador

| Item | Regra |
|---|---|
| Tela | `Configurações › Conexões LLM` (`/settings/llm`) só aparece com `HOSTING_ADMIN_SURFACE=true`, `HOSTING_API_URL` e `HOSTING_API_KEY` no deployment do painel do operador. Num Play de cliente a rota responde 404 e o item nem entra no menu (`apps/panel/lib/nav-items.ts`, `llm-actions.ts`) |
| API | `GET/POST/PATCH/DELETE /admin/llm/connections` na hosting API, com `x-hosting-api-key`; fora do deployment administrativo responde 404, não 403 |
| Cifra | AES-256-GCM com `HOSTING_LLM_ENCRYPTION_KEY` (32+ caracteres) vindo do ambiente, nunca do banco: um dump do banco não vaza chave de provedor |
| Leitura | sempre mascarada (`••••1234`); o texto claro só sai em processo, para o gateway |
| Habilitada | **uma por vez**; habilitar uma desabilita as outras |
| Provedores | `anthropic` (Messages API) e qualquer OpenAI-compatível: `openai`, `openrouter`, `deepseek` ou `baseUrl` própria |
| Consumo | Seção na mesma tela: uma linha por (conta, app) com instalações (hospedada/VPS), franquia, extras, pendentes, último uso e estado em texto. "Pausar IA"/"Retomar IA" com confirmação (`POST /admin/ai/usage/pause|resume`) — pausar recusa com `operator_suspended` sem mexer no saldo. Nenhum prompt ou resposta é gravado nem mostrado (RULE-gic-10) |
| Apps servidos | `HOSTING_AI_SERVED_APPS` (RULE-gic-17): só esses recebem credencial e são atendidos; tirar um da lista recusa as chamadas dele como `credential_revoked` / `app_not_served` |
| Limites | `HOSTING_AI_PAIR_RATE_PER_MINUTE` (120), `HOSTING_AI_IP_RATE_PER_MINUTE` (300, rotas públicas), `HOSTING_AI_ISSUE_RATE_PER_HOUR` (10 emissões por instalação, com espera que dobra a partir de 1 min depois de 3 falhas seguidas) — fecha G8 |
| Superfície pública | `hosting-ai` (perfil `public-ai` do `docker/hosting`): sem socket do Docker, sem `HOSTING_API_KEY`, sem o bearer do operador; só as rotas de app, só HTTPS, sem CORS, credencial em query string é 400, log sem query string nem corpo. Não sobe sem ledger, limitador, política de revogação ou verificação de prova (RULE-gic-20) |

---

## 6. Como o app deve resolver IA

Um helper central, com lazy-init, na ordem abaixo. O app **sobe sem IA
nenhuma** e só falha, com mensagem clara, quando um recurso de IA é acionado.

```ts
// lib/llm/resolve.ts — ordem de resolução
export type LlmMode =
  | { kind: 'platform'; gatewayUrl: string; credential: string } // Play Online com gateway
  | { kind: 'desktop'; chain: unknown }                           // Play desktop (env *_API_KEY + AIOSON_LLM_CHAIN)
  | { kind: 'own' }                                               // config própria do app
  | { kind: 'none' };

export function resolveLlmMode(env = process.env): LlmMode {
  if (env.PLAY_AI_GATEWAY_URL && env.PLAY_AI_CREDENTIAL) {
    return { kind: 'platform', gatewayUrl: env.PLAY_AI_GATEWAY_URL, credential: env.PLAY_AI_CREDENTIAL };
  }
  if (env.AIOSON_LLM_CHAIN) return { kind: 'desktop', chain: JSON.parse(env.AIOSON_LLM_CHAIN) };
  if (hasOwnConfig()) return { kind: 'own' };
  return { kind: 'none' };
}
```

Regras:

1. **Modo plataforma vence.** A tela de configuração de LLM do app mostra
   "gerenciada pelo operador" e recusa edição (o atendimento responde
   `managedByOperator: true` e `PATCH` 403 em `app/api/settings/llm/route.ts`).
2. **Reserve antes de `generate`, mande o `reservationId`, liquide só com
   recibo de entrega.** `generate` sem reserva também debita (o gateway segura
   a unidade); mandar o id só deixa o vínculo exato sob concorrência.
3. **Nunca passe a chave do operador pelo wizard.** O `.env.example` de um app
   pode pedir a chave *do cliente* (config própria); a chave do operador só
   existe dentro do hosting.
4. **Trate as dez razões de recusa como estados de tela**, não como exceção
   genérica — `operator_suspended` e `rate_limited` não são "franquia esgotada".
5. **Liste `PLAY_AI_GATEWAY_URL` e `PLAY_AI_CREDENTIAL` em `injected_env`** do
   manifest: são injetadas pelo Play, não pedidas ao dono no wizard.

Implementação de referência: `C:\dev\sistems\atentimento-pwa` —
`lib/llm-router.ts` (`isGatewayMode`, `callAiGateway`, `routeLLMCall`),
`lib/ai-usage.ts` (cliente do ledger), `lib/squad-processor.ts` (reserva antes
de gerar), `lib/queue-worker.ts` (liquida no recibo de entrega), `lib/rag.ts`
(`embed`).

---

## 7. Lacunas conhecidas (2026-09-10)

| # | Lacuna | Efeito | Onde |
|---|---|---|---|
| ~~G1~~ | ~~Gateway só existe no **modo hospedagem**~~ | **Fechada** por `gateway-ia-central` Fase 3: VPS com `--ai-gateway-url https://…` recebe as duas envs pela prova de posse. Pendência operacional: `DEFAULT_AI_GATEWAY_URL` do `install.sh` fica vazio até o hostname oficial ser registrado | `scripts/install.sh`, `apps/hosting/src/api/public-ai-server.ts` |
| G2 | **Uma** conexão habilitada; sem modelo por operação e sem fallback | o desktop tem 10 operações e cadeia de fallback; o online tem um modelo para tudo, e o provedor fora do ar derruba a IA de todos os tenants | `connections.ts` (`resolveForGateway`) |
| G3 | **Visão** provavelmente quebrada | o limite de 24.000 caracteres conta o base64 da imagem; com conexão Anthropic, a parte `image_url` no formato OpenAI segue sem conversão | `gateway.ts` (`measureInput`, `generate`) |
| G4 | **Embeddings** só com conexão OpenAI-compatível | com Anthropic habilitada, o `embed` cai na URL da OpenAI com a chave da Anthropic e falha | `gateway.ts` (`embed`) |
| G5 | Sem `transcribe` (STT) e sem TTS | o atendimento grava áudio recebido como o texto "[Áudio recebido]" | `OPERATION_LIMITS` |
| ~~G6~~ | ~~**Contabilidade cooperativa**~~ | **Fechada** por `gateway-ia-central` Fase 1: todo `generate` concedido é coberto por uma unidade (§4) | `usage-ledger.ts` (`holdForGeneration`) |
| G7 | Sem telemetria de tokens e custo | a unidade comercial é a resposta, o custo real é o token; o operador não vê custo por conta ou app | — |
| ~~G8~~ | ~~Sem limite de taxa por credencial~~ | **Fechada** por `gateway-ia-central` Fase 1: limite por (instalação, app), por IP e de emissão (§5) | `rate-limiter.ts` |
| ~~G9~~ | ~~Desinstalar o app **não revoga** a credencial~~ | **Fechada** por `gateway-ia-central` Fase 2: desinstalação, falha e cancelamento revogam pela própria credencial, com fila de retentativa | `apps/core/src/ai-platform/revocation.ts` |
| G10 | O manifest não declara uso de IA da plataforma | o painel não avisa antes de instalar que o app depende de IA. (O `injected_env` do atendimento já lista `PLAY_AI_*`.) | `packages/shared/src/manifest/schema-v2.ts` |
| G11 | Feed de concessões é **por vendedor**, não por operador ou instalação | o aioson.com devolve as concessões em que o vendedor é quem chama; funciona enquanto operador = vendedor (AIOSON). Operador terceiro hospedando app de outro vendedor não vê as compras | aioson-com `app/api/apps/ai/grants/route.ts` |
| G12 | Sem streaming | resposta chega inteira (timeout de 28 s no cliente do atendimento) | — |

Decisões de produto que fecham G1, G2 e G6 estão em
[`ecossistema-play-online.md`](./ecossistema-play-online.md) §9.

---

## 8. Onde mexer

| Assunto | Arquivo |
|---|---|
| Credenciais `pac1`/`pac2`, registro, política, revogação | `apps/hosting/src/llm/ai-credential.ts` |
| Operações, limites, provedores, porta de entrada (`authorize`) | `apps/hosting/src/llm/gateway.ts` |
| Matriz estado × rota | `apps/hosting/src/llm/access-state.ts` |
| Limites de taxa | `apps/hosting/src/llm/rate-limiter.ts` |
| Prova de posse (verificação, uso único) | `apps/hosting/src/llm/proof-verifier.ts` |
| Revalidação da posse | `apps/hosting/src/llm/ownership-revalidator.ts`, `apps/hosting/src/aioson-com-client.ts` |
| Conexões LLM do operador, cifra, "uma habilitada" | `apps/hosting/src/llm/connections.ts` |
| Ledger (reserva, liquidação, renovação, geração, pausa) | `apps/hosting/src/llm/usage-ledger.ts`, `usage-ledger-prisma.ts` |
| Seção Consumo (agregação por conta e app) | `apps/hosting/src/llm/usage-directory.ts` |
| Feed de concessões do aioson.com | `apps/hosting/src/llm/billing-events.ts` |
| Rotas `/ai/*` de instância (as duas superfícies) | `apps/hosting/src/api/ai-routes.ts` |
| Superfície pública e emissão por prova | `apps/hosting/src/api/public-ai-server.ts`, `public-ai-boot.ts` |
| Rotas `/admin/llm/*` e `/admin/ai/usage*` | `apps/hosting/src/api/server.ts` |
| Rotas do gateway na borda | `apps/hosting/src/edge/routes.ts` (`buildPublicAiRoute`, `ensurePublicAi`) |
| Token `pts1` e guarda de segredos do tenant | `apps/hosting/src/provisioner.ts` |
| Pedido de credencial, estado do cartão, reconexão, revogação | `apps/core/src/ai-platform/` |
| Env de vínculo do app (`PLAY_*`) | `apps/core/src/install-wizard/wizard-router.ts` (`playBindingEnv`) |
| Prova de posse no painel | `apps/panel/lib/ai-gateway-proof.ts`, `apps/panel/lib/aioson-com-client.ts` (`requestAiGatewayProof`) |
| Telas | `apps/panel/components/features/AiUsageSection.tsx` (operador), `AiPlatformCard.tsx` (dono) |
| Tabelas | `apps/hosting/prisma/migrations/2026090{90001,100001,100002}_*`, `apps/core/prisma/migrations*/0025_ai_platform_revocation` |

---

## Atualizações deste doc

- **2026-09-10** — Criação, a partir do código não commitado da
  `play-online-service` (fases 1, 3 e 4) nos repositórios Play Online,
  atentimento-pwa, aioson-business-kit e aioson-com. Lacunas G1–G12 levantadas
  por leitura de código, não por teste.
- **2026-09-10** — `gateway-ia-central` (fases 1–3): medição imposta e
  `reservationId`, matriz estado × rota, `operator_suspended` e `rate_limited`,
  `detail` em `credential_revoked`, revogação pela própria credencial
  (`POST /ai/credentials/revoke`, que substitui o antigo `DELETE /ai/credentials`),
  seção Consumo, caminho VPS com prova de posse e `pac2`, revalidação da posse.
  G1, G6, G8 e G9 fechadas.
