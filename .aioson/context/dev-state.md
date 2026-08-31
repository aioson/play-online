---
last_updated: 2026-07-03
active_feature: dokploy-inspired-paas
next_step: "UI PaaS slice 2: Create Service — form Application (GitHub via github-actions existente + generic Git URL) chamando deployments.createFromGitHub/createFromGenericGit, e form Database (engine postgres/mysql/mariadb) chamando databases.create; exibir resultado do deploy job; seguir padroes de apps/panel/lib/paas-actions.ts e page.tsx de /projects"
status: in_progress
---

# Dev State

**Feature:** dokploy-inspired-paas
**Status:** in_progress
**Next step:** UI PaaS slice 2: Create Service — form Application (GitHub via github-actions existente + generic Git URL) chamando deployments.createFromGitHub/createFromGenericGit, e form Database (engine postgres/mysql/mariadb) chamando databases.create; exibir resultado do deploy job; seguir padroes de apps/panel/lib/paas-actions.ts e page.tsx de /projects

## Context package

1. project.context.md
2. spec-dokploy-inspired-paas.md
3. prd-dokploy-inspired-paas.md

## History

- 2026-07-03: phase ? — Apply C-07 from .aioson/plans/dokploy-inspired-paas/corrections-2026-06-17.md (annotate tests with AC-dip-* IDs until 'aioson ac:test-audit . --feature=dokploy-inspired-paas' passes), then return to @qa. C-06 live validation still needs a Docker-capable host.
- 2026-07-03: phase ? — UI PaaS no painel (Flows 1-5 do PRD): area Projects (criar projeto/environment), Create Service (Application via GitHub/Git generico + Database gerenciado), deploy history com logs, dominios Docker e acoes de manutencao — backend tRPC completo em projects/services/deployments/databases/domains/runtimes routers; usar mutationCall/queryCall de apps/panel/lib/internal-api.ts (x-actor-user ja injetado). Design: aioson-play-os-ui parcial, light default, tabelas densas estilo Vercel/Railway (PRD § Visual identity).
- 2026-07-03: phase ? — UI PaaS slice 2: Create Service — form Application (GitHub via github-actions existente + generic Git URL) chamando deployments.createFromGitHub/createFromGenericGit, e form Database (engine postgres/mysql/mariadb) chamando databases.create; exibir resultado do deploy job; seguir padroes de apps/panel/lib/paas-actions.ts e page.tsx de /projects
