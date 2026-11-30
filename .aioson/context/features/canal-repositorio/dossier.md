---
feature_slug: canal-repositorio
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-11-07T01:44:23.538Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-11-07T01:44:23.538Z
bootstrap_hash: bef547dc1531
---
## Why

O dono publica um app pelo Catálogo ou pelo Repositório sem conceder a esse código acesso aos segredos, aos processos administrativos ou aos arquivos privados de outros apps do Play. Instalações existentes passam a respeitar a mesma fronteira, preservando dados e os controles operacionais que o dono já usa.

O slug histórico `canal-repositorio` é mantido por continuidade do encaminhamento de QA. Este PRD formaliza a correção estrutural de SF-canal-repositorio-10 e sua compatibilidade; não reespecifica o canal inteiro nem transforma os demais achados em features novas.

## What

_(não encontrado — preencher manualmente)_

## Code Map

```yaml
files:
  - scripts/app-runtime/protocol.cjs
  - scripts/app-runtime/identity-store.cjs
  - scripts/app-runtime/broker.cjs
  - scripts/app-runtime/platform-state.cjs
  - scripts/app-runtime/platform-files.cjs
  - scripts/app-runtime/upgrade-admission.cjs
  - scripts/app-runtime/upgrade.cjs
  - scripts/app-runtime/release-upgrade.cjs
  - scripts/app-runtime/run-app.cjs
  - scripts/app-runtime/files.cjs
  - apps/core/src/app-runtime/migration-service.ts
  - apps/core/src/cli/config.ts
  - apps/core/src/api/services.ts
  - apps/core/src/api/server-boot.ts
  - apps/core/src/lifecycle/resurrect.ts
  - scripts/install.sh
  - scripts/systemd/aioson-app-runtime.service
  - docker/release/entrypoint.sh
  - docker/release/Dockerfile
  - scripts/testing/app-isolation-matrix.mjs
  - scripts/testing/app-isolation-stack.mjs
  - scripts/testing/app-isolation-migration.mjs
  - scripts/testing/app-isolation-upgrade-stack.mjs
  - scripts/testing/app-isolation-smoke.mjs
  - docs/app-isolation.md
modules: [app-runtime, lifecycle, boot, distribution]
patterns: [scoped-unix-broker, per-app-uid, durable-admission-journal]
```

## Rules & Design-Docs aplicáveis

_(populado via dossier:link-rule)_

## Agent Trail

- **2026-11-07T01:44:23.538Z** | @product | _prd_

<!-- sha256:fd938e4b03129f5ef31970f153742e5c08c6cc25ea149b9f9a5ac49dd2c7b7e4 -->
**2026-11-07T01:44:23.545Z** | @product | _Agent Trail_

PRD: .aioson/context/prd-canal-repositorio.md. Quatro CAPs: proteger plataforma, separar estado privado dos apps, preservar lifecycle dos dois canais e migrar existentes com retomada sem fallback inseguro. Classificacao MEDIUM; 16 ACs; kind=prd sem issues; prototype none, identity project. Rotacao real nao executada nem aceita implicitamente; SF-10 segue aberta. Jev recebeu contexto truncado e nao aprovou; self-review Product nao substitui Sheldon. Proximo: @sheldon.

<!-- sha256:b22798492d8984235703e02f35d6de7e72b2a2df4a450361ee46532d08f2bd6f -->
**2026-11-07T01:52:26.318Z** | @sheldon | _Agent Trail_

PRD enriquecido no mesmo arquivo e selado com PASS hash-bound. Delta: barreira antes de restaurar apps no boot, prontidao distinta de /health, coordenacao da conversao com operacoes mutaveis (AC-CRP-17), estado legado contraditorio pendente/parado e confirmacao/cancelamento dos controles tocados conforme regra. 4 CAPs, 17 ACs, 8 regras, 10 branches; MEDIUM, kind=prd limpo. Sem prototipo; identidade project. Alternativa escolhida: reutilizar canais operacionais atuais, sem novo wizard nem arquitetura imposta. Jev consultivo truncou o PRD e nao o aprovou; leitura completa e review Sheldon sustentam o selo. SF-10 segue aberta ate Dev/QA, rotacao e aceite continuam sob decisao do dono. Proximo: @planner.

<!-- sha256:3ac4b6eef58b073ab33102838d47c403943eeba94c9a5b3b338b58bc55c06c3e -->
**2026-11-07T04:01:31.733Z** | @planner | _Code Map_

Plano: .aioson/context/implementation-plan-canal-repositorio.md, vinculado ao SHA do PRD Sheldon. Tres fases verticais: app privado/publicado (plataforma e pares), ciclo dos dois canais com Git privado/worker/env/log e confirmar-cancelar, migracao/boot com journal e quiescencia. Decisao: broker root limitado com UID proprio do app, adapters dos contratos PM2 e admin Caddy Unix; core sem socket PM2 root. Entrada nativa install.sh/systemd e imagem release entrypoint; helper de bancos e contrato PM2 reaproveitados como padroes. Gate C aprovado; 17 ACs cobertos. Runtime contract atribuido ao DEV. 92 paths classificados (incluem reuse e testes), sem codigo de produto alterado. Execution offer split_candidate; pergunta apresentada, single DEV recomendado, modelos antigos nao importados nem lanes iniciadas. Jev truncado consultivo; review Planner PASS. Proximo @dev.

<!-- sha256:780bcb0170ae22da3bf85107ea0a9bab0cd3d09957ac6cd4095a4f0eee7b2d3b -->
**2026-11-07T06:53:18.874Z** | @dev | _Agent Trail_

Phase 1 preflight: CAP-CRP-platform/peers; AC-CRP-01 a AC-CRP-06. Paths do plano conferidos: factories/PM2/runner/extractor/Caddy e novos scripts/app-runtime. Gate C e selo Sheldon atuais; sem drift de paths previamente entregues, novos arquivos ainda ausentes. Foco: testes adversariais de protocolo e fronteira; smoke: Catalogo/servicos reais em bancada dedicada com dois apps e sentinelas. Execucao single, nenhum modelo/lane externo configurado.

<!-- sha256:3888875f3faf9f1fe581a9d9a4e0247096a124ce337f0854cd15a59425de8814 -->
**2026-11-07T07:28:41.036Z** | @dev | _Agent Trail_

Phase 1: broker finito e identidades por app ligados ao buildCliServices, PM2 privado e setpriv antes do ambiente; Caddy Unix no cliente/instalador/imagem. Bancada dedicada aioson-crp-native: Catalogo real via factory/LifecycleInstall, dois apps e workers UID/GID distintos, hooks/build/preloader/migration/main/worker, env/proc/controle/sinal/peer/symlink negados, SQL proprio permitido e SQL do peer negado, HTTP dos apps e rota Caddy do dono funcionam. Evidencia: dev-phase1-isolation.json (19 checks). Ajustes minimos antecipados de uninstall/EnvWriter foram necessarios para repetir o fluxo real; image/installer e migracao ainda aguardam verificacao Phase 3. rules:check RULES=OK, somente advisories preexistentes de tamanho/acoplamento.

<!-- sha256:41e4121b5038af4177b4013144372a7847c1e84c6010de463847f3709cb36024 -->
**2026-11-07T07:29:08.623Z** | @dev | _Agent Trail_

Phase 2 preflight: CAP-CRP-lifecycle AC-CRP-07/08/09/10; escrever adapters repository-source/operation-guard, lifecycle/routers/filesystem do app, install-actions e modais existentes. Entrada real: installFromGitHub -> repositoryInstall core, deploy.trigger e controles dos apps. Verificacao: suites lifecycle e panel citadas no plano; smoke lifecycle com GitHub sintetico, confirm/cancel/Esc, conta/commit, app e worker reais. Controles: staging confiavel sem token no UID do app, lease reentrante cobrindo toda mutacao e IO desprivilegiado; falha preserva dados e fecha novas execucoes inseguras.

<!-- sha256:8666afad43933e2d0aae005fb223fb212254833f90105c8b47d9fa548fd4c451 -->
**2026-11-07T08:13:41.548Z** | @dev | _Agent Trail_

Phase 2: painel delega Git/npm/IO a begin/finish do core com lease mantida durante Auth binding. RepositorySource usa cwd/config/HOME privados, token somente no fetch confiavel, .git sanitizado entregue ao UID do app. Guard reentrante cobre lifecycle, PM2, DB e env; aliases de staging/backup ficam em .runtime-work do proprio app e IO roda sem privilegios. AppActionsMenu/DeploySection reutilizam BackgroundConfirmDialog com armamento/cancel/Esc; testes focados painel 76 PASS, core combinado 93 PASS, typechecks PASS, rules RULES=OK. Smoke Linux via HTTP tRPC: 23 checks, conta instaladora apos troca de ativa, git hook adulterado sem token, worker parado preservado, SQL real em andamento recusa stop sem cancelar, stop/start/uninstall/logs e peer HTTP preservado; evidencia dev-phase2-lifecycle.json. QA ainda fara walkthrough independente de UI; matriz de boot/upgrade e imagem permanecem Phase 3.

<!-- sha256:7e33bec8dc03c6049c91fa15a1370f11b49143ac7f81a6a77479e2f9f4f2f098 -->
**2026-11-07T08:20:06.757Z** | @dev | _Agent Trail_

Phase 3 preflight: CAP-CRP-migration AC-CRP-11..17; caminhos upgrade.cjs, migration-service.ts, isolation.ts, boot/resurrect/repair, health/runtimes, install/systemd/release/sync/hosting e suites migration/boot/admission. Entrada real: installer/CLI isolation e bootstrap oficial. Checks: gates deterministas de admissao, cgroup.freeze confirmado e cgroup.kill antes de qualquer thaw, dados reais e matriz native MariaDB/MySQL/Postgres e release MariaDB/MySQL. Controle: journal externo root-owned antes de tocar ROOT legado (ROOT era gravavel pelo UID antigo), depois transferido ao .runtime-control persistente; busy desfaz apenas freeze. Copia sem chown recursivo: leitor tar confiavel com UID legado e extracao sob UID novo, com links externos/hardlinks recusados e backup preservado. Nenhum dump JS legado e executado. Prova do source metadata adicionada ao smoke: copiar do Windows exige remover escrita por outros e proteger .env do source, assim como no instalador Unix.

<!-- sha256:63460f84be3a236ba1fa1ed269652fd5c42db267894fb34bef82b29fab673450 -->
**2026-11-07T09:20:37.223Z** | @dev | _Agent Trail_

Phase 3 em andamento: admissao nativa cgroup v2, journal externo e conversao por UID implementados; prova real systemd MariaDB 3 checks e lifecycle HTTP/public Caddy 25 checks PASS. Boot protegido e migration-service 5 testes focados PASS. Imagem release compilou workspace completo; matriz e recovery Docker ainda em verificacao. Harness complementar usa app-isolation-migration.mjs e app-isolation-stack.mjs para isolar fixtures e bootstrap real; nao ha QA verdict nem encerramento.

<!-- sha256:862c1488ad74f1a2c03379a6407eff6d054148e3361624e43bb761b7c04d3a5f -->
**2026-11-07T12:33:21.452Z** | @dev | _Agent Trail_

Phase 3 segue em andamento. Suites amplas locais: core 1929 PASS/54 skips condicionais e panel 1216 PASS; apos correcoes adicionais, runtime/config/resurrect/installer 83 PASS e workspace typecheck PASS. Commit perdido reproduzido em red e corrigido: restart=no antes da decisao Docker, politica original preservada, confirmacao persistida antes de thaw e cgroup/PID/start registrados antes do commit; native tambem confirma journal real em falha de gravacao. Novo runner serial com RG-build/migrate/boot/smoke, 5 combinacoes de distribuicao, 10 checkpoints nativos e 9 Docker, ainda sem execucao da imagem atual. Docker/WSL segue ETIMEDOUT (OBS-3e4d1b); reinicio global aguarda autorizacao pois afetaria aioson-vps/marketplace. Auditoria strict AC 17/17 PASS e zero oracle defects; RULES=OK, advisories de tamanho/acoplamento e ciclo preexistente do portal. Helpers upgrade divididos em platform-state/upgrade-admission/platform-files; plano tecnico atualizado sem mudar PRD. Provas reais anteriores 19/25/3 checks nao substituem matriz atual. SF-10/SF-20 sem adjudicacao, nenhum handoff QA ou encerramento.

<!-- sha256:2d6fc74c931b012a3bf5a536da1154acac3d562459d835af6f01282cd42efbd9 -->
**2026-11-07T12:39:05.505Z** | @dev | _Agent Trail_

Checkpoint local final: suite core completa 1949 PASS/54 skips externos em 195 arquivos; panel 1216 PASS previamente, sem novas mudancas TSX. Build local core e typecheck workspace PASS; CJS/MJS no-undef 15 arquivos/0 erros, shell syntax PASS. Mais um red/green cobre reboot precommit com legado parado: confirmar cgroup vazio e retomar sem start do legado, preservando busy retry/politica original (27 testes admission/release PASS apos ultima alteracao). Harness atual 0/4 por Docker info ETIMEDOUT, nao por prova de comportamento; imagens/evidencias antigas nao promovidas. Revisao tecnica limitada a dois passes encerra unverified por matriz ausente; pendencias operacionais OBS-3e4d1b, OBS-f4a9cb rotacao PM2 e OBS-5c5bc0 ciclo portal registradas sem alteracoes laterais. DEV permanece fase 3; QA independente e SF-10/SF-20 abertos.

## Revision Requests

_(vazio)_
