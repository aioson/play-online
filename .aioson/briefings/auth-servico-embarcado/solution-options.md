---
slug: auth-servico-embarcado
created_at: 2026-09-04
recommended: A
---

# Solution options — AIOSON Auth como serviço embarcado do Play Online

> Exploratory. No option is approved here; @product chooses.

Todas as opções partem da mesma infraestrutura já existente (instalador, rota Caddy, banco `aioson_auth`, SDK, SSO por redirect) e do mesmo pré-requisito de segurança (bootstrap por setup token, sessão administrativa HttpOnly, `ManagementPrincipal`). O que muda é **onde a administração acontece**, **em que ordem o produto é provado** e **quanto o painel precisa modelar**.

## Option A — Serviço gerido pelo painel com handoff (recomendada)

- Shape: o painel ganha a superfície **Serviços** com o Auth como primeiro serviço de plataforma. O painel ativa, observa (estado, versão, domínio, banco, `/health`, `/ready`), reinicia, recupera conexão e **abre o gerenciador do Auth já autenticado** por handoff de curta duração. Pessoas, perfis, permissões e projetos continuam no gerenciador do Auth. Instalação de app cria binding e origem com Bearer do dono.
- Operational surface: painel (Serviços + detalhe do app com estado do vínculo) e gerenciador do Auth (Apps, Pessoas, projeto).
- Capability candidates and conditional lenses: lifecycle/state (ativo, parado, erro, atualizando), failures/recovery (serviço fora, banco fora, binding falhou), permissions (só owner do painel abre handoff), integration (Bearer do dono → Auth), observability (saúde e versão), operational management (reiniciar, recuperar conexão).

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Serviço Auth | Installation (painel) | ativar, ver, reiniciar, recuperar conexão, abrir gerenciador | painel › Serviços | não instalado; instalado sem domínio (só loopback); serviço fora; banco fora |
| Vínculo app ↔ Auth (binding) | App (painel) + AppBinding (Auth) | criar na instalação, ver estado, recriar | detalhe do app no painel; Apps no Auth | app não exige Auth; binding falhou (com causa); origem sem domínio |
| Pessoa / acesso / perfil | AppBinding (Auth) | criar, vincular, redefinir senha, revogar, desativar | gerenciador do Auth (Pessoas, projeto) | projeto sem pessoas; credencial pendente |
| Projeto (binding standalone) | Installation (Auth) | criar, editar origens, snippets, token de provisionamento | gerenciador do Auth (Apps › Novo projeto) | nenhum projeto; origem inválida |

- Value / Risk / Effort / Completeness: valor alto (fecha a promessa "instalar e funcionar" no primeiro app com login); risco médio (handoff e `ManagementPrincipal` tocam o Auth e o desktop); esforço médio (superfície nova no painel + três consertos conhecidos + bootstrap no Auth); completude alta para o cenário Play-managed, standalone provado em fatia seguinte.

## Option B — Standalone primeiro, Play depois (ordem do plano)

- Shape: seguir `plans/auth-online-subdomain.md` §16: provar deploy → setup → projeto → pessoa → perfil → login **sem o Play**, publicar SDK, e só então integrar o painel (Fase 6 do plano). O painel só ganha a seção Auth no fim.
- Operational surface: gerenciador do Auth completo desde o início (Setup, Apps, Pessoas, projeto, tokens); painel intocado até a última fase.
- Capability candidates and conditional lenses: os mesmos de A, mas o lens de integração (Bearer do dono, handoff) fica para o fim; ganha cedo o lens de operação standalone (Docker, compose, backup).

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Instalação standalone | owner local | setup, backup, restore, upgrade | Auth (Setup, Advanced) | sem owner (só `/setup`); banco indisponível |
| Projeto | Installation (Auth) | criar, editar, tokens, snippets | Auth (Apps) | nenhum projeto |
| Pessoa / acesso | AppBinding (Auth) | idem A | Auth (Pessoas) | idem A |
| Serviço Auth no painel | Installation (painel) | só na última fase | painel › Configurações › Auth | idem A, mais tarde |

- Value / Risk / Effort / Completeness: valor alto para projetos Node fora do ecossistema, mas adia o que o dono pediu hoje (Serviços no painel, binding sem seed); risco menor de regressão no desktop (o Play é tocado por último); esforço maior antes da primeira prova no VPS; completude alta no produto final, baixa na fatia 1 para o Play Online. O dono decidiu contra esta ordem em 04/set/2026, mas ela permanece registrada como alternativa válida.

## Option C — Auth totalmente absorvido pelo painel

- Shape: o painel modela pessoas, perfis, permissões e projetos nas suas próprias tabelas e telas, e usa o Auth apenas como motor de tokens por trás de uma API interna. Sem gerenciador separado; sem handoff.
- Operational surface: tudo no painel (Serviços › Auth › Pessoas, Perfis, Projetos); a UI React do Auth deixa de ser usada no VPS.
- Capability candidates and conditional lenses: repeated CRUD (pessoas, perfis, permissões, acessos, projetos) duplicado no painel; migration (dados que já vivem no Auth); permissions (RBAC do painel passa a espelhar o do Auth); localization (telas novas em pt-BR e en).

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Pessoa | Installation (painel) | criar, editar, senha, revogar | painel › Serviços › Auth › Pessoas | nenhuma pessoa |
| Perfil / permissão | App (painel) | criar, editar, vincular | painel › detalhe do app › Acessos | app sem perfis |
| Projeto standalone | Installation (painel) | criar, origens, snippets | painel › Serviços › Auth › Projetos | nenhum projeto |
| Serviço Auth | Installation (painel) | ativar, ver, reiniciar | painel › Serviços | idem A |

- Value / Risk / Effort / Completeness: valor de UX unificada; risco alto (duplica CRUD que o plano §2 proíbe, quebra o modo standalone e a paridade com o desktop, que administra pelo gerenciador do Auth); esforço alto (dezenas de telas e sincronização de dois modelos); completude baixa até tudo ser reescrito. Contradiz a decisão do dono de 04/set/2026 (papel do painel).

## Comparison

| Option | Value | Risk | Effort | Completeness | Recommended |
|---|---|---|---|---|---|
| A — gerido pelo painel com handoff | alto | médio | médio | alta (Play-managed), standalone depois | **sim** |
| B — standalone primeiro | alto (fora do Play), médio (no Play) | baixo–médio | alto antes da 1ª prova | alta no fim, baixa na fatia 1 | não (ordem rejeitada pelo dono) |
| C — absorvido pelo painel | médio | alto | alto | baixa | não |

## Recommendation

**Opção A.** Ela respeita as três decisões do dono (Play-managed primeiro; banco do VPS no v1; painel ativa, observa e abre o gerenciador), reaproveita o máximo do que já roda (instalador, rota, banco, SDK, SSO) e concentra o trabalho novo em três pontos verificáveis: superfície Serviços, binding com Bearer, bootstrap e handoff seguros. A Opção B continua sendo o caminho do produto standalone e entra como fatia seguinte, não como alternativa perdida.
