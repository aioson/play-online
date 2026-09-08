---
slug: play-online-cloud
created_at: "2026-09-07"
updated_at: "2026-09-07"
prototype: not_applicable
source_plans: ["conversational"]
---

# Briefing — Play Online Cloud: edição hospedada oficial, por instância, sobre o painel livre

## Context

O ecossistema AIOSON tem hoje três peças com papéis fixados em decisões anteriores:

1. **Play desktop** é a IDE. Quem desenvolve apps assina o Play (planos PRO e BUSINESS; o tier Free existe como base interna limitada, sem card público de preços — memória `manter-o-tier-free-limitado`). Apps PAID só rodam com licença validada online contra o aioson.com (`platform-architecture.md` §4, gate `LICENSE_DENIED`).
2. **Play Online** é o painel livre, AGPL-3.0-only, que o cliente instala no próprio VPS. O README declara o modelo: "o painel é livre e self-hosted: o cliente paga só o VPS". A refundação de 01/set/2026 fixou a identidade em dois canais (Catálogo por build publicado e Repositório por Git), painel single-owner, e deixou a pergunta aberta 9 como fora de escopo: "Multi-tenancy, billing, cloud hosted. Herdado como fora de escopo até existir decisão de negócio".
3. **aioson.com** é identidade, marketplace e billing. Apps públicos FREE e PAID são publicados por contas com role admin e aparecem no marketplace do Play (memória `publicar-apps-publicos-free-paid-entram`); a loja FREE/PAID/PRIVATE é independente dos planos PRO/BUSINESS, que governam o catálogo de Projetos com fonte editável (memória `manter-marketplace-tradicional`). O catálogo VPS do Play Online é servido sob a identidade do dono e filtrado pelo plano dele desde 02/set/2026 (`play-online-vps-catalog.md`, RULE-refound-07).

**Trigger.** Em 07/set/2026 o dono trouxe a decisão de negócio que a pergunta 9 esperava. Nas palavras dele, a ideia "é desde o início, só não sabia como poderia criar": o dono cria os apps oficiais, alguns free e outros pagos; quem instala o Play pode usar esses apps e quem consome não precisa assinar o Play, só os apps. Alguns apps são feitos para rodar online, e daí nasce a necessidade de uma **edição hospedada oficial** do Play Online: o cliente cria a conta "no play online oficial meu", ganha um Play dentro da estrutura da AIOSON, vê "os apps no painel igual como é hoje", instala apps como serviços assinados, aponta o domínio e roda como site ou serviço "como é no play hoje". O Play Online hospedado é gratuito; o cliente paga só pelos apps instalados. Na primeira formulação, essa parte "é uma decisão de negócio pago e somente do aioson, não poderia estar na versão free que todos os outros usuários poderiam usar e instalar em seus VPS" — premissa revista no refinamento round 1, abaixo. A pergunta central do dono: como fazer toda implementação e melhoria refletir nas duas edições sem desenvolver em uma e repassar na outra.

**Decisões do dono na sessão de briefing (07/set/2026), confirmadas por seleção explícita:** (1) slug `play-online-cloud`; (2) hipótese principal de isolamento é **instância por cliente com o painel intocado**; (3) o código exclusivo da edição hospedada vive em repositório privado que consome a release do painel livre — **superada no refinamento round 1** (ver abaixo); (4) o cliente hospedado acessa o catálogo e paga **por app instalado, sem exigir plano do Play**, e o mesmo gate por app vale para a edição livre.

**Refinamento round 1 (07/set/2026) — nova premissa do dono.** Ao ativar o Refiner, o dono reconsiderou a exclusividade: "o cliente pode fazer a mesma coisa, quem instalar o VPS no painel poderia lançar esse serviço; acho que não é realmente o problema, pode tudo ficar aqui mesmo e continuar free o painel, pois o valor vai estar nos apps". A evidência sustenta a leitura: LICENSE é AGPL-3.0-only e a cláusula 13 só obriga quem modificar o painel a publicar as modificações; não impede ninguém de operá-lo como serviço. Exclusividade por código fechado protegia a operação, não o valor. No review round 1 o dono aceitou os nove findings com as opções recomendadas:

- **F1** — o modo hospedagem é **público, neste repositório**, e o painel segue gratuito. Substitui a decisão 3 e rebaixa as promessas PROM-04 e PROM-11 para `not_applicable`, com aprovação explícita do dono.
- **F2** — o direito por app é imposto **fora do painel**: gate no download e na atualização de build PAID pelo aioson.com, mais revalidação em execução pelo build oficial do app. Fato novo verificado no round: `apps/core/src/install-wizard/marketplace-client.ts` baixa builds sem cabeçalho Authorization, só com checksum, e o aioson.com entrega qualquer build publicado a quem pedir.
- **F3** — a edição oficial v1 oferece só o canal Catálogo, com Git desligado por configuração.
- **F4** — apps FREE hospedados são gratuitos com quota e adormecimento por ociosidade.
- **F5** — o gate por app substitui o gate por plano do catálogo VPS nas duas edições.
- **F6** — o operador terceiro (agência ou empresa de hospedagem) entra como persona.
- **F7** — portabilidade hospedado ↔ VPS próprio vira compromisso de produto entregue em fatia posterior.
- **F8** — temas e riscos que assumiam repositório privado foram reescritos.
- **F9** — `prototype: not_applicable` confirmado pelo Refiner.

**O que a base já oferece para essa direção (verificado no repositório):**

- A identidade do painel já é a conta aioson.com. O login troca credenciais por Bearer em `/api/app-auth/token`, e cada instalação é registrada em `/api/aioson-play/installations` com um `aioson_play_id` (`apps/panel/lib/aioson-com-client.ts`). O vínculo instalação ↔ workspace e a leitura de papel por membro já existem (`apps/panel/lib/workspace-role.ts`, feature `project-deploy-channel`).
- A decisão ADR-05 fixa "uma instalação = um `aioson_play_id`" e a ADR-10 guardou `aioson_play_id` no `AppBinding` "forward-compat pra cloud multi-tenant" (`platform-architecture.md` §5). As duas juntas apontam para várias instalações isoladas, não para uma instalação com coluna de tenant.
- O painel inteiro já roda em container: `docker/dev-vps` sobe painel, Caddy, banco e marketplace simulado, e a simulação `simulacao-vps-flow-deck` chegou ao login do Auth em `auth.127-0-0-1.sslip.io` (briefing `auth-servico-embarcado`).
- A pesquisa `researchs/agency-client-deploy-2026` já mapeou o padrão plano de controle → plano de dados do Dokploy Cloud, em que o serviço central provisiona e opera servidores remotos rodando o produto sem modificação.
- A Federação do desktop já pratica gate comercial no aioson.com: parear um satélite exige plano pago do dono do workspace, com resposta 402 `subscription_required` (`federation-model.md`).

**Fatos verificados × inferências.** Os itens acima e o download anônimo de builds são fatos lidos no repositório. Três afirmações deste briefing seguem como inferências: (i) a leitura jurídica da AGPL, agora relevante só para a política de marca "AIOSON Play" entre operadores terceiros (Open question 4); (ii) a estimativa de densidade "poucas dezenas de tenants por host" — nunca medida (Open question 12); (iii) a suposição de que o billing por app do aioson.com pode ser estendido a assinatura recorrente e a um gate no download — não inspecionada no `aioson-com` (Open questions 8 e 17).

## Problem

**JTBD do dono do produto:**

> Quando decido oferecer o Play Online como serviço hospedado por mim, cobrando por app instalado, quero que a edição hospedada seja o mesmo painel livre operado de outra forma, com o valor imposto nos apps e não no painel, para que cada melhoria valha para as duas edições sem desenvolver duas vezes e sem depender de código fechado.

**JTBD do cliente consumidor (novo público):**

> Quando quero usar um app AIOSON como site ou serviço no meu domínio, sem contratar nem administrar um VPS, quero criar uma conta, instalar o app e apontar o domínio, pagando só pelo app, para que o app esteja no ar em minutos e a operação fique com quem hospeda.

**JTBD do operador terceiro (agência ou empresa de hospedagem — persona adicionada no round 1, F6):**

> Quando tenho vários clientes pequenos que não querem operar um VPS, quero rodar o modo hospedagem do Play Online na minha própria infraestrutura e provisionar um Play para cada cliente, para que eu venda operação e suporte enquanto os clientes pagam os apps à AIOSON.

**O que não funciona hoje (concreto, verificado):**

- **Não existe caminho sem VPS.** O único fluxo é `curl … | sh` no servidor do cliente. Quem só consome apps e não quer operar servidor está fora do produto.
- **Não existe direito por app no Play Online, e o build é entregue a qualquer um.** A busca por `license` no core e no shared não encontra nenhuma verificação; o desktop nega app PAID sem licença, o painel online não. Pior: `apps/core/src/install-wizard/marketplace-client.ts` baixa o build em `/api/marketplace/apps/{slug}/versions/{version}/download` sem cabeçalho Authorization, e a única verificação é o checksum `x-checksum-sha256`. O aioson.com entrega qualquer build publicado a quem pedir. O catálogo VPS é filtrado pelo **plano** do dono (decisão de 02/set/2026), o que contradiz "quem consome não precisa assinar o Play, só os apps". A cobrança por app instalado precisa de um gate por app imposto no aioson.com e no próprio app, e ele falta nas duas edições.
- **Não existe modo hospedagem.** Nada provisiona instâncias, roteia domínios numa borda comum, aplica quotas ou adormece instâncias ociosas; cada Play é um VPS instalado à mão.
- **A instalação exige interação.** O `scripts/install.sh` aceita apenas `--domain` por flag; o primeiro acesso e o vínculo do dono acontecem no navegador. Provisionar instâncias em escala é impossível sem um caminho headless.
- **O painel é single-owner por construção.** `Installation` e `PortalConfig` são registros singleton com id fixo em 1; `OwnerSession` guarda o Bearer de um dono. Isso é correto para a edição livre e é exatamente o que torna "instância por cliente" a forma natural da edição hospedada.
- **O onboarding de domínio assume o IP do VPS.** A capacidade `CAP-refound-dns-onboarding` mostra o IP público do servidor. Numa instância hospedada o destino do DNS é a borda do operador, não a máquina.
- **A release não é um artefato.** Instalar e sincronizar é clonar o repositório e buildar no destino (`install.sh`, `vps-sync`, gotcha do `tsbuildinfo`). Operar dezenas de instâncias exige uma release versionada e reproduzível.

**Quem sente a dor:** o dono do produto (duplicação de desenvolvimento e valor dos apps dependente de um painel que qualquer um pode modificar), o cliente consumidor sem VPS (excluído), e o operador terceiro ou agência que hoje precisa entregar um VPS para cada cliente pequeno.

## Proposed solution

**Princípio (revisto no round 1, F1 e F2):** o painel livre é o produto; o modo hospedagem é um componente público do mesmo repositório; o valor dos apps é imposto no aioson.com e no próprio app, nunca no painel. Nada fica em código fechado. O que distingue a edição oficial da AIOSON de qualquer operador terceiro é a operação e a marca, não o código.

**Três lugares, um repositório:**

1. **O painel (`apps/core`, `apps/panel`, `apps/portal`) — single-tenant, como hoje.** Continua sendo o produto completo instalado em qualquer VPS. Ganha apenas capacidades que servem a quem hospeda sozinho: (a) **direito por app**: o painel envia o Bearer do dono ao baixar e atualizar builds, trata a recusa do aioson.com como estado visível ("assine para instalar", "assinatura vencida") e nunca decide localmente; (b) **primeiro acesso headless**: um token de provisionamento entregue por variável de ambiente ou flag do instalador cria a instalação já vinculada ao dono e ao workspace, sem navegador; (c) **saúde e versão consultáveis de fora** por endpoint autenticado; (d) **dica de instância gerida**: quando um endereço de borda é informado por configuração, o guia de domínio mostra esse destino em vez do IP da máquina; (e) **release como artefato**: tag versionada e imagem OCI construída a partir do repositório, consumida pelo instalador e pelo modo hospedagem; (f) **canais habilitáveis por configuração**: o canal Repositório pode ser desligado por configuração da instalação, e o estado vazio do painel mostra só os CTAs dos canais ativos.
2. **O modo hospedagem — componente novo do monorepo, público, AGPL.** Nome e fronteira interna ficam com o @architect. Faz o que um plano de controle faz: diretório de tenants (conta aioson.com → instância), provisionamento de uma instância isolada por cliente rodando a mesma release, injeção de configuração e do token de provisionamento, roteador de borda com TLS para `cliente.play.aioson.com` e domínios próprios, ciclo de vida (atualizar, suspender por inadimplência, fazer backup, remover), quotas e adormecimento por ociosidade para apps FREE (F4). Pode ser operado pela AIOSON, que é a edição oficial, ou por qualquer operador terceiro com a própria conta aioson.com (F6). Nunca modifica o painel; fala com ele pelos mesmos contratos que um operador humano usa: instalador, endpoint de saúde e release. As instâncias não dependem dele em tempo de execução: com ele fora do ar, painéis e apps continuam servindo, como no modelo plano de controle → plano de dados da pesquisa cacheada.
3. **aioson.com — identidade, catálogo, billing e o gate real (F2, F5).** (i) Download e atualização de build PAID exigem o Bearer do dono e assinatura ativa do app; sem ela o aioson.com recusa e o painel mostra o estado. (ii) O build oficial do app revalida a assinatura em execução contra o aioson.com com token assinado e janela offline, como as 72 horas do desktop, e para de servir quando a assinatura vence — vale mesmo num painel modificado. (iii) O catálogo VPS passa a ser visível para conta gratuita; app FREE instala, app PAID exige assinatura do próprio app, no modelo app-serviço; a regra por plano de 02/set/2026 é substituída nas duas edições. (iv) "Criar meu Play" na conta do cliente aciona o modo hospedagem operado pela AIOSON.

**Fluxo do cliente hospedado:** cria conta no aioson.com → "Criar meu Play" → o modo hospedagem provisiona a instância e a registra como instalação do cliente → o cliente entra no painel com o mesmo login → vê o Catálogo igual ao de hoje → instala app FREE ou assina e instala app PAID → aponta o domínio seguindo o guia, que mostra o destino da borda → app no ar com HTTPS.

**Como toda melhoria reflete nas duas edições:** um repositório, uma release. O painel single-tenant nunca depende do modo hospedagem, e o modo hospedagem consome a release do painel como qualquer operador. A disciplina de fronteira passa a ser interna ao monorepo: uma capacidade só entra no painel se servir a quem hospeda sozinho; o que só serve a operadores vive no componente de hospedagem. Quem hospeda sozinho roda o instalador ou o atualizador; o modo hospedagem atualiza as instâncias em ondas, com canário. Nenhum código é portado.

**Edição oficial v1 (decidido no round 1, F3):** a operação da AIOSON provisiona instâncias só com o canal Catálogo, com o canal Repositório desligado por configuração; operadores terceiros decidem por conta própria e assumem o risco de executar código dos próprios clientes.

**Menor fatia coerente.** No painel: direito por app com Bearer no download e estados de recusa, mais primeiro acesso headless, provados na simulação `docker/dev-vps` (Open question 5). No aioson.com: gate de download, assinatura de app e "Criar meu Play", sobre o billing por app já existente para o desktop se o passe de evidência confirmar que ele se estende (Open questions 8 e 17). No modo hospedagem: um container por tenant num único host, com borda TLS e `cliente.play.aioson.com`, sem domínio próprio e sem ondas de atualização. A revalidação em execução pelo app entra na fatia seguinte, junto com o contrato no SDK ou nas envs canônicas (Open question 18). Domínio próprio, inadimplência, backups, múltiplos hosts e canal Git na edição oficial vêm depois.

**Portabilidade hospedado ↔ VPS próprio (decidido no round 1, F7):** compromisso de produto entregue em fatia posterior; o modelo de dados e o layout de arquivos permanecem exportáveis desde a primeira fatia.

**Alternativas exploradas** em `solution-options.md`: Opção A (instância por cliente com plano de controle, agora aberto e neste repositório — escolhida pelo dono no briefing e confirmada no round 1), Opção B (pacotes core publicados com overlay privado), Opção C (pasta paga no repositório público com gate de licença) e Opção D (multi-tenant compartilhado com coluna de tenant, descartada). As Opções B e C perdem o motivo de existir sem código fechado e ficam registradas apenas como história.

**Protótipo: not_applicable — confirmado pelo @refiner no round 1 (F9).** As superfícies deste repositório são mudanças de estado em telas existentes do painel v1 (estado do catálogo sem direito, destino da borda no guia de domínio, desligamento de canal em configurações); "Criar meu Play" e a assinatura de app vivem no aioson.com. Cada PRD de camada faz seu passe visual próprio sobre o painel v1 em produção.

## Themes

### Theme 1 — Fronteira interna: painel single-tenant × modo hospedagem

Com tudo público (F1), a fronteira deixa de ser "repositório público × privado" e passa a ser interna ao monorepo: o painel single-tenant nunca depende do modo hospedagem, e o modo hospedagem consome a release do painel como qualquer operador. Candidatos a entrar no painel: direito por app, primeiro acesso headless, saúde e versão, dica de borda, release como artefato, canais habilitáveis. Candidatos a viver no componente de hospedagem: tenants, provisionamento, borda, quotas, adormecimento, suspensão, ondas de atualização. O @architect decide onde o componente vive, como é implantado e como o teste "serve a quem hospeda sozinho?" é aplicado em review.

### Theme 2 — Direito por app imposto no aioson.com e no app

Substituir o gate por plano do catálogo VPS por um gate por app com três camadas (F2, F5): o aioson.com recusa download e atualização de build PAID sem assinatura ativa do app; o build oficial revalida a assinatura em execução com token assinado e janela offline; o painel só consulta e mostra estado. Os cinco estados observáveis do catálogo (AC-refound-09) ganham um sexto: app visível, mas sem direito, com saída para assinar. O que precisa nascer: o contrato do gate no `aioson-com`, o Bearer no download do `marketplace-client.ts`, e o contrato de revalidação no SDK ou nas envs canônicas do app.

### Theme 3 — Provisionamento headless, ciclo de vida e portabilidade

Token de provisionamento de uso único, instalação sem navegador, vínculo automático ao dono e ao workspace, e as operações que o modo hospedagem executa de fora: atualizar para uma release, suspender, retomar, adormecer, fazer backup, remover. O mesmo caminho serve agências que montam VPS para clientes. A portabilidade nos dois sentidos, exportar uma instância hospedada para um VPS próprio e trazer um VPS próprio para a hospedagem, é compromisso de produto entregue em fatia posterior (F7); o modelo de dados e o layout de arquivos ficam exportáveis desde já.

### Theme 4 — Borda, domínios próprios e TLS no modo hospedagem

Como um domínio do cliente chega à instância dele: roteador de borda com TLS, `cliente.play.aioson.com` como endereço padrão da edição oficial (operadores terceiros usam o próprio domínio base), domínio próprio por CNAME, e a coexistência com o Caddy interno de cada instância, que continua emitindo certificados para os apps.

### Theme 5 — Conta, "Criar meu Play" e a relação com o desktop e o VPS

Uma conta aioson.com pode ter Play desktop, Play Online em VPS próprio, Play hospedado pela AIOSON e Play hospedado por um operador terceiro. Nomes, listagem de instalações e o que aparece no dashboard do aioson.com precisam deixar claro qual é qual e quem opera cada um.

### Theme 6 — Billing por app-serviço, apps FREE e inadimplência

Assinatura por app instalado, mensal, no aioson.com. Apps FREE hospedados na edição oficial são gratuitos com quota por conta e adormecimento por ociosidade (F4); a política de quota é da operação, não do código, e o modo hospedagem só a executa. O que acontece com o app e o domínio quando a assinatura vence: período de carência, somente-leitura, suspensão, remoção (Open question 13). Com a revalidação em execução, o app para de servir ao fim da carência mesmo fora da edição oficial.

### Theme 7 — Marca e operadores terceiros

Com tudo sob AGPL, a licença deixa de ser condição do modelo: qualquer operador pode hospedar o painel, e a cláusula 13 só exige publicar modificações. O que resta decidir é a política de marca "AIOSON Play" para operadores terceiros (o que podem chamar de "Play", o que só a edição oficial pode) e se o aioson.com reconhece operadores terceiros de forma distinta da operação da AIOSON. Acordo de cessão para contribuições externas deixa de ser pré-requisito comercial e vira decisão de governança comum a qualquer projeto aberto.

### Theme 8 — Uma release, duas formas de operar

Pipeline de release do repositório: tag, imagem OCI, changelog e matriz de compatibilidade com o manifest. O instalador e o `vps-sync` passam a consumir a release em vez de clonar e buildar no destino, o que também fecha os gotchas de `tsbuildinfo` e de `.next/static`. O modo hospedagem consome a mesma release.

### Theme 9 — Públicos da edição hospedada

Três públicos: o consumidor de apps oficiais (edição oficial da AIOSON), o operador terceiro que roda o modo hospedagem para os próprios clientes (F6), e o dono do negócio/agência que quer publicar nos Plays hospedados dos seus clientes pelo fluxo agência→cliente da refundação (`CAP-refound-agency-publish`, deferido; Open question 9). O modo hospedagem é desenhado como produto para operadores, não só para a AIOSON.

## Risks

1. **[Value/Cost] Apps FREE hospedados custam à AIOSON.** Se o painel é grátis e o app é grátis, a instância consome CPU, memória e disco sem receita. Política decidida no round 1 (F4): quota por conta e adormecimento por ociosidade. O risco residual é calibrar a quota e o tempo de ociosidade sem medir a densidade (Open question 12).
2. **[Feasibility/Cost] Densidade de instância por cliente.** Cada instância carrega painel Next.js, core Node, Caddy, PM2 e banco. Com o limite padrão de 512MB por app, um host de porte médio comporta poucas dezenas de tenants. A escolha entre container, microVM e VPS por API de provedor muda o custo por cliente em ordem de grandeza.
3. **[Safety] Código arbitrário na infraestrutura do operador.** O canal Repositório executa build e runtime do código do cliente. Na edição oficial v1 o canal fica desligado por configuração (F3), o que remove o risco da AIOSON; operadores terceiros que o liguem assumem a execução de código dos próprios clientes. A capacidade (f) precisa impedir que um tenant religue o canal por conta própria.
4. **[Feasibility] Fuga de tenant e roteamento de borda.** A borda concentra TLS e roteamento de todos os clientes; um erro de roteamento entrega o painel de um cliente a outro. O painel v1 confia no host exato para cookies (decisão 13), o que ajuda, mas a borda passa a ser superfície crítica nova.
5. **[Viability] Crescimento de escopo do repositório público.** Com o modo hospedagem dentro do monorepo, o repositório passa a carregar dois produtos. Sem a fronteira interna do Theme 1, o painel single-tenant acumula dependências do modo hospedagem e a regra "projeto pequeno, solução pequena" se perde. Mitigação: componente com unidade de deploy própria e teste "serve a quem hospeda sozinho?" aplicado em review.
6. **[Viability] Marca e operadores terceiros.** Qualquer operador pode hospedar o painel legalmente. Sem política de marca, "AIOSON Play" vira nome de qualquer serviço de terceiro, e o cliente não distingue a edição oficial. Acordo de cessão para contribuições deixa de ser risco comercial e vira governança.
7. **[Usability] Vários "Plays" na mesma conta.** Desktop, VPS próprio, hospedado pela AIOSON e hospedado por terceiro aparecem como instalações do mesmo usuário. Sem nomes e agrupamento claros no aioson.com e no painel, o cliente não sabe onde está instalando.
8. **[Operational] Atualização em ondas e suporte.** Dezenas de instâncias com banco próprio e migrações significam janelas de atualização, rollback por instância e suporte concentrado no operador. Hoje não há release versionada nem atualizador de painel.
9. **[Business] Mudança do gate do catálogo afeta clientes de VPS existentes.** A substituição decidida no round 1 (F5) muda a regra de 02/set/2026 (catálogo por plano) para todos. Precisa de delta no `aioson-com` e comunicação a quem já usa o catálogo por plano.
10. **[Dependency] Dependência do aioson.com em tempo de execução.** O gate por app adiciona consultas remotas no download e, com a revalidação, no runtime do app. O painel já modela indisponibilidade do aioson.com nos estados do catálogo; o gate de download herda essa política, e a revalidação precisa de janela offline explícita para não derrubar apps quando a plataforma está fora.
11. **[Value] Download anônimo de builds hoje.** `apps/core/src/install-wizard/marketplace-client.ts` baixa qualquer build publicado sem Authorization, só com checksum. Até o gate no download existir no `aioson-com`, "o valor está nos apps" é uma intenção, não um fato: qualquer painel, modificado ou não, obtém builds PAID. É o risco que a primeira fatia precisa fechar antes de qualquer edição hospedada pública.
12. **[Feasibility] Adoção da revalidação pelos apps existentes.** A revalidação em execução só protege builds publicados com ela. Apps já no marketplace ficam cobertos apenas pelo gate de download até serem republicados; o contrato no SDK ou nas envs canônicas precisa ser simples o bastante para os desenvolvedores de apps adotarem.

## Identified gaps

- **Gate no download de build PAID** — Current: `marketplace-client.ts` baixa sem Authorization; o aioson.com entrega qualquer build publicado. Desired: download e atualização de build PAID exigem Bearer do dono com assinatura ativa do app; recusa vira estado visível no painel. Delta: enviar Bearer e tratar 401/403 no painel; verificação de assinatura no endpoint de download do `aioson-com` (Open question 17).
- **Revalidação em execução pelo app** — Current: nenhum app verifica direito em runtime; o gate do desktop vive no host. Desired: o build oficial revalida a assinatura contra o aioson.com com token assinado e janela offline, e para de servir quando vence. Delta: contrato novo no SDK ou nas envs canônicas do app (Open question 18); republicação dos apps PAID existentes.
- **Direito por app no painel** — Current: nenhum gate; catálogo filtrado por plano. Desired: painel consulta e mostra estado ("assine para instalar", "assinatura vencida"), nunca decide localmente. Delta: consulta nova e um sexto estado do catálogo; os cinco estados existentes (AC-refound-09) o acolhem.
- **Primeiro acesso headless** — Current: `install.sh` com `--domain` e primeiro acesso no navegador. Desired: token de provisionamento cria instalação vinculada sem interação. Delta: flag e variável no instalador, rota de bootstrap no painel, registro automático no aioson.com.
- **Modo hospedagem** — Current: não existe nada. Desired: componente público do monorepo com diretório de tenants, provisionamento, borda, ciclo de vida, quotas e adormecimento, operável pela AIOSON ou por terceiros. Delta: produto novo dentro deste repositório, com fronteira interna definida pelo @architect (F1, F8).
- **Canais habilitáveis por configuração** — Current: os dois canais sempre ativos; estado vazio com dois CTAs. Desired: canal Repositório desligável por instalação, sem que o tenant possa religá-lo. Delta: configuração da instalação, estado vazio condicional e proteção da configuração (F3).
- **Borda e domínio próprio** — Current: DNS aponta para o IP do VPS; Caddy da instância emite TLS. Desired: borda com TLS por tenant e CNAME para domínio próprio. Delta: componente novo no modo hospedagem; no painel, só a dica de destino no guia de domínio.
- **Release como artefato** — Current: clone e build no destino. Desired: tag e imagem OCI reproduzíveis. Delta: pipeline de release no repositório e consumo pelo instalador e pelo modo hospedagem.
- **Billing por app-serviço** — Current: aioson.com tem trial e licença por app para o desktop (`/api/apps/:slug/install`, `/status`, `licenses/validate`). Desired: assinatura recorrente por app instalado numa instância, com gate no download. Delta: a confirmar por passe de evidência no `aioson-com` (Open questions 8 e 17).
- **Catálogo para conta gratuita** — Current: 403 para dono sem direito ao catálogo (BR-refound-10). Desired: conta gratuita vê o catálogo VPS; o gate é por app, nas duas edições (F5). Delta: regra nova no PRD superando RULE-refound-07, mudança no `aioson-com` e nos textos do estado (d) do painel.
- **Portabilidade** — Current: nenhum export ou import de instância. Desired: exportar uma instância hospedada para VPS próprio e o inverso, em fatia posterior (F7). Delta: modelo de dados e layout de arquivos exportáveis desde a primeira fatia; ferramenta de export/import depois.
- **Marca e operadores terceiros** — Current: LICENSE AGPL-3.0-only, sem política de marca nem de governança de contribuições. Desired: política de uso de "AIOSON Play" por operadores terceiros e decisão de governança sobre contribuições. Delta: decisão do dono e documento no repositório (Open question 4).

## Sources

Artefatos consultados na sessão de briefing (leitura integral, salvo indicado) e no refinamento round 1:

- `.aioson/briefings/play-online-refoundation/briefings.md` — âncora E, personas, pergunta aberta 9 (multi-tenancy/billing/cloud fora de escopo até decisão de negócio), promessas PROM-08..14
- `.aioson/context/prd-play-online-refoundation.md` — capacidades `CAP-refound-*`, RULE-refound-07, AC-refound-09 (cinco estados do catálogo), `CAP-refound-agency-publish` deferido
- `.aioson/briefings/auth-servico-embarcado/briefings.md` — leitura dirigida (Context, Problem, Proposed solution): estado do Auth embarcado e da simulação em container
- `.aioson/briefings/play-online-studio/briefings.md` e `.aioson/briefings/project-deploy-channel/briefings.md` — leitura dirigida para deduplicação
- `.aioson/plans/aioson-play-online/manifest.md` — pre-made decisions 1–14 e decisões deferidas (pacote `@aioson/play-core`, pricing dos apps `targets: vps`)
- `.aioson/context/architecture-auth-hierarchy.md` — leitura dirigida (§1 visão geral, §5 vínculo workspace ↔ Play)
- `.aioson/docs/integrations/platform-architecture.md` — §1.4 aioson.com, §4 gate de licença do desktop (no host, não no app), §5 ADR-05 e ADR-10
- `.aioson/docs/integrations/play-online-vps-catalog.md` — decisão de 02/set/2026 (catálogo ligado à assinatura), §5 gate de plano
- `.aioson/docs/integrations/federation-model.md` — pareamento gateado por plano pago (402 `subscription_required`)
- `.aioson/docs/integrations/aioson-endpoint-protocol.md` — leitura dirigida (títulos): contrato `/api/aioson-play` e autenticação do app, candidato a carregar a revalidação em execução
- `apps/core/prisma/schema.prisma` — singletons `Installation` e `PortalConfig`, `OwnerSession`, enum `AppInstallSource`
- `apps/panel/lib/aioson-com-client.ts` e `apps/panel/lib/workspace-role.ts` — troca de token, registro de instalação, vínculo e papel de workspace
- `apps/core/src/install-wizard/marketplace-client.ts` — **round 1**: download de build em `/api/marketplace/apps/{slug}/versions/{version}/download` sem cabeçalho Authorization; única verificação é `x-checksum-sha256`
- `scripts/install.sh` — flags aceitas (`--domain`); ausência de caminho headless
- `docker/dev-vps/` — painel completo em container com Caddy, banco e marketplace simulado
- `README.md` e `LICENSE` — modelo "painel livre, cliente paga só o VPS" e AGPL-3.0-only (cláusula 13 só alcança modificações)
- Busca no código por `license`, `visibility`, `entitle` em `apps/core/src`, `apps/panel/lib`, `packages/shared/src` — nenhuma verificação de licença por app no Play Online
- Memórias do operador: `publicar-apps-publicos-free-paid-entram`, `manter-o-tier-free-limitado`, `manter-marketplace-tradicional`, `reavaliar-catalogo-projetos-como-dev`
- `.aioson/learnings/INDEX.md` — gotchas de `vps-sync` (`tsbuildinfo`) e `.next/static` (motivam a release como artefato)

Pesquisa web: nenhuma nesta sessão nem no round 1. O cache `researchs/agency-client-deploy-2026/summary.md` (01/set/2026, 3 queries) foi reutilizado como prior art do modelo plano de controle → plano de dados (Dokploy Cloud, DeployHQ). O benchmark de edições cloud de projetos open core fica como Open question 14.

### Source Inventory

O inventário-máquina cobre fontes físicas sob `plans/` e `researchs/` (contrato do verificador). Não há pack em `plans/` para este slug: `aioson briefing:sources . --json` lista apenas `plans/painel-peles` e `plans/auth-online-subdomain.md`, ambos de outras features. A única fonte física consultada é o cache de pesquisa abaixo; o fingerprint foi medido com `sha256sum` no estado de 07/set/2026, porque o inventário do CLI não lista `researchs/`.

| SRC | Path | Fingerprint | Purpose | Usage |
|---|---|---|---|---|
| SRC-01 | researchs/agency-client-deploy-2026/summary.md | sha256:4a31391dad1b03653c407a0c43200ed9ca693d6f66e9e17e09f82728df0c88e2 | prior art plano de controle → plano de dados (Dokploy Cloud, DeployHQ); alimenta a Opção A e o Theme 3 | consulted |

### Referências canônicas internas

Arquivos versionados no repositório, consultados nesta sessão. Não são fontes de pack; os fingerprints (`sha256sum`, 07/set/2026) existem para o @refiner detectar mudança desde a leitura.

| REF | Path | Fingerprint | Purpose |
|---|---|---|---|
| REF-01 | .aioson/briefings/play-online-refoundation/briefings.md | sha256:64684cafafea09e41540f393c32fcaed9a8aeda87c3e2e8e768a0e8b2128ee2e | âncora E, personas e a pergunta aberta 9 que este briefing responde |
| REF-02 | .aioson/context/prd-play-online-refoundation.md | sha256:06d4d9e7ea1d40572385ba9b033399ee6cbf5834ae8635b0278a44ac3b8c8934 | capacidades e regras vigentes do painel (RULE-refound-07, AC-refound-09, agency-publish deferido) |
| REF-03 | .aioson/context/architecture-auth-hierarchy.md | sha256:22d0e426753c9e0009af32d260c4514e87df9e686c7902a5115fa766fff13245 | hierarquia aioson.com → Play Online → apps; vínculo workspace ↔ instalação |
| REF-04 | .aioson/docs/integrations/platform-architecture.md | sha256:bb0d0b8838d7575b4870e13a1c8054d7b26161b1888d104a22d9ce10bce36ed6 | papéis do aioson.com, gate de licença do desktop, ADR-05 e ADR-10 |
| REF-05 | .aioson/docs/integrations/play-online-vps-catalog.md | sha256:a0070e4909a621e3cb9069fdcd94a7f00a50784a53a4ee3fc89a6fd82922a6f9 | catálogo VPS ligado à assinatura (02/set/2026) |
| REF-06 | .aioson/docs/integrations/federation-model.md | sha256:746016847c06cb4aa4c78f6a7def26f8685f721b5e2796b9c416d5889d25ae8c | prior art de gate comercial por plano no aioson.com |
| REF-07 | apps/core/prisma/schema.prisma | sha256:9d27588889836881df9da8e63f8ef7f1de49f7bf498c37a8ee217f9fd224cdbf | singletons de instalação e portal; fontes de instalação |
| REF-08 | apps/panel/lib/aioson-com-client.ts | sha256:c5952a77ec2a56709e7cb9639f61337994af545932f3fd9dc9da17fd8df784a0 | troca de token, registro de instalação, vínculo e catálogo |
| REF-09 | apps/panel/lib/workspace-role.ts | sha256:dd92221aa03ec02eccad48c0bd56b29aa304e2ec31a147204e1dac34631bf6d6 | papel do membro no workspace vinculado |
| REF-10 | scripts/install.sh | sha256:9aa6175760a2dcd916e8953c6f0c3bd866a70849b9be79ee0fbf23735407a47d | flags do instalador; ausência de caminho headless |
| REF-11 | docker/dev-vps/docker-compose.yml | sha256:4edd1c75aaf183a2dc21c0d0718d4798541fe3f3d4d866e3ce70c148dd71aecb | prova de que o painel completo roda em container |
| REF-12 | README.md | sha256:65188383a8acdf4e233847366e25222aa00f2ef67427f368d376492052e712f4 | modelo comercial declarado da edição livre |
| REF-13 | LICENSE | sha256:cf475e58f4f19cc7cd09006364d2e1ed265eb0894ee7a0093d7ffa00b71e0682 | AGPL-3.0-only (metadados) |
| REF-14 | .aioson/plans/aioson-play-online/manifest.md | sha256:87ce67d7b7a7694a97e4a60e1c414a6ecd32650cbe2c3b09831fc373e9179500 | pre-made decisions e decisões deferidas da v1 |
| REF-15 | apps/core/src/install-wizard/marketplace-client.ts | sha256:ea51a6bdef731321451712364b2d781787291c72bd8d778a6102e69090a80fca | round 1: download de build sem Authorization, só checksum (Risk 11, F2) |

### Source Promise Map

| PROM | Resumo | Source | Locator | Intent | State |
|---|---|---|---|---|---|
| PROM-01 | Edição hospedada oficial: o cliente cria conta "no play online oficial meu", ganha um Play na estrutura da AIOSON e instala apps como serviços | conversa direta (dono, 07/set/2026) | mensagem de ativação do /briefing | produto hospedado operado pela AIOSON sobre o painel existente, agora pelo modo hospedagem público | required |
| PROM-02 | O Play Online hospedado é gratuito; o cliente paga só pelos apps instalados, como apps-serviço | conversa direta (dono, 07/set/2026) | mensagem de ativação — "o play online seria free e o cliente só pagaria pelos apps instalados" | billing por app instalado, não por painel; apps FREE com quota e adormecimento (F4) | required |
| PROM-03 | O cliente aponta o próprio domínio para rodar o app como site ou serviço, "como é no play hoje" | conversa direta (dono, 07/set/2026) | mensagem de ativação | domínio próprio por tenant hospedado, mesma experiência do VPS | required |
| PROM-04 | A camada hospedada e cobrada é exclusiva da AIOSON e não pode estar na edição livre | conversa direta (dono, 07/set/2026) | mensagem de ativação — "somente do aioson, não poderia estar na versão free" | **rebaixada no round 1 (F1 aceito):** o dono reconsiderou — "pode tudo ficar aqui mesmo e continuar free o painel, pois o valor vai estar nos apps"; a exclusividade passa a ser de operação e marca, não de código | not_applicable |
| PROM-05 | Toda implementação e melhoria reflete nas duas edições sem desenvolver em uma e repassar na outra | conversa direta (dono, 07/set/2026) | mensagem de ativação — pergunta central | um repositório, uma release; o modo hospedagem consome a release do painel | required |
| PROM-06 | Quem consome apps não precisa assinar o Play; as assinaturas são dos apps | conversa direta (dono, 07/set/2026) | mensagem de ativação — "quem consome não precisa assinar o play, mas os apps que vão ter as assinaturas" | gate por app, não por plano, para consumidores; imposto no aioson.com e no app (F2, F5) | required |
| PROM-07 | Apps oficiais criados pelo dono, alguns free e outros pagos; alguns feitos para rodar online | conversa direta (dono, 07/set/2026) | mensagem de ativação | catálogo oficial com FREE e PAID elegíveis a VPS; publicação por admin já decidida (memória) | required |
| PROM-08 | O painel do tenant mostra os apps "igual como é hoje" | conversa direta (dono, 07/set/2026) | mensagem de ativação | painel intocado; mesma UX do Catálogo | required |
| PROM-09 | Slug `play-online-cloud` confirmado antes da primeira escrita | conversa direta (dono, 07/set/2026) | resposta à pergunta "Slug" | autorizar escrita em `.aioson/briefings/play-online-cloud/` | required |
| PROM-10 | Isolamento por instância por cliente, painel intocado, como hipótese principal | conversa direta (dono, 07/set/2026) | resposta à pergunta "Isolamento" | Opção A de `solution-options.md`; Opção D descartada | required |
| PROM-11 | O código exclusivo vive em repositório privado que consome a release do painel livre | conversa direta (dono, 07/set/2026) | resposta à pergunta "Código pago" | **rebaixada no round 1 (F1 aceito):** substituída por PROM-14 — modo hospedagem público neste repositório | not_applicable |
| PROM-12 | Cobrança por app instalado sem exigir plano do Play; o mesmo gate por app vale para a edição livre | conversa direta (dono, 07/set/2026) | resposta à pergunta "Cobrança" | substitui o gate por plano de 02/set/2026 (REF-05) nas duas edições, confirmado no round 1 (F5) | required |
| PROM-13 | "Opção multi tenant" na estrutura da AIOSON | conversa direta (dono, 07/set/2026) | mensagem de ativação — "tipo o play com a opção muiti tenant" | atendida por vários tenants isolados, um por instância (PROM-10); multi-tenant compartilhado fica como alternativa não escolhida | deferred |
| PROM-14 | O modo hospedagem pode ficar público neste repositório; o painel continua free; o valor está nos apps | conversa direta (dono, 07/set/2026, ativação do Refiner) | "pode tudo ficar aqui mesmo e continuar free o painel né, pois o valor vai estar nos apps" | modo hospedagem como componente público do monorepo (F1); direito por app imposto no aioson.com e no app (F2) | required |
| PROM-15 | Seguir sem criação de protótipo | conversa direta (dono, 07/set/2026, durante o round 1) | "poderia seguir sem a criação de prototype ok, neste caso não vai precisar" | `prototype: not_applicable` confirmado (F9); nenhuma rota de protótipo antes da aprovação | required |

Nenhuma promessa material foi silenciosamente descartada. PROM-04 e PROM-11 foram rebaixadas para `not_applicable` por decisão explícita do dono no review round 1 (F1 aceito com a opção "público, neste repositório; painel segue free"), e PROM-14 registra a promessa que as substitui. PROM-13 segue como a única cuja forma literal difere da decisão.

## Open questions

1. `[decision-required]` ✔ **Resolvida (round 1, F3).** A edição oficial v1 oferece só o canal Catálogo, com o canal Repositório desligado por configuração; operadores terceiros decidem por conta própria. O canal Git na edição oficial entra depois, com decisão própria de isolamento.
2. `[decision-required]` ✔ **Resolvida (round 1, F4).** Apps FREE hospedados na edição oficial são gratuitos com quota por conta e adormecimento por ociosidade. Calibração da quota depende da pergunta 12.
3. `[research-able]` **Unidade de isolamento por tenant:** container no mesmo host, microVM (Firecracker ou similar) ou VPS pequeno provisionado por API de provedor (Hetzner, Hostinger). Comparar custo por tenant, densidade, isolamento e tempo de provisionamento. Owner: @architect com pesquisa persistida em `researchs/`.
4. `[research-able]` **Marca e operadores terceiros** (reduzida no round 1, F8): política de uso de "AIOSON Play" por operadores terceiros que hospedem o painel, e governança de contribuições externas. Acordo de cessão deixou de ser pré-requisito comercial porque nada fica em código fechado. Owner: dono com pesquisa.
5. `[testable]` **Prova headless:** o painel em `docker/dev-vps` completa o primeiro acesso sem navegador a partir de um token de provisionamento e aparece registrado no aioson.com simulado? Prova de conceito curta antes do PRD. Owner: @dev.
6. `[decision-required]` **Nome público e domínio base da edição oficial** ("Play Cloud", "Play Online oficial"; `play.aioson.com` como base dos subdomínios de tenant) e como operadores terceiros nomeiam o próprio serviço. Owner: dono.
7. `[decision-required]` ✔ **Resolvida (round 1, F2).** O aioson.com decide o direito por app e o painel apenas consulta e mostra estado; o gate real fica no download de build e na revalidação em execução pelo app. Resta ao @architect a política de degradação quando o aioson.com está fora (janela offline da revalidação; comportamento do download).
8. `[research-able]` **Estado real do billing por app no `aioson-com`:** trial, `/status`, `licenses/validate` e `activate` do desktop servem de base para assinatura recorrente por app-serviço, ou é modelo novo? Passe de evidência curto no repositório `aioson-com`. Owner: @analyst.
9. `[decision-required]` **Agências publicando em Plays hospedados:** o fluxo agência→cliente (`CAP-refound-agency-publish`, deferido) vale para tenants hospedados? Recomendação: fora do primeiro recorte; o operador terceiro (F6) é persona distinta e já está no briefing. Owner: dono.
10. `[out-of-scope]` **Multi-tenant compartilhado com coluna de tenant** (Opção D) — descartado pelo dono; permanece registrado apenas como alternativa em `solution-options.md`.
11. `[decision-required]` ✔ **Resolvida (round 1, F5).** O gate por app substitui o gate por plano do catálogo VPS (regra de 02/set/2026, RULE-refound-07) nas duas edições: conta gratuita vê o catálogo VPS; app PAID exige assinatura do app. O @product escreve a regra que supera RULE-refound-07 e o delta para o `aioson-com`; a comunicação a quem usa o catálogo por plano fica com o dono.
12. `[testable]` **Densidade real:** quantas instâncias completas cabem num host de referência com o limite padrão de 512MB por app? Medir na simulação para alimentar as perguntas 2 e 3. Owner: @architect.
13. `[decision-required]` **Inadimplência:** carência, somente-leitura, suspensão e remoção do app e do domínio quando a assinatura do app vence (Theme 6), e como a revalidação em execução respeita a carência. Owner: dono.
14. `[research-able]` **Benchmark de edições cloud de projetos open core** (Coolify Cloud, Dokploy Cloud, Plausible, Cal.com): como operam e precificam com tudo aberto, e como tratam a marca. Persistir em `researchs/`. Owner: @refiner ou @product.
15. `[decision-required]` ✔ **Resolvida (round 1, F9).** `prototype: not_applicable` confirmado pelo @refiner: as superfícies deste repositório são mudanças de estado em telas existentes; "Criar meu Play" vive no aioson.com.
16. `[decision-required]` ✔ **Resolvida (round 1, F7).** Portabilidade hospedado ↔ VPS próprio é compromisso de produto entregue em fatia posterior; o modelo de dados e o layout de arquivos ficam exportáveis desde a primeira fatia.
17. `[research-able]` **Endpoint de download no `aioson-com`:** `/api/marketplace/apps/{slug}/versions/{version}/download` aceita Bearer hoje? Existe alguma verificação de plano ou licença nele? Passe de evidência junto com a pergunta 8; define se o gate de download é extensão ou rota nova. Owner: @analyst.
18. `[decision-required]` **Onde vive o contrato de revalidação em execução:** no `@aioson/auth-sdk` (repo `aioson-auth`), nas envs canônicas do contrato do app (`ai-app-integration.md`) ou em ambos; e como apps PAID já publicados são republicados com ele (Risk 12). Owner: @architect com input do dono.

## Additional files

- `solution-options.md` — quatro formas materialmente distintas (A–D) de manter uma linha de desenvolvimento para as duas edições, com comparação; Opção A escolhida pelo dono nesta sessão.
