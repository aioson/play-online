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

<!-- sha256:d3f698dc68a52cb1f7f5c74c596334e525b87d936539ba77b28914c270a191b1 -->
**2026-11-29T21:23:48.250Z** | @dev | _Agent Trail_

Phase 2, second cause of the panel defect: apps.env.set runs under services.runtime (the SF-10 PM2 broker lease) and writes through AppEnvironmentStore, both broker calls; a VPS of the Play runs no broker, so 'Salvar .env' still failed with 'app runtime: unavailable' after the routing fix. Fix: apps/core/src/cli/services-factory.ts isolatedRuntimeOptions composes the broker (runtime, IsolatedScriptRunner, AppEnvironmentStore, IsolatedTarExtractor) only when AIOSON_RUNTIME_ENGINE is not docker (F13: the container is the isolation there). PM2 mode unchanged; tests/api/services-composition.test.ts covers both.

<!-- sha256:91707a57090c713bc3ea0e0b02ffbe3a52ef3a8d0f7c69b976f06f2255f34add -->
**2026-11-29T21:36:28.435Z** | @dev | _Agent Trail_

Phase 2 verified: core vitest tests/docker tests/play-channel tests/play-api tests/operations tests/api/services-composition tests/pm2-wrapper tests/lifecycle 483/483; panel app-origin + deploy-channel-card 27/27; core/panel typecheck clean; rules:check RULES=OK (LOW duplicates left: tiny constants across unrelated modules and standalone bench helpers); ac:test-audit AC-pdvb-02/05/06/22/24/25/30/31/32/34 all covered. Bench on the rebuilt images: build 4/4, install 15/15, publish 17/17 (npm+PostgreSQL with migrations and seed, pnpm, yarn, failing build keeps the version online, project_key_invalid, app_name_conflict, docker kill shows crashed, core restart cuts a publication to failed and frees the lock, probe reaches no socket/platform/other app), panel 7/7 (AC-pdvb-02 inspect 512 MB/journald/unless-stopped/127.0.0.1, journald 7day/100M, panel removal during a publication refused busy, panel restart and saved variable reach the container). Production smoke: browser:run do-play-app-detail.json on the served panel through ssh -L 13003 from this computer, 35/35, AC-pdvb-34 pass in pt-BR and en (badge on list and detail, notice with project label, no deliveries/update card nor publish action, .env editable, Reiniciar through the confirm modal with no error). Compatibility control: apps/hosting 369/371, the 2 failures are pre-existing in unchanged code from 3715a44 (OBS-356255, canal-repositorio).

<!-- sha256:9b0321025b794197d281e15e49a5a81d61a965a92b10cfb1d6de8166aad0c3ae -->
**2026-11-29T21:36:34.821Z** | @dev | _Agent Trail_

Phase 2 closed; next: phase 3. Decisions not on disk: Panel actions on an app Do Play had two causes, both docker-mode only: the lifecycle went to PM2 (fixed by routePlayAppsToEngine) and env.set takes a PM2-broker lease and writes through it (fixed by composing the broker only outside docker mode, F13). The bench panel walkthrough needs a host tunnel: scenario panel copies the Play key to dist/bench-release/play-key; then ssh -i that key -p 2222 -N -L 13003:127.0.0.1:3003 root@127.0.0.1 and browser:run --url=http://vps1.localhost:13003 (the account is dono-vps@simulacao.test). Origin badges match 4 apps on the list, so the walkthrough scopes by the loja-pg tile through eval. WSL now has 16 GB; the full chain (build install publish panel) takes about 25 min.

<!-- sha256:728857254e6af037b885572f2a5b4787d1ff171972411ab707e342e1e14c2845 -->
**2026-11-29T21:42:22.005Z** | @dev | _Agent Trail_

Phase 3 preflight: CAP-pdvb-domains (AC-pdvb-36, 37), CAP-pdvb-release (AC-pdvb-08, 09), CAP-pdvb-driven-install (AC-pdvb-44); write paths: install-wizard/cloudflare-ranges.ts + dns-probe.ts, caddy/platform-addresses.ts + api/routers/platform-addresses.ts, play-channel/domain.ts + needs wiring, panel DomainConnectFlow/domain-actions + PlatformAddressesCard/platform-address-actions + settings page + i18n, scripts/vps/install-docker-engine.sh pins, docker/vps Dockerfile portal target + auth image, scripts/release/build-release.mjs, .github/workflows/release-vps.yml, vps-bridge-bench --scenario=domain, walkthrough domain-connect.json; focused check: core vitest tests/install-wizard tests/caddy/platform-addresses.test.ts tests/play-api/apps.test.ts + panel vitest domain tests; smoke: bench --scenario=domain + browser:run domain-connect.json on vps1.localhost:13003; external (owner): aioson/play-online-releases public, GHCR public, real VPS + Cloudflare domain for AC-pdvb-08/44 and Pergunta 3.

<!-- sha256:4eddae47328e7d35ed514b7244a3616cdf103cfe8cf61d5f4ba5fe08cbc0a37b -->
**2026-11-30T02:17:01.569Z** | @dev | _Agent Trail_

Phase 3 code + bench done, external part pending (see dev-state). Bench build 4/4, install 16/16, panel 7/7, domain 18/18; browser domain-connect.json 31/31; core 407 + release 14 + install 204, panel 63/1257, tsc clean, rules:check OK. Deviations: PM2 install.sh keeps its routes until Phase 7; proxy serves HTTP on :80 instead of redirecting; Auth/portal image swap on --update is Phase 6. Pending (owner): aioson org repos + public GHCR + RELEASES_TOKEN, VPS provider name and reinstall, vps75183.publiccloud.com.br for HTTPS and timed AC-pdvb-44, a Cloudflare domain for Pergunta 3.

<!-- sha256:027eb6ff21b665f926832e2c4b5fd7f931f0beaea7268a337585ae4ab89d220b -->
**2026-11-30T07:28:27.893Z** | @dev | _Agent Trail_

2026-11-30 phase 3 AC-pdvb-08: release v0.1.0-rc.1 published by release-vps.yml (run 46370021896, attempt 2; attempt 1 stopped at the anonymous-image check until the 6 GHCR packages were made public, as designed). Prerelease in aioson/play-online-releases with play-online-manifest.json (schema 1, Ubuntu 22.04/24.04/26.04 + Debian 12), install.sh (sha256 matches, bash -n ok, no CR), images.json; every pinned digest (core, panel, portal, proxy, auth, mariadb) answers 200 without login. Evidence: .aioson/qa/walkthroughs/play-desktop-vps-bridge/release-rc1/. Note: releases/latest 404 until a non-rc release (rc is make_latest=false). Repos moved to org aioson (public). Remaining: reinstall Locaweb VPS, timed real-vps run (AC-pdvb-44), measured-lists.json with provider Locaweb (AC-pdvb-09), Pergunta 3 on online.aioson.com.

<!-- sha256:de080b848300399db8eef7f60b70c4a14038cff67de5dca9f64c51fa2739c9dc -->
**2026-11-30T15:12:30.409Z** | @dev | _Agent Trail_

2026-11-30 phase 3 real VPS (Locaweb 200.234.218.14, 1 GB + 1 GB swap partition), rc.1: (1) VPS reset to the pristine 2026-11-29 measurement without reinstalling the OS (real-vps/reset-test-vps.sh; only Ubuntu's own kernel updates differ); measured-lists.json provider = Locaweb (AC-pdvb-09). (2) First install refused 'server not clean' on Ubuntu kernel updates (linux-*-6.8.0-151): fixed in install-docker-engine.sh (dk_kernel_family: a newer ABI of a base kernel family is base); test added; Desktop clean_check.rs still exact-match (OBS-a1b285). (3) Install succeeded 23.4 min (prepare 35s, docker 3m48s, download 15m24s, protect ~3m, account 38s, verify ~30s); platform uses 566/957 MB; GET /status 200 with credential, 401 without. (4) Publish refused resources_low (370 MB free RAM < 600): free swap now counts (owner decision ~1 GB with swap); test added. (5) Cloudflare online.aioson.com orange cloud + Always Use HTTPS: HTTP 301 to https, but /.well-known/acme-challenge/ passes through to the origin (200), so HTTP-01 can work. Next: v0.1.0-rc.2 with both fixes, reset, full timed run (install + publish + domains, AC-pdvb-44) and Pergunta 3. Download step dominates: core image 1.39 GB carries the whole build tree (slimming candidate).

<!-- sha256:85a63148c9701bef4ccd613c342fa6ce5625a12df619cdbb3be397482d5b8fa9 -->
**2026-11-30T18:17:44.643Z** | @dev | _Agent Trail_

2026-11-30 rc.2 on the real VPS (Locaweb 1 GB, pristine after reset, kernel 6.8.0-151): release-vps v0.1.0-rc.2 green, install.sh sha256 349d862b…, images by digest (evidence release-rc2/). real-vps 8/8 in 23.2 min (prepare 54 s, docker ~3.5 min, download ~13 min, protect ~3 min, account ~1 min, verify). Kernel-update fix and swap fix confirmed live (publish 118 s, no resources_low). real-domain 6/8: the first PUT /apps/notas-pnpm/domain → 503 'Caddy admin unreachable (timeout)' — after the build the VPS had 224 MB in swap, Caddy logged the PUT 4.4 s after the core got it and answered 1 s later, over the 5 s admin timeout. Fix: CADDY_ADMIN_TIMEOUT_MS 10 s (under the Desktop's 12 s for that PUT), test with fake timers (6 s passes, 11 s gives up). Retry of the PUT with --domain-only: HTTPS valid in 16 s. AC-pdvb-44 sum (bench, from launch): 23.2 + 2.0 + 0.3 ≈ 25.5 min ≤ 30, pending rc.3 to remove the retry. Pergunta 3 PASS: online.aioson.com behind the orange cloud + Always Use HTTPS + Full (strict) issued over http-01 in 10 s, edge 200, http 301→https; forced renewal (renewal_window_ratio 0.9999 + proxy restart) renewed in 5.2 s with a new serial, policy restored (release-rc2/pergunta3-renewal.md). Note: direct-domain http:// serves the app (srv0 listens on :80 and :443, so no auto redirect) — recorded, not judged.

<!-- sha256:8cf7fbce849ba19cab971b47c105b21af87b8c1ec8265e6ece061ddced6df8b4 -->
**2026-12-01T15:41:19.511Z** | @dev | _Agent Trail_

Fase 3 retomada em 2026-12-01. Release pública v0.1.0-rc.3 (tag do código em 98a5af2): hashes dos quatro arquivos locais em release-rc3 conferem com os assets do GitHub e com o SHA-256 indicado no manifesto para install.sh. Os seis digests devolvem HTTP 200 no GHCR com token anônimo de pull. Testes focados: core 225/225 com Git Bash no PATH, painel 63/63. A medição da Locaweb e a renovação Cloudflare da rc.2 seguem documentadas. A VPS responde pelo domínio atrás da Cloudflare, mas o domínio direto não completou o TLS na checagem atual. Pendente AC-pdvb-44: repetir o percurso cronometrado completo com a rc.3 após confirmação do reset da VPS de teste. Fase permanece em andamento.

<!-- sha256:52b4a26c3569e04ab18275d580490d9a88167f36029e7c7b5be7dbb7d1439ea5 -->
**2026-12-01T15:47:57.322Z** | @dev | _Agent Trail_

Fase 3: proprietário autorizou a limpeza da VPS de teste Locaweb 200.234.218.14. A conferência por SSH estrito parou antes da autenticação porque a chave ED25519 apresentada mudou em relação ao teste anterior. Aguardando comparação da fingerprint nova com a chave obtida pelo console do provedor. Nenhum reset foi executado. Bancada preparada em worktree isolada D:/aioson-pdvb-rc3 na tag v0.1.0-rc.3 (98a5af2): instalador reproduz o SHA-256 da release e passa bash -n, variante de bancada altera só dois URLs para o simulador e manifesto, pacotes de teste gerados.

<!-- sha256:07d2862b13b76a6ad4afba91a7d877c9da161f7fb3aabfc6e373b5ad093640f9 -->
**2026-12-01T15:54:48.000Z** | @dev | _Agent Trail_

Identidade da VPS confirmada pela sessão Claude do projeto Play (5babc3e3-20c5-423a-901c-5446346c214c) e pelo known_hosts próprio do Play, salvo antes deste teste após a reconexão do proprietário. O ED25519 registrado coincide com o apresentado em 200.234.218.14 (SHA256:2tzgdbgFcVuIK8MVy5oRLK0jzXEOrlVJ1ZKnLJFUfTc). SSH com StrictHostKeyChecking=yes chega à etapa de autenticação. A reinstalação manual no Play trocou a senha de reserva do ensaio anterior. Para repetir o ensaio limpo, falta disponibilizar acesso root atual pelo fluxo de recuperação do Play ou pelo provedor. A VPS não foi alterada.

<!-- sha256:a8f85f59a738e41273cf0d67632ced979d26fa7073ed8833d71f047158b00687 -->
**2026-12-01T16:20:02.041Z** | @dev | _Agent Trail_

Fase 3 verificada na Locaweb com v0.1.0-rc.3 (98a5af2). Após limpeza autorizada, Ubuntu 24.04 com 957 MB de RAM, 1023 MB de swap e 33141 MB livres. Instalação 8/8 em 8,5 min, publicação pelo túnel e PUT do domínio, primeiro HTTPS 200 com TLS válido no domínio direto em 801 s desde o início do roteiro (AC-pdvb-44, limite 1800 s). O túnel local caiu durante a consulta da publicação e foi reaberto com keepalive; o tempo inclui a interrupção e o PUT retornou 200 na primeira tentativa. Domínios 8/8: origem e borda Cloudflare devolveram HTTPS 200 e HTTP redirecionou com 301; renovação registrada na rc.2. AC-pdvb-08: assets publicados com SHA-256 verificado e seis digests públicos, baixados pela instalação. AC-pdvb-09: medição em scripts/release/measured-lists.json. AC-pdvb-36/37: runtime real mais domínio em bancada 18/18 e navegador 31/31 já registrados. Core 225/225, painel 63/63, RULES=OK. Evidências em .aioson/qa/walkthroughs/play-desktop-vps-bridge/release-rc3/locaweb-timed-run.json. Bancada isolada usou código da tag e os digests publicados com URLs de loopback para o manifesto e o simulador de conta. A senha de reserva gerada foi confirmada por SSH e ficou em arquivo local protegido.

<!-- sha256:8caddc1984a2c258bb8cac1e62358bf298831d422cec3c61e7a071e45efa6b1d -->
**2026-12-01T16:20:28.721Z** | @dev | _Agent Trail_

Phase 3 closed; next: phase 4. Decisions not on disk: A sessão confirmou a chave atual pelo known_hosts do Play. A rc.3 completou a instalação após reset da VPS de teste autorizada e o HTTPS direto em 801 s. O tempo inclui a reabertura do túnel de teste com keepalive. A senha de reserva nova foi validada em SSH e mantida em arquivo local protegido.

<!-- sha256:f3202085b8d69c20345659e4c4ab74d0da7c27697e0e6cdfc7329dcee54ec189 -->
**2026-12-01T16:23:19.013Z** | @dev | _Agent Trail_

Phase 4 preflight: AC-pdvb-23/26/33/35, CAP-pdvb-tunnel-api/app-removal/do-play-channel/persistent-data. Write paths: core Docker volumes, jobs/backing, Play publish/data/removal and lifecycle composition, shared manifest, panel confirmation/notice, focused tests and bench walkthrough. Checks: core TypeScript, PM2/install and hosting baseline green. Focused Vitest suites per capsule; production installer + tunnel SQLite/seed/removal and panel walkthrough. Controls: volume names and mount validation, same volumes on jobs/app, backup before deletion with failure recovery and VPS operation lock.

<!-- sha256:09a8b2c82f9d63a6653f1b7123eec3c9183e94f7b04772435d4d064c4ef14a42 -->
**2026-12-01T16:47:54.292Z** | @dev | _Agent Trail_

Phase 4 automated checks: core TypeScript, panel TypeScript, 276 core tests (Docker, play-channel, play-api, operation store, lifecycle install/uninstall, PM2, composition), 50 shared manifest tests, 37 panel tests, 371 hosting baseline tests. RULES=OK. Publication applies one volume mapping to jobs and app, preserves pre-phase-4 volume names, and uses prisma db seed. Panel and Play route use AppRemoval. Runtime pending: mirrors mirror.gcr.io and public.ecr.aws returned HTTP 429 during release build, retry using Docker Hub.

<!-- sha256:74910d687c0a85304574504daa75d926616f62759764a4925e4ce7614d3f8871 -->
**2026-12-01T17:40:05.502Z** | @dev | _Agent Trail_

Phase 4 runtime iteration: standard release build passed 4/4 from Docker Hub after mirror quotas. Install ran all six steps; the stale bench SSH forward caused a false 401 after successful install, and a fresh checked tunnel passed API 2/2. Seed 3/3 and app-removal browser 34/34 on bench.1. First SQLite update found a Prisma lock with the live WAL writer; stopped the existing container before SQLite migration and resume it on failure. Added rollback regression, final core suite 277/277. SQLite removal produced a tar with the WAL row, and a 4 KiB tmpfs at the backup destination returned HTTP 507 disk_low with the app, rows and Docker resources intact. Repeating inventory and all database backups after corrected PG16 and Redis fixture setup on bench.2.

<!-- sha256:016fe72501d82b2778ae78ac7a1ab7c18b8d17befdc87c210edc14435b6211b0 -->
**2026-12-01T17:46:43.817Z** | @dev | _Agent Trail_

Phase 4 verified (AC-pdvb-23/26/33/35). Standard VPS release installed in Plain OS and authenticated API replay 2/2. Bench.2 installed using the VPS update endpoint with all five steps done. Front door POST /publish over SSH: seeded SQLite 1.0.0, updated the same app to 1.0.1/1.0.2/1.0.3, all previously written rows and the uploads folder survived; sqlite-updates 13/13. Seed 3/3 on bench.1. GET /data and DELETE /apps/{id} on bench.2: removal 8/8, PostgreSQL 16, MySQL 8.4, Redis 7 and SQLite WAL archives verified on disk; a 4 KiB backup mount produced 507 disk_low and preserved all app resources and rows. Panel browser 34/34 via tunnel, cancel/Escape/reload/confirm and real backup path. 277 core tests, 50 manifest tests, 37 panel tests, 371 hosting baseline; core/panel typechecks and RULES=OK. App briefly stops only for SQLite migration, and resumes the previous container if migration fails. Real-VPS measurement of AC-pdvb-35 remains unverified; Phase 4 plan runtime is verified on Plain OS. Bench stopped with data preserved.
