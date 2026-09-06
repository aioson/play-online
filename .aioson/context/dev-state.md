---
last_updated: 2026-09-05
active_feature: auth-servico-embarcado
active_phase: 6
next_step: "@qa: verificar a correcao QA-ASE-403 no caminho real (remocao em Dominios retira a origem e /sso/authorize da removida devolve 403); harness 9/9 num dev-vps recem-provisionado; AC-ase-28 agora tem ambiente (clean-install-setup rodou fresco); ambos os repos seguem sem commit"
status: in_progress
---

# Dev State

**Feature:** auth-servico-embarcado
**Phase:** 6
**Status:** in_progress
**Next step:** @qa: verificar a correcao QA-ASE-403 no caminho real (remocao em Dominios retira a origem e /sso/authorize da removida devolve 403); harness 9/9 num dev-vps recem-provisionado; AC-ase-28 agora tem ambiente (clean-install-setup rodou fresco); ambos os repos seguem sem commit

## Context package

1. project.context.md
2. prd-auth-servico-embarcado.md
3. implementation-plan-auth-servico-embarcado.md

## History

- 2026-09-04: phase 6 — @qa: verdict on auth-servico-embarcado — six walkthroughs PASS in .aioson/context/features/auth-servico-embarcado/browser/, harness 9/9, ac:test-audit 30/30; resets and CDP browser per docker/dev-vps/README.md; both repos uncommitted (commit is the owner's gate)
- 2026-09-05: phase 6 — @qa: replay qa-restart-defect, qa-origin-backfill and restart-unavailable on the dev-vps (CDP Chromium, fresh profile); harness 9/9 with RG-smoke = five walkthroughs; AC-ase-28 still needs the owner reset; both repos uncommitted (commit is the owner's gate)
- 2026-09-05: phase 6 — @qa: verificar a correcao QA-ASE-403 no caminho real (remocao em Dominios retira a origem e /sso/authorize da removida devolve 403); harness 9/9 num dev-vps recem-provisionado; AC-ase-28 agora tem ambiente (clean-install-setup rodou fresco); ambos os repos seguem sem commit
