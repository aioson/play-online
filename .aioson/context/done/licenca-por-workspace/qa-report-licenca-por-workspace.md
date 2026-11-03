---
feature: licenca-por-workspace
verdict: pass
verified_at: 2026-09-09T02:45:32Z
production_entry: https://play.127-0-0-1.sslip.io (painel Next standalone servido por `aioson-panel.service` atrás do Caddy no `docker/dev-vps`; rotas `/login`, `/apps`, `/install`, `/settings`, `/firstrun/workspace`)
---

# QA — licenca-por-workspace

## Verdict and blocking findings

**PASS.** Segunda passagem, depois da correção que o ciclo anterior pediu.

Reverifiquei os três achados por conta própria, no painel real, com **dez
roteiros meus** (`qa2-*`) rodados em dois Chrome independentes por `--cdp` —
não repliquei os do Dev. Os três estão fechados, e nenhuma capacidade regrediu.

| Achado do ciclo anterior | Estado | Como reverifiquei |
|---|---|---|
| **QA-LPW-01** (HIGH, bloqueava) — o co-administrador perdia Configurações inteira | **fechado** | `qa2-coadmin-settings-from-sidebar` 25/25: `admin@simulacao.test` entra, **clica em Configurações na barra lateral** (o passo 4 da minha reprodução, não um `goto`) e a página abre em `/settings`. `location.pathname` é `/settings`, o texto *"Este Play Online já tem dono"* não está na tela, e instalação, aparência, workspace, contagens e runtime estão todos legíveis. O card **Sessões do painel** não é renderizado para ele — ausência, não card vazio —, e a escrita continua fechada no servidor (`revokePanelSessionAction` segue por `requireInstallationOwner`; `session-actions.test.ts` prova que a tentativa dele redireciona e a linha não é revogada) |
| **QA-LPW-02** (MEDIUM) — sessões identificadas por id opaco | **fechado** | `qa2-owner-names-and-revokes` 30/30: toda linha viva é apresentada por e-mail (`data-session-user`), inclusive a do próprio dono, que vem de `installations.owner_email` e não depende de rede. O id cru continua na segunda linha, que é o que a auditoria grava |
| **QA-LPW-03** (LOW, conselho) — seletor do roteiro não era único | **fechado** | De propósito **não** zerei `owner_sessions`: rodei com **três** sessões vivas, a condição exata que reprovava. `[aria-label="Revogar a sessão de admin@simulacao.test"]` casa com **1** elemento, e a marcação "Esta sessão" aparece exatamente uma vez |

Nada bloqueante restou. Um conselho novo, não bloqueante, em
`## Regression/security notes` (QA-LPW-04, doc da bancada).

## CAP/AC evidence table

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-lpw-workspace-entitlement | AC-lpw-01 | PASS | `npm test -- tests/app-entitlements.test.ts tests/licenses*.test.ts tests/workspace-member-removal.test.ts` em `C:/dev/aioson-com` (5 arquivos, **109 testes**, AC-lpw-01 citado 4×) + provedor vivo: `func@simulacao.test` (MEMBER, **sem compra pessoal**) recebe `entitlement: active`; `estranho@simulacao.test` recebe `missing`, o download responde `403 app_subscription_required` com 83 bytes de JSON (nenhum byte de build) e `activate` devolve `403 activation_denied` |
| CAP-lpw-workspace-entitlement | AC-lpw-02 | PASS | `pnpm --filter @aioson-play-online/core test -- tests/install-wizard/marketplace-client.test.ts` (15 testes, as cinco razões distintas entre si) + roteiro `qa2-catalog-entitlement-states` **15/15**: com a assinatura feita **pelo workspace**, o card `paid-deck` do catálogo real mostra "Assinatura deste app ativa" e oferece instalar — painel inalterado, sem compra pessoal |
| CAP-lpw-workspace-entitlement | AC-lpw-05 | PASS | `pnpm --filter @aioson-play-online/panel test -- tests/lib/entitlement-states.test.ts` + `tests/app-entitlements.test.ts` (AC-lpw-05 citado 2×: FREE não consulta workspace nem assento) + roteiros `qa2-catalog-entitlement-states` e `qa2-entitlement-refusals`: o card `free-deck` atravessa `paid_expired`, `paid_missing` e `invalid` sem nunca falar de assinatura |
| CAP-lpw-workspace-entitlement | AC-lpw-12 | PASS | `marketplace-client.test.ts` + `entitlement-states.test.ts` + roteiro `qa2-entitlement-refusals` **23/23**: no catálogo real, `paid_expired` mostra "Assinatura deste app vencida" e `paid_missing` mostra "Requer assinatura deste app", cada um provado **ausente** enquanto o outro está na tela |
| CAP-lpw-workspace-entitlement | AC-lpw-13 | PASS | `pnpm --filter @aioson-play-online/panel test -- tests/lib/aioson-com-client.test.ts` (29 testes) + `qa2-entitlement-refusals`: com o provedor devolvendo `{unexpected:true}` em 200, o card do `paid-deck` **não existe** e nenhuma linha da tela afirma direito ativo; o FREE segue |
| CAP-lpw-seat-own-identity | AC-lpw-03 | PASS | `tests/licenses.test.ts` em `aioson-com` (AC-lpw-03 citado 3×) + `npx vitest run src/services/__tests__/licensing.test.ts` em `C:/dev/aioson-play` (24 testes: o Bearer é o da sessão local, uma leitura por chamada) + ciclo vivo em `/api/licenses/me`: `dono@`→`maquina-dono`, `admin@`→`maquina-nova`, `func@`→`qa-maquina` — **cada conta enxerga só o próprio dispositivo**, com `devices_in_use: 3` completo. Gravado em `qa2-seat-contract-on-the-bench` **10/10** |
| CAP-lpw-seat-own-identity | AC-lpw-04 | PASS | `tests/licenses.test.ts` + `tests/licenses-release-seat.test.ts` (AC-lpw-04 citado 8×) + ciclo vivo completo: 4º dispositivo → `409 seat_limit` com `max_devices: 3` e a lista de quem ocupa; liberar assento de colega → `403 seat_not_yours` (duas contas diferentes); liberar o próprio → `200` e a contagem cai para 2; a máquina seguinte entra; a mesma máquina duas vezes → **um** assento (RULE-lpw-10). Gravado em `qa2-seat-contract-on-the-bench` **10/10** |
| CAP-lpw-lease-revocation | AC-lpw-06 | PASS | `cargo test --manifest-path src-tauri/Cargo.toml licensing` em `aioson-play` (**44 testes**): `workspace_right_offline_inside_window_still_opens` — direito de origem workspace, sem rede, dentro do prazo, abre |
| CAP-lpw-lease-revocation | AC-lpw-07 | PASS | Mesmo comando: `workspace_right_denies_when_window_expires` (`revalidation_required`), `workspace_right_keeps_rollback_protection` (RULE-lpw-11) e `workspace_summary_names_the_workspace_and_offers_its_owner`; `license-status-ui.test.ts` e `tests/licenses-routes.test.ts` (AC-lpw-07 citado 2×) |
| CAP-lpw-lease-revocation | AC-lpw-08 | PASS | `tests/licenses.test.ts`, `tests/licenses-routes.test.ts` e `tests/workspace-member-removal.test.ts` em `aioson-com` (AC-lpw-08 citado 5×, todos verdes): a remoção grava `ProjectMemberRemoval` (quem saiu, quem removeu, quando) na mesma transação. A outra metade, ao vivo em `qa2-seat-contract-on-the-bench` **10/10**: o **mesmo dispositivo** revalida `valid: true` para o membro e `valid: false` para quem está fora do workspace — a membership é lida NA CHAMADA, então quem sai perde o app já na primeira revalidação |
| CAP-lpw-lease-revocation | AC-lpw-15 | PASS | `entitlement-states.test.ts` + roteiro `qa2-catalog-entitlement-states` **15/15** e leitura direta: com o direito do workspace revogado, `select slug,status from apps` → `paid-deck running`, `https://paid-deck.127-0-0-1.sslip.io/` responde **HTTP 200**, e a recusa aparece só no catálogo (RULE-lpw-09) |
| CAP-lpw-workspace-binding | AC-lpw-09 | PASS | `pnpm --filter @aioson-play-online/panel test -- tests/lib/auth-actions.test.ts` (31 testes: sucesso grava; recusa e rede fora não gravam nem navegam) + roteiro `qa2-link-workspace-reaches-provider` **22/22** partindo de `project_id NULL` que eu mesmo zerei: o clique em **Vincular e continuar** grava `ws-local`, `GET .../members` do provedor confirma `project_id: ws-local`, e a auditoria ganha a linha **190** `panel_workspace_linked` às 02:38:33, sem Bearer |
| CAP-lpw-workspace-binding | AC-lpw-10 | PASS | Roteiros `qa2-coadmin-settings-from-sidebar` **25/25** (ADMIN entra e usa o painel), `qa2-stranger-refused-before-session` **17/17** (`estranho@` → `/login/ownership-rejection`) e `qa2-member-role-too-low` **8/8** (`func@`, papel MEMBER, também recusado — o mesmo estado de um co-administrador rebaixado). `select owner_user_id, count(*) from owner_sessions` só tem linhas do dono e do ADMIN: **nenhuma sessão nasceu** para `local-89cb493e5e16` nem `local-3ddc0ddca3f2`, e as recusas 192 e 193 estão na trilha com `ownership_mismatch` |
| CAP-lpw-workspace-binding | AC-lpw-11 | PASS | `licenca-por-workspace-migrations-contract.test.ts` (8 testes: a DDL não encosta em `vps_hostname`) + `qa2-link-workspace-reaches-provider`: **Hostname do VPS** legível antes e depois do vínculo, `ws:ws-local` provado ausente da tela, e no banco `project_id=ws-local` e `vps_hostname=aioson-vps` lado a lado |
| CAP-lpw-workspace-binding | AC-lpw-14 | PASS | `session-actions.test.ts` (17 testes) + a travessia de dois navegadores: `qa2-owner-names-and-revokes` **30/30** (escolher pela pessoa, modal do design system, linha some e não volta após `reload`) e `qa2-coadmin-cut-on-next-request` **14/14** (a requisição seguinte cai em `/login`, e um login novo dele ainda funciona). Banco: `owner_sessions.id=58` ganhou `revoked_at 02:29:38`; auditoria **188** com `{"revoked_user_id":"local-c8ddf7d157dc","revoked_session_row_id":"58"}` e nenhum Bearer |

## Commands executed and results

- `aioson preflight . --agent=qa --feature=licenca-por-workspace`: READY
- `aioson prototype:check . --feature=licenca-por-workspace --strict`: `not_applicable` (a feature declara `prototype_status: none`)
- `aioson rules:check . --changed`: **RULES=OK**, **0 HIGH**; 8 achados `[MED]` de `docs/code-size-limits` (conselho — ver notas)
- `aioson ac:test-audit . --feature=licenca-por-workspace --strict`: BLOCKED por limitação de escopo do varredor (ver notas) — 5 ACs com `target_repo` nos repos irmãos
- `aioson gate:check . --feature=licenca-por-workspace --gate=D`: **PASS** — 16/16 ACs cobertos, verificação técnica executada
- `aioson gate:approve . --feature=licenca-por-workspace --gate=D`: **APPROVED**
- `pnpm --filter @aioson-play-online/panel test -- tests/lib/{session-actions,session-store,auth-actions,client-boundary}.test.ts`: PASS (4 arquivos, **62 testes**)
- `pnpm --filter @aioson-play-online/core test -- tests/migrations/ tests/install-wizard/marketplace-client.test.ts`: PASS (5 arquivos, **44 testes**)
- `pnpm typecheck`: PASS (5 projetos)
- `pnpm test`: PASS — shared 20, panel **587** (40 arquivos), core **669** (+12 skipped), hosting 163 → **1439 testes verdes**
- `npm test -- tests/app-entitlements.test.ts tests/licenses.test.ts tests/licenses-release-seat.test.ts tests/licenses-routes.test.ts tests/workspace-member-removal.test.ts` em `C:/dev/aioson-com`: PASS (5 arquivos, **109 testes**)
- `cargo test --manifest-path src-tauri/Cargo.toml licensing` em `C:/dev/aioson-play`: PASS (**44 testes**)
- `npx vitest run src/services/__tests__/licensing.test.ts src/pages/marketplace/license-status-ui.test.ts` em `C:/dev/aioson-play`: PASS (2 arquivos, **24 testes**)
- `aioson browser:run` × 8 roteiros próprios (`qa2-*`), dois Chrome por `--cdp` (19230 dono, 19231 co-administrador): **8 PASS**, 154 passos
- Ciclo de assentos pelo HTTP real do provedor (`activate` / `me` / `release-seat`): PASS

### Roteiros de QA e relatórios

| Roteiro | Passos | Ids provados | Relatório |
|---|---|---|---|
| `qa2-coadmin-settings-from-sidebar` | 25/25 | AC-lpw-10, 11, 14 | `.aioson/context/features/licenca-por-workspace/browser/qa2-coadmin-settings-from-sidebar.json` |
| `qa2-owner-names-and-revokes` | 30/30 | AC-lpw-14 | `…/browser/qa2-owner-names-and-revokes.json` |
| `qa2-coadmin-cut-on-next-request` | 14/14 | AC-lpw-14, 10 | `…/browser/qa2-coadmin-cut-on-next-request.json` |
| `qa2-link-workspace-reaches-provider` | 22/22 | AC-lpw-09, 11, 10 | `…/browser/qa2-link-workspace-reaches-provider.json` |
| `qa2-stranger-refused-before-session` | 17/17 | AC-lpw-10 | `…/browser/qa2-stranger-refused-before-session.json` |
| `qa2-member-role-too-low` | 8/8 | AC-lpw-10, 14 | `…/browser/qa2-member-role-too-low.json` |
| `qa2-catalog-entitlement-states` | 15/15 | AC-lpw-02, 05, 12, 15 | `…/browser/qa2-catalog-entitlement-states.json` |
| `qa2-entitlement-refusals` | 23/23 | AC-lpw-05, 12, 13 | `…/browser/qa2-entitlement-refusals.json` |
| `qa2-seat-contract-on-the-bench` | 10/10 | AC-lpw-03, 04, 08 | `…/browser/qa2-seat-contract-on-the-bench.json` |
| `qa2-free-quota-unchanged` | 8/8 | AC-cloud-13, AC-lpw-05, 02 | `…/browser/qa2-free-quota-unchanged.json` |

Os dez ficam em `.aioson/qa/walkthroughs/licenca-por-workspace/` e são
replayáveis com a linha `Replay:` do próprio relatório.

Dois deles precisam de nota, porque não rodam sobre o painel:

- `qa2-seat-contract-on-the-bench` roda a partir da **página do próprio provedor
  simulado** (`http://localhost:15080`), não do painel. Motivo técnico: as
  chamadas autenticadas de licença exigem preflight CORS que a bancada não
  serve, então do painel elas morrem em `Failed to fetch` — mesma-origem é a
  única forma de dirigi-las por navegador. O que ele prova é o contrato HTTP
  que `docker/dev-vps/marketplace/server.mjs` entrega **neste** repositório
  (Fase 3 do plano); o cliente que o consome é o Play desktop, coberto por
  `cargo test licensing` e `licensing.test.ts` no `aioson-play`.
- `qa2-free-quota-unchanged` exigiu `PLAY_FREE_APP_QUOTA=1` no `.env` da
  bancada e um `systemctl restart aioson-panel.service`. **Restaurei os dois**
  ao terminar (`.env` do backup, serviço `active`, `grep -c` da variável = 0).

## Production-path smoke

- **Entry:** `https://play.127-0-0-1.sslip.io/login` no `docker/dev-vps` (painel Next standalone atrás do Caddy), dois Chrome independentes por `--cdp` — o cookie de sessão é HttpOnly e num navegador só o segundo login substitui o primeiro
- **Trigger:** o co-administrador `admin@simulacao.test` entra no navegador B e **clica em Configurações na barra lateral**; no navegador A o dono `dono@simulacao.test` abre Configurações › Sessões do painel, clica em **Revogar a sessão de admin@simulacao.test** e confirma no modal
- **Real boundary:** Server Action `revokePanelSessionAction` → `requireInstallationOwner` (via `resolvePanelOwnership`) → `PrismaOwnerSessionStore.revoke` (soft-delete em `owner_sessions.revoked_at`) → `PrismaPanelAuditEmitter`. No caminho de leitura, `listPanelSessionsForOwner` devolve `null` para quem não é dono, **sem redirecionar**
- **State change:** `owner_sessions` linha **58** passa a ter `revoked_at = 2026-09-09 02:29:38.724`, e `install_audit_log` ganha a linha **188** `panel_session_revoked` com `{"revoked_user_id":"local-c8ddf7d157dc","revoked_session_row_id":"58"}`. Nenhuma linha da trilha inteira casa com `bearer`/`eyJ` (consulta direta: 0)
- **Visible result:** o co-administrador **abre Configurações inteira** (o que a entrega anterior tirava dele) e não vê o card de sessões; o botão some da lista do dono e não volta depois de `reload`; e no navegador B, **sem tocar em nada**, a navegação seguinte para `/apps` e depois `/settings` termina em `/login`. O acesso caiu na requisição seguinte, que é o que AC-lpw-14 promete

## Prototype fidelity and approved deviations

`prototype_status: none`, confirmado por `prototype:check --strict`
(`not_applicable`). Verifiquei contra PRD, plano, repositório e comportamento
real. As telas tocadas aqui já existiam (FirstRun › Vincular Workspace,
Configurações › Workspace e Sessões, login do painel); as telas novas de assento
e dispositivo vivem no `aioson-com`, fora deste repositório.

`feature:trace` traz `visual.measured: false` porque **não há protótipo gravado**
— não é medição faltando, é ausência declarada. A implementação **está** medida
(`visual-implementation.json`, 2026-09-09T00:34): `craft 3/4 | materials 4/7 |
tells 3 | precision 36/100`, com `conformance_state: not-compared` e a razão
explícita "no recorded prototype evidence — nothing to hold the implementation
to". O único `issue` (cards aninhados 5 níveis) e os 12 warnings (aderência de
token 37%, 42 espaçamentos fora da grade de 4px) são do interface root inteiro,
anteriores a esta entrega e sem AC que os prometa: conselho, não critério.

## Prototype binding resolution

- Vínculo corrente: **none** — a feature declara explicitamente que não tem protótipo vinculante neste repositório.
- Exclusões históricas declaradas no PRD e respeitadas: `.aioson/briefings/painel-peles/prototype.html` (owner `painel-peles`, `in_progress`) e `.aioson/briefings/project-deploy-channel/prototype.html` (owner `project-deploy-channel`, `qa_failed`). Nenhuma foi usada como critério.
- Identidade: `.aioson/context/identity.md` (`project`, Design-DNA v1 Tinta & Ouro).

## Engineering-control evidence and recovery result

| Controle | Verificação de QA | Resultado |
|---|---|---|
| compatibility (direito) | `marketplace-client.test.ts` + `entitlement-states.test.ts` + `app-entitlements.test.ts` + os três modos no catálogo real | PASS — as cinco razões seguem distinguíveis, os quatro estados intactos, e `app_subscription_required` ≠ `app_subscription_expired` até o texto na tela |
| data/schema & recovery | `tests/migrations/` (29 testes) + leitura direta do MySQL da bancada | PASS — `installations.project_id` nullable ao lado de `vps_hostname NOT NULL`, e o enum `AuditAction` com `panel_workspace_linked`, `panel_workspace_link_failed` e `panel_session_revoked`. **Recuperação exercitada por mim:** zerei `project_id` para `NULL`, a linha continuou válida (o painel mostrou "Nenhum workspace vinculado" e o hostname intacto) e o revínculo pela tela restaurou o estado |
| authorization / ownership | Quatro contas no painel real + `session-actions.test.ts` + `licenses-release-seat.test.ts` | PASS — dono entra; ADMIN entra e **agora mantém Configurações**; MEMBER e estranho são recusados antes de existir sessão; co-administrador não revoga ninguém (leitura devolve `null`, escrita redireciona); membro libera só o próprio assento (`403 seat_not_yours` provado com duas contas) |
| validation | `auth-actions.test.ts` (31) + o vínculo refeito do zero na tela | PASS — o painel não decide o vínculo: só persiste depois de `linkPlayToWorkspace` responder positivo. Recusa e rede fora não gravam nem navegam |
| concurrency / idempotency | Ciclo de assentos no provedor | PASS — a mesma máquina duas vezes continua sendo um assento; a chave é o `deviceId` |
| failure / retry | `cargo test licensing` (44) | PASS — janela válida offline abre, janela vencida nega com `revalidation_required`, relógio recuado força revalidação — tudo com direito de origem workspace |
| observability | Consulta direta em `install_audit_log` | PASS — linhas **novas desta sessão**: 188 `panel_session_revoked`, 190 `panel_workspace_linked`, 192 e 193 `panel_login_rejected`, todas com metadata útil |
| credential egress | Leitura da trilha real, não do teste | PASS — `select count(*) … where metadata like '%bearer%' or '%Bearer%' or '%eyJ%'` → **0** em toda a tabela. `listActive` usa `select` explícito e o tipo devolvido não tem campo de Bearer (`session-store.test.ts`) |
| accessibility / localization | `session-actions.test.ts` (paridade de chaves) + o nome acessível na tela real | PASS — `settings.workspace` e `settings.sessions` com o mesmo conjunto de chaves nos dois locales; o `aria-label` do botão nomeia a pessoa e é único |

## Regression/security notes

- **Regressão geral verde no mesmo tree.** `pnpm typecheck` + `pnpm test`
  (1439 testes) rodados por mim agora; `aioson-com` 109 nas 5 suítes de licença;
  `aioson-play` 44 de Rust e 24 de frontend. O harness do plano já estava 6/6
  executáveis + 3/3 estáticos com `integrity.ok` em 2026-09-09T00:33, e nenhum
  arquivo de produto mudou desde então (o mais recente é de 2026-09-08 21:23) —
  a leitura vale para este tree.
- **`ac:test-audit --strict` reporta BLOCKED** para AC-lpw-03/04/06/07/08 porque
  só varre este repositório, e o PRD marca esses cinco com `target_repo` em
  `aioson-com` e/ou `aioson-play`. **Não é lacuna:** rodei as suítes dos dois
  repos, os ACs estão citados nelas (AC-lpw-03 ×3, AC-lpw-04 ×8, AC-lpw-07 ×3,
  AC-lpw-08 ×5) e todas estão verdes. Em vez de deixar isso como prosa, gravei
  o que eu já tinha verificado à mão em dois roteiros replayáveis
  (`qa2-seat-contract-on-the-bench` e `qa2-free-quota-unchanged`), e o
  `gate:check` fechou em **16/16**.
- **Sobre `AC-cloud-13`:** ele não é um AC desta feature — não está na tabela de
  Acceptance Criteria. O varredor o pega porque o PRD o cita duas vezes em
  prosa: como procedência de RULE-lpw-06 e na tabela de fora de escopo. Ele é da
  feature fechada `play-online-cloud` e tem implementação e teste próprios
  (`apps/panel/lib/free-app-quota.ts`, `apps/panel/tests/lib/free-app-quota.test.ts`,
  três `describe` citando o id). O `--strict` o classificava como `weak` porque
  o id aparece só em `describe` e comentário, nunca num `it`. Não editei teste
  de outra feature para calar a ferramenta: verifiquei **a promessa que ESTA
  entrega faz sobre ele** — "a quota FREE segue idêntica", nas Métricas de
  sucesso do PRD — no painel real, com a quota em 1 e um app PAGO instalado e
  no ar: o uso ficou em **0 de 1**, porque app PAID com assinatura nunca entra
  em `installedFreeCount`. Se alguém quiser o varredor satisfeito sem roteiro,
  a correção é de uma linha no `free-app-quota.test.ts` (nomear o id num `it`),
  e é do Dev — não bloqueia esta entrega.
- **`rules:check`: 0 HIGH.** Os 8 `[MED]` são de `docs/code-size-limits` —
  craft, não lei. Vale registrar que `SettingsPage` foi de ~200 para **230
  linhas lógicas** com a correção; `PanelSessionsCard` **caiu** de 94 para 66
  porque o Dev extraiu `SessionRow`. Conselho para a próxima passagem naquele
  arquivo, não bloqueio desta entrega.
- **QA-LPW-04 (LOW, conselho novo, não bloqueia).** A receita de assentos do
  `docker/dev-vps/README.md` (§ "O simulado modela assento por (licença,
  dispositivo)") mostra `activate` com `{app_slug, device_id}` e descreve em
  prosa o que `release-seat` faz, mas **não mostra o corpo dele** — e
  `release-seat` espera `{license_id, device_id}` (`server.mjs:906`), não
  `app_slug`. Seguir o README leva a `404 not_found` num assento que a pessoa
  de fato tem, e a mensagem parece defeito de produto. Custou-me uma rodada.
  Uma linha `release() { … "license_id":"lic-ws-ws-local-paid-deck" … }` no
  mesmo bloco resolve.
- **Scope drift (advisory, dono: planner/sheldon — não é bloqueio de QA).**
  `workflow:next` aponta 8 arquivos entregues sem linha de plano. Inspecionei os
  8 e nenhum é escopo novo: `session-directory.ts` (a correção QA-LPW-02),
  `aioson-com-client.ts` (`fetchLinkedWorkspace`), os três
  `apps/core/scripts/harness-*.mjs` (autoria de harness que o Sheldon moveu para
  o Dev no carve-out §2c) e `tutorials/index.html` já estão registrados como
  desvio no dossiê — a alternativa que o contrato do Dev permite, porque editar
  o plano depois da implementação derruba o Gate C. Os dois restantes são
  omissões do plano, não desvio de produto: `audit-emit.ts` só espelha no painel
  os três `AuditAction` que o próprio controle de observabilidade do plano exige
  (o plano nomeou apenas o gêmeo em `apps/core/src/audit/types.ts`), e
  `CatalogAppCard.tsx` ganha `data-catalog-slug`, gancho de roteiro no mesmo
  molde do `data-entitlement` que já existia. Registro para o plano ser
  reconciliado na próxima passagem, não como achado de entrega.
- **Segurança:** não existe `security-findings-licenca-por-workspace.json` — o
  `@pentester` não foi acionado nesta feature e não há gatilho concreto novo.
  A superfície sensível (autorização de painel, posse de assento, egress de
  credencial) foi verificada acima na trilha real e nos quatro ramos de
  `requirePanelAccess`. Os dois alargamentos de posse (membro na licença do
  workspace, membro no `release-seat`) são explícitos, mínimos e falham fechados
  nos ramos que exercitei.
- **Ambiente:** o marketplace simulado guarda workspaces e instalações **em
  memória** — um `docker compose restart marketplace` apaga o registro da
  instalação e o co-administrador passa a ser recusado até o vínculo ser
  refeito. Já documentado em `tutorials/index.html` § 4. Estado em que deixei a
  bancada: instalação vinculada a `ws-local`, `paid-deck` no ar com assinatura
  do workspace ativa, três assentos ocupados (`maquina-nova`, `qa2-extra`,
  `qa2-func-2`), o modo do provedor em `list` e o `.env` do painel restaurado do
  backup (sem `PLAY_FREE_APP_QUOTA`, `aioson-panel.service` `active`). O
  `RG-smoke` zera tudo isso antes de replayar.

## Correction packet

Nenhum. Os três achados do ciclo anterior estão fechados e nada bloqueante
apareceu nesta passagem. O único item aberto é o conselho **QA-LPW-04** acima —
documentação da bancada, sem AC associado, e sem impacto no produto entregue.
