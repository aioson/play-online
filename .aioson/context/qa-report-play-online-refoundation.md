---
feature: play-online-refoundation
verdict: fail
verified_at: 2026-09-02T23:35:00Z
production_entry: "VPS /opt/aioson/play-online/ sob PM2 — API interna do core (apps/core/dist/api/server-boot.js, 127.0.0.1:5182 neste host) + painel Next a partir do build (npx next start --port 3003), painel em http://127.0.0.1:3003"
---

# QA — play-online-refoundation

> Quarto pass, cobrindo a **Fase 6** (AC-refound-09, o Catálogo sob a identidade do dono) e reauditando os três bloqueios que o pass anterior deixou abertos. O veredito de feature continua **FAIL**, mas por motivos diferentes dos anteriores — e nenhum deles é a Fase 6.

## Veredito e achados bloqueantes

**FAIL** — a Fase 6 está completa e verificada; a metade de runtime da feature continua sem evidência de produção.

O que mudou desde o pass anterior:

- **QA-FINDING-06, 07 e 08 foram corrigidos e eu confirmei as três correções no código e nos testes focados** — não no relato do @dev. Detalhe em § Reauditoria dos bloqueios anteriores.
- **AC-refound-09 é a primeira AC desta feature com walkthrough de browser próprio**: 43/43 passos, os cinco estados observados no painel real, incluindo as duas invariantes que o Sheldon abriu (SH-01/RULE-refound-08) e a distinção 401 vs 403 que o PRD exige.

O que continua aberto e sustenta o FAIL:

1. **A metade de runtime de AC-refound-02/03/08 segue não provada.** Não por defeito novo: o `aioson-vps` deste host é um **stack nu** — `GET /config/apps/http/servers` devolve `{"srv0":{"listen":[":0"],"routes":[]}}`, `/opt/aioson/play-online/apps` está vazio e o daemon do PM2 nem estava de pé (subiu quando pedi `pm2 list`). Sem `PLAY_DOMAIN` configurado e sem app instalado, `install → running → URL própria` e a verificação ao vivo do QA-FINDING-08 não são observáveis aqui. Provisionar a VPS não é ato de QA.
2. **AC-refound-09 estado (a), a lista povoada, não tem provedor.** `/api/aioson-play/apps?targets=vps` não existe no `aioson-com` — é a OQ-5, que o próprio PRD declara `[blocking para AC-refound-09 — apenas a lista povoada]`. Verifiquei o estado (a) contra um stub que implementa o contrato fixado, o que prova o consumidor e **não** prova a integração.

| # | Severidade | AC | Estado |
|---|---|---|---|
| QA-FINDING-04 | **High — bloqueante** | AC-refound-02 / AC-refound-09 (a) | **Aberto, agora preciso e menor.** Reduzido a OQ-5: falta o endpoint no `aioson-com`. Owner: dono + @product, repo `aioson-com`. |
| QA-FINDING-06 | Critical | C2/C4 do harness-contract | **Fechado e re-verificado.** Helper `describe-result.ts` nos 4 sites + 5 testes próprios; C2 rebaixado de `green` para `documented` no contrato — que era exatamente a exigência do achado. |
| QA-FINDING-07 | High | AC-CP-04 / cert lifecycle | **Fechado e re-verificado.** `listCertificates` trata `400 invalid traversal path` com guarda estreita (`admin-client.ts:224`); outros 400 e os 500 seguem estourando. 27 testes de `admin-client` PASS. |
| QA-FINDING-08 | Critical | AC-refound-02 (URL própria) | **Corrigido no código, live ainda não observado.** Wildcard virou `static_response` 404 (`install.sh:728-739`) e `postRoute` insere em `routes/0` em vez de anexar. Não reproduzível neste host — ver bloqueio 1. |
| QA-FINDING-09 | Medium | AC-refound-09 / controle de egress | **Novo, não bloqueante.** Uma das cinco asserções de egress é vazia. Ver § Achado novo. |
| QA-FINDING-10 | Low | — | **Novo.** `/dev-login` redireciona para `localhost` fixo, trocando de origem e perdendo o cookie. Rota de dev, 404 em produção. |
| QA-FINDING-11 | Low | AC-refound-09 (c) | **Novo.** A saída de reautenticação vai a `/login` sem `?next=/install`; o dono volta ao dashboard, não ao Catálogo. |

`rules:check --changed` = **RULES=OK**, nenhum HIGH. Os 3 achados `MED` são de docs (limite de linhas lógicas): `AppDetailPage` 122, `CatalogPage` 80, `UpdateAppButton` 67. `CatalogPage` cresceu de 42 para 80 nesta fase — a cadeia de cinco ternários é legível, mas é o candidato natural a extração se a página ganhar um sexto estado. Craft, não bloqueio.

## Achado novo — QA-FINDING-09 (Medium)

O plano declara o controle de egress de credencial com esta verificação: *"`catalog-states.test.ts` assertando que as mensagens dos cinco estados não contêm o Bearer"*. Quatro das cinco asserções fazem isso de verdade — mandam o Bearer no **corpo** da resposta 401/403/503 e provam que ele não chega ao `errorMessage`. A quinta, do ramo de rede, não:

```ts
throw new Error(`connect failed while sending ${OWNER_BEARER}`.replace(OWNER_BEARER, 'x'));
```

Ela remove o Bearer da mensagem **antes** de lançá-la, então a asserção passa sem exercitar nada. Sondei o comportamento real com o mesmo erro sem a pré-limpeza:

```
errorMessage = "connect failed while sending header.payload-do-dono.assinatura"
```

O ramo de rede repassa `describe(err)` verbatim, e `install/page.tsx` **renderiza** esse texto no estado (e).

**Não é exposição de credencial no caminho entregue** — confirmei ao vivo: nos três sub-estados de indisponibilidade o painel renderiza `"fetch failed"`, `"catalog 503"` e `"unexpected catalog payload"`, só status e causa, exatamente como o controle promete. O Bearer viaja em header, nunca na URL, e o `undici` não o coloca em mensagem de erro. O defeito é o **teste**, que declara um controle que não exercita — e o arquivo já tem `truncate()` para limitar strings de terceiro, sem uso neste ramo.

- **Reprodução:** `apps/panel/tests/lib/catalog-states.test.ts`, teste `never echoes the Bearer in any failure message`, último caso.
- **Esperado:** o caso lança uma mensagem que contém o Bearer e a asserção prova que ele não sobrevive ao `errorMessage`.
- **Observado:** o caso lança uma mensagem da qual o Bearer já foi removido; a asserção é tautológica.
- **Caminhos suspeitos:** `apps/panel/tests/lib/catalog-states.test.ts`, `apps/panel/lib/aioson-com-client.ts` (ramo `catch (err)` do `fetchMarketplaceCatalog`).

## Tabela de evidência CAP/AC

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-refound-two-channel-ui | AC-refound-01 | PASS | Walkthrough anterior no painel real (`browser/qa-refoundation.json`, passos 1–9) segue válido — a Fase 6 não tocou nav nem curadoria (`git diff --stat` confina o delta a `apps/panel`, e `Sidebar.tsx`/`nav-items.ts` estão fora dele). `tests/lib/two-channel-curation.test.ts` 8/8 PASS re-executado nesta sessão. |
| CAP-refound-marketplace-channel | **AC-refound-09** | **PASS** | Walkthrough próprio de QA no painel real: `aioson browser:run --script=.aioson/qa/walkthroughs/play-online-refoundation/catalog-states.json` → **PASS 43/43**, `AC-REFOUND-09: pass` em 32 passos (`browser/qa-catalog-states.json`). Os cinco estados, cada um com boundary `GET /install -> 200`: **(a)** "RG Harness App" + "VPS parcial", e o detalhe do app com "publicada v2.0.0" e o botão "Atualizar" visível; **(b)** "Nenhum app publicado para VPS ainda" com "Catálogo indisponível" *não visível*; **(c)** "Sua identidade não foi aceita" **com** `role=link[name="Entrar novamente"]` visível; **(d)** "Sua assinatura não dá acesso ao Catálogo" **com** "Publicar pelo canal Repositório" visível e `role=link[name="Entrar novamente"]` **não visível** (BR-refound-10 — a invariante mais fácil de errar); **(e)** "Catálogo indisponível" por conexão derrubada, por 503 e por shape inesperado. RULE-refound-08: `role=button[name="Atualizar"]` **não visível** nos quatro estados sem versão-alvo, e BR-refound-11 distingue "Não foi possível consultar a versão publicada" de "Este app não aparece no Catálogo". `tests/lib/catalog-states.test.ts` 17/17, `tests/lib/owner-bearer.test.ts` 6/6, `tests/lib/aioson-com-client.test.ts` 22/22 PASS. **Escopo declarado:** o estado (a) foi verificado contra stub do contrato fixado, não contra o `aioson-com` — OQ-5. |
| CAP-refound-marketplace-channel | AC-refound-02 | **FAIL (parcial)** | Provado: a entrada do Catálogo, os avisos `vps_partial` e o update com versão-alvo nomeada, no painel real (acima). `tests/install-wizard/install-runner.test.ts` 9/9 e `tests/lib/app-actions.test.ts` 10/10 PASS. **Não provado:** "instala e fica `running` em URL própria" — o VPS deste host não tem `PLAY_DOMAIN`, rota Caddy nem app instalado. Carve-out HTTPS já era declarado pelo PRD; `running` em URL própria não é. |
| CAP-refound-marketplace-channel | AC-refound-08 | **FAIL (parcial)** | Provado: `git status --porcelain -- apps/core/src/lifecycle packages/shared/src/manifest` vazio — o contrato do app não foi tocado nesta fase (RULE-refound-01), e o delta inteiro fica em `apps/panel`. `install-runner.test.ts` PASS. **Não provado:** app instalado servindo `/api/aioson-play` de verdade. |
| CAP-refound-git-channel | AC-refound-03 | **FAIL (parcial)** | Provado: `/repository` renderiza o fluxo GitHub no painel real; `tests/lifecycle/deploy.test.ts` 4/4 PASS (BR-refound-04 incluso). **Não provado:** conectar→deploy→`DeployLog` fim a fim. |
| CAP-refound-dns-onboarding | AC-refound-04 | PASS | Evidência do pass anterior íntegra (`browser/qa-refoundation.json`, passos 19–32, com probe DNS real na API interna). Intocado pela Fase 6. `tests/api/domains-onboarding.test.ts`, `tests/install-wizard/public-ip.test.ts`, `tests/lib/domain-actions.test.ts` PASS na suíte completa desta sessão. |
| CAP-refound-panel-security | AC-refound-05 | PASS | `tests/lib/rate-limit.test.ts` 9/9, `tests/lib/totp.test.ts` 12/12, `tests/lib/auth-actions.test.ts` 19/19, `tests/lib/dev-login-gate.test.ts` 4/4 PASS re-executados. A Fase 6 tocou `app/dev-login/route.ts`: verifiquei que o portão `PANEL_DEV_LOGIN` continua fechado por default (o teste do gate cobre exatamente isso) e que a mudança só troca o esquema de cifra do Bearer pelo do login real. |
| CAP-refound-two-channel-ui | AC-refound-07 | PASS | `tests/lib/wizard-form-parity.test.ts` 5/5 PASS. Intocado pela Fase 6. |
| CAP-refound-managed-db | AC-refound-06 | PASS | Ciclo completo no painel real do pass anterior (`browser/qa-refoundation.json`, passos 39–73, com `docker port` provando bind exclusivamente loopback). `tests/database-services/provisioner.test.ts` e `tests/api/paas-routers.test.ts` PASS na suíte desta sessão. Intocado pela Fase 6. |

## Comandos executados e resultados

- `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-refoundation/catalog-states.json --url=http://127.0.0.1:3003 --slug=play-online-refoundation`: **PASS — 43/43 passos**, `AC-REFOUND-09: pass`. Relatório: `.aioson/context/features/play-online-refoundation/browser/qa-catalog-states.json` / `.md`
- `pnpm --filter @aioson-play-online/panel test`: PASS — 18 arquivos, **170 testes** (145 no pass anterior; +25 desta fase)
- `pnpm test` (workspace): PASS — core 489 (7 skipped), panel 170, shared 20 = **679 testes**
- `pnpm typecheck`: PASS (shared, core, panel, portal) · `pnpm build`: exit 0
- `aioson harness:check . --slug=play-online-refoundation`: **7/7 PASS** — C1, RG-build, RG-test, RG-migrate, RG-boot, RG-smoke e o novo **RG-catalog-states**
- `bash .aioson/context/features/.../harness/rg-catalog-states.sh`: OK, re-executado depois de eu instrumentar o stub — a instrumentação não alterou o que o critério mede
- `npx vitest run tests/caddy/admin-client.test.ts tests/helpers/describe-result.test.ts` (core): **32/32 PASS** — reauditoria de QA-FINDING-06 e 07
- `aioson ac:test-audit . --feature=play-online-refoundation --strict`: PASS — **9/9 ACs** cobertas, 0 fracas
- `aioson rules:check . --changed`: **RULES=OK** (3 `MED` de docs)
- `aioson prototype:check . --feature=play-online-refoundation --strict`: `not_applicable`, identity binding `none`
- `aioson feature:trace . --feature=play-online-refoundation --json`: `gaps: []`
- `git diff --stat -- apps/ packages/`: 8 arquivos, todos sob `apps/panel` — `apps/core` e `packages/` intocados
- Sonda de egress (arquivo temporário, removido): confirmou que o ramo de rede repassa a mensagem verbatim — base do QA-FINDING-09
- `docker exec aioson-vps curl http://127.0.0.1:2019/config/apps/http/servers`: `{"srv0":{"listen":[":0"],"routes":[]}}` — VPS sem roteamento provisionado

## Production-path smoke

- **Entry:** painel Next servido do build (`npx next start --port 3003` em `apps/panel`) com a API interna do core do build (`node dist/api/server-boot.js`, `127.0.0.1:5182`, shared-secret) e banco MariaDB real — o mesmo par que o PM2 sobe em `/opt/aioson/play-online/`. `AIOSON_COM_URL` apontado para um stub que implementa o contrato de `.aioson/docs/integrations/play-online-vps-catalog.md`, porque o provedor real não existe (OQ-5). Sessão de owner via `/dev-login` (opt-in `PANEL_DEV_LOGIN=1`; sem ele a rota é 404).
- **Trigger:** navegar a `/install` e a `/apps/rg-harness-app` com o aioson.com respondendo, em sequência, `200` com lista, `401`, `403`, `200` vazio e conexão derrubada.
- **Real boundary:** RSC de `/install` e `/apps/[slug]` → `resolveOwnerBearer` (cookie iron-session → `owner_sessions` no MariaDB → `decryptBearer` AES-256-GCM) → `fetchMarketplaceCatalog` → `GET /api/aioson-play/apps?targets=vps` com `Authorization: Bearer <…>`. O header foi capturado do lado do servidor e conferido (`Bearer ` presente); nenhum dos estados ecoa a credencial na página.
- **State change:** nenhum estado persistente novo — a fase é de leitura. O que muda por estado é a resposta do provedor, e cada uma produz uma renderização distinta, verificada por presença **e ausência** de elementos (`role=link[name="Entrar novamente"]` visível em (c) e não visível em (d) é o par que prova BR-refound-09 contra BR-refound-10).
- **Visible result:** os cinco estados do Catálogo e as três saídas do card de atualização, observados no Chromium via `browser:run`. Artefato: `qa-catalog-states-step-42-catalog-unavailable-detail.png`.

## Reauditoria dos bloqueios anteriores

Abri o código, não o dossiê:

- **QA-FINDING-06** — `apps/core/tests/helpers/describe-result.ts` existe e é usado nos três arquivos E2E afetados (`cli-install`, `caddy-bind`, `caddy-fallback`), com 5 testes próprios PASS. No `.aioson/plans/aioson-play-online/harness-contract.json`, **C2 está `documented`, não `green`** — a exigência literal do achado era parar de sustentar um `green` binário em evidência de CI impossível, e isso foi feito. C4 `green`, C3 e C15 `documented`. **Fechado.**
- **QA-FINDING-07** — `admin-client.ts:224` casa `status === 400` **e** corpo contendo `invalid traversal path`; qualquer outro 400 e os 500 continuam estourando, que era a preocupação de não alargar a guarda. 27 testes de `admin-client` PASS. **Fechado.**
- **QA-FINDING-08** — as duas camadas estão no código: `install.sh:728-739` publica a wildcard como `static_response` 404 (sem `dynamic_upstreams`, sem upstream para a API interna), e `postRoute` insere em `routes/0`. **Correção presente e coerente; comportamento live não observado** por falta de VPS provisionada. É o único dos três que não consigo fechar com evidência própria.

## Fidelidade ao protótipo e desvios aprovados

`prototype_status: none`. A entrega foi comparada com PRD, plano, repositório e comportamento de produção, sem usar referência histórica como autoridade. `feature:trace` → `visual.implementation.conformance_state: not-compared`, razão "no recorded prototype evidence" — ausência de piso registrado, decisão F8, não regressão.

Desvio novo declarado pelo @dev nesta fase e verificado por mim: **`app/dev-login/route.ts` passou a selar o Bearer com `encryptBearer`** (HKDF + AES-256-GCM, campos base64) em vez da cifra à mão com chave crua e campos hex. Confirmei que o registro antigo de fato não abria com `decryptBearer` e que o defeito estava mascarado pelo `catch {}` do `settings/page.tsx` — a Fase 6 é o primeiro código que lê esse Bearer numa página. A rota está fora do Implementation Delta, mas é dev-only, segue 404 sem `PANEL_DEV_LOGIN=1`, e não altera intenção de produto. **Aceito.**

Fronteira declarada pelo @dev e confirmada: o gate do layout `(panel)` redireciona a `/login` antes de `/install` quando a sessão do painel expira, então o estado (c) observável em produção vem do 401 do `aioson-com` ou de um Bearer que não decifra. Verifiquei que `/login` renderiza o formulário mesmo com sessão ativa — a saída de reautenticação do estado (c) é real, não um laço.

## Resolução do binding de protótipo

- Owner/caminho atual: **nenhum**. `prototype:check --strict` → `Status: not_applicable`, `Identity binding: none`.
- Referências históricas excluídas: **nenhuma**.

## Evidência de controles de engenharia

- **credential egress** (linha do plano para a Fase 6): `owner-bearer.ts` decifra no ponto de uso e devolve por valor, sem persistir nem logar; nenhuma das quatro causas de falha carrega o segredo (`owner-bearer.test.ts` serializa o resultado inteiro e confere). Ao vivo, os três sub-estados de indisponibilidade renderizam só `"fetch failed"`, `"catalog 503"` e `"unexpected catalog payload"`. **Controle satisfeito no produto; sua verificação declarada está parcialmente vazia — QA-FINDING-09.**
- **compatibility** (RULE-refound-01/02): `apps/core` e `packages/` intocados no diff; suíte core 489 PASS. **OK.**
- **dependency risk:** nenhuma dependência nova entrou na Fase 6 (`apps/panel/package.json` fora do diff). O acoplamento ao `aioson-com` é o esperado e está fixado em contrato, com `AIOSON_COM_URL` configurável — foi assim que consegui exercitar os cinco estados. **OK.**
- **Recovery:** sem estado persistente novo; revogar a sessão do dono invalida o Bearer na origem. Não há o que reverter.

## Caminho para o PASS

Nenhum item abaixo é trabalho de @dev neste repo, e é por isso que este FAIL **não** abre ciclo de correção:

1. **OQ-5 — endpoint no `aioson-com`** (dono + @product): `GET /api/aioson-play/apps?targets=vps` com auth por Bearer, campo `targets` no schema e o filtro de plano. Contrato pronto em `.aioson/docs/integrations/play-online-vps-catalog.md`, agora com 401 e 403 separados na tabela de erros. Fecha AC-refound-09 (a) fim a fim e destrava AC-refound-02.
2. **VPS Linux provisionada** (dono/infra): `install.sh` com `PLAY_DOMAIN`, um app instalado e um domínio vinculado. Fecha a metade de runtime de AC-refound-02/03/08 e permite observar ao vivo a correção do QA-FINDING-08 — wildcard devolvendo 404 limpo e a rota do app à frente do catch-all.
3. **QA-FINDING-09** (Medium, @dev — correção de uma linha): reescrever o caso de rede para lançar a mensagem com o Bearer de verdade, e decidir se `describe(err)` no ramo de rede passa por `truncate()`.

Os itens 1 e 2 são os mesmos do pass anterior, e continuam com os mesmos donos. O item 3 é novo e pequeno.
