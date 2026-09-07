---
feature: panel-login-config
verdict: pass
verified_at: 2026-09-07T04:27:18Z
production_entry: https://play.<dominio>/ — a raiz do painel Next.js servida pelo Caddy (no dev-vps, https://play.127-0-0-1.sslip.io/), que decide entre /firstrun e /login
---

# QA Report — panel-login-config

## Verdict and blocking findings

**PASS.** Nenhum achado bloqueante.

As duas capacidades exigidas foram exercitadas no caminho de produção: o login
real do painel troca a credencial contra a base de `AIOSON_COM_URL` e cria
sessão de dono, e o `/dev-login` deixou de existir no build — não por variável
de ambiente, mas por ausência da rota.

O que foi verificado de forma independente, e não aceito do dossiê do DEV:

- o teste do AC-plc-01 foi submetido a um **mutante** (a linha da correção
  revertida). Ele reprova. A asserção não é tautológica: ela mede a URL que o
  cliente real bate, não o argumento passado ao construtor;
- o roteiro de navegador é **meu**, escrito a partir do snapshot da árvore de
  acessibilidade, com meus próprios ids e boundaries — não é replay do roteiro
  do DEV;
- a prova de que a credencial foi trocada com o mock (e não com o aioson.com)
  não é o sucesso do login, é a **impressão digital do emissor**: o `user_id`
  gravado na auditoria é `local-778d4532ca32`, que é exatamente
  `local-` + `sha256("dono@simulacao.test")[0:12]`, a derivação de
  `issueBearer` no marketplace simulado. O aioson.com nunca emitiria um id
  nesse formato;
- a ausência da rota foi confirmada no **bundle de produção efetivamente
  servido** no dev-vps, não no repositório.

Achado não-bloqueante (Baixo), registrado como conselho: ver
[Observação de baixo impacto](#observação-de-baixo-impacto-não-bloqueante).

## CAP/AC evidence table

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-plc-configurable-base | AC-plc-01 | PASS | `npx vitest run tests/lib/auth-actions.test.ts` — `BR-plc-01: com AIOSON_COM_URL a troca de credencial vai para essa base` afirma `http://marketplace:8080/api/app-auth/token`; `BR-plc-02: sem a variável o destino de produção continua o aioson.com` afirma `https://aioson.com/api/app-auth/token`. Os dois ramos medem a URL que o cliente **real** bate (`vi.importActual` + `fetch` injetado), não o argumento do construtor. **Mutante:** revertida a linha `baseURL: process.env.AIOSON_COM_URL` em `apps/panel/lib/auth-actions.ts:65-67`, `BR-plc-01` reprova (`1 failed \| 20 passed`); restaurada, verde de novo (23/23). Default de produção preservado em `aioson-com-client.ts:68` (`opts.baseURL ?? DEFAULT_BASE_URL`) |
| CAP-plc-configurable-base | AC-plc-02 | PASS | Smoke real no dev-vps, roteiro próprio `.aioson/qa/walkthroughs/panel-login-config/qa-porta-de-entrada.json` (14/14 steps ok, `AC-PLC-02: pass` steps 7-12) — relatório `.aioson/context/features/panel-login-config/browser/qa-porta-de-entrada.md`. Boundary capturado: `POST https://play.127-0-0-1.sslip.io/login → 303`. Sessão persistida (sobrevive ao `reload` em `/apps`). **Prova de que a base foi o mock:** `install_audit_log` registra `panel_login / local-778d4532ca32 / success / 2026-09-07 04:22:30` — o id que só o `issueBearer` do marketplace simulado produz (`local-` + `sha256(email)[0:12]`, re-derivado por mim). Rate-limit e 2FA são os de produção (mesmo `loginAction`, sem desvio) |
| CAP-plc-retire-dev-login | AC-plc-03 | PASS | **Ausência no bundle de produção servido** (`/opt/aioson/play-online-src/apps/panel/.next` no dev-vps): `grep -rl "dev-login" .next/server .next/static` → zero arquivos; `routes-manifest.json` e `app-path-routes-manifest.json` → `0` ocorrências. **Runtime:** `GET /dev-login` → `404` (boundary capturado no roteiro, step 0), página "Página não encontrada" do painel, **sem redirect e sem sessão** — o passo seguinte (`GET /apps`) devolve ao `/login` (steps 2-3). **Trava de regressão:** `apps/panel/tests/lib/dev-login-absent.test.ts` (2 testes verdes) reprova a reintrodução do segmento de rota e qualquer arquivo de `app/`, `lib/` ou `components/` que volte a citar `PANEL_DEV_LOGIN` |
| CAP-plc-retire-dev-login | AC-plc-04 | PASS | `docker/dev-vps/README.md` ganhou a seção **"Como entrar no painel"**, com a tabela de estados (`/firstrun` sem dono → `/login` reivindicado → `/apps` com sessão), o aviso de repetir o mesmo e-mail e o procedimento de reset de um claim antigo do `dev-login`. Exercitado: `GET /` → `307` → `/login`, com o botão "Entrar" visível (roteiro, `AC-PLC-04: pass` steps 4-6). Sequenciamento de RULE-plc-03 respeitado: a Fase 1 (login real) foi entregue e provada antes de a Fase 2 remover o atalho. `.env` do dev-vps tem `AIOSON_COM_URL=http://marketplace:8080` e **não** tem `PANEL_DEV_LOGIN` |

Cobertura executada: 2/2 capacidades exigidas, 4/4 ACs com evidência concreta.

## Commands executed and results

- `aioson preflight . --agent=qa --feature=panel-login-config`: BLOCKED na entrada (QA report ausente, 0/2 capacidades executadas) — esperado antes desta passagem
- `aioson prototype:check . --feature=panel-login-config --strict`: `not_applicable` (a feature declara ausência de protótipo)
- `aioson ac:test-audit . --feature=panel-login-config --strict`: PASS — 4/4 ACs cobertos, 0 fracos, 117 testes varridos
- `aioson feature:trace . --feature=panel-login-config --json`: `gaps: []`, 2 CAPs exigidos, 4 ACs, 3 engineering controls, `browser.measured: true`
- `npx vitest run tests/lib/auth-actions.test.ts tests/lib/dev-login-absent.test.ts` (apps/panel): PASS — 23/23 testes, 2 arquivos
- `npx vitest run` (apps/panel, superfície alterada): PASS — **434/434 testes, 34 arquivos**
- `pnpm -r typecheck`: limpo — `packages/shared`, `apps/core`, `apps/panel`, `apps/portal`
- `aioson rules:check . --changed`: **RULES=OK** (nenhuma regra violada). 1 `MED` consultivo, pré-existente — ver notas de regressão
- `aioson browser:snapshot . --url=.../login` e `.../dev-login`: árvores de acessibilidade lidas antes de escrever o roteiro (alvos vêm do snapshot, não do código-fonte)
- `aioson browser:run . --script=.aioson/qa/walkthroughs/panel-login-config/qa-porta-de-entrada.json --url=https://play.127-0-0-1.sslip.io --slug=panel-login-config`: **PASS 14/14**; `AC-PLC-02`, `AC-PLC-03` e `AC-PLC-04` pass
- Mutação dirigida em `apps/panel/lib/auth-actions.ts` (linha da correção revertida) → `BR-plc-01` reprova; arquivo restaurado ao estado entregue e suíte verde
- `aioson browser:run . --script=.aioson/qa/walkthroughs/painel-peles-qa/qa-recon.json ... --no-persist`: **PASS 10/10** — spot-check da migração dos 36 roteiros (`--no-persist` para não sobrescrever a evidência de uma feature fechada)
- Inspeção do bundle servido no dev-vps: `grep -rl "dev-login" .next/server .next/static` → vazio; `grep -rl "PANEL_DEV_LOGIN" .next/` → **zero arquivos** (grep de controle com `aioson_session` retorna 3 arquivos, então a varredura funciona)
- `SELECT action, actor_user_id, result, timestamp FROM install_audit_log ORDER BY timestamp DESC LIMIT 6`: `panel_login / local-778d4532ca32 / success / 04:22:30` (relógio do container às 04:23:12 — é a minha execução, não a do DEV)

## Production-path smoke

- Entry: `https://play.127-0-0-1.sslip.io/` — a raiz do painel Next.js servida pelo Caddy no dev-vps, a mesma que em produção é `https://play.<dominio>/`. Nenhum atalho, nenhuma flag, nenhum fixture.
- Trigger: `GET /dev-login` (o atalho aposentado); depois, na tela `/login` real, preencher Email `dono@simulacao.test` e Password (mascarado no relatório) e clicar no botão "Entrar".
- Real boundary: `GET /dev-login → 404` (capturado do tráfego de rede) e `POST https://play.127-0-0-1.sslip.io/login → 303` — a Server Action `loginAction`, que chama `aiosonClient().exchangeCredentials(...)` contra `AIOSON_COM_URL`. Que a troca chegou ao marketplace simulado, e não ao `https://aioson.com`, está provado pelo emissor do Bearer: `install_audit_log` grava o ator `local-778d4532ca32`, a derivação de `issueBearer` (`docker/dev-vps/marketplace/server.mjs:171`).
- State change: sessão de dono emitida e **persistida** — linha `panel_login / local-778d4532ca32 / success` em `install_audit_log` às `04:22:30`, e a sessão sobrevive ao `reload` de `/apps`. No sentido oposto, o `GET /dev-login` **não** produziu estado: `/apps` logo depois devolveu o visitante ao `/login`.
- Visible result: `/dev-login` mostra a página "Página não encontrada" do painel; a raiz leva ao `/login` com o botão "Entrar" visível; após submeter a credencial o dono chega em `https://play.127-0-0-1.sslip.io/apps` e continua lá depois do reload.

## Prototype fidelity and approved deviations

Não aplicável. `prototype: none` / `prototype_status: none` no PRD e no plano, confirmado por `aioson prototype:check --strict` (`not_applicable`). A feature não cria superfície visual: a tela `/login` já existia e não mudou — o roteiro a encontrou com a mesma árvore de acessibilidade (`heading "Login"`, `textbox "Email"`, `textbox "Password"`, `button "Entrar"`).

Desvios aprovados: nenhum. O DEV declarou `Deviations: none` nas duas fases, e a inspeção do diff confirma — a mudança de produção é de duas linhas efetivas em `apps/panel/lib/auth-actions.ts` mais a remoção de `apps/panel/app/dev-login/route.ts`.

## Prototype binding resolution

- **Owner/caminho atual:** nenhum. `prototype: null`, `prototype_status: none`, `prototype_feature: null`, `identity: none` — declarados no PRD e no plano, e o `prototype:check --strict` retorna `not_applicable`.
- **Referências históricas excluídas:** nenhuma. O PRD declara explicitamente "Sem superfície visual nova... Nenhuma referência histórica de protótipo". Não há protótipo de outra feature sendo emprestado, e a entrega **não** foi comparada a nenhuma exclusão histórica: a verificação foi contra o PRD, o plano, o repositório e o comportamento de produção.

## Engineering-control evidence and recovery result

| Concern | Verificação executada | Resultado | Recuperação exercitada |
|---|---|---|---|
| compatibility (produção inalterada) | AC-plc-01 nos dois ramos, com e sem a env | PASS — sem `AIOSON_COM_URL` o cliente bate `https://aioson.com/api/app-auth/token`; o construtor cai em `DEFAULT_BASE_URL` (`aioson-com-client.ts:68`) | **Sim.** Plantei o mutante (linha revertida), a suíte reprovou `BR-plc-01`, restaurei a linha e a suíte voltou verde (23/23). O plano prevê "reverter a linha de construção; sem estado persistente" — confirmado: reverter e restaurar não deixou resíduo |
| security — auth surface (secure-tdd) | AC-plc-01 (default preservado) + AC-plc-03 (404 e ausência no bundle) + re-sonda de SF-aioson-play-online-16 | PASS — a rota saiu por deleção, não por env; **nenhum resíduo de `isDevLoginEnabled`** e nenhum leitor de `PANEL_DEV_LOGIN` em `apps/`, `packages/`, `docker/` ou no bundle servido | Não foi preciso acionar. A recuperação prevista (`git revert` do arquivo removido) não tem estado persistente a desfazer; confirmei que a remoção não deixou órfãos (o teste do gate `dev-login-gate.test.ts` saiu junto com o gate que testava) |
| config/deployment do sim | `.env` do dev-vps depois do `vps-simulate` | PASS — `AIOSON_COM_URL=http://marketplace:8080` presente; `PANEL_DEV_LOGIN` **ausente**. `simulate.sh:171-180` deixou de gravar a chave e passou a removê-la de um `.env` herdado (`unset_env_key`) | Não foi preciso acionar. Recuperação prevista: reverter `simulate.sh` |

Nenhum control ficou sem verificação. Não há migração, dependência nova, concorrência ou novo boundary de dados nesta fatia — coerente com o que o plano declarou.

## Regression/security notes

### Regressão

- Suíte do painel (a superfície alterada): **434/434 verdes, 34 arquivos**. `pnpm -r typecheck` limpo nos 4 projetos.
- `aioson rules:check . --changed`: **RULES=OK**, nenhuma regra de projeto violada.
- Um achado `MED` consultivo: `apps/panel/lib/auth-actions.ts:243` — `loginAction` com 66 linhas lógicas (limite 60). **Não é regressão desta feature e não é bloqueante**: medi o corpo da função no `HEAD` e no working tree — 91 linhas nos dois casos. A entrega só empurrou a numeração para baixo (10 linhas de comentário + 2 de código no factory `aiosonClient`), sem tocar em `loginAction`. Fica como conselho de craft para quem for mexer nessa função.
- **Migração dos 36 roteiros de navegador** (drift fora do plano, declarado pelo DEV): remover o `/dev-login` quebraria todo roteiro replayável que entrava por ele. Os 36 não foram reexecutados pelo DEV, e cada um exige estado próprio do ambiente — reexecutar todos seria desproporcional. Verifiquei de duas formas: (a) auditoria estrutural dos 39 roteiros que usam a credencial de simulação — todos têm o `fill` de e-mail, o `fill` de senha e o clique em "Entrar", e **nenhum** ainda faz `goto /dev-login` (as três exceções são os roteiros desta feature, que sondam a rota justamente para provar o 404); (b) replay real de um deles (`painel-peles-qa/qa-recon.json`), **PASS 10/10**, entrando pelo login de verdade. A transformação funciona. Risco residual: baixo e restrito à replayabilidade de features já fechadas, cuja evidência promovida continua válida.

### Scope drift (advisory do `workflow:next`, não bloqueante)

O `workflow:next --complete=qa` levantou `delivery_outside_plan`: 3 arquivos
entregues que nenhuma linha do plano declara. Inspecionei os três e nenhum muda
comportamento de produção:

- `apps/panel/app/api/deliveries/route.ts` — **só comentário**. A frase "Closed by
  default, like `/dev-login`" citava a rota que deixou de existir; virou "Fechada
  por padrão". O `503 delivery_channel_not_configured` é idêntico.
- `docker/dev-vps/marketplace/server.mjs` — **só comentário**. O comentário dizia
  que o login real apontava fixo para o aioson.com e que a simulação entrava pelo
  `/dev-login`; passou a descrever a entrada real. O handler de
  `/api/app-auth/token` é byte-a-byte o mesmo.
- `docker/dev-vps/walkthrough-flow-deck.json` — o 36º roteiro migrado, mesma
  transformação mecânica dos outros 35 (auditada estruturalmente, com replay real
  de um irmão em 10/10).

O DEV declarou esse drift no dossiê como correção dentro do mesmo CAP
(`CAP-plc-retire-dev-login`): remover a rota sem tocar nesses arquivos deixaria
comentários mentindo sobre o sistema e um roteiro quebrado. Concordo com o
julgamento e o veredito não muda. Fica a pendência de escrituração, que é do
`@planner`, não desta entrega: as três linhas deveriam constar do plano como
delivery rows ou como desvio aprovado.

### Segurança

**SF-aioson-play-online-16 — adjudicado `fixed`** em `.aioson/context/security-findings-aioson-play-online.json` (status e bloco `remediation` atualizados por mim; o `remediation` anterior dizia `deferred`).

A reprodução original foi reexecutada passo a passo:

1. *"`app/dev-login/route.ts`: `isDevLoginEnabled()` checa `env.PANEL_DEV_LOGIN === "1"`"* — o arquivo não existe mais.
2. *"Com a flag: `GET /dev-login` → 307 e `Set-Cookie` de dono"* — **não reproduz.** No build de produção servido, `GET /dev-login` → 404, sem redirect; o `GET /apps` seguinte devolve ao `/login`, provando que nenhuma sessão foi emitida.
3. *"Confirmar que a rota é compilada sempre"* — o bundle servido não tem a rota: zero ocorrências de `dev-login` em `.next/server` e `.next/static`, e `0` nos dois manifests de rota.

A precondição *"`PANEL_DEV_LOGIN=1` no ambiente do processo"* ficou **inerte por construção**: não existe leitor da variável. A tentativa de reexecutar a reprodução ligando a flag num processo vivo foi barrada pela política de permissões do ambiente, então provei o equivalente mais forte, e não-invasivo — `grep "PANEL_DEV_LOGIN"` no bundle de produção servido retorna **zero arquivos** (com grep de controle confirmando que a varredura funciona). Uma variável sem leitor não muda comportamento; e `dev-login-absent.test.ts` reprova quem reintroduzir tanto a rota quanto qualquer caminho de sessão gateado pela chave. A defesa deixou de ser configuração e passou a ser ausência, que é exatamente o que RULE-plc-02 exige.

**Fora do escopo desta feature, registrado e não adjudicado:** o mesmo arquivo carrega `SF-aioson-play-online-05` e `SF-aioson-play-online-07` (severidade `high`, status `open`) e outros de severidade média/baixa. Pertencem à feature `aioson-play-online`, são anteriores a esta fatia e nada nesta entrega os toca — **não bloqueiam** o Gate D de `panel-login-config`, mas continuam abertos e merecem uma passagem própria do `@pentester`.

### Observação de baixo impacto (não bloqueante)

`AIOSON_COM_URL` definido como **string vazia** (`AIOSON_COM_URL=` num `.env`) produziria base `''`, porque `??` só captura `null`/`undefined` — o login tentaria uma URL relativa. Registro por honestidade, com três ressalvas que o tiram do caminho crítico: (a) **não é regressão desta feature** — é o padrão do projeto inteiro, idêntico em `owner-bearer.ts:66`, `app/api/workspaces/route.ts:36`, `auth-actions.ts:203,611` e `aioson-com-client.ts:401`; (b) RULE-plc-01 fala em *ausência* da variável, e é a ausência que o AC-plc-01 testa e que passa; (c) o `install.sh` não escreve a chave vazia. Alinhar os cinco call-sites para `||` seria uma limpeza consistente, de uma linha cada — conselho, não condição de Gate D.

### Métrica de sucesso do PRD, verificada de forma independente

*"O cliente do login deixa de ser o holdout: nenhum caminho de rede VIVO ao aioson.com ignora `AIOSON_COM_URL`."* — **confirmado.** Varri `apps/panel/lib` e `apps/panel/app` atrás de `https://aioson.com` e segui cada ocorrência: `DEFAULT_BASE_URL` (`:51`) é o fallback pretendido; `:401` já lê a env; `:298` (`fetchWorkspaces`) tem os dois callers reais passando a base do env (`settings/page.tsx:351`, `api/workspaces/route.ts:37`); `:457` (`registerPlayInstallation`) tem um único caller, que passa a env (`auth-actions.ts:196,203`); `:317` (`linkPlayToWorkspace`) tem **zero callers** — código morto, como o PRD já registrou. Nenhum holdout vivo restante.

## Roteiro replayável desta passagem

```bash
aioson browser:run . \
  --script=.aioson/qa/walkthroughs/panel-login-config/qa-porta-de-entrada.json \
  --url=https://play.127-0-0-1.sslip.io --slug=panel-login-config
```

Relatório: `.aioson/context/features/panel-login-config/browser/qa-porta-de-entrada.md`
