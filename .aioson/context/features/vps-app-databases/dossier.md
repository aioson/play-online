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

_(11 older Agent Trail entries, 2026-12-01 to 2026-12-02, are in [dossier-trail-archive.md](dossier-trail-archive.md); phases they name: 1, 3, 7. Read it for an earlier phase's evidence, verdict or decision.)_

<!-- sha256:dab35b457756ce7f4a38302b7c5ac595f6fe07ba319c9f8eb5696289edceed21 -->
**2026-12-02T20:37:41.204Z** | @dev | _Agent Trail_

Phase 1 closed; next: phase 2. Decisions not on disk: Fase 1 concluída no commit e9f03ee. WSL 2 e Docker Desktop compartilham 6 GB de RAM, swap de 4 GB no D:. Rodar builds sequencialmente; bancada Ubuntu atual instalada, com loja-pg pelo Play e db-probe MySQL pelo Catálogo. Para o Catálogo da bancada usar http://aioson-vad-marketplace:8080 com os fixtures deste checkout; o simulador antigo serve ZIP. Próxima fase prepara credenciais e novos bancos.

<!-- sha256:9868d881288a2dbb1128b23e1c38bca31ff514a9a005e6c85e87f124ded9b360 -->
**2026-12-02T20:40:10.373Z** | @dev | _Agent Trail_

Phase 2 preflight: AC-vad-03/07/10/11/13/33, CAP-vad-pg-owner-split/workbench-user/app-credential. Escrita nas três migrações, esquemas, provisionamento Docker, remoção, serviços da Bancada, tRPC, ações, painel, traduções e testes da cápsula. Verificação por Vitest, migrate, owner-split e passeio credential no next start. Conferir isolamento de papéis, recuperação e auditoria sem valores.

<!-- sha256:955baa48ebd2b8d33211aa5f8755620f69c1f0d972e0d9801560af8ea3053a68 -->
**2026-12-02T21:27:33.938Z** | @dev | _Agent Trail_

Fase 2. A regra RULE-vad-02 também se aplica ao editor de variáveis. Dois testes falharam antes da correção em apps.env. A API agora omite o DATABASE_URL de bancos em contêiner, preserva seu valor ao salvar e recusa a escrita se a conexão existente não puder ser lida. Testes de regressão cobrem esses casos e a edição normal de URLs fornecidas pelo usuário. O teste HTTP de revelação confere Cache-Control no-store. C1 e C2 passaram com essas verificações. As duplicações indicadas por rules:check em slug, who, LOOPBACK e sameHost já existiam na base.

<!-- sha256:1ccce3538e26736a074d369cc383b3d98beaf92ffc7c7b95ea884640d165bccc -->
**2026-12-02T21:37:26.561Z** | @dev | _Agent Trail_

Fase 2 verificada na VPS Ubuntu 24.04 com imagens de produção locais. C1, C2, RG-migrate e RG-smoke passaram. A migração 0037 foi aplicada em MariaDB e PostgreSQL novos e a repetição ficou sem pendências. O cenário owner-split passou nas 34 verificações com PostgreSQL e MySQL pelos canais Play e Catálogo, incluindo migração, seed, escrita do app, papéis independentes, sigilo dos registros, leitura após rotação e exclusão da credencial na remoção. Repositório coberto nos testes de integração do ciclo Docker. No painel servido, credential passou 38/38. O autenticador de seis dígitos foi exercitado com código errado e certo, e a conta de simulação foi restaurada. Conferidos 33 eventos com ator e metadados sem credencial, o cabeçalho no-store e a privacidade dos dois relatórios de navegador. Suíte Linux final do core com 2268 testes aprovados e 47 ignorados. A suíte retorna erro por uma exceção no teste de socket de auth-service/restart-trigger, reproduzida isoladamente na base e9f03ee. Evidência bruta em D:/WSL/vps-app-databases-evidence/phase2.

<!-- sha256:741bf2763d505b7449d7c7bac22e5b138a2463cd089bbd0b8445d3d1b099faff -->
**2026-12-02T21:37:57.938Z** | @dev | _Agent Trail_

Phase 2 closed; next: phase 3. Decisions not on disk: Commit local 3cf78fe na main. Na bancada de 6 GB, executar builds sequencialmente. A VPS Ubuntu está com as imagens da fase 2 e os dois apps legados loja-pg e db-probe. O simulador de Catálogo desta árvore usa http://aioson-vad-marketplace:8080. O túnel local temporário em 13003 foi encerrado. Ao conferir a suíte completa em Linux, usar fontes LF. A exceção do teste de restart-trigger também ocorre no commit anterior.

<!-- sha256:b9af936754cd3ac8c935da053c2e846fe35cba18bd92c2bd875df1fe9e893052 -->
**2026-12-02T21:40:39.985Z** | @dev | _Agent Trail_

Phase 3 preflight. AC-vad-03/14/15/16/17/18/33, CAP-vad-copies et CAP-vad-removed-copies. Escopo da cápsula confirmado em operações, dumps, cartão, serviço de remoção, ações e Bancada. Verificar Vitest nos dois pacotes, integridade dos arquivos e permissões pela VPS Ubuntu e pelo painel servido. A medição adicional da Locaweb depende da identificação da VPS de teste.

<!-- sha256:24ccd881805b55df941933bea305bcb8e04a07359a0ed7139804c611a18bcd25 -->
**2026-12-02T22:03:05.463Z** | @dev | _Agent Trail_

Fase 3. A bancada Ubuntu mostrou picos de RSS de 8596 KiB para pg_dump e 9700 KiB para mysqldump em três execuções por motor. A reserva inicial é de 32 MiB, e o espaço é medido no sistema de arquivos do destino real. C1, C2 e as regras passaram. Os arquivos baixados abriram com pg_restore --list e gunzip -t. A trava real de image_cleanup e um tmpfs isolado de 512 KiB provocaram as recusas sem deixar arquivos parciais. Foram baixadas as cópias de remoções pelo Play e pelo Catálogo e uma pasta histórica de oito dias. Os passeios servidos passaram em 21/21 e 26/26, com login real do dono e do coadministrador no simulador da bancada. A medição OQ6 na Locaweb continua pendente de acesso ao alvo de teste.

<!-- sha256:9d3d13c5e26ae3c3c1233173f3782069170cd0f7f243460d729ada2debe082fe -->
**2026-12-02T22:18:12.797Z** | @dev | _Agent Trail_

Fase 3 verificada no fluxo de produção da bancada Ubuntu. O core (container-copies.ts, removed-copies.ts e download-grants.ts) e o painel (ManagedDatabaseCard, AppDatabaseCopies e RemovedCopiesList) entregam AC-vad-03/14/15/16/17/18/33. C1, C2 (301 testes do core e 82 do painel), RG-migrate e RG-smoke passaram. Foram 72 verificações no smoke e 21/21 e 26/26 passos de navegador com dono e coadministrador, nas imagens finais do core e do painel. O arquivo SQLite baixado abriu junto com store.db-wal e manteve o registro do seed. Conferidos Redis RDB, SQL do Catálogo, PostgreSQL com pg_restore e MySQL com gunzip, além de pasta histórica de oito dias. A auditoria registrou 19 downloads e duas exclusões, com ator e origem, e os tokens ficaram fora do journal do core e dos relatórios de navegador. A revisão de regras passou com avisos de tamanho, acoplamento e declarações herdadas, incluindo a configuração de porta já presente no antigo download numérico. Duas séries de três dumps na bancada deram máximos de 8716 KiB (PostgreSQL) e 9700 KiB (MySQL), base do limiar inicial de 32 MiB. A contraprova OQ6 continua pendente na VPS Locaweb de 1 GB por falta de alvo de teste identificado. O PRD declara essa medição não bloqueante. Evidências locais em D:/WSL/vps-app-databases-evidence/phase3.

## Revision Requests

_(vazio — populado a partir da Phase 2)_
