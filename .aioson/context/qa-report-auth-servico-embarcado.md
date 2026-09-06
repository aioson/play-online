---
feature: auth-servico-embarcado
verdict: pass
verified_at: 2026-09-06T05:53:55Z
production_entry: "docker compose -f docker/dev-vps/docker-compose.yml up -d && painel em https://play.127-0-0-1.sslip.io (units systemd aioson-panel / aioson-play-online / aioson-auth / aioson-auth-restart.socket instaladas por scripts/install.sh)"
---

# QA — auth-servico-embarcado (passagens 3 e 4)

## Verdict and blocking findings

**PASS.** Nenhum bloqueante em aberto. O terceiro e último defeito da série —
QA-ASE-403 — está corrigido e **provado por mim na aplicação real**, e as duas
lacunas que as passagens anteriores deixaram sem verificar (AC-ase-28 e
AC-ase-30) foram fechadas nesta passagem, cada uma pelo gatilho de verdade.
As trinta ACs têm agora uma linha `PASS` exercitada; a cobertura executada é
**30/30, 0 FAIL, 0 não verificados**.

### Passagem 4 (06/set/2026) — revalidação após o reparo do plano

A passagem 3 fechou com um único item aberto: **QA-ASE-404**, uma linha do plano
que ficara para trás e travava o Gate D mecanicamente. O @planner reparou essa
linha, e **só ela** — confirmei que **nenhum arquivo de código, teste, roteiro
ou script mudou** desde o veredito da passagem 3 (`find apps packages scripts
docker -newermt "2026-09-05 18:39"` devolve **zero** arquivos). O único artefato
de autoridade alterado é `implementation-plan-auth-servico-embarcado.md`.

O reparo está correto e **verificado por mim**: a *Capability Delivery Plan* de
`CAP-ase-origin-sync` (linha 192) e o *Implementation Delta* (linhas 101-109)
listam agora **exatamente os mesmos dez caminhos**, sem sobra dos dois lados, e
os dez existem em disco; a mesma propagação entrou na *Execution Sequence* como
`3-frontend-remove` e `3-backend-cli-note` na onda 6, com a linha `Depends on`
atualizada. `feature:trace` sai com **`gaps: []`** e `gate:check --gate=D`
sai **PASS**.

Como a entrega é byte-a-byte a mesma, não repeti a passagem inteira: reexecutei
as suítes focadas, `rules:check` e **o smoke do caminho real**, incluindo a volta
completa do ciclo de AC-ase-14 partida ao meio para ler o Auth entre as metades.
Tudo verde, com os mesmos números da passagem 3. O veredito segue **PASS**, e
agora sem nenhum item aberto que trave o gate.

### Resolvido — QA-ASE-403 (AC-ase-14): remover o domínio retira a origem

O ciclo inteiro do critério, medido três vezes nesta passagem, com o estado do
Auth lido fora do browser antes e depois de cada metade:

| Momento | `allowed_origins_json` do vínculo `flow-deck` | `/sso/authorize` com o host |
|---|---|---|
| antes de tudo | `["loja…nip.io","flow-deck…sslip.io"]` | `qa5`/`qa6` → **403** |
| depois de publicar `qa6` em **Domínios** | `["qa6…","loja…","flow-deck…"]` | `qa6` → **302** |
| depois de remover `qa6` em **Domínios** | `["loja…","flow-deck…"]` | `qa6` → **403** |

A remoção agora existe onde o PRD sempre a prometeu: CAP-ase-origin-sync diz
"vincular, trocar o esquema ou remover um domínio de app **em Domínios**", e a
página de Domínios ganhou um botão **"Remover"** por linha, com o modal do
design system. A árvore de acessibilidade da página viva confirma o controle em
cada linha (`button "Remover o domínio <host>"`), e `rules:check` dá
`status-change-confirmation` **OK** — confirmação por componente do design
system, nunca `confirm()` do browser.

O trilho de auditoria fechou a assimetria que expôs o defeito na passagem 2.
Todo `domain_unbind` disparado pelo painel é seguido de uma linha de origem em
menos de 50 ms:

```
249 auth_binding_created 21:31:08.472   ← 40ms depois do unbind
248 domain_unbind        21:31:08.433
243 auth_binding_created 21:28:47.256   ← 49ms depois do unbind
242 domain_unbind        21:28:47.207
236 auth_binding_created 21:22:03.063   ← 42ms depois do unbind
235 domain_unbind        21:22:03.021
```

Na passagem 2, os três `domain_unbind` da sessão não tinham **nenhuma** linha
de origem depois.

O teste que a correção trouxe não repete o erro que a denunciou:
`apps/panel/tests/lib/domain-remove-control.test.ts:142` lê o
`app/(panel)/domains/page.tsx` e afirma que a página **monta** o controle — a
guarda exata contra a função sem chamador que deixou AC-ase-14 verde com o
defeito no lugar.

### A CLI continua sem alcançar o Auth, e passou a dizer isso

`domain-add` e `domain-rm` mexem no Caddy sem tocar o vínculo — o Bearer do
dono é resolvido da sessão do operador e só existe no servidor do painel
(RULE-ase-02), então o core não tem como falar com a API administrativa do
Auth. O plano registrou a escolha de desenho; **verifiquei a consequência viva**
e ela é a documentada, não um resíduo silencioso:

```
$ play-online domain-add flow-deck qa7.127-0-0-1.sslip.io --actor dev-user-local
✔ qa7.127-0-0-1.sslip.io bound to flow-deck
! the Auth binding of flow-deck was not touched: its allowed origins no longer
  match the app's hostnames. Reconcile with "Recover connection" under Services,
  or manage domains under Domains in the panel, which syncs in the same operation

$ play-online domain-rm flow-deck qa7.127-0-0-1.sslip.io --actor dev-user-local --json
{ "ok": true, "appDomainId": "44", "authOriginDrift": true }
```

E as origens ficaram idênticas depois dos dois comandos, como a nota promete.
Aceito: **AC-ase-14 nomeia "em Domínios"**, o caminho promissor está correto, e
o caminho de fuga anuncia o que deixou para trás no momento exato em que deixa,
apontando o "Recuperar conexão" que reconcilia (provado nesta passagem, item
AC-ase-15). A dimensão de segurança que me fez classificar QA-ASE-403 como High
— uma entrada de allowlist de `redirect_uri` sobrevivendo em silêncio ao
domínio que a justificava — deixou de existir: pelo caminho do produto a origem
sai junto, e pelo caminho de operação o silêncio virou aviso.

### Achados não bloqueantes

**QA-ASE-404 — Low — plano: a linha de entrega de CAP-ase-origin-sync ficou
para trás.** `feature:trace` e `preflight` devolvem seis
`implementation_delta_path_undelivered`: os seis arquivos que a correção
acrescentou entraram no *Implementation Delta* (linhas 104-108) mas não na
*Capability Delivery Plan* (linha 188), que segue listando quatro arquivos.
É inconsistência de artefato do @planner, não defeito de produto — nenhuma
capacidade perdeu entrega, e todos os seis arquivos existem, estão testados e
foram exercitados por mim. **Não muda o veredito de entrega — mas trava o Gate
D mecanicamente**: `gate:check --gate=D` sai `BLOCKED` com exatamente estes seis
gaps e mais nenhum. A reparação é uma linha, e é do @planner: não edito o plano
para destravar o meu próprio gate.

**QA-ASE-405 — Low — desinstalar um app não retira o vínculo no Auth
(fora do escopo desta feature).** `apps/core/src/lifecycle/uninstall.ts:132`
desfaz os domínios pelo `proxy.unbind` do core e nada toca o `AppBinding`.
Nenhum AC desta feature cobre desinstalação — o PRD e o plano não a mencionam —
e **não exercitei o caminho**, para não destruir o estado das outras provas;
o achado vem de leitura de código. Registro como lacuna de especificação a
rotear por @product se o dono quiser fechá-la, não como falha de entrega.
Nota de contexto que a torna concreta: o banco do Auth guarda hoje um
`AppBinding` para o slug `loja`, que não existe na tabela `apps` do painel.

## CAP/AC evidence table

Linhas marcadas **[p3]** foram exercitadas por mim nesta passagem, num
`docker/dev-vps` recém-provisionado. As marcadas **[p1]** carregam a evidência
da passagem 1: no repositório `aioson-auth`, o único delta desde então são
**clientes Prisma regenerados** (`src/generated/prisma/**`, 05/set 19:58 UTC) —
nenhum arquivo de código-fonte mudou, e os fontes do `sdk/` são de 04/set,
anteriores à prova. As quatro suítes foram reexecutadas por mim de qualquer
forma.

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-ase-services-surface | AC-ase-01 | PASS | **[p3]** Nav com "Serviços" → `/services`, heading "Serviços" e cartão "Auth" (`qa3-handoff-and-tidy` 15/15, passos 0-2) |
| CAP-ase-services-surface | AC-ase-02 | PASS | **[p3]** De pé: "Ativo", versão **1.0.0**, banco **mysql** (`qa3-handoff-and-tidy`). Realmente fora: `systemctl stop aioson-auth.service` → cartão "**Parado**" e versão "**desconhecida**" (`qa3-auth-down` 17/17) |
| CAP-ase-services-surface | AC-ase-03 | PASS | **[p3]** Sem sinal de atenção com o serviço de pé (`qa3-handoff-and-tidy`); "**O serviço Auth está fora do ar**" com a unit parada (`qa3-auth-down`) |
| CAP-ase-services-surface | AC-ase-29 | PASS | **[p3]** `GET /services` sem cookie → **307** para `https://play.127-0-0-1.sslip.io/login`, medido contra o painel real; `auth-service-actions.test.ts` dentro de panel **433/433** |
| CAP-ase-services-surface | AC-ase-30 | PASS | **[p3]** Estado encenado no gatilho real: retirei do `CADDY_STATE_DIR` o certificado de `auth.127-0-0-1.sslip.io` **e o curinga que também o cobria** — a fonte que `resolveHttps()` lê. Resultado: badge vira "**HTTP**", sinal "auth… **está sem HTTPS** — o certificado ainda não foi emitido" com "**Tentar agora**", "**Abrir gerenciador**" **desabilitado**, e o vínculo continua sendo criado (publicar `qa8` sincronizou a origem no mesmo estado) — `qa3-auth-http-fallback` **17/17**. Reversível: repostos os certificados, a página volta a "HTTPS" e ao botão ativo |
| CAP-ase-service-restart | AC-ase-04 | PASS | **[p3]** `qa2-restart-real` **15/15** (modal nomeia o serviço; **cancelar não age**; confirmar → "Reiniciando…" → "Ativo") com a unit mudando de fato: `MainPID` **7343 → 7710**, `ActiveEnterTimestamp` **20:00:08 → 21:24:43**, e o journal registrando `Starting … on request (**PID 6842/UID 999**)` — 6842 é o `MainPID` do próprio `aioson-play-online.service` e 999 é o usuário `aioson`. Endurecimento intacto: `NoNewPrivileges=yes`, `User=aioson`, `/etc/sudoers.d/` só com o `README` da distro. Metade BR-ase-17: `qa2-restart-unavailable` 12/12 |
| CAP-ase-secure-bootstrap | AC-ase-05 | PASS | **[p3]** Instalação **realmente sem dono** (reset documentado aplicado): `/health`, `/ready` e `/api/setup/state` → **200** sem principal; `/api/auth/settings` e `/api/auth/admin/bindings` → **401 "This service is waiting for its first owner"**; `/api/auth/admin/app-inventory` → 401. Painel mostra "**Aguardando setup**". Nenhuma credencial default: `vps-seed-auth` recusa sem `AIOSON_SEED_ALLOWED=1`. Auth **84/84** |
| CAP-ase-secure-bootstrap | AC-ase-06 | PASS | **[p3]** Caminho que o critério nomeia, exercitado de ponta a ponta: instalação sem dono → "Abrir gerenciador" → **um único** `AdminUser` (`dev@localhost`, `role=owner`) criado pelo handoff, e **sem senha local** — `password_hash` é a sentinela `!` (1 caractere, coluna `NOT NULL`), e `POST /api/admin/login` com `!`, com `password` e com vazio devolve **401** nas três. `AdminSession` aberta com `principal_kind=aioson_owner` (`qa3-handoff-first-owner` 11/11). Concorrência: Auth 84/84 |
| CAP-ase-secure-bootstrap | AC-ase-07 | PASS | **[p3]** Medido de dentro da sessão administrativa viva: `PUT /api/auth/settings` com o cookie e **sem** cabeçalho CSRF → **403**; com um token CSRF **forjado** → **403** (`qa3-csrf-guard` 4/4). Auth 84/84 |
| CAP-ase-secure-bootstrap | AC-ase-28 | PASS | **[p3]** Telas novas medidas nas três superfícies. **Identidade:** os dez valores da paleta Tinta & Ouro de `identity.md`, nas duas peles, estão no CSS servido pela página hospedada, pela tela de setup e pela tela de handoff (`absent: []` nas três). **Teclado e foco:** `Tab` alcança controles reais e o anel de foco é visível em todos os pontos medidos, na cor `rgb(232, 186, 82)` = `#E8BA52` = `--foco` da identidade; a travessia nunca cai para o `body`. **Movimento reduzido:** o CSS declara **41 guardas** `prefers-reduced-motion` cobrindo 44 regras, com 0 folhas inacessíveis. Roteiros `qa3-identity-a11y-hosted` 14/14, `qa3-identity-a11y-setup` 13/13, `qa3-handoff-first-owner` 11/11 |
| CAP-ase-owner-handoff | AC-ase-08 | PASS | **[p3]** "Abrir gerenciador" → `POST /services` → `https://auth.127-0-0-1.sslip.io/auth/apps` autenticado, com dados reais (a lista traz `flow-deck`), sem tela de login (`qa3-handoff-and-tidy`, `qa3-handoff-first-owner`) |
| CAP-ase-owner-handoff | AC-ase-09 | PASS | **[p3]** Varredura por forma, não por ausência de chaves: nenhuma entrada legível de `localStorage`, `sessionStorage` ou `document.cookie` no domínio do Auth casa com JWT nem com nome/valor de token — `carriers: []` (`qa3-handoff-storage` 3/3). O cookie da sessão administrativa é **HttpOnly**: o script da própria página não o enxerga |
| CAP-ase-owner-handoff | AC-ase-30 | PASS | **[p3]** Metade handoff do critério: com o certificado do Auth ausente, "**Abrir gerenciador**" fica **desabilitado** e o aviso nomeia a causa (`qa3-auth-http-fallback`, passos 3 e 15) |
| CAP-ase-app-binding | AC-ase-10 | PASS | **[p3]** `curl https://flow-deck.127-0-0-1.sslip.io/config.json` → `{"authUrl":"https://auth.127-0-0-1.sslip.io","bindingId":"cmtot35ko0002hoitc7n7cuic"}`; detalhe do app em "**Ativo**" depois de cada operação de domínio (`qa3-domain-remove-real`, `qa3-remove-recovered`, `qa2-origin-recover`) |
| CAP-ase-app-binding | AC-ase-11 | PASS | **[p3]** Falha visível reencenada de verdade: com `aioson-auth.service` **parado**, o bind conclui e o painel mostra "a origem não foi registrada no Auth" com "**Registrar origem de novo**", e o detalhe do app fica em "**Origem pendente**" depois do reload — estado persistido, não toast (`qa3-auth-down` 17/17) |
| CAP-ase-app-binding | AC-ase-12 | PASS | **[p3]** `/config.json` servindo os dois campos (acima) e o vínculo vivo: `POST /api/auth/<bindingId>/login` com senha errada → **401**, não um sucesso semeado |
| CAP-ase-app-binding | AC-ase-13 | PASS | **[p3]** `vps-seed-auth flow-deck` sem `AIOSON_SEED_ALLOWED=1` → "**seed recusado** — este script cria credencial administrativa default e só roda na simulação"; caso `requires_auth_embedded` em `apps/core/tests/lifecycle/install.test.ts` dentro de core **607/607** |
| CAP-ase-origin-sync | AC-ase-14 | PASS | **[p3]** **Três voltas completas do ciclo**, cada uma com o Auth lido fora do browser. (1) `qa3-domain-remove-real` **27/27**: publica `qa5`, abre o modal, **cancela** e o domínio continua listado depois do reload, reabre e confirma, o domínio some da lista e do detalhe do app — origem retirada, `/sso/authorize` 302 → **403**. (2) `qa3-origin-add-only` 11/11 + `qa3-origin-remove-only` 7/7, partidas ao meio para ler o estado entre elas: origens ganham `qa6` e `/sso/authorize` → **302**; depois da remoção perdem `qa6` e → **403**. (3) `qa3-remove-recovered` 9/9 sobre a origem que veio pelo backfill. Auditoria com linha de origem depois de cada `domain_unbind` |
| CAP-ase-origin-sync | AC-ase-15 | PASS | **[p3]** Auth realmente parado: bind conclui no Caddy, painel diz "a origem não foi registrada no Auth" com "Registrar origem de novo", vínculo em `origin_pending` e auditoria com `auth_origin_synced` **partial** (`qa3-auth-down`). Auth religado: "**Recuperar conexão**" leva o vínculo a "Ativo" e as origens ao estado real — `qa3` entrou e `/sso/authorize` com ele passou a **302** (`qa2-origin-recover` 10/10) |
| CAP-ase-sso-multidomain | AC-ase-16 | PASS | **[p3]** `/sso/authorize` com `redirect_uri` da allowlist → **302** para os dois hosts vinculados, em **apex distintos** (`flow-deck.127-0-0-1.sslip.io` e `loja.127.0.0.1.nip.io`), contra o serviço real. Cookie por host exato: `sso-two-domains` 49/49 |
| CAP-ase-sso-multidomain | AC-ase-17 | PASS | **[p3]** `redirect_uri` fora da allowlist → **403**, no mesmo probe: tanto um host nunca vinculado (`nao-vinculado…`) quanto um recém-removido (`qa3…`) |
| CAP-ase-end-user-kit | AC-ase-18 | PASS | **[p3]** `GET /auth/<bindingId>` e `/auth/<bindingId>/account` → 200 no serviço real, com o formulário "Entrar" e as abas de acesso na árvore de acessibilidade (`qa3-identity-a11y-hosted`). Auth **84/84** |
| CAP-ase-end-user-kit | AC-ase-19 | PASS | **[p1]** Auth 84/84 (`test/end-user-kit.test.mjs`, recovery codes de uso único) + roteiro `end-user-kit` 93/93 |
| CAP-ase-end-user-kit | AC-ase-20 | PASS | **[p1]** `GET /api/auth/<bindingId>/me/sessions` sem sessão → 401; revogação em Auth 84/84 e no roteiro `end-user-kit` |
| CAP-ase-end-user-kit | AC-ase-21 | PASS | **[p3]** Sem enumeração, medida dos dois lados: `forgot-password` para a conta existente e para uma inexistente devolvem os dois `{"sent":true}` **200** — e o Mailpit recebeu **exatamente uma** mensagem, para a conta que existe; `RecoveryToken` também é **um só** |
| CAP-ase-email-transport | AC-ase-22 | PASS | **[p3]** E-mail real entregue: assunto "**Redefinição de senha**", remetente `nao-responda@simulacao.aioson.test`, e o token com `used=0` e **59 minutos** restantes — uso único com TTL de 1 h |
| CAP-ase-email-transport | AC-ase-23 | PASS | **[p3]** Caixa do Mailpit da simulação em `http://127.0.0.1:8025` passou de 0 para 1 mensagem na minha requisição; `.env` do Auth com `SMTP_HOST=mailpit`, `SMTP_PORT=1025` |
| CAP-ase-sdk-service-mode | AC-ase-24 | PASS | **[p3]** `npm --prefix sdk test` **22/22** reexecutado por mim + roteiro `sdk-service-mode` 23/23 sobre o `examples/nextjs` (fontes do `sdk/` de 04/set, anteriores à prova e inalterados desde) |
| CAP-ase-sdk-service-mode | AC-ase-25 | PASS | **[p3]** `npm --prefix sdk test` 22/22 e `npm --prefix sdk run typecheck` OK |
| CAP-ase-compat-preserved | AC-ase-26 | PASS | **[p3]** Auth **84/84** e SDK **22/22** verdes na árvore entregue hoje, executados por mim |
| CAP-ase-compat-preserved | AC-ase-27 | PASS | **[p3]** `pnpm --filter @aioson-play-online/core test` **607/607** (12 skipped), incluindo `install.test.ts` com `requires_auth_embedded` |

Cobertura executada: **30 PASS, 0 FAIL, 0 não verificados.** Nenhuma
capacidade exigida ficou sem linha; as onze têm evidência concreta.

## Commands executed and results

- `aioson preflight . --agent=qa --feature=auth-servico-embarcado`: BLOCKED (sem evidência QA para as 11 capacidades — é o que esta passagem produz — e os seis `implementation_delta_path_undelivered` de QA-ASE-404)
- `aioson prototype:check . --feature=auth-servico-embarcado --strict`: `not_applicable`
- `aioson ac:test-audit . --feature=auth-servico-embarcado --strict`: **PASS** — 30/30 cobertos, 0 fracos, 116 testes varridos. AC-ase-28 e AC-ase-30, que eram cobertos só por suíte, passaram a citar roteiro de browser meu
- `aioson feature:trace . --feature=auth-servico-embarcado --json`: 16 promessas (16 cobertas), 11 capacidades exigidas, 30 ACs, **29 relatórios de browser, todos verdes**; `gaps: 6` (QA-ASE-404)
- `aioson review:prepare . --feature=auth-servico-embarcado --agent=qa`: pacote `qa-791146cdbb60…`, sem `terminal: true`
- `pnpm --filter @aioson-play-online/panel test`: PASS — **433/433** (33 arquivos; +9 do `domain-remove-control.test.ts`)
- `pnpm --filter @aioson-play-online/core test`: PASS — **607/607**, 12 skipped (81 arquivos; +5 do `auth-origin-note.test.ts`)
- `npm run typecheck` (monorepo, 4 projetos): PASS
- `node --env-file=.env --import tsx --test test/*.test.mjs` (aioson-auth): PASS — **84/84**, 9 suítes
- `npm --prefix sdk test`: PASS — **22/22**, 7 suítes
- `aioson rules:check . --changed`: **RULES=OK** — nenhuma regra quebrada, e `status-change-confirmation` **OK** sobre o modal novo. 11 achados MED de docs (tamanho de função e acoplamento), os mesmos das passagens anteriores mais `DomainsPage`, que cresceu ao montar o controle de remoção. Conselho de craft, não bloqueio
- `aioson browser:run … --script=…/qa3-domain-remove-real.json`: **PASS 27/27** — AC-ase-14 (ciclo completo, com cancelamento)
- `aioson browser:run … --script=…/qa3-origin-add-only.json`: **PASS 11/11** — AC-ase-14 (metade de adição)
- `aioson browser:run … --script=…/qa3-origin-remove-only.json`: **PASS 7/7** — AC-ase-14 (metade de remoção)
- `aioson browser:run … --script=…/qa3-remove-recovered.json`: **PASS 9/9** — AC-ase-14 sobre a origem vinda do backfill
- `aioson browser:run … --script=…/qa2-restart-real.json`: **PASS 15/15** — AC-ase-04 no host recém-provisionado
- `aioson browser:run … --script=…/qa3-auth-http-fallback.json`: **PASS 17/17** — AC-ase-30
- `aioson browser:run … --script=…/qa3-auth-down.json`: **PASS 17/17** — AC-ase-02, AC-ase-03, AC-ase-11, AC-ase-15
- `aioson browser:run … --script=…/qa2-origin-recover.json`: **PASS 10/10** — AC-ase-15 (recuperação)
- `aioson browser:run … --script=…/qa3-handoff-and-tidy.json`: **PASS 15/15** — AC-ase-01, 02, 03, 08, 09
- `aioson browser:run … --script=…/qa3-handoff-storage.json`: **PASS 3/3** — AC-ase-09
- `aioson browser:run … --script=…/qa3-identity-a11y-hosted.json`: **PASS 14/14** — AC-ase-28 (páginas hospedadas)
- `aioson browser:run … --script=…/qa3-identity-a11y-setup.json`: **PASS 13/13** — AC-ase-28 (setup), AC-ase-05
- `aioson browser:run … --script=…/qa3-handoff-first-owner.json`: **PASS 11/11** — AC-ase-06, AC-ase-08, AC-ase-28 (handoff)
- `aioson browser:run … --script=…/qa3-csrf-guard.json`: **PASS 4/4** — AC-ase-07
- `systemctl show aioson-auth.service -p MainPID -p ActiveEnterTimestamp` antes/depois do reinício: `7343` / `20:00:08` → `7710` / `21:24:43`
- `journalctl -u "aioson-auth-restart@*"`: `Starting … on request (PID 6842/UID 999)` … `Finished`
- `systemctl show aioson-play-online.service -p MainPID -p NoNewPrivileges -p User`: `6842`, `yes`, `aioson`
- `ls -la /etc/sudoers.d/`: só o `README` da distro
- `play-online domain-add|domain-rm flow-deck qa7… --actor dev-user-local`: `✔` + a nota de drift; `--json` com `"authOriginDrift": true`; origens **inalteradas** depois dos dois
- probe de `/sso/authorize` por `redirect_uri` (dentro do VPS): vinculados → **302**, não vinculado → **403**, removido → **403**
- probe de `POST /api/admin/login` sobre HTTP com Host não-loopback → **426 `https_required`** sem `Set-Cookie`; o mesmo com `X-Forwarded-Proto: https` → 401 `invalid_credentials` (prova que o 426 veio da guarda, não da credencial). `POST /api/setup` sobre HTTP → **426** também
- `SELECT allowed_origins_json FROM AppBinding` e `SELECT … FROM install_audit_log` antes e depois de cada operação (valores na tabela acima)
- `docker compose exec vps mariadb aioson_auth -e "DELETE FROM AdminSession; DELETE FROM SetupToken; DELETE FROM AdminUser;"`: o reset de dono documentado em `docker/dev-vps/README.md:139`, aplicado para destravar AC-ase-28 e AC-ase-06; o dono foi recriado pelo handoff no mesmo roteiro

Os onze roteiros `qa3-*` são meus, escritos a partir da árvore de
acessibilidade das páginas. Não reaproveitei nenhum arquivo de especificação do
@dev — em particular, `domain-remove-origin.json` (o roteiro que o @dev
escreveu para esta correção) não entra em nenhuma linha deste veredito.

### Passagem 4 — 06/set/2026

- `aioson preflight . --agent=qa --feature=auth-servico-embarcado`: **READY** — os quatro artefatos presentes, Gates A/B/C aprovados
- `aioson prototype:check . --feature=auth-servico-embarcado --strict`: `not_applicable` (inalterado)
- `aioson ac:test-audit . --feature=auth-servico-embarcado --strict`: **PASS** — 30/30 cobertos
- `aioson feature:trace . --feature=auth-servico-embarcado --json`: **`gaps: []`** — os seis de QA-ASE-404 desapareceram; `browser.measured: true`, 29 relatórios verdes
- `aioson gate:check . --feature=auth-servico-embarcado --gate=D`: **PASS** — “feature complete can proceed”, 0 gaps bloqueantes
- `find apps packages scripts docker -newermt "2026-09-05 18:39"` (sem `node_modules`/`.next`/`dist`): **0 arquivos** — a entrega não mudou desde o veredito da passagem 3
- comparação *Implementation Delta* × *Capability Delivery Plan* de `CAP-ase-origin-sync`: **10 × 10**, diferença vazia nos dois sentidos, e os dez existem em disco
- `pnpm --filter @aioson-play-online/panel test`: PASS — **433/433** (33 arquivos), idêntico à passagem 3
- `pnpm --filter @aioson-play-online/core test`: PASS — **607/607**, 12 skipped (77 arquivos + 4 skipped), idêntico à passagem 3
- `aioson rules:check . --changed`: **RULES=OK** — nenhuma regra quebrada; 11 achados MED de docs (tamanho e acoplamento), os mesmos de sempre, em arquivos que já eram grandes antes desta feature. Conselho de craft, não bloqueio
- `docker exec aioson-vps systemctl is-active aioson-auth aioson-play-online aioson-panel aioson-auth-restart.socket caddy`: **`active` nas cinco**
- `aioson browser:run … --script=…/qa3-domain-remove-real.json --cdp=http://127.0.0.1:9222`: **PASS 27/27** — AC-ase-14 e AC-ase-10
- `aioson browser:run … --script=…/qa3-origin-add-only.json --cdp=…`: **PASS 11/11** — AC-ase-14 (metade de adição)
- `aioson browser:run … --script=…/qa3-origin-remove-only.json --cdp=…`: **PASS 7/7** — AC-ase-14 (metade de remoção)
- `SELECT app_slug, allowed_origins_json FROM AppBinding` antes / entre as metades / depois: `2 origens` → `3 com qa6` → `2 de novo`
- probe `GET /sso/authorize?binding_id=cmtot35ko…&redirect_uri=https://qa6.127-0-0-1.sslip.io/` dentro do VPS, nos mesmos três momentos: **403 → 302 → 403**
- `SELECT id, app_slug, action, result, timestamp FROM install_audit_log ORDER BY id DESC`: os pares `domain_bind`→sync (254/255, 40 ms) e `domain_unbind`→sync (256/257, 53 ms) desta passagem

## Production-path smoke

- **Entry:** `docker compose -f docker/dev-vps/docker-compose.yml up -d` e o painel em `https://play.127-0-0-1.sslip.io/domains`, com `aioson-panel`, `aioson-play-online`, `aioson-auth`, `aioson-auth-restart.socket`, `caddy` e `mariadb` ativas — a mesma pilha que `scripts/install.sh` monta num VPS. O painel servido é o build de 19:49 UTC, posterior à correção (19:27–19:31 UTC)
- **Trigger:** o operador abre **Domínios**, publica `qa6.127-0-0-1.sslip.io` no `flow-deck` pelo guia de conexão, e depois clica em **Remover** na linha desse domínio e confirma no modal
- **Real boundary:** `POST /domains` (server action `unbindDomainAction`) → tRPC `proxy.unbind` em `127.0.0.1:5181` (soft-delete + auditoria no core) → `PUT https://auth.127-0-0-1.sslip.io/api/auth/admin/bindings/<id>/origins` com o Bearer do dono → `apps.setAuthBinding`. Os três limites foram alcançados e ficaram registrados na auditoria (`domain_unbind` 21:22:03.021 → `auth_binding_created` 21:22:03.063). **Remedido na passagem 4** no mesmo caminho: `domain_unbind` id 256 às 05:52:39.892 → `auth_binding_created` id 257 às 05:52:39.945, **53 ms**, com o mesmo `binding_id` no `metadata`
- **State change:** `app_domains` marcou `cert_status=removed` com `removed_at`, e o `AppBinding` no banco do Auth **perdeu a origem** — `allowed_origins_json` foi de `["https://qa6…","https://loja…","https://flow-deck…"]` para `["https://loja…","https://flow-deck…"]` na mesma operação
- **Visible result:** o domínio some da lista de Domínios e do detalhe do app depois do reload, o vínculo continua "Ativo" para os domínios restantes, e `/sso/authorize` com `redirect_uri=https://qa6.127-0-0-1.sslip.io/` passou de **302** a **403 `redirect_uri_not_allowed`** — o login pelo domínio removido é recusado, que é exatamente o que AC-ase-14 promete
- **Relatórios:** `.aioson/context/features/auth-servico-embarcado/browser/qa3-domain-remove-real.json`, `qa3-origin-add-only.json`, `qa3-origin-remove-only.json`, `qa3-remove-recovered.json`, `qa3-auth-down.json`, `qa3-auth-http-fallback.json`, `qa3-handoff-and-tidy.json`, `qa3-handoff-storage.json`, `qa3-handoff-first-owner.json`, `qa3-identity-a11y-hosted.json`, `qa3-identity-a11y-setup.json`, `qa3-csrf-guard.json`, `qa2-restart-real.json`, `qa2-origin-recover.json`

### Reexecução do smoke na passagem 4 (06/set/2026, 05:51–05:53 UTC)

Mesmo `docker/dev-vps` de pé há 11h, com `aioson-auth`, `aioson-play-online`,
`aioson-panel`, `aioson-auth-restart.socket` e `caddy` todas `active`. Fiz o
ciclo duas vezes: inteiro num roteiro só, e depois **partido ao meio** para ler
o Auth entre as metades, fora do browser.

| Momento | `allowed_origins_json` do vínculo `flow-deck` | `/sso/authorize` com `qa6` |
|---|---|---|
| antes de tudo | `["https://loja…nip.io","https://flow-deck…sslip.io"]` | **403** |
| depois de publicar `qa6` em **Domínios** | `["https://qa6…","https://loja…","https://flow-deck…"]` | **302** |
| depois de remover `qa6` em **Domínios** | `["https://loja…","https://flow-deck…"]` | **403** |

O estado voltou ao ponto de partida — a encenação é reversível e não deixou
resíduo. `qa3-domain-remove-real` **27/27** (com a volta do **cancelar**, que não
age), `qa3-origin-add-only` **11/11**, `qa3-origin-remove-only` **7/7**, todos
sobre o Chrome do operador anexado por CDP.

## Prototype fidelity and approved deviations

Sem protótipo. `aioson prototype:check --strict` devolve `not_applicable`, e o
PRD registra `prototype_status: none` com a decisão do dono de 04/set/2026 (F12
aceita). A comparação é contra o PRD, o plano, o repositório e o comportamento
em produção.

O baseline visual declarado é o painel v1, e a superfície nova desta correção o
respeita: o modal de remoção é o `Dialog` do design system, com título nomeando
o hostname, uma linha de consequência que nomeia o app e o efeito no Auth, e o
destrutivo separado do cancelar — provado nos roteiros e confirmado por
`rules:check` (`status-change-confirmation` **OK**, "nunca diálogo nativo do
browser"). Nas telas novas do Auth, a identidade `Tinta & Ouro` de
`identity.md` foi medida no CSS servido, e não só assumida (AC-ase-28).

`feature:trace` reporta `visual.measured: false` porque não há protótipo para
comparar; a implementação **foi** medida
(`.aioson/context/features/auth-servico-embarcado/visual-implementation.json`),
o estado de conformidade é `not-compared` e `regressed: []`. Sem baseline não há
regressão visual a apontar — registro a ausência como ausência.

O `verify:artifact (visual)` do meu `agent:done` roda em `mode: advisory` e sai
`blocking: false`: um achado ("cartões aninhados 5 níveis") e avisos de craft
(adesão a token em 39%, 42 espaçamentos fora da grade de 4px, três estratégias
de profundidade) sobre a raiz da interface inteira — não sobre a superfície
desta feature em particular, e sem nenhuma linha em `regressed`. Conselho de
craft para o painel, não bloqueio desta entrega.

## Prototype binding resolution

- Owner atual: **none**. `prototype: none`, `manifest: none`,
  `identity: .aioson/context/identity.md` (`identity_status: project`).
- Referências históricas explicitamente excluídas e não usadas como critério:
  `.aioson/briefings/painel-peles/prototype.html` (owner `painel-peles`) e
  `.aioson/explorations/play-online-skins/`.

## Engineering-control evidence and recovery result

| Controle | Resultado | Evidência |
|---|---|---|
| privilege scope | **PASS** | O core age sobre a unit do Auth por uma ação só: conectar a `/run/aioson/auth-restart.sock`, e a instância root executa um `ExecStart` fixo. `NoNewPrivileges=yes` no core (`MainPID=6842`), nenhum arquivo do Auth em `/etc/sudoers.d/`, e o journal prova que o disparo saiu do PID 6842/UID 999. **Recovery:** `systemctl disable --now aioson-auth-restart.socket` faz o painel dizer "reinício indisponível" em vez de falhar em silêncio (`qa2-restart-unavailable`) |
| failure/retry | **PASS** (era PARCIAL–FAIL) | Os dois lados agora reconciliam. Auth fora → bind conclui, painel diz a verdade, auditoria grava `auth_origin_synced partial`, e "Recuperar conexão" reconcilia (provado). Remoção de domínio → sincroniza **na mesma operação** pelo caminho do produto (provado três vezes), e o caminho de operação (CLI) **anuncia** o que não alcança em vez de calar. **Recovery result:** recuperável, e agora sinalizado no momento em que a reconciliação passa a ser necessária |
| authorization | PASS | Montagem administrativa do Auth recusa sem principal (401 "aguardando setup" numa instalação limpa, `invalid_or_expired_token` depois); públicas continuam `setup`, `health`, `ready`, `sso`, `auth/:bindingId/*`; `/services` sem cookie → **307** para `/login`; CSRF exigido e comparado (403 sem token e com token forjado) |
| credential egress | PASS | Nenhuma chave legível no browser carrega JWT ou token depois do handoff (`carriers: []`); cookie da sessão administrativa é HttpOnly; `POST /api/auth/<bindingId>/login` com senha errada → 401; a sentinela `!` do `password_hash` não autentica |
| data/schema & recovery | PASS | Migrations aditivas: `apps.auth_binding_id`/`auth_binding_status` no painel, `AppBinding`, `AdminUser.role`, `SetupToken`, `AdminSession` no Auth. Remoção de domínio é soft-delete (`removed_at`), sem DDL destrutiva. **Recovery exercitado:** o reset de dono documentado foi aplicado e o handoff recriou o dono sem perda de vínculo nem de origens |
| concurrency/idempotency | PASS | `MaxConnections=1` no socket impede reinícios enfileirados; o modal de remoção bloqueia os dois caminhos enquanto a remoção corre (`domain-remove-control.test.ts`); owner único no banco real depois do handoff; suíte do Auth cobre as duas requisições concorrentes |
| compatibility | PASS | Core 607/607, panel 433/433, Auth 84/84, SDK 22/22, typecheck dos 4 projetos — todos executados por mim na árvore entregue |
| validation | PASS | Origem malformada recusada antes de sair do painel (`isValidPublicOrigin`); "AC-ase-05 setup input is bounded server-side" verde; o corpo do PUT de origens tem exatamente a chave que a rota `.strict()` aceita |
| dependency risk | PASS | `nodemailer` pinado, Mailpit no compose, transporte entregou e-mail real nesta passagem |
| observability | PASS | A auditoria registra os dois lados de cada caminho: `auth_service_restart success`, `domain_bind`/`domain_unbind` sempre seguidos de linha de origem quando o painel age, `auth_origin_synced partial` quando o Auth está fora, e **silêncio deliberado** nos dois comandos de CLI — que é justamente o que a nota de drift compensa na saída do comando |
| accessibility/localization | PASS (era PARCIAL) | Paridade pt-BR/en verde dentro de panel 433/433, com as chaves novas `domains.remove.*` nos dois locales; a página real responde em pt-BR. A parte que faltava — foco visível, teclado e movimento reduzido nas telas novas do Auth — foi fechada nesta passagem (AC-ase-28) |

## Regression/security notes

- Nenhum `security-findings-auth-servico-embarcado.json` existe: o `@pentester`
  não rodou nesta feature e não há achado a adjudicar. Os dois arquivos no
  repositório pertencem a outras features e ficam fora deste veredito.
- A dimensão de segurança de QA-ASE-403 está fechada: pelo caminho do produto a
  entrada de allowlist sai junto com o domínio (302 → 403, medido três vezes);
  pelo caminho de operação ela sobrevive, mas a CLI passou a dizê-lo na hora e a
  apontar a reconciliação. O resto da superfície foi reexercitada e se sustenta:
  administrativas fechadas sem principal, CSRF comparado, `redirect_uri` fora da
  allowlist recusado com 403, sessão administrativa recusada com **426** sobre
  HTTP, nenhum segredo legível no browser, seed atrás de gate explícito, senha
  errada recusada com 401.
- **Metade do cookie de página hospedada medida por configuração, não por
  observação.** O `SSO_COOKIE` é emitido com `secure: NODE_ENV === 'production'`
  (`src/routes/sso.ts:96`) e o `.env` do Auth implantado tem
  `NODE_ENV=production` — conferi o env, não o `Set-Cookie`, porque emitir esse
  cookie exige um login de usuário final e não roteio credencial. A metade
  administrativa foi medida de verdade (426 sem `Set-Cookie`).
- **Testes de socket pulados no Windows.** `apps/core/tests/auth-service/restart-trigger.test.ts`
  é `describe.skipIf(process.platform === 'win32')`: as 5 provas de conexão real
  ao socket não rodaram na minha execução (parte dos 12 skipped do core). A
  guarda é legítima e o comportamento foi provado por mim no host Linux, pela
  interface real, nos dois sentidos.
- **Idempotência do instalador não reexecutada.** `install_auth_restart_units`
  remove `/etc/sudoers.d/aioson-auth-restart` numa reexecução (RULE-ase-14).
  Confirmei o estado observável (regra ausente, socket ativo, env com
  `AIOSON_AUTH_RESTART_SOCKET`), mas não rodei `vps-provision` de novo: ele
  clona o **HEAD commitado**, e a entrega está toda em árvore suja —
  reprovisionar apagaria o que está sob teste. Fecha quando o dono commitar.
- **Ambos os repositórios seguem sem commit.** `aioson-play-online` e
  `aioson-auth` estão com a entrega inteira em árvore de trabalho; o commit é o
  portão do dono e não é meu para abrir.
- `rules:check --changed` → `RULES=OK`. Os 11 MED são de docs e skills, quase
  todos em arquivos que já eram grandes antes desta feature.

## Correction packet

Nenhum defeito bloqueante. Os dois achados abertos não são de entrega e não
voltam para o @dev:

### QA-ASE-404 — **RESOLVIDO** na passagem 4 — @planner: a Capability Delivery Plan de CAP-ase-origin-sync ficou para trás

**Reparado e verificado em 06/set/2026.** A linha da capacidade lista agora os
dez caminhos do *Implementation Delta* — conferi os dois conjuntos e eles são
idênticos, sem sobra de nenhum lado, e os dez existem em disco. As unidades
`3-frontend-remove` e `3-backend-cli-note` entraram na onda 6 da *Execution
Sequence*. `feature:trace` → `gaps: []`; `gate:check --gate=D` → **PASS**.
Registro original abaixo, para histórico:

- **Onde:** `.aioson/context/implementation-plan-auth-servico-embarcado.md:188`
- **Reprodução:** `aioson feature:trace . --feature=auth-servico-embarcado --json` → seis `gaps` `implementation_delta_path_undelivered`
- **Esperado:** a linha `CAP-ase-origin-sync | 3 | Files …` lista os arquivos que a capacidade entrega
- **Observado:** lista quatro arquivos; faltam os seis que a correção QA-ASE-403 acrescentou e que o *Implementation Delta* (linhas 104-108) já registra: `apps/panel/components/features/DomainRemoveControl.tsx`, `apps/panel/tests/lib/domain-remove-control.test.ts`, `apps/core/src/cli/auth-origin-note.ts`, `apps/core/src/cli/commands/domain-rm.ts`, `apps/core/src/cli/commands/domain-add.ts`, `apps/core/tests/cli/auth-origin-note.test.ts`
- **Impacto:** artefato, não produto. `gate:check` lê essa tabela

### QA-ASE-405 — Low — @product: o ciclo de vida do vínculo na desinstalação não tem dono

- **Onde:** `apps/core/src/lifecycle/uninstall.ts:132`
- **Observado (por leitura, não exercitado):** a desinstalação desfaz os domínios pelo `proxy.unbind` do core e não toca o `AppBinding` no Auth; o banco do Auth já guarda um `AppBinding` para o slug `loja`, ausente da tabela `apps` do painel
- **Por que não é falha de entrega:** nenhum AC, regra ou ramo desta feature menciona desinstalação; o PRD e o plano não a cobrem. É lacuna de especificação, e ampliá-la aqui seria eu editar escopo

## Próximo passo

**Veredito de entrega: PASS, sem item aberto.** `gate:check --gate=D` sai
**PASS**: reconhece o relatório (`verdict: pass`), a auditoria de AC (30/30) e
as onze capacidades executadas, e os seis gaps que o travavam na passagem 3
desapareceram com o reparo de QA-ASE-404. Aprovo o Gate D.

O que fica com o dono, e só com ele: **o commit** — os dois repos
(`aioson-play-online` e `C:/dev/services/aioson-auth`) seguem sem commit — e o
**fechamento da feature**. Não rodo `feature:close`, commit nem publicação.

Uma decisão pendente, que não é minha: **QA-ASE-405** (desinstalar um app não
retira o `AppBinding` no Auth) é lacuna de especificação, não falha de entrega.
Se o dono quiser fechá-la, o caminho é **@product**, não @dev.

Nota de artefato, advisory: `workflow:next` reclama de `plan_digest_stale` — o
`execution-plan-*.json` compilado é de 04/set e não conhece as unidades da onda
6, que o @dev executou direto. É pré-existente, não é regressão, e recompilar
agora trocaria o aviso por um run inconsistente. Gate D passa sem isso.

### O gate do harness, a evidência que ele destruiu e o reparo

Registro isto porque é falha minha e muda a leitura das evidências desta
feature. Ao rodar `workflow:next --complete=qa`, o gate do harness disparou um
`harness:check` **ao vivo**, e ele sobrescreveu duas evidências verdes que não
tinham backup — o diretório de relatórios de browser é untracked e os backups
do `.aioson` são de 04/set:

- `.aioson/plans/auth-servico-embarcado/last-check-output.json`, que guardava o
  **9/9 do @dev** de 05/set, virou **8/9**;
- `.aioson/context/features/auth-servico-embarcado/browser/clean-install-setup.json`,
  que era verde, virou um relatório que nem carregou a página.

A causa é ambiental, não de produto: o runner caiu no Chromium empacotado do
Playwright, que não confia no CA do Caddy da simulação
(`net::ERR_CERT_AUTHORITY_INVALID` no passo 0), e o RG-smoke ainda exige um
dev-vps **recém-provisionado**, porque `clean-install-setup` cria o dono do Auth
e não é idempotente. O efeito em cascata foi medível: `harnessEvidenceFor`
descarta toda evidência de harness quando o relatório não é `ok: true`, então
AC-ase-25 e AC-ase-26 ficaram sem prova; e o `clean-install-setup` vermelho
passou a reivindicar AC-ase-05, AC-ase-06 e AC-ase-28 como `not_reached`. O
`ac:test-audit` caiu de **30/30 para 25/30** e o Gate D passou a sair BLOCKED.

**Reparado no mesmo dia, por decisão do dono, sem reprovisionar o container.**
Apliquei os resets documentados em `docker/dev-vps/README.md` — `domain-rm
flow-deck loja.127.0.0.1.nip.io` (a CLI imprimiu a nota de desvio, que é
AC-ase-15 funcionando), `uninstall flow-deck` e a limpeza do banco do Auth até
0 vínculos, 0 pessoas e 0 admins — e reexecutei
`AIOSON_BROWSER_CDP=http://127.0.0.1:9222 aioson harness:check
. --slug=auth-servico-embarcado`.

Resultado: **9/9**, com o RG-smoke verde em 99,8 s, e os seis roteiros da
corrente regravados com todos os ids `pass`:

| Roteiro | `ok` | ids provados |
|---|---|---|
| `clean-install-setup` | true | 3 |
| `flow-deck-binding` | true | 3 |
| `sso-two-domains` | true | 2 |
| `qa-restart-defect` | true | 1 |
| `qa-origin-backfill` | true | 3 |
| `domain-remove-origin` | true | 1 |

`ac:test-audit --strict` voltou a **PASS 30/30** e `gate:check --gate=D` voltou
a **PASS**, agora com verificação técnica **executada nesta sessão**, não
cacheada. A evidência não só foi restaurada: ficou mais recente do que a que se
perdeu.

**Lição que fica para a próxima passagem:** `workflow:next --complete=qa` não é
um passo de escrituração — ele roda o harness ao vivo e **reescreve** os
relatórios de browser e o `last-check-output.json`. Antes de chamá-lo, garanta
`AIOSON_BROWSER_CDP` apontando para um Chromium tolerante ao certificado e o
estado que o RG-smoke exige; do contrário ele troca evidência boa por evidência
ruim, e o diretório não está sob git.

## Próximo passo do dono

**O passo `workflow:next --complete=qa` fica aberto, por decisão do dono.**
Aprovei o Gate D, que é o veredito; a etapa do workflow é escrituração. Ela tem
uma armadilha concreta: o gate roda `harness:check` ao vivo e o RG-smoke não é
idempotente — o estado atual já tem o dono do Auth criado pelo próprio reparo,
então chamá-la agora reprovaria `clean-install-setup` e destruiria a evidência
outra vez. Para fechá-la depois, refaça primeiro os resets do
`docker/dev-vps/README.md` (`domain-rm` do segundo apex, `uninstall flow-deck`,
limpeza do banco do Auth) e exporte `AIOSON_BROWSER_CDP`; só então chame
`aioson workflow:next . --complete=qa`.

O commit. Os dois repos — `aioson-play-online` e
`C:/dev/services/aioson-auth` — seguem sem commit, e o fechamento da feature
(`feature:close`) é gate humano. Não rodo commit, publicação nem fechamento.

Uma decisão pendente, que não é minha: **QA-ASE-405** (desinstalar um app não
retira o `AppBinding` no Auth) é lacuna de especificação, não falha de entrega.
Se quiser fechá-la, o caminho é **@product**.

Nota advisory: `workflow:next` reclama de `plan_digest_stale` — o
`execution-plan-*.json` compilado é de 04/set e não conhece as unidades da onda
6, que o @dev executou direto. É pré-existente, não é regressão, e recompilar
agora trocaria o aviso por um run inconsistente. Gate D passa sem isso.
