---
feature_slug: play-desktop-vps-bridge
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-11-29T01:45:50.362Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-11-29T01:45:50.362Z
---
## Why


**JTBD da pessoa que compra a VPS:**

> Quando compro uma VPS vazia e entrego ao Play desktop o IP e a senha root, quero que o Play Online se instale sozinho, receba meus apps do Play com o banco, o Redis e os dados de que precisam, e continue no ar e atualizável, para que pôr meu site na internet seja só apontar o domínio na Cloudflare.

**JTBD do dono do produto:**

> Quando empresas passarem a usar o Play Online para negócios grandes, quero que ele gerencie apps, bancos e Redis como o Dokploy gerencia, só para apps do Play, para que eu não dependa do Dokploy nem de alguém que entenda de servidor.

**Onde isso trava hoje.** Nada no Play Online pode ser conduzido de fora, e cada falta trava uma etapa da tela "VPS":

- **Instalar.** O instalador depende da sessão do terminal. Ele compila o painel no servidor a partir de um clone público nunca exercitado (`github.com/aioson/play-online`) e deixa o `/firstrun` com quem chegar primeiro (SRC-001 §2).
- **Proteger.** Não há firewall, mudança no SSH, bloqueio de senha nem swap (SRC-001 §3).
- **Integrar.** Não há pareamento nem API alcançável pelo túnel. A única porta de entrega responde 503 e só aceita o canal Repositório (SRC-001 §4).
- **Publicar.** Só existem o Catálogo, que depende da rota X1 no aioson.com, e o Repositório, que só aceita GitHub. O `npm ci` exige `package-lock.json` (SRC-001 §5).
- **Manter os dados.** A atualização troca a pasta inteira do app (`lifecycle/update.ts`), e um app com SQLite perde os dados (SRC-001 §7).
- **Ter o domínio.** O painel ocupa `play.`, o portal ocupa a raiz e o login ocupa `auth.`. A sonda de DNS dá `wrong_ip` com a nuvem laranja da Cloudflare (SRC-001 §8).

O motor atual agrava o risco. Apps, core e painel rodam com o mesmo usuário do sistema, e um app consegue ler o `.env` da plataforma (SF-10, SRC-001 §11).

**Custo de não fazer.** O Play desktop já fixou o contrato e vai construir a tela "VPS" contra um servidor que ainda não existe. Sem o lado daqui, nenhuma das quatro etapas funciona de ponta a ponta, e a primeira atualização de um app com SQLite apaga os dados de um cliente real.

## What


**Princípio.** O Play Online implementa o contrato do SRC-002 como ele está. O campo `schema` é a porta: mudar um formato muda os dois lados, e as duas features conferem a versão antes de seguir. O Play desktop lê e publica, e o Play Online nunca chama o Play.

**Direção recomendada: opção A de `solution-options.md`.** O core orquestra o Docker Engine diretamente, aproveitando o módulo congelado `apps/core/src/docker/`. O Caddy vai para um contêiner e mantém a API de admin. Cada app ganha uma imagem gerada a partir do manifesto e uma rede própria com os seus bancos e o seu Redis. Painel, core e proxy vêm de imagens prontas. Nenhuma opção está aprovada aqui, e o `@product` decide.

As formas alternativas continuam à vista em `solution-options.md`:

- **B:** um projeto Compose gerado por app, que o core sobe e derruba;
- **C:** Swarm e Traefik, como o Dokploy faz.

O modo de construir a imagem do app (Dockerfile gerado pelo manifesto, Railpack ou Nixpacks) é uma escolha separada, comparada no mesmo arquivo.

**Ordem sugerida, em fatia vertical.** A primeira fatia leva um app Node com PostgreSQL do "Conectar" ao site no ar:

1. instalar conduzido pelo Play desktop, com proteção do servidor e marca da instalação;
2. `GET /status` e `GET /apps` pelo túnel;
3. `POST /publish` pelo canal "Do Play", com banco, variáveis, migrações e conferência de saúde;
4. domínio com HTTPS e sonda que reconhece a Cloudflare.

Depois entram Redis, SQLite com volume, seed, atualização do Play Online com volta à versão anterior, "Reconectar", painel na internet e limpeza de imagens. A fatia vertical prova cedo a parte mais arriscada, a memória de uma VPS de entrada com Docker, em vez de deixá-la para o fim.

**As decisões fixadas do projeto continuam como política, e muda só o mecanismo:**

- o limite de 512 MB por app vira limite de memória do contêiner;
- o crash loop de 5 reinícios em 60 s vira política de reinício;
- o `pm2-logrotate` de 7 dias e 100 MB vira rotação do driver de registro do Docker;
- a API de admin do Caddy continua preferida aos fragmentos de Caddyfile;
- os cookies com `Domain=<host-exato>` e a reutilização imediata de porta continuam.

Esta leitura é inferência. O `@product` confirma.

**Possibilidades mais fortes do scout** (`expansion-scout.md`, todas fora do escopo até aprovação):

- a versão anterior do app fica no ar até a nova passar na conferência de saúde, e uma publicação que falha não derruba o site;
- a lista "o que o app precisa" mostra a origem de cada item (Prisma, `.env.example`, `app-config.yaml` ou vínculo no Play);
- o `GET /status` usa o `change_7d_mb` que já está no contrato para avisar em quantos dias o disco enche;
- a limpeza de imagens nunca toca volumes, e um teste prova isso.

**Promessas da superfície que seguem para o PRD:**

- toda recusa devolve um código do §6 do contrato e nunca um texto cru;
- nenhum registro, resposta ou relato carrega os segredos listados no §7;
- o painel segue utilizável em pt-BR e en.

## Code Map

```yaml
files: []
modules: []
patterns: []
```

## Rules & Design-Docs aplicáveis

_(vazio — populado a partir da Phase 2)_

## Agent Trail

_(vazio — populado a partir da Phase 2)_

_(13 older Agent Trail entries, 2026-11-28 to 2026-11-29, are in [dossier-trail-archive.md](dossier-trail-archive.md); phases they name: 1, 2, 3, 5, 7, 8. Read it for an earlier phase's evidence, verdict or decision.)_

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

## Revision Requests

_(vazio — populado a partir da Phase 2)_
