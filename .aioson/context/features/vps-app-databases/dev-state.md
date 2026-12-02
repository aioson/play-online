---
last_updated: 2026-12-02
active_feature: vps-app-databases
active_phase: 4
next_step: "Fase 4 verificada. Na fase 5, implementar a tela Serviços da VPS Docker com os estados e a memória dos contêineres da plataforma e de cada app. O contrato do túnel está idêntico nos dois repositórios e a cópia do Desktop ficou sem commit por decisão do dono."
status: in_progress
---

# Dev State

**Feature:** vps-app-databases
**Phase:** 4
**Status:** in_progress
**Next step:** Fase 4 verificada. Na fase 5, implementar a tela Serviços da VPS Docker com os estados e a memória dos contêineres da plataforma e de cada app. O contrato do túnel está idêntico nos dois repositórios e a cópia do Desktop ficou sem commit por decisão do dono.

## Context package

1. project.context.md
2. prd-vps-app-databases.md
3. implementation-plan-vps-app-databases.md

## History

- 2026-12-02: phase 2 — Fase 2 verificada. Fase 3 começa pelas cópias do banco de apps em contêiner, pela lista de cópias de apps removidos e pelo acesso à Bancada a partir do cartão do banco.
- 2026-12-02: phase 3 — Fase 3 verificada na bancada. Na fase 4, implementar a API do túnel para acesso e cópias e conferir o contrato com o aioson-play. A OQ6 mantém a medição complementar não bloqueante na VPS Locaweb quando o alvo de teste estiver identificado.
- 2026-12-02: phase 4 — Fase 4 em andamento. API do túnel confirmada nos 17 testes de bancada. Conferir a regressão final. Para fechar AC-vad-30, resolver OQ3: quem integra os acréscimos do contrato no aioson-play preservando a seção 9 já editada por outra frente. Depois comparar os SHA-256, fazer o commit da fase e registrar phase:next.
- 2026-12-02: phase 4 — Só falta AC-vad-30. Aguardar a decisão do dono (OQ3) sobre quem integra o contrato no aioson-play. O patch conferido em D:/WSL/vps-app-databases-evidence/phase4/desktop-contract.patch preserva a seção 9. Após a integração, conferir o mesmo SHA-256 nos dois repositórios, repetir C2, fazer o commit local da fase 4 no Play Online e registrar phase:next. O smoke cumulativo passou em 85 verificações, incluindo as 17 do túnel.
- 2026-12-02: phase 4 — Fase 4 verificada. Na fase 5, implementar a tela Serviços da VPS Docker com os estados e a memória dos contêineres da plataforma e de cada app. O contrato do túnel está idêntico nos dois repositórios e a cópia do Desktop ficou sem commit por decisão do dono.
