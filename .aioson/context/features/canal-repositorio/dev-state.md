---
last_updated: 2026-12-02
active_feature: canal-repositorio
active_phase: 3
next_step: "Rodar no PowerShell: wsl -d aioson-crp-validation -u root -- bash /mnt/d/WSL/aioson-crp-validation/rerun2-harness-snap.sh. Última rodada completa: 3/4 (só RG-migrate release/mariadb falhava, fixture BuildKit FROM sha256 já corrigido). Com 4/4, entregar ao @qa."
status: in_progress
---

# Dev State

**Feature:** canal-repositorio
**Phase:** 3
**Status:** in_progress
**Next step:** Rodar no PowerShell: wsl -d aioson-crp-validation -u root -- bash /mnt/d/WSL/aioson-crp-validation/rerun2-harness-snap.sh. Última rodada completa: 3/4 (só RG-migrate release/mariadb falhava, fixture BuildKit FROM sha256 já corrigido). Com 4/4, entregar ao @qa.

## Context package

1. project.context.md
2. prd-canal-repositorio.md
3. implementation-plan-canal-repositorio.md

## History

- 2026-12-01: phase 3 — Concluir RG-build/RG-migrate/RG-boot/RG-smoke na bancada WSL aioson-crp-validation (D:), pelo harness da feature preparado em /work/play-online-final. Core 104/104, hosting 371/371, typecheck e auditoria AC 17/17 passaram; provisão e remoção do volume de isolamento corrigidas. Handoff para QA somente após matriz completa.
- 2026-12-01: phase 3 — RG-build aprovado para a imagem 3f72fcea3091. RG-migrate parou na preparação nativa MariaDB: I/O da bancada D: impede aplicar as 36 migrações no limite de 300 s. A segunda rodada segue para RG-boot/RG-smoke. Usar o dossier e os logs em D:/WSL/aioson-crp-validation; QA fica após a matriz passar.
- 2026-12-01: phase 3 — Recompilar a imagem da árvore atual e executar os quatro RGs em Linux com armazenamento capaz de completar as 36 migrações no limite do runner. Correção do Caddy validada em reboot nativo isolado e HTTP 200 pelo socket. Hosting 371/371, core 104/104 e auditoria AC 17/17. Matriz anterior 1/4; schema da bancada interrompido em 13/36. Evidências no dossier e em D:/WSL/aioson-crp-validation. Gate D e SF-10 aguardam QA independente após a matriz.
- 2026-12-01: phase 3 — Rodar de novo o harness completo na bancada WSL aioson-crp-validation com bash /mnt/d/WSL/aioson-crp-validation/rerun2-harness-snap.sh (remonta barrier=0, sincroniza as correções no snapshot /work/crp-snap e roda os 4 RGs com --slug). A rodada anterior às correções deu RG-build e RG-boot PASS 5/5; migrate e smoke falhavam por: fixture ecosystem-legacy.cjs (corrigido), pool 172.x (corrigido), client espalhando a linha de status no frame do broker (corrigido), gêmeos Postgres 0006/0007 ausentes (portados). A última rodada foi encerrada pelo Claude Code por falta de memória no Windows durante o RG-build, sem resultado. Liberar memória antes (WSL segura cache). QA depois da matriz completa.
- 2026-12-02: phase 3 — Rodar no PowerShell: wsl -d aioson-crp-validation -u root -- bash /mnt/d/WSL/aioson-crp-validation/rerun2-harness-snap.sh. Última rodada completa: 3/4 (só RG-migrate release/mariadb falhava, fixture BuildKit FROM sha256 já corrigido). Com 4/4, entregar ao @qa.
