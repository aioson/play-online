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

_(19 older Agent Trail entries, 2026-12-01 to 2026-12-02, are in [dossier-trail-archive.md](dossier-trail-archive.md); phases they name: 1, 2, 3, 7. Read it for an earlier phase's evidence, verdict or decision.)_

<!-- sha256:551fc117bcc02f887c68a3c9711d5f8580aa709dfd2f7f21ef8fa528a8b93e8b -->
**2026-12-02T22:18:49.660Z** | @dev | _Agent Trail_

Phase 3 closed; next: phase 4. Decisions not on disk: Commit local ee1e5ea na main. Na bancada, o painel voltou a usar o provedor de identidade original e o túnel temporário foi encerrado. Para repetir os passeios, criar uma conta de coadministrador no simulador local e semear a cópia histórica descartável com o cenário removed. OQ6 segue aberta só para a verificação complementar da Locaweb.

<!-- sha256:6f2a9c73c9aeca56e7b9d0dad67aba3e1bea7a15c14e4e7a377db48f75af58ef -->
**2026-12-02T22:21:12.395Z** | @dev | _Agent Trail_

Pré-verificação da fase 4. CAP-vad-tunnel-api e CAP-vad-contract, AC-vad-26 a 31. Caminhos conferidos no cliente do core, rotas da API, serviços de cópias, resolvedor da Bancada e esquemas compartilhados. Verificar com Vitest, clientes SQL por encaminhamento e download pela API servida na bancada. Conferir autoria e SHA-256 do contrato do Desktop preservando a seção 9 local de outra frente. Recusas, rotação, escopo do banco e sigilo passam por testes na fronteira autenticada.

<!-- sha256:734b992233af1fc047fa5c469a0af24a0959ef36d0e464cab9c75589adaf5caa -->
**2026-12-02T22:38:51.095Z** | @dev | _Agent Trail_

Fase 4, AC-vad-26 a 29 e AC-vad-31 implementados no acesso pelo túnel, no resolvedor compartilhado da Bancada, nas cópias assíncronas e nas rotas em fluxo. A bancada servida passou nas 17 verificações do cenário tunnel. Clientes psql e mysql consultaram pelo encaminhamento SSH. Após reiniciar o PostgreSQL descartável e ocupar o antigo IP, o novo pedido retornou o IP atual. A geração antiga foi recusada após a rotação. Foi lida a linha única no arquivo baixado e novamente no SQL da cópia de remoção. Auditoria vinculada ao dono e ao túnel. Busca de senha e linha de teste nos journals do core, proxy e Play API passou. C1, C2 e regras passaram. Para o teste de restauração do arquivo baixado usar pg_restore da versão do servidor. No contrato, o original d6eda7d6 do Desktop teve SHA-256 58879e3b402ecf71643a3f2d4043ecc3d4c92095fc138cfcacb61ebf6476e5b0. O diff do Play Online tem quatro inserções. O arquivo de trabalho do Desktop já tem a seção 9 da outra frente. A paridade AC-vad-30 continua pendente da decisão OQ3. Evidências em D:/WSL/vps-app-databases-evidence/phase4.

<!-- sha256:304773d3ccc2170026dbb16fc06010cf3f17eb83be0b2a85ebdf3386ed63678d -->
**2026-12-02T22:52:04.227Z** | @dev | _Agent Trail_

Verificação final da fase 4 na imagem vad-phase4-final. C1 passou. MariaDB e PostgreSQL migraram e a repetição não encontrou migração pendente. RG-smoke passou com 85 verificações, 17 delas no túnel. Os clientes psql e mysql consultaram pelo SSH, a troca de IP e a rotação de credenciais funcionaram, e os downloads do banco ativo e do app removido preservaram a linha de controle. As auditorias foram atribuídas ao dono e os journals ficaram livres das senhas e do dado de teste. Em C2 passaram 11 testes de shared, 374 do core e 82 do painel. O teste de paridade agora detecta o checkout Desktop irmão automaticamente. Apenas essa asserção de C2 falhou, com hashes distintos. O patch desktop-contract.patch passou em git apply --check no Desktop e preserva a seção 9 em andamento naquela árvore. OQ3 segue reservada ao dono, e AC-vad-30 impede o fechamento e o commit da fase 4. Evidências e patch em D:/WSL/vps-app-databases-evidence/phase4 (harness-runtime.json e harness-contract-parity.json).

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

## Revision Requests

_(vazio — populado a partir da Phase 2)_
