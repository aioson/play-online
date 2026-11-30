# Refinement Report — play-desktop-vps-bridge

- Source briefing: .aioson/briefings/play-desktop-vps-bridge/briefings.md
- Feedback: .aioson/briefings/play-desktop-vps-bridge/refinement-feedback.applied-round1.json
- Source hash: 7bf0e842528265cde0b492fe56f2fa9cce25ac4f38ea9ba5381d0fe10ffe5618
- Applied hash: 40a9eba73d148e67ac2e007c72e4c6baf52ad118795030dc96ace298c109c35d
- Status: applied
- Round: 1
- Confirmation: explicit
- Next action: approve_briefing
- Approved review authority: binding

## Approved Review Decisions

- F1 [legacy_recommendation] problem: legacy-recommendation — O PRD exige que tudo, menos o proxy em 80 e 443, escute ou seja publicado só em 127.0.0.1, e que a instalação seja ligada à conta antes de o painel escutar. O Risco 2 passa a ser restrição conhecida, e a Pergunta 10 fica só com a prova pela varredura externa. O briefing registra que o SRC-001 §2 está errado sobre o estado atual.
- F2 [legacy_recommendation] proposed-solution: legacy-recommendation — O aproveitamento passa a ser descrito como 'o provisionador de bancos, as conferências de runtime e esqueletos'. O esforço da opção A sobe para alto, e a comparação entre A e B fica nos eixos que de fato separam as duas: fonte única de verdade no banco do painel, API de admin do Caddy e ausência de arquivo Compose divergente. O scout deixa de marcar a limpeza de imagens como 'Observado'.
- F3 [structured_selection] sources: org-aioson — Organização aioson no GitHub | rationale: Nos dois casos, o briefing ganha uma PROM para o manifesto da versão e outras para GET /data e PUT /apps/{id}/domain, e a Pergunta 9 vira esta decisão.
- F4 [legacy_recommendation] themes: legacy-recommendation — O PRD promete o que se vê: o andamento da atualização continua legível enquanto o core é trocado; a volta restaura as imagens anteriores e a cópia do banco do painel; as peças fora dos contêineres também são atualizadas; e as imagens de cada versão são fixadas por digest no instalador daquela versão. O mecanismo fica com o @planner. O candidato mais simples é rodar o instalador da versão nova em modo de atualização pelo systemd-run, como na instalação, gravando a situação num arquivo do servidor que a API lê.
- F5 [structured_selection] open-questions: nome-localhost-por-vps — Um nome .localhost por VPS | rationale: Nos dois casos, a Pergunta 18 vira requisito de segurança com prova no navegador real do Play.
- F6 [legacy_recommendation] risks: legacy-recommendation — O briefing ganha uma lista única de mudanças no contrato, com a origem de cada uma: o formato do pacote, a forma de needs, as variáveis do app, a regra do seed, os códigos de erro novos, a marca de instalação incompleta, a desinstalação, o digest das imagens, a separação da sessão por VPS (F5) e o significado das métricas. A lista vai ao vps-server-setup antes de ele construir a publicação, o Risco 6 e o scout passam a citá-la, e Identified gaps ganha a coleta de métricas e a busca do manifesto pelo Play Online.
- F7 [structured_selection] open-questions: mesmo-pacote-do-catalogo — O mesmo pacote do Catálogo | rationale: Atualmente o play online está publico acho que para proteger vai precisar mudar ele para privado e release dele para instalar na vps como painel com o build é isso? O painel aioson play online vai precisar ser protegido e privado vai funcionar ou terá que ser publico?
- F8 [structured_selection] themes: enderecos-sob-demanda — Endereços sob demanda
- F9 [structured_selection] open-questions: nada-em-uso-real — Não, nada em uso real | rationale: Ninguém usando ainda o play online, como somente o usuário PRO vai poder usar então vai precisar ser um projeto privado certo?
- F10 [structured_selection] themes: todos-os-canais — Os três canais
- F11 [legacy_recommendation] context: legacy-recommendation — A PROM-02 e a PROM-08 passam a incluir o Auth e o portal como imagens. O briefing registra a pipeline de imagem do Auth como dependência de outro repositório, e o estado desse repositório como risco.
- F12 [legacy_recommendation] context: legacy-recommendation — Marcar cada afirmação como HEAD ou árvore de trabalho. Citar o broker como candidato de mitigação do Risco 1 e acrescentar à Pergunta 17 que a D2 se sobrepõe ao isolamento em andamento. Trocar o A1, na PROM-30, no Tema 8 e no Risco 3, por 'conferir o fechamento do A1 no QA do auth-servico-embarcado'. Creditar as decisões às seções do SRC-001 que as trazem (§3, §4, §5, §8, §9, §10) e trocar 'só ele cria e atualiza apps desse canal' por 'o Play desktop lê e publica; o Play Online nunca chama o Play' (SRC-001 §4, SRC-002 §4).
- F13 [structured_selection] open-questions: so-seguranca-agora — Só segurança agora
- F14 [structured_selection] open-questions: marca-de-instalacao-incompleta — Marca de instalação incompleta
- F15 [structured_selection] themes: so-projetos-do-play — Não; só projetos do Play
- F16 [structured_selection] sources: como-no-contrato — Como no contrato | rationale: Nos dois casos, a PROM-21 passa a trazer o limite escolhido.
- F17 [structured_selection] open-questions: painel-com-aviso-do-play — No painel, com aviso do Play
- F18 [structured_selection] open-questions: fora-desta-feature — Fica fora desta feature | rationale: Os apps diversos que o usuário criar ele pode configurar como site dentro do painel certo, pois é isso que preciso, que seja como site ou subdominio, o usuário instala o app, adiciona o dominio nele e depois aponta o dominio pelo cloudflare apontando para o IP e voa-la o dominio digitado no navegador vai abrir o site e o app é publicado de forma fácil a partir do play local desktop, feature sendo implementada agora em c:/dev/aioson-play
- F19 [structured_selection] proposed-solution: decidir-apos-medicao — Decidir depois da medição
- F20 [structured_selection] identified-gaps: ttp-30-min — Do Conectar ao site em 30 min; sqlite-tres-atualizacoes — SQLite sobrevive a 3 atualizações; varredura-22-80-443 — Varredura externa só com 22, 80 e 443
- F21 [structured_selection] identified-gaps: prototipo-nao-se-aplica — Não se aplica deste lado

## Approved Source References

- scripts/install.sh
- docker/release/ecosystem.config.cjs
- plans/play-desktop-vps-bridge/requirements-from-play-desktop.md
- apps/core/src/docker/containers.ts
- apps/core/src/docker/image-prune.ts
- apps/core/src/docker/client.ts
- apps/core/src/builders/dockerfile.ts
- apps/core/src/builders/nixpacks.ts
- apps/core/src/database-services/provisioner.ts
- .aioson/briefings/play-desktop-vps-bridge/solution-options.md
- .github/workflows/release-image.yml
- researchs/play-online-vps-contract-2026-11-28/play-online-vps-contract.md
- apps/core/package.json
- apps/panel/lib/session.ts
- apps/panel/lib/auth-actions.ts
- .aioson/briefings/play-desktop-vps-bridge/expansion-scout.md
- .aioson/briefings/play-online-refoundation/briefings.md
- .aioson/context/prd-auth-servico-embarcado.md
- .aioson/briefings/bancos-gerenciados/briefings.md
- .aioson/context/prd-play-online-refoundation.md
- .aioson/briefings/play-desktop-vps-bridge/briefings.md
- docker/release/Dockerfile
- scripts/caddy.json.stub
- scripts/app-runtime/broker.cjs
- .aioson/context/remediation-play-online-vps.md
- .aioson/context/features.md
- scripts/uninstall.sh
- .aioson/context/done/licenca-por-workspace/prd-licenca-por-workspace.md
- CLAUDE.md
- .aioson/context/identity.md

## Findings

- F1 [gap/high/blocking] (accepted) problem: O painel e o portal já escutam em todas as interfaces, e o SRC-001 §2 diz o contrário ('sem --domain, deixa o painel só em 127.0.0.1:3003'). A unit do painel gravada pelo instalador só define PORT (scripts/install.sh, install_panel_systemd, l.1365-1388), e o servidor standalone do Next liga em 0.0.0.0 quando HOSTNAME não vem. A imagem de release fixa 0.0.0.0 de propósito (docker/release/ecosystem.config.cjs:36, NEXT_BIND_ADDRESS). Sem firewall, o painel responde em :3003. Na ordem de etapas do contrato (download, protect, account), o painel sobe antes do firewall e antes de ser ligado à conta, e o /firstrun fica aberto para quem chegar primeiro nessa janela. Com Docker, a documentação do Docker sobre filtragem de pacotes diz que portas publicadas passam por fora das regras do UFW. Então o Risco 2 é uma restrição conhecida, e não uma dúvida.
- F2 [ambiguity/high] (accepted) proposed-solution: O código Docker congelado é quase todo esqueleto, e o briefing, as opções e o scout exageram o aproveitamento. apps/core/src/docker/containers.ts e image-prune.ts têm 4 linhas cada, só interfaces. volumes.ts confere uma pasta local, não volumes do Docker. builders/dockerfile.ts roda docker build sobre um Dockerfile que já existe e não escreve nenhum. builders/nixpacks.ts nunca chama o Nixpacks. docker/client.ts chama a CLI docker por execFile, e não o socket do Engine. Só database-services/provisioner.ts e docker/runtime-checks.ts fazem trabalho real. Não há branch nem tag de congelamento (a F2 da refundação pedia uma). A opção B perde ponto por 'chamar uma CLI com argumentos montados a partir do pacote', que é exatamente o que o cliente reaproveitado da A faz.
- F3 [pending-decision/high/blocking] (accepted) sources: O manifesto da versão (SRC-002 §1) não tem PROM, e o caminho de release nunca rodou. O contrato diz que, sem uma cópia boa do manifesto, nada começa. Nenhuma PROM promete publicar o play-online-manifest.json no endereço fixo, com o instalador e o sha256 dele. Nenhuma promete medir base_packages nos quatro sistemas, hosting_agents e as listas allowed_*, nem um instalador que funcione como arquivo único. GET /data e PUT /apps/{id}/domain também ficaram sem PROM. O repositório não tem nenhuma tag, então o release-image.yml nunca publicou imagem, e a frase do Tema 2 'Hoje a imagem vai para o GHCR' não é verdade. O origin deste repositório está numa conta pessoal, e não na organização aioson. O install.sh aponta para github.com/aioson/play-online, para os releases do Caddy e para github.com/aioson/auth.git, nenhum conferido. Um pacote novo no GHCR costuma nascer privado.
- F4 [gap/high/blocking] (accepted) themes: A atualização do Play Online (PROM-18) não tem quem a conduza, e as imagens não ficam fixadas. Na opção A, a API mora no contêiner do core, e o POST /update troca esse mesmo contêiner. Ninguém responde quem faz a troca e a volta, quem atende o GET /operations/{id} enquanto o core é substituído, nem o que fora dos contêineres a atualização também muda: firewall, units do systemd e o comando aioson-play-online reconnect do lado do servidor. Hoje a CLI se chama play-online (apps/core/package.json:11). O manifesto só fixa o sha256 do instalador, e as imagens seriam baixadas por uma tag que pode mudar.
- F5 [risk/high/blocking] (accepted) open-questions: A Pergunta 18 parte de uma premissa errada, e abrir o painel pelo túnel vaza a sessão. Em produção, o cookie da sessão é __Host-, Secure e sem Domain (apps/panel/lib/session.ts:39-49), e não Domain=. Cookies não são separados por porta. Assim, o cookie da sessão da VPS em 127.0.0.1 vai para todo servidor local em 127.0.0.1, inclusive os apps da pessoa que o Play roda no computador, e dois túneis de VPS sobrescrevem a sessão um do outro. Também não está provado que o navegador ou o webview do Play guarda um cookie Secure ou __Host- em http://127.0.0.1:.
- F6 [gap/high/blocking] (accepted) risks: A lista de mudanças no contrato que o Risco 6 manda levar cedo ao vps-server-setup está incompleta e não bate com o scout. O Risco 6 cita as Perguntas 1, 2, 11 e 12, e a recomendação do scout cita 1, 3, 4 e 11, sem a 2. Faltam nas duas: códigos de erro, marca de instalação incompleta, desinstalação, digest das imagens e o significado das métricas de 7 dias. A Proposed solution promete que 'toda recusa devolve um código do §6', mas o §6 não tem código para seed recusado depois da primeira publicação, DNS errado ou host inválido, conflito de nome do app, disco ou memória insuficientes na hora de publicar, nem para o que o app precisa e a VPS não atende. O GET /status pede change_7d_mb, avg_7d_mb e update.version, e o core não tem hoje quem colha métricas nem histórico. O Play Online também teria de buscar o manifesto sozinho. Nada disso está em Identified gaps.
- F7 [pending-decision/high/blocking] (accepted) open-questions: O formato do pacote 'Do Play' decide onde a imagem é construída e quanto pesa na memória da VPS (Pergunta 1, Risco 5). O POST /publish recebe um artifact sem formato definido. O canal Catálogo já instala um pacote baixado e roda a instalação de dependências e o build no servidor (porta, .env, npm ci/build; refundação l.67). Uma dependência nativa compilada no Windows não roda no Linux, então a instalação de dependências fica na VPS em qualquer caso.
- F8 [pending-decision/high/blocking] (accepted) themes: Com a raiz e os subdomínios reservados para os sites da pessoa (PROM-25), o Auth embarcado e o portal ficam sem endereço (Pergunta 3). O Auth é publicado em auth.dominio.com, e um login nele vale para apps em subdomínios e em domínios diferentes da mesma VPS (prd-auth-servico-embarcado, CAP-ase-sso-multidomain). O portal é apps/portal, servido na raiz. Se o Auth morar sob o subdomínio do painel, e o painel ficar fechado na internet (PROM-28), todo app com login embarcado para de funcionar.
- F9 [pending-decision/high/blocking] (accepted) open-questions: A Pergunta 5 trata como pesquisa um fato que o dono sabe, e ela decide se a migração para Docker entra no núcleo. Além das VPS com PM2, a migração alcançaria os bancos em contêiner criados antes do bancos-gerenciados (F11 dele), os bancos do sistema criados pelo db-helper, quem roda a imagem de release (que tem PM2 dentro do contêiner) e as instâncias do modo hospedagem.
- F10 [pending-decision/high/blocking] (accepted) themes: A D2 diz 'único motor', mas o briefing não leva a decisão até o fim. Os canais Catálogo e Repositório continuam no painel (solution-options, mapa comum), e nada diz se os apps deles vão para contêiner nesta feature. Se não forem, dois motores dividem a mesma VPS, com dois alocadores de porta, duas políticas de limite e reinício, e o Caddy roteando para os dois. A estratégia I1 supõe que todo app é do Play e tem manifesto, e o Repositório constrói a partir do git. Também falta dizer se a instalação manual com Docker protege o servidor, grava a marca do §2 e mantém o /firstrun. Sem marca, uma VPS instalada à mão nunca passa para o Play: a conferência de VPS limpa recusa o docker-ce, e o 'Reconectar' exige a marca.
- F11 [gap/medium] (accepted) context: A lista do que vira imagem deixa o Auth e o portal de fora. O install.sh clona e constrói o Auth a partir de github.com/aioson/auth.git (AUTH_REPO, clone_or_update_auth) e constrói o portal. A imagem de release não traz o Auth. A D1, a PROM-02 e a PROM-08 só falam em painel e core. Instalar a partir de imagens prontas exige uma imagem do Auth, com pipeline própria a partir de outro repositório. O registro operacional do projeto anota que a árvore de trabalho desse repositório se perdeu em 24/10/2026.
- F12 [ambiguity/medium] (accepted) context: Algumas evidências do estado atual estão erradas ou misturam o que está no git com trabalho não commitado. (1) O socket 0660 do admin do Caddy (scripts/caddy.json.stub:2-3) só existe na árvore de trabalho, e o HEAD tem 127.0.0.1:2019. O install.sh de 1.704 linhas também é a árvore, e o HEAD tem 1.631. (2) Não estão no git o broker root por socket Unix com identidade por app (scripts/app-runtime/broker.cjs, /run/aioson/app-runtime.sock) nem apps/core/src/app-runtime/, que são a correção de SF-10 em andamento no canal-repositorio. O Problem diz 'mesmo usuário do sistema', que descreve o HEAD. A D2 aposenta esse isolamento feito para o PM2, e o padrão do broker é a mitigação natural do Risco 1 (socket do Docker equivale a root). (3) O A1 está mal descrito. O defeito era a chamada do painel sair sem Bearer e falhar em silêncio (.aioson/context/remediation-play-online-vps.md:249-262), e não uma rota aberta. O commit 760a35e (06/09) refez os vínculos com o Bearer do dono e as origens. (4) A tabela de decisões do dono é creditada ao SRC-001, mas está no SRC-003, que ficou metadata_only. 'Só ele cria e atualiza apps' só aparece no SRC-003, e o briefing restringiu a frase a 'desse canal'.
- F13 [pending-decision/high] (accepted) open-questions: Pergunta 17: bancos-gerenciados, canal-repositorio, play-vivo e play-online-refoundation estão in_progress e supõem PM2 e bancos instalados no sistema. O canal-repositorio está construindo agora um isolamento para o PM2 (broker root, identidade por app; ver F12) que a D2 aposenta. Isto não impede o PRD, mas decide a ordem do plano e quanto trabalho é refeito.
- F14 [gap/high] (accepted) open-questions: A forma de recuperar uma instalação pela metade, sugerida no scout, contradiz o contrato. O scout diz que o instalador reconhece a própria instalação incompleta pelo status.json. Mas o SRC-002 §3 item 3 manda o Play apagar o status.json antes de todo lançamento, e o Play desktop faz isso também nas novas tentativas (C:/dev/aioson-play/src-tauri/src/vps/install.rs:158). Ele também regrava o secrets.env inteiro a cada tentativa, com código de entrega novo se o anterior foi gasto (install_run.rs:263-297, 376-404). O scripts/uninstall.sh já existe no mundo PM2, então a Pergunta 14 não parte do zero.
- F15 [ambiguity/medium] (accepted) themes: O Tema 9 cita a RULE-lpw-09 como a mesma fronteira, mas a regra também diz que, no Play Online, o direito ao app é conferido na instalação e na atualização, com códigos de recusa próprios (prd-licenca-por-workspace.md:98). Falta dizer se uma publicação 'Do Play' conta como instalação ou atualização sujeita a essa conferência. Se contar, ela precisa de uma chamada ao aioson.com e de um código no §6. Se não contar, um projeto derivado de um app pago do Catálogo pode entrar pelo 'Do Play' sem a conferência de licença.
- F16 [ambiguity/medium] (accepted) sources: O seed está mal classificado. O contrato é a autoridade (SRC-002, 'o original manda'), e o SRC-001 §0 diz que este pacote o implementa. O contrato já fixa seed: true só na primeira publicação daquele app. A PROM-21 deixou esse limite de fora, e a Pergunta 12 é, na prática, uma proposta de mudar o contrato, e não uma decisão aberta da v1.
- F17 [pending-decision/medium] (accepted) open-questions: Pergunta 11: o meta do POST /publish não traz as variáveis próprias do app, como chaves de pagamento ou de e-mail, e sem elas o app não passa na conferência de saúde. O dono decidiu que as configurações avançadas ficam no painel.
- F18 [pending-decision/medium] (accepted) open-questions: Pergunta 4: no modo hospedagem (play-online-cloud), o Play roda num contêiner sem acesso ao Docker, e o provisionador do hosting cria contêineres ao lado dele, como o MariaDB (apps/hosting/src/provisioner.ts, citado em bancos-gerenciados l.70). Na D2, o dono deixou o destino com o @product.
- F19 [scope-suggestion/medium] (accepted) proposed-solution: Pergunta 13 e o scout: manter a versão anterior do app no ar até a nova passar na conferência de saúde evita que uma publicação que falha derrube o site. O custo é dobrar a memória do app por alguns segundos numa VPS pequena. O contrato já tem app_failed_to_start, e a troca de rota pela API de admin do Caddy é barata.
- F20 [gap/medium] (accepted) identified-gaps: O critério de sucesso não foi discutido, e o briefing só lista candidatos. Sem um critério, o QA não tem como dizer quando a ponte está pronta para leigos.
- F21 [pending-decision/medium] (accepted) identified-gaps: O protótipo está sem decisão, e a aprovação recusa enquanto isso durar. As telas que a pessoa usa (conectar, instalar, publicar, Cloudflare) são do Play desktop, e o protótipo do vps-server-setup já está aprovado (C:/dev/aioson-play/.aioson/briefings/vps-server-setup/prototype-manifest.md, status: approved). Deste lado, as mudanças visíveis caem em telas que já existem: a origem 'Do Play' na lista e no detalhe do app, o painel fechado até haver domínio e o primeiro acesso sem /firstrun. Essas telas seguem .aioson/context/identity.md e as peles do painel.

## Applied Changes

- context: text changed
- problem: text changed
- proposed-solution: text changed
- themes: text changed
- risks: text changed
- identified-gaps: text changed
- sources: text changed
- open-questions: text changed

## Skipped Changes

- None

## Unresolved Comments

- None

## Blocking Items

- None
