---
slug: loja-e-operacao-no-vps
created_at: 2026-11-03
updated_at: 2026-11-03
source_plans: ["conversational"]
---

# Briefing: a loja do Play chega ao VPS, e o dono opera sem SSH

## Context

**Gatilho.** Em 03/11/2026 o dono contou que usa o Dokploy e pediu uma análise do Play Online à luz dele. No meio da análise, definiu o que pode ser diferente aqui: "ser mais democrático por ter que ser compatível com o aioson-play para apps da loja do play poderem ser instalados e poder ser de forma mais fácil criar os bancos, redis, etc".

**Âncora vigente.** A refundação de 01/09/2026 fixou a Option E: dois canais de entrada, Play desktop como IDE, e gestão "igual aos outros softwares que fazem isso, porém somente para os projetos do Play" (PROM-10 de `play-online-refoundation`). Este briefing trabalha dentro dessa âncora. A PaaS genérica `dokploy-inspired-paas` continua pausada, e seu código Docker segue sem função: `apps/core/src/deploy-queue/queue.ts:103-121` só roda `docker build` e marca o serviço como `running`.

**Leitura sobre o Dokploy.** Ele entra como referência de operação do dia a dia. Como base de código, teria três custos medidos em 03/11/2026: cerca de 60 alertas de segurança desde julho de 2025, muitos de injeção de comando; uma parte em `/proprietary`, que exige acordo comercial para produção; e execução em Docker Swarm e Traefik, enquanto os apps da loja rodam aqui em PM2 e Caddy, sem container. Essa leitura foi apresentada ao dono e não foi contestada; a Pergunta 13 pede a confirmação.

**Fora deste briefing.** O commit do trabalho acumulado já foi feito. A correção de segurança do canal Repositório segue em `security-findings-canal-repositorio.json`, com `@qa` e `@dev`, e este briefing depende dela sem repetir o que ela trata.

## Problem

**JTBD do dono do negócio ou agência:**

> Quando publico um app pelo Play desktop, quero que ele apareça no Online do meu cliente e instale com o banco e o Redis de que precisa, sem ninguém entender de Docker ou proxy, para que entregar um app no VPS seja tão simples quanto publicá-lo na loja.

**JTBD do cliente final que opera o painel:**

> Quando um app meu falha ou preciso atualizá-lo, quero saber disso sem abrir o painel por acaso e ter certeza de que meus dados continuam lá, para não depender de SSH nem de chamar o desenvolvedor.

**O que não funciona hoje, com medição de 03/11/2026:**

1. **A loja quase não chega ao Online pelo manifest.** Dos 35 apps em `C:\dev\playapps`, 34 não declaram `manifest_schema_version` e só `aioson-crm` declara `targets: ["vps"]`. `canInstallOnVps` recusa os demais (`packages/shared/src/manifest/validator.ts:108`). A busca no código do desktop não encontra `manifest_schema_version`, `vps_partial` nem `requires_auth_embedded`. A contagem é da pasta local, não da loja publicada.
2. **A rota nova de publicação fecha mais a porta.** Desde 01/11/2026 o desktop publica pelo "pacote protegido" (`aioson-play` `25340b07`), que substituiu o ZIP. No `aioson-com`, `lib/store-runtime` não usa `vpsEligible`, campo que o Catálogo VPS exige (`lib/subscriber-catalog/vps-catalog.ts:45`). O Play Online não tem nenhuma menção a esse formato em `apps` nem em `packages`.
3. **Atualizar pode apagar dados do app.** A atualização move a pasta do app para um backup, instala do zero e descarta o backup se der certo (`apps/core/src/lifecycle/update.ts:20-23`); o `.env` é o que volta. Não existe forma de declarar uma pasta persistente. 12 dos 35 apps têm uma pasta `data/`, e 5 dos 11 com Prisma usam SQLite. Se esses arquivos ficam na pasta do app em produção é hipótese a testar (Pergunta 7).
4. **O backup depende de alguém lembrar.** Existe dump manual e cópia de segurança antes de remover, ambos locais e por 7 dias (`apps/core/src/dumps/dump-service.ts`). Não há agendamento, destino externo nem restauração pelo painel.
5. **Falha só aparece para quem abre o painel.** A busca por Slack, Discord, Telegram e SMTP não encontra canal de aviso no core nem no painel. A verificação de saúde roda só na instalação, na atualização e no deploy, segundo a auditoria de código de 03/11/2026.
6. **O canal Repositório não acompanha o push.** Não há deploy no push nem rollback manual, e o rollback automático só age em falha.

**Solução de contorno atual:** editar o `manifest.json` à mão e republicar, entrar por SSH para copiar dados, e descobrir falhas abrindo o painel.

**O que só este produto pode resolver.** O Dokploy não tem loja com direito por app, não infere o banco a partir do app e não conhece o Play desktop. A dor acima está na ponte entre esses três repositórios, e por isso uma lista de recursos de PaaS não a resolve.

## Proposed solution

**Princípio.** O app declara o que precisa, e o Play resolve o resto. Quem instala não escolhe motor, porta nem proxy. Essa regra já vale para banco e Redis em `bancos-gerenciados`, e este briefing a estende à publicação e à operação.

**Direção recomendada: opção C de `solution-options.md`, em três etapas.** Nenhuma opção está aprovada aqui; `@product` decide.

1. **A porta e os dados.** Todo app publicado na loja vai para o Online por padrão, depois de uma verificação automática de compatibilidade e com opção de desligar. A atualização preserva os dados do app.
2. **Rede de segurança.** Backup agendado com destino externo e restauração pelo painel, avisos fora do painel e verificação contínua de saúde.
3. **Ritmo de entrega.** Deploy no push e rollback manual no canal Repositório.

**Formas alternativas mantidas à vista:** A, só a porta da loja; B, só operação; D, usar o Dokploy como motor por baixo. A comparação está em `solution-options.md`, e as possibilidades mais fortes estão em `expansion-scout.md`:

- um relatório de compatibilidade que o desktop mostra antes de publicar;
- uma convenção de pasta persistente;
- uma simulação de restauração para provar que o backup funciona;
- um único evento de falha que alimenta tanto o aviso quanto o histórico.

**Promessas da superfície que seguem para o PRD:** toda recusa de instalação diz qual requisito falhou e quem resolve; o painel continua utilizável em pt-BR e en; nenhum aviso ou relatório carrega segredo.

## Themes

### Tema 1: a porta da loja

Decisão do dono: publicar na loja leva o app ao Online por padrão, com verificação de compatibilidade e opção de desligar. Isso muda uma regra escrita no `aioson-com`: "Quem torna um app elegível é o dev que republica declarando `targets`" (`lib/subscriber-catalog/vps-manifest.ts:6-8`). Uma forma de cumprir sem quebrar o contrato é o próprio desktop gravar `targets` marcado por padrão quando a verificação passa, deixando a declaração como está. O tema toca os três repositórios e depende de saber se um pacote protegido roda fora do Play (Pergunta 2).

Duas consequências do padrão ligado precisam de resposta: a licença de um app pago passa a cobrir o VPS (Pergunta 16), e o dev pode desligar o VPS numa versão nova enquanto clientes rodam a anterior (Pergunta 17).

### Tema 2: os dados sobrevivem à atualização

O que precisa valer: atualizar um app não apaga o que ele gravou. Falta decidir como o app declara isso, por convenção de pasta ou por campo no manifest (Pergunta 6). Vale tanto para `data/` quanto para uploads e SQLite.

### Tema 3: backup e restauração

Agendamento, retenção, destino externo e restauração pelo painel. Um backup só tem valor quando já foi restaurado, então a restauração faz parte da entrega. O banco do próprio painel também está sem backup automático, uma decisão pendente desde a auditoria de setembro (R1-B-3).

### Tema 4: avisos e saúde

Deploy, certificado e app em crash precisam avisar fora do painel, e disco e memória do servidor precisam aparecer. O primeiro canal é decisão aberta, porque e-mail esbarra na decisão de não ter SMTP na v1 (Pergunta 10).

### Tema 5: deploy no push e rollback manual

Só no canal Repositório. Depende de a instalação desse canal ir para o pipeline do core (`SF-canal-repositorio-11`), porque hoje o app roda fora do PM2 e o redeploy tende a falhar. Precisa conviver com o gate do canal Projetos, cuja feature `project-deploy-channel` está em `qa_failed`.

### Tema 6: depois

Criar o registro DNS na Cloudflare ao adicionar um domínio é uma chance real de superar o Dokploy, onde o recurso é pago e fica fora do fluxo de domínio. Atualizar o próprio painel sem reinstalar também fica para depois.

### Tema 7: o que não trazer

Docker Swarm, Traefik, terminal web, vários servidores, Compose, templates abertos e API pública. A auditoria de setembro já concluiu que não servem à âncora, e o terminal é justamente uma das superfícies com falha crítica no Dokploy.

## Risks

1. **[Segurança] Abrir a porta antes de isolar os apps amplia o risco.** Apps, core e painel rodam com o mesmo usuário do sistema (`SF-canal-repositorio-10`), então um app pode ler o `.env` raiz. Hoje quase nenhum app chega ao VPS; com a loja por padrão, chegam muitos. É o risco principal, e a Pergunta 1 decide a ordem.
2. **[Valor] App de desktop aparecer no catálogo e quebrar no VPS.** O cliente culpa o Play e o desenvolvedor recebe o chamado, e ainda não está definido quem dá suporte nesse caso. Sem uma verificação confiável, o padrão ligado piora a experiência em vez de democratizá-la.
3. **[Viabilidade] Pacote protegido pode não rodar fora do Play.** Se ele depender do runtime do desktop, a direção recomendada precisa de um formato para VPS, e o custo cresce.
4. **[Viabilidade] Alvo em movimento em três repositórios.** A rota de publicação mudou há dois dias. Um PRD escrito sobre ela pode envelhecer rápido, e o `aioson-com` e o desktop têm donos de fluxo próprios.
5. **[Dados] Restauração que sobrescreve dados bons.** Restaurar por engano é tão destrutivo quanto perder o dado; precisa de confirmação e de uma cópia antes de sobrescrever.
6. **[Segurança] Destino externo de backup é um segredo novo.** Credenciais de S3 ficam no VPS e os dumps contêm dados de clientes. Precisam de cifragem e de um limite claro de acesso.
7. **[Segurança] Aviso pode vazar segredo ou virar SSRF.** Webhook configurável é uma URL que o servidor chama, e a mensagem pode carregar saída de erro de um app.
8. **[Usabilidade] Painel crescer até parecer o Dokploy.** O público é o cliente final. Cada tela nova compete com a simplicidade que motivou o produto.
9. **[Valor] Perseguir paridade por lista.** Risco herdado de `dokploy-inspired-paas` e da refundação: competir com uma ferramenta madura no terreno dela.
10. **Custo de não fazer:** a promessa "instala igual é no Play" continua sendo verdade para um app em 35, e a primeira perda de dados numa atualização recai sobre um cliente real.

## Identified gaps

- **Compatibilidade na publicação.** Atual: o desktop não escreve os campos de VPS e publica por um formato que o Online não conhece. Desejado: publicar já resolve se o app serve ao Online. Delta: verificação, projeção da rota nova no catálogo e suporte ao formato escolhido.
- **Apps já existentes.** Atual: 34 de 35 fora. Desejado: caminho claro para entrarem. Delta: republicação guiada ou inferência (Pergunta 4).
- **Persistência.** Atual: só o `.env` volta depois de atualizar. Desejado: os dados declarados também voltam. Delta: contrato de persistência e mudança em `lifecycle/update.ts`.
- **Backup.** Atual: manual, local, 7 dias, sem restauração pelo painel. Desejado: agendado, externo e restaurável. Delta: política, destino, tela de restauração e prova periódica.
- **Avisos.** Atual: só dentro do painel. Desejado: chegam a quem responde pela falha. Delta: canal, evento e configuração.
- **Saúde contínua.** Atual: checagem só em eventos do ciclo de vida. Desejado: checagem periódica, com disco e memória visíveis. Delta: tarefa no heartbeat existente e leitura do servidor.
- **Isolamento.** Atual: mesmo usuário para tudo. Desejado: um app não alcança o painel nem outro app. Delta: decisão de arquitetura (`@planner`).
- **Autoridade visual.** Resolvida: `.aioson/context/identity.md` e as peles do painel governam as telas. O protótipo das telas novas fica a cargo do `@refiner`.
- **Critério de sucesso.** TBD — not discussed in this session. Candidatos: apps da loja elegíveis ao VPS, tempo do primeiro `publicar` à instalação no VPS, e restauração comprovada.

## Sources

Fontes consultadas em 03/11/2026:

- Conversa direta com o dono nesta sessão.
- Código de `aioson-play-online`, `aioson-com` e `aioson-play`, nos caminhos citados acima, e medição de `C:\dev\playapps`.
- `.aioson/briefings/dokploy-inspired-paas/briefings.md` e `.aioson/briefings/play-online-refoundation/briefings.md`.
- `.aioson/context/prd-bancos-gerenciados.md`, `.aioson/context/qa-report-bancos-gerenciados.md` e `.aioson/context/security-findings-canal-repositorio.json`.

Nenhuma busca nova foi feita para escrever este arquivo; reutilizei a pesquisa do mesmo dia listada abaixo.

### Source Inventory

| SRC | Path | Fingerprint | Purpose | Usage |
|---|---|---|---|---|
| SRC-01 | researchs/dokploy-estado-2026-11/summary.md | sha256:ba1566d1632b2fa9e8ef1964991f03ab03b934e8c08f894306689f18a6f8618c | estado do Dokploy em novembro: licença, segurança, rollback e DNS | consulted |
| SRC-02 | researchs/play-online-gap-audit-2026/summary.md | sha256:1300fc2c3ae6040c14ee3fbd544f17741d642a912042000300df43674bf4fee0 | auditoria de setembro nos três repositórios | consulted |
| SRC-03 | researchs/dokploy/docs/06-analise-video-fonte.md | sha256:ef912d0df795242ff2a1abed7e3643b874895a40bdaab9cdfcb70164325e3279 | fluxo do Dokploy na visão do usuário | consulted |
| SRC-04 | researchs/agency-client-deploy-2026/summary.md | sha256:4a31391dad1b03653c407a0c43200ed9ca693d6f66e9e17e09f82728df0c88e2 | vantagens que Dokploy e Coolify não têm | consulted |

### Source Promise Map

| PROM | Promise | Source | Locator | Intent | State |
|---|---|---|---|---|---|
| PROM-01 | Analisar o Play Online à luz do Dokploy e dizer o que melhorar | conversa direta (dono, 03/11/2026) | mensagem de ativação do /briefing | usar o Dokploy como lente para achar lacunas reais do produto | required |
| PROM-02 | Apps da loja do Play instalam no Online, por compatibilidade com o aioson-play | conversa direta (dono, 03/11/2026) | mensagem sobre ser "mais democrático" | fazer da compatibilidade com o Play o diferencial do produto | required |
| PROM-03 | Criar banco, Redis e afins de forma mais fácil | conversa direta (dono, 03/11/2026) | mensagem sobre ser "mais democrático" | quem instala não lida com infraestrutura; `bancos-gerenciados` já entrega banco e Redis, com QA aprovado e feature ainda não fechada | required |
| PROM-04 | Publicar na loja leva ao Online por padrão, com verificação automática e opção de desligar | conversa direta (dono, 03/11/2026), aceitando a recomendação | resposta "pode aprovar e continuar" | tirar a marcação manual que hoje deixa quase todos os apps de fora | required |
| PROM-05 | Atualizar um app não perde os dados dele | conversa direta (dono, 03/11/2026), aceitando o escopo proposto | item 4 da lista de melhorias | evitar perda de dados no VPS do cliente | required |
| PROM-06 | Backup agendado e externo, com restauração pelo painel | conversa direta (dono, 03/11/2026), aceitando o escopo proposto | item 5 da lista de melhorias | recuperar dados sem SSH | required |
| PROM-07 | Avisar fora do painel quando deploy, certificado ou app falhar, com verificação contínua de saúde | conversa direta (dono, 03/11/2026), aceitando o escopo proposto | item 6 da lista de melhorias | o cliente sabe da falha sem abrir o painel | required |
| PROM-08 | Deploy no push e rollback manual no canal Repositório | conversa direta (dono, 03/11/2026), aceitando o escopo proposto | item 7 da lista de melhorias | ritmo de entrega de quem desenvolve no Play desktop | required |
| PROM-09 | Criar o registro DNS na Cloudflare ao adicionar um domínio | conversa direta (dono, 03/11/2026), proposto como passo posterior | parágrafo final da lista de melhorias | superar um ponto fraco do Dokploy, sem entrar agora | deferred |
| PROM-10 | Não trazer Swarm, Traefik, terminal web, vários servidores nem API pública | conversa direta (dono, 03/11/2026), aceitando a comparação | tabela de comparação | manter o produto dentro da âncora de dois canais | not_applicable |

## Open questions

1. `[decision-required]` **O isolamento entre apps vem antes de abrir a porta da loja?** Com a loja por padrão, código de muitos publicadores passa a rodar com o usuário do painel. Recomendo isolar antes de abrir para terceiros, permitindo abrir já para apps oficiais e do próprio workspace. Dono + `@planner`.
2. `[research-able]` **Um pacote protegido roda num VPS?** O que o torna protegido, se depende do runtime do desktop e o que a rota nova precisaria para chegar ao Catálogo VPS. Ler `lib/store-runtime` no `aioson-com` e `app_package/` no desktop. `@refiner`.
3. `[decision-required]` **Onde a verificação de compatibilidade roda?** No desktop antes de publicar, no `aioson-com` ao receber, no painel ao instalar, ou em mais de um. Recomendo no desktop para dar retorno cedo, com repetição no `aioson-com` como autoridade. `@product`.
4. `[decision-required]` **Os 34 apps atuais entram como?** Republicando com a verificação nova, ou por uma inferência em lote no `aioson-com`. Dono + `@product`.
5. `[testable]` **O que a verificação precisa pegar?** Hipóteses: `src-tauri` (3 apps), ausência de `start` e de `package.json` (12 sem `package.json`) e uso de APIs do desktop. Rodar o rascunho sobre os 35 apps e comparar com uma instalação real no bench.
6. `[decision-required]` **Como o app declara dados persistentes?** Convenção de pasta `data/`, campo no manifest ou os dois. `@product` + `@dev`.
7. `[testable]` **Os apps gravam dentro da própria pasta em produção?** Atualizar um app com `data/` e outro com SQLite no bench e conferir o que sobra.
8. `[decision-required]` **Qual o primeiro destino externo de backup, e o backup é opt-in?** S3 compatível é o padrão do mercado, mas exige credencial do cliente. Dono + `@product`.
9. `[decision-required]` **A restauração cobre só o banco ou também os arquivos do app, e desinstalar apaga os dados persistentes?** Hoje a desinstalação faz uma cópia de segurança do banco; arquivos não têm regra. Depende da resposta à Pergunta 6. `@product`.
10. `[decision-required]` **Qual o primeiro canal de aviso?** E-mail conflita com "sem SMTP na v1"; Telegram e webhook não exigem SMTP, mas pedem configuração. Dono + `@product`.
11. `[decision-required]` **De onde vem o gatilho do deploy no push?** Webhook direto do GitHub no VPS, ou pelo `aioson.com`, como no canal Projetos. `@product` + `@planner`.
12. `[testable]` **Qual o menor VPS que roda o Play Online?** O Dokploy pede 2 GB de RAM e 30 GB de disco; medir o Play com um app e um banco para saber se "democrático" também significa servidor mais barato.
13. `[decision-required]` **O Dokploy fica só como referência?** Essa leitura foi apresentada e não foi contestada. Confirmar no refinamento. Dono.
14. `[decision-required]` **Qual é a meta de sucesso?** Ver os candidatos em `## Identified gaps`. Dono + `@product`.
15. `[research-able]` **Quantos apps publicados na loja já são elegíveis ao VPS, e por que as medições de banco divergem?** A contagem de 35 apps é da pasta local. O PRD de `bancos-gerenciados` registra 7 MySQL e 1 SQLite em 30 apps; a contagem de `prisma/schema.prisma` hoje dá 6 MySQL e 5 SQLite em 35. `@refiner`.
16. `[decision-required]` **A licença de um app pago cobre o VPS?** Hoje o direito é checado por app no download. Com a loja por padrão, um app vendido para o desktop passa a ser instalável no VPS, e o preço dos apps no VPS é uma decisão pendente desde a auditoria de setembro. Dono.
17. `[decision-required]` **O que acontece com quem já instalou quando o dev desliga o VPS numa versão nova?** Recomendo manter a versão instalada funcionando, sem oferecer a atualização, com o motivo visível no painel. `@product`.
18. `[out-of-scope]` **Criar DNS na Cloudflare e atualizar o painel sem reinstalar.** Ficam registrados no Tema 6, para uma fase posterior.

## Additional files

- `solution-options.md`: quatro formas materialmente diferentes, com a comparação e a recomendação.
- `expansion-scout.md`: possibilidades, mapa de objetos operacionais e perguntas para o refinamento.
