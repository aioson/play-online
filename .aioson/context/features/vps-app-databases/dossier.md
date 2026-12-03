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

_(23 older Agent Trail entries, 2026-12-01 to 2026-12-02, are in [dossier-trail-archive.md](dossier-trail-archive.md); phases they name: 1, 2, 3, 4, 7. Read it for an earlier phase's evidence, verdict or decision.)_

<!-- sha256:44ed9efa4905f258026398e1e63fd636c38dab71e9d0162c49aafa6b64f3452d -->
**2026-12-02T23:36:17.823Z** | @dev | _Agent Trail_

Fase 4 verificada. O dono autorizou o @dev a integrar as quatro alterações de bancos no contrato dos dois repositórios agora e a fazer o commit apenas no Play Online. OQ3 resolvida. Os 11759 bytes acrescentados pela outra frente no Desktop foram preservados. AC-vad-30 e AC-vad-31 passaram com SHA-256 9dcb9d2e332b295d62307b90585f2b3dd27b904b207f946cb3394c5ddf61279e nos dois arquivos. O Desktop fica com o contrato na árvore de trabalho para a frente responsável. C1 e C2 passaram com o checkout do Desktop explícito, sem teste pulado: 11 em shared, 375 no core e 82 no painel. RG-migrate passou nos dois motores e RG-smoke passou com 85 verificações, sendo 17 do túnel. Evidências em D:/WSL/vps-app-databases-evidence/phase4/harness-contract-resolved.json e harness-runtime.json.

<!-- sha256:261619a6212f5f4cf5676a4830d08bf902b5e66b78d4d6ee970a22cef23f135f -->
**2026-12-02T23:36:48.037Z** | @dev | _Agent Trail_

Phase 4 closed; next: phase 5. Decisions not on disk: Commit local 7173d34 na main do Play Online. O dono autorizou integrar o contrato nos dois repositórios preservando a seção 9. A cópia do Desktop ficou sem commit para a outra frente. Paridade conferida também com o blob do commit.

<!-- sha256:ab1a39dbc25f8ee9eb8dc99e044e87a2372b4cd9e96addf7ebc51d8c6929a53e -->
**2026-12-02T23:38:48.548Z** | @dev | _Agent Trail_

Pré-verificação da fase 5. CAP-vad-services-docker e AC-vad-03/22/23/24/25/34 conferidos na cápsula e na trilha. Gate C aprovado, protótipo validado em 25/25 e briefing vinculado à rodada aplicada. Escrita em serviços Docker, router interno, endereços da plataforma, tela Serviços e idiomas, testes da bancada e passeio. Verificar classificação rótulo por rótulo com docker ps --all, consumo real por docker stats e swap do host. Verificar ações autenticadas e recusa do Auth sem endereço no serviço real. A interface vem do painel servido e mantém a rota de Configurações e a Bancada existentes.

<!-- sha256:31ef5734fc60faca574073c6f948a217764b28ec242cd8644524a714eef8380b -->
**2026-12-03T00:16:20.986Z** | @dev | _Agent Trail_

Fase 5 verificada. A tela Serviços seleciona pelo motor e lê cada contêiner com os rótulos da plataforma ou do app em docker ps --all, memória por docker stats sob demanda e RAM e swap do host por procfs. Workers, banco e Redis aparecem com seu estado real. O banco aponta para a seleção correspondente na Bancada. O Auth só parte com endereço e retoma o mesmo contêiner parado. Os pedidos usam sessão autenticada e auditoria do ator. AC-vad-03/22/23/24/25/34 verificados. C1, C2, RG-migrate e RG-smoke passaram nas imagens finais do core e do painel. C2 teve 514 testes aprovados, com a paridade do contrato da fase anterior. Serviços passou nas nove verificações da bancada. Os passeios no painel servido passaram em 29/29 e 12/12, sem erros de página. A captura foi conferida contra o protótipo. O painel usou túnel em 127.0.0.1:13003 para a conta descartável. A regressão usou o simulador de Catálogo da árvore e a configuração anterior voltou ao final. Evidências em D:/WSL/vps-app-databases-evidence/phase5 e nos relatórios services-docker da feature.

<!-- sha256:222bf4aadd3260ed5d0842019506f3453575638a1847935beeb74f5005d921b0 -->
**2026-12-03T00:16:45.933Z** | @dev | _Agent Trail_

Phase 5 closed; next: phase 6. Decisions not on disk: Commit local 93705c5 na main. Imagens finais vad-phase5-final na bancada Ubuntu, com os digests em dist/bench-release/images.json. Para repetir o smoke, alinhar temporariamente AIOSON_COM_URL do core e BENCH_MARKETPLACE_INTERNAL_URL ao simulador http://aioson-vad-marketplace:8080. O passeio usa a conta descartável no painel servido pelo túnel no loopback numérico. O Auth de teste foi retirado e os apontamentos originais voltaram.

<!-- sha256:40f35820a91a9cdb2bbe898646c03a086d7c60abe9299c6274e94135e4bce8b1 -->
**2026-12-03T00:19:33.992Z** | @dev | _Agent Trail_

Phase 6 preflight: CAP-vad-restore, AC-vad-03/19/20/21/33. Caminhos da cápsula revistos na main após a fase 5. Fluxo /workbench, tRPC do core, serviços Docker e operação em disco. Verificar alcance da autorização, trava, cópia antes de parar, falhas e volta, auditoria, paridade, cenário restore e passeio no next start.

<!-- sha256:26091cbe9e66df6398fbfe17e7acde5a56b3b9ac59b399c91339b8853f887aac -->
**2026-12-03T00:49:19.819Z** | @dev | _Agent Trail_

Phase 6 implementada e ainda aberta. CAP-vad-restore, AC-vad-03/19/20/21/33: core e painel, copia preventiva, streaming, trava, quatro etapas, volta e auditoria. C1/C2 e auditoria AC passaram. Smoke inicial viu app e worker ativos e bloqueou coadmin; detectou que a chamada Docker expirava junto com a tolerancia de 10 s do worker, corrigido em worker-engine.ts e coberto em channels-docker-engine.test.ts. Walkthrough real validou quatro avisos, nome errado, reautenticacao e exibicao das etapas. Repeticao de ponta a ponta ficou bloqueada pela indisponibilidade do Docker Desktop. Evidencia em D:/WSL/vps-app-databases-evidence/phase6.

<!-- sha256:5b58be1517363b5d8310402d21025a59de4b29f1ef700321ad652aed6a5062d8 -->
**2026-12-03T01:36:54.144Z** | @dev | _Agent Trail_

Infra da fase 6: confirmado VHDX antigo do Docker Desktop em C: (115,42 GiB) com log pendente. Eh copiado para D:/WSL/docker-desktop-recovery-2026-12-02 com validacao SHA-256, antes de tocar no original. Nova bancada Docker Engine 29.1.3 e Compose na distribuicao aioson-vps-bench, cujo disco fica no D:. Registry local respondeu e build de producao iniciado. WSL salvou D: para novas distribuicoes e relatorios de falha, mantendo memoria e swap. Evidencia operacional em D:/WSL/vps-app-databases-evidence/phase6.

<!-- sha256:bff5c443ea80115b0bcde8e34804852f1571438aa77e32e5c10c6db57a5a2dc2 -->
**2026-12-03T03:09:16.258Z** | @dev | _Agent Trail_

Infra recuperada: as quatro distribuicoes estao no D:, o WSL usa esse disco para swap e novas distribuicoes, e os discos de sistema e dados do Docker Desktop ficam em D:/WSL/DockerDesktopData. SHA-256 verificado apos desligamento, VHDX sem erros e assinatura ext4 confirmada. Docker 29.7.2 iniciou com 17 conteineres, 42 imagens e 23 volumes. A remocao da copia antiga liberou 115,42 GiB, deixando o C: com 167,77 GiB livres no momento da migracao. Registro em D:/WSL/docker-desktop-recovery-2026-12-02/migration-result.json.

<!-- sha256:907ebf7cb723f55b4218dee9dca4572533d8c9fc5b0718bb594108be7bd3e5c5 -->
**2026-12-03T03:32:27.649Z** | @dev | _Agent Trail_

Phase 6 verificada. CAP-vad-restore, AC-vad-03/19/20/21/33. C1/C2 verdes (530 testes), auditoria AC 34/34, rules:check sem violacao de regra, walkthrough restore 42/42 pelo painel da bancada servidor next start. PostgreSQL confirmou parada de app e worker, quatro etapas, dados, copia preventiva, auditoria, acesso pela Bancada e volta automatica com copia truncada. O limite de espera da bancada agora mede tempo decorrido. No HD, a primeira inicializacao MySQL 8.4.13 excedeu os 120 s da publicacao; apos inicializar, repetimos a publicacao Play no mesmo fixture e na mesma chave, sem seed de primeira publicacao. As mesmas assercoes de restore MySQL passaram, incluindo observacao de app e worker parados durante a carga. Logs em D:/WSL/vps-app-databases-evidence/phase6 (restore-smoke-d-drive-retry.log, restore-mysql-resume-final.log, walk-restore-d-drive.log, harness-focus-after-migration.json).

## Revision Requests

_(vazio — populado a partir da Phase 2)_
