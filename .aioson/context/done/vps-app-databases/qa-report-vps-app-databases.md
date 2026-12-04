---
feature: vps-app-databases
verdict: pass
verified_at: 2026-12-04T06:51:02Z
production_entry: "Painel de produção da VPS Docker da bancada (aioson-plain-os, imagens do RG-build, motor Docker), aberto por túnel SSH http://127.0.0.1:13003 → 127.0.0.1:3003 na VPS; API do túnel do Play em 127.0.0.1:3004 na mesma VPS"
---

# QA — vps-app-databases

## Verdict and blocking findings

**PASS.** Nenhum achado bloqueante.

Verifiquei pelo caminho de produção da bancada (painel e core servidos pelas imagens de produção numa
VPS Docker), com testes, smoke e passeios meus:

- **Testes:** os testes focados rodaram de novo, 533/533.
- **Smoke de ponta a ponta:** 147 verificações, 0 falhas, em 1269 s.
- **Passeio pelo painel:** 86/86 passos, em caminho diferente do do Dev: cartão do app → Bancada →
  consulta salva → credencial → cópia e download → Serviços → modal de remoção → cópias de apps
  removidos.
- **Passeio em 390 px:** 18/18 passos.
- **VPS Inter:** checagem só de leitura. O `nmap` completo de fora achou só 22, 80 e 443.

Ressalvas, nenhuma bloqueante:

1. **Independência parcial.** Este QA rodou na mesma conversa do Claude que fez o DEV, depois de uma
   compactação de contexto, e não numa sessão nova. Para compensar:
   - os passeios são roteiros próprios, com outras asserções, e não os do Dev;
   - o smoke foi reexecutado;
   - a varredura da VPS real foi refeita por mim.

   Os passeios da VPS real do Dev (`real-vps-teste-crud-*`) entram só como apoio.
2. **Prova na VPS real com limites.** A prova é condição da release, não desta fase. Ela usou o
   simulador no lugar do aioson.com, e as leituras do app foram feitas por `docker exec`. O ciclo pelo
   Play do dono com o aioson.com real continua pendente para a tag pública (memória do projeto
   `release-gate-real-vps-proof`).
3. **Telemetria visual em aviso.** Na implementação, craft 2/4 → 1/4 e materiais 2/7 → 0/7, com
   conformidade `partial`: classes utilitárias não são comparadas. A evidência visual do protótipo
   está `stale`. O `prototype-manifest.md` mudou 9 min depois da medição de 01/12 15:31Z, e o
   `prototype.html` medido é idêntico byte a byte (sha256 `0e081e88…`). Isso é recomendação, não
   bloqueio: o `prototype:check --strict` passa com 25/25 interações, e as telas conferem em 1280 e
   390 px.
4. **Open Questions do PRD desatualizadas** (REVIEW-002, encaminhado ao QA):
   - a OQ1 já passou (bancada Ubuntu e VPS Inter 24.04);
   - a OQ3 foi decidida pelo dono;
   - a OQ6 e a métrica de sucesso 1 ainda citam a VPS Locaweb, que o dono trocou pela VPS Inter.

   É texto de documento, sem efeito na entrega. A correção cabe ao @product.

## CAP/AC evidence table

Fontes:

- **QA-W:** `.aioson/context/features/vps-app-databases/browser/qa-vad-cycle-bench.json`, 86/86. Roteiro
  `.aioson/qa/walkthroughs/vps-app-databases/qa/qa-cycle-bench.json`.
- **QA-390:** `.aioson/context/features/vps-app-databases/browser/qa-vad-narrow-390.json`, 18/18.
- **SMOKE:** `.aioson/qa/walkthroughs/vps-app-databases/qa/bench-smoke.log`, de
  `node scripts/testing/vps-databases-bench.mjs --scenario=smoke`: exit 0, 147 PASS.
- **C2:** testes focados do contrato do harness, 533/533. Resumo em
  `.aioson/qa/walkthroughs/vps-app-databases/qa/c2-summary.txt`.
- **REAL:** `.aioson/qa/walkthroughs/vps-app-databases/qa/real-vps-qa-check.txt`.

| CAP | AC | Result | Evidence |
|---|---|---|---|
| CAP-vad-catalog | AC-vad-01 | PASS | QA-W passos 11-13: a Bancada lista "Loja PG PostgreSQL 17.12 · No ar 7,6 MB" e "DB Probe MySQL 8.4.13 · No ar 0 MB" sob "Bancos dos apps". SMOKE "AC-vad-01 both real app databases are in the Docker catalog" e "MySQL opens through the Workbench". Estado vazio: C2 `apps/panel/tests/lib/workbench-tree.test.ts` |
| CAP-vad-catalog | AC-vad-02 | PASS | QA-W passos 14-16: nenhuma chave da árvore é do `aioson-db`; "Por quê?" mostra "Esse banco guarda os dados do painel e do Auth.". SMOKE "AC-vad-02 the platform database is protected" |
| CAP-vad-catalog | AC-vad-03 | PASS | C2 `apps/panel/tests/lib/vps-app-databases-messages.test.ts` (paridade pt-BR/en, sem chave faltando). `aioson rules:check . --changed` → RULES=OK, com source-code-language-convention OK |
| CAP-vad-reach | AC-vad-04 | PASS | QA-W passo 10: faixa de alcance "Fechado. Nenhuma porta aberta". Depois do passeio, `docker port aioson-app-loja-pg-db` e `docker port aioson-app-db-probe-db` vazios. SMOKE "AC-vad-04 Workbench and Play access leave the database port unpublished" (PG e MySQL). REAL: `nmap -Pn -n -p-` de fora na VPS Inter → só 22, 80 e 443 (65532 filtradas); `aioson-app-teste-crud-db published:[]` |
| CAP-vad-reach | AC-vad-05 | PASS | SMOKE "AC-vad-05 opening and closing creates no persistent process, port or container" e "Workbench and Play access leave the same containers, processes and listeners" (PG e MySQL). Ouvintes TCP da VPS da bancada iguais antes do smoke e depois do passeio |
| CAP-vad-workbench-user | AC-vad-06 | PASS | SMOKE "AC-vad-06 grants cover a table created after opening the database" e "the workbench password stays out of process arguments and journals". QA-W passo 53: o `current_user` da Bancada difere do usuário do app na credencial. `pg_roles` no `aioson-app-loja-pg-db`: `aioson_wb_fb228610` com rolsuper=f |
| CAP-vad-workbench-user | AC-vad-07 | PASS | SMOKE: "AC-vad-07 rotation changes the credential ID"; "The rotated Workbench login reads the seeded app data"; "AC-vad-28 old credential generation receives a secret-free refusal" (`credential_rotated`); "<fixture> removed with its stored Workbench credential" (Play e Catálogo, PG e MySQL); "<fixture mysql> opens with a separate Workbench user". MySQL legado com "Trocar senha" desligado: C2 `container-workbench-users.test.ts` e relatório do Dev `browser/credential.json` |
| CAP-vad-workbench-session | AC-vad-08 | PASS | QA-W: passos 18-19 (`DELETE` em somente leitura → `refused-write`), 21-22 (`SELECT` mostra linhas). QA-390 passos 10-11 (consulta no MySQL). SMOKE: "writing is protected", "applies the cell edit", "returns to protected", "edit persists through a new session" |
| CAP-vad-workbench-session | AC-vad-09 | PASS | QA-W passos 26-31: consulta salva no banco `app:loja-pg`; depois do reload, ela aparece em "Consultas salvas" apontando para o banco do app. Lacre de 10 min: C2 `write-grants.test.ts` (`WRITE_GRANT_TTL_MS`, chaves `app:`) |
| CAP-vad-app-credential | AC-vad-10 | PASS | QA-W passos 40-55: com a senha errada, o erro aparece junto do campo e nenhuma credencial aparece; `Esc` fecha. Com a certa, mostra usuário, senha mascarada "••••" com Revelar/Copiar e banco, sem endereço nem porta (passo 53). `Esc` apaga o resultado da tela. Auditoria sem segredo: C2 `app-credential.test.ts` |
| CAP-vad-app-credential | AC-vad-11 | PASS | QA-W passo 52, caso negativo: no `loja-pg`, cujo `loja_pg` tem rolsuper=f (dono do servidor `aioson_owner`), o aviso de administrador fica ausente. O caso positivo (app PG legado) está coberto por C2 `app-credential.test.ts` (`administrator: postgresql && !adminUsername`) e pelo relatório do Dev `browser/credential.json` de 02/12 |
| CAP-vad-catalog | AC-vad-12 | PASS | SMOKE "AC-vad-12 the stopped container is reported as stopped" (`database_stopped`). C2 `app-container-workbench.test.ts` e `container-database.test.ts`. Mensagem e "Ver em Serviços" no painel: relatório do Dev `browser/accessibility-390.json` |
| CAP-vad-pg-owner-split | AC-vad-13 | PASS | SMOKE "AC-vad-13 <fixture> applies migrations and seed and writes through its HTTP handler", nos quatro canais e motores (Play PG e MySQL, Catálogo PG e MySQL). `pg_roles` do `loja-pg` publicado depois da feature: usuário do app sem superusuário. QA-W passo 52: nenhuma tela mostra a senha do dono do servidor |
| CAP-vad-copies | AC-vad-14 | PASS | QA-W passos 60-65: "Fazer cópia agora" acrescenta uma linha "Manual … bytes". Pelo link do painel, "Baixar" entrega 200 com `no-store`, `attachment` e um dump `PGDMP` com mais de 1000 bytes. Token forjado → 404; token malformado → 400. SMOKE "AC-vad-14 postgresql/mysql copy succeeds", "Copy records its date, reason and size", "loja-pg/db-probe downloaded and validated" |
| CAP-vad-copies | AC-vad-15 | PASS | QA-W passos 6-9: o cartão do banco em `/apps/loja-pg` diz "Banco do app (contêiner)" e PostgreSQL; "Abrir na Bancada" abre `app:loja-pg` com `aria-current`. SMOKE "AC-vad-15 postgresql/mysql downloads the selected copy with the edited note" |
| CAP-vad-copies | AC-vad-16 | PASS | SMOKE: "AC-vad-16 refusal identifies the image cleanup holder"; "low disk reports required and available bytes"; "Disk refusal left no partial file"; "Refusals preserve existing copies". `memory_low`: C2 `container-copies.test.ts` |
| CAP-vad-removed-copies | AC-vad-17 | PASS | QA-W passos 76-82: o modal de remoção de `db-probe` aponta para "Cópias de apps removidos", e `Esc` fecha sem remover. A lista mostra `vad-restore-4635f9` com data, tamanho e `database.sql`. SMOKE: "Removal records the app and the copy date and size"; "Each backed-up data source has its own file"; "AC-vad-17 historical backup survives eight days" |
| CAP-vad-removed-copies | AC-vad-18 | PASS | QA-W passos 84-85: o dono baixa `database.sql` pelo painel (200, `no-store`, conteúdo não vazio). Apagar digitando o nome e "Apagar" oculto ao co-administrador: C2 `removed-copies.test.ts` (core e painel) e relatório do Dev `browser/removed-copies.json` |
| CAP-vad-restore | AC-vad-19 | PASS | SMOKE, PG e MySQL: "app and worker are both down while the database loads"; "Docker stop was observed during the PostgreSQL load"; "completes all four steps (outcome: succeeded)"; "app and worker are live after restore"; "app serves the Workbench edit from the restored copy and the later table is gone"; "keeps the named before-restore copy". Apoio: relatório do Dev `browser/real-vps-teste-crud-2-restaurar.json` (VPS Inter, 26/26) |
| CAP-vad-restore | AC-vad-20 | PASS | SMOKE "AC-vad-20 a direct coadministrator restore is denied" (PG e MySQL). Recusa no core por `installationOwner` em `apps/core/src/api/routers/app-container-databases.ts`. Botão oculto: C2 `restore-dialog.test.ts` e relatório do Dev `browser/restore.json` |
| CAP-vad-restore | AC-vad-21 | PASS | SMOKE: "AC-vad-21 the damaged copy reaches the real restore operation"; "a failed load names the damaged and recovered copies"; "rollback brings back the previous data, the app and its worker". Volta que falha: C2 `container-restore.test.ts` |
| CAP-vad-services-docker | AC-vad-22 | PASS | QA-W passos 67-71: Serviços mostra o resumo de memória, `aioson-db`, `aioson-app-loja-pg` e `aioson-app-db-probe-db`, sem `install.sh`. SMOKE: "every labeled container from docker ps --all appears exactly once"; "the platform includes its seven expected roles"; "live memory"; "host RAM and used swap come from procfs" |
| CAP-vad-services-docker | AC-vad-23 | PASS | QA-W passos 72-74: "não usa" para o Redis; o link do banco `aioson-app-db-probe-db` abre `app:db-probe` com `aria-current` na Bancada. SMOKE "AC-vad-23 the database exposes its existing Workbench key and an app without Redis has an unused slot" |
| CAP-vad-services-docker | AC-vad-24 | PASS | SMOKE: "AC-vad-24 starting Auth without an address is refused before a container is created"; "the configured address starts the real Auth"; "the saved Auth address stays visible while the container is stopped"; "Start resumes the same Auth container and /ready responds" |
| CAP-vad-services-docker | AC-vad-25 | PASS | `apps/panel/app/(panel)/services/page.tsx`: o diff da feature tem 13 inserções e 0 remoções. O ramo `AIOSON_RUNTIME_ENGINE === 'docker'` é só acréscimo, e qualquer outro motor cai na página anterior, inalterada. C2 `services-view.test.ts` "AC-vad-25 keeps legacy mode and returns an unavailable view on a failed Docker read" e `docker-services-view.test.ts` ("Tentar de novo" anunciado). Esta bancada não tem instalação PM2 para executar o ramo |
| CAP-vad-tunnel-api | AC-vad-26 | PASS | SMOKE "AC-vad-26 both running app databases expose their version, size and stable keys". C2 `packages/shared/tests/play-contract/schemas.test.ts` (cliente com o esquema antigo) e `apps/core/tests/play-api/apps.test.ts` |
| CAP-vad-tunnel-api | AC-vad-27 | PASS | SMOKE: "AC-vad-27 psql/mysql uses the database and Workbench user from the tunnel"; "a restarted database returns its new private address"; "the Play tunnel reads the same edited note". `no-store`: C2 `apps/core/tests/play-api/databases.test.ts` |
| CAP-vad-tunnel-api | AC-vad-28 | PASS | SMOKE: "stopped database refuses access" (`database_stopped`); "old credential generation receives a secret-free refusal" (`credential_rotated`); "backup accepted as an operation" (202); "The live backup streams with no-store"; "Removed backup streams through the same tunnel"; "Removed app refuses stale access" (`app_not_found`) |
| CAP-vad-tunnel-api | AC-vad-29 | PASS | SMOKE: "AC-vad-29 each successful access and download has a secret-free, owner-attributed tunnel audit event"; "core, proxy and Play API journals contain no returned password or copied row"; "postgresql/mysql cycle leaves no database password in process arguments or journals" |
| CAP-vad-contract | AC-vad-30 | PASS | `sha256sum` do `.aioson/docs/integrations/play-online-vps-contract.md` neste repositório e em `C:/dev/aioson-play` → os dois `9dcb9d2e…279e`. O teste de paridade em C2 rodou, porque o checkout do desktop existe |
| CAP-vad-contract | AC-vad-31 | PASS | Só acréscimos: `git diff d6eda7d6 ee53b698 -- .aioson/docs/integrations/play-online-vps-contract.md` no `aioson-play` dá 230 inserções e 0 remoções. C2 `apps/core/tests/docs/play-online-vps-contract.test.ts` confere a exceção do §7 em `POST /databases/{key}/access` com `Cache-Control: no-store` e "apenas em memória", e o §4 "não limita acessos simultâneos" |
| CAP-vad-catalog | AC-vad-32 | PASS | QA-390, a 390 px: árvore acima da faixa de alcance; página sem rolagem lateral na Bancada (390/390) e em Serviços; tabela de 7 colunas dentro da própria caixa. QA-W: abas Consultar, Cópias e Credencial, faixa de alcance, modais. `prototype:check --strict` → 25/25 interações no contrato. Relatórios 1280 e 390 do Dev de 03/12 |
| CAP-vad-tunnel-api | AC-vad-33 | PASS | SMOKE "AC-vad-33 postgresql/mysql audits the owner and refused session without credentials" (restauração). Revelar, liberar escrita e apagar cópia removida: C2 `app-credential.test.ts`, `removed-copies.test.ts`, `app-container-databases-router.test.ts` e `vps-app-databases-migrations-contract.test.ts` (valores de `AuditAction`) |
| CAP-vad-catalog | AC-vad-34 | PASS | QA-W passos 46, 55 e 79: `Esc` fecha o modal de reautenticação, o da credencial e o de remoção. Estados anunciados (`aria-busy`/`role=status`) e movimento reduzido: relatórios do Dev `browser/accessibility-*` de 03/12 e C2 `docker-services-view.test.ts` e `app-container-workbench.test.ts` |

## Commands executed and results

- `aioson preflight . --agent=qa --feature=vps-app-databases`: só faltava este relatório. Gates A, B e C
  aprovados.
- `aioson prototype:check . --feature=vps-app-databases --strict`: PASS (status ok, 25/25 interações).
- `aioson ac:test-audit . --feature=vps-app-databases --strict`: PASS (34/34 cobertos, 0 fracos;
  oráculo com 0 tautologias e 0 snapshots).
  - Há 1 `skipIf`, a guarda de plataforma do AC-vad-30, que rodou porque o checkout do desktop
    existe.
- `aioson feature:trace . --feature=vps-app-databases --json`:
  - 12 capacidades, 34 ACs, 20/20 promessas cobertas, 0 gaps;
  - visual `stale: true`, que é a ressalva 3.
- C1 do harness: PASS (exit 0, 21 s).
  - `pnpm --filter @aioson-play-online/shared build && pnpm --filter @aioson-play-online/core typecheck && pnpm --filter @aioson-play-online/panel typecheck`
- C2 do harness (comando de `.aioson/plans/vps-app-databases/harness-contract.json`): PASS (exit 0).
  - shared: 11/11;
  - core: 416/416 em 44 arquivos;
  - panel: 106/106 em 13 arquivos.
- `pnpm --filter ./apps/core exec vitest run tests/release tests/install`: PASS (223/223 em 21
  arquivos). Isso inclui o `scripts/release/measured-lists.json` sem commit da prova em VPS real.
- `aioson rules:check . --changed`: RULES=OK, 0 violações.
  - O escopo alterado estava vazio, então rodou a varredura completa;
  - há 672 violações antigas guardadas como dívida em `rules-baseline.json` (OBS-da7bec).
- `BENCH_MARKETPLACE_INTERNAL_URL=http://aioson-vad-restore-marketplace:8080 node scripts/testing/vps-databases-bench.mjs --scenario=smoke`:
  PASS (exit 0, 147 PASS, 0 FAIL, 1269 s).
  - Linha OQ2: "generated root password marker absent".
  - OQ6: pico do cliente de dump em 8,4 MiB no PG e 9,4 MiB no MySQL.
- `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-app-databases/qa/qa-cycle-bench.json --url=http://127.0.0.1:13003 --slug=vps-app-databases`:
  PASS (86/86).
  - Três execuções anteriores pararam em erros do meu roteiro, não do produto:
    - aviso de administrador esperado num `loja-pg` republicado sem superusuário;
    - contagem da lista antes de ela carregar;
    - modal de remoção procurado em `/apps` em vez de `/apps/<slug>`.
  - Os dois erros de console são as recusas 400 e 404 que provoquei com links forjados.
- `aioson browser:run . --script=.aioson/qa/walkthroughs/vps-app-databases/qa/qa-narrow-390.json --url=http://127.0.0.1:13003 --slug=vps-app-databases`:
  PASS (18/18). A primeira execução juntava duas condições num passo só; separadas, as duas passam.
- `nmap -Pn -n -p- --max-retries 1 --min-rate 1500 <VPS Inter>`, de um contêiner alpine descartável:
  só 22, 80 e 443 abertas, 65532 filtradas, 88,8 s.
- SSH só de leitura na VPS Inter com a chave do Play: `docker port` vazio para `aioson-app-teste-crud-db` e
  `aioson-db`. Ouvintes não-loopback: só 22, 80 e 443.

## Production-path smoke

- Entry: http://127.0.0.1:13003/login, o painel de produção da VPS Docker da bancada, por túnel SSH até
  127.0.0.1:3003 na VPS.
- Trigger: o dono entra, abre `/apps/loja-pg` e clica "Abrir na Bancada". Na aba Cópias, clica "Fazer cópia agora" e depois "Baixar".
- Real boundary:
  - `POST http://127.0.0.1:13003/workbench → 200` (server actions do painel → core tRPC `appContainerDatabases.createCopy` / `copyLink`);
  - `GET /api/copies/download?token=… → 200`, pelo `backupDownload` do painel até o core `/copies/:token`, que faz o dump dentro do contêiner `aioson-app-loja-pg-db`.
- State change: a lista de cópias do `app:loja-pg` ganha uma linha nova "Manual … bytes", que persiste
  no core. O arquivo baixado é um dump PostgreSQL de verdade (`PGDMP`, mais de 1000 bytes,
  `Cache-Control: no-store`). `docker port` do banco continua vazio.
- Visible result: a nova cópia aparece no topo da aba Cópias com data, motivo "Manual" e tamanho. Um
  link forjado é recusado (404/400). Relatório:
  `.aioson/context/features/vps-app-databases/browser/qa-vad-cycle-bench.json`.

## Prototype fidelity and approved deviations

- As telas seguem o protótipo nas estruturas verificadas:
  - faixa de alcance "Internet / Dentro da VPS / Pelo Play no computador";
  - árvore por app, com motor, versão, estado e tamanho;
  - abas Consultar, Cópias e Credencial;
  - modais de reautenticação, credencial e remoção;
  - Serviços em "Plataforma" e "Apps";
  - Cópias de apps removidos.
- Desvios aprovados no `## Prototype contract` do PRD, todos conferidos:
  - tela do Play Desktop só como referência;
  - estados de falha da restauração e de `memory_low`;
  - consultas salvas herdadas;
  - números de exemplo;
  - linhas de worker e da API do Play em Serviços;
  - texto de `operation_busy` que nomeia a operação;
  - aviso da remoção apontando para "Cópias de apps removidos" (QA-W passo 77);
  - Auth sem endereço com "Dar um endereço".
- A telemetria visual da implementação recuou (ressalva 3), mas é recomendação: a comparação de
  conformidade fica `partial` porque as classes utilitárias não são comparadas por declaração.

## Prototype binding resolution

- Binding atual: dono `vps-app-databases`, `.aioson/briefings/vps-app-databases/prototype.html` com
  `prototype-manifest.md` (`feature:trace` → `prototype_binding: current`; `prototype:check --strict`
  ok).
- Nenhuma referência histórica foi usada. O PRD declara "Nenhuma referência histórica foi usada".

## Engineering-control evidence and recovery result

- **Segredo em registro (RULE-vad-03):** SMOKE AC-vad-06 e AC-vad-29. Nenhuma senha em `ps`, nos
  journals do core, do proxy, da API e do `journald`. O log do smoke guardado aqui não contém segredo
  (conferido com grep).
- **Dados e migração:** o RG-migrate do harness do Dev passou nas três árvores. `vps-app-databases-migrations-contract.test.ts` passou em C2.
- **Permissões futuras (RULE-vad-06):** SMOKE "grants cover a table created after opening the database".
- **Autorização (RULE-vad-08/18):**
  - SMOKE "a direct coadministrator restore is denied";
  - o core confere `installation.ownerUserId` em restaurar, ver o estado da restauração e apagar cópia
    de app removido (`app-container-databases.ts`);
  - o painel exige reautenticação para revelar a credencial, trocar a senha e restaurar
    (`apps/panel/lib/app-container-db-actions.ts`).
- **Concorrência na VPS (RULE-vad-12):** SMOKE AC-vad-16 com a trava segura por uma limpeza de imagens.
- **Falha e volta da restauração (BR-vad-11):** SMOKE AC-vad-21, com falha injetada, volta da cópia de
  antes e app e worker de volta no ar. Recuperação provada.
- **Recursos (BR-vad-08/09):** recusa por disco no SMOKE, sem arquivo pela metade. `memory_low` em C2.
  Pico do cliente de dump abaixo de 10 MiB (OQ6).
- **Nada residente (RULE-vad-04):** SMOKE AC-vad-05. Os ouvintes da VPS da bancada eram os mesmos antes e depois.
- **Compatibilidade do contrato (RULE-vad-15):** C2 `schemas.test.ts`, mais o hash idêntico nos dois
  repositórios.
- **Acessibilidade e idioma:** C2, paridade de mensagens. `Esc` e foco conferidos no QA-W.

## Bounded correction after the verdict (2026-12-04, pedido do dono)

O dono pediu para corrigir os dois achados que travavam o fechamento e depois fechar. O QA revisou o
diff e reexecutou a evidência.

- **OBS-c39375, produto, `apps/core/src/docker/app-backing-services.ts`:** a espera do MySQL novo
  usava `mysqladmin ping`, que conta como "servidor vivo" qualquer erro que não seja "não conectou".
  Por isso a migração da publicação `vad-play-mysql-07940e` começou às 16:04:22, enquanto o MySQL
  ainda estava no servidor temporário só com socket (`port: 0`). O servidor definitivo só aceitou
  conexões às 16:04:36. O core registrou Prisma P1001.
  - Correção: a espera agora é `mysql --protocol=tcp --host=127.0.0.1 --user=<app> --database=<banco> --execute=SELECT 1`,
    com a senha no ambiente (`MYSQL_PWD`) e nunca nos argumentos.
  - O limite da espera passou de 120 s para 300 s: um MySQL novo levou 193 s para inicializar no
    disco lento da bancada.
  - Prova na bancada, com um MySQL novo da mesma imagem
    (`D:/WSL/vps-app-databases-evidence/qa/mysql-ready-probe-query.sh`): a consulta só passou depois
    de outro contêiner na rede já conseguir consultar, e nunca durante a inicialização.
  - Teste novo:
    `apps/core/tests/docker/app-backing-services.test.ts` "AC-vad-13: hands a new MySQL to migrations
    only after the app user can query its database over TCP".
- **OBS-2f9c45, roteiro, `scripts/testing/vps-databases-bench.mjs`:**
  - as remoções de fixture usam até 180 s (`removeFixture`);
  - as leituras de acompanhamento (`slowRead`) toleram uma resposta perdida dentro do prazo do laço;
  - a leitura de Serviços repete até três vezes quando o core responde `unavailable`, como o dono
    faria com "Tentar de novo", e deixa uma linha `NOTE` no log;
  - a falha de publicação de fixture agora diz a etapa e o código.
- **Verificação:**
  - os testes focados passaram (`app-backing-services`, `isolation-policy`, `channels-docker-engine`,
    `publish`): 43/43;
  - `pnpm --filter @aioson-play-online/core typecheck`, `node --check` do roteiro e
    `aioson rules:check . --changed` passaram;
  - `aioson gate:check . --feature=vps-app-databases --gate=D` com o código corrigido: PASS, com a
    verificação técnica completa verde em 1173 s.
- **Fechamento depois da correção:** quatro tentativas de `workflow:next --complete=qa`, nenhuma
  completou o smoke:
  1. RG-boot passou com o core corrigido. O smoke quebrou no `slowRead`, por erro meu: o padrão novo
     não reconhecia "did not answer <procedimento> (exit ETIMEDOUT)". Corrigido e testado contra as
     mensagens reais.
  2. O `npm ci` do app do Catálogo, dentro da VPS da bancada, levou `ECONNRESET` do registro do npm.
     Seis requisições seguidas responderam 200 logo depois.
  3. A reinstalação parou no passo `account`: o `/api/provision` do painel respondeu 502, e o
     pedido não chegou ao simulador. Logo depois, a VPS e o painel alcançavam o simulador.
  4. O Claude Code interrompeu a tentativa por memória crítica no Windows, mas os processos seguiram.
     RG-migrate falhou no MariaDB com saída vazia, e o fixture do Catálogo não instalou em 25 min.
  5. Rodada a pedido do dono, com a máquina livre (18:38-19:25Z). O harness completo passou, 6/6: C1,
     C2, RG-build, RG-migrate, RG-boot e RG-smoke, este com 72 verificações e 0 falhas em 1051 s.
     - O smoke publicou e migrou o fixture `vad-play-mysql-628fd4` com o core corrigido e fez o ciclo
       completo de restauração MySQL.
     - Evidência: `D:/WSL/vps-app-databases-evidence/qa/harness-pass-after-fix.json`.
     - Em seguida, o gate técnico rodou as nove verificações do `quality.json` e todas passaram (core
       com 2282 testes, contando o teste novo).
     - O fechamento foi barrado por `implementation_changed_during_checks`, mas o resumo da rodada mostra
       `finished_fingerprint: null`. Nenhum arquivo do repositório mudou na janela (conferido por mtime
       nos 3458 arquivos que o git enxerga). O que falhou foi o novo cálculo da impressão digital ao
       final, no mesmo momento em que o Windows estava com memória crítica e o Claude Code interrompeu
       o comando.
     - O `--force` do `workflow:next` não pula esse gate.
  6. **Fechamento concluído** (19:34-20:21Z, processo desacoplado do shell, autorizado pelo dono):
     - o harness passou 6/6, com o RG-smoke verde em 1140 s, mais uma vez com MySQL;
     - o gate técnico passou;
     - `workflow:next --complete=qa` registrou "Completed stage: @qa", "Workflow is complete";
     - o `feature:close` ficou pendente para o dono; o QA não o executa.
  - Aviso de escopo do workflow (`spec-analyze-vps-app-databases.json`): `plan_path_untouched` (22
    caminhos) e `delivery_outside_plan` (16 arquivos, entre eles
    `apps/core/src/app-database/postgres-password.ts` e `apps/core/src/api/routers/app-workers.ts`).
    É recomendação para product/sheldon/planner e não bloqueia.
  - O workflow segue em `qa`, com Gate D aprovado e veredito PASS. O fechamento precisa de uma janela
    com a máquina livre (memória e rede estáveis), com o mesmo comando registrado acima.

## Regression/security notes

- **Suíte completa (`npm test` = `pnpm -r test`):**
  - Resultado: exit 1 em 1709 s. shared 88/88 e panel 1281/1281 passaram. No core, 2302 passaram, 54
    foram pulados e 18 falharam. Log em `D:/WSL/vps-app-databases-evidence/qa/npm-test-full.log`.
  - As 18 falhas são todas `Test timed out in 180000ms`, nos três arquivos
    `tests/install/driven-installer*.test.ts` da `play-desktop-vps-bridge`. Esses arquivos rodam o
    instalador bash de verdade e levam de 24 a 27 min cada quando a suíte inteira roda em paralelo no
    Windows.
  - Os mesmos arquivos passam sozinhos: `vitest run tests/release tests/install` dá 223/223 em 767 s.
  - Não é regressão desta feature. Em 14/10, antes dos testes do instalador, a suíte inteira levava
    65 s.
  - Consequência: a verificação técnica do Gate D roda `npm test` com limite fixo de 300 s
    (`C:/dev/aioson/src/workflow-gates.js:95`) e é cortada (OBS-8d8bcd).
  - Decisão do dono (04/12): criar `.aioson/quality.json`, que divide a verificação completa do QA em
    nove partes de até 600 s cada. As partes são:
    - shared, panel e hosting;
    - o core sem os três arquivos do instalador;
    - o `driven-installer.test.ts` em quatro grupos por nome;
    - o `driven-installer-failures.test.ts` inteiro;
    - o `driven-installer-refusals.test.ts` em dois grupos.
  - `aioson quality:run . --stage=qa` deu PASS em 1558 s, com a parte mais longa em 350 s:
    - shared 88, hosting 371 e panel 1281 passaram;
    - o core passou 2281, mais os testes do instalador 11, 12 e 16, com 54 pulados. É o mesmo total de
      2374 da suíte inteira, e nenhum teste ficou de fora.
    - Diferente do `npm test`, as partes também rodam o `apps/hosting`, que o pnpm pulava depois da
      primeira falha.
  - `aioson gate:check . --feature=vps-app-databases --gate=D`: PASS, com a verificação técnica
    executada e verde em 1205 s. `gate:approve --gate=D`: APPROVED.
- **Fechamento do workflow (`workflow:next --complete=qa`):** barrado pelo Harness Contract Gate, que
  roda o harness inteiro de novo e reinstala a VPS da bancada. Foram três tentativas:
  1. Sem `BENCH_MARKETPLACE_*` e sem `--timeout`, por erro meu de operação. O RG-build foi cortado
     aos 300 s e o RG-boot falhou com `account:network_unreachable`.
  2. Com a configuração do DEV: C1, C2, RG-migrate e RG-boot passaram. O RG-build falhou no
     `next build` do painel, no `next/font` do Google (`loader.js:122`, URL da fonte sem extensão). O
     RG-smoke parou depois de todas as verificações de restauração do PostgreSQL passarem, numa
     remoção de limpeza que estourou os 15 s do curl (`playDesktop.removeApp`, exit 28).
  3. Igual à 2: o RG-build falhou no mesmo `next/font`. O RG-smoke parou na instalação do fixture de
     Catálogo, com `installWizard.get` sem resposta logo depois da reinstalação.
  - Do host, o Google Fonts responde 200 com URLs `.woff2` para as seis famílias do painel. A falha
    aparece só dentro do build Docker. A memória do projeto registra esse erro como passageiro desde
    13/10.
  - Nada disso aponta defeito da entrega: o smoke independente desta sessão passou inteiro (147/0), e
    o RG-boot instalou e subiu a plataforma nas duas tentativas.
  4. Na investigação, a chamada do `next/font` reproduzida num contêiner `node:22-bookworm` devolveu
     URLs válidas três vezes. Então o Docker Desktop fechou sozinho, o dono o reabriu e o QA religou
     só os contêineres desta bancada. A quarta tentativa passou em C1, C2, RG-build (880 s, sem cache
     depois do reinício), RG-migrate e RG-boot. O RG-smoke passou em 78 verificações e parou na
     leitura de Serviços: `dockerServices.view` devolveu `unavailable`, porque o `docker stats`
     estourou os 6 s sob carga.
  - O smoke trava em pontos diferentes logo depois do build e da reinstalação (OBS-2f9c45). Na
    bancada assentada, o smoke deste QA passou 147/0.
  - Na VPS Inter parada, o `docker stats --no-stream` leva de 2,0 a 2,6 s, contra o limite de 6 s do
    core. Há risco de a tela de Serviços cair no "O Docker não respondeu a tempo" numa VPS pequena
    ocupada (OBS-e6e866). O comportamento é o previsto no AC-vad-25, mas a folga é pequena.
  5. A quinta e última tentativa, autorizada pelo dono, passou em C1, C2, RG-build (134 s, com
     cache), RG-migrate e RG-boot. O RG-smoke passou em 26 verificações e parou na publicação do
     fixture `vad-play-mysql-07940e`. O core registrou `failed at migrate (app_failed_to_start)` com
     Prisma `P1001: Can't reach database server at aioson-app-vad-play-mysql-07940e-db:3306`: a
     migração começou antes de o MySQL novo aceitar conexões (OBS-c39375).
  - Resultado: o `workflow:next --complete=qa` não fechou, e o workflow segue em `qa`. Gate D aprovado
    e veredito PASS ficam como estão.
  - Para fechar, rode de novo com a bancada assentada:
    `BENCH_MARKETPLACE_URL=http://127.0.0.1:15083 BENCH_MARKETPLACE_INTERNAL_URL=http://aioson-vad-restore-marketplace:8080 aioson workflow:next . --expect-feature=vps-app-databases --complete=qa --timeout=3600000`
  - Outra opção: corrigir antes a fragilidade do smoke (OBS-2f9c45) e a espera do MySQL (OBS-c39375).
  - Riscos que esta instabilidade expõe para a release (não bloqueiam esta verificação):
    - a leitura de Serviços tem pouca folga numa VPS pequena (OBS-e6e866);
    - a publicação de app MySQL não espera o banco aceitar conexão (OBS-c39375). Ela nunca foi provada
      numa VPS real: a prova da VPS Inter usou PostgreSQL.
- **Regressão:**
  - C2 completo passou;
  - `tests/release` e `tests/install` passaram 223/223 com as listas medidas sem commit;
  - o smoke repete as verificações das fases anteriores (credencial, retenção, recusas, Serviços,
    restauração).
- **Segurança:** não há `security-findings-vps-app-databases.json`, e nenhum achado suspeito justificou
  o @pentester.
- **VPS Inter:** fica com a instalação de teste ligada ao simulador. A senha do banco da plataforma
  dessa instalação apareceu numa conversa anterior; o banco só escuta no loopback, e o `nmap` confirma
  a 3306 fechada de fora. Reinstalar o sistema antes do ciclo com o Play do dono.
- **Observações carregadas, sem correção nesta feature:**
  - OBS-74b6b4: o instalador exige Docker 28 e o Ubuntu 26.04 só tem 29 ou mais. É da
    `play-desktop-vps-bridge` e bloqueia o 26.04 na release.
  - OBS-db1e60: a lista de pacotes medida num provedor só recusa as imagens de outros provedores.
  - OBS-619fd9: o roteiro `real-vps` apaga a chave da bancada.
  - OBS-7b6aeb: depois de uma falha, o `real-vps` grava como evidência da VPS uma resposta da bancada.
  - OBS-da7bec: dívida de regras.
- **Pendências da release (memória `release-gate-real-vps-proof`):**
  - rc nova com as listas medidas, que também precisam de 22.04 e Debian 12 para o `--public`;
  - ciclo pelo Play do dono com o aioson.com real.
