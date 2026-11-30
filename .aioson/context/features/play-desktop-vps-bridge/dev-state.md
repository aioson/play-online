---
last_updated: 2026-11-30
active_feature: play-desktop-vps-bridge
active_phase: 3
next_step: "Phase 3 external part: owner answers (GitHub org aioson repos or personal account for the rc; Cloudflare domain for Pergunta 3; VPS provider name). Then release-vps.yml rc tag, reinstall 200.234.218.14, node scripts/testing/vps-bridge-bench.mjs --scenario=real-vps timed with vps75183.publiccloud.com.br, record measurement in measured-lists.json, then phase:next --finished=3. Bench is green: domain 18/18, browser domain-connect 31/31."
status: in_progress
---

# Dev State

**Feature:** play-desktop-vps-bridge
**Phase:** 3
**Status:** in_progress
**Next step:** Phase 3 external part: owner answers (GitHub org aioson repos or personal account for the rc; Cloudflare domain for Pergunta 3; VPS provider name). Then release-vps.yml rc tag, reinstall 200.234.218.14, node scripts/testing/vps-bridge-bench.mjs --scenario=real-vps timed with vps75183.publiccloud.com.br, record measurement in measured-lists.json, then phase:next --finished=3. Bench is green: domain 18/18, browser domain-connect 31/31.

## Context package

1. project.context.md
2. prd-play-desktop-vps-bridge.md
3. implementation-plan-play-desktop-vps-bridge.md

## History

- 2026-11-29: phase 2 — Phase 1: RG-build, RG-migrate, RG-boot (install 15/15) and RG-smoke green on the Plain OS bench; resume had 1 FAIL (held docker-ce missing from the incomplete mark) fixed in dk_current_packages; rerun build --reassemble + resume + protect, then harness:check and phase:next --finished=1. Phase 2 code written and unit-green (tests/docker, tests/play-channel, tests/operations, tests/play-api, panel app-origin). Next: installer mounts uploads/operations into play-api, Phase 2 bench scenario publish (play-packages.mjs), then the Play desktop side (aioson-play vps-server-setup: 8 new codes, needs objects, POST precheck).
- 2026-11-29: phase 2 — Bench chain running (scratchpad bench-chain.sh: build with BASE_REGISTRY/app images by mirror.gcr.io after Docker Hub 429, then install api publish resume protect). Then harness:check + phase:next --finished=1 and Phase 2 close. Written and unit-green beyond Phase 2: DELETE /apps/{id} (remove.ts), PUT /apps/{id}/domain (domain.ts), POST/DELETE /panel/internet (caddy/panel-internet.ts), POST /update (update-request.ts, host op), host CLI reconnect. Next: host update side (aioson-play-online-update.path/.service, self-update, install-docker-engine.sh --update with rollback), Phase 5 (Catalog/Repo in containers, resurrect, background gateway), Phase 8. Play side (aioson-play, uncommitted): 8 new codes + texts, needs objects + POST precheck with files/links, VpsWarnings, removal backup_path null + 300 s timeout; contract §8 written, copy in researchs/play-online-vps-contract-2026-11-29 (sha c70a5df3).
- 2026-11-29: phase 2 — Bench chain b0h1o7myr running (rebuild with DB network-first fix, then install api publish resume protect). Last results: install 15/15, api 2/2, publish 14/17 (PostgreSQL app: DB container created before its network existed — fixed in ensureAppNetwork + URL recovery, tests green), resume 25/29 with SSH/apt timing flakes on a loaded host (28/29 before), protect 5/6 from stale secrets after resume. When green: harness:check --feature=play-desktop-vps-bridge, phase:next --finished=1, then Phase 2 close. Still open: Phase 3 real VPS + Cloudflare (owner), Phase 5 (Catalog/Repo through the Docker engine, background gateway), Phase 6 bench proof of --update, Phase 7 tunnel panel walkthrough, Phase 8 release workflow + security review; core image needs a rebuild to carry /update and panel/internet routes on the bench.
- 2026-11-29: phase 2 — Phase 3: real VPS + Cloudflare domain (owner prerequisites: aioson/play-online repos and public GHCR, Auth in aioson/auth, entry VPS, Cloudflare domain); bench evidence in .aioson/qa/walkthroughs/play-desktop-vps-bridge/bench/, chain.sh rebuilds images and reruns scenarios
- 2026-11-30: phase 3 — Phase 3 external part: owner answers (GitHub org aioson repos or personal account for the rc; Cloudflare domain for Pergunta 3; VPS provider name). Then release-vps.yml rc tag, reinstall 200.234.218.14, node scripts/testing/vps-bridge-bench.mjs --scenario=real-vps timed with vps75183.publiccloud.com.br, record measurement in measured-lists.json, then phase:next --finished=3. Bench is green: domain 18/18, browser domain-connect 31/31.
