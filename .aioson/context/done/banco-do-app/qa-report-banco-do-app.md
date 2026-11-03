---
feature: banco-do-app
verdict: pass
verified_at: 2026-09-11T21:03:50Z
production_entry: https://play.127-0-0-1.sslip.io (painel Next standalone do `aioson-panel.service` atrás do Caddy no `docker/dev-vps`, build de 19:13Z; core `apps/core/dist/api/server-boot.js` do `aioson-play-online.service`, build de 19:12Z — os dois depois da última mudança de código do ciclo de correção, às 19:09Z); canal Catálogo em /install, canal Repositório pela server action `installFromGitHub` de /repository, página do app em /apps/<slug>, CLI `apps/core/dist/cli/index.js uninstall`
---

# QA — banco-do-app (passe final, depois do ciclo de correção 1/1)

## Verdict and blocking findings

**PASS.** Nenhum achado bloqueante.

Os três achados do passe anterior estão corrigidos, e verifiquei cada um na
bancada real com **9 roteiros meus** e conferências no servidor de banco depois
de cada um. Não reaproveitei o smoke nem os roteiros do Dev.

| Achado anterior | Severidade | Estado | Como verifiquei |
|---|---|---|---|
| QA-BDA-01 — o modal prometia manter um banco que a desinstalação apagava | High | **corrigido** | Instalei um app pelo **canal Repositório real**: a mesma server action `installFromGitHub` que o botão da lista chama, com a sessão do dono, sobre um repositório git local no VPS. A lista de repositórios vem de api.github.com, que a bancada não alcança. O card e o modal nomeiam `app_repo_probe` como banco do servidor do Play. Pelo modal e pela CLI, o banco sai com a nota do dono, auditado com `channel: repository`, e o usuário `aioson` do Play continua lá. Na reprodução original (`DATABASE_URL` sem registro), o modal diz que o banco externo não será apagado, e ele sobrevive com os dados do dono |
| QA-BDA-02 — depois do "Retry" a tela não acompanhava a instalação | Medium | **corrigido** | Com o conflito ainda no servidor, o "Retry" reabre o stream a partir da linha 5 (`lastSeq=5`), e o cartão volta com a nova falha ("Tentativa 1/3."). Sem o conflito, o segundo "Retry" leva o log até "App instalado" e a página vai para `/apps` |
| QA-BDA-03 — o modal de aplicar prometia um reinício que não acontece | Low | **corrigido** | O modal diz "O app reinicia se alguma migration for aplicada." e, sem pendências, termina em "Nenhuma migration pendente" |

Observações novas, nenhuma desta feature (detalhes em Regression/security notes):
o canal Repositório sobe o app fora do PM2, então a desinstalação não o para e
o processo continua na porta (código de `bdec159`, anterior à feature); e o
`.env` de um app do Repositório segue com a credencial do próprio Play
(OQ-bda-03, com o @pentester).

## CAP/AC evidence table

Relatórios em `.aioson/context/features/banco-do-app/browser/qa-*.json` e
scripts em `.aioson/qa/walkthroughs/banco-do-app/qa-*.json`. As conferências
no servidor usam `/root/qa-bda.sh`, `/root/qa-repo.sh` e `/root/qa-canary.sh`
dentro do `aioson-vps`, e nenhum deles imprime senha. Os ids de auditoria
(620–660) são desta rodada. Nos ACs cujo caminho o ciclo de correção não tocou,
cito também a evidência do passe anterior, que foi meu e continua verde no
`feature:trace`.

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-bda-wizard-step | AC-bda-01 | PASS | `qa-install-conflict-retry` **43/43** e `qa-wizard-cancel-and-install` **40/40**: o indicador lido do DOM é `url,envs,database,auth,review`; em Envs, 0 inputs e nenhum texto `DATABASE_URL`; a etapa diz "Um banco novo será criado para este app no servidor do Play (MariaDB)." com 0 inputs, selects ou rádios; a Revisão mostra "novo, no servidor do Play (MariaDB)". Core `wizard-database-step.test.ts`, `state-machine.test.ts` e `install-runner.test.ts` verdes |
| CAP-bda-wizard-step | AC-bda-02 | PASS | `qa-wizard-cancel-and-install` passos 3 e 7: o `free-deck` mostra `url,envs,auth,review` antes e depois do `prepare`. `database-requirement.test.ts` 12 (SQLite, `file:`, nenhum dos dois) |
| CAP-bda-wizard-step | AC-bda-16 | PASS | O ciclo de correção não mudou o contrato. `.aioson/docs/integrations/play-online-vps-catalog.md` §3.2, revisado no passe anterior; `vps-catalog-database-contract.test.ts` 5 verdes hoje |
| CAP-bda-provision | AC-bda-03 | PASS | Conflito (BR-bda-11), `qa-install-conflict-retry`: com um `aioson_app_db_probe` criado à mão, duas tentativas param em `provision_database` nomeando o banco (auditoria 621 e 622, `rolled_back: []`); no servidor ficam `apps=0 app_databases=0 users=0 dir=0` e o conflito intacto (valor 42). Cancelar na etapa de banco não cria nada (633 `wizard_cancelled` com `cancelledAtStep: database`; `app_database_create` só aparece em 635, depois de "Instalar agora"). Instalação completa: log com "Banco aioson_app_db_probe criado (MariaDB)", "migration(s) aplicada(s)" e "App instalado"; no servidor, uma linha `play_server`, o usuário em `127.0.0.1` e `localhost`, a `20260911000001_init` e `/api/health` com `"database":"ok"`. Slug de 64 caracteres: `server-provisioner.test.ts` 20 |
| CAP-bda-provision | AC-bda-04 | PASS | Caminho de concessão sem mudança no ciclo (o `server-provisioner.ts` só ganhou `dropDatabase`). Passe anterior: o usuário do app lê o próprio banco e recebe `ERROR 1142` no `aioson_play_online` e no `aioson_auth` e `ERROR 1044` ao criar outro banco, e só tem `ALL ON aioson_app_db_probe.*`. Hoje os usuários criados nasceram com os mesmos dois hosts. `server-provisioner.test.ts` 20 verdes |
| CAP-bda-provision | AC-bda-13 | PASS | Caminhos da imagem e do hosting sem mudança no ciclo. Passe anterior: VPS, tenant hospedado `bda` (`play@%` com `ALL ON *.* WITH GRANT OPTION`, `/api/health` ok no banco do tenant) e imagem de release com e sem `PLAY_DB_ADMIN_URL`. Hoje, VPS: todas as instalações pelo caminho padrão. A imagem `play-online:v0.1.0-bda.1` da bancada é anterior ao ciclo (ver Regression/security notes) |
| CAP-bda-provision | AC-bda-15 | PASS | Canário desta rodada (`qa-canary.sh 619 "2026-09-11 20:40:00"`): a senha do Play, que o canal Repositório põe no `.env` do app e que o core novo lê em `status` e na desinstalação, crua e codificada, aparece **0** vezes na auditoria (620 em diante), 0 nos logs de sessão, 0 no journal do core e do painel (223 linhas) e 0 em `ps`; nenhuma URL com senha na auditoria nem nos logs. Nas páginas, os evals de vazamento dão `clean` em todos os roteiros. Editor de variáveis: `DATABASE_URL` com `type=password` e "Revelar segredo" (`qa-app-page-migrate` 24/24). Auditoria de criar (623, 635, 656), aplicar (626 e 657, com `applied`) e remover (627, 642, 646, 650, 658), sempre com app e nome do banco. A remoção do banco do Repositório agora é auditada |
| CAP-bda-external | AC-bda-05 | PASS | Caminho sem mudança no ciclo. Passe anterior: `qa-release-external-wizard` 64/64 no Play de release sem permissão, com o motivo em texto e só a conexão externa. Hoje, quando o Play serve o app, a etapa não tem nenhum campo de conexão (`qa-install-conflict-retry` passo 12). `wizard-external-database.test.ts` 10 e `app-database-service.test.ts` 13 verdes |
| CAP-bda-external | AC-bda-06 | PASS | Caminho sem mudança no ciclo. Passe anterior: `qa-release-external-wizard` 64/64 (campo mascarado com revelar, `aria-invalid`/`aria-describedby`, causas vindas do servidor incluindo link-local recusado, "Continuar" só depois do sucesso, Revisão só com o host). `connection-tester.test.ts` 35 e `database-connection-field.test.ts` 18 verdes |
| CAP-bda-migrate | AC-bda-07 | PASS | `qa-install-conflict-retry` **43/43** (QA-BDA-02). O cartão nomeia `provision_database`, sem senha. **Primeiro "Retry", com o conflito:** o log ganha a nova linha de erro, o stream reaberto começa em `lastSeq=5` (EventSource observado na página) e o cartão volta com "Tentativa 1/3.". **Segundo "Retry", sem o conflito:** "App instalado" em 5,4 s, "Banco aioson_app_db_probe criado" e ida para `/apps` em 2,6 s. No servidor: 623 `app_database_create`, 625 `install success`, card `play_server` e health ok. As falhas não deixaram resto. `install-stream.test.ts` 4 e `install-database.test.ts` 10 verdes |
| CAP-bda-migrate | AC-bda-08 | PASS | Caminho sem mudança no ciclo. Passe anterior: o processo do app sem o `DATABASE_URL` do Play e sem `PLAY_DB_ADMIN_URL` (`/proc/<pid>/environ`), e `qa-apply-refuses-play-db` 7/7 com a recusa quando o `.env` aponta para o banco do Play. Hoje, tabelas do Play iguais no começo e no fim: 37 tabelas, 26 migrations, md5 dos nomes `7b8d2f60…fdee1`. `script-runner-env.test.ts` 3, `deploy.test.ts` 5 e `migration-runner.test.ts` 7 verdes |
| CAP-bda-migrate | AC-bda-14 | PASS | Caminho sem mudança no ciclo. Passe anterior: `qa-update-with-database` 18/18 e `qa-update-refused-no-database` 13/13 (recusa com `database_required`, versão mantida). `apps-update-database.test.ts` 8 verdes hoje |
| CAP-bda-settings | AC-bda-09 | PASS | As origens no card real do build corrigido, sem senha: **servidor do Play** (`qa-install-conflict-retry`: `aioson_app_db_probe · MariaDB · servidor do Play`, sem "Criar banco"); **banco do canal Repositório** (`qa-repository-install-card` **18/18**, três execuções: `app_repo_probe` em "servidor do Play", sem o texto "conexão que o Play não criou", sem "Criar banco"); **container gerenciado** (`qa-container-card` **17/17**: `app_flow_deck`, remoção por modal com o nome digitado, Cancelar sem efeito); **conexão que o Play não criou** (`qa-uninstall-unrecorded-database` **9/9**: "conexão que o Play não criou, em 127.0.0.1"); **sem banco** (`qa-create-database-final`: `data-kind="none"` com "Criar banco"). `app-database-card.test.ts` 16 verdes |
| CAP-bda-settings | AC-bda-10 | PASS | `qa-create-database-final` **26/26**, a regressão do estado "sem banco" depois da mudança de `status`: o modal "Criar banco para db-probe?" traz a consequência; Cancelar fecha sem mudar nada; confirmar mostra "Criando o banco no servidor do Play, aplicando as migrations e reiniciando o app…" e termina em "Banco criado e migrations aplicadas"; o card passa a `play_server`. No servidor, as demais chaves do `.env` têm o mesmo hash (`d45261107d665894`, 6 linhas), `DATABASE_URL` foi acrescentado, o pid mudou (35840 → 36020, reiniciou) e a auditoria registra 656 `app_database_create trigger app_page` e 657 `app_database_migrate applied 1`. Falha e concorrência sem mudança no ciclo: passe anterior (`qa-create-database-failure` 21/21; dois `create` simultâneos criam um banco só) e `app-databases-router.test.ts` 22 verdes |
| CAP-bda-settings | AC-bda-11 | PASS | `qa-app-page-migrate` **24/24** (QA-BDA-03): o modal diz "As migrations alteram o banco do app e não são desfeitas automaticamente. O app reinicia se alguma migration for aplicada."; Cancelar fecha o `<dialog>` sem ação; confirmar dá "Nenhuma migration pendente" (auditoria 626, `applied: 0`). Pendentes e falha sem mudança no ciclo: passe anterior (`qa-apply-pending` 6/6, `qa-apply-failure` 7/7 com o mesmo pid) |
| CAP-bda-settings | AC-bda-17 | PASS | Guardas de sessão sem mudança no ciclo: `database-actions.ts` só ganhou o campo de tipo `channel`, e `uninstallAppAction` confere a sessão antes de chamar o core. Passe anterior: `qa-session-revoked-action` 9/9 e 401 no core sem `x-internal-auth`. `database-actions.test.ts` 9 e `app-actions.test.ts` 20 verdes hoje |
| CAP-bda-uninstall | AC-bda-12 | PASS | **Banco do canal Repositório, pela página** (QA-BDA-01): em `qa-repository-install-card`, o modal (`<dialog>` aberto) diz "O banco app_repo_probe será apagado do servidor do Play, com todos os dados.", o verbo fica desabilitado sem o slug e Cancelar não muda nada. Em `qa-repository-uninstall` **10/10**, confirmar faz `POST /apps/repo-probe → 303` e o app sai de `/apps`. No servidor, `app_repo_probe` sumiu com a nota do dono, `aioson@localhost` continua lá, o banco do Play segue com 37 tabelas, e a auditoria registra 646 `app_database_remove` `{kind: play_server, channel: repository, trigger: uninstall}` e 647 `uninstall` com `app_database: play_server` (a primeira execução deu o mesmo resultado: 642/643). **Pela CLI:** `uninstall repo-probe --actor qa-cli` roda `app_database_removed`, o banco some e o usuário do Play continua (650/651). **Reprodução original:** `qa-uninstall-unrecorded-database` 9/9; depois, `app_db_probe` continua com a linha do dono e a auditoria 639 registra `app_database: external`, sem `app_database_remove`. **Banco que o Play criou:** `qa-uninstall-play-server` 15/15 (o modal nomeia `aioson_app_db_probe` e o usuário; banco, os dois hosts, linha e diretório somem, 627/629); CLI com linha em `app_databases`: 658/660, sem falha parcial. **Reinstalar** cria o banco de novo (635 e 656). Externo com linha e container: `uninstall.test.ts` 24 (inclui a concordância entre o status e a desinstalação para seis origens) |

## Commands executed and results

- `aioson preflight . --agent=qa --feature=banco-do-app`: artefatos e gates A–C ok; bloqueado só pelo relatório FAIL anterior (`capability_runtime_evidence_missing` em AC-bda-12)
- `aioson prototype:check . --feature=banco-do-app --strict`: `not_applicable` (sem protótipo vinculado)
- `aioson ac:test-audit . --feature=banco-do-app --strict`: PASS, 19/19 cobertos (sinal, não prova)
- `aioson feature:trace . --feature=banco-do-app --json`: 6 CAPs obrigatórias, 17 ACs, `gaps: []`, `browser.measured: true`, nenhum relatório de navegador falhando no fim
- `npx vitest run` com os 22 arquivos da feature em `apps/core` (inclui `uninstall`, `app-database-service`, `server-provisioner` e `app-databases-router` do ciclo): PASS, **337** testes
- `npx vitest run` com os 8 arquivos da feature em `apps/panel` (inclui `install-stream`, `uninstall-confirm`, `app-actions` e `app-database-card` do ciclo): PASS, **95** testes
- `aioson rules:check . --changed`: **RULES=OK**, 0 HIGH; os `[MED]` são de tamanho, nenhum nos arquivos do ciclo, e o de identificador em português aponta `apps/hosting/tests/app-contract-both-modes.test.ts` (`gateway-ia-central`)
- Bancada: builds do core (19:12:50Z) e do painel (19:13–19:14Z) no `aioson-vps` e serviços reiniciados depois deles; a última mudança de código do ciclo é de 19:09:15Z, e nada em `apps/` mudou depois além de `schema.postgresql.prisma` gerado, do script de smoke e do README
- 9 roteiros meus, `aioson browser:run . --script=.aioson/qa/walkthroughs/banco-do-app/<nome>.json --url=https://play.127-0-0-1.sslip.io --slug=banco-do-app --cdp=http://127.0.0.1:9222`, todos verdes na última execução: `qa-install-conflict-retry` 43/43, `qa-app-page-migrate` 24/24, `qa-uninstall-play-server` 15/15, `qa-wizard-cancel-and-install` 40/40, `qa-uninstall-unrecorded-database` 9/9, `qa-repository-install-card` 18/18 (3×), `qa-repository-uninstall` 10/10, `qa-container-card` 17/17 e `qa-create-database-final` 26/26; `qa-setup-install` só como preparação (`--no-persist`, 14/14)
- `qa-repository-uninstall` falhou uma vez **no meu último passo**: o seletor `a[href="/apps/flow-deck"]` casava primeiro com uma cópia oculta. A desinstalação já tinha passado (303, app fora da lista, conferido no servidor). Troquei o alvo pelo título do card, reinstalei pelo Repositório e repeti: verde
- `docker exec aioson-vps bash /root/qa-repo.sh cli`: `✔ uninstalled repo-probe`, `app_database_removed`, saída 0
- `docker exec aioson-vps bash /root/qa-bda.sh cli-uninstall`: `✔ uninstalled db-probe`, sem falha parcial, saída 0
- `docker exec aioson-vps bash /root/qa-canary.sh 619 "2026-09-11 20:40:00"`: 0 em todas as superfícies
- `docker exec aioson-vps bash /root/qa-bda.sh play-fingerprint` no começo e no fim: `tabelas=37 migrations=26 nomes=7b8d2f600757b38809608bcc117fdee1 usuario_play=1` nas duas vezes

## Production-path smoke

- Entry: `https://play.127-0-0-1.sslip.io/apps/repo-probe` no Chromium do CDP, na sessão do dono. O app foi instalado pelo canal Repositório de produção (`installFromGitHub` sobre `file:///opt/aioson/qa-git/repo-probe.git`), e os relatórios são `.aioson/context/features/banco-do-app/browser/qa-repository-install-card.json` e `.aioson/context/features/banco-do-app/browser/qa-repository-uninstall.json`
- Trigger: "Desinstalar" → ler a linha do banco no modal → digitar `repo-probe` → confirmar
- Real boundary: `POST /apps/repo-probe` (server action `uninstallAppAction`, 303) → tRPC `apps.uninstall` → `LifecycleUninstall.uninstall` → `AppDatabaseService.removeForUninstall` → `PlayServerProvisioner.dropDatabase` no MariaDB do VPS. A mesma remoção roda pela CLI `uninstall`
- State change: `app_repo_probe` apagado com a nota do dono, a linha do app removida, auditoria 646 `app_database_remove` `{database: app_repo_probe, kind: play_server, channel: repository, trigger: uninstall}` e 647 `uninstall` com `app_database: play_server`; o usuário `aioson@localhost` do Play e as 37 tabelas do banco do Play intactos
- Visible result: o card mostrava `app_repo_probe` em "servidor do Play"; o modal disse "O banco app_repo_probe será apagado do servidor do Play, com todos os dados."; depois de confirmar, `/apps` sem o `repo-probe` e a lista seguindo servida pelo core (flow-deck e paid-deck)

## Prototype fidelity and approved deviations

Sem protótipo (`prototype_status: none`). A baseline do PRD é o assistente, o
card e o `Dialog` existentes. Criar, aplicar, remover container e desinstalar
confirmam no `<dialog>` aberto por `showModal`, e isso foi conferido pelo
`dialog.open` nos roteiros.

Desvios que conferi e aceito como técnicos:

- **Remoção do banco do Repositório passou do painel para o core** (o plano
  mantinha o `dropAppDatabase` do painel em "Desinstalação"). O painel não apaga
  mais banco nenhum: `app-actions.ts` não tem `$executeRaw`, e o teste trava isso.
  A confirmação e a desinstalação vêm da mesma classificação do core, que é o que a
  RULE-bda-07 pede (remover o que o Play criou depois de a confirmação nomeá-lo;
  nunca apagar o que foi apresentado como externo). O banco do Repositório é
  reconhecido só pelo registro que aquela instalação escreve (`install_source`
  github e `manifest_snapshot.database` igual ao nome que o canal dá ao slug),
  e na bancada o canal real escreveu exatamente isso
- **"Aplicar migrations" reinicia só quando aplicou algo**: o modal agora diz
  isso (QA-BDA-03). Com nada pendente, reiniciar só derrubaria o app à toa
- Os do passe anterior continuam: a sombra explícita das duas chaves no
  ecosystem (no lugar de `filter_env`), o procedimento `testConnection` e o
  modal de conectar banco externo no card, e a desinstalação que para quando o
  banco não sai

## Prototype binding resolution

Nenhum protótipo vinculado. As referências históricas que o PRD exclui não foram
usadas como autoridade: `.aioson/briefings/project-deploy-channel/prototype.html`
(`project-deploy-channel`) e `.aioson/briefings/painel-peles/prototype.html`
(`painel-peles`). `feature:trace` dá `visual.measured: false` porque não há
protótipo com o qual comparar; não é lacuna da entrega.

## Engineering-control evidence and recovery result

- **data/schema & recovery**: sem migration nova no ciclo. Recuperação exercida
  hoje no real: duas falhas por conflito sem resto nenhum e o "Retry" concluindo;
  "Criar banco" reescreve só o `DATABASE_URL`
- **isolation (RULE-bda-01)**: tabelas do banco do Play iguais no começo e no fim
  (37, 26 migrations, mesmo md5 dos nomes); `dropDatabase` recusa o banco do Play
  e só aceita identificador `^[a-z0-9_]+$` (`server-provisioner.test.ts`)
- **secrets (RULE-bda-04)**: o canário acima, e o card e o modal de um app do
  Repositório sem a credencial do Play que está no `.env` dele
- **observability**: `app_database_remove` agora cobre também o banco do
  Repositório, com `channel: repository`, pela página e pela CLI
- **failure/retry**: o "Retry" reabre o stream depois da última linha mostrada;
  uma recusa do core devolve o cartão (`install-stream.test.ts`)
- **authorization**: guardas de sessão intactas; o painel só chama `apps.uninstall`
  depois de `getOwnerUserId()`
- **concurrency, validation/SSRF, privilege elevation, compatibility,
  accessibility/localization, dependency**: sem mudança no ciclo; valem as
  evidências do passe anterior e as suítes focadas verdes hoje. Os textos novos
  (`apps.uninstall.database.playServerRepository` e o de aplicar) estão nos dois
  locales

## Regression/security notes

- **Fora desta feature — canal Repositório:** o app sobe desanexado, fora do PM2
  (`startAppProcess` em `apps/panel/lib/install-actions.ts`, de `bdec159`; o
  arquivo não mudou nesta feature). A desinstalação registra `pm2_stop` e
  `pm2_remove` como falha parcial ("process or namespace not found"), e o
  processo continua escutando a porta (3300 na bancada) sem diretório e sem
  banco. Isso contraria a decisão "Port reuse imediato pós-uninstall" para apps
  do Repositório. Encerrei os processos que meus roteiros deixaram. Recomendo
  levar ao dono do canal Repositório; não bloqueia o banco-do-app
- **Para o @pentester (OQ-bda-03, sem bloquear):** a instalação real pelo
  Repositório confirmou que o `.env` do app recebe o usuário `aioson` do próprio
  Play (`user=aioson host_db=127.0.0.1:3306/app_repo_probe`), com os privilégios
  dele. Continuam também as duas notas do passe anterior: o valor inteiro do
  `DATABASE_URL` no atributo `value` do editor e o ecosystem de um app
  desinstalado que fica no disco
- **Imagem de release:** a `play-online:v0.1.0-bda.1` da bancada (o Play `:28443`
  e o tenant `bda`) é anterior ao ciclo de correção. Nenhum caminho específico
  da imagem mudou, e a próxima build leva a correção (`docker build -f
  docker/release/Dockerfile --build-arg PLAY_RELEASE_VERSION=v0.1.0-bda.1 -t
  play-online:v0.1.0-bda.1 .`)

## Nota de ambiente

Bancada `vps` no fim igual ao começo: flow-deck e paid-deck instalados, o
container `app_flow_deck`, nenhum banco nem usuário de app, nenhuma conexão
GitHub, as mesmas bases e o mesmo banco do Play. Durante a revisão criei e
apaguei um banco em conflito, um `app_db_probe` com dados do dono, um
repositório git local em `/opt/aioson/qa-git` e uma conexão GitHub de bancada
(`qa-bench`, token sem valor). Instalei e desinstalei o `db-probe` quatro vezes
e o `repo-probe` três vezes. Um `pkill` meu atingiu também os processos do
flow-deck e do paid-deck (mesma linha de comando). O PM2 os reiniciou na hora, e
os dois estão `online` com pids novos. O Auth da bancada guarda vínculos
`db-probe` (9) e `repo-probe` (1) das instalações desta feature; o ciclo de
vida desses vínculos é do `auth-servico-embarcado`.

---

_Histórico: o passe anterior (2026-09-11T16:58Z) reprovou por QA-BDA-01 (High),
com QA-BDA-02 e QA-BDA-03 no mesmo pacote. O Dev fechou o ciclo de correção
1/1 às 19:39Z. Este passe final verificou as três correções e a regressão das
superfícies que o ciclo tocou: `status` e a desinstalação no core, e o stream,
o modal de desinstalar e os textos no painel._
