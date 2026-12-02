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

_(15 older Agent Trail entries, 2026-11-07 to 2026-12-01, are in [dossier-trail-archive.md](dossier-trail-archive.md); phases they name: 1, 2, 3. Read it for an earlier phase's evidence, verdict or decision.)_

<!-- sha256:563281ef420ab4258c3ccf119a20bd44c1388c9a18795fa56800a07697a31792 -->
**2026-12-01T14:42:44.563Z** | @dev | _Agent Trail_

Harness 1/4: RG-build PASS na imagem 3b24b613f4611 baseada no checkout final Linux. As tentativas nativas expuseram EACCES numa regeneração redundante do cliente MySQL Prisma no volume da imagem, e inicialização MariaDB em quase 4 min, depois do limite do teste. Ajuste da bancada alinhado a AC-CRP-12/14/15: app-isolation-stack.mjs reutiliza cliente MySQL gerado no build, mantém conversão Prisma PostgreSQL e aguarda o listener TCP do banco antes de qualquer grant/migrate; smoke e recuperação a medir em cenário dedicado.

<!-- sha256:f1eefca8b5c4989392d103564dc63020c2d875164b7bf3064e7a0eb251a653e3 -->
**2026-12-01T15:02:53.765Z** | @dev | _Agent Trail_

Build da árvore atual RG-build PASS, imagem sha256:3f72fcea309138c722e21c19aa21945c17bd79b668220b211c276881d1361bbe e digest em dev-distribution-build.json. Bancada WSL própria no D:, imagem nativa Ubuntu 22.04 com ACL 2.3.1 instalada sob apt assinado. Repetição: MariaDB chegou ao listener TCP e o Prisma começou a aplicar o schema, mas na barreira de 300 s ainda faltavam migrações de um total de 36 (8 aplicadas ao observar 4:02, outra DDL em andamento). Nenhum resultado runtime promovido a PASS. RC e Gate D seguem pendentes de matriz em bancada que conclua as migrações sob carga de disco. node --check, typecheck, audit strict e rules:check continuam verdes.

<!-- sha256:58d1eb6b3fcd03eb111eae4bf9cc54e5f842618ea27b7246e40f470561d0c8bc -->
**2026-12-01T15:14:19.720Z** | @dev | _Agent Trail_

Correção do diagnóstico: relatório da segunda rodada confirma que Prisma retornou sucesso; RG-migrate e RG-boot pararam depois, em broker --initialize com app_runtime_failed. RG-smoke foi interrompido antes de repetir essa preparação. Na fixture de migração faltam config/registry apesar de todos os diretórios existirem e o home continuar ROOT; boot repetiu initialize com sucesso depois de reiniciar a fixture sem processos aioson. Pré-check AC-CRP-11/14/15: mover o setup da identidade no runner nativo para antes dos comandos de banco sob a conta aioson, antes de qualquer execução de app, e retomar a prova no runtime Linux já construído.

<!-- sha256:3779ee2e47eb876e50d6e0f61593370caf40db5a59ab4538b4e7419f140810f5 -->
**2026-12-01T15:16:40.367Z** | @dev | _Agent Trail_

Fase 3 preflight Caddy AC-CRP-03/14/15: a unidade oficial falhou depois de restart real do systemd com /run limpo. ReadWritePaths exige /run/aioson/caddy antes da execução do ExecStartPre que tenta criá-lo. Write paths scripts/systemd/caddy.service e scripts/install.sh para respeitar --user. Usar RuntimeDirectory do systemd com diretório e socket no grupo do serviço; preservar grupo caddy suplementar e fronteira do socket. Verificar reboot no container systemd próprio e readiness do core, socket Unix e metadata.

<!-- sha256:eec8c94a311ddc3f39fa8601fefc08a3aee790f55e46ca2748c6ccd359554bc2 -->
**2026-12-01T15:22:34.862Z** | @dev | _Agent Trail_

Resultado final da bancada: as duas falhas app_runtime_failed seguiram um falso sucesso do subprocesso Docker/Prisma. SQL no volume descartável mostrou 13/36 migrações concluídas e 0014 em aberto, sem erro SQL registrado; core falhou com P2021 para background_schedules. O runner agora falha em spawnSync.error, aguarda o listener TCP, preserva o cliente MySQL gerado e inicializa o broker antes de rodar comandos sob a conta aioson. O reboot verdadeiramente revelou o Caddy sem RuntimeDirectory; a unit corrigida passou dentro do systemd Jammy com /run novo. Caddy ativo, diretório 2750 caddy:aioson, socket 660 caddy:aioson, HTTP 200 pelo socket como aioson com o Host do cliente real. SHA256 da unit usada 65ca62ed9251b3cd5d886ae045ed611f99939c59a0eb4d9ffe2cd72a3d72c21c. O instalador resolve o grupo primário de --user. Build da árvore anterior registrado; a matriz completa da árvore atual permanece sem comprovação e SF-10 aguarda QA.

<!-- sha256:9c609bf1ceed7793bcd55fbf184e53c1ffcd8847aeaa30dec41873a9ae3c3449 -->
**2026-12-01T20:50:55.229Z** | @dev | _Agent Trail_

Fase 3, retomada da matriz: a bancada WSL aioson-crp-validation fica num vhdx no D: (HD SMR), com 146 ms por fsync (dd oflag=dsync), e por isso as 36 migrações estouravam 300 s. Remontar a raiz da bancada descartável com barrier=0 baixa para 1,4 ms. O produto, os runners e o limite de tempo não mudaram. Novo snapshot LF da árvore atual em /work/crp-snap (clone de 98a5af2 + git diff HEAD + não rastreados sem CR; o source.tar anterior levava CRLF). Harness completo RG-build/migrate/boot/smoke iniciado; log em D:/WSL/aioson-crp-validation/harness-snap.log.

<!-- sha256:6827e73ab390e815dd97b5773a5e922245576a3d3be7b922ee85608b51fa9c14 -->
**2026-12-01T21:12:05.182Z** | @dev | _Agent Trail_

Fase 3 preflight AC-CRP-12/13/15/17 (fixtures RG-migrate/RG-smoke): na matriz em barrier=0, RG-build e RG-boot PASS (5/5), RG-migrate falhou em 'legacy fixture must actually be online' e RG-smoke native/mysql falhou em assert 172.x. Causa 1: o PM2 5.4.3 só reconhece ecosystem por *.config.cjs, então ecosystem-legacy.cjs rodava como script e crp-alpha nunca subia; a release pré-isolamento usava $ROOT/ecosystem.config.cjs (Dockerfile 3715a44^:159), já protegido por protectLegacyArtifacts. Causa 2: a bancada esgotou o pool 172.x do Docker (redes de execuções anteriores) e o servidor GitHub falso recebeu 192.168.0.4.

<!-- sha256:24d1683362ddf429caa8e557a4cadbc64336f04029dd2f86b751ffd885c9ebcd -->
**2026-12-01T21:12:05.635Z** | @dev | _Agent Trail_

Write paths: scripts/testing/app-isolation-upgrade-stack.mjs (nome real ecosystem.config.cjs) e scripts/testing/app-isolation-smoke.mjs (IPv4 validado contra a sub-rede IPAM da própria rede do alvo, não o prefixo 172). Produto inalterado. Verificação: node --check, rebuild da imagem (o digest inclui scripts/) e harness completo na bancada.

<!-- sha256:53e36b1e3198c0d0e7097a683641a50edcc8f31dc137b1c2f4627881abecce1f -->
**2026-12-01T21:42:24.534Z** | @dev | _Agent Trail_

Fase 3, correção de produto AC-CRP-12/13 (RG-migrate): com o legado online, toda conversão caía em app_preparation_failed. Diagnóstico no fixture preservado: o broker recusava invalid_field porque AppRuntimeClient.request espalhava o objeto app inteiro no frame; a migration-service passa linhas de runtime.status() com uid/gid/phase/desired/reason. Fix em apps/core/src/app-runtime/client.ts: o escopo envia só appId/slug. Red/green em tests/app-runtime/client.test.ts com validateRequest real do broker; app-runtime 67/67.

<!-- sha256:801b95a78a349e9e3c457768af6cc4b6c18185a68fca148097cfaac478c0fb11 -->
**2026-12-01T21:42:25.139Z** | @dev | _Agent Trail_

Fase 3, correção de produto AC-CRP-15 (RG-smoke native/postgresql): P2021 public.github_connections. O conjunto migrations-postgresql nunca recebeu 0006_github_oauth/0007_github_multi_account (gap fixado no teste de paridade 'para quem for dono da superfície'). Gêmeos Postgres portados no formato de model GitHubConnection; teste de paridade sem allowance e contrato novo em delivery-channel-migrations-contract.test.ts. Desvio de plano: prisma/migrations-postgresql fora da lista de paths da fase, mas exigido por AC-CRP-15. Foco 164/164 e typecheck PASS.

<!-- sha256:0ac1099e86e26f0b0efff4f8878ebb8482db0b0a565ec7088ecdaf321ecdb0ad -->
**2026-12-01T23:17:57.622Z** | @dev | _Agent Trail_

Rodada 22:36 UTC: RG-build/RG-boot PASS; migrate native/mariadb e smoke native/mariadb+mysql PASS. Correção de produto AC-CRP-12/17: em MySQL 8.4 a admissão sempre dava pending_busy (database_operation_in_progress) porque o PROCESSLIST lista o event_scheduler (COMMAND=Daemon, ON por padrão). scripts/app-runtime/platform-state.cjs passa a excluir Daemon; teste red/green em migration.test.ts com processlist simulado, incluindo o controle de que query real continua ocupada. Foco 206/206.

<!-- sha256:d8d568555df4bcadb093a6e1565461713f8e21520020a22d710a48a445e6e828 -->
**2026-12-01T23:17:58.032Z** | @dev | _Agent Trail_

Fixtures: smoke native/postgresql agora recusava uninstall com database_dump_failed (pg_dump 14 x servidor 16); comportamento correto do produto. O instalador nativo usa o postgresql do Ubuntu 22.04 (14), então o fixture usa postgres:14 (app-isolation-stack.mjs). O docker() de app-isolation-upgrade-stack.mjs passa a reportar r.error, exit e stdout (antes escondia o motivo).

<!-- sha256:4794512ca6553c47c018834e2287246693035c514ecaa92716af7238064d1fde -->
**2026-12-02T00:11:48.381Z** | @dev | _Agent Trail_

Rodada 23:19 UTC: RG-build, RG-boot e RG-smoke PASS (matriz completa, inclusive native/postgresql com postgres:14); RG-migrate PASS nas 3 nativas e parou em release/mariadb: o Docker 29 da bancada usa BuildKit, que lê FROM sha256:<id> como nome de registry (pull access denied). Fixture corrigido: tag local da mesma imagem imutável antes dos 9 checkpoints. Auditoria AC strict 17/17 PASS e RULES=OK. A rodada seguinte foi encerrada pelo Claude Code por falta de memória no host, sem resultado.

## Revision Requests

_(vazio)_
