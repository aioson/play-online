---
last_updated: 2026-12-03
active_feature: vps-app-databases
active_phase: 7
next_step: "Bancada da Fase 7 verde com Docker no C: (harness run8 + RG-smoke run9, passeios em 1280 e 390, npm test 4060). Falta: commit local da fase (sem os artefatos de outras frentes), push do dono para a release, e na VPS nova o ciclo pelo Teste CRUD sem SSH e nmap -Pn -p- de fora. Depois devolver os dados do Docker ao D: (memória docker-data-temporarily-on-c)."
status: in_progress
---

# Dev State

**Feature:** vps-app-databases
**Phase:** 7
**Status:** in_progress
**Next step:** Bancada da Fase 7 verde com Docker no C: (harness run8 + RG-smoke run9, passeios em 1280 e 390, npm test 4060). Falta: commit local da fase (sem os artefatos de outras frentes), push do dono para a release, e na VPS nova o ciclo pelo Teste CRUD sem SSH e nmap -Pn -p- de fora. Depois devolver os dados do Docker ao D: (memória docker-data-temporarily-on-c).

## Context package

1. project.context.md
2. prd-vps-app-databases.md
3. implementation-plan-vps-app-databases.md

## History

- 2026-12-03: phase 6 — Fase 6 verificada na bancada em PostgreSQL e MySQL, com volta automatica, 530 testes e 42 passos de navegador. Avancar para a Fase 7 e validar o ciclo completo pelo caminho de producao.
- 2026-12-03: phase 7 — Quando o dono liberar o D:, rodar harness:check (RG-build com a correção do inspect tipado, RG-migrate, RG-boot, RG-smoke) e os passeios accessibility.json e das fases anteriores em 1280 e 390 px; a prova em VPS real aguarda a nova VPS do dono
- 2026-12-03: phase 7 — Retomar: rodar BENCH_MARKETPLACE_INTERNAL_URL=http://aioson-vad-restore-marketplace:8080 aioson harness:check . --slug=vps-app-databases --timeout=7200000 (C1, C2 e RG-build já passaram em 2026-12-03 com o core sha256:777d9d68 que traz o inspect tipado; faltam RG-migrate, RG-boot, RG-smoke), depois accessibility.json e os passeios anteriores em 1280 e 390 px. Plex desligado e nada copiado no D: durante a bancada. Prova em VPS real aguarda a nova VPS do dono.
- 2026-12-03: phase 7 — RG-migrate e RG-boot passaram (core 777d9d68). Corrigido sem commit: removeResources do rollback com 60 s e tolerância a objeto ausente (lifecycle.ts + teste). RG-smoke travado pelo D: (MySQL 8.4 inicializa em 149 s, prazo 120 s). Decisão do dono: esperar o D:, mover os dados do Docker para o C: só durante a bancada, ou levar o smoke para a nova VPS. Depois: RG-build com a correção, harness completo, accessibility.json e passeios em 1280 e 390 px.
- 2026-12-03: phase 7 — Bancada da Fase 7 verde com Docker no C: (harness run8 + RG-smoke run9, passeios em 1280 e 390, npm test 4060). Falta: commit local da fase (sem os artefatos de outras frentes), push do dono para a release, e na VPS nova o ciclo pelo Teste CRUD sem SSH e nmap -Pn -p- de fora. Depois devolver os dados do Docker ao D: (memória docker-data-temporarily-on-c).
