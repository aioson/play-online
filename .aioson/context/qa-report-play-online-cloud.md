---
feature: play-online-cloud
verdict: pass
verified_at: 2026-09-08T05:37:18Z
production_entry: "https://cliente.127-0-0-1.sslip.io:8443/login (Play hospedado, pela borda comum) e https://play.127-0-0-1.sslip.io/login (VPS próprio, bancada docker/dev-vps)"
---

# QA — play-online-cloud

## Verdict and blocking findings

**PASS.** Nenhum achado bloqueante.

As 15 ACs exigidas (`AC-cloud-01` a `AC-cloud-15`) e as 3 herdadas preservadas
(`AC-refound-01`, `AC-refound-04`, `AC-refound-09`) têm evidência de caminho de
produção. O QA dirigiu a aplicação real em duas formas de operar — o VPS próprio
da bancada `docker/dev-vps` e um Play hospedado atrás da borda do `docker/hosting`
— e reexecutou por conta própria as verificações materiais, em vez de aceitar o
dossiê do Dev.

O que sustenta o veredito, em uma linha cada:

- O direito a um app é decidido no aioson.com e mostrado como estado: o download
  responde 401 sem identidade, 403 `app_subscription_required` sem assinatura e
  200 com checksum quando há direito (RULE-cloud-01).
- Assinar e cancelar no aioson.com muda a linha do Catálogo do painel real na
  consulta seguinte, nos dois sentidos.
- A borda emite certificado só para host registrado, devolve "Play não
  encontrado" sem revelar tenant e serve a página de suspensão com o motivo.
- Com o modo hospedagem parado, painel e app do tenant continuam no ar; ao voltar,
  a reconciliação de boot republica as rotas dos dois tenants.
- O Bearer do dono não está em nenhuma coluna, log SSE ou trilha de auditoria da
  instância.

Achados não bloqueantes (registrados, nenhum é FAIL):

1. **Páginas da borda dependem da API de hospedagem.** Com `hosting-api` parado,
   `bloqueado.<base>` e um host desconhecido respondem `502` do Caddy em vez da
   página de suspensão (503) e da página "Play não encontrado" (404). As
   instâncias ativas continuam servindo — RULE-cloud-07 e BR-cloud-15 estão
   cumpridas —, e um 502 não revela tenant algum, então BR-cloud-12 também
   continua de pé. É degradação cosmética de um estado já degradado; vale como
   evolução, não como correção desta fatia.
2. **`rules:check --changed` acusa 20 avisos `MED`** de tamanho de arquivo/função
   e acoplamento (`apps/hosting/src/provisioner.ts` com 667 linhas lógicas,
   `install` com 213, `buildHostingApi` com 97, `AppDetailPage` com 169,
   `SettingsPage` com 216, `tutorials/index.html` com 1073). Nenhum `HIGH`:
   `RULES=OK`. Vêm de docs e process skills — ofício, não lei — e ficam como
   conselho de manutenção.
3. **Escrituração do plano atrás da entrega** (`workflow:next --complete=qa`,
   advisory de scope drift; relatório em `.aioson/context/spec-analyze-play-online-cloud.json`,
   `errors: 0`, `warnings: 1`): 25 arquivos entregues que nenhuma linha do plano
   declara. O QA abriu os que poderiam carregar comportamento não prometido e
   não achou nenhum: `apps/panel/lib/installation-store.ts` grava o
   `aiosonPlayId` que o registro headless devolveu (AC-cloud-05) e
   `apps/panel/app/(panel)/apps/[slug]/page.tsx` tira a oferta de "Atualizar"
   quando o direito da linha do Catálogo vem `expired`/`missing` (AC-cloud-02,
   BR-cloud-05); `session-store.ts`, `0021_portal_config` e
   `0022_install_session_catalog_pricing` estão nomeados na tabela de
   Engineering Controls do próprio plano. `tutorials/index.html` e
   `tutorials/caminhos-do-cliente.html` são da Simple Plan
   `tutorial-caminhos-do-cliente`, outra faixa que divide a mesma árvore de
   trabalho. Ou seja: contabilidade do plano, não comportamento à solta — a
   reconciliação das linhas de entrega é do @planner, e Gate D fechou com 0
   lacunas bloqueantes de completude.
4. **Passe visual advisory** (`verify:artifact`, `mode: advisory`,
   `blocking: false`): 1 issue (cards aninhados 5 níveis) e 12 warnings sobre o
   corpus CSS inteiro do painel (adesão a tokens 37%, 42 espaçamentos fora da
   grade de 4px, tells de geração). Sem protótipo, não existe piso a que segurar
   a implementação — o próprio relatório diz isso. O contrato visual que este PRD
   promete ("estados novos usam os componentes e tokens já existentes do painel
   v1; nenhuma composição nova") foi cumprido, e as duas páginas da borda
   declaram as duas paletas da identidade. Fica como dívida de ofício do painel,
   fora do escopo desta feature.

## CAP/AC evidence table

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-cloud-entitlement-download | AC-cloud-01 | PASS | Fronteira real do download no aioson.com simulado: sem identidade `401`; `paid-deck` com Bearer do dono e sem assinatura `403 {"error":"app_subscription_required"}`; `free-deck` com Bearer `200 content-type: application/gzip` + `x-checksum-sha256: 0dfa603f…`; após assinar, `paid-deck` `200` + `x-checksum-sha256: 0c2f182a…`. `pnpm --filter @aioson-play-online/core test` 658 passed. Painel real: o card PAID sem direito nunca oferece "Instalar" (`qa-catalog-entitlement-independent` passo 15) |
| CAP-cloud-entitlement-download | AC-cloud-02 | PASS | Quatro estados textualmente distintos observados no painel real: "Requer assinatura deste app" + link "Assine para instalar"; "Sua identidade não foi aceita" + "Entrar novamente"; "Catálogo indisponível"; "Assinatura deste app vencida" + "Assine para instalar". Nenhum aparece como catálogo vazio ou falha genérica (RULE-cloud-09). Roteiro `.aioson/context/features/play-online-cloud/browser/qa-catalog-entitlement-independent.json` (33/33 PASS) |
| CAP-cloud-app-subscription | AC-cloud-03 | PASS | `npx vitest run tests/app-entitlements.test.ts tests/app-subscription-route.test.ts tests/play-online-app-download-route.test.ts` no `C:/dev/aioson-com`: 3 arquivos, 28 testes verdes. Ida e volta ao vivo: `POST /api/apps/paid-deck/subscription` → `{"entitlement":"active"}` e o download passa a entregar o build; `DELETE` → `{"entitlement":"expired"}` e o download volta a `403 app_subscription_expired`. A linha do Catálogo no painel real acompanhou nos dois sentidos ("Assinatura deste app ativa" → "Assinatura deste app vencida") |
| CAP-cloud-catalog-free-account | AC-cloud-04 | PASS | Conta gratuita (`cliente@simulacao.test`, ws-local) vê os 3 apps elegíveis a VPS com marcação "Grátis"/"Pago" e o direito por linha; nenhum 403 de catálogo (RULE-cloud-02). `GET /api/aioson-play/apps` devolve `pricing` + `entitlement` + `subscribe_url` por app. Roteiro `qa-catalog-entitlement-independent` passos 9–15 e 32 |
| CAP-cloud-headless-first-run | AC-cloud-05 | PASS | Trilha de auditoria da instância hospedada real (`play_online.install_audit_log`) começa em `panel_provisioned` (`local-1e015973b292`, `success`, 2026-09-07 18:37:35) — sem `panel_first_run` —, seguida de `panel_login`, `wizard_started`, `domain_bind`, `install`. `installations.owner_email = cliente@simulacao.test` já gravado no provisionamento. Autorização da porta: `POST /api/provision` sem `x-internal-auth` e com segredo errado devolvem `401 {"reason":"unauthorized"}`. Enum de `action` traz `panel_provisioned`, `panel_provision_rejected`, `install_denied_quota` (migration 0023 aplicada no banco real) |
| CAP-cloud-channel-config | AC-cloud-06 | PASS | Instância com `PLAY_CHANNELS=catalog`: a navegação não tem o link "Repositório" (contagem 0), a página de apps oferece só "Instalar do Catálogo", e `GET /repository` responde "Canal indisponível nesta instalação" com "Religar o canal é uma operação de quem administra o VPS, fora do painel" (RULE-cloud-04). Roteiro `qa-hosted-tenant-independent` passos 11–17. Com o canal ligado (bancada `docker/dev-vps`), o link "Repositório" segue na navegação — AC-refound-01 intacto |
| CAP-cloud-managed-hint | AC-cloud-07 | PASS | Guia de domínio da instância hospedada: "Esta instalação responde atrás de uma borda gerenciada", "Destino da borda (CNAME) — edge.127-0-0-1.sslip.io", registro `Tipo CNAME` / `Valor edge.127-0-0-1.sslip.io` (BR-cloud-10). Roteiro `qa-hosted-tenant-independent` passos 23–27. O caminho sem destino (IP público, AC-refound-04) fica com `apps/core/tests/install-wizard/public-ip.test.ts`, `apps/core/tests/api/domains-onboarding.test.ts` e `apps/panel/tests/lib/domain-actions.test.ts`, todos verdes |
| CAP-cloud-health-version | AC-cloud-14 | PASS | Sonda autenticada na instância real pela borda: sem token `401`, token errado `401`, token certo `200 {"version":"v0.1.0-rc.2","busy":false,"components":{"database":"ok","pm2":"ok","caddy":"ok","auth_service":"ok"},"hostnames":[…]}`. `/health` em loopback dentro do container continua `{"ok":true}`. `apps/core/tests/api/installation-health.test.ts` verde |
| CAP-cloud-release-artifact | AC-cloud-08 | PASS | Perfil `image` no ar sem o modo hospedagem: container `aioson-play-image` rodando `play-online:v0.1.0-rc.1` com `org.opencontainers.image.version=v0.1.0-rc.1`; a sonda autenticada devolve `{"version":"v0.1.0-rc.1",…}` e os apps `flow-deck` e `free-deck` instalados nela (Fluxo 1 completo sobre a imagem, RULE-cloud-03) |
| CAP-cloud-hosting-provision | AC-cloud-09 | PASS | Idempotência por conta (RULE-cloud-12 / BR-cloud-16): `POST /tenants` com `account_id=local-1e015973b292` devolveu o tenant existente `{"slug":"cliente","status":"active"}` e o diretório continuou com 2 linhas e 2 containers — nenhuma instância nova. Modo hospedagem fora do ar (RULE-cloud-07 / BR-cloud-15): com `hosting-api` parado, o painel do tenant respondeu `307` e o app `200`; ao voltar, `"boot reconciliation finished" checked:2 missing:[] orphans:[] routesPublished:["cliente","bloqueado"]`. Chave do operador: `GET /tenants/cliente` sem `x-hosting-api-key` `401`, com a chave devolve a visão do tenant. Rollback por passo com falha injetada: `apps/hosting/tests/provisioner.test.ts` (46 testes) e `reconciler.test.ts` (14), verdes |
| CAP-cloud-hosting-provision | AC-cloud-10 | PASS | O cliente entra em `https://cliente.127-0-0-1.sslip.io:8443` com o mesmo login aioson.com e chega ao painel v1 (Apps, Catálogo, Domínios, Serviços, Configurações, Logs) sem nenhuma tela exclusiva de tenant; o app FREE `flow-deck` está `Online` em `flow-deck.cliente.127-0-0-1.sslip.io` e responde `200` pela borda com HTTPS. Roteiro `qa-hosted-tenant-independent` (36/36 PASS) |
| CAP-cloud-hosting-provision | AC-cloud-11 | PASS | Roteamento por host na borda real: host de tenant `307` (painel) e `200` (app); host desconhecido em HTTPS falha o handshake (nenhum certificado emitido) e em HTTP devolve `404` com a página "Play não encontrado", que não nomeia nem conta tenant algum (BR-cloud-12). `ask` do TLS sob demanda (RULE-cloud-13): `GET /edge/ask?domain=cliente.127-0-0-1.sslip.io` → `200` com `content-length: 0`; `?domain=intruso.example.com` → `404`. `apps/hosting/tests/edge-routes.test.ts` (21 testes) verde |
| CAP-cloud-hosting-provision | AC-cloud-15 | PASS | Ciclo de vida exercido de verdade pela API do operador: `resume` do tenant `bloqueado` → `{"status":"active"}`, container `Up (healthy)` em 8s e painel `200`; `suspend` com motivo → `{"status":"suspended","lastError":"pagamento em atraso"}`, container `Exited (0)` e a página de bloqueio de volta em `503`, mostrando "Este Play está suspenso", "Nenhum dado foi apagado" e o motivo do operador, com as paletas Tinta e Porcelana declaradas nos dois temas. Bancada devolvida ao estado em que estava. Remoção com confirmação explícita: `apps/hosting/tests/api-server.test.ts` (54 testes) e `provisioner.test.ts` |
| CAP-cloud-operator-config | AC-cloud-12 | PASS | A stack no ar prova a configuração por operador: `HOSTING_BASE_DOMAIN=127-0-0-1.sslip.io` (não o `play.aioson.com` do `.env.example`), `HOSTING_EDGE_TARGET=edge.127-0-0-1.sslip.io`, `HOSTING_AIOSON_COM_URL=http://marketplace:8080`, `HOSTING_FREE_APP_QUOTA=3`, `HOSTING_OPERATOR_BEARER` próprio — nenhuma linha de código alterada, e o log de boot ecoa `baseDomain: "127-0-0-1.sslip.io"`. `apps/hosting/tests/config.test.ts` (28 testes) cobre carga válida, inválida e dois operadores |
| CAP-cloud-free-quota | AC-cloud-13 | PASS | O limite do operador chegou à instância e é visível antes de qualquer download: "1 de 3 apps gratuitos da sua conta em uso" no Catálogo do Play hospedado (roteiro `qa-hosted-tenant-independent` passos 19–21). O pré-passo em `apps/panel/lib/wizard-actions.ts:165` recusa antes de `createWizardSession` — sem sessão, sem download, sem estado parcial —, emite `install_denied_quota` com limite e uso, e apps PAID não entram na contagem (RULE-cloud-10); `apps/panel/tests/lib/free-app-quota.test.ts` cobre a negação e `resolveFreeAppQuota` falha fechado em valor inválido |
| CAP-cloud-catalog-free-account | AC-refound-09 | PASS | Os estados herdados do Catálogo continuam distintos por causa: identidade recusada e indisponibilidade têm texto e saída próprios, e a lista vazia nunca é erro. `apps/panel/tests/lib/catalog-states.test.ts` e `owner-bearer.test.ts` verdes; observado no painel real nos passos 21, 22 e 27 do roteiro do Catálogo |
| CAP-cloud-channel-config | AC-refound-01 | PASS | Com a configuração no padrão (bancada `docker/dev-vps`), os dois canais seguem na navegação — "Catálogo" e "Repositório" — e a curadoria de dois canais não mudou. `apps/panel/tests/lib/channel-config.test.ts`, `two-channel-curation.test.ts`, `domain-actions.test.ts` verdes |
| CAP-cloud-managed-hint | AC-refound-04 | PASS | Sem destino de borda a instalação continua ensinando o IP público: `apps/core/tests/install-wizard/public-ip.test.ts`, `apps/core/tests/api/domains-onboarding.test.ts` e `apps/panel/tests/lib/domain-actions.test.ts` verdes nos dois modos |

CAPs `deferred` (`CAP-cloud-runtime-revalidation`, `CAP-cloud-idle-sleep`,
`CAP-cloud-dunning`, `CAP-cloud-portability`, `CAP-cloud-official-git-channel`,
`CAP-cloud-agency-publish-hosted`, `CAP-cloud-fleet-updates`) não entram nesta
fatia e não foram verificadas — decisão de produto registrada no PRD.

## Commands executed and results

- `aioson preflight . --agent=qa --feature=play-online-cloud`: PASS — `readiness: READY`, sem blockers
- `aioson prototype:check . --feature=play-online-cloud --strict`: PASS — `status: not_applicable`
- `aioson ac:test-audit . --feature=play-online-cloud --strict`: PASS — 18/18 ACs cobertas, 0 fracas, 129 testes varridos
- `aioson feature:trace . --feature=play-online-cloud --json`: PASS — `gaps: []`, 15 promessas cobertas, 11 CAPs required
- `aioson rules:check . --changed`: PASS — `RULES=OK`, 0 `HIGH`, 20 `MED` advisory sobre 103 arquivos
- `pnpm --filter @aioson-play-online/core test`: PASS (exit code 0) — 79 arquivos, 658 testes verdes, 12 pulados (e2e Caddy/CLI pré-existentes, dependem de ambiente vivo)
- `pnpm --filter @aioson-play-online/panel test`: PASS (exit code 0) — 39 arquivos, 544 testes verdes
- `pnpm --filter @aioson-play-online/hosting test`: PASS (exit code 0) — 5 arquivos, 163 testes verdes
- `pnpm typecheck`: PASS (exit code 0) — `packages/shared`, `apps/core`, `apps/panel`, `apps/portal`, `apps/hosting` limpos
- `npm test` em `C:/dev/aioson-com`: 195/196 arquivos verdes, 2342 testes passando; 20 falhas concentradas em `tests/stripe-checkout-mentoria.test.ts` — pré-existente e fora do escopo (exige MySQL local em `127.0.0.1:3306`), ver notas de regressão
- `npx vitest run tests/app-entitlements.test.ts tests/app-subscription-route.test.ts tests/play-online-app-download-route.test.ts` em `C:/dev/aioson-com`: PASS — 3 arquivos, 28 testes verdes (AC-cloud-03)
- `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-cloud/qa-catalog-entitlement-independent.json --slug=play-online-cloud --cdp=http://127.0.0.1:9222`: PASS — 33/33 passos; prova AC-cloud-01, AC-cloud-02, AC-cloud-04
- `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-cloud/qa-hosted-tenant-independent.json --slug=play-online-cloud --cdp=http://127.0.0.1:9222`: PASS — 36/36 passos; prova AC-cloud-06, AC-cloud-07, AC-cloud-10, AC-cloud-11, AC-cloud-13

Sondas de fronteira executadas à mão (todas contra a bancada no ar):

- `curl -sk https://cliente.127-0-0-1.sslip.io:8443/` → `307`; `https://flow-deck.cliente.127-0-0-1.sslip.io:8443/` → `200`
- `curl -sk https://desconhecido.127-0-0-1.sslip.io:8443/` → falha de TLS (exit 35, nenhum certificado emitido); `http://…:8080/` → `404` com a página "Play não encontrado"
- `curl -sk https://bloqueado.127-0-0-1.sslip.io:8443/` → `503` com a página de suspensão e o motivo
- `docker exec hosting-edge wget "http://hosting-api:5191/edge/ask?domain=cliente.127-0-0-1.sslip.io"` → `200`; `?domain=intruso.example.com` → `404`
- `curl -H 'Authorization: Bearer …' https://cliente.127-0-0-1.sslip.io:8443/api/health` → `200` com versão e componentes; sem token e com token errado → `401`
- `docker exec aioson-tenant-cliente curl http://127.0.0.1:5181/health` → `{"ok":true}`
- `curl -X POST https://play.127-0-0-1.sslip.io/api/provision` sem e com `x-internal-auth` errado → `401 {"reason":"unauthorized"}`
- `docker stop hosting-api` → painel do tenant `307`, app `200`; `docker start hosting-api` → reconciliação de boot republicando as rotas dos 2 tenants

## Production-path smoke

- Entry: `https://cliente.127-0-0-1.sslip.io:8443/login` — o endereço que o cliente recebe, servido pela borda comum do modo hospedagem
- Trigger: o cliente entra com a conta aioson.com (`cliente@simulacao.test`), abre o Catálogo e o guia de domínio; em paralelo, o operador chama `POST /tenants/bloqueado/suspend` e `…/resume` com `x-hosting-api-key`
- Real boundary: `POST /login` atravessa a borda até a instância isolada do cliente; `GET /install` consulta o aioson.com com o Bearer do dono; `GET /api/aioson-play/apps/{slug}/versions/{version}/download` é a fronteira que decide o direito; `POST /tenants/:slug/suspend` chega ao provisionador, que para o container e republica a rota de bloqueio na borda
- State change: a instância `cliente` responde autenticada com `version v0.1.0-rc.2` e `components` todos `ok`, com `flow-deck` instalado e `Online`; a trilha `install_audit_log` guarda `panel_provisioned → panel_login → wizard_started → domain_bind → install`; suspender levou o container de `Up (healthy)` a `Exited (0)` e gravou `lastError: "pagamento em atraso"` no diretório; retomar o trouxe de volta a `Up (healthy)` em 8 segundos
- Visible result: painel v1 idêntico ao de VPS, sem o canal Repositório e com "1 de 3 apps gratuitos da sua conta em uso"; o guia de domínio mostra o CNAME `edge.127-0-0-1.sslip.io` em vez do IP; o app do cliente responde em `https://flow-deck.cliente.127-0-0-1.sslip.io`; suspenso, o mesmo endereço passa a mostrar "Este Play está suspenso — pagamento em atraso" e um host desconhecido mostra "Play não encontrado", sem revelar tenant nenhum

## Prototype fidelity and approved deviations

Sem protótipo: nada a comparar por fidelidade. O PRD desenha o contrato visual em
prosa — "os estados novos usam os componentes e tokens já existentes do painel v1;
nenhuma composição nova é desenhada neste PRD" — e a entrega cumpre isso: os
estados de direito são cards e parágrafos do sistema já existente, o estado de
canal desligado usa a mesma moldura das outras páginas, e as duas páginas
servidas pela borda ("Play não encontrado" e "Este Play está suspenso") declaram
as duas paletas da identidade (`--tinta`/`--superficie` no escuro,
`prefers-color-scheme: light` para a Porcelana), como o PRD pede.

Nenhum desvio aprovado foi necessário.

## Prototype binding resolution

- Owner/path atual: **none** — `aioson prototype:check . --feature=play-online-cloud --strict` devolve `status: not_applicable`, "Feature explicitly declares that it has no binding prototype".
- Vínculo de identidade: `project → .aioson/context/identity.md` (Design-DNA Tinta & Ouro).
- Referências históricas excluídas, e não usadas como autoridade de entrega:
  `.aioson/briefings/painel-peles/` (prototipagem visual das peles, feature própria)
  e `.aioson/briefings/auth-servico-embarcado/` (sem protótipo por decisão do dono).
  O QA não comparou esta entrega a nenhuma delas.
- `feature:trace` confirma: `visual conformance NOT measured: no recorded prototype
  evidence for play-online-cloud — nothing to hold the implementation to`. Registrado
  aqui como resultado, não presumido.

## Engineering-control evidence and recovery result

| Controle | Evidência independente | Recuperação |
|---|---|---|
| compatibility (download) | O caminho `/api/aioson-play/apps/{slug}/versions/{version}/download` com Bearer responde `200` + `x-checksum-sha256` para FREE e para PAID com assinatura, `403` tipado sem ela e `401` sem identidade | Não exercida: nada persistente muda numa recusa — o download simplesmente não acontece |
| compatibility (lifecycle e manifest) | Suíte core inteira verde (658); o app do tenant foi instalado do mesmo build publicado e responde — contrato do app intocado (RULE-cloud-11) | n/a |
| data/schema & recovery | Banco real da instância hospedada: `apps.catalog_pricing` e `install_sessions.catalog_pricing` presentes (0020, 0022), `portal_config` existe (0021), enum de `install_audit_log.action` traz `panel_provisioned`, `panel_provision_rejected`, `install_denied_quota` (0023). O diretório do modo hospedagem guarda só `slug`, `account_id`, `account_email`, `status` — nenhum dado do cliente (RULE-cloud-08) | Migrations aditivas; nada destrutivo a reverter |
| authorization / ownership (SEC-SBD-03) | As quatro fronteiras novas negam por padrão, medidas ao vivo: `/api/provision` `401` sem e com segredo errado; `/api/health` `401` sem token e com token errado; API do hosting `401` sem `x-hosting-api-key`; `GET /edge/ask` `200` só para host registrado e `404` para desconhecido, com corpo vazio | Negado por padrão; nada a reverter |
| credential egress (Bearer do dono) | Verificado na persistência real: `install_sessions` não tem coluna de Bearer/token; `select count(*) … where message like '%Bearer%' or like '%eyJ%'` nos logs SSE do wizard → `0`; a mesma consulta no `metadata` da auditoria → `0` | Revogar a sessão do dono invalida o Bearer no aioson.com |
| validation (SEC-SBD-01) | `resolveFreeAppQuota` falha fechado (`limit: 0`) em valor inválido; `apps/hosting/tests/config.test.ts` (28) cobre entradas inválidas nomeando cada variável; `channel-config.test.ts` (8) e `free-app-quota.test.ts` verdes | Entradas rejeitadas não persistem |
| concurrency / idempotency (SEC-SBD-04) | `POST /tenants` repetido para a mesma conta devolveu o tenant existente sem criar container nem linha nova (diretório continuou com 2). Espera por `busy` na suspensão: `provisioner.test.ts` (46) | Rollback do provisionador; token consumido é irrecuperável por desenho |
| failure / retry | `docker stop hosting-api`: painel e app do tenant continuaram servindo (`307`/`200`). `docker start`: `"boot reconciliation finished" checked:2 missing:[] orphans:[] routesPublished:["cliente","bloqueado"]`. Falha injetada em cada passo: `provisioner.test.ts`, `reconciler.test.ts` | **Exercida e verde**: a reconciliação de boot republicou as rotas dos dois tenants sem intervenção, e a bancada voltou ao estado anterior |
| observability | Trilha real da instância: `panel_provisioned` no provisionamento headless, `panel_login`, `wizard_started`, `domain_bind`, `install`; `install_denied_quota` disponível no enum e emitido pelo pré-passo de quota | Trilha append-only |
| accessibility / localization | Strings novas nos dois locales com o teste de paridade verde (`catalog-states.test.ts`, `entitlement-states.test.ts` na suíte do painel); as duas páginas da borda trazem a paleta escura e o bloco `prefers-color-scheme: light`, verificado no HTML servido de verdade | Sem estado persistente |
| dependency risk | Imagem da release construída e no ar: `play-online:v0.1.0-rc.1` (perfil `image`) e `play-online:v0.1.0-rc.2` (modo hospedagem e tenants), com `org.opencontainers.image.version` gravada e consultável pela sonda; borda em `caddy:2.7.6` usando o `ask` nativo | Remover workflow/serviço; sem estado persistente |

## Regression/security notes

**Regressão.** Suítes do repositório verdes e typecheck limpo (números acima).
Os 12 testes pulados no core são e2e de Caddy/CLI pré-existentes, que dependem de
ambiente vivo e não cobrem AC desta feature.

**Cross-repo `aioson-com`.** `npm test` fecha em 2342 testes verdes e 20 falhas,
todas no mesmo arquivo `tests/stripe-checkout-mentoria.test.ts`, com a causa
explícita na saída: `Please make sure your database server is running at
127.0.0.1:3306`. É infraestrutura ausente na máquina, em superfície de mentoria
que esta feature não toca; os arquivos que citam AC-cloud-03 rodam verdes
isoladamente (28 testes). Não é regressão desta entrega.

**Segurança.** Não existe `.aioson/context/security-findings-play-online-cloud.json`
— nenhum achado de `@pentester` a adjudicar. `@tester`, `@pentester` e
`@validator` estão `enabled: false` em `agent-execution-play-online-cloud.json`,
e nenhum gatilho concreto apareceu na verificação: as quatro fronteiras novas
negam por padrão sob medição direta, o Bearer não aparece em nenhuma superfície
persistida, e a emissão de certificado segue registro de tenant, nunca requisição.

Vale registrar uma observação de operação, sem impacto nesta fatia: a página de
"Play não encontrado" e a de instância suspensa são servidas pela API de
hospedagem, então elas ficam indisponíveis (`502` do Caddy) enquanto o modo
hospedagem estiver parado. Nada vaza nesse estado e as instâncias ativas seguem
no ar; é candidato a evolução, não correção.

## Entrega ainda fora do git

`agent:done` fecha com um aviso de paridade que não muda o veredito, mas que o
dono precisa ver: **159 arquivos autorados seguem sem chegar ao git** — 106 em
`apps`, 23 em `docker`, 8 em `.aioson/qa` e mais 9 espalhados. A feature inteira
(inclusive `apps/hosting`, `docker/hosting`, `docker/release`, as migrations
0020–0023 nos três conjuntos e o workflow `release-image.yml`) vive na árvore de
trabalho. Verificado e aprovado é isto que está no disco; até um commit existir,
não há como voltar a este estado. Encaminhar ao `@committer` — ou
`aioson commit:prepare .` — antes do fechamento é a ordem natural.

## Bancada

Toda a verificação rodou contra a bancada Docker já provisionada
(`docker/dev-vps` nos perfis padrão e `image`, `docker/hosting` em simulação com
os tenants `cliente` e `bloqueado`). O QA mudou estado durante a verificação e
devolveu tudo ao ponto de partida: o marketplace simulado voltou ao modo `list`,
a assinatura de `paid-deck` foi cancelada, `hosting-api` foi reiniciado e o
tenant `bloqueado` voltou a `suspended` com o mesmo motivo ("pagamento em
atraso"). Estado final conferido igual ao inicial.
