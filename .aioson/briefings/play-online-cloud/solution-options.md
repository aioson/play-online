---
slug: play-online-cloud
created_at: "2026-09-07"
recommended: A
---

# Solution options — Play Online Cloud

> Exploratory. No option is approved here; @product chooses. O dono selecionou a Opção A como hipótese principal em 07/set/2026 e, no refinamento round 1 do mesmo dia (F1 aceito), decidiu que o plano de controle é **aberto e vive neste repositório**: "pode tudo ficar aqui mesmo e continuar free o painel, pois o valor vai estar nos apps". As Opções B e C existiam para manter código fechado e ficam registradas apenas como história; a Opção D segue descartada.

A pergunta que as quatro formas respondem é a mesma: como manter **uma única linha de desenvolvimento** para a edição livre (AGPL, self-hosted) e a edição hospedada oficial (operada pela AIOSON), com o valor imposto nos apps pelo aioson.com e não no painel.

## Option A — Instância por cliente com plano de controle (aberto, neste repositório — revisado no round 1)

- Shape: o modo hospedagem é um componente público do monorepo (nome e fronteira interna a definir pelo @architect) que provisiona para cada cliente uma instância isolada rodando a **mesma release** do painel sem modificação. Injeta identidade e configuração, roteia domínios na borda, aplica quotas e adormecimento por ociosidade, e delega billing e direito por app ao aioson.com, que gateia o download de build PAID e é revalidado em execução pelo build oficial do app. Pode ser operado pela AIOSON (edição oficial) ou por qualquer operador terceiro com a própria conta aioson.com. O painel single-tenant não sabe que está hospedado; recebe apenas capacidades genéricas que também servem a quem hospeda sozinho (direito por app, primeiro acesso headless, saúde e versão, dica de borda, release como artefato, canais habilitáveis por configuração). Versão original desta opção (07/set, briefing): repositório privado `aioson-play-cloud` consumindo a release — superada.
- Operational surface: painel do cliente inalterado; console do modo hospedagem para o operador (AIOSON ou terceiro); "Criar meu Play" e assinaturas no aioson.com.
- Capability candidates and conditional lenses: direito por app (permissões, falhas e recuperação, integração remota); provisionamento headless (lifecycle e estado); ciclo de vida da instância (operação, migração, escala); borda e TLS (integração, falhas); billing e inadimplência (estado, notificações).

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Tenant (instância hospedada) | Conta aioson.com / plano de controle | criar ("Criar meu Play"), suspender, retomar, atualizar release, fazer backup, remover | dashboard aioson.com (cliente) + console do plano de controle (AIOSON) | conta sem Play: CTA criar; provisionamento falho: rollback e aviso; instância suspensa: página de bloqueio com motivo |
| Release do painel | Repositório público / dono | publicar tag e imagem, promover em ondas, reverter | pipeline do repositório público + console do plano de controle | migração falha numa instância: rollback daquela instância e alerta; release sem imagem: promoção bloqueada |
| App instalado | Tenant / cliente | instalar (FREE), assinar e instalar (PAID), atualizar, iniciar, parar, desinstalar | painel existente (Catálogo, detalhe do app) | sem direito ao app: estado "assine para instalar"; assinatura vencida: carência e depois suspensão do app |
| Domínio próprio | App / cliente | vincular por CNAME, revalidar, trocar, remover | tela de domínios existente + guia com destino da borda | CNAME não propagado: validação orienta; TLS na borda falho: HTTP-only com retry, igual ao padrão do painel |
| Assinatura de app | Conta aioson.com / cliente | assinar, cancelar, ver cobranças | aioson.com | pagamento falho: carência; cancelamento: app suspenso na instância |
| Quota | Tenant / AIOSON | definir, alertar, bloquear novas instalações | console do plano de controle | quota excedida: instalação negada com explicação |

- Value / Risk / Effort / Completeness: **alto valor** (zero portabilidade de código; a fronteira vira regra de review) / **risco médio** (custo por tenant e borda como superfície crítica; sem risco de vazar código pago) / **esforço médio** (produto privado novo, mas o painel muda pouco) / **completude alta** (todo o ciclo de vida tem dono).

## Option B — Pacotes core publicados com overlay privado

- Shape: o repositório público exporta pacotes (`@aioson/play-online-core`, painel como pacote) com pontos de extensão explícitos: provedor de identidade, fonte de catálogo, gate de direito, resolvedor de tenant, raízes de armazenamento. Um repositório privado depende deles e acrescenta tenancy, billing e provisionamento por injeção. Sincronia por bump de versão dos pacotes. Encosta na decisão deferida "pacote `@aioson/play-core` npm vs embedded" do manifest v1, hoje de @architect.
- Operational surface: painel hospedado é um build diferente do painel livre, montado a partir dos mesmos pacotes.
- Capability candidates and conditional lenses: contrato de extensão (integração, evolução); versionamento e compatibilidade (migração); mesmo conjunto de objetos da Opção A, mais o objeto "ponto de extensão".

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Pacote core | Repositório público / dono | publicar versão, deprecar, documentar contrato | registro npm ou privado | quebra de contrato: overlay não compila; versão sem changelog: bloqueio de publicação |
| Ponto de extensão | Pacote core / @architect | declarar, versionar, testar com implementação padrão | código + testes de contrato | implementação ausente: fallback padrão single-tenant |
| Overlay privado | Repositório privado / AIOSON | implementar extensões, montar build hospedado | pipeline privado | pacote desatualizado: aviso de deriva |
| Tenant, App, Domínio, Assinatura | como na Opção A | como na Opção A | como na Opção A | como na Opção A |

- Value / Risk / Effort / Completeness: **valor médio** (permite um painel hospedado mais integrado, por exemplo multi-instância num só processo) / **risco alto** (cada mudança em ponto de extensão vira ciclo de release e o overlay tende a divergir; contribuições externas AGPL complicam a derivação) / **esforço alto** (refatorar o monorepo em pacotes com contratos estáveis antes de qualquer valor) / **completude média** (o contrato de extensão nunca fica "pronto").

## Option C — Pasta paga no repositório público com gate de licença

- Shape: modelo n8n e Cal.com. O código de tenancy e billing vive no mesmo repositório público, em pastas `ee/` com cabeçalho de licença comercial, ativado apenas com chave de licença ou flag de edição. Um build, uma suíte de testes, fricção zero para refletir melhorias.
- Operational surface: idêntica à Opção A ou B conforme o desenho interno; a diferença é onde o código vive.
- Capability candidates and conditional lenses: gate de licença (permissões, falhas); separação legal (governança); mesmos objetos da Opção A.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Chave de licença de edição | AIOSON / dono | emitir, revogar, validar | console interno | chave ausente: recursos `ee/` desligados e invisíveis; chave inválida: aviso e desligamento |
| Pasta `ee/` | Repositório público / dono | manter com licença própria, revisar contribuições | mesmo repositório | contribuição externa em `ee/`: rejeitada sem cessão |
| Tenant, App, Domínio, Assinatura | como na Opção A | como na Opção A | como na Opção A | como na Opção A |

- Value / Risk / Effort / Completeness: **valor médio** (fricção mínima de desenvolvimento) / **risco alto** (o código pago fica visível; AGPL e licença comercial no mesmo repositório exigem separação cuidadosa; só atende a restrição do dono se "não pode estar na versão free" significar "não pode ser usado", não "não pode ser visto") / **esforço baixo a médio** / **completude média**.

## Option D — Multi-tenant compartilhado com coluna de tenant

- Shape: uma única instalação do Play Online atende vários clientes. Coluna `tenant_id` em toda tabela, resolvedor de tenant por host, PM2 e Caddy compartilhados, quotas por tenant no próprio painel. Menor custo de infraestrutura por cliente e maior divergência do painel livre.
- Operational surface: o painel público passa a carregar o conceito de tenant mesmo quando só há um; a edição hospedada é o mesmo painel com N tenants.
- Capability candidates and conditional lenses: isolamento de dados (permissões, segurança); isolamento de processo (operação); migração dos singletons `Installation` e `PortalConfig` (migração); tudo o que a Opção A tem, dentro do painel.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Tenant | Instalação compartilhada / AIOSON | criar, suspender, remover, definir quota | painel com papel de super-admin (novo) | tenant sem apps: estado vazio por tenant; vazamento entre tenants: incidente de segurança |
| Instalação (hoje singleton) | Painel / dono | migrar para N registros; manter compatibilidade com ADR-05 | migração Prisma | instalação legada sem tenant: migração atribui tenant padrão |
| Processo de app | Tenant / PM2 compartilhado | isolar por usuário de sistema ou container | novo módulo de isolamento | app de um tenant consumindo recursos de outro: throttling |
| App, Domínio, Assinatura | como na Opção A, com `tenant_id` | como na Opção A | como na Opção A | como na Opção A |

- Value / Risk / Effort / Completeness: **valor baixo para o objetivo declarado** (a edição livre passa a carregar tenancy que não usa, contra a regra "projeto pequeno, solução pequena") / **risco alto** (apps de clientes distintos sob o mesmo usuário de processo; contradiz ADR-05; reescrita dos singletons) / **esforço alto** / **completude baixa** (o isolamento nunca é tão bom quanto uma instância por cliente).

## Comparison

| Option | Value | Risk | Effort | Completeness | Recommended |
|---|---|---|---|---|---|
| A — Instância por cliente + plano de controle aberto neste repositório | alto | médio | médio | alta | **sim** — escolhida pelo dono em 07/set/2026 e confirmada como aberta no round 1 (F1) |
| B — Pacotes core + overlay privado | médio | alto | alto | média | não; perdeu o motivo (não há código fechado); história |
| C — Pasta `ee/` no público com gate de licença | médio | alto | baixo a médio | média | não; perdeu o motivo (não há código fechado); história |
| D — Multi-tenant compartilhado | baixo | alto | alto | baixa | não; descartada pelo dono nesta sessão |

## Recommendation

**Opção A, aberta, com fronteira interna.** O painel single-tenant permanece o produto e a única linha de desenvolvimento; o modo hospedagem é um componente do mesmo repositório que o opera em escala, para a AIOSON ou para qualquer operador terceiro. Cada capacidade candidata a entrar no painel passa pelo teste "serve a quem hospeda sozinho?"; as seis que passam hoje: direito por app, primeiro acesso headless, saúde e versão, dica de borda, release como artefato, canais habilitáveis por configuração. Tudo o que só serve a operadores vive no componente de hospedagem. O valor dos apps é imposto no aioson.com (gate no download de build PAID) e no próprio app (revalidação em execução), nunca no painel — sem isso a forma aberta não se sustenta (Risk 11 do briefing). Isso satisfaz as promessas do dono sem portar código nem fechar código, resolve segurança por isolamento, preserva ADR-05 e ADR-10 e exige do @architect uma fronteira interna que mantenha o painel pequeno.

Prior art consultado (cache): `researchs/agency-client-deploy-2026/summary.md` — Dokploy Cloud e multi-server como plano de controle → plano de dados; DeployHQ como push central. Benchmark de precificação de edições cloud open core fica como Open question 14 do briefing.
