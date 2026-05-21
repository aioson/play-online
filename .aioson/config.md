# AIOSON Config — Play Online

## Principles
- Less is more: complexity must match problem size.
- Single source of truth: rules live in `.aioson/agents/` and `.aioson/plans/`.
- Never assume stack: detect first, then ask.
- Design skill `aioson-play-os-ui` é reuso parcial (tokens + primitivos, SEM OS-shell) — ver `ui-spec-aioson-play-online.md`.

## Project size

**MEDIUM** — score 6 (4 user types + 8 integrations + complex business rules).

Workflow já completo até Gate C + UX design. Implementation em curso (Phase 1).

## Locales

- pt-BR (canon, default)
- en (paridade obrigatória em strings UI)

## Convenções de código

- Nomenclatura DB: `snake_case`
- Nomenclatura JS/TS: `camelCase`
- Naming de arquivos: `kebab-case`
- Path canônico runtime VPS: `/opt/aioson/play-online/`

## Decisões cravadas (não re-discutir)

Ver `.aioson/plans/aioson-play-online/manifest.md` § "Pre-made decisions" — 14 decisões finais.

## Deferred decisions (owners específicos)

Ver `.aioson/plans/aioson-play-online/manifest.md` § "Deferred decisions" — 10 decisões com timing futuro.
