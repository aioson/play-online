# AIOSON Play Online

> Painel admin opensource para publicar apps AIOSON como sites online em qualquer VPS, usando PM2 + Caddy. Mesmo manifest do Play desktop, mesmo build do app — runtime diferente.

## Status

🚧 **Em desenvolvimento ativo.** Atualmente em **Phase 1 — `runtime-core`** (PortAllocator-Node + PM2 wrapper + Prisma schema + CLI lifecycle).

Plano fasado completo em [`.aioson/plans/aioson-play-online/manifest.md`](.aioson/plans/aioson-play-online/manifest.md) — 7 phases:

1. `runtime-core` (atual)
2. `caddy-proxy`
3. `panel-ui-core`
4. `install-wizard`
5. `manifest-evolution` (paralelo a 1)
6. `sdk-embedded-auth` (repo separado `aioson-auth/sdk`)
7. `hostinger-homologation` (spike external-blocked)

## Stack

- **Runtime:** Node 22 LTS + pnpm 9+ + TypeScript 5+
- **Monorepo:** `apps/core` (CLI + tRPC API) + `apps/panel` (Next.js painel) + `packages/shared` (Zod schemas + types)
- **ORM:** Prisma 5+ (MariaDB/MySQL default; Postgres alternativa via env)
- **API interna:** Fastify + tRPC v10 sobre `127.0.0.1:5181`
- **CLI:** oclif
- **Process manager:** PM2 5+ com `pm2-logrotate`
- **Reverse proxy:** Caddy v2 (admin API; custom build com plugins DNS Cloudflare + Route53 + Hetzner)
- **Frontend painel:** Next.js 15 (App Router) + shadcn/ui + Tailwind 4 + next-themes + next-intl
- **Design skill:** [`aioson-play-os-ui`](.aioson/installed-skills/aioson-play-os-ui/SKILL.md) — reuso parcial (tokens + primitivos; SEM OS-shell)

## Path canônico de produção

`/opt/aioson/play-online/` no VPS Linux.

## Documentação completa

Toda planning documentation vive em `.aioson/`:

- **PRD:** [`.aioson/context/prd-aioson-play-online.md`](.aioson/context/prd-aioson-play-online.md)
- **Architecture:** [`.aioson/context/architecture-aioson-play-online.md`](.aioson/context/architecture-aioson-play-online.md)
- **Requirements:** [`.aioson/context/requirements-aioson-play-online.md`](.aioson/context/requirements-aioson-play-online.md)
- **UI Spec:** [`.aioson/context/ui-spec-aioson-play-online.md`](.aioson/context/ui-spec-aioson-play-online.md)
- **Implementation plan:** [`.aioson/context/implementation-plan-aioson-play-online.md`](.aioson/context/implementation-plan-aioson-play-online.md)
- **Orchestration blueprint:** [`.aioson/context/orchestration-aioson-play-online.md`](.aioson/context/orchestration-aioson-play-online.md)
- **Phased plan:** [`.aioson/plans/aioson-play-online/manifest.md`](.aioson/plans/aioson-play-online/manifest.md)
- **Harness contract:** [`.aioson/plans/aioson-play-online/harness-contract.json`](.aioson/plans/aioson-play-online/harness-contract.json)

## Gates aprovados

- ✅ **Gate A (requirements)** — entities + business rules + edge cases definidos
- ✅ **Gate B (design)** — architecture monorepo + decisions cravadas
- ✅ **Gate C (plan)** — implementation plan + delivery sequence + acceptance criteria
- ✅ **UX design** — 11 telas (Phase 3+4) + 9 componentes novos especificados

## Pré-requisitos

```bash
node --version   # >= 22.0.0
pnpm --version   # >= 9.0.0
```

## Setup local (dev)

```bash
git clone <repo-url>
cd aioson-play-online
pnpm install
pnpm typecheck
pnpm build
```

## Licença

AGPL-3.0-only — veja [LICENSE](LICENSE). Mesma licença do `aioson`.

O painel é livre e self-hosted: o cliente paga só o VPS. A cláusula §13 do
AGPL cobre o caso que o MIT deixaria aberto — quem modificar este painel e
oferecê-lo como serviço em rede precisa publicar as modificações.

## Contribuindo

Repo opensource. Issues + PRs welcome. Antes de contribuir, leia:

- O **PRD** (o que estamos construindo)
- O **Architecture** (como)
- O **manifest** com pre-made decisions (não-negociáveis)
