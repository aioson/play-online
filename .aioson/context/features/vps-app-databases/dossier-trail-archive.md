# Agent Trail archive — vps-app-databases

Older entries moved from dossier.md as it grew, verbatim, oldest first.

## Agent Trail

<!-- sha256:bd97fed7f60255d624116e7f0a8cee5e2de5bd42bd7bac63802e3ad7ae0c37bd -->
**2026-12-01T05:46:10.294Z** | @briefing | _Agent Trail_

Briefing criado: 7 temas, 10 riscos, 16 perguntas (10 de decisao); opcoes em solution-options.md, telas em telas.md, contrato em contrato.md

<!-- sha256:aa41d6a186682aa33329df10d31a1cc0f67156d7057a277764549179902a07c7 -->
**2026-12-01T15:47:04.659Z** | @product | _Agent Trail_

PRD: .aioson/context/prd-vps-app-databases.md; selected outcome: three entry points (Bancada, Play tunnel API, outside programs via Play) to each app container DB with no public port and no resident process, plus copies, removed-app copies, restore and a Docker Services view; 12 required CAPs, 34 ACs, 3 slices (F9); deferred: Play Desktop screens (PROM-07), Redis in the Bancada (F10); cut: upload restore, removed-copy restore; added restore-failure rollback (BR-vad-11). Open: reach proof (OQ1, planner, slice 1 first task), contract carrier to aioson-play (OQ3, owner).

<!-- sha256:afb5ed0dd17c663194032b86aefe7c3ec6bed33ea98c8b881916fb608f6a5315 -->
**2026-12-01T15:54:06.652Z** | @sheldon | _Agent Trail_

PRD enriched in place; value delta: PG owner split keeps migrations/seed working (AC-13), restore refuses before stopping the app (BR-20), removed-app copies cover all files and old removals (AC-17), co-admin parity explicit (RULE-18), prototype empty/loading/responsive states given ACs, OQ1 fallback routed to owner; opportunity disposition: removed-copy restore on republish and Redis in Bancada kept deferred; prototype deviations: explicit (restore-failure rollback, memory_low); remaining risks: reach proof OQ1, contract carrier OQ3.

<!-- sha256:dcf2b600c869597478f7246b65e0817ecd28d2d6c39b0d232a4afefbd9004d46 -->
**2026-12-02T18:09:26.805Z** | @sheldon | _Agent Trail_

Re-review 02/12 after pdvb phases 5-7 and canal-repositorio phase 3 moved the code; briefing/prototype unchanged. PRD repaired in place: container DBs from every Docker channel (Do Play, Catalog, Repository) in catalog, PG split and MySQL root (AC-01/07/13); removal copies new shape (mkdtemp, database.sql/redis.rdb/sqlite.tar, panel removals) with both folder generations (AC-17); workers stop during restore (RULE-09, AC-19) and appear in Services with the Play API (AC-22); operation_busy names the lock holder (BR-10, AC-16); tunnel API container lacks the copy folders (fit row, planner chooses core stream or read-only mount); Auth without address offers 'Dar um endereço' (BR-17, AC-24). Opportunity disposition: none new beyond deferred F6/F10. Prototype deviations: 4 recorded. Remaining risks: OQ1 reach proof, OQ3 contract carrier; OBS-b2e55a uninstall modal (pdvb).

<!-- sha256:af28b5415560f19b6950be5238918e13948a8a3272be36e9a089829ae791d1cc -->
**2026-12-02T18:51:51.975Z** | @planner | _Code Map_

Plan: .aioson/context/implementation-plan-vps-app-databases.md (Gate C approved 02/12, execution single, commit per phase, one release after Phase 7). Production entry: aioson-core/aioson-panel/aioson-play-api containers from scripts/vps/install-docker-engine.sh; panel /workbench, /workbench/removed, /services, /apps/<slug>; tunnel API routes. Phases: 1 Bancada opens app container DB (OQ1 proof first, harness contract), 2 protected new DBs + credential tab + migration 0037, 3 copies and removed-app copies, 4 tunnel API + versioned contract, 5 Services Docker view, 6 restore, 7 production path on bench and Locaweb. Precondition: canal-repositorio and play-desktop-vps-bridge commit their uncommitted changes to shared files first. Open: OQ3 contract carrier (owner).

<!-- sha256:05bc86059ffd0bf059a61aaca3866ee68138c4618fc6d6f5a3340b5f1b23306d -->
**2026-12-02T18:55:57.578Z** | @dev | _Agent Trail_

Phase 1 not started (02/12): plan precondition unmet. services.ts, app-backing-services.ts, client.ts and apps-view.ts still carry uncommitted changes from canal-repositorio (phase 3, awaiting WSL rerun) and play-desktop-vps-bridge (phase 7). The owner chose to wait. No code edited.
