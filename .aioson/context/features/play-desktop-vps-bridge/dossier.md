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

_(33 older Agent Trail entries, 2026-11-28 to 2026-12-01, are in [dossier-trail-archive.md](dossier-trail-archive.md); phases they name: 1, 2, 3, 4, 5, 6, 7, 8. Read it for an earlier phase's evidence, verdict or decision.)_

<!-- sha256:ad38e1b9c17e13b3da02353b8f7c41657e52d809b592aeec0843f74d037dcc08 -->
**2026-12-01T17:46:44.564Z** | @dev | _Agent Trail_

Phase 4 closed; next: phase 5. Decisions not on disk: none

<!-- sha256:67c045c3059b4dfbcc645a0aa6d7da1364898234c8084655111efa4eb4b62090 -->
**2026-12-01T17:49:15.258Z** | @dev | _Agent Trail_

Phase 5 preflight: CAP-pdvb-engine/app-image/plan-continuity, AC-pdvb-01/05/40/45/48. Write paths: core lifecycle install/update/deploy/repository-install/restart/resurrect, background worker and app-secret, Docker lifecycle integration, Caddy gateway, core boot/composition, focused tests and Plain OS bench. Baseline: core TypeScript, PM2/install 82/82 and hosting 371/371. Focused Vitest plus channels/reboot/expired-plan on installed VPS release. Controls: per-app network, protected background ingress, desired state on boot, and shared VPS operation lock.

<!-- sha256:a00a3b1fed8d61460788461d4b7138e002df844a35bd89cacb96eb7a462c6799 -->
**2026-12-01T18:16:31.445Z** | @dev | _Agent Trail_

Phase 5 implementation and automated verification: Docker Catalog and Repository lifecycle, Docker worker engine, boot reconciliation, scoped Caddy queue gateway and isolated core listener. Core TypeScript and 947 focused tests passed (4 skipped), plus PM2 baseline 82 and hosting 371. Full release build hit transient Next Google font failures in panel and portal separately. Bench.6 assembled with a freshly built core, the panel built on the successful retry, and existing unchanged proxy/Auth/portal/DB digests. Fresh Plain OS install in progress against an isolated simulator.

<!-- sha256:4bc7d821d0e05e9d452b71bf3dba6bfb23be60e608aef2901d3b3cdd81e08882 -->
**2026-12-01T18:26:22.323Z** | @dev | _Agent Trail_

Phase 5 first runtime proof on bench.6: driven installer 16/16 (204 s to terminal state, 228 s observed with final probes), channels 14/14. Real Catalog wizard HTTP boundary provisions two probes, PostgreSQL and Redis. Repository begin/finish use a local Git fixture behind GitHub URL rewriting; Projects publishes a checksum-verified artifact and serves v2. Do Play publishes through the SSH tunnel. A 128 MiB worker crashed five times and parked. The tick and outbox reached the app with app auth. Peer outside app subnet and tRPC on port 5182 returned 404. Panel owner login passed via the bench SSH tunnel.

<!-- sha256:107a918ccd8a4b948412c9b7cfc77ac59494e3d6ea9ea5201000bb45329a69cc -->
**2026-12-01T18:38:54.561Z** | @dev | _Agent Trail_

Phase 5 verified for CAP-pdvb-engine, CAP-pdvb-app-image and CAP-pdvb-plan-continuity. The Catalog wizard and Repository/Projects now build and run Docker images through the normal lifecycle. Core composition wires per-app PostgreSQL and Redis, Docker workers, the loopback queue listener and Caddy app-subnet admission, boot recovery, and the VPS lock. Node builds that explicitly bind the app port to loopback are adapted inside the image. Docker exits from an intentional stop are attributed to the container ID, and the API preserves the stored owner-stopped state. Bench.7 passed channels 14/14, reboot 8/8, expired-plan 2/2 and the authenticated browser walkthrough 17/17. The bench confirmed PostgreSQL and Redis through the Catalog domain, Auth restarted, and stopped and crashed states survived. The core and panel were rebuilt and installed by the bench update path, using pinned unchanged auxiliary images. Bench.6 fresh installation 16/16. Core TypeScript passed, 1008 tests passed with 4 skipped, hosting 371/371, panel worker tab 20/20 and RULES=OK. Evidence at .aioson/qa/walkthroughs/play-desktop-vps-bridge/phase-5. GitHub and account expiry were simulated on the disposable bench.

<!-- sha256:10fc32814467e3ac2d262e4645771321474c8dc11f8faf0453e72b56738ca5ef -->
**2026-12-01T18:38:54.944Z** | @dev | _Agent Trail_

Phase 5 closed; next: phase 6. Decisions not on disk: none

<!-- sha256:b4b8128abd995b7ace7421430b7418c77262320dad39008a287866fe1e5de6a5 -->
**2026-12-01T18:40:54.848Z** | @dev | _Agent Trail_

Phase 6 preflight: CAP-pdvb-self-update / AC-pdvb-27/28 and CAP-pdvb-image-cleanup / AC-pdvb-07. Write paths: existing Play API update request, operation store, VPS host CLI/update units and inlined Docker installer, Docker image cleanup/composition and Plain OS bench. Focused Vitest plus update with matching and changed proxy digest, post-migration rollback and SQLite cleanup on the installed release. Controls: VPS operation lock, credential and manifest verification, two database snapshots, digest-pinned swaps and loopback API continuity.

<!-- sha256:2c1bf76ee4bc665aae0ba18949657b91d6ed850a8770341edddcb04f1e26ef55 -->
**2026-12-01T19:05:51.999Z** | @dev | _Agent Trail_

Phase 6 first runtime proof: Plain OS bench.7 → bench.8 used the installed systemd update, retained all app and worker IDs/start times, 1267/1267 operation HTTP probes and 1137/1137 app probes, unchanged proxy. The pre-reusePort release used a temporary loopback-only listener. The first cleanup rehearsal found a generic Docker inspect matching the app network after earlier removal; scoped it to containers and added a regression test. Rebuilt the core for the remaining bench scenarios.

<!-- sha256:b284ba16650f282972d53b5006ed80a0ab8a67331e7e26921d3f2879650de886 -->
**2026-12-01T19:16:39.745Z** | @dev | _Agent Trail_

Fase 6 verificada para CAP-pdvb-self-update (AC-pdvb-27 e AC-pdvb-28) e CAP-pdvb-image-cleanup (AC-pdvb-07). O instalador, a CLI, as units do systemd e a API do Play trocam a plataforma por digest. A composição do core mantém os apps e workers existentes e agenda a limpeza de imagens e cache sem remover volumes. Bancada Plain OS com releases de build-release.mjs: bench.7 para bench.8 sem troca de proxy 9/9, 1.267 sondagens da operação e 1.137 do app sem falhas. Bench.8 para bench.9 com novo digest do proxy 9/9, 2.259 sondagens da operação sem falhas e interrupção medida de 2.102 ms no app. Rollback bench.10 para bench.9 após alterações nos dois bancos e falha no swap 11/11, 561 sondagens da operação e 503 do app sem falhas, dados e login do Auth restaurados. IDs e horários dos contêineres de apps e workers idênticos nos três ensaios. Limpeza 3/3, duas imagens recentes mantidas, volume SQLite e três registros intactos, 3.000.000 bytes reportados pela tarefa. TypeScript, core 251/251, hosting 371/371, painel 12/12, bash -n, node --check e RULES=OK. Evidências em .aioson/qa/walkthroughs/play-desktop-vps-bridge/phase-6. API da release antiga sem reusePort atravessada com listener temporário em loopback. A imagem Auth da bancada usou o fallback de aplicação de schema que a própria imagem já usa no boot.

<!-- sha256:91036a009a1db44b42655d9d870c759b07715add874bca7ba6d1c2a38f798c02 -->
**2026-12-01T19:16:40.670Z** | @dev | _Agent Trail_

Phase 6 closed; next: phase 7. Decisions not on disk: none

<!-- sha256:cd818d82e5214ebc34954bd6a5b906902c74f70803098dddfa3733f4b1dc1759 -->
**2026-12-01T19:19:42.338Z** | @dev | _Agent Trail_

Phase 7 preflight: CAP-pdvb-reconnect, CAP-pdvb-panel-access, CAP-pdvb-driven-install; AC-pdvb-16/29/38/39/47/49; write paths scripts/vps, scripts/install.sh, scripts/uninstall.sh, core panel-internet CLI and Caddy routes, panel middleware and GitHub OAuth, phase 7 tests and bench walkthrough; focused Vitest; packaged Plain OS reconnect, HTTPS, manual install and uninstall plus two SSH tunnels; protect root secrets, gate public routes on TLS and remove only Play resources.

<!-- sha256:a1d6b24db8d5c76950c2c4788ccb33bd6503b7dd38fd86ebe2ff5f4d4d356552 -->
**2026-12-01T19:48:14.207Z** | @dev | _Agent Trail_

Fase 7 implementada para CAP-pdvb-reconnect, CAP-pdvb-panel-access e CAP-pdvb-driven-install. Bancadas isoladas com release Docker bench.12/13. Reconectar 10/10: chave anterior recusada, credencial anterior 401, nova 200, senha nova confirmada e app sem reinício. Painel por API 6/6 e CLI 6/6: 409 certificate_missing, rota de espera 503, certificado Caddy interno validado na conexão, login 200, firstrun público 404 e fechamento. Instalação sem código 3/3: firstrun 200 pelo SSH e acesso direto ausente. Desinstalação com app e reinstalação com código 8/8: contêineres, redes, imagens, volumes e marcas zerados, nova instalação aceita, firstrun 404. Chromium 19/19: vps1.localhost, vps2.localhost e alias 127.0.0.1 em porta distinta. Evidências em .aioson/qa/walkthroughs/play-desktop-vps-bridge/phase-7 e browser/panel-tunnel-two-vps.json da feature. Core 42 testes focados, painel 55, PM2/ciclo 82 e hospedagem 371. Typechecks e RULES=OK. O instalador mantém os pacotes de host identificados e exige Docker vazio na reinstalação. A prova HTTPS de bancada usa CA interna. Faltam domínio com CA pública e webview compatível: o Play Desktop disponível chama openUrl externo com 127.0.0.1 (OBS-32c690). A auditoria estrita cobre os seis ACs desta fase e ainda aponta lacunas nas fases anteriores.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
