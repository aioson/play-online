# Agent Trail archive — play-desktop-vps-bridge

Older entries moved from dossier.md as it grew, verbatim, oldest first.

## Agent Trail

<!-- sha256:b4d205c267773c6a5dae74d0f8610f0597aad93005a2220c334b14d45178f940 -->
**2026-11-29T01:45:50.375Z** | @briefing | _Agent Trail_

Briefing created: 10 themes, 12 risks, 20 open questions (11 decision-required); D1-D4 confirmed with the owner on 2026-11-28; framing review decision_required (contract gaps, in-flight features, success criterion)

<!-- sha256:089726b847730169b6e64c7c6397c2218c85741755a384aedf7411d7ba13d315 -->
**2026-11-29T02:36:58.661Z** | @product | _Agent Trail_

PRD: .aioson/context/prd-play-desktop-vps-bridge.md; selected outcome: Play desktop contract plus 14 contract changes over a single Docker engine for the three channels; deferred: zero-downtime version swap (F19), Cloudflare API, arm64, panel-to-Play sync; cut: Pro gate at provision code; required CAPs: 18 (45 ACs)

<!-- sha256:4c7f460b48fad95625507c05c0c248f61fbe59a8b741166e16b4262ddbe499a3 -->
**2026-11-29T05:52:47.822Z** | @sheldon | _Agent Trail_

PRD enriched in place (review sheldon-1518adaf3b81518d, pass). Value delta: PROM-35 back to required; F14 uninstall gets AC-pdvb-49; owner question on going private answered from evidence (stay public: loopback+tunnel+login protect, Pro gate is on Play desktop, AGPL); panel channel-view fit now cites App.installSource + app-channel-cards (Do Play shows neither card); installer step codes and memory/disk low (AC-pdvb-14, AC-pdvb-46); resume accepted by its own clean check (AC-pdvb-11); removal copies SQLite too and aborts on copy failure (RULE-pdvb-10, BR-pdvb-25); rollback restores aioson_auth (RULE-pdvb-11); panel certificate issued on first open request (BR-pdvb-15); manual install reaches panel by ssh -L and opens it by CLI (AC-pdvb-16, AC-pdvb-47); VPS-wide lock, interrupted operation, real container state, reboot recovery (RULE-pdvb-21/22, AC-pdvb-25/22/48); isolation covers 5181, 3003, platform DB and build container (AC-pdvb-43); app_name_conflict and new host_in_use cases. Opportunity disposition: copying data folders on removal and CLI self-update for manual installs deferred to the owner. Prototype deviations: none (F21, no prototype). Remaining risks: proxy swap blip measured not forbidden (OQ9); seed source (OQ8); PRD 68 KB above budget, Jev saw truncated artifacts and was inconclusive.

<!-- sha256:4a69fe05769999b1ea521b7b90ea823de11d800977b31e70c057006053716249 -->
**2026-11-29T06:15:29.993Z** | @planner | _Code Map_

Plan: .aioson/context/implementation-plan-play-desktop-vps-bridge.md (Gate C approved, execution single, one delivery by owner choice). Production entry: apps/core/src/api/server-boot.ts via buildServices; on the VPS, platform containers (core, panel 127.0.0.1:3003, Play API 127.0.0.1:3004, proxy 80/443, platform DB) created by scripts/install.sh. Engine: option A + I1; AppProcessEngine port in lifecycle/ports.ts, DockerAppEngine beside Pm2AppWrapper (hosting keeps PM2 via AIOSON_RUNTIME_ENGINE default pm2). Apps publish only on 127.0.0.1:<allocated port> so route-builder and app-route-caller are reused; apps reach /background/v1 only through the proxy gateway route (remote_ip of app subnets) to a dedicated 127.0.0.1:5182 listener. Vertical phases: 1 driven install + hardening + GET /status on the Plain OS bench; 2 Do Play Node+PostgreSQL publish + panel origin; 3 domain/HTTPS + platform addresses on demand + real-VPS TTP and memory measurement + rc release; 4 Redis/SQLite volumes/seed/GET /data/removal with copy; 5 Catalog and Repository on Docker + workers/schedules/queues + reboot; 6 self-update with rollback + image cleanup; 7 reconnect, panel via tunnel and internet, manual install, uninstall; 8 contract sync, security gate, real-VPS scan, first public tag. Owner prerequisites: commit canal-repositorio working tree before Phase 1; aioson org repos + public GHCR + RELEASES_TOKEN + Auth source in aioson/auth + real Plain OS VPS + Cloudflare domain before Phase 3; Play desktop vps-server-setup build before Phase 8. Jev planner handoff inconclusive (artifacts truncated, OBS-ff2a3d).

<!-- sha256:33603c63adab0af7c6338643e5616e938e0b336b743633940d2473733a36018b -->
**2026-11-29T07:08:19.677Z** | @dev | _Agent Trail_

Phase 1 preflight (recorded after the first edits of the session, 2026-11-29): CAP-pdvb-driven-install, hardening, tunnel-api, engine (AC-pdvb-04), contract-sync (AC-pdvb-41), release (bench assembly); AC-pdvb-10..15, 17, 18, 19, 20, 21, 41, 46. Prerequisite met: canal-repositorio tree committed as 3715a44 with the owner's authorization (QA of canal-repositorio still pending). Focused checks: shared tests/play-contract; core tests/install tests/release tests/play-api tests/maintenance; panel tests/lib/first-run-gate. Smoke: vps-bridge-bench --scenario=build/migrate/install/api/resume/protect on docker/dev-vps/docker-compose.plain.yml.

<!-- sha256:2b090e72f32103898f9249688ee4cd349a03c7b97d582157cabcbced9ff65ee5 -->
**2026-11-29T07:08:20.153Z** | @dev | _Agent Trail_

Phase 1 technical deviations (no product change): (1) the Docker engine block lives in scripts/vps/install-docker-engine.sh, sourced by scripts/install.sh from the tree and inlined with its pins by build-release.mjs (the release installer stays one file); the PM2 installer below it stays the manual path until Phase 7 moves the manual install. (2) Platform containers use --network host and bind 127.0.0.1 (panel HOSTNAME=127.0.0.1), so the proxy is the only listener on 80/443 and ufw has no container hole. (3) The metrics history is a file under /var/lib/aioson-play-online/metrics (rolling 7-day window owned by the core), not a table. (4) The account step starts the panel on the loopback with PLAY_FIRSTRUN=off (new apps/panel/lib/first-run-gate.ts) and claims through /api/provision: no window answers /firstrun. (5) A dirty server is refused with reason_code unknown (no §6 code fits) — contract question for Phase 8. (6) docker/vps core image runs the platform on MariaDB; Postgres is proven for migrations (RG-migrate) only, panel/core Prisma client is mysql — open for Phase 8.

<!-- sha256:e2a2924bdb514243303e938ebc3bccddb2ea49e82e741635052b468a17cab405 -->
**2026-11-29T07:16:25.905Z** | @dev | _Agent Trail_

Phase 1 implemented (not yet verified on the bench): packages/shared/src/play-contract (schemas, readContractDocument); apps/core/src/play-api (server 127.0.0.1:3004 /api/play-desktop/v1, credential sha256 file, errors with redaction, core tRPC client, GET /status); apps/core/src/maintenance (metrics-history, release-manifest); apps/core/src/api/routers/play-desktop.ts; AIOSON_RUNTIME_ENGINE in cli/config.ts; docker engine in installation-health and server-boot; apps/panel/lib/first-run-gate.ts; scripts/vps/install-docker-engine.sh + scripts/vps/aioson-play-online; scripts/install.sh dispatch; scripts/release/build-release.mjs + measured-lists.json; docker/vps/*; docker/dev-vps/plain-os.Dockerfile + docker-compose.plain.yml; scripts/testing/vps-bridge-bench.mjs; harness-contract.json with RG-build/migrate/boot/smoke; CI shellcheck.

<!-- sha256:25e78e0a844add907e7f1a06d36e5fbd4baf42edd99f10e2b7c1056f19743ccf -->
**2026-11-29T07:16:26.330Z** | @dev | _Agent Trail_

Phase 1 verification so far: shared tests/play-contract 10/10; core tests/install (driven-installer x3, hardening) 42/42 running the release-assembled installer against stubs; tests/release 8/8; tests/play-api + tests/maintenance 26/26; tests/api + tests/cli 379/379; panel first-run-gate + auth suites 60/60; core/panel typecheck clean; shellcheck clean. Bench: plain-os up (systemd running, DNS to marketplace/registry/releases ok), pristine VPS measured (161 packages); core and panel images built and pushed to localhost:5000; proxy build failed on a pre-existing Caddy pin defect (OBS-f9f188, fixed: v2.8.4); the rerun was killed by the host for low memory. Bug found while reviewing: the clean check listed its own systemd-run unit; fixed and modeled in the stubs.

<!-- sha256:8fd5d4d8aa75513908c5fd2a81a4cf5c80db6d86e97a0fc27675801cd01af0a9 -->
**2026-11-29T17:42:54.096Z** | @dev | _Agent Trail_

2026-11-29 @dev — Phase 1 bench: RG-build, RG-migrate, RG-boot (install 15/15) and RG-smoke green on Plain OS; resume 28/29 then fixed. Fixed on the way: comm needs byte order (ss lists ports numerically); dpkg 'hi' (held docker-ce) left out of the incomplete mark; caddy-dns/hetzner pinned to a revision that never existed (OBS-31ca1f, v0.0.1); bench protect used stale secrets after resume. Docker Hub 429 on the bench: build-release --app-images-from and Dockerfile ARG BASE_REGISTRY, bench uses mirror.gcr.io/library. Phase 2 written and unit-green: Docker app engine, app image, backing DB/Redis, script runner, operation store with VPS lock, Do Play channel, Play API routes, migration 0036, panel badge/notice. Beyond Phase 2 (code + unit tests, no bench proof yet): DELETE /apps/{id}, PUT /apps/{id}/domain, POST/DELETE /panel/internet, POST /update + host self-update + installer --update with rollback, host CLI reconnect.

<!-- sha256:97f471c06eea716b00491a801246d101bae1a0e62f2dadbd3288d9bc3a895f02 -->
**2026-11-29T17:43:06.483Z** | @dev | _Agent Trail_

2026-11-29 @dev — Deviations and contract decisions (both repos, by the owner's request to work on vps-server-setup too): (1) precheck is POST /publish/precheck with {project_key, files, links} (Fastify reads no GET body); the contract GET stays. (2) GET /apps and GET /data stay arrays as §4 and the Play read them; schema travels in header x-play-contract-schema: 1. (3) schema stays 1: no release of either side used the earlier shapes. (4) app id in the API is the slug. (5) Do Play has its own orchestrator (play-channel/publish.ts) with the LifecycleInstall step order, rows, ports and audit, instead of branching LifecycleInstall; Phase 5 routes the Catalog/Repo through the same Docker pieces. (6) App DB/Redis via docker/app-backing-services.ts (passwords never in argv) instead of modifying database-services/provisioner.ts. (7) removal returns a folder when there are several copies. (8) seed also accepts prisma.seed, like the Play's needs.rs. (9) contract §8 written in aioson-play and snapshotted in researchs/play-online-vps-contract-2026-11-29 (sha256 c70a5df3...); the 28/11 snapshot (briefing source) untouched. Play side changed (uncommitted in aioson-play): 8 new codes + texts, needs objects, POST precheck with project files and links, VpsWarnings on the publish screen, removal backup_path null + 300 s timeout. Open: the Play's local needs put the link before Prisma; the VPS follows BR-pdvb-24 (Prisma first).

<!-- sha256:cbbd801cbb206ac0dac1a33ecbf9e28d0c25f27986b83597a5c4be58dee60c90 -->
**2026-11-29T19:56:58.309Z** | @dev | _Agent Trail_

2026-11-29 @dev — Real VPS (owner's test VPS, Xen HVM, Ubuntu 24.04 amd64, 957 MB, 1 GB swap, 38 GB disk): measured read-only (687 packages, services incl. xe-linux-distribution, port 22 only) into scripts/release/measured-lists.json; owner decided the minimum memory is about 1 GB (min_memory_mb 900). Driven install by contract §3 from this machine, images/installer/simulator reached through reverse SSH tunnels (no public GHCR yet): prepare, docker, download, protect done in 6.8 min; account failed network_unreachable because the computer container was not on the simulator's network (bench wiring); 'Tentar de novo' from account (new code) ended succeeded. Mark 0600 with owner, GET /status 200 through the tunnel with the owner, 401 without, outside scan 22/80/443 only, 586 MB used of 957. fail2ban banned this computer for 15 min after the driver retried a stale key (OBS-a54f48: failed publickey counts). Evidence: .aioson/qa/walkthroughs/play-desktop-vps-bridge/real-vps/ and bench/real-vps-*.json. Reserve password kept for the owner in aioson-play/plans/dados-vps-teste-reserva.md (git-excluded).

<!-- sha256:3ffb21ca1ac77edda90ea0374769af5355d6967a504c630e8e5db569c689d9c5 -->
**2026-11-29T20:43:52.532Z** | @dev | _Agent Trail_

Phase 1 closed; next: phase 2. Decisions not on disk: Owner decisions 2026-11-29: work on both repos (aioson-play vps-server-setup) to align the contract; minimum memory about 1 GB (min_memory_mb 900) after the real test VPS (957 MB); reserve password kept in aioson-play/plans/dados-vps-teste-reserva.md. Contract decisions and deviations are in the dossier Agent Trail; contract §8 in aioson-play, snapshot researchs/play-online-vps-contract-2026-11-29. Bench uses mirror.gcr.io for base images (Docker Hub 429).

<!-- sha256:16c157a1fbfe73d026f9a0ca4b6cb6020a039be6bc09e5440b8d16162be5801a -->
**2026-11-29T20:45:26.893Z** | @dev | _Agent Trail_

Phase 1 closed; next: phase 2. Decisions not on disk: Phase 1 harness 6/6: C1, RG-build, RG-migrate, RG-boot (install 15/15), RG-smoke (api 2/2) in one run; C2 passed alone (389 s) after the full run hit the 300 s timeout. Bench resume 29/29, protect 6/6.

<!-- sha256:72a79a83647dbe509675bbf99e385436ed173e7af1f1bc7a5d3f33f504879b34 -->
**2026-11-29T20:54:24.854Z** | @dev | _Agent Trail_

Phase 2 preflight (this session; code from earlier sessions already on disk): CAP-pdvb-engine (AC-pdvb-02), app-image (AC-pdvb-05, 06), do-play-channel (AC-pdvb-30, 31, 32), tunnel-api (AC-pdvb-22, 24, 25), panel-channel-view (AC-pdvb-34), security-gate (RULE-pdvb-16). Write paths this session: apps/core/src/operations/operation-store.ts (holdVpsLock), apps/core/src/api/services.ts (lock on panel install/update/uninstall/deploy in docker mode), apps/core/tests/docker/state-reconciler.test.ts and container-script-runner.test.ts (split from app-engine/app-image tests and extended), tests/operations/operation-store.test.ts, tests/api/services-composition.test.ts (docker mode), scripts/testing/vps-bridge-bench.mjs --scenario=panel, .aioson/qa/walkthroughs/play-desktop-vps-bridge/do-play-app-detail.json. Focused: core tests/docker tests/play-channel tests/play-api tests/operations tests/api/services-composition; panel tests/lib/app-origin + deploy-channel-card. Smoke: bench build/install/publish/panel + browser:run on the served panel through ssh -L 13003.

<!-- sha256:0f684659fccb4a1f0d1d9460a818ea3e939f45a9a80c9cebbcc02c3dc8b07569 -->
**2026-11-29T20:54:33.020Z** | @dev | _Agent Trail_

Phase 2 deviations (technical, no product change): (1) --scenario=isolation is folded into --scenario=publish: the probe app is published there and its report is the RULE-pdvb-16 check (no separate scenario). (2) tests/lifecycle/install-docker-engine.test.ts is not written in Phase 2: the Do Play channel has its own orchestrator (earlier deviation 5), so LifecycleInstall is not on the Docker engine yet; Phase 5 routes the Catalog/Repo through it with tests/lifecycle/channels-docker-engine.test.ts. lifecycle/install.ts, restart.ts and database-services/provisioner.ts stay unmodified for the same reason (app DB via docker/app-backing-services.ts). (3) resources_low (BR-pdvb-10 / AC-pdvb-31) is proven by tests/play-channel/publish.test.ts only: on this bench, starving memory OOMs the WSL host and filling the disk hits the owner's full C:; the check runs before the build from /proc/meminfo and statfs. (4) RULE-pdvb-22 for panel operations: in docker mode buildServices wraps install, update, uninstall and deploy with the VPS lock (operation kinds install, app_update, remove); the multi-call repository install (begin/finish) is not wrapped until Phase 5 puts it on the Docker engine.

<!-- sha256:7a2c03df2257c34d6b9d56ffe7bb07eca7670958ad72e630ded9fb4444bc1ea1 -->
**2026-11-29T21:11:22.862Z** | @dev | _Agent Trail_

Phase 2 defect found on the bench and fixed (AC-pdvb-22, AC-pdvb-34, RULE-pdvb-07): in docker mode the panel's Iniciar/Parar/Reiniciar and 'Salvar .env' of an app Do Play went to the PM2 lifecycle and failed with 'app runtime: unavailable' (walkthrough step showed it under the actions; tRPC apps.restart reproduced it). Fix: apps/core/src/play-channel/panel-actions.ts (routePlayAppsToEngine, mounted in buildServices docker mode) sends start/stop/restart of an installSource=play app to AppsView.action (audited) and pm2.applyEnv to the new PlayChannel.applyEnv, which recreates the container from the image online with the saved env, the memory limit and the data volumes. Same pass: the publication rollback (health/start failure) brought the previous version back without its memory limit and data volumes; PlayChannel.startVersion is now the single path for publish, rollback and applyEnv. Also: AppRemover renamed AppRemoval (rules:check HIGH, 'remover' read as Portuguese); ENV_NAME and nameOf deduplicated. Tests: tests/play-channel/panel-actions.test.ts (new), publish.test.ts (rollback limit+volumes, applyEnv), services-composition (docker routing).
