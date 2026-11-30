---
slug: play-desktop-vps-bridge
created_at: 2026-11-28
recommended: A
---

# Solution options: o motor em Docker do Play Online para a VPS governada pelo Play desktop

> Exploratório. Nenhuma opção está aprovada aqui, e o `@product` escolhe.

O dono fixou o que não varia: tudo em Docker (D1), o Docker como único motor (D2) para os três canais (F10 do round 1), o pacote "Do Play" no mesmo formato do Catálogo com a imagem construída na VPS (F7) e o contrato do SRC-002 com as mudanças do Tema 11 do briefing. Também ficam fora o Dokploy e a PaaS genérica. O que ainda tem mais de uma forma viável é como o core governa os contêineres, que proxy fica na frente e como a imagem de um app do Play nasce. As três opções abaixo diferem nisso, e não na tela, que é do Play desktop.

## Mapa comum dos objetos

Os objetos são os mesmos nas três opções. Muda como cada um é guardado e alterado.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Instalação | conta do aioson.com (`owner_user_id` da marca) | instalar conduzido, retomar etapa, reconectar, atualizar, voltar à versão anterior | tela "VPS" do Play desktop pela API do túnel; versão no painel | sem marca (`health_failed`); outra conta (`installed_for_another_account`); `operation_busy` |
| App | instalação; `project_key` liga ao projeto no Play | publicar (cria ou versiona), iniciar, parar, reiniciar, ver registro, remover com cópia do banco, pôr domínio | Play desktop (`/apps`); painel pelo túnel para o avançado | nenhum app ainda; `app_failed_to_start`; `app_not_found`; `crashed` |
| Operação (publicação ou atualização) | app ou instalação | acompanhar etapas, ver resultado | `GET /operations/{id}` no Play desktop | `package_invalid`; `update_failed_rolled_back` |
| Dado (banco, Redis, SQLite, pasta) | app | criar na publicação pela detecção, listar, copiar antes de remover | `GET /data`; painel | nenhum dado declarado; detecção sem resposta |
| Domínio | app | pôr endereço, tirar certificado, sondar DNS | `PUT /apps/{id}/domain`; painel | `certificate_missing`; DNS apontando para outro IP |
| Painel na internet | instalação | abrir com host, fechar | `POST`/`DELETE /panel/internet` | sem certificado para o host |
| Credencial do Play | instalação | criar na instalação, trocar no "Reconectar" | só pelo Play desktop | `credential_invalid` |
| Imagem | app ou instalação | construir, manter as recentes, limpar as antigas | automático, com o uso do disco no `GET /status` | disco cheio (`disk_low`) |

Criar e editar um app fora do canal "Do Play" continua pelos canais Catálogo e Repositório do painel, e esses apps também rodam em contêiner (F10). O Play desktop vê esses apps em `GET /apps` com `project_key: null`.

## Option A: o core governa o Docker Engine diretamente

- **Shape:** o core fala com o Docker Engine pelo socket e cria, para cada app, um contêiner do app, um contêiner por banco e um de Redis quando o app pede. Cada app ganha uma rede própria, e os dados ficam em volumes nomeados. O Caddy roda num contêiner e mantém a API de admin que a fase `caddy-proxy` já usa. Painel, core e Caddy vêm de imagens prontas. O banco do próprio painel também vira contêiner com volume. O estado fica no banco do painel (Prisma), que é a fonte de verdade.
- **Operational surface:** a mesma do mapa comum. O core aplica limites de memória, política de reinício e rotação de registro em cada contêiner.
- **Capability candidates and conditional lenses:** orquestrador no core; rede por app; volumes declarados pelo manifesto; limpeza de imagens que nunca toca volumes; troca de versão com conferência de saúde; atualização do Play Online por troca de imagem com cópia do banco do painel antes.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| App | instalação | como no mapa comum, com contêiner e rede criados pelo core | Play desktop e painel | contêiner some fora do core: o core reconcilia pelo estado no banco |
| Dado | app | volume criado e listado pelo core | `GET /data` | volume órfão depois de remoção |

- **Leverage (corrigido no round 1, F2):** aproveita de verdade só `apps/core/src/database-services/provisioner.ts` (contêiner e volume com rollback, correção H-01), `apps/core/src/docker/runtime-checks.ts` e a integração com a API de admin do Caddy. O resto do código congelado é esqueleto. `docker/containers.ts` e `docker/image-prune.ts` têm 4 linhas, só interfaces, e `docker/volumes.ts` confere uma pasta local. Os builders não geram Dockerfile nem chamam o Nixpacks. `docker/client.ts` chama a CLI `docker` por `execFile`, e não o socket do Engine. O orquestrador precisa ser escrito.
- **Value / Risk / Effort / Completeness:**
  - valor alto, porque cobre o contrato sem peça nova de fora;
  - risco médio, porque o core com o socket do Docker equivale a root e exige montar chamadas sem texto de shell. O cliente atual chama a CLI, o mesmo risco apontado na B. A mitigação candidata é um broker root estreito por socket Unix, no padrão de `scripts/app-runtime/broker.cjs`;
  - esforço alto, porque quase todo o orquestrador precisa ser escrito;
  - completude alta para uma VPS única.

## Option B: um projeto Compose gerado por app

- **Shape:** o core grava um `docker-compose.yml` por app, com o app, os bancos, o Redis e os volumes, e roda `docker compose up -d` ou `down`. O proxy é o Caddy num contêiner, e as imagens prontas são as mesmas da opção A.
- **Operational surface:** a mesma do mapa comum. Uma pessoa técnica consegue ler e subir cada app pelo arquivo, sem o painel.
- **Capability candidates and conditional lenses:** gerador de Compose; leitura do estado pelo `docker compose ps`; atualização pelo próprio Compose.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| App | instalação | arquivo Compose gerado e aplicado | Play desktop, painel e o arquivo no disco | arquivo editado à mão diverge do banco do painel |
| Dado | app | volume declarado no arquivo | `GET /data` | `down -v` apaga volumes |

- **Value / Risk / Effort / Completeness:**
  - valor médio, porque fica legível para quem conhece Docker, mas o público final é leigo;
  - risco médio a alto, por duas fontes de verdade (arquivo e banco). Chamar a CLI com argumentos montados a partir do pacote pesa aqui tanto quanto na A enquanto o cliente for o atual;
  - esforço médio a alto, porque o gerador de Compose também precisa ser escrito, mas o Compose faz rede, volumes e reinício;
  - completude alta.

## Option C: Swarm e Traefik, como o Dokploy

- **Shape:** a VPS vira um nó único de Docker Swarm, e cada app, banco e Redis vira um serviço. O Traefik substitui o Caddy, roteia por rótulos nos serviços e tira os certificados.
- **Operational surface:** a mesma do mapa comum. A troca de versão vem pronta do Swarm.
- **Capability candidates and conditional lenses:** troca de versão gradual nativa; roteamento por rótulo; caminho aberto para vários servidores, que está fora deste escopo.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| App | instalação | serviço Swarm com rótulos do Traefik | Play desktop e painel | serviço preso em `pending` por falta de memória |
| Domínio | app | rótulo do Traefik | painel | rótulo errado deixa o site sem rota e sem erro claro |

- **Value / Risk / Effort / Completeness:**
  - valor médio, porque o padrão é provado no Dokploy, mas os recursos de cluster não servem a uma VPS única;
  - risco alto, porque abandona a integração com o Caddy (a decisão fixada "Caddy admin API > Caddyfile fragments" perde o objeto) e adiciona o peso do Swarm numa VPS de 2 GB. A auditoria de setembro e o `loja-e-operacao-no-vps` (Tema 7) já tiraram Swarm e Traefik do produto;
  - esforço alto;
  - completude alta, com sobra.

## Estratégia da imagem do app

Escolha separada, que vale para qualquer opção acima.

| Estratégia | Como funciona | A favor | Contra |
|---|---|---|---|
| I1: Dockerfile gerado pelo manifesto | O core escreve o Dockerfile a partir do que o manifesto e o projeto já dizem: runtime Node, gerenciador pelo lockfile (npm, pnpm ou yarn), comandos de build e start, pasta de dados | Previsível. Sem binário de terceiros. Os apps do Catálogo e do "Do Play" têm manifesto | Cada runtime novo precisa de modelo novo. O gerador precisa ser escrito: `apps/core/src/builders/dockerfile.ts` só roda `docker build` sobre um Dockerfile pronto. Precisa cobrir apps do Repositório, que vêm do git (F10) |
| I2: Railpack | O detector lê o projeto e gera a imagem | Cobre mais casos sem modelo | Binário de terceiros com BuildKit; menos controle sobre o que entra na imagem; o Railpack é o sucessor do Nixpacks (`researchs/dokploy/docs/01-dokploy-complete-analysis.md:127`) e ainda muda de versão |
| I3: Nixpacks | Igual à I2, com o detector antigo | Nenhum: `apps/core/src/builders/nixpacks.ts` nunca chama o Nixpacks | O sucessor já é o Railpack, e o investimento envelhece |

Onde a imagem é construída foi decidido no round 1 (F7): o pacote "Do Play" tem o formato do Catálogo, código com lockfile e manifesto, e a VPS constrói a imagem num contêiner de build. A construção pesa na memória, e a medição da Pergunta 8 diz se cabe numa VPS de 2 GB.

## Comparison

| Option | Value | Risk | Effort | Completeness | Recommended |
|---|---|---|---|---|---|
| A: core governa o Docker Engine | alto | médio | alto | alta | sim |
| B: Compose por app | médio | médio a alto | médio a alto | alta | não |
| C: Swarm e Traefik | médio | alto | alto | alta, com sobra | não |

## Recommendation

**Opção A com a estratégia I1, entregue em fatia vertical, com esforço alto.** Depois da correção do round 1 (F2), a A não ganha por código pronto: quase todo o orquestrador precisa ser escrito nas duas opções. Ela continua à frente da B por três motivos:

- deixa o banco do painel como única fonte de verdade, sem arquivo Compose que diverge;
- mantém o Caddy e a API de admin já integrados;
- aproveita o provisionador de bancos com rollback.

A I1 evita trazer um detector de terceiros para dentro do servidor, mas o gerador precisa cobrir também os apps do Repositório.

A primeira fatia leva um app Node com PostgreSQL do "Conectar" ao site no ar. Ela mede cedo a memória de uma VPS de entrada (Pergunta 8), que é o risco que mais muda o desenho. O socket do Docker no core é o risco que a opção A carrega. A mitigação cabe ao `@planner`: chamadas ao Docker por API e argumentos estruturados, nunca texto de shell montado a partir do pacote, e nenhum contêiner de app com acesso ao socket.
