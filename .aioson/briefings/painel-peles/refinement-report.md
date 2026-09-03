# Refinement Report — painel-peles

- Source briefing: .aioson/briefings/painel-peles/briefings.md
- Feedback: .aioson/briefings/painel-peles/refinement-feedback.applied-round2.json
- Source hash: 17e644eac24a2bbea6bada4ff836b103193288debe469a873789e8037617e609
- Applied hash: dce7b089bcfcea7075d692caf540dd08d53a8b2cdb84ac68b35021bf65772842
- Status: applied
- Round: 2
- Next action: build_prototype
- Approved review authority: binding

## Approved Review Decisions

- F1 [structured_selection] open-questions: tinta-padrao — Tinta por padrão, porcelana a um clique
- F2 [structured_selection] proposed-solution: todas-oito-faseadas — As oito, entregues em duas fatias
- F3 [structured_selection] open-questions: cookie-por-navegador — Por pessoa, em cookie, sem dado novo
- F4 [structured_selection] open-questions: configuracoes-aparencia — Card Aparência em Configurações, toggle de tema na topbar
- F5 [legacy_recommendation] sources: legacy-recommendation — Adicionar PROM-pp-14: 'O operador troca de pele e de tema dentro do painel, com pré-visualização antes de aplicar e volta ao padrão', fonte conversa com o dono (inputs/user-prompts.md, item 2: 'criar peles ... e criar outras') mais solution-options.md, estado required. A pré-visualização entra na mesma promessa porque é o que torna operável uma escolha entre oito peles.
- F6 [legacy_recommendation] identified-gaps: legacy-recommendation — Sim. O PRD registra a troca de autoridade citando user-prompts.md item 3. project.context.md passa a design_skill: interface-design (ou vazio) na mesma feature, pelo @architect via @planner. O @refiner reextrai .aioson/context/identity.md a partir da pele Aioson e do DNA durante a rota do protótipo, antes da aprovação do briefing. A seção de cor da ui-spec é reescrita pelo @product no PRD. O manifesto do canal Projetos fica como está e o card Deploy herda os slots pelo remapeamento sem mudar de classe.
- F7 [structured_selection] open-questions: par-a11y-entra-mobile-adiado — Estado ativo e link visível entram; mobile adiado
- F8 [structured_selection] open-questions: pele-sem-composicao — Reproduz a home atual; widgets vão ao briefing visual
- F9 [legacy_recommendation] proposed-solution: legacy-recommendation — Definir a Legado como: os mesmos valores hex do globals.css atual para cada slot que ela mapeia, mais as duas correções de contraste (sobre-marca escuro no claro; fumaça a 5,28:1), e as obrigações do contrato que valem para toda pele (faces entregues, chrome tematizado, --foco, vozes). O critério de aceitação passa a ser 'nenhum slot da Legado muda de valor além dos dois corrigidos', medível por diff de tokens.
- F10 [legacy_recommendation] risks: legacy-recommendation — Transformar a pergunta 6 de decisão em controle de engenharia para o @planner: declarar todas as faces com next/font, subset latin, display swap, preload true só para as faces da pele padrão; medir a primeira carga da pele padrão como critério (Inter mais JetBrains Mono mais a serif do sistema) e provar por rede que trocar para Papel baixa Fraunces só então. O risco no briefing passa a 'preload mal configurado baixa tudo', que é testável.
- F11 [legacy_recommendation] risks: legacy-recommendation — Registrar no PRD a dependência 'entra depois do fechamento da fase 4 do canal Projetos' como caminho principal, e um caminho alternativo explícito: se o canal ficar parado nas decisões QA-PDC-02/03 por mais de uma iteração, a primeira fatia (contrato mais Aioson mais Legado) entra em branch sincronizada, porque o remapeamento preserva nomes de classe e o card Deploy só muda de valor, não de markup. O @planner ou o @pm decide o gatilho; o briefing só precisa registrar os dois caminhos.
- F12 [legacy_recommendation] proposed-solution: legacy-recommendation — Manter o critério com duas cláusulas: literais de estilo vão a zero (o botão do gate passa a --sobre-perigo), e cores de marca de terceiros ficam numa lista de exceção nomeada (o botão do GitHub mantém o preto de marca, ou passa a --solido se o produto preferir consistência). Valores default de dado, como a cor do portal, não contam.
- F13 [structured_selection] context: portal-fixo-na-aioson — Portal fixo na pele Aioson, sem seletor
- F15 [legacy_recommendation] open-questions: legacy-recommendation — Sim. PROM-pp-13 continua not_applicable e o campo não é retirado aqui. O PRD registra o achado em uma linha: primaryColor é gravado, não é consumido, e a validação do hex e a retirada da coluna pertencem à feature que resolver a decisão 9. A pergunta 5 do briefing passa a ser a decisão sobre o portal (achado anterior), e não sobre o campo.
- F14 [legacy_recommendation] sources: legacy-recommendation — Manter a promessa e amarrá-la, no PRD, aos critérios observáveis da seção 5 que a provam: primeiro render do servidor já na pele e no tema certos, faces das vozes entregues sem fonte não entregue no verificador, chrome do navegador tematizado, matriz de contraste no mínimo 4,5:1, e o card Deploy com seus quatro estados. 'Premium' vira o conjunto dessas ACs, e o QA não precisa opinar sobre gosto.

## Approved Source References

- .aioson/context/ui-spec-aioson-play-online.md
- .aioson/context/project.context.md
- .aioson/explorations/play-online-skins/inputs/user-prompts.md
- researchs/play-online-gap-audit-2026/summary.md
- .aioson/explorations/play-online-skins/runs/variant-a/report.md
- .aioson/briefings/painel-peles/solution-options.md
- .aioson/docs/feature-completeness-contract.md
- apps/core/prisma/schema.prisma
- apps/panel/lib/auth-actions.ts
- .aioson/context/qa-report-project-deploy-channel.md
- apps/panel/lib/theme.ts
- apps/portal/lib/theme.ts
- apps/panel/app/layout.tsx
- apps/panel/lib/session.ts
- apps/panel/middleware.ts
- apps/panel/components/features/UserMenu.tsx
- apps/panel/app/(panel)/settings/page.tsx
- apps/panel/i18n/messages/pt-BR.json
- .aioson/config.md
- .aioson/context/identity.md
- .aioson/briefings/project-deploy-channel/prototype-manifest.md
- apps/panel/components/features/Sidebar.tsx
- apps/panel/components/features/AppLauncherTile.tsx
- .aioson/rules/management-home-widgets.md
- apps/panel/app/globals.css
- apps/panel/tailwind.config.ts
- .aioson/context/dev-state.md
- apps/panel/components/features/DeployChannelCard.tsx
- apps/panel/components/features/DeployGateDialog.tsx
- apps/panel/components/features/GitHubConnectButton.tsx
- apps/portal/app/globals.css
- apps/portal/tailwind.config.ts
- apps/portal/app/page.tsx
- apps/portal/app/(portal)/layout.tsx
- apps/panel/lib/portal-actions.ts

## Findings

- F1 [pending-decision/high/blocking] (accepted) open-questions: A pergunta 1 recomenda manter claro como padrão para 'não reabrir o gate de UX'. Essa economia não existe: a pergunta 9 e a seleção da variant-a já obrigam a reescrever a seção de cor da ui-spec (ui-spec-aioson-play-online.md:79-80, 'cool slate, sem cores quentes'), porque a pele Aioson é quente por definição. Do gate sobra só a linha 'light mode default + dark toggle' em project.context.md:64. A ui-spec justifica o claro com 'maioria dos owners B2B prefere light em produtividade', sem fonte: é crença, não evidência. Do outro lado, a autoridade fixada pelo dono é tinta por padrão (inputs/user-prompts.md, item 3), o site aioson.com e o Play desktop já abrem em tinta, a pele Aioson declara tinta como padrão, e o pedido inicial foi 'visual mais premium já de primeira'. A síntese da auditoria (summary.md, decisão 2) recomenda tinta; o briefing recomenda claro. As duas recomendações saíram do mesmo processo e só o dono fecha.
- F2 [pending-decision/high/blocking] (accepted) proposed-solution: A pergunta 2 põe A (oito peles) e B (Aioson e Legado, seis atrás de sinalizador) como escolha de escopo. PROM-pp-02 e PROM-pp-03 estão como required e o verificador de fontes conta 11 promessas required; B rebaixa as duas para parcial, e o contrato de completude exige aprovação explícita do dono para rebaixar promessa required. O argumento de custo de B (fontes) é menor do que o briefing registra: com next/font, cada família declarada vira @font-face auto-hospedado e o arquivo só baixa quando um elemento renderizado usa a família, desde que preload seja false para as faces fora da pele padrão (preload true, que é o default, injeta link rel=preload e baixaria tudo). O custo real que sobra é o QA visual por combinação, e a exploração já mediu as dezesseis por contraste.
- F3 [pending-decision/high/blocking] (accepted) open-questions: A pergunta 3 oferece 'gravar a preferência no registro do usuário' como alternativa durável. Esse registro não existe: o schema não tem tabela de usuário. A identidade que o painel conhece é o ownerUserId do aioson.com em Installation (apps/core/prisma/schema.prisma:290-311, uma linha) e em OwnerSession (820-839, uma linha por sessão). Guardar por pessoa exigiria tabela nova chaveada pelo user_id do aioson.com. Além disso, MEMBER não alcança o painel hoje: checkWorkspaceMembership aprova só OWNER e ADMIN (apps/panel/lib/auth-actions.ts:614-616) e o QA do canal Projetos mantém isso aberto como QA-PDC-03, dependente da decisão 4 da auditoria. 'MEMBER escolhe?' não é desta feature: quem consegue entrar escolhe a própria, e quem entra é decisão do canal. Detalhe de encaixe: os cookies de sessão e de locale usam domain .PLAY_ONLINE_DOMAIN (apps/panel/lib/session.ts, apps/panel/middleware.ts); o de tema não, então com domínio configurado a preferência de tema é por host. O cookie de pele deve seguir o padrão dos outros dois.
- F4 [pending-decision/medium] (accepted) open-questions: O briefing diz três vezes que 'onde a pele é escolhida (Configurações ou topbar)' é escopo de produto, mas nenhuma das onze perguntas faz essa pergunta. Hoje o toggle de tema mora em apps/panel/components/features/UserMenu.tsx, na topbar, ao lado do LocaleSwitcher; a página Configurações (apps/panel/app/(panel)/settings/page.tsx) é uma pilha de cards com um card de formulário (Portal Dashboard). A exploração não tem superfície de escolha: a troca de pele na variant-a é um controle de bancada da exploração, não um seletor do produto, então o protótipo canônico precisa desenhar essa tela. O namespace settings existe nos bundles pt-BR e en; três cards da página (Portal Dashboard, SSH Deploy Key, Workspace) estão em pt-BR fixo, fora do i18n, e o seletor não deve repetir isso.
- F5 [gap/medium] (accepted) sources: O mapa de promessas não tem a promessa central da feature: o operador troca de pele e de tema dentro do painel. PROM-pp-05 registra a direção e PROM-pp-09 o padrão; nenhuma linha diz que a troca existe, com pré-visualização e volta ao padrão. As capacidades listadas em solution-options.md (trocar, pré-visualizar, aplicar, redefinir, alternar tema) ficam sem promessa de origem, e o CAP principal do PRD precisa de uma linha PROM para rastrear.
- F6 [gap/medium] (accepted) identified-gaps: A pergunta 9 diz que 'falta a palavra do dono por escrito' sobre o DNA como autoridade. Ela existe: inputs/user-prompts.md, item 3, registra verbatim 'O design system do meu projeto é: [caminho do DNA variant-d]', e a seleção da variant-a confirma. O que falta é a mecânica, e o briefing aponta parte dela para o lugar errado. A seção Visual system gate de .aioson/config.md diz que design_skill em branco resolve para interface-design, que nenhum agente escolhe skill, e que identity.md é a entrada do único sistema. O alvo então não é trocar aioson-play-os-ui por outro skill: é esvaziar o campo (ou gravar interface-design) e reextrair identity.md a partir da pele Aioson. O manifesto do protótipo aprovado do canal Projetos (.aioson/briefings/project-deploy-channel/prototype-manifest.md:5-6) continua ligado ao skill antigo como evidência histórica de um protótipo aprovado e não se edita.
- F7 [pending-decision/medium] (accepted) open-questions: A pergunta 4 recomenda que estado ativo da navegação e link de administrar visível entrem como acompanhantes e que o mobile vá para o briefing visual. O mapa diz outra coisa: PROM-pp-11 junta os quatro itens numa promessa só, com estado deferred. Se a recomendação for aceita, o mapa contradiz o PRD. A evidência de cada item está no relatório da run: Sidebar.tsx:39-52 sem aria-current e AppLauncherTile.tsx:105-111 escondendo o link até o hover; a quebra de linha mobile e os alvos por largura são comportamento de shell que o painel não tem (R1-D-21).
- F8 [pending-decision/medium] (accepted) open-questions: A regra do projeto management-home-widgets diz que, para o @refiner, um protótipo de domínio de gestão sem home com widgets de decisão é achado bloqueante, e o nó vq-000 do brain diz que regra do projeto vence o brain. A pergunta 8 classifica os widgets como out-of-scope e PROM-pp-06, promessa do dono, proíbe a pele de mudar composição. Regra e promessa colidem no protótipo canônico que esta feature precisa antes da aprovação. O verificador da exploração já avisou ('Home de gestão sem widgets de decisão') e o relatório respondeu com a razão. O dono precisa dizer qual das duas manda aqui, e a resposta fica registrada no manifesto do protótipo.
- F9 [ambiguity/low] (accepted) proposed-solution: O critério candidato 'A pele Legado reproduz o painel atual com as duas correções de contraste e nada mais' não é literalmente atingível. Toda pele vive no contrato, e o contrato obriga faces entregues, chrome tematizado e --foco; o painel de hoje não entrega fonte nenhuma (Inter e JetBrains Mono declarados em apps/panel/tailwind.config.ts, sem next/font). A Legado no relatório da run já tem vozes Inter, Georgia itálico e JetBrains Mono. Ou seja: a Legado vai renderizar Inter de verdade, terá anel de foco calibrado e seleção tematizada. Isso é mais do que 'duas correções'.
- F10 [risk/low] (accepted) risks: O risco 'Peso de fontes' e a pergunta 6 tratam as seis famílias como custo cumulativo na primeira carga. Não é o que next/font faz: cada família declarada vira @font-face auto-hospedado e o arquivo só é baixado quando um elemento renderizado usa a família. A exceção é o preload, true por padrão, que injeta link rel=preload para cada face e aí sim baixaria tudo. Com preload true só nas faces da pele padrão e false nas demais, uma pele inativa custa bytes de CSS, não de fonte.
- F11 [risk/medium] (accepted) risks: A colisão com o canal Projetos está confirmada no estado atual: .aioson/context/dev-state.md mostra project-deploy-channel na fase 4, in_progress, esperando o @qa; QA-PDC-02 e QA-PDC-03 são decisões do dono sem data; DeployChannelCard.tsx e apps/core/src/lifecycle/deploy.ts estão modificados na árvore de trabalho. A pergunta 11 recomenda 'depois do fechamento', mas o fechamento depende de decisões que podem demorar, e aí a migração de tokens fica presa a outra feature.
- F12 [gap/low] (accepted) proposed-solution: O critério 'nenhuma cor literal sobrevive fora dos blocos de pele' está sem medida. Medido nesta sessão em apps/panel/app e apps/panel/components: quatro ocorrências. Duas são dado, não estilo (o default #22c55e da cor do portal em settings/page.tsx:130,133). Duas são estilo: DeployGateDialog.tsx:290 usa text-[rgb(17_24_39)] no botão do gate (R1-D-26) e GitHubConnectButton.tsx:35 usa bg-[#24292f], o preto de marca do GitHub. Sem lista de exceções, o critério ou reprova o botão do GitHub ou é ignorado.
- F13 [pending-decision/medium] (accepted) context: O contexto afirma que 'o portal do cliente é outro sistema' e trata PortalConfig.primaryColor como a cor dele. Medido nesta sessão, é o contrário: o portal é uma cópia do mesmo sistema. apps/portal/app/globals.css tem os mesmos blocos de token do painel com os mesmos valores (o diff é só os comentários e o bloco de movimento reduzido, que o portal não tem), apps/portal/tailwind.config.ts é o mesmo mapa de cores, apps/portal/lib/theme.ts lê um cookie de mesmo nome (aioson_theme) e apps/portal/app/layout.tsx põe data-theme no html. E primaryColor não pinta nada: o portal lê portalConfig só para companyName (layout.tsx:28, page.tsx:29). Quem pinta o portal é essa cópia do navy e verde. A consequência é o oposto do que o briefing registra: no dia em que o painel migrar para slots, o portal não fica 'com outro sistema', fica com o sistema aposentado, e é ele que o cliente final vê. O destino de apps/portal é a decisão 9 da auditoria (absorver, estacionar ou aposentar), mas a divergência acontece com ou sem essa decisão.
- F15 [gap/low] (accepted) open-questions: A pergunta 5 pergunta o que fazer com PortalConfig.primaryColor e oferece 'retirar, já que nenhum consumidor foi encontrado'. Com a medição desta sessão a pergunta muda de dono: o campo é gravado por um input de cor sem validação (settings/page.tsx:124-133, portal-actions.ts:8-19) e não pinta nada, enquanto quem pinta o portal são os tokens copiados. Retirar coluna é migração de banco, e o destino do portal é a decisão 9 da auditoria; decidir isso dentro de uma feature de peles seria escolher pelo dono numa questão maior.
- F14 [ambiguity/low] (accepted) sources: PROM-pp-04, 'o painel parece premium desde a primeira abertura', é required e não tem como ser provada como está: 'parece premium' não é observável. O nó vq-026 diz que numa superfície de operação o eixo premium é familiaridade e precisão, e vq-021 nomeia o piso de craft que vale para ela: face entregue, sistema de acabamento tokenizado, chrome tematizado.

## Applied Changes

- context: text changed
- proposed-solution: text changed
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
