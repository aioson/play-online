---
feature: play-online-refoundation
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: null
prototype_status: none
prototype_feature: null
identity: null
identity_status: none
---

# PRD — Refundação do AIOSON Play Online (núcleo dois canais)

## Vision

> **O AIOSON Play Online transforma o VPS do cliente no host dos seus projetos Play:** apps do catálogo AIOSON instalados e atualizados pelo build oficial, e apps próprios do dono do negócio publicados via Git — desenvolvidos no **Play desktop (a IDE)**, operados num painel único, com domínio próprio, HTTPS e segurança de porta de entrada.

Âncora **Option E** confirmada pelo dono (review round 1, decisão F1 — `refinement-feedback.applied-round1.json`): exatamente **dois canais de entrada**, sem IDE embutida no painel e sem PaaS genérica. Este PRD cobre o **núcleo** da refundação; o andar agência→cliente (workspace + publicação direta) é fase própria posterior (F3 fixou o mecanismo: *pull disparado por membro do workspace*).

**Fases posteriores já decididas em rumo (não neste PRD):** fase 2 — publicação agência→cliente; fase 3 — auth multi-máquina (`auth.dominio.com`). Studio permanece estacionado (F6). PaaS genérica congelada (F2).

## Problem and users

O produto acumulou três identidades meio-construídas (host de apps AIOSON, studio de IA, PaaS genérica) e a implementação da PaaS ficou sem sinal de saúde. A refundação alinha o produto ao modelo declarado pelo dono: dois canais, desktop como IDE, cliente operando o próprio VPS.

**Personas (taxonomia F11):**

1. **Dono do produto** — decide o rumo; não aparece nos fluxos do painel.
2. **Dono do negócio / agência** — desenvolve no Play desktop, publica os apps próprios via Git; (fase 2) colabora via workspace do aioson.com e publica direto para clientes.
3. **Cliente final** — contrata o VPS, opera o painel: instala/atualiza apps do catálogo, conecta domínios, cria bancos gerenciados.

**Nota de fase (núcleo):** neste PRD o painel é single-owner — o canal Repositório é operado por quem detém o painel (o cliente no VPS dele, ou o próprio dono do negócio no VPS próprio). A separação de papéis agência×cliente com colaboradores chega na fase 2 (CAP-refound-agency-publish, deferred).

**Vocabulário canônico (UI):** "Catálogo" (marketplace aioson.com), "Repositório" (canal Git), "Domínios", "Banco gerenciado". Identificadores de código permanecem em inglês técnico (rule `source-code-language-convention`).

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-refound-marketplace-channel | Cliente vê no Catálogo os apps elegíveis a VPS **que a assinatura dele cobre**, e instala **e atualiza** esses apps pelo build publicado (checksum verificado), com app servido em URL própria | Cliente final → painel "Instalar do Catálogo" / "Atualizar" | required | PROM-08/PROM-10; instalação e update já QA-approved. A listagem passa a ser servida sob a identidade do dono (decisão do dono, 02/set/2026) — ver AC-refound-09 e RULE-refound-07 |
| CAP-refound-git-channel | Dono do negócio conecta repositório e faz deploy/redeploy com histórico e rollback | Dono do negócio → painel "Conectar Repositório" / push | required | PROM-09; "o git é a ponte para o deploy"; espinha existente |
| CAP-refound-two-channel-ui | O painel apresenta os dois canais como entradas explícitas e simétricas e **não expõe superfícies PaaS genéricas** (a área Projects/Environments/Services genérica sai do produto) | Cliente final e dono do negócio → dashboard | required | PROM-10 ("somente para os projetos do Play") + F2 (congelar PaaS); é o delta visível da refundação |
| CAP-refound-dns-onboarding | Guia assistido de domínio: painel mostra o IP público do VPS, instrui o registro no provedor DNS, valida propagação e emite HTTPS (fallback HTTP-only visível em falha TLS) | Cliente final → fluxo de domínio | required | PROM-11 (F4: guia assistido primeiro; API Cloudflare fica como evolução) |
| CAP-refound-panel-security | Login/API do painel com rate-limit e 2FA TOTP opcional para o owner | Cliente final (owner) → login | required | PROM-12 (F5: rate-limit + 2FA opcional; CAPTCHA e IP allowlist fora por ora) |
| CAP-refound-managed-db | Banco gerenciado 1-clique (criar, credenciais, remover) a serviço de apps dos dois canais, sem porta pública por default | Cliente final → detalhe do app | required | F2 absorveu o módulo da PaaS (provisioner com rollback H-01 testado); serve o cenário PROM-10 |
| CAP-refound-agency-publish | Agência publica diretamente no VPS do cliente via gatilho de deploy autorizado por membro do workspace | Dono do negócio → workspace aioson.com | deferred | PROM-13/PROM-14; mecanismo decidido (F3: workspace-triggered pull), mas é **fase 2** com PRD próprio (condição 3 da recomendação aprovada) |
| CAP-refound-auth-online | `auth.dominio.com` multi-máquina (mesmo binário aioson-auth em deploy VPS; registro delegado) | Cliente final / staff | deferred | PROM-06/PROM-07; plano deferido `plans/auth-online-subdomain.md`; OQ-2 deste PRD define a fase |

## Source Coverage

| Promise | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| PROM-01 | required | CAP-refound-two-channel-ui / AC-refound-01 | A refundação materializa-se neste PRD: identidade única de dois canais no produto |
| PROM-02 | not_applicable | — | Promessa processual já cumprida por decisão do usuário na própria sessão ("Sim está ótimo o slug" autorizou o write; briefing criado e aprovado por ele) — sem comportamento de produto a especificar |
| PROM-03 | required | CAP-refound-marketplace-channel / AC-refound-08 | Contrato do app (manifest + env + `/api/aioson-play`) preservado — RULE-refound-01 |
| PROM-04 | required | CAP-refound-marketplace-channel / AC-refound-02 | Invariante de regressão RULE-refound-02; suíte core existente cobre lifecycle PM2/Caddy |
| PROM-05 | deferred | — | Studio estacionado como draft (F6); a promessa "conta do próprio dono no harness" só volta se o studio virar fase |
| PROM-06 | deferred | CAP-refound-auth-online | Fase própria de auth multi-máquina; plano `plans/auth-online-subdomain.md` + `architecture-auth-hierarchy.md` (Gates A/B/C) |
| PROM-07 | deferred | CAP-refound-auth-online | Registro delegado `auth:users:manage` detalha-se quando a fase de auth entrar |
| PROM-08 | required | CAP-refound-marketplace-channel / AC-refound-02; AC-refound-09 | Canal build sem Git; instalação/update QA-approved (`marketplace-client` + wizard + manifest v2). A listagem ganha AC própria porque passa a depender da identidade do dono |
| PROM-09 | required | CAP-refound-git-channel / AC-refound-03 | Git como ponte de deploy dos apps próprios; IDE fica no Play desktop — RULE-refound-04 |
| PROM-10 | required | CAP-refound-two-channel-ui / AC-refound-01; CAP-refound-marketplace-channel / AC-refound-02, AC-refound-09 | Gestão Dokploy-like escopada a projetos Play; install+update "igual é no Play", sobre o catálogo que a assinatura do dono cobre |
| PROM-11 | required | CAP-refound-dns-onboarding / AC-refound-04 | Guia IP→DNS→propagação→HTTPS (F4) |
| PROM-12 | required | CAP-refound-panel-security / AC-refound-05 | "Precisa ser seguro" → rate-limit + 2FA opcional (F5) |
| PROM-13 | deferred | CAP-refound-agency-publish | Fase 2 (workspace/colaboradores) — aprovado pelo usuário no review round 1: a opção selecionada em F1 (`confirm-option-e`) declara "o fluxo agência→cliente como fase própria posterior"; passe de evidência no `aioson-com` roteado ao @analyst (F10) |
| PROM-14 | deferred | CAP-refound-agency-publish | Fase 2 — aprovado pelo usuário no review round 1 (F1 `confirm-option-e`: fase própria posterior; F3 accepted fixou o mecanismo *pull por membro do workspace*) — decisão binding carregada para o PRD da fase |

Nenhuma promessa desaparece: 9 required (1 processual not_applicable), 4 deferred com fase/rota nomeada.

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-refound-marketplace-channel | **Instalar/atualizar:** `apps/core/src/install-wizard/marketplace-client.ts` baixa build de `https://aioson.com` com checksum SHA-256 (`x-checksum-sha256`); `install.ts` (13 steps + rollback) e `update.ts` (backup-rollback) QA-approved; manifest v2 (`targets`, `vps_partial`) em `packages/shared`. **Listar:** `apps/panel/lib/aioson-com-client.ts:369` chama `GET /api/marketplace/apps?targets=vps` **sem `Authorization`** — única das quatro chamadas do arquivo sem Bearer (as outras três, linhas 288/308/413, levam o do dono). Essa rota não existe no `aioson-com`; o que existe é `/api/catalog/apps`, que exige `requireCatalogUser` + `resolveCatalogSubscriberPlan` e filtra visibilidade PRO/BUSINESS. `targets` não existe no schema Prisma de lá. **Segundo consumidor:** `apps/panel/app/(panel)/apps/[slug]/page.tsx:60` consulta o mesmo Catálogo para resolver a versão publicada do app instalado. Quando a consulta falha, `catalogVersion` fica `null`, e `UpdateAppButton.tsx:35` calcula `upToDate = targetVersion === currentVersion`, que com `null` dá `false`: o card renderiza `apps.update.available` como "Instalada v1.0.0 · publicada v." e oferece "Atualizar" como ação primária. O comentário do código afirma que o card "aparece dizendo que a versão-alvo é desconhecida"; nenhuma string faz isso. Achado SH-01 desta revisão | extend | Preservar instalar/atualizar verdes. A **listagem** passa a ser autenticada com o Bearer do dono (que o painel já detém na sessão) e servida sob `/api/aioson-play/*`, o namespace que as outras três chamadas já usam. O painel ganha estados observáveis para identidade não aceita e para assinatura sem direito, hoje ambos indistinguíveis de "aioson.com fora do ar", e o card de atualização passa a declarar quando não sabe a versão publicada em vez de oferecer uma atualização sem alvo. Contrato dos campos e dos erros: `.aioson/docs/integrations/play-online-vps-catalog.md` |
| CAP-refound-git-channel | `apps/core/src/lifecycle/deploy.ts` + router `deployments`; `DeployLog` com histórico/rollback; GitHub OAuth + UI (`apps/panel/lib/github-*.ts`, `apps/panel/components/features/GitHub*.tsx`) | reuse | Preservar verde; reapresentar como canal "Repositório" na curadoria |
| CAP-refound-two-channel-ui | Painel hoje: `apps/panel/app/(panel)/` expõe `apps/`, `domains/`, `install/`, `repository/` e `settings/`, com a navegação curada em `apps/panel/lib/nav-items.ts`. A área PaaS genérica `projects/` e suas actions (`paas-actions.ts`, `paas-data.ts`) **não existem mais** — eram trabalho parcial não-commitado quando este PRD foi escrito e foram retiradas pela própria feature; a retirada é o delta observável, e a ausência dos caminhos é a evidência dela | extend | Dashboard com duas entradas nomeadas ("Instalar do Catálogo" × "Conectar Repositório") e nenhuma rota Projects/Environments/Services genérica respondendo, **preservando** a superfície de banco gerenciado (router `databases` serve CAP-refound-managed-db) |
| CAP-refound-dns-onboarding | `apps/core/src/install-wizard/dns-probe.ts` valida propagação DNS no wizard (testes em `apps/core/tests/install-wizard/dns-probe.test.ts`); módulos Caddy em `apps/core/src/caddy/` emitem cert com fallback HTTP-only + retry 24h (`apps/core/src/cert-jobs/` policy testada); token Cloudflare usado apenas no challenge de cert | extend | Fluxo guiado dedicado: exibir IP público do VPS + instruções por provedor + revalidação até verde; sem criação automática de registro (evolução futura) |
| CAP-refound-panel-security | Painel autentica owner via `apps/panel/lib/auth-actions.ts` + `apps/panel/lib/session-store.ts` (Bearer aioson.com; dev-login cria Installation + OwnerSession); API interna usa `apps/core/src/api/middleware/shared-secret.ts` (constant-time); spec Phase 1 slice 8 registra "Sem rate limiting — defere" e a página Settings do painel (route group panel, linha 19) declara em comentário "Out-of-scope v1: ... CAPTCHA / 2FA" — inspeção independente por grep confirma ausência total de TOTP/rate-limit no repo | new | Implementar rate-limit no login/rotas sensíveis e 2FA TOTP opcional (enrolamento + verificação no login); fronteira inspecionada: middleware/auth do painel e API interna não possuem o comportamento |
| CAP-refound-managed-db | `apps/core/src/database-services/provisioner.ts` cria container+volume com credenciais e faz rollback de assets Docker em falha de persistência (correção H-01, QA re-verificada 04/jun); `cleanup.ts`, `logs.ts`, `secret-crypto.ts`; router `databases` | extend | Expor criar/credenciais/remover no detalhe do app dos dois canais; manter "sem porta pública por default" (RULE-refound-05); remoção com confirmação de design system |

## MVP scope

1. Curadoria dois-canais no painel (CAP-refound-two-channel-ui), incluindo a retirada das superfícies PaaS genéricas.
2. Canais Catálogo e Repositório verdes e reapresentados (CAP-refound-marketplace-channel, CAP-refound-git-channel), com a listagem do Catálogo autenticada e seus quatro estados observáveis (AC-refound-09).
3. Guia assistido de domínio (CAP-refound-dns-onboarding).
4. Rate-limit + 2FA opcional (CAP-refound-panel-security).
5. Banco gerenciado absorvido e exposto nos dois canais (CAP-refound-managed-db).

**Operacional acoplado (fora de CAP, pré-implementação):** congelar o restante da PaaS em branch/tag documentado, fechar a fila de impacto (`noises/dokploy-inspired-paas.md`) e rotear a árvore suja ao @committer (F2/F9); registrar resultado da suíte completa. O congelamento é de **código** — não há migração de dados prometida (produto pré-release, sem dados de produção nas superfícies PaaS).

## Out of scope

- Publicação agência→cliente + workspace/colaboradores (fase 2 — PRD próprio; mecanismo F3 binding).
- `auth.dominio.com` multi-máquina + registro delegado (fase própria; plano deferido existente).
- Studio no painel (`play-online-studio` estacionado como draft — F6).
- PaaS genérica: build auto-detectado (Nixpacks/Railpack), Projects/Environments/Services, deploy Compose (congelados — F2).
- Criação automática de registro DNS via API Cloudflare (evolução do guia — F4).
- CAPTCHA e IP allowlist (F5), Hostinger 1-click (OQ-3), multi-tenancy/billing/cloud (herdado out-of-scope).
- **Vitrine de upgrade no Catálogo:** apps que a assinatura do dono não cobre são filtrados no servidor e não aparecem — o painel não os lista bloqueados com CTA de upgrade. Decidido por evidência, não por omissão: é exatamente o que `/api/catalog/apps` já faz hoje no `aioson-com` (`resolveCatalogSubscriberPlan` + `canAccessCatalogVisibility`), e a vitrine seria superfície de marketing nova, sem endpoint que a sustente. Evolução possível, fora deste núcleo.
- **Backfill de `targets` em apps já publicados:** um app publicado antes do campo existir permanece `['desktop']` (default do schema v2) e corretamente não aparece no Catálogo VPS. Backfillar para `vps` ofereceria instalações que o próprio validator recusaria depois (`validator.ts:89`); a elegibilidade VPS se conquista republicando com `targets` incluindo `vps`.

## User flows

**Fluxo 1 — Onboarding de domínio (cliente final).** Painel → Domínios → "Conectar domínio": passo 1 mostra o IP público do VPS com botão copiar + instruções (registro A/CNAME no provedor); passo 2 valida propagação (revalidar até verde); passo 3 emite HTTPS. **Falha TLS:** vhost sobe HTTP-only com aviso persistente e retry automático até 24h (comportamento existente), com ação "tentar agora".

**Fluxo 2 — Instalar do Catálogo (cliente final).** Dashboard → "Instalar do Catálogo" → o painel consulta o Catálogo **sob a identidade do dono** (RULE-refound-07) → lista os apps `targets: vps` que a assinatura cobre (badge `vps_partial` com aviso de funcionalidade reduzida) → wizard (domínio, envs, banco opcional) → instala → app `running` em URL própria. **Falhas da listagem (AC-refound-09):** identidade recusada → estado próprio, com o canal Repositório anunciado como alternativa; aioson.com fora do ar ou resposta inesperada → "Catálogo indisponível"; nenhum app elegível publicado → estado de catálogo vazio, jamais usado para representar erro. **Falhas da instalação:** checksum mismatch → erro claro sem instalação parcial (rollback dos 13 steps); crash-loop → status `error` com reativação manual.

**Fluxo 3 — Atualizar app do Catálogo (cliente final).** Detalhe do app → o painel consulta o Catálogo sob a identidade do dono para saber a versão publicada → "Atualizar" → nova versão instalada preservando porta. **Versão publicada indeterminável** (identidade não aceita, sem direito, ou aioson.com fora do ar): o card diz que não conseguiu determinar a versão publicada e não oferece atualizar nem reinstalar (BR-refound-11, RULE-refound-08). As duas ações baixam o build do aioson.com, então nenhuma delas é fallback da outra; o app instalado segue rodando normalmente, e o card volta a oferecê-las quando a consulta voltar. **Falha do update:** rollback restaura versão anterior (`restored: true` visível no histórico).

**Fluxo 4 — Conectar Repositório e publicar (dono do negócio).** Dashboard → "Conectar Repositório" (GitHub OAuth) → deploy inicial → `DeployLog` registra; push/redeploy repete o pipeline. **Falha de build:** log visível + versão anterior restaurada.

**Fluxo 5 — Login seguro (cliente final).** Login com senha; com 2FA habilitado (Settings → Segurança → enrolar TOTP com QR + códigos de recuperação), o login exige o código. **Abuso:** exceder o limite de tentativas → bloqueio temporário com mensagem clara (sem CAPTCHA).

**Fluxo 6 — Banco gerenciado (cliente final).** Detalhe do app → "Criar banco gerenciado" → container + credenciais geradas + hostname interno injetável no app; sem porta pública. **Remoção:** modal de confirmação do design system (nunca `confirm()` nativo). **Falha de provisionamento:** rollback dos assets Docker, estado consistente.

## Success metrics

- **TTP ≤ 30min** do `curl … | sh` até o primeiro app do Catálogo rodando com HTTPS (herdada da v1, agora com o guia DNS no caminho).
- Onboarding de domínio completável **sem SSH** e sem editar arquivos no VPS.
- **Zero** superfícies PaaS genéricas acessíveis no painel pós-release.
- Suíte completa verde (typecheck + build + test) registrada antes do Gate C e mantida em cada fase.
- Login do painel resiste a força-bruta básica (rate-limit ativo por default).

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-refound-01 | O contrato do app (manifest + envs canônicas + `/api/aioson-play`) não muda entre desktop e online | invariant | CAP-refound-marketplace-channel | PROM-03 |
| RULE-refound-02 | O fluxo PM2/Caddy dos apps AIOSON permanece verde em toda mudança desta feature | invariant | feature-wide | PROM-04 |
| RULE-refound-03 | Git não participa do canal Catálogo; o Catálogo não participa do canal Repositório | rule | CAP-refound-two-channel-ui | PROM-08/09 |
| RULE-refound-04 | O painel não embute IDE/terminal de desenvolvimento | invariant | feature-wide | PROM-09 (F6) |
| RULE-refound-05 | Banco gerenciado nunca expõe porta pública por default | invariant | CAP-refound-managed-db | C-MAN-03 (herdada) |
| RULE-refound-06 | Ações destrutivas (remover banco, desinstalar app) exigem confirmação via modal do design system | rule | CAP-refound-two-channel-ui, CAP-refound-managed-db | rule `status-change-confirmation` |
| RULE-refound-07 | O Catálogo é sempre consultado sob a identidade do dono da instalação; o painel nunca lista apps anonimamente, e um catálogo que o dono não pode ver nunca é apresentado como catálogo vazio | invariant | CAP-refound-marketplace-channel | Decisão do dono 02/set/2026 |
| RULE-refound-08 | O painel nunca oferece uma ação de atualização cuja versão-alvo ele não conseguiu determinar | invariant | CAP-refound-marketplace-channel | Achado de revisão SH-01 |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-refound-01 | Se a emissão TLS falhar no onboarding de domínio | vhost HTTP-only + aviso + retry automático ≤24h + ação manual | AC-refound-04 |
| BR-refound-02 | Se o checksum do build do Catálogo divergir | instalação abortada com erro claro; rollback total; nada parcial persiste | AC-refound-02 |
| BR-refound-03 | Se o update falhar em qualquer step | versão anterior restaurada (`restored: true`), porta preservada | AC-refound-02 |
| BR-refound-04 | Se o build do deploy Git falhar | `DeployLog` registra falha; versão anterior segue servindo | AC-refound-03 |
| BR-refound-05 | Quando tentativas de login excederem o limite na janela | resposta 429/bloqueio temporário; sem lockout permanente | AC-refound-05 |
| BR-refound-06 | Se a persistência do banco gerenciado falhar após criar assets Docker | rollback de container+volume; erro reportado; sem registro órfão | AC-refound-06 |
| BR-refound-07 | Quando o app declarar `vps_partial: true` | badge + aviso de funcionalidade reduzida antes do install | AC-refound-02 |
| BR-refound-08 | Se a detecção automática do IP público do VPS falhar (NAT, IPv6-only, egress bloqueado) | o guia exibe instrução de obtenção manual com campo editável/copiável; a validação de propagação segue funcionando | AC-refound-04 |
| BR-refound-09 | Se o aioson.com não aceitar a identidade do dono ao consultar o Catálogo (sessão expirada, instalação não reconhecida) | estado próprio cuja saída é reautenticar; textualmente distinto de "Catálogo indisponível" e de lista vazia | AC-refound-09 |
| BR-refound-10 | Se a identidade for aceita mas a assinatura não der direito ao Catálogo | estado próprio cuja saída **não** é reautenticar: nomeia a limitação da conta e mantém o canal Repositório anunciado como alternativa. Reautenticar não resolve, e oferecer login aqui devolveria o dono ao mesmo estado | AC-refound-09 |
| BR-refound-11 | Se a consulta ao Catálogo falhar por qualquer motivo enquanto o detalhe do app resolve a versão publicada | o card declara que não conseguiu determinar a versão publicada e não oferece atualizar nem reinstalar, já que ambas baixam o build do aioson.com; nunca apresenta versão-alvo vazia nem trata "não sei" como "há atualização" | AC-refound-09 |

## Acceptance Criteria

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-refound-01 | CAP-refound-two-channel-ui | O dashboard do painel apresenta exatamente duas entradas de publicação nomeadas ("Instalar do Catálogo", "Conectar Repositório") — canais mutuamente exclusivos (RULE-refound-03) e sem IDE/terminal embutido (RULE-refound-04); no estado vazio (zero apps) as duas entradas são os CTAs primários; nenhuma rota/menu de Projects/Environments/Services genéricos responde no painel, enquanto a superfície de banco gerenciado permanece acessível | focused test de página/rotas + smoke visual no painel real |
| AC-refound-02 | CAP-refound-marketplace-channel | A partir de um app listado pelo Catálogo (AC-refound-09): app `targets: vps` instala e fica `running` em URL própria com HTTPS; update preserva porta; checksum inválido aborta sem estado parcial; `vps_partial` exibe aviso; a suíte de regressão PM2/Caddy dos apps AIOSON permanece verde (RULE-refound-02) | suíte core existente (lifecycle install/update + marketplace-client tests) citando este AC + smoke produção-path. Carve-out declarado, igual ao de AC-refound-04: a emissão HTTPS real exige domínio apontado ao VPS e é verificada em smoke manual — `install → running → URL própria` é verificável sem ele |
| AC-refound-03 | CAP-refound-git-channel | Conectar repositório gera deploy com entrada em `DeployLog`; redeploy com build quebrado restaura a versão anterior e a URL segue respondendo | testes de deploy existentes citando este AC + smoke produção-path |
| AC-refound-04 | CAP-refound-dns-onboarding | O fluxo de domínio exibe o IP público do VPS (com fallback de entrada manual quando a detecção falha — BR-refound-08), instruções de registro e revalidação de propagação; ao propagar, HTTPS emite; em falha TLS, aviso HTTP-only + retry visível | focused test da validação/estados + smoke manual com domínio real (DNS externo é inerentemente manual) |
| AC-refound-05 | CAP-refound-panel-security | Exceder o limite de tentativas nas rotas de login/emissão de sessão do painel retorna bloqueio temporário (nunca lockout permanente); com 2FA enrolado, login exige TOTP válido (com códigos de recuperação); sem 2FA, fluxo inalterado | focused tests (rate-limit + enrolamento/verificação TOTP) citando este AC |
| AC-refound-06 | CAP-refound-managed-db | Criar banco gerenciado a partir de um app gera container + credenciais + hostname interno consumível pelo app; nenhuma porta pública exposta (RULE-refound-05); remoção exige modal de confirmação do design system (RULE-refound-06); falha de persistência faz rollback dos assets | testes do provisioner existentes citando este AC + Docker integration test ou skip documentado |
| AC-refound-07 | CAP-refound-two-channel-ui | As páginas/listas dos dois canais usam identidade persistida por linha e paridade create-edit nos formulários (wizard/env editor), conforme rule `crud-surface-integrity` | form-driving test (criar, editar registro específico, assertar o registro correto) |
| AC-refound-08 | CAP-refound-marketplace-channel | App instalado recebe as envs canônicas do contrato (PORT etc.) e expõe `/api/aioson-play` inalterado — mesmo build do desktop (RULE-refound-01) | testes lifecycle existentes citando este AC |
| AC-refound-09 | CAP-refound-marketplace-channel | O Catálogo é consultado sob a identidade do dono da instalação (RULE-refound-07), nas **duas** superfícies que o consultam. Na página Catálogo, cinco estados textualmente distintos e mutuamente inambíguos: (a) lista com os apps elegíveis a VPS que a assinatura cobre, cada linha com nome, versão e aviso de `vps_partial` quando aplicável; (b) catálogo vazio, quando o dono tem direito e nada elegível está publicado; (c) identidade não aceita, com saída de reautenticação (BR-refound-09); (d) assinatura sem direito ao Catálogo, sem saída de reautenticação (BR-refound-10); (e) aioson.com indisponível por rede, timeout ou resposta em formato inesperado. No detalhe de um app instalado do Catálogo, a consulta que resolve a versão publicada declara quando não conseguiu determiná-la e não oferece atualizar (BR-refound-11). Duas invariantes fecham o AC: lista vazia nunca é consequência de erro (RULE-refound-07), e o painel nunca oferece uma atualização cuja versão-alvo ele não sabe nomear (RULE-refound-08) | focused tests dos cinco estados dirigindo a função real de consulta, mais um teste do card de atualização com a consulta falhando; smoke no painel real. Estados (c), (d) e o card de atualização são verificáveis já, sem depender do `aioson-com`; só a lista povoada espera OQ-5 |

## Prototype contract

- `prototype: none` — briefing aprovado com `prototype: not_applicable` (decisão F8): artefato de posicionamento; o baseline visual é o painel v1 QA-approved em produção de código.
- `manifest: none`.
- `excluded historical references: none` — nenhum `prototype.html` existe em qualquer briefing do repo (verificado por glob em 01/set/2026).
- Fidelidade visual: o comportamento atual do painel (rotas `apps/`, `domains/`, `install/`, `settings/`) é a referência; a curadoria dois-canais é o delta declarado. O passe visual detalhado pertence à implementação com o design skill do projeto.
- identity: null
- Nenhum registro de identidade feature-owned ou de projeto existe (verificado por glob); o design engine roda intent-first com o skill `aioson-play-os-ui` (tokens/primitivos, sem OS-shell) como convenção do projeto.

## Open questions

1. ✔ **Resolvida — Suíte completa (F9) executada em 01/set/2026:** `pnpm typecheck && pnpm build && pnpm test` exit 0 no workspace inteiro, com a árvore suja incluída — core: 61 test files / 432 tests passed (7 skipped). O acervo é fundação verde confirmada; resta só a ação operacional do congelamento F2 via @committer.
2. `[non-blocking]` **Fase da camada de auth multi-máquina (OQ 6 do briefing):** entra como fase 3 da refundação ou permanece plano independente? Decidir até o fechamento da fase 2. Owner: dono + @architect.
3. `[non-blocking]` **Hostinger 1-click (OQ 8 do briefing):** mantém como aposta de distribuição? Decisão de negócio pré-release; não bloqueia o núcleo. Owner: dono.
4. `[non-blocking]` **Passe de evidência no repo `aioson-com` (F10/OQ 12):** @analyst verifica workspaces/members/roles existentes antes do PRD da fase 2. Owner: @analyst.
5. `[blocking para AC-refound-09 — apenas a lista povoada]` **Endpoint do Catálogo VPS no `aioson-com`:** `targets` não existe no schema de lá, e a rota que o painel chama não existe. O contrato está fixado em `.aioson/docs/integrations/play-online-vps-catalog.md` (path, auth, shape linha a linha, modos de falha). Os três estados de exceção de AC-refound-09 são implementáveis e verificáveis **aqui e agora**; só o estado (a), lista povoada ponta-a-ponta, espera o provedor. Owner: dono + @product no repo `aioson-com`.
6. `[non-blocking]` **Origem de `targets` no `aioson-com`:** derivado do manifest no publish, ou campo editorial que o admin controla independentemente? Muda quem torna um app elegível a VPS — o dev que republica, ou o curador. Não altera nenhum comportamento observável no painel. Owner: dono + @product no repo `aioson-com`.

OQ-5 é blocking apenas para a metade "lista povoada" de AC-refound-09; não bloqueia Sheldon, Planner nem as demais ACs deste núcleo.

## Visual identity

`identity: null` (estado `none`) — sem registro de identidade no repo. Constrangimentos visuais vigentes: skill `aioson-play-os-ui` (tokens/primitivos; sem OS-shell), light mode default + dark toggle (UX aprovada na v1), e as rules de UI do projeto (`management-home-widgets`: dashboard com 3–6 widgets priorizados e um focal; `status-change-confirmation`; `form-fields-masks-and-validation`; `status-flow-drag-and-drop`). O PRD registra o constrangimento, nunca a composição.
