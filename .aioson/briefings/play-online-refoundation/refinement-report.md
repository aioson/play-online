# Refinement Report — play-online-refoundation

- Source briefing: .aioson/briefings/play-online-refoundation/briefings.md
- Feedback: .aioson/briefings/play-online-refoundation/refinement-feedback.applied-round1.json
- Source hash: e698e3be7772e17d22456a4ea9f24108e7951981e3ee2819b47781f7f061098c
- Applied hash: dd24837bb182b9f83d7c31715e849ce2712a22c44554078f6337fa84b07d48e4
- Status: applied
- Round: 1
- Next action: build_prototype
- Approved review authority: binding

## Approved Review Decisions

- F1 [structured_selection] proposed-solution: confirm-option-e — Confirmar Option E — dois canais, desktop-IDE first
- F2 [structured_selection] open-questions: absorb-managed-dbs — Absorver bancos gerenciados; congelar o resto
- F3 [structured_selection] themes: workspace-triggered-pull — Pull disparado por membro do workspace
- F4 [structured_selection] open-questions: guided-manual-first — Guia assistido primeiro
- F5 [structured_selection] open-questions: rate-limit-login — Rate-limit no login/API do painel; 2fa-optional — 2FA opcional (TOTP)
- F6 [structured_selection] open-questions: park-draft — Estacionar como draft
- F7 [structured_selection] context: confirm-alignment-trigger — É o alinhamento ao modelo
- F8 [structured_selection] proposed-solution: prototype-not-applicable — Declarar not_applicable
- F9 [legacy_recommendation] identified-gaps: legacy-recommendation — Antes do PRD, rodar a suite completa (pnpm typecheck && pnpm build && pnpm test) e registrar o resultado; rotear a árvore suja para @committer junto com a decisão F2 (a disposição escolhida define o que entra no commit).
- F10 [legacy_recommendation] open-questions: legacy-recommendation — Logo após a âncora confirmada, @analyst faz um passe de evidência curto no repo aioson-com (workspaces/members/roles: o que existe de API e schema) e registra no requirements do PRD; a pesquisa fresca researchs/agency-client-deploy-2026/summary.md entra como fonte do PRD.
- F11 [legacy_recommendation] problem: legacy-recommendation — Padronizar a taxonomia de personas no Problem: (1) dono do produto = quem refunda (decisor); (2) dono do negócio/agência = desenvolve no Play desktop, colabora via workspace, publica; (3) cliente final = contrata o VPS, opera o painel, instala do marketplace. Uma frase por persona no JTBD basta.

## Approved Source References

- .aioson/briefings/play-online-refoundation/briefings.md
- .aioson/briefings/play-online-refoundation/solution-options.md
- apps/core/src/install-wizard/marketplace-client.ts
- .aioson/context/architecture-auth-hierarchy.md
- .aioson/plans/dokploy-inspired-paas/manifest.md
- apps/core/src/database-services/provisioner.ts
- .aioson/context/noises/dokploy-inspired-paas.md
- researchs/agency-client-deploy-2026/summary.md
- .aioson/plans/aioson-play-online/manifest.md
- .aioson/briefings/config.md
- .aioson/context/spec-aioson-play-online.md

## Findings

- F1 [pending-decision/high/blocking] (accepted) proposed-solution: A âncora da refundação está com evidência forte mas sem confirmação formal. As duas mensagens do dono em 01/set descrevem a Option E (dois canais: marketplace build + Git deploy com desktop como IDE, mais o andar agência→cliente), e ambos os canais do núcleo já estão QA-approved no repo (apps/core/src/install-wizard/marketplace-client.ts com checksum SHA-256; espinha GitHub deploy com DeployLog/rollback). O briefing trata a descrição como evidência, não aprovação — Product não pode escrever o PRD sem a âncora cravada.
- F2 [pending-decision/high/blocking] (accepted) open-questions: A PaaS em voo (dokploy-inspired-paas) está com fases 3–7 apenas em evidência unitária, 28 itens abertos na fila de impacto (regenerada em 01/set) e trabalho não-commitado na árvore (delivery:parity acusa 33 arquivos fora do git). Sem disposição declarada, a árvore segue carregando trabalho sem dono e o workflow pode rotear sessões futuras pra feature antiga.
- F3 [pending-decision/high] (accepted) themes: O mecanismo da publicação direta agência→cliente (PROM-14) é a maior peça net-new. Pesquisa fresca (researchs/agency-client-deploy-2026/) mapeou o prior art: Dokploy Cloud usa control plane → data plane via SSH; DeployHQ usa push central. O Play Online tem uma vantagem estrutural: o painel já roda NO VPS do cliente com pipeline git deploy pronto, e o design de auth-hierarchy (Gates A/B/C) já dá a membros do workspace permissão de deploy. Não bloqueia o PRD do núcleo se o andar agência→cliente for fase própria (condição 3 da recomendação).
- F4 [pending-decision/medium] (accepted) open-questions: Onboarding DNS (PROM-11): o wizard já valida propagação DNS, mas o token Cloudflare atual serve só ao challenge de certificado — criar registro é capacidade nova. O procedimento 'pego o IP e aponto no Cloudflare' precisa de formato definido.
- F5 [pending-decision/medium] (accepted) open-questions: 'Precisa ser seguro' (PROM-12) promove a decisão deferida da v1 (CAPTCHA/rate-limit/2FA, owner @architect) a requisito. Falta escolher o que entra no primeiro PRD do cenário cliente-VPS — o painel é a porta de entrada do VPS inteiro (risco 7 do briefing original).
- F6 [pending-decision/medium] (accepted) open-questions: Com a IDE declarada no Play desktop (PROM-09), o briefing play-online-studio (draft de 28/mai, nunca aprovado) perde a premissa central de urgência. Ele segue no registry como draft e precisa de destino declarado para não virar a quarta identidade pendurada.
- F7 [pending-decision/low] (accepted) context: O gatilho formal da refundação (OQ 1) está parcialmente respondido: o dono descreveu o modelo-alvo, mas não disse se o gatilho é só 'alinhar o produto ao modelo' ou se há motivação adicional (rumo da PaaS, cliente real novo).
- F8 [pending-decision/medium/blocking] (accepted) proposed-solution: O gate de aprovação exige protótipo ou declaração prototype: not_applicable. Esta refundação é um artefato de posicionamento: as superfícies do núcleo (dashboard, wizard, deploy, domínios) já existem QA-approved como baseline visual, e cada PRD de camada terá seu próprio passe visual. Um protótipo aqui não teria contrato novo pra fixar.
- F9 [gap/medium] (accepted) identified-gaps: A última evidência verde do acervo é de 04/jun (spec: 403 testes core + typecheck workspace-wide). A refundação assume esse acervo como fundação da Option E sem confirmação fresca — e a árvore tem 33 arquivos não-commitados que podem ter quebrado algo.
- F10 [gap/low] (accepted) open-questions: PROM-13 (workspace com colaboradores) depende do que já existe implementado no repo aioson-com versus o que é só design no architecture-auth-hierarchy.md. O briefing registra a dúvida (OQ 12) mas ninguém tem a resposta ainda.
- F11 [ambiguity/medium] (accepted) problem: O briefing usa três personas com nomes próximos: 'dono do produto' (JTBD do Problem), 'dono do negócio/agência' (quem desenvolve e publica) e 'cliente' (quem contrata o VPS e opera o painel). Nos Themes 7-8 os papéis estão claros, mas o JTBD do Problem ainda fala só com o 'dono (orquestrador do produto)' — Product pode tropeçar ao derivar atores.

## Applied Changes

- context: text changed
- problem: text changed
- proposed-solution: text changed
- themes: text changed
- identified-gaps: text changed
- sources: text changed
- open-questions: text changed
- additional-files: text changed

## Skipped Changes

- None

## Unresolved Comments

- None

## Blocking Items

- None
