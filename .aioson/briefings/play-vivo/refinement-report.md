# Refinement Report — play-vivo

- Source briefing: .aioson/briefings/play-vivo/briefings.md
- Feedback: .aioson/briefings/play-vivo/refinement-feedback.applied-round1.json
- Source hash: f1dab6b7c6e4e9fe3beb95fe51a9fd6332b47f648574fd709872b140694cc937
- Applied hash: 1bd555322e639f12fd2068f5754922a43a5dc6bd5e53ecb199863ba4b72c3d57
- Status: applied
- Round: 1
- Next action: build_prototype
- Approved review authority: binding

## Approved Review Decisions

- F1 [structured_selection] proposed-solution: marca-passo — Marca-passo (uma batida por minuto) | rationale: Lembro que usei o horizon no laravel, daí apontei um cron para o schedule:run e isso fez com que pudesse colocar inteligencia no laravel daí por endiante a criatividade é que conta é basicamente isso e o horizon quem mantinha aberto era o supervisor agora imagine isso tudo funcionando no play online?
- F2 [structured_selection] themes: ondas-1-2 — Ondas 1 e 2 juntas
- F3 [structured_selection] open-questions: comandos-permitidos — Comandos de uma lista permitida | rationale: Se inspire nos jobs e queue do laravel
- F4 [structured_selection] themes: cada-instancia — Cada instalação roda as suas
- F5 [structured_selection] problem: dono-hospedado — Sim, é um dono hospedado
- F6 [legacy_recommendation] risks: legacy-recommendation — Acrescentar aos riscos e levar ao PRD como restrição: alvos HTTP bloqueiam loopback, faixas privadas e endereços de metadados de nuvem, exceto a porta do próprio app; o cliente final nunca informa URL livre, só aciona rotas que o app expõe pelo SDK.
- F7 [structured_selection] themes: irmao-no-desktop — Feature irmã no repositório do desktop
- F8 [legacy_recommendation] themes: legacy-recommendation — Registrar na Onda 1 como restrição para o @architect: a batida dos tenants vem do operador (por exemplo, o reconciliador chamando o tick de cada contêiner) ou de um laço interno do core; tenant suspenso não bate e suas agendas ficam pausadas com motivo visível; a queda do reconciliador gera aviso ao operador. | rationale: O agente @architect do AIOSON?
- F9 [legacy_recommendation] identified-gaps: legacy-recommendation — Acrescentar uma lacuna de retenção para o @product decidir no primeiro PRD; padrão sugerido de 90 dias, como a auditoria, com possibilidade de prazo menor para execuções de cliente final.
- F10 [structured_selection] identified-gaps: primeiro-prd-mais-celular — Telas do primeiro PRD + celular
- F11 [structured_selection] open-questions: planejar-ja — Planejar já, implementar depois dos QAs
- F12 [legacy_recommendation] themes: legacy-recommendation — Registrar na Onda 3: credenciais de canal ficam cifradas por instalação, no molde da Conexão LLM; no modo hospedagem o operador decide se oferece um bot compartilhado ou se cada conta conecta o seu.

## Approved Source References

- .aioson/briefings/play-vivo/briefings.md
- researchs/agent-scheduling-2026/summary.md
- apps/core/src/audit/retention-cron.ts
- .aioson/briefings/play-vivo/solution-options.md
- .aioson/briefings/play-vivo/expansion-scout.md
- .aioson/docs/integrations/ecossistema-play-online.md
- .aioson/context/prd-play-online-refoundation.md
- researchs/play-online-gap-audit-2026/summary.md
- .aioson/context/done/MANIFEST.md
- .aioson/context/prd-aioson-play-online.md
- .aioson/context/done/play-online-cloud/prd-play-online-cloud.md
- apps/core/src/caddy/admin-client.ts
- apps/core/src/api/server.ts
- apps/hosting/src/reconciler.ts
- .aioson/context/identity.md
- .aioson/context/features.md
- apps/hosting/prisma/schema.prisma

## Findings

- F1 [pending-decision/high/blocking] (accepted) proposed-solution: A promessa PROM-07 ("usar o cron do próprio Linux para manter todo o sistema do Play vivo") foi lida pelo briefing como marca-passo: uma batida por minuto que acorda o Play, com a lista do que deve rodar no banco. O próprio briefing registra que essa leitura não foi confirmada (pergunta aberta 5). A Onda 1 inteira depende dela: com marca-passo, o modelo de dados é tabela de agendas e execuções; com uma linha de crontab por agenda, o painel passa a editar o crontab e o histórico vira leitura de log.
- F2 [pending-decision/high/blocking] (accepted) themes: O briefing é um guarda-chuva de sete ondas, e o caminho seguinte é um PRD do @product. Sem dizer qual onda o primeiro PRD cobre, o @product ou escreve um PRD gigante com capacidades de ondas que ainda dependem de perguntas abertas, ou escolhe o recorte sozinho. O valor visível da Onda 1 sozinha é pequeno (conserta dívida interna); a prova de valor real é o atendimento rodando /api/cron/process-queue numa VPS, que é Onda 2.
- F3 [pending-decision/high] (accepted) open-questions: A decisão D2 colocou jobs genéricos de servidor no escopo. A refundação tem a invariante RULE-refound-04 ("o painel não embute IDE/terminal de desenvolvimento", .aioson/context/prd-play-online-refoundation.md:134). Um job de servidor não é terminal interativo, mas executa comando no host; sem uma emenda escrita, o PRD da Onda 4 viola uma regra aprovada ou derruba a promessa. Não bloqueia o primeiro PRD se ele cobrir só as Ondas 1 e 2.
- F4 [ambiguity/medium] (accepted) themes: A Onda 6 promete que o mesmo app no desktop e na VPS "nunca executa a mesma agenda duas vezes". Mas cada instalação tem banco próprio (SQLite no desktop; banco por app no Online, feature banco-do-app) e a sincronização desktop↔online está fora de escopo (.aioson/context/prd-aioson-play-online.md:55). Duas instâncias rodando process-queue cada uma contra a própria fila não é duplicação. Executor único só importa quando as duas compartilham estado ou uma conta externa (o mesmo número de WhatsApp, a mesma lista de pacientes).
- F5 [ambiguity/medium] (accepted) problem: O briefing trata o cliente da hospedagem como um público da Onda 5, ao lado do usuário final de app. Mas no modo hospedagem cada conta recebe um Play inteiro com o painel sem modificação (.aioson/context/done/play-online-cloud/prd-play-online-cloud.md); esse cliente é o dono de um Play hospedado. Ele usaria as mesmas telas de automação e aviso do dono (Onda 4), com cota pelo plano, e não o SDK de agendas do usuário final.
- F6 [risk/high] (accepted) risks: Os riscos não cobrem requisição forjada a partir da VPS (SSRF). Automações do dono (Onda 4) e agendas de cliente final (Onda 5) com alvo HTTP rodam na própria VPS, onde a API de administração do Caddy escuta em http://127.0.0.1:2019 (apps/core/src/caddy/admin-client.ts:80) e o core em 127.0.0.1:5181 (apps/core/src/api/server.ts:12-14). Uma agenda que aponte para o Caddy pode reconfigurar o proxy de todos os apps.
- F7 [gap/medium] (accepted) themes: A Onda 2 diz que o cron do Canvas do desktop passa a honrar a mesma declaração do manifest. Esse código mora em outro repositório (C:\dev\aioson-play, src-tauri/src/integrations.rs, que hoje só entende interval: e fixed:). Um PRD deste repositório não entrega código do desktop, e RULE-refound-01 exige o mesmo contrato nos dois lados.
- F8 [gap/medium] (accepted) themes: No modo hospedagem, cada conta roda a imagem de release sem modificação num contêiner sem cron. A Onda 1 só cita o reconciliador do operador (apps/hosting/src/reconciler.ts:60) como "ponto natural" da batida; não diz o que acontece com tenant suspenso nem com a batida quando o reconciliador cai.
- F9 [gap/low] (accepted) identified-gaps: O expansion-scout aponta que o histórico de execuções é imutável e cresce sem fim, mas o briefing não tem lacuna nem pergunta sobre retenção. Agendas de cliente final rodando a cada minuto geram centenas de milhares de linhas por mês numa VPS pequena.
- F10 [pending-decision/medium] (accepted) identified-gaps: A aprovação do briefing exige um protótipo das telas (G7). Há identidade de projeto (.aioson/context/identity.md, Tinta & Ouro) e oito peles, então não é preciso criar sistema visual. Falta decidir quanto prototipar agora: as sete ondas somam mais de dez telas, e várias dependem de perguntas abertas.
- F11 [pending-decision/medium] (accepted) open-questions: A pergunta 17 pergunta se a Onda 1 começa já ou depois de fechar o que está aberto: play-online-refoundation com QA reprovado, project-deploy-channel qa_failed e gateway-ia-central na fase 1 de 4 (.aioson/context/features.md). Escrever o PRD não carrega a fila de implementação; implementar em paralelo sim.
- F12 [gap/low] (accepted) themes: A Onda 3 lista os canais (push, Telegram, WhatsApp) mas não diz onde ficam as credenciais deles (chaves VAPID do push, token do bot, credencial do provedor de WhatsApp) nem quem é dono do bot no modo hospedagem. O Play já guarda segredos de provedor cifrados na Conexão LLM (apps/hosting/prisma/schema.prisma, modelo LlmConnection).

## Applied Changes

- context: text changed
- problem: text changed
- proposed-solution: text changed
- themes: text changed
- risks: text changed
- identified-gaps: text changed
- open-questions: text changed

## Skipped Changes

- None

## Unresolved Comments

- None

## Blocking Items

- None
