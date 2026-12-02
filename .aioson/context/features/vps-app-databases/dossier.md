---
feature_slug: vps-app-databases
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-12-01T05:46:10.285Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-12-01T05:46:10.285Z
---
## Why


**Quem:** a pessoa dona da VPS, leiga, que publica apps pelo Play Desktop. Também quem dá suporte a
ela, e o próprio dono do produto ao testar.

**JTBD:** quando meu app está no ar e algo parece errado nos dados (um cadastro sumiu, um campo veio
vazio, quero conferir o que o app gravou), quero ver e corrigir o banco desse app do jeito que eu já
sei. Pode ser pelo painel, pelo gerenciador de bancos do Play ou pelo programa que eu uso
(DBeaver, Workbench, TablePlus). Assim não dependo de SSH, de linha de comando nem de alguém que
entenda de Docker.

**Dor observada (01/12/2026):**

1. O banco do app existe e funciona, mas nenhuma das três portas de entrada chega nele:
   - a Bancada nem o lista;
   - o Play Desktop só mostra o nome;
   - um programa externo não tem porta nem senha.
2. Os atalhos que existem enganam:
   - "Baixar dump" aponta para o banco errado;
   - a página Serviços manda rodar um instalador que não resolve nada;
   - a página mostra o MariaDB da plataforma sem explicar que ele não é do dono.
3. Não existe restauração em lugar nenhum. A cópia que a remoção de um app faz fica presa no disco da
   VPS, sem jeito de baixar.

**Contorno atual:** nenhum que um leigo consiga fazer. O caminho exigiria entrar por SSH como root,
descobrir o contêiner e rodar `docker exec … psql`, ou ler a senha no `.env` do app.

**Custo de não fazer:**

- O primeiro app real em produção fica sem nenhum meio de suporte aos dados.
- A promessa do PRD da ponte ("como no Dokploy") falha no ponto em que o Dokploy é mais usado: o
  Dokploy expõe porta externa de banco (`researchs/dokploy/docs/05-gaps-adicionais.md:308`), e aqui não
  há nem a Bancada.

## What


O dono fixou o resultado: três portas para o mesmo banco, a página Serviços dizendo a verdade, e as
regras que não mudam. Os caminhos ainda estão em aberto. Comparação completa em
`solution-options.md`. Esboço das telas em `telas.md`. Mudança proposta no contrato em `contrato.md`.

### Recomendação (para o @product pesar)

1. **Como se chega ao banco: sem publicar porta nenhuma.**
   - O core alcança o contêiner pelo IP dele na rede do app. O core roda na rede do host, e o host
     alcança as redes de ponte do Docker. O IP é consultado com `docker inspect` a cada abertura,
     porque muda quando o contêiner reinicia.
   - O Play Desktop recebe pela API o endereço interno (IP do contêiner e porta 5432/3306) e abre um
     `ssh -L 127.0.0.1:<local>:<ip>:<porta>` só para aquele banco. Isso é a opção (b) do pedido.
   - Nada fica escutando na VPS, nada fica rodando à toa e nenhum contêiner é recriado.
   - Recusadas: a opção (a) recria o contêiner e deixa um `docker-proxy` residente por banco. A (c)
     põe um proxy no core que não resolve nada que a (b) não resolva.
2. **Qual credencial: um usuário próprio por banco para a Bancada, o Play e os programas de fora.**
   Nunca o administrador, e o do app só quando o dono pede para ver.
   - **PostgreSQL:** o Play cria dentro do contêiner um papel limitado ao banco do app, com acesso de
     leitura e escrita às tabelas. Cria pelo socket local do contêiner (`docker exec`), sem precisar
     da senha do superusuário. A senha fica cifrada como as `workbench_credentials` de hoje.
   - **MySQL:** o usuário do app já é limitado ao banco, e o root não é guardado. A recomendação é
     usar o próprio usuário do app como credencial da Bancada nos contêineres existentes. Ver a
     pergunta 4.
3. **A senha chega ao Play Desktop por uma rota nova e estreita da API do túnel.** A rota é
   `POST /databases/{key}/access`. Ela devolve o endereço interno, o usuário e a senha do usuário da
   Bancada, nunca a do app. A resposta não fica em registro, não é guardada no disco da VPS e só sai
   com o Bearer.
   - Isso abre uma exceção no §7 do contrato, que hoje proíbe senha de banco em resposta da API.
   - Não é só acrescentar um campo: é decisão do dono (pergunta 3).
   - A alternativa é o Play buscar a senha pela sessão de terminal, que o §3 já permite.
4. **Bancada no painel.**
   - Uma origem nova no catálogo, "Banco de app (contêiner)", para as linhas `app_databases` com
     `kind: 'container'`.
   - Cada banco mostra motor, versão, tamanho e app dono.
   - Tudo o que a `bancos-gerenciados` já entrega vale igual: árvore, consultas, edição de células,
     lacre de escrita com confirmação, consultas salvas e limites de resultado.
   - O banco da plataforma (`aioson-db`) continua oculto, com uma linha que diz por quê.
5. **Cópia e restauração pelo serviço de dumps que já existe.**
   - Corrigir o `dumpTargets` para fazer o dump dentro do contêiner do app.
   - Pôr a cópia da remoção na mesma lista, para ela poder ser baixada.
   - Baixar pelo painel (link de 15 minutos, que já existe) e pela API do túnel.
   - Restaurar só a partir de uma cópia que o próprio Play fez, com uma cópia automática antes,
     confirmação forte e o app parado durante a restauração (pergunta 5).
6. **Página Serviços com uma visão própria do motor Docker**, escolhida por `AIOSON_RUNTIME_ENGINE`.
   - "Plataforma": proxy, painel, core, Auth, portal e banco da plataforma, cada um com estado e
     memória.
   - "Apps": cada app com o contêiner dele, o banco e o Redis, cada um com estado, memória e link
     para a Bancada.
   - Uma frase explica que o banco da plataforma guarda o painel e o Auth e não tem credencial para
     o dono.
   - A visão atual (`systemd`) fica para a instância hospedada e a imagem de release, onde ainda vale.
7. **Contrato com o Play Desktop**, documentado nos dois repositórios:
   - `GET /data` ganha campos opcionais: `key`, `engine_version`, `size_bytes`, `can_open`.
   - Duas rotas novas: pedir acesso e baixar cópia.
   - Uma regra de ciclo de vida: o acesso vale enquanto o Play estiver aberto.
   - Os códigos de erro novos.
   - Cada critério de aceite leva `target_repo` (este repositório ou `C:\dev\aioson-play`).
   - A implementação no Play Desktop vira feature própria no `aioson-play`.

### Alternatives considered (fora da recomendação)

- **Ensinar o dono a usar o túnel SSH do próprio DBeaver.** O DBeaver e o TablePlus sabem abrir
  túnel SSH sozinhos. Mas a chave SSH do Play é cifrada com uma frase que só o cofre do sistema
  conhece (`src-tauri/src/vps/keys.rs:5-9`). Copiar essa chave para outro programa quebraria a
  garantia, e o leigo não sabe montar um túnel.
- **Abrir a porta do banco para a internet**, como faz a "porta externa" do Dokploy. Fere a regra
  "banco nunca aberto na internet".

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

_(3 older Agent Trail entries, 2026-12-01 to 2026-12-01, are in [dossier-trail-archive.md](dossier-trail-archive.md). Read it for an earlier phase's evidence, verdict or decision.)_

<!-- sha256:dcf2b600c869597478f7246b65e0817ecd28d2d6c39b0d232a4afefbd9004d46 -->
**2026-12-02T18:09:26.805Z** | @sheldon | _Agent Trail_

Re-review 02/12 after pdvb phases 5-7 and canal-repositorio phase 3 moved the code; briefing/prototype unchanged. PRD repaired in place: container DBs from every Docker channel (Do Play, Catalog, Repository) in catalog, PG split and MySQL root (AC-01/07/13); removal copies new shape (mkdtemp, database.sql/redis.rdb/sqlite.tar, panel removals) with both folder generations (AC-17); workers stop during restore (RULE-09, AC-19) and appear in Services with the Play API (AC-22); operation_busy names the lock holder (BR-10, AC-16); tunnel API container lacks the copy folders (fit row, planner chooses core stream or read-only mount); Auth without address offers 'Dar um endereço' (BR-17, AC-24). Opportunity disposition: none new beyond deferred F6/F10. Prototype deviations: 4 recorded. Remaining risks: OQ1 reach proof, OQ3 contract carrier; OBS-b2e55a uninstall modal (pdvb).

<!-- sha256:af28b5415560f19b6950be5238918e13948a8a3272be36e9a089829ae791d1cc -->
**2026-12-02T18:51:51.975Z** | @planner | _Code Map_

Plan: .aioson/context/implementation-plan-vps-app-databases.md (Gate C approved 02/12, execution single, commit per phase, one release after Phase 7). Production entry: aioson-core/aioson-panel/aioson-play-api containers from scripts/vps/install-docker-engine.sh; panel /workbench, /workbench/removed, /services, /apps/<slug>; tunnel API routes. Phases: 1 Bancada opens app container DB (OQ1 proof first, harness contract), 2 protected new DBs + credential tab + migration 0037, 3 copies and removed-app copies, 4 tunnel API + versioned contract, 5 Services Docker view, 6 restore, 7 production path on bench and Locaweb. Precondition: canal-repositorio and play-desktop-vps-bridge commit their uncommitted changes to shared files first. Open: OQ3 contract carrier (owner).

<!-- sha256:05bc86059ffd0bf059a61aaca3866ee68138c4618fc6d6f5a3340b5f1b23306d -->
**2026-12-02T18:55:57.578Z** | @dev | _Agent Trail_

Phase 1 not started (02/12): plan precondition unmet. services.ts, app-backing-services.ts, client.ts and apps-view.ts still carry uncommitted changes from canal-repositorio (phase 3, awaiting WSL rerun) and play-desktop-vps-bridge (phase 7). The owner chose to wait. No code edited.

<!-- sha256:60942394efae48a40eedfa7835cad1119b928f93516d5387cf80efc31a0708ea -->
**2026-12-02T19:41:55.136Z** | @dev | _Agent Trail_

Phase 1 preflight: CAP-vad-reach / AC-vad-04 and AC-vad-05; Phase 1 also covers CAP-vad-catalog, CAP-vad-workbench-user and CAP-vad-workbench-session. Gate C PASS after revision revalidation. Shared prerequisites committed on main (f3c263a, 155edb0, 3715a44), paths clean. Initial write scripts/testing/vps-databases-bench.mjs only. Focused check node --check. Production smoke node scripts/testing/vps-databases-bench.mjs --scenario=reach against the installed Plain OS bench, with UFW, the real core, SSH forwarding and no DB port bindings; if reach fails, return OQ1 to owner before product edits.

<!-- sha256:246abf48da974b886c50a9375bd0bf4730b8f0df51024dd59e820a7a2dcd3f05 -->
**2026-12-02T19:46:04.088Z** | @dev | _Agent Trail_

OQ1 passed on installed Ubuntu 24.04 Plain OS bench: node scripts/testing/vps-databases-bench.mjs --scenario=reach exit 0, all 9 checks passed on loja-pg, queue-probe (PG) and loja-mysql. Active UFW, core host networking, SSH forwarded PostgreSQL/MySQL handshake, zero published DB ports. Initial core boot retry resolved after platform DB came up. Debian 12 and Locaweb pending. OQ2: GENERATED ROOT PASSWORD marker present for loja-mysql in journald, checked without printing or persisting password. Reused local Docker Desktop Plain OS volumes for the initial proof.

<!-- sha256:2025c38ec376c5f0e079cd4c9d1eb3ac4c0a63f19bf666ff7b7c96fa3f803809 -->
**2026-12-02T20:10:55.004Z** | @dev | _Agent Trail_

Phase 1 production slice verified on the installed Ubuntu bench: C1/C2 passed, the Linux core and panel Docker targets built under the 6 GB WSL cap, RG-smoke passed with the real SQL Workbench API, and browser walkthrough bancada-app-database passed 40/40 on the served panel. PostgreSQL and legacy MySQL opened; test table created after initial access, write refusal, reauthentication, persisted grid edit, and lock worked. Core smoke verified stopped state, no new listener or resident process, and no Workbench password in the core/database journals or process arguments. Browser used the local marketplace simulator at aioson-marketplace:8080. Existing MySQL fixture was published via Do Play; all-channels coverage and production rollout remain separate planned evidence. Release build/install and the fresh migration matrix are being replayed.

<!-- sha256:b529bc7fa840b1c272104802a1a66e7a847f30a46c639046aeba986c97c8a58b -->
**2026-12-02T20:14:21.950Z** | @dev | _Agent Trail_

Release gate technical dependency: RG-build reproduced the portal-builder failure at apps/portal/tailwind.config.ts importing ../panel/lib/skins.js while docker/vps/Dockerfile copied only apps/portal. Copied the existing skins.ts into the portal build context. Core/panel target builds and runtime tests already passed; rerunning release/migrate/boot/smoke sequentially within the 6 GB WSL/Docker limit.

<!-- sha256:cfe59c7020c982ff973f020d1bf65b512ad7faf7465463320d6557c84a2a0438 -->
**2026-12-02T20:37:13.258Z** | @dev | _Agent Trail_

Phase 1 verified on clean Ubuntu 24.04: C1/C2 PASS; RG-build, RG-migrate (fresh MariaDB and PostgreSQL), RG-boot (clean six-step install), RG-smoke PASS. Installed db-probe with MySQL through Catalog via the simulator mounted from this checkout; published loja-pg through the Play API. Confirmed core and SSH reach, no published DB port, protected platform DB, password privacy, default privileges on a later table, stopped state and persisted grid edit. The browser walkthrough passed 40/40 against the clean served VPS. Raw release evidence under D:/WSL/vps-app-databases-evidence; browser report under features/vps-app-databases/browser. Debian 12 and Locaweb remain untested. Local WSL/Docker share a 6 GB limit with 4 GB swap on D:.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
