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

_(58 older Agent Trail entries, 2026-12-01 to 2026-12-03, are in [dossier-trail-archive.md](dossier-trail-archive.md); phases they name: 1, 2, 3, 4, 5, 6, 7. Read it for an earlier phase's evidence, verdict or decision.)_

<!-- sha256:b347ea1bb7029b427a20487474f0456556d082d2a0c96e80d601c319f67400a4 -->
**2026-12-03T23:34:30.249Z** | @dev | _Agent Trail_

Prova em VPS real, tentativa 2 (VPS Inter reinstalada com Ubuntu 24.04.5, KVM, 1967 MB, 1 vCPU; 2026-12-03 22:29Z): medição da imagem 24.04 da InterServer (520 pacotes) com as funções dk_current_*; contra as listas da rc.4 o instalador recusaria por 34 pacotes (inclui postfix parado e sem porta, cronie), o serviço cronie e a porta 68/udp; o dono aceitou como base medida e a lista do 24.04 passou de 687 para 721 pacotes, mais cronie em allowed_services (evidência interserver-2404-clean-baseline.json; tests/release e tests/install 223/223). Instalação pelo cenário real-vps com as imagens publicadas da rc.4 (core sha256:b89df91a): AC-pdvb-10 succeeded em 1,9 min com os seis passos; GET /status pelo túnel 200 com versão 0.1.0-rc.4 e memória total 1968 MB (corpo da própria VPS), 401 sem credencial; memória 770 MB usados de 1967 (panel 106, db 148, core 80, play-api 25, proxy 12 MiB). O nmap -Pn -p- de fora foi interrompido pelo Claude Code por memória baixa no Windows (cerca de 4 GB livres de 32,6 GB) e não tem resultado; o processo órfão no aioson-play-desktop foi encerrado. Pendentes da condição da release: nmap completo e o ciclo do Teste CRUD sem SSH.

<!-- sha256:d4abcdd6954425cf98e9d07b9ea196af934e3b88d2ef19fadfca7b6075c1e9f4 -->
**2026-12-04T03:38:21.619Z** | @dev | _Agent Trail_

Prova em VPS real concluída no que dá para provar sem o aioson.com real (2026-12-04 03:28-03:37Z, VPS Inter Ubuntu 24.04.5, 2 GB): nmap -Pn -n -p- de fora mostra só 22, 80 e 443 (65532 sem resposta); app Teste CRUD (notas, PostgreSQL) publicado Do Play pela API do túnel em 39 s; passeios no painel real pela Bancada: 43/43 (abrir banco sem porta, liberar escrita com reautenticação, corrigir a nota 1, voltar a somente leitura, fazer e baixar a cópia, download 200) e 26/26 (restaurar a cópia, quatro passos em cerca de 22 s, cópia de segurança antes de restaurar); o app grava uma nota depois da cópia e, depois da restauração, serve só a nota corrigida; banco do app sem porta publicada. Resumo e limites em .aioson/qa/walkthroughs/vps-app-databases/real-vps/README.md (simulador no lugar do aioson.com; leituras do app por docker exec; instalador remontado com as listas de trabalho). Bancada: o real-vps apaga a chave do Play da bancada (OBS-619fd9); a chave atual foi autorizada no aioson-plain-os para o túnel da bancada voltar. Pendente para a tag pública: rc nova com as listas medidas (e o Docker do 26.04, OBS-74b6b4), e o ciclo pelo Play do dono com o aioson.com real.

<!-- sha256:e338d1bbfcfd5aebd678f91730c245c42f1b21a86972b5f2c992499c2b7e2cca -->
**2026-12-04T09:15:46.684Z** | @qa | _Agent Trail_

QA verdict: PASS (2026-12-04, Gate D aprovado). CAP/AC: 34/34 PASS em 12 capacidades. Evidência própria: smoke da bancada reexecutado 147/0 em 1269 s; passeio no painel qa-vad-cycle-bench 86/86 (cartão do app -> Bancada, consulta salva, credencial, cópia e download PGDMP pelo painel, link forjado recusado, Serviços, modal de remoção, cópias de apps removidos); qa-vad-narrow-390 18/18; C1/C2 533/533; tests/release+install 223/223; nmap -p- de fora na VPS Inter só 22/80/443 e banco do Teste CRUD sem porta publicada. Production smoke: /apps/loja-pg -> Abrir na Bancada -> Fazer cópia agora -> Baixar = POST /workbench 200 e GET /api/copies/download 200 com dump PGDMP no-store. Blockers: nenhum. npm test inteiro leva 1709 s e 18 testes do instalador (play-desktop-vps-bridge) estouram 180 s em paralelo; por decisão do dono, .aioson/quality.json divide a verificação do QA em nove partes de até 600 s (1558 s, 2374 testes, todos verdes) e o Gate D passou com ela (OBS-8d8bcd). Ressalvas: QA na mesma conversa do DEV depois de compactação; telemetria visual em aviso (craft 1/4, materiais 0/7, evidência do protótipo stale pelo manifesto); Open Questions 1/3/6 e métrica 1 do PRD citam a Locaweb (para o @product). Relatório: .aioson/context/qa-report-vps-app-databases.md

<!-- sha256:e23f5210fe8de364a161ed33903e2fc8e17ad6b5cf8c1689a8e6390029cb6345 -->
**2026-12-04T09:54:43.568Z** | @qa | _Agent Trail_

QA 04/12, fechamento: Gate D aprovado, mas workflow:next --complete=qa barrado pelo Harness Contract Gate em três tentativas (a primeira sem BENCH_MARKETPLACE_* e sem --timeout, erro de operação do QA). Nas duas com a configuração do DEV, o RG-build falhou no next build do painel por next/font do Google (loader.js:122, URL de fonte sem extensão, só dentro do build Docker; do host o Google Fonts responde .woff2) e o RG-smoke parou em limpezas: removeApp acima de 15 s do curl, e installWizard.get sem resposta logo depois da reinstalação. RG-boot passou nas duas. A bancada ficou reinstalada, sem apps. Workflow continua em qa até nova tentativa ou decisão do dono.

<!-- sha256:ba0ff44809a2f358d8531f0759422b62909f7c1e0b70d79e39c41ed0e4645c13 -->
**2026-12-04T16:05:05.757Z** | @qa | _Agent Trail_

QA 04/12, fechamento do workflow não concluído. Depois do Docker Desktop fechar sozinho e o dono reabrir, mais duas tentativas de workflow:next --complete=qa: C1, C2, RG-build (o erro do next/font era passageiro), RG-migrate e RG-boot passaram nas duas. O RG-smoke parou primeiro em dockerServices.view unavailable (docker stats acima de 6 s sob carga) e depois na publicação de um fixture MySQL (Prisma P1001: migração antes de o MySQL aceitar conexão). Observações OBS-2f9c45 (smoke frágil logo depois do build), OBS-e6e866 (folga de 6 s do docker stats; 2,0-2,6 s na VPS Inter parada) e OBS-c39375 (publicação MySQL sem esperar o banco). Workflow continua em qa, com Gate D aprovado e veredito PASS. O comando de fechamento está no relatório.

<!-- sha256:f2f4ffc5d76b76467b9c9b635d201baff445c51065aa11ef3637de2754fe070a -->
**2026-12-04T16:24:53.058Z** | @qa | _Agent Trail_

Correção limitada depois do veredito (04/12, pedido do dono). OBS-c39375: a espera do MySQL novo em app-backing-services.ts trocou mysqladmin ping (que conta erro de sessão como servidor vivo) por mysql --protocol=tcp --user=<app> --database=<banco> -e 'SELECT 1', com a senha em MYSQL_PWD; o limite subiu de 120 s para 300 s porque um MySQL novo levou 193 s no disco da bancada. Provado na bancada com MySQL novo: a consulta só passa depois de outro contêiner já consultar pela rede. Teste novo em app-backing-services.test.ts. OBS-2f9c45: vps-databases-bench.mjs com removeFixture até 180 s, slowRead tolerando resposta perdida dentro do prazo, Serviços repetindo até 3 vezes em unavailable (linha NOTE) e falha de publicação com etapa e código. Testes focados 43/43, typecheck e rules:check OK. Próximo: Gate D e workflow:next --complete=qa.

<!-- sha256:a08c3ef048578d11e68b34df287e858af447448cb7194dd8afd61f6e2f183b5b -->
**2026-12-04T17:59:20.003Z** | @qa | _Agent Trail_

QA 04/12, depois da correção: Gate D PASS de novo (verificação completa 1173 s). Quatro tentativas de workflow:next --complete=qa sem fechar: (1) erro do QA no padrão do slowRead, já corrigido e testado; (2) ECONNRESET do registro do npm no build do app do Catálogo; (3) 502 do /api/provision do painel no passo account; (4) interrompida por memória crítica no Windows, com RG-migrate MariaDB vazio e o fixture do Catálogo acima de 25 min. O caminho MySQL corrigido foi provado por teste unitário e por sonda real na bancada, sem smoke completo. Workflow em qa; fechar numa janela com a máquina livre.

<!-- sha256:0468ba91ea1385a5f241384409356d2baac7915affb32e5409b2eddc1c057aa1 -->
**2026-12-04T20:22:12.446Z** | @qa | _Agent Trail_

QA 04/12, fechamento concluído: com a correção (OBS-c39375 e OBS-2f9c45, resolvidas), o harness passou 6/6 duas vezes (RG-smoke 1051 s e 1140 s, com publicação e restauração MySQL). O gate técnico (quality.json, 9 verificações) passou, e workflow:next --complete=qa terminou com 'Workflow is complete'. feature:close fica com o dono. Aviso de escopo: plan_path_untouched 22 e delivery_outside_plan 16, para product/sheldon/planner. OBS-e6e866 (folga de 6 s do docker stats) continua aberta como risco da release.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
