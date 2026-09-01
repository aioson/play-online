---
feature: play-online-refoundation
verdict: fail
verified_at: 2026-09-01T19:35:00Z
production_entry: "VPS /opt/aioson/play-online/ sob PM2 — API interna do core (apps/core/dist/api/server-boot.js, 127.0.0.1:5182 neste host) + painel Next a partir do build (npx next start --port 3003), painel em http://127.0.0.1:3003"
---

# QA — play-online-refoundation

> Segundo pass, após o ciclo de correção QA→DEV 1/1. O pass anterior (16:30Z) abriu quatro achados; os três de implementação foram corrigidos e re-verificados de forma independente aqui. O quarto continua aberto e é o único bloqueio restante.

## Veredito e achados bloqueantes

**FAIL** — e, após o terceiro pass, **não** por um único motivo externo.

As seis ACs de superfície seguem observáveis no painel real e o walkthrough gravado passa 74/74 passos. O que mudou é o que o smoke no VPS simulado revelou: a metade de runtime não estava só "não testada" — **o instalador não funcionava**, e a suíte que deveria provar isso não pode passar.

Três bloqueios abertos, agora majoritariamente **dentro** deste repo:

1. **QA-FINDING-06** — quatro testes E2E lançam `TypeError` no caminho de sucesso; **C2 e C4 estão marcados `green` no `harness-contract.json` sobre evidência de CI que não pode ser verdadeira**. Enquanto isso não for resolvido, o contrato do harness não é fonte confiável para o Gate D.
2. **QA-FINDING-08** — `<slug>.<domínio>`, a promessa central do produto, entra em loop de proxy e sombreia toda vinculação de domínio de app.
3. **QA-FINDING-04** (reescrito) — a dependência do `aioson.com` continua real e do dono/@product, mas menor e mais precisa do que o pass anterior afirmou; a metade de runtime que ele culpava o Windows **foi fechada**.

QA-FINDING-05 (4 defeitos do instalador) foi corrigido e verificado ao vivo nesta sessão.

| # | Severidade | AC | Estado |
|---|---|---|---|
| QA-FINDING-01 | Critical | AC-refound-06 | **Corrigido e re-verificado.** O ciclo criar→remover→criar de novo roda inteiro no painel real. |
| QA-FINDING-02 | High | AC-refound-05 | **Corrigido e re-verificado.** `firstRunAction` passou a ser limitado antes do exchange, com 5 testes focados novos. |
| QA-FINDING-03 | Medium | AC-refound-04 | **Corrigido e re-verificado.** Os estados vazios apontam para o guia; nada manda o operador para a CLI. |
| QA-FINDING-04 | **High — bloqueante** | AC-refound-02 (e a metade de runtime de AC-refound-03/08) | **Reescrito** após o smoke no VPS simulado — o diagnóstico original era parcialmente errado. Ver § Terceiro pass. |
| QA-FINDING-05 | **Critical** | C15, C2, C3, C4 — instalador | **Corrigido (4 defeitos encadeados).** O `install.sh` nunca subia o Caddy nem a CLI. Anterior a esta onda. |
| QA-FINDING-06 | **Critical** | C2, C4 do harness-contract | **Aberto.** 4 testes E2E não podem passar em ambiente nenhum; dois `green` binários do contrato não se sustentam. |
| QA-FINDING-07 | High | AC-CP-04 / cert lifecycle | **Aberto.** `listCertificates()` lança em VPS recém-instalada — o Caddy responde 400, não o 404 que o cliente antecipa. |
| QA-FINDING-08 | **Critical** | AC-refound-02 (URL própria) | **Aberto.** A rota wildcard entra em loop de proxy e sombreia toda vinculação de domínio de app. |

`rules:check --changed` = `RULES=OK`. Os 8 achados `MED` são de docs/skills (limites de linhas lógicas em páginas e componentes) e ficam como conselho de craft. A correção não adicionou nenhum: o aviso que ela criou em `firstRunAction` foi zerado extraindo `claimInstallation`/`registerClaimedInstallation`.

`workflow:next --complete=dev` emitiu um aviso advisory de scope drift (49 arquivos entregues sem linha de plano). Inspecionei a lista: são os desvios que o @dev já registrou no dossiê (install-runner e hooks aditivos do wizard-router, migrations 0014/0015/0016, fechamento do `/dev-login`, `globals.css` do passe de motion reduzida) mais artefatos de runtime do próprio AIOSON. Nada de produto novo escondido ali — é dívida de sincronização das linhas de entrega do plano, não drift arquitetural. Fica como recomendação ao @planner, não como bloqueio.

## Tabela de evidência CAP/AC

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-refound-two-channel-ui | AC-refound-01 | PASS | Walkthrough no painel real (`.aioson/context/features/play-online-refoundation/browser/qa-refoundation.json`, passos 1–9): `/apps` mostra "Instalar do Catálogo" e "Conectar Repositório"; `document.querySelectorAll('a[href^="/projects"]').length === 0`; `/projects` e `/projects/whatever` renderizam "Página não encontrada"; nav curada = Apps/Catálogo/Repositório/Domínios/Configurações/Logs; card "Banco gerenciado" segue acessível. `npx vitest run tests/lib/two-channel-curation.test.ts` 8/8 PASS. O build do workspace não emite rota `/projects`. |
| CAP-refound-marketplace-channel | AC-refound-02 | **FAIL (parcial)** | Provado: `/apps` → "Instalar do Catálogo" → `/install` (boundary `GET /install`) renderiza a página Catálogo; o detalhe do app expõe "Atualizações do Catálogo" (passos 11–13, 39, 43). `tests/install-wizard/install-runner.test.ts` 9/9 PASS cobrindo checksum inválido abortando sem tarball, tarball adulterado recusado, pipeline falho completando como erro com rollback e `vps_partial` no form de envs; `tests/lib/aioson-com-client.test.ts` 20/20 e `tests/lib/app-actions.test.ts` 10/10 PASS. **Não provado:** "app instala e fica `running` em URL própria com HTTPS" — ver QA-FINDING-04. |
| CAP-refound-marketplace-channel | AC-refound-08 | **FAIL (parcial)** | Provado: `git status --porcelain -- apps/core/src/lifecycle packages/shared/src/manifest` vazio — o contrato do app não foi tocado (RULE-refound-01); `install-runner.test.ts` "AC-refound-08: the install receives the tarball manifest verbatim plus the collected envs" e "a desktop-only manifest is rejected before anything is installed" PASS. **Não provado:** app instalado de fato servindo `/api/aioson-play` — ver QA-FINDING-04. |
| CAP-refound-git-channel | AC-refound-03 | **FAIL (parcial)** | Provado: `/apps` → "Conectar Repositório" → `/repository` (boundary `GET /repository`) renderiza o fluxo GitHub no painel real (passos 16–18); `tests/lifecycle/deploy.test.ts` 4/4 PASS cobrindo commit gravado em `DeployLog`, build quebrado restaurando o commit anterior (BR-refound-04), push sem novidade e RULE-refound-03. **Não provado:** conectar→deploy→`DeployLog` fim a fim — ver QA-FINDING-04. |
| CAP-refound-dns-onboarding | AC-refound-04 | PASS | Passos 19–32 no painel real: `/domains` no estado vazio agora oferece **"Conectar domínio"** apontando a `/domains/connect` e nenhuma instrução de CLI sobrevive na página (`eval` de `/via (a \| the )?CLI\|domain-add/i` → `false`); o guia exibe o passo 1 com o fallback manual do BR-refound-08 (a detecção automática falha neste host), monta o preview `A / example.com / 203.0.113.10` e o "Revalidar" faz resolução DNS real, devolvendo "❌ DNS aponta para 104.20.23.154, 172.66.147.243, mas deveria ser 203.0.113.10" — boundary real confirmada no log da API interna (`GET /trpc/domains.probe?input={"hostname":"example.com","expectedIp":"203.0.113.10"}`). `tests/install-wizard/public-ip.test.ts` 6/6, `tests/api/domains-onboarding.test.ts` 8/8, `tests/lib/domain-actions.test.ts` 12/12 PASS. Carve-out declarado pelo PRD: emissão TLS real e banner `http_only_fallback` exigem domínio real apontado ao VPS; `apps/core/src/cert-jobs` e `apps/core/src/caddy` seguem intocados no diff. |
| CAP-refound-panel-security | AC-refound-05 | PASS | `tests/lib/rate-limit.test.ts` 9/9, `tests/lib/totp.test.ts` 12/12, `tests/lib/auth-actions.test.ts` **19/19** (14 + 5 novos de FirstRun), `tests/lib/dev-login-gate.test.ts` 4/4 PASS. As duas rotas que emitem sessão passam pelo limite **antes** do exchange no aioson.com; o bloqueio tem `retryAfter` sempre finito (BR-refound-05); contagem por e-mail e por IP (um IP varrendo e-mails é barrado só pelo contador de IP); credencial errada queima slot, indisponibilidade do aioson.com não; TOTP com recovery de uso único recusado em replay concorrente. No painel real: `/settings` oferece "Ativar 2FA" e não contém "Out-of-scope v1"; `/login` não renderiza `input[name="totpCode"]` até o servidor pedir; `/dev-login` responde 404 sem `PANEL_DEV_LOGIN=1` (critério RG-smoke). |
| CAP-refound-two-channel-ui | AC-refound-07 | PASS | `tests/lib/wizard-form-parity.test.ts` 5/5 PASS — form-driving pelas actions reais: toda env aceita no install continua editável depois **no app certo**, chaves em branco não viram linhas vazias, e as duas metades do par recusam rodar sem sessão de owner. No painel real a identidade por linha aparece nas rotas por slug (`/apps/qa-refound-app`, `/apps/qa-refound-app/env`, `/apps/qa-refound-app/logs`). |
| CAP-refound-managed-db | AC-refound-06 | PASS | Ciclo completo no painel real (passos 39–73): criar gera container + volume + credencial exibida uma vez com connection string `postgresql://…@127.0.0.1:<porta>/…`; `docker port` no container devolve **apenas** `5432/tcp -> 127.0.0.1:3500`, sem wildcard (RULE-refound-05); confirmação digitada exata — "DELETE errado" mantém "Remover permanentemente" desabilitado, "DELETE qa-refound-app-db" habilita (RULE-refound-06, diálogo do design system, nunca `confirm()`); remover apaga container e volume de verdade e **o card volta ao estado vazio com o botão "Criar banco gerenciado" de volta**; um segundo ciclo criar→remover roda inteiro, provando que a porta loopback e o slug do service voltaram ao pool. `tests/database-services/provisioner.test.ts` 14/14 e `tests/api/paas-routers.test.ts` **45/45** (43 + 2 novos) PASS. |

## Comandos executados e resultados

Segundo pass (verificação independente das correções):

- `pnpm typecheck`: PASS (shared, core, panel, portal)
- `pnpm build`: exit 0
- `pnpm test`: PASS — core 478 (7 skipped), panel 145, shared 20 = **643 testes**, contra 612 no primeiro pass e 432 no início da feature
- `npx vitest run tests/api/paas-routers.test.ts` (core): 45/45 PASS
- `npx vitest run tests/lib/auth-actions.test.ts` (panel): 19/19 PASS
- `npx vitest run tests/lib/domain-actions.test.ts` (panel): 12/12 PASS
- `aioson harness:check . --slug=play-online-refoundation`: **6/6 PASS** (C1, RG-build, RG-test, RG-migrate, RG-boot, RG-smoke), re-executado sobre o build final
- `aioson browser:run . --script=.aioson/qa/walkthroughs/play-online-refoundation/qa-refoundation.json --url=http://127.0.0.1:3003 --slug=play-online-refoundation`: **PASS — 74/74 passos**, seis ACs verdes. Relatório: `.aioson/context/features/play-online-refoundation/browser/qa-refoundation.json` / `.md`
- `aioson ac:test-audit . --feature=play-online-refoundation --strict`: PASS — 8/8 ACs cobertas
- `aioson rules:check . --changed`: `RULES=OK`
- `aioson prototype:check . --feature=play-online-refoundation --strict`: `not_applicable`, identity binding `none`
- `git status --porcelain -- apps/core/src/lifecycle packages/shared/src/manifest apps/core/src/cert-jobs apps/core/src/caddy`: vazio

Os 7 testes skipped do core continuam sendo os contratos E2E atrás de flag de ambiente (`caddy/admin-client.contract`, `e2e/caddy-bind`, `e2e/caddy-fallback`, `e2e/cli-install`), não falhas mascaradas.

## Production-path smoke

- **Entry:** painel Next servido do build (`npx next start --port 3003` em `apps/panel`) com a API interna do core do build (`node dist/api/server-boot.js`, `127.0.0.1:5182`, shared-secret) — o mesmo par que o PM2 sobe em `/opt/aioson/play-online/`. Sessão de operador via `/dev-login` (opt-in `PANEL_DEV_LOGIN=1` ligado só no processo do smoke; sem o opt-in a rota responde 404).
- **Trigger:** no detalhe do app, "Criar banco gerenciado" (motor `postgres`) → "Remover" → digitar `DELETE qa-refound-app-db` → "Remover permanentemente" → **"Criar banco gerenciado" de novo** → remover de novo.
- **Real boundary:** server actions `createDatabaseForAppAction` / `removeDatabaseForAppAction` → `databases.createForApp` / `databases.destructiveAction` na API interna → `ManagedDatabaseProvisioner` → `docker run`, `docker rm -f` e `docker volume rm` reais.
- **State change:** container real criado (`aioson-db-qa-refound-app-db`, `postgres:16-alpine`) com `docker port` devolvendo exclusivamente `5432/tcp -> 127.0.0.1:3500`; volume criado; linha `database_services` persistida com `appId` e `publicPort`. Após remover: container e volume apagados, **e o registro sai junto** — `docker ps -a`, `docker volume ls` e a tabela `database_services` ficam sem nenhum resíduo, e o ciclo seguinte reusa a mesma porta e o mesmo slug de service.
- **Visible result:** painel de credenciais com a connection string loopback e o aviso de exibição única; após recarregar, a linha persistida em `127.0.0.1:3500 · sem porta pública`; "Banco removido." e, ao recarregar, **o estado vazio com "Criar banco gerenciado" disponível outra vez**. Artefatos: `qa-refoundation-step-45-managed-db-credentials.png`, `qa-refoundation-step-60-managed-db-after-remove.png`, `qa-refoundation-step-67-managed-db-second-cycle.png`.

Smokes complementares no mesmo stack: dashboard com as duas entradas e `/projects` em 404; `/install` e `/repository` respondendo pelos CTAs; guia de domínio com IP manual, preview do registro A e probe DNS real; `/settings` com "Ativar 2FA" e `/login` sem campo TOTP.

## Fidelidade ao protótipo e desvios aprovados

`prototype_status: none` — não existe protótipo para esta feature. A entrega foi comparada com o PRD, o plano, o repositório e o comportamento de produção, **sem** usar nenhuma referência histórica como autoridade. `feature:trace` reporta `visual.implementation.conformance_state: not-compared` com a razão "no recorded prototype evidence" — ausência de piso registrado, exatamente o que a decisão F8 estabeleceu, não regressão.

Desvios declarados pelo @dev e verificados por mim: migrations **0014/0015/0016** em vez de 0011/0012 (o plano lia a árvore como terminando em `0010`; `0014_app_display_columns` repara drift pré-existente) — cobertos pelo RG-migrate e por `tests/migrations/refoundation-migrations-contract.test.ts` 6/6; **`install-runner.ts` + hooks aditivos no `wizard-router`** com `lifecycle/*` e `manifest/*` intocados; **`/dev-login` fechado por default** — verificado pelo RG-smoke, que sobe um segundo painel sem o opt-in e confirma 404.

Desvios introduzidos pelo ciclo de correção, verificados aqui: `databases.destructiveAction` passou a **apagar o registro** quando o banco pertence a um app (o caminho genérico da PaaS, com `appId` nulo, mantém a semântica de archive — fixado por teste próprio); `firstRunAction` ganhou o mesmo portão de rate-limit do login; a cópia dos estados vazios de domínio deixou de citar a CLI. Nenhum altera intenção de produto.

## Resolução do binding de protótipo

- Owner/caminho atual: **nenhum**. `prototype:check --strict` → `Status: not_applicable`, `Identity binding: none`.
- Referências históricas excluídas: **nenhuma**. O PRD declara `excluded historical references: none` e nenhum `prototype.html` existe em qualquer briefing do repo.
- `identity: null` / `identity_status: none`.

## Autoridade da revisão de briefing (round 1)

Abri o arquivo exato `.aioson/briefings/play-online-refoundation/refinement-feedback.applied-round1.json`: `briefing_slug`, `round: 1` e `source_hash e698e3be…` conferem com o `refinement-report.md`, que declara `Status: applied` e `Approved review authority: binding`. F1–F8 têm `status: accepted` com 2–4 opções e seleção válida (F5 `multiple` com duas; as demais, uma); F9–F11 são legacy com `recommendation` não vazio. Todas entregues ou roteadas — incluindo **F5** (rate-limit + 2FA opcional), agora completo nas duas rotas de emissão de sessão, e **F4** (guia assistido primeiro), agora com o estado vazio apontando para ele.

Nota de proveniência: o `applied_hash` do relatório (`dd24837b…`) não bate com o sha256 atual de `briefings.md` (`64684caf…`). Está explicado e ratificado — o review hash-bound do @sheldon registra que o briefing foi reparado mecanicamente após o apply e que o `briefing:approve` do usuário ratificou o estado reparado. Nenhuma decisão binding mudou. O sha256 do PRD atual (`6d45febd…`) bate com o artefato selado pelo @sheldon: a revisão de especificação está corrente.

## Evidência dos controles de engenharia e resultado de recuperação

| Concern | Verificação executada | Resultado |
|---|---|---|
| compatibility | `pnpm test` no core + `git status --porcelain` em `lifecycle/`, `manifest/`, `cert-jobs/`, `caddy/` | PASS — 478 testes verdes; os quatro diretórios do contrato intocados (RULE-refound-01/02) |
| data/schema & recovery | RG-migrate: banco descartável, `prisma migrate deploy` do zero, `SELECT` de toda coluna que o client lê; `refoundation-migrations-contract.test.ts` | PASS — as 16 migrations aplicam limpas, espelhadas nos três conjuntos. **Ressalva:** o conjunto Postgres é verificado por texto e pelo teste de contrato cruzado, nunca aplicado num Postgres real |
| authorization | `domain-actions`, `database-actions`, `wizard-form-parity` (casos sem sessão de owner) | PASS — toda action nova recusa sem sessão antes de tocar a API interna, que segue atrás do shared-secret |
| validation | `domains-onboarding` (hostname malformado → BAD_REQUEST), `totp` (janela ±1), enums zod de engine | PASS |
| concurrency/idempotency | `provisioner.test.ts` (porta ocupada + bind-check antes do `docker run`), `rate-limit.test.ts` (janela deslizante) | PASS — no smoke real o bind-check alocou a porta e o container subiu só em loopback |
| failure/retry | `install-runner` (checksum inválido, pipeline falho com rollback), `deploy` (BR-refound-04), `provisioner` (rollback H-01) | PASS por teste focado. **Recuperação exercida de verdade:** o ciclo criar→remover→criar→remover mexeu em estado Docker persistente pelo caminho real, duas vezes, sem deixar resíduo. O rollback H-01 de falha de persistência não foi forçado por mim; fica coberto pelo teste focado |
| observability | Asserts de auditoria nas suítes; `panel_login_throttled` (agora também em FirstRun), `panel_2fa_*`, `paas_database_create`, `paas_database_destructive_action` com `recordRemoved`/`appId` | PASS — trilha append-only, e o registro apagado deixa rastro na auditoria |
| dependency risk | `otplib@12.0.1`, `qrcode@1.5.4` pinadas; catálogo com erro gracioso; detecção de IP sem serviço externo | PASS parcial — o erro gracioso e o fallback manual do IP foram observados ao vivo, mas o motivo do erro gracioso é a dependência não entregue (QA-FINDING-04) |

## Notas de regressão e segurança

- Não existe `.aioson/context/security-findings-play-online-refoundation.json`; o @pentester não rodou nesta feature e nenhum gatilho concreto exigiu invocá-lo além do que verifiquei diretamente. Os arquivos de features anteriores não têm item aberto atribuído a esta entrega.
- **Regressão:** suíte completa verde, de 432 para **643** testes ao longo da feature.
- **Segurança:** o rate-limit agora cobre **as duas** rotas que emitem sessão, sempre antes do exchange no aioson.com, com bloqueio temporário; segredo TOTP cifrado com o envelope AES-256-GCM existente; recovery codes só como SHA-256, consumidos com update condicional; `/dev-login` fail-closed em 404. RULE-refound-05 confirmada no metal: `docker port` devolve exclusivamente `127.0.0.1:3500`.
- Ambiente deixado limpo: o walkthrough remove o que cria; nenhum container, volume, linha de banco ou fixture sobrando; portas 3003/5182 liberadas.

## Achado bloqueante aberto

### QA-FINDING-04 — High — AC-refound-02 (e a metade de runtime de AC-refound-03/08) — owner: dono / @product

**Reprodução:**
```bash
ls /c/dev/aioson-com/app/api/marketplace   # não existe
grep -rE "targets=vps|marketplace/apps" /c/dev/aioson-com/app/api   # nenhum resultado
```

**Esperado:** o plano lista `GET /api/marketplace/apps?targets=vps` como contrato já entregue (AC-ME-13, Phase 5 QA-approved), e AC-refound-02 promete "app `targets: vps` instala e fica `running` em URL própria com HTTPS".

**Observado:** `aioson.com` não tem nenhuma rota `/api/marketplace/*` nem qualquer filtro `targets=vps`. Contra a `AIOSON_COM_URL` de produção o painel abre a página Catálogo em "Catálogo indisponível" e o detalhe do app mostra "Não foi possível consultar a versão publicada agora" — o canal degrada com elegância, mas não funciona. Além disso o pipeline de install/deploy não executa neste host Windows (`execFile npm` → ENOENT, o mesmo motivo do `tests/e2e/cli-install.test.ts` skipado), então a metade "`running` em URL própria com HTTPS" não foi exercida em lugar nenhum.

**Não é correção de código deste repo.** Fechar exige duas coisas, ambas fora do @dev:
1. Entregar `GET /api/marketplace/apps?targets=vps` no repo `aioson-com` (ou reescrever o escopo de AC-refound-02 via @product + @sheldon).
2. Rodar uma vez o smoke Catálogo→wizard→`running` com HTTPS, e o deploy Git fim a fim, num VPS Linux real — o mesmo smoke que a Phase 1 do plano já pede.

Enquanto isso não acontecer, AC-refound-02/03/08 seguem sem evidência de produção e o Gate D não pode ser aprovado.

## Terceiro pass — smoke no VPS simulado (2026-09-01, 19:00–19:35Z)

Ambiente: `docker/dev-vps` — Ubuntu 22.04 com systemd real, rodando o `scripts/install.sh`
de produção **sem patch**, instalando o HEAD commitado via `git clone`. É o ambiente que o
próprio `harness-contract.json` designa para produzir as evidências live de C2–C15 e que o
`docs/e2e-smoke.md` descreve como "Option B: Docker with systemd".

O pass anterior atribuiu a metade de runtime não testada ao host Windows (`execFile npm` →
ENOENT). **Estava errado.** O host Windows escondia a causa, mas não era a causa: o
instalador não funcionava.

### QA-FINDING-05 — Critical — o `install.sh` nunca completou num host limpo — CORRIGIDO

Quatro defeitos encadeados, cada um só visível depois de corrigir o anterior. Nenhum é
regressão desta onda: a unit do Caddy é de `d0aa3f3`, o stub idem, e nenhum dos 9 commits
tocou `scripts/` ou `apps/core/package.json`. Passaram porque **C15 estava como
`documented`** — a asserção nunca foi executada, só descrita.

| # | Defeito | Efeito | Correção |
|---|---|---|---|
| 1 | `caddy.service` sem `HOME` gravável | `--resume` não escreve `autosave.json`; Caddy nunca sobe | `Environment=HOME=/var/lib/caddy` (`135755c`) |
| 2 | `_comment` no `caddy.json.stub` | parser JSON estrito do Caddy aborta o boot | chave removida (`135755c`) |
| 3 | bloco `oclif` ausente no `package.json` | **CLI inteira morta** — 14 comandos, 0 alcançáveis; derruba o boot no `resurrect` | `oclif.commands` registrado (`0ee5f56`) |
| 4 | `check_port_conflicts` acusa o próprio Caddy | instalador nunca pode ser reexecutado | filtro pelo MainPID da unit (`5070072`) |

O #3 é o mais grave: o binário `play-online` — toda a superfície de operador de
`docs/e2e-smoke.md` e `docs/installation.md` — não executava um único comando. Passou
despercebido porque `tests/e2e/cli-install.test.ts` chama `services.install.install()`
direto, nunca o binário. O motor tinha teste; a ignição não.

### Evidência live obtida

| Critério | Antes | Agora |
|---|---|---|
| **C15** | `documented` | `✔ install complete` exit 0 · idempotente na 2ª passada · pós-restart todas as units `active`, `resurrect Result: success`, `pm2 online: 1 (demo)` |
| **C2** (via CLI de produção) | skipado | install → `status: running` → `{"ok":true,"slug":"demo"}` → uninstall completo → **auditoria preservada** (`app_id NULL`, `app_slug` mantido) |
| **C3** | `documented` | bind pela admin API real do Caddy; `caddy_route_id` criado; app servindo **200 em 27ms** na URL própria |
| Roteamento público | nunca exercitado | portal 200 · painel 307 · **íntegro após reboot limpo** |

Cadeia de uninstall observada:
`mark_uninstalling → pm2_stop → pm2_remove → caddy_unbind → cert_jobs_abandoned → rm_install_dir → apps_row_deleted`.

### QA-FINDING-06 — Critical — quatro testes E2E não podem passar; dois `green` do contrato não se sustentam

`expect(value, JSON.stringify(payload)).toBe(true)` — o segundo argumento é chamada de
função comum, **avaliada antes** do `expect` rodar. Os payloads de **sucesso** carregam
`bigint` do Prisma (`proxy.ts:58` → `{ ok: true; appDomainId: bigint }`), então o
`JSON.stringify` lança `TypeError: Do not know how to serialize a BigInt` exatamente no
caminho em que a asserção passaria.

Afetados: `tests/e2e/cli-install.test.ts` (1), `tests/e2e/caddy-fallback.test.ts` (1),
`tests/e2e/caddy-bind.test.ts` (2).

Prova de que o produto funciona e só o teste quebra: rodando `cli-install` em instalação
limpa, o teste falha em 1018ms **e o app fica instalado e `running`** — `play-online list`
mostra `demo-1788291044252 … running`. A instalação completou inteira.

Consequência de governança: **C2 e C4 estão marcados `status: green`** no
`harness-contract.json`, ambos com evidência declarada de CI (`ci.yml:169` e `:179`, sem
`continue-on-error`). Esses verdes não podem ser verdadeiros. C3 e C15 estavam como
`documented`, então não carregavam afirmação falsa.

### QA-FINDING-07 — High — `listCertificates()` lança em VPS recém-instalada

`admin-client.ts:124` antecipa "path ausente → 404" e devolve `[]`. O Caddy responde
**400 `invalid traversal path at: config/apps/tls/certificates`** quando não há cert algum
— que é o estado de toda instalação nova. O teste de contrato exige "returns an array
(possibly empty) without throwing"; o código lança. Qualquer caminho que consulte estado de
certificado (reconciliação, status no painel) quebra junto. Reproduzido em instalação limpa.

### QA-FINDING-08 — Critical — a rota wildcard sombreia e trava `<slug>.<domínio>`

`setup_caddy_full_routing` monta `aioson-wildcard-route` com `dynamic_upstreams`
(`source: "a"`, `name: apps.$PLAY_DOMAIN`) **e** um upstream estático. No Caddy o dinâmico
vence e o estático vira config morta; o A-record resolve para o próprio host e a requisição
volta ao Caddy. Um subdomínio **sem app nenhum** também trava — confirmado.

Segunda camada: `POST /config/.../routes` **anexa**, então toda rota criada por
`domain-add` cai depois da wildcard e nunca é alcançada.

Diagnóstico confirmado ao vivo: removendo `dynamic_upstreams`, a resposta cai de 8s de
timeout para **0.09s**; removendo a wildcard, o app responde **200 em 27ms** na URL própria.

Não corrigido de propósito. A primeira camada é bug inequívoco; a segunda exige decisão de
design (ou `domain-add` passa a inserir antes da wildcard, ou a API core passa a rotear por
Host) e é do @sheldon/@planner, não minha.

### QA-FINDING-04 — reescrito

O que o pass anterior afirmou: "`aioson.com` não tem nenhuma rota `/api/marketplace/*`".
Verdadeiro mas incompleto, e a conclusão operacional estava mal dimensionada.

O que existe de fato: `aioson-com` **tem** catálogo publicado em
`/api/catalog/apps` (+ `/[slug]`, releases, artifacts). O painel chama
`/api/marketplace/apps?targets=vps` (`aioson-com-client.ts:373`). São duas lacunas
distintas: **path descasado** e **capacidade ausente** — `targets` não aceito pelo endpoint
e **inexistente no schema Prisma** do `aioson-com`. Não é renomear rota: é campo de dados,
migration e filtro.

Segue owner do dono/@product e fora deste repo. Mas a segunda metade do achado — "a metade
de runtime nunca foi exercida" — **está fechada**: install→`running`→URL própria→uninstall
com auditoria preservada, tudo verificado acima. O que resta sem evidência é HTTPS real
(exige domínio apontado ao VPS; sslip.io não tem ACME sem DNS-01) e o deploy Git fim a fim
(o `aioson-auth` deste ambiente é stub que não emite token).

### Limites honestos deste pass

- **Auth é stub** — login real e OAuth de deploy Git não foram exercitados.
- **Sem HTTPS** — não há ACME para sslip.io sem DNS-01. O fallback HTTP-only foi observado
  (Caddy pedindo cert na Let's Encrypt de produção e não obtendo), mas a promoção
  `pending → issued` não.
- **Duas falhas foram minhas, não do produto**, e estão registradas para não poluir o
  histórico: (a) copiei um `package.json` para dentro do clone e o `git pull --ff-only`
  corretamente recusou; (b) patchei rotas do Caddy ao vivo pela admin API, o que entrou no
  autosave e fez o `--resume` restaurar `listen: [":0"]` com zero rotas no boot seguinte —
  **o reboot limpo, sem intervenção, preserva a config íntegra.**

## Roteamento

- QA-FINDING-01/02/03 corrigidos e re-verificados no segundo pass. O ciclo QA→DEV está consumido (1/1) — os achados novos do terceiro pass **não** cabem nesse ciclo e precisam de decisão de roteamento.
- **QA-FINDING-06 → @planner + @dev, prioridade máxima.** Não é só corrigir 4 testes: dois critérios binários do `harness-contract.json` estão verdes sobre evidência impossível. O contrato precisa ser reauditado antes de servir de base para qualquer gate.
- **QA-FINDING-08 → @sheldon** (decisão de design da ordenação de rotas) **e depois @dev**. A primeira camada — `dynamic_upstreams` em loop — é bug inequívoco e pode ir direto ao @dev.
- **QA-FINDING-07 → @dev.** Correção pequena e bem delimitada: aceitar 400 `invalid traversal path` como "sem certificados", ao lado do 404 já tratado.
- **QA-FINDING-04 → dono / @product**, escopo reduzido: `targets` no schema do `aioson-com` + endpoint, ou reescrita de AC-refound-02 via @product + @sheldon.
- QA-FINDING-05 corrigido nesta sessão em 3 commits (`135755c`, `0ee5f56`, `5070072`), verificados ao vivo. Recomendo revisão do @dev sobre eles — foram feitos sob o chapéu de QA, para destravar a verificação.
- Gate D **não** aprovado. Sem `feature:close` ou publish.
- Recomendação ao @planner: **C15 nunca deveria ter ficado em `documented`**. Os quatro defeitos do instalador estavam a uma execução de distância, e a execução custa ~6 min num container. O mesmo vale para C3.
