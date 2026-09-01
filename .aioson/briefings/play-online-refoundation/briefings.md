---
slug: play-online-refoundation
created_at: 2026-09-01
updated_at: 2026-09-01
prototype: not_applicable
source_plans: ["plans/auth-online-subdomain.md", ".aioson/briefings/aioson-play-online/briefings.md", ".aioson/briefings/play-online-studio/briefings.md", ".aioson/briefings/dokploy-inspired-paas/briefings.md", ".aioson/plans/aioson-play-online/manifest.md", ".aioson/plans/dokploy-inspired-paas/manifest.md"]
---

# Briefing — Refundação da ideia total do AIOSON Play Online

## Context

O AIOSON Play Online acumulou, entre maio e julho de 2026, **quatro camadas de planejamento sucessivas e não-reconciliadas**:

1. **`aioson-play-online` (21/mai — implementada).** A fundação: painel admin opensource, single-tenant por VPS, que publica apps AIOSON do marketplace como sites online — mesmo manifest do desktop, runtime PM2 + Caddy + Node no lugar do Tauri. Estado real: Phases 1–6 QA-approved (runtime core, Caddy proxy, painel, wizard, manifest v2, SDK embedded auth). Phase 7 (Hostinger 1-click) nunca executada — external-blocked. Entre 25–28/mai o produto ganhou, fora do plano fasado original, deploy via GitHub (OAuth + `DeployLog` + redeploy com rollback), Caddy multi-domínio e o `apps/portal` (site público + `/dashboard`).

2. **`play-online-studio` (28/mai — draft, NUNCA aprovado, sem PRD).** Transformar o painel em studio de desenvolvimento assistido por IA: terminal web (node-pty + xterm.js + WebSocket) rodando harnesses (Claude Code, Codex, Gemini, opencode) dentro do painel, ambiente `dev.dominio.com` com promoção 1-clique pra produção, multi-site com DNS Cloudflare automático, `auth.dominio.com` bundled. Mecanismo provado no desktop Tauri; nunca tentado no web.

3. **`dokploy-inspired-paas` (03/jun — aprovada, PRD gerado, implementação em voo).** Evoluir para PaaS híbrida inspirada no Dokploy: Docker como runtime paralelo ao PM2, modelo Project → Environment → Service, deploy genérico via Git com build auto-detectado, bancos gerenciados, proxy/SSL unificados. Estado real do plano de 7 fases: Fases 1–2 `done_with_concerns`, Fases 3–7 apenas `in_progress_with_unit_evidence`. A fila de impacto (`noises/dokploy-inspired-paas.md`, regenerada em 01/set) tem 28 itens abertos e 0 resolvidos; há trabalho não-commitado na árvore (área de projetos no painel, `docker/`, artefatos de runtime).

4. **`plans/auth-online-subdomain.md` (08/jul — planejado, deferido).** Auth multi-máquina: hospedar o próprio `aioson-auth` no VPS como `auth.dominio.com` (mesmo binário, deploy diferente), hierarquia aioson.com → Play Online → apps, registro delegado (`auth:users:manage`), staff logando sem conta aioson.com. Depende do `architecture-auth-hierarchy.md` (Gates A/B/C aprovados). Não executado.

**Trigger:** em 01/set/2026 o dono pediu revisão dos planos antigos "para refazermos a ideia total para o aioson play online". Na mesma sessão, o dono verbalizou o modelo-alvo que orienta a refundação: **o Play desktop é a IDE** onde os apps próprios são desenvolvidos e publicados via Git — "o git é a ponte para o deploy" — enquanto **apps oficiais e de terceiros** aparecem no painel pelo **marketplace usando o build publicado**, "a forma que funciona hoje no aioson-play". No review round 1 (01/set/2026) o dono confirmou o gatilho da refundação: alinhar o produto exatamente a esse modelo declarado (F7 — sem motivação adicional). O modelo de dois canais é declaração direta do dono (PROM-08/PROM-09).

Em segunda mensagem na mesma sessão, o dono completou o **cenário de negócio** (PROM-10..PROM-14): o **cliente contrata um VPS**, o Play Online é instalado nele e o cliente gerencia os deploys "igual aos exemplos dos outros softwares que fazem isso, **porém somente para os projetos do Play**"; o onboarding inclui o procedimento completo de apontar o **IP do VPS no Cloudflare** para o domínio/subdomínio "e funcionar"; "**precisa ser seguro**"; apps oficiais/terceiros têm **instalar e atualizar igual é no Play**; o **dono do negócio** (dev/agência, dono do Play desktop e do Online) implementa os softwares e faz **deploy pelo Git**; pelo sistema de **workspace/projetos no dashboard do aioson.com** ele pode **adicionar usuários** que trabalharão no projeto; e ao publicar, **publica diretamente para o cliente**. O dono pediu explicitamente que "isso tudo seja pensado e validado".

## Problem

**JTBD do dono (orquestrador do produto):**

> Quando as visões sucessivas do Play Online se acumulam sem reconciliação — uma fundação pronta, um studio sonhado, uma PaaS pela metade e uma camada de auth deferida — quero refundar a ideia total num único posicionamento claro, para que cada peça existente seja absorvida, estacionada ou descartada de forma explícita e o desenvolvimento volte a ter um norte único.

**O que não funciona hoje (concreto):**

- O produto responde "o que é o Play Online?" de três jeitos diferentes: *host de apps AIOSON* (construído), *studio de dev com IA* (draft parado), *PaaS genérica* (metade construída).
- A open question #1 do briefing da PaaS ("PaaS híbrida AIOSON-first ou paridade progressiva com Dokploy?") nunca foi respondida — e os riscos #1 e #2 daquele briefing (perder o foco do diferencial AIOSON; apps AIOSON virarem minoria) se materializaram no rumo da implementação.
- A implementação da PaaS está sem sinal de saúde: fases 3–7 com evidência apenas unitária, 28 itens de impacto abertos, trabalho não-commitado. Não há critério registrado para decidir se ela continua, congela ou é absorvida.
- Hostinger 1-click (a aposta de distribuição da v1) nunca saiu do papel; a promessa de distribuição está órfã.

**Quem sente a dor:** o dono do produto (norte de desenvolvimento e custo de manutenção de superfícies duplicadas) e, por consequência, os públicos das três visões — dono de app AIOSON, dev que quer publicar projetos genéricos, orquestrador que quer desenvolver com IA no próprio VPS.

**Taxonomia de personas (padronizada no review round 1 — F11):**

1. **Dono do produto** — quem refunda e decide (orquestrador do AIOSON Play/Online).
2. **Dono do negócio / agência** — desenvolve os softwares no Play desktop (a IDE), colabora via workspace/projetos do aioson.com e publica para os clientes.
3. **Cliente final** — contrata o VPS, opera o painel do Play Online e instala/atualiza apps do marketplace.

## Proposed solution

Refundar a ideia por **decisão de âncora, não por acréscimo**: escolher uma identidade única entre formas materialmente distintas e derivar dela a disposição de cada camada existente (absorver / estacionar / matar — sempre explícito, nunca por omissão).

**Princípios da refundação:**

1. **Uma frase-identidade.** A ideia refeita precisa responder "o que é o Play Online?" em uma frase; tudo que não servir à frase sai do núcleo.
2. **Acervo é evidência, não âncora.** O código QA-approved (Phases 1–6 + deploy GitHub + portal) e a PaaS parcial entram como ativos a canibalizar caso a caso; a ideia não se dobra ao sunk cost. (Postura confirmada no review round 1 pela âncora E + F2: canais QA-approved como fundação; PaaS parcial canibalizada caso a caso.)
3. **Disposição explícita do voo atual.** A PaaS em andamento recebe um destino declarado (terminar núcleo mínimo / congelar / absorver) independente da âncora escolhida.
4. **Golden rule preservada:** projeto pequeno, solução pequena — fusões só entram com recorte declarado.

**Formas candidatas** (detalhadas em `solution-options.md`; **âncora E confirmada pelo dono no review round 1**):

- **A — Voltar ao núcleo apps AIOSON:** host curado do marketplace; PaaS genérica morre; Docker vira detalhe interno (bancos gerenciados p/ apps AIOSON).
- **B — Studio-first:** o diferencial nunca tentado vira o coração — desenvolver com IA no próprio VPS sobre a espinha de deploy que já existe.
- **C — PaaS enxuta:** terminar apenas o core loop da PaaS (Git → build → deploy → domínio → webhook) e posicionar como PaaS simples; apps AIOSON viram um tipo de serviço.
- **D — Plataforma AIOSON-first em camadas:** núcleo = o que está pronto (apps AIOSON + deploy Git); PaaS reduzida ao mínimo que serve esse núcleo; studio como fase-diferencial; hierarquia de auth como camada transversal.
- **E — Dois canais, desktop-IDE first (ÂNCORA CONFIRMADA — review round 1, 01/set/2026):** o painel online tem exatamente dois canais de entrada — **marketplace build** (apps oficiais e de terceiros aparecem no painel e instalam pelo build publicado, como hoje no aioson-play desktop; Git não participa) e **Git deploy** (apps do próprio dono, desenvolvidos no Play desktop como IDE e publicados via repo — "o git é a ponte para o deploy"). Sem IDE embutida no painel; PaaS genérica fora do núcleo.

Ambos os canais da Option E já estão construídos e QA-approved na v1: canal marketplace = `marketplace-client` (download do build de `aioson.com` com verificação SHA-256) + wizard + pipeline install/update (porta → `.env` → npm ci/build → PM2 → Caddy; `LifecycleUpdate` com backup-rollback) + manifest v2 (`targets: ["vps"]`, `vps_partial`); canal Git = espinha GitHub deploy (OAuth + `DeployLog` + redeploy com rollback). A âncora E foi **confirmada pelo dono no review round 1** (F1). Protótipo: **not_applicable** (F8) — briefing de posicionamento; o baseline visual é o painel v1 QA-approved e cada PRD de camada terá seu passe visual próprio.

A segunda mensagem do dono adiciona à Option E o **andar de cima do canal Git**: o fluxo agência→cliente. O dev/agência trabalha em **workspace/projetos do aioson.com** (modelo já desenhado no `architecture-auth-hierarchy.md`, Gates A/B/C: Project com owner + members com roles; co-admin convidado pode instalar apps, deployar e configurar; vínculo `aioson_play_id ↔ workspace` com membros ganhando acesso ao Play do cliente), adiciona colaboradores, e **publica diretamente no VPS do cliente**. Mecanismo da publicação direta **decidido no review round 1 (F3): pull disparado por membro do workspace** — o painel do cliente expõe o gatilho de deploy autorizado e a agência, como membro do workspace vinculado, dispara o pipeline git existente; sem transporte novo nem chaves SSH centralizadas. Onboarding DNS e segurança decididos nos Themes 7–8 (F4/F5).

## Themes

### Theme 1 — Identidade e posicionamento (decisão-âncora)
A escolha entre A/B/C/D (ou uma quinta forma do dono). Define público primário, promessa e o que o marketplace/`aioson.com` passa a exibir. É a decisão da qual todas as outras derivam.

### Theme 2 — Disposição do acervo construído
Inventário decisório sobre o que está QA-approved: runtime core, Caddy, painel, wizard, manifest v2, SDK embedded auth, deploy GitHub, portal. Para cada peça: absorvida no núcleo, estacionada ou aposentada.

### Theme 3 — Destino da PaaS em voo
Fases 3–7 parciais, 28 itens de impacto abertos, trabalho não-commitado. **Decidido no review round 1 (F2):** absorver os **bancos gerenciados** (provisioner com rollback H-01 corrigido e testado) a serviço dos dois canais; **congelar o restante** em branch/tag documentado e fechar a fila de impacto. Ação operacional: rotear a árvore suja para @committer junto com o congelamento.

### Theme 4 — Studio de IA: dentro ou fora
O mecanismo é provado no desktop; o transporte web (node-pty + WebSocket) é a peça net-new. O modelo declarado pelo dono em 01/set (PROM-09) coloca a IDE no **Play desktop** — o que provavelmente superseda o studio-no-painel como premissa do núcleo. **Decidido no review round 1 (F6):** o briefing `play-online-studio` fica **estacionado como draft** — recuperável, sem compromisso de roadmap.

### Theme 5 — Auth multi-máquina como camada transversal
`auth.dominio.com` (mesmo binário, deploy VPS) + hierarquia aioson.com → Play Online → apps + registro delegado. Serve a qualquer âncora; decidir se entra na ideia total como base ou segue plano deferido.

### Theme 6 — Distribuição e público
Hostinger 1-click (nunca executado), script standalone (`curl … | sh`), opensource MIT, pt-BR/Brasil-first. A âncora escolhida redefine qual canal importa primeiro.

### Theme 7 — Onboarding do cliente: VPS → DNS → HTTPS, com segurança explícita
O procedimento ponta-a-ponta declarado pelo dono (PROM-11/PROM-12): cliente contrata o VPS → instala o Play Online → pega o **IP do VPS** → aponta no **Cloudflare** o domínio/subdomínio → "funcionar". **Formato decidido no review round 1 (F4): guia assistido primeiro** — o painel mostra o IP do VPS, instrui a criação do registro no provedor DNS e valida a propagação com o validador do wizard (funciona com qualquer DNS); criação automática via API Cloudflare fica como evolução opcional. **Segurança decidida (F5):** **rate-limit no login/API + 2FA opcional (TOTP)** entram como requisito do primeiro PRD; CAPTCHA e IP allowlist ficam de fora por ora.

### Theme 8 — Workspace/projetos no aioson.com + publicação direta para o cliente
O andar de cima do canal Git (PROM-13/PROM-14): o dev/agência adiciona **usuários/colaboradores** ao projeto pelo dashboard do aioson.com e, ao publicar, **publica diretamente no VPS do cliente**. Prior art forte: `architecture-auth-hierarchy.md` (Gates A/B/C) já desenha Project/workspace com members+roles, co-admin com poder de instalar/deployar e o vínculo `aioson_play_id ↔ workspace`. **Mecanismo decidido no review round 1 (F3): pull disparado por membro do workspace** — o Play Online do cliente expõe o gatilho de deploy autorizado; a agência (membro do workspace vinculado com permissão de deploy) dispara o pipeline git existente remotamente. Sem transporte novo, sem chaves SSH centralizadas (prior art: `researchs/agency-client-deploy-2026/summary.md`). O que precisa nascer: o vínculo workspace↔installation implementado, o modelo de autorização do gatilho e a trilha de auditoria no destino.

## Risks

1. **[Value] Refundação virar re-litígio infinito.** Sem decisão de âncora registrada, esta vira a quarta visão empilhada sobre as três anteriores. Mitigação: este briefing só avança com a Open Question 2 respondida pelo dono.
2. **[Value] Paridade Dokploy matar o diferencial AIOSON.** Risco herdado do briefing da PaaS, ainda vivo: competir por checklist com ferramenta madura (Dokploy/Coolify) em vez de pelo que só o ecossistema AIOSON tem.
3. **[Feasibility] Sunk cost enviesar a âncora.** O acervo QA-approved pode puxar a decisão para "continuar como está" mesmo se a ideia certa for outra. Mitigação: princípio 2 (acervo é evidência, não âncora).
4. **[Feasibility] PaaS em voo apodrecer durante a rediscussão.** Trabalho não-commitado + 28 itens abertos degradam a cada semana de indecisão. Mitigação: Theme 3 tem destino declarado mesmo antes do PRD novo.
5. **[Usability] Fusão sem recorte exceder o produto.** Somar PaaS + studio + apps AIOSON + auth num único MVP contradiz "small project, small solution". Mitigação: qualquer opção composta (D) exige recorte fase-a-fase explícito no PRD.
6. **[Viability] Custo de superfícies duplicadas.** PM2+Docker, desktop+web, três públicos — cada dualidade mantida é manutenção perpétua para um produto single-owner opensource.
7. **[Feasibility/Safety] Publicação direta no VPS do cliente é superfície de confiança.** O dev/agência publicando direto em produção de terceiro exige modelo de autorização explícito (vínculo workspace↔installation), integridade do artefato publicado e auditoria no destino; sem isso vira canal de supply-chain. O "precisa ser seguro" do dono se aplica dobrado aqui.
8. **[Usability/Value] Dois atores no mesmo produto.** Dev/agência (workspace, publica) × cliente final (opera o painel, instala do marketplace): papéis mal separados geram confusão de permissão e de responsabilidade — o painel v1 é single-owner; o modelo de co-admin do auth-hierarchy precisa cobrir essa separação sem virar RBAC completo.
9. **Custo de não fazer:** manter três identidades meio-construídas — o produto não fecha promessa nenhuma, e a comparação com Dokploy/Coolify/Railway expõe a lacuna.

## Identified gaps

- **Gatilho da refundação** — ✔ Resolvido (review round 1, F7): o gatilho é alinhar o produto ao modelo declarado; sem motivação adicional.
- **Identidade-âncora** — ✔ Resolvido (review round 1, F1): **Option E confirmada** — dois canais, desktop-IDE first.
- **Disposição do trabalho em voo** — ✔ Resolvido (review round 1, F2): absorver bancos gerenciados; congelar o resto em branch/tag documentado. Resta executar (@committer + fechar fila de impacto).
- **Público primário reconfirmado** — ✔ Resolvido pela âncora E + taxonomia F11: dois papéis complementares — **dono do negócio/agência** (desenvolve e publica) e **cliente final** (opera o painel).
- **Critério de sucesso da refundação** — Current: inexistente. Desired: métrica/resultado observável da ideia refeita (ex.: TTP, nº de apps publicados, 1 cliente real atendido). Delta: sai no PRD novo.
- **Saúde real do acervo** — Current: última evidência verde é de 04/jun. Desired: suite completa verde confirmada antes de assumir o acervo como fundação. Delta: rodada de verificação (Open Question 10 — **aceita no round 1 (F9)**: executar antes do PRD, junto com o roteio da árvore para @committer).
- **Fluxo agência→cliente** — Current: workspace/members desenhado no auth-hierarchy (não implementado); painel do cliente é single-owner; nenhum mecanismo de publicação remota existe. Desired: dev/agência com colaboradores no workspace publica direto no VPS do cliente, com autorização, integridade e auditoria. Delta: mecanismo ✔ decidido (F3 — pull por membro do workspace); restam o passe de evidência no `aioson-com` (Open Question 12 — aceito, @analyst pós-âncora) e a separação de papéis dev×cliente (Risk 8).
- **Onboarding DNS + segurança do painel** — ✔ Resolvido (review round 1, F4/F5): guia assistido primeiro; rate-limit + 2FA opcional como requisito do primeiro PRD.

## Sources

Artefatos consultados nesta sessão (leitura integral, salvo indicado):

- `.aioson/briefings/aioson-play-online/briefings.md` — visão 1 (fundação)
- `.aioson/briefings/play-online-studio/briefings.md` — visão 2 (studio)
- `.aioson/briefings/dokploy-inspired-paas/briefings.md` — visão 3 (PaaS)
- `.aioson/plans/aioson-play-online/manifest.md` — fases + pre-made decisions da v1
- `.aioson/plans/dokploy-inspired-paas/manifest.md` — fases + status reais da PaaS
- `plans/auth-online-subdomain.md` — camada 4 (auth multi-máquina, 08/jul)
- `.aioson/context/spec-aioson-play-online.md` — leitura parcial (histórico de implementação Phases 1–6 + correções jun/2026)
- `.aioson/context/readiness-dokploy-inspired-paas.md` — lanes, reuso e warnings da PaaS
- `.aioson/context/noises/dokploy-inspired-paas.md` — fila de impacto (28 abertos, 01/set)
- `.aioson/briefings/config.md` — registry (metadados)
- `.aioson/context/architecture-auth-hierarchy.md` — leitura dirigida (workspace/Project com members+roles, co-admin, vínculo `aioson_play_id ↔ workspace`) como prior art dos Themes 5 e 8
- `apps/core/src/install-wizard/marketplace-client.ts` — verificação em código do canal marketplace-build (download `aioson.com` + checksum SHA-256)

Pesquisa web do refinamento (01/set/2026, 3 queries, a convite do dono): `researchs/agency-client-deploy-2026/summary.md` — estado 2026 Dokploy/Coolify e prior art de deploy remoto (control-plane SSH, DeployHQ); atualiza a referência competitiva cacheada `researchs/dokploy/` (03/jun/2026).

### Source Inventory

O inventário-máquina cobre fontes físicas sob `plans/` e `researchs/` (contrato do verificador). Os artefatos canônicos internos consultados (briefings, manifests, spec, readiness, noises, registry) estão listados em prosa acima; são canônicos e versionados no repo, não fontes de pack.

| SRC | Path | Fingerprint | Purpose | Usage |
|---|---|---|---|---|
| SRC-01 | plans/auth-online-subdomain.md | sha256:8f121f4acce8059dd107719bdfa47e8636c44b14bd0f0adeb064134c586014d5 | plano deferido de auth multi-máquina (camada 4 da refundação); alimenta Theme 5 e PROM-06/PROM-07 | consulted |

### Source Promise Map

| PROM | Resumo | Source | Locator | Intent | State |
|---|---|---|---|---|---|
| PROM-01 | Refazer a ideia total do Play Online a partir dos planos antigos | conversa direta (dono, 01/set/2026) | mensagem de ativação do /briefing | refundar o posicionamento em um briefing único | required |
| PROM-02 | Slug `play-online-refoundation` confirmado pelo dono antes do primeiro write | conversa direta (dono, 01/set/2026) | resposta "Sim está ótimo o slug" | autorizar escrita em `.aioson/briefings/play-online-refoundation/` | required |
| PROM-03 | Contrato do app AIOSON preservado (mesmo manifest + env + `/api/aioson-play`) entre desktop e online | conversa sintetizada no briefing da fundação (source_plans: conversational) | `.aioson/briefings/aioson-play-online/briefings.md` → `## Proposed solution`, princípio 1 | manter portabilidade desktop↔online do mesmo app; a âncora (Theme 1) decide se segue promessa central | deferred |
| PROM-04 | Fluxo PM2/Caddy dos apps AIOSON permanece verde em qualquer evolução | conversa sintetizada no plano da PaaS (pre-made decision 2) | `.aioson/plans/dokploy-inspired-paas/manifest.md` → `## Premade Decisions`, item 2 | proteger o acervo QA-approved em qualquer rumo; reavaliada na disposição do acervo (Theme 2) | deferred |
| PROM-05 | Desenvolvimento assistido usa a conta do próprio dono (custo/credencial dele; o produto só disponibiliza o ambiente) | conversa sintetizada no briefing do studio (source_plans: conversational) | `.aioson/briefings/play-online-studio/briefings.md` → `## Proposed solution`, princípio 2 | responsabilidade e billing ficam com o dono; depende do Theme 4 | deferred |
| PROM-06 | Auth online = mesmo binário `aioson-auth` em deploy VPS (`auth.dominio.com`); contrato do app não muda entre local e online | SRC-01 | `## Decisões da conversa (2026-07-08)`, itens 1 e 5 | auth multi-máquina sem criar produto novo; depende do Theme 5 | deferred |
| PROM-07 | Registro delegado: master pode liberar contas para cadastrar usuários (`auth:users:manage`) | SRC-01 | `## Decisões da conversa (2026-07-08)`, item 4 | techlead cadastra usuários sem ser owner; detalhar quando o plano de auth entrar em execução | deferred |
| PROM-08 | Apps oficiais e de terceiros aparecem no painel via marketplace usando o build publicado — "a forma que funciona hoje no aioson-play" — sem Git nesse canal | conversa direta (dono, 01/set/2026) | mensagem mid-turn sobre canais de deploy | canal marketplace-build como entrada de apps de catálogo; mecanismo já QA-approved (`marketplace-client` + wizard + manifest v2) | required |
| PROM-09 | O Play desktop é a IDE: apps próprios são desenvolvidos nele e publicados via Git — "o git é a ponte para o deploy" | conversa direta (dono, 01/set/2026) | mensagem mid-turn sobre canais de deploy | canal Git deploy para apps próprios sobre a espinha GitHub existente; sem IDE embutida no painel | required |
| PROM-10 | Cenário cliente-VPS: o cliente contrata um VPS, o Play Online é instalado nele e o cliente gerencia os deploys "igual aos outros softwares que fazem isso, porém somente para os projetos do Play" — incluindo instalar E atualizar apps oficiais/terceiros "igual é no Play" | conversa direta (dono, 01/set/2026) | segunda mensagem — cenário de negócio | UX de gestão Dokploy-like escopada a projetos Play; install/update marketplace já QA-approved (`LifecycleUpdate`) | required |
| PROM-11 | Onboarding DNS ponta-a-ponta: pegar o IP do VPS, apontar no Cloudflare o domínio/subdomínio "e funcionar" | conversa direta (dono, 01/set/2026) | segunda mensagem — cenário de negócio | procedimento guiado (manual assistido ou registro automático via API Cloudflare — Open Question 13); validação DNS do wizard já existe | required |
| PROM-12 | "Precisa ser seguro" — segurança do painel no cenário cliente-VPS | conversa direta (dono, 01/set/2026) | segunda mensagem — cenário de negócio | promove a decisão deferida da v1 (2FA/rate-limit/CAPTCHA, owner @architect) a requisito explícito | required |
| PROM-13 | Pelo workspace/projetos no dashboard do aioson.com, o dono do negócio pode adicionar usuários que trabalharão no projeto | conversa direta (dono, 01/set/2026) | segunda mensagem — cenário de negócio | colaboração via workspace members/roles; prior art desenhado em `architecture-auth-hierarchy.md` (Gates A/B/C) | required |
| PROM-14 | Ao publicar, o dono do negócio publica diretamente para o cliente (no VPS/installation do cliente) | conversa direta (dono, 01/set/2026) | segunda mensagem — cenário de negócio | publicação direta agência→cliente; mecanismo em aberto (Open Question 11); "pensado e validado" antes de virar escopo | required |

Nenhuma promessa material foi silenciosamente descartada; o mapeamento promessa→decisão de produto (`## Source Coverage`) nasce no PRD da refundação, quando @product escolher a âncora.

## Open questions

1. `[decision-required]` ✔ **Resolvida (review round 1, F7).** Gatilho confirmado: alinhar o produto ao modelo declarado (dois canais, desktop-IDE, git como ponte); sem motivação adicional.
2. `[decision-required]` ✔ **Resolvida (review round 1, F1).** Âncora confirmada: **Option E — dois canais, desktop-IDE first**, com o fluxo agência→cliente como fase própria posterior (ver `solution-options.md`).
3. `[decision-required]` ✔ **Resolvida (review round 1, via F1+F2).** Canais QA-approved viram fundação da Option E; a PaaS parcial é canibalizada caso a caso (bancos gerenciados absorvidos, resto congelado).
4. `[decision-required]` ✔ **Resolvida (review round 1, F2).** Absorver os bancos gerenciados; congelar o restante em branch/tag documentado e fechar a fila de impacto. Execução: rotear árvore para @committer.
5. `[decision-required]` ✔ **Resolvida (review round 1, F6).** `play-online-studio` estacionado como draft — recuperável, sem compromisso de roadmap.
6. `[decision-required]` **Auth multi-máquina (`auth.dominio.com`) entra na ideia total como camada base ou segue plano deferido separado?** Owner: dono + @architect.
7. `[research-able]` ✔ **Resolvida (refinamento, 01/set).** Benchmark 2026 executado e persistido em `researchs/agency-client-deploy-2026/summary.md`: nenhum concorrente tem catálogo curado por build assinado, fluxo agência→cliente com workspace, ou IDE desktop — espaço AIOSON-first confirmado.
8. `[decision-required]` **Hostinger 1-click: mantém como aposta de distribuição da ideia refeita ou descarta?** Nunca executado; external-blocked desde maio. Owner: dono.
9. `[out-of-scope]` **Multi-tenancy, billing, cloud hosted.** Herdado como fora de escopo até existir decisão de negócio — não bloqueia a refundação.
10. `[testable]` **Saúde real do acervo (aceita no round 1 — F9; executar antes do PRD):** rodar `pnpm typecheck && pnpm build && pnpm test` completos para confirmar que a base QA-approved segue verde antes de assumi-la como fundação da ideia refeita.
11. `[decision-required]` ✔ **Resolvida (review round 1, F3).** Mecanismo: **pull disparado por membro do workspace** — o painel do cliente expõe o gatilho de deploy autorizado; autorização e auditoria caem no modelo de workspace do auth-hierarchy. @architect detalha o contrato do gatilho no PRD da fase agência→cliente.
12. `[research-able]` **Estado real do workspace no aioson.com (aceita no round 1 — F10; roteada):** @analyst faz passe de evidência curto no repo `aioson-com` (workspaces/members/roles — API e schema existentes) logo após este briefing ser aprovado; resultado entra no requirements do PRD.
13. `[decision-required]` ✔ **Resolvida (review round 1, F4).** Guia assistido primeiro (IP → registro manual no provedor → validação de propagação via wizard); criação automática via API Cloudflare fica como evolução opcional.
14. `[decision-required]` ✔ **Resolvida (review round 1, F5).** Primeiro PRD leva **rate-limit no login/API + 2FA opcional (TOTP)**; CAPTCHA e IP allowlist ficam de fora por ora. @architect detalha implementação.

## Additional files

- `solution-options.md` — 5 formas materialmente distintas (A–E) + comparação; âncora E confirmada no review round 1.
- `refinement-report.md` — trilha do refinamento (round 1: 11 findings aceitos).
