---
slug: play-online-refoundation
created_at: 2026-09-01
updated_at: 2026-09-01
recommended: option-e
---

# Solution options — Refundação do AIOSON Play Online

> Exploratory. No option is approved here; @product chooses.

## Option A — Voltar ao núcleo apps AIOSON

- **Shape:** o Play Online volta a ser exatamente o que a v1 prometeu: painel single-tenant que publica apps AIOSON do marketplace num VPS. A PaaS genérica morre; Docker sobrevive apenas como detalhe interno (bancos gerenciados para apps AIOSON que precisem). Hostinger/distribuição volta ao centro.
- **Operational surface:** a já construída e QA-approved — dashboard, wizard 4-step, per-app actions, domínios, auditoria.
- **Capability candidates:** bancos gerenciados 1-clique escopados a apps AIOSON; retomada da Phase 7 (Hostinger).

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| App (AIOSON) | Installation / dono do VPS | instalar, iniciar, parar, reiniciar, atualizar, desinstalar | dashboard + detalhe do app (existentes) | vazio: CTA instalar do marketplace; erro: crash-loop → status `error` + reativação manual |
| Domínio | App | vincular, trocar, revalidar TLS | tela de domínios (existente) | TLS fail → fallback HTTP-only + retry 24h (existente) |
| Banco gerenciado | App | criar, credenciais, remover | wizard + detalhe do app | Docker ausente → degradação explicada |

- **Value:** foco máximo; promessa fechável com o que existe. **Risk:** mercado limitado ao ecossistema AIOSON; joga fora o investimento PaaS. **Effort:** baixo (recorte + acabamento). **Completeness:** alta — quase tudo já passou por QA.

## Option B — Studio-first

- **Shape:** o diferencial nunca tentado vira o coração: desenvolver sites/apps com harness de IA dentro do painel (`dev.dominio.com` → promoção 1-clique), sobre a espinha de deploy GitHub + Caddy + PM2 que já existe. Instalar apps AIOSON continua existindo, mas como feature, não como identidade.
- **Operational surface:** a do briefing `play-online-studio` — terminal web, seleção de harness/agente, ambientes dev/prod, multi-site.
- **Capability candidates:** node-pty + xterm.js + WebSocket; promoção com salvaguarda de migration; DNS Cloudflare automático.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Site | Installation / dono | criar (scaffold + `.aioson`), desenvolver, promover, arquivar | lista de sites + página de manutenção (terminal) | vazio: "criar primeiro site"; sessão órfã → reconexão/timeout |
| Sessão de harness | Site | abrir, reconectar, encerrar, limitar recursos | terminal xterm.js + status | login interativo falho → orientação device-code |
| Ambiente (dev/prod) | Site | promover, escolher banco, rollback | fluxo de promoção | migration destrutiva → confirmação + backup obrigatórios |

- **Value:** diferencial que nenhum concorrente (Dokploy/Coolify) tem; alinhado à identidade AIOSON (harnesses + SDD). **Risk:** superfície de segurança crítica (shell remoto no VPS); spike de login via PTY web não validado; deixa a PaaS parcial órfã. **Effort:** alto na peça net-new (transporte web-PTY). **Completeness:** média — espinha de deploy pronta, coração por construir.

## Option C — PaaS enxuta

- **Shape:** assumir a virada de 03/jun até o fim, mas com recorte brutal: terminar apenas o core loop (conectar Git → build auto-detectado → deploy → domínio/SSL → webhook → logs) e posicionar como "PaaS simples no seu VPS". Apps AIOSON viram um tipo de serviço do catálogo, não a identidade.
- **Operational surface:** Project → Environment → Service (Fases 1–2 já `done_with_concerns`), bancos gerenciados, fila de deploy.
- **Capability candidates:** finalizar Fases 3–7 do plano existente com escopo mínimo por fase.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Project | Installation / dono | criar, listar, arquivar | área de projetos (parcialmente construída) | vazio: CTA criar projeto |
| Service (app/db) | Environment | criar de Git/template, deploy, parar, logs, remover | detalhe do serviço | build fail → log + retry; deploy concorrente → fila |
| Deploy | Service | disparar, cancelar, rollback, histórico | timeline de deploys (`DeployLog`) | webhook inválido → rejeição auditada |
| Banco gerenciado | Environment | criar, credenciais, backup?, remover | detalhe do serviço | sem porta pública por default (C-MAN-03) |

- **Value:** mercado mais amplo; aproveita a metade construída. **Risk:** o risco #1 do próprio briefing da PaaS — competir por paridade com Dokploy maduro; diferencial AIOSON diluído. **Effort:** médio-alto (Fases 3–7 + 28 itens abertos + hardening Docker). **Completeness:** baixa-média hoje; alta ao terminar.

## Option D — Plataforma AIOSON-first em camadas (recomendada)

- **Shape:** uma identidade única em camadas: *"seu VPS vira a plataforma dos seus apps AIOSON e dos seus projetos — instala apps do marketplace, faz deploy dos seus repositórios, e desenvolve com IA dentro do painel"*. Núcleo = o que está pronto (apps AIOSON + deploy Git). PaaS reduzida ao mínimo que serve o núcleo (projetos + bancos gerenciados; sem ambição de paridade). Studio entra como fase-diferencial posterior. Auth multi-máquina como camada transversal quando a base estiver estável.
- **Operational surface:** progressiva — cada camada só abre quando a anterior fecha promessa; a superfície da camada 1 é a existente.
- **Capability candidates:** disposição explícita da PaaS parcial (absorver bancos gerenciados + projetos; descartar/adiar o resto), roadmap studio como Fase N com spike de PTY web antes.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| App AIOSON | Installation / dono | (existentes — Option A tabela 1) | dashboard existente | existentes |
| Projeto (Git) | Installation / dono | conectar repo, deploy, redeploy, remover | área de projetos (absorvida da PaaS) | build fail → log + rollback (existente via DeployLog) |
| Banco gerenciado | Projeto ou App | criar, credenciais, remover | detalhe | rollback de assets Docker em falha (já corrigido em H-01) |
| Site em studio (fase futura) | Installation / dono | (Option B tabela — fase posterior) | página de manutenção | idem Option B |

- **Value:** absorve todo o acervo sem sunk cost cego; mantém diferencial AIOSON; narrativa única. **Risk:** amplitude — sem recorte fase-a-fase disciplinado vira as três visões de novo (mitigação: cada camada é um PRD próprio, aprovado separadamente). **Effort:** médio (acabamento da camada 1 + recorte da 2; studio deferido). **Completeness:** alta na camada 1, média na 2, planejada na 3.

## Option E — Dois canais, desktop-IDE first (modelo descrito pelo dono em 01/set)

- **Shape:** o painel online é um **painel de publicação** single-tenant com exatamente dois canais de entrada e **nenhuma IDE embutida**: (1) **Canal Marketplace** — apps oficiais e de terceiros do `aioson.com` aparecem no painel (badge `targets: ["vps"]`) e **instalam e atualizam** pelo **build publicado**, "a forma que funciona hoje no aioson-play" desktop; Git não participa desse canal; (2) **Canal Git** — apps do próprio dono do negócio, desenvolvidos no **Play desktop (a IDE do ecossistema)** e publicados via repo: "o git é a ponte para o deploy". PaaS genérica (Nixpacks/build auto-detectado) e terminal web ficam fora do núcleo. **Cenário de negócio (2ª mensagem do dono):** o cliente contrata o VPS e opera o painel ("igual os outros softwares que fazem isso, porém somente para os projetos do Play"); o onboarding cobre IP do VPS → registro no Cloudflare → domínio/subdomínio funcionando, com segurança como requisito; e o **andar de cima do canal Git** é o fluxo agência→cliente — workspace/projetos no aioson.com com colaboradores, publicando **diretamente no VPS do cliente** (mecanismo em aberto — OQ 11).
- **Operational surface:** a já construída — dashboard, wizard marketplace (`marketplace-client` com download + checksum SHA-256), espinha GitHub deploy (`DeployLog`, redeploy, rollback), domínios/TLS. Delta principal: tornar os dois canais explícitos e simétricos na UI, e dar disposição ao acervo PaaS.
- **Capability candidates:** absorver da PaaS parcial apenas o que serve os dois canais (candidato natural: bancos gerenciados 1-clique); hierarquia de auth (`auth.dominio.com`) como camada transversal posterior; Hostinger/distribuição reavaliados sobre o núcleo enxuto.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| App do marketplace (oficial/terceiro) | Installation / dono | instalar do catálogo (build publicado), atualizar, start/stop/restart, desinstalar | dashboard + wizard existentes | catálogo vazio/sem badge vps → orientação; `vps_partial` → aviso de funcionalidade reduzida; checksum mismatch → falha clara do download |
| App próprio (Git) | Installation / dono | conectar repo, deploy, redeploy, rollback, remover | área GitHub deploy existente | build fail → `DeployLog` + rollback (existente) |
| Banco gerenciado (absorvido da PaaS, opcional) | App | criar, credenciais, remover | detalhe do app | Docker ausente → degradação explicada; rollback de assets em falha (H-01, já corrigido) |
| Domínio | App | vincular, trocar, revalidar TLS; onboarding IP→Cloudflare guiado | tela de domínios existente + guia de onboarding (novo) | TLS fail → fallback HTTP-only + retry 24h (existente); DNS não propagado → validação do wizard orienta |
| Workspace/projeto (aioson.com) | Dono do negócio | criar projeto, adicionar/remover colaboradores, vincular à installation do cliente | dashboard aioson.com (prior art: auth-hierarchy Gates A/B/C) | installation não vinculada → fluxo de vínculo `aioson_play_id`; membro removido → acesso revogado |
| Publicação para o cliente | Workspace → Installation do cliente | publicar, ver histórico, rollback no destino | a definir (OQ 11: git pull remoto / push via aioson.com / pacote privado) | publicação sem autorização do vínculo → recusada + auditada; falha de deploy → rollback do destino (`DeployLog`) |

- **Value:** alinha o produto ao fluxo real declarado pelo dono (agência desenvolve, cliente opera); os dois canais do VPS estão QA-approved. **Risk:** baixo no núcleo; **médio no andar agência→cliente** (mecanismo de publicação direta e separação de papéis são net-new — Risks 7-8 do briefing). **Effort:** baixo-médio no núcleo; médio no fluxo agência→cliente (workspace parcialmente desenhado, não implementado). **Completeness:** alta nos canais; planejada no andar de colaboração/publicação.

## Comparison

| Option | Value | Risk | Effort | Completeness | Recommended |
|---|---|---|---|---|---|
| A — Núcleo AIOSON | médio (nicho focado) | baixo | baixo | alta | superada pela E (E = A + canal Git declarado pelo dono) |
| B — Studio-first | alto (diferencial único) | alto (segurança + spike não validado) | alto | média | não como âncora; IDE ficou no desktop (PROM-09) |
| C — PaaS enxuta | médio (mercado amplo, commodity) | alto (paridade vs Dokploy) | médio-alto | baixa-média | não |
| D — Camadas AIOSON-first | alto (absorve acervo + diferencial) | médio (amplitude controlável por fase) | médio | alta na camada 1 | superada pela E (E é a camada-núcleo de D, sem compromisso com studio/PaaS) |
| E — Dois canais, desktop-IDE first | alto (modelo declarado pelo dono; acervo 100% aproveitado) | baixo (disposição da PaaS é o único ponto duro) | baixo-médio | alta | ✅ |

## Recommendation

**Option E** — é o modelo que o próprio dono descreveu em 01/set/2026 (PROM-08/PROM-09 no briefing): marketplace build para apps oficiais/terceiros (como hoje no aioson-play desktop) + Git como ponte de deploy para apps próprios desenvolvidos no Play desktop (a IDE). Ambos os canais já estão construídos e QA-approved; o esforço vai para curadoria, disposição do acervo PaaS (Open Question 4) e acabamento/distribuição. Condições: (1) a disposição da PaaS parcial é decidida antes do primeiro PRD; (2) studio (`play-online-studio`) e PaaS genérica só voltam como fases opcionais futuras com PRD próprio; (3) o andar agência→cliente (workspace + publicação direta — PROM-13/14) entra como **fase própria** depois do núcleo dos dois canais, com o mecanismo de publicação decidido em OQ 11 e a postura de segurança de OQ 14 — "pensado e validado" antes de virar escopo, como o dono pediu. **Falta a confirmação formal da âncora pelo dono via @product (Open Question 2)** — a descrição mid-sessão é forte evidência, não aprovação. Evidências: `marketplace-client` + wizard + manifest v2 e espinha GitHub deploy no repo (QA-approved); estado real da PaaS (SRC-06 do briefing + fila de impacto).
