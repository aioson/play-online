# Pedido para o @briefing: bancos dos apps na VPS

Escrito em 01/12/2026 a partir do teste real do Play Desktop na VPS Locaweb. Para usar: abrir um chat
novo neste repositório (C:\dev\aioson-play-online) e colar o bloco abaixo.

````text
/aioson:agent:briefing

Feature: bancos dos apps na VPS — acessar, ver e gerenciar os bancos dos apps publicados, pelo painel
do Play Online, pelo gerenciador de bancos do Play Desktop e por programas de fora (MySQL Workbench,
DBeaver, TablePlus). Responda sempre em português.

## De onde vem
Teste real em 01/12/2026: VPS Locaweb de 1 GB (Ubuntu 24.04), Play Online v0.1.0-rc.3 no motor Docker,
instalado pelo Play Desktop. Um app de teste ("Teste CRUD": Node + Express + React + Prisma/PostgreSQL)
foi publicado pelo canal "Do Play" e abre em https://teste.aioson.com. O app funciona e grava no banco, mas
o dono não tem nenhum jeito de ver esse banco.

## O que o teste mostrou (com evidência)
1. O banco do app é o contêiner `aioson-app-teste-crud-db` (postgres por digest), só na rede privada
   `aioson-app-teste-crud`, sem porta publicada (`docker port` vazio). Criação em
   apps/core/src/docker/app-backing-services.ts (linhas ~9, 111, 141: `--network`, nenhum `-p`).
2. A Bancada do painel (apps/panel/app/(panel)/workbench, apps/core/src/sql-workbench/) foi desenhada para
   abrir cada banco com uma credencial limitada àquele banco (connection-resolver.ts, cabeçalho). Para banco
   em contêiner ela exige uma porta local publicada; sem ela cai em `container_unpublished`
   (connection-resolver.ts ~106-114). Conferir se o catálogo (database-catalog.ts, origens
   play_server | managed_server | container | external) chega a listar os bancos do canal Play.
3. A página "Serviços" (apps/panel/app/(panel)/services/page.tsx) mostra o mundo PM2/systemd numa VPS
   Docker: "Este VPS foi instalado antes dos servidores de banco: rode o install.sh de novo", PostgreSQL
   "não instalado", Auth "Parado / sem domínio" (lê a unit systemd; no Docker o Auth é o contêiner
   `aioson-auth` de apps/core/src/caddy/platform-addresses.ts) — e o PostgreSQL do app não aparece em
   lugar nenhum. O MariaDB listado é o banco da própria plataforma (painel + Auth), sem credencial para o
   dono — isso está certo, mas a tela não explica.
4. O Play Desktop (repo C:\dev\aioson-play) só lista os bancos na tela da VPS ("Bancos e dados",
   AC-vps-48, src/shell/components/vps/vps-data.tsx, lido de `GET /data` pela API do túnel). Ele já tem um
   gerenciador de bancos local completo (src/components/database-manager) e um túnel SSH por chave até a VPS
   (src-tauri/src/vps/tunnel.rs, `ssh -L` para 127.0.0.1:3004 e :3003).
5. Contrato atual entre os dois: .aioson/docs/integrations/play-online-vps-contract.md (cópia nos dois
   repos; schema 1, só mudanças aditivas). Observações registradas no aioson-play: OBS-865cb1 (ideia
   desta feature) e OBS-9b9a78 (Serviços no Docker), em C:\dev\aioson-play\.aioson\context\observations.json.

## O que a pessoa precisa conseguir
- No painel: ver os bancos de cada app (motor, versão, tamanho, app dono), abrir tabelas e registros,
  rodar consultas, fazer e restaurar cópia, e ver a credencial do app quando pedir (com confirmação).
- No Play Desktop: "Abrir no Bancos" (o banco da VPS no gerenciador de bancos do Play, pelo túnel) e
  "Usar em outro programa" (endereço 127.0.0.1:porta, usuário e senha para Workbench/DBeaver, valendo
  enquanto o Play estiver aberto).
- Uma página "Serviços" que diga a verdade numa VPS Docker: o que roda, onde, e o que é da plataforma.

## Regras que não mudam
- Banco nunca aberto na internet: nenhuma porta pública. Acesso só pelo túnel SSH ou por dentro da VPS.
- Credencial limitada ao banco do app; a do administrador e a do banco da plataforma nunca saem.
- Segredo nunca em registro, argumento de processo, URL ou tela sem pedido explícito.
- VPS de 1 GB: nada que fique rodando sem necessidade (no teste a VPS já usava ~640 MB + swap).
- Usuários são leigos: textos em pt-BR e en, linguagem simples, sem sigla inventada; rotas em inglês.
- Contrato com o Play Desktop só aditivo, documentado nos dois repos.
- Commit sempre na main, sem branch.

## Decisões em aberto para o briefing levantar opções
- Como o túnel chega ao banco: (a) publicar cada banco em 127.0.0.1:<porta> na VPS; (b) o `ssh -L` do
  Play apontar direto para o IP do contêiner na rede do app, sem publicar nada; (c) um proxy de banco no
  core. Custo, segurança, memória e o que a Bancada precisa em cada uma.
- Qual credencial: a do próprio app, ou um usuário por banco só para consulta/edição pela Bancada
  (já existe workbench-users.ts / write-grants.ts para o caminho PM2).
- Cópia e restauração: onde ficam, quanto espaço, como o dono baixa.
- A página Serviços: refazer para o motor Docker ou separar por motor.
- O que entra na API do túnel para o Play Desktop (ex.: pedir acesso a um banco → porta local + usuário
  + senha entregue só pelo túnel), com `target_repo` por AC (este repo e C:\dev\aioson-play).
- Protótipo: telas do painel (bancos por app, Serviços no Docker) e, como referência para o próximo
  passo no aioson-play, os botões em "Bancos e dados" da VPS.

## Fora deste briefing
- O primeiro acesso do Auth (tela "Token do instalador" num Auth gerenciado pelo Play) é do projeto
  C:\dev\services\aioson-auth — tratar à parte.
- A implementação no Play Desktop: vira feature própria no aioson-play depois que o contrato estiver
  aprovado aqui.

Entregue: briefing com as opções e a recomendação, mapa do que existe (com arquivo:linha), riscos,
protótipo das telas, e o que muda no contrato. Depois segue o fluxo normal (Refiner → minha aprovação
→ Product).
````
