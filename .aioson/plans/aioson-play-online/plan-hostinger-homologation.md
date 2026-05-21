---
phase: 7
slug: hostinger-homologation
status: spike-parallel
depends_on: [runtime-core, caddy-proxy, panel-ui-core, install-wizard]
external_blocked: true
---

# Phase 7 — `hostinger-homologation`

## Scope

Research + adequação + submissão do AIOSON Play Online no Hostinger Apps Catalog. **Phase external-blocked** — depende de timeline e critérios da Hostinger; não bloqueia v1 launch. Pode rodar em paralelo com Phases 5-6.

**Status:** spike paralelo. Removido do P0 do PRD via pre-made decision #7 do manifest.

**Inclui:**
- Research dos requisitos técnicos Hostinger (formato submission, hardware mínimo, custos, SLA aceito, prazo)
- Adequação do script standalone pra rodar em ambiente Hostinger (constraints específicos)
- Adequação da UI inicial pra workflow Hostinger (post-install screen)
- Submissão formal e iteração

**Não inclui:**
- Versão "white-label" pra Hostinger — Play Online mantém branding próprio
- Hostinger Builder (alternativa a Hostinger Apps) — avaliação separada se Apps não rolar

## Entities

Nenhuma entity nova de DB. Phase é predominantemente **research + ops**.

## User flows cobertos (do PRD)

- Flow 1 inteiro (Hostinger 1-click installation) — viabilização

## Acceptance criteria

ACs aqui são **process-oriented**, não code-oriented:

- **AC-HH-01:** Doc `docs/hostinger-homologation.md` (novo no repo `aioson-play-online`) com requisitos consolidados publicado em ≤ 2 semanas de start da fase. Conteúdo mínimo: requisitos técnicos Hostinger, ambiente VPS Hostinger mais barato testado, contato/portal de submissão, prazo médio resposta.
- **AC-HH-02:** Script de instalação testado em VPS Hostinger Cloud Startup (plano mais barato com requisitos mínimos) — instalação completa em ≤ 30min, app exemplo rodando.
- **AC-HH-03:** Submissão formal no Hostinger Apps Catalog (ou alternativa equivalente da Hostinger) entregue; ticket/aplicação documentada.
- **AC-HH-04:** Resposta da Hostinger documentada: aceito / pendente / rejeitado + razões. Plano B se rejeitado (Hostinger Builder, parceria de marketing, foco em outras hospedagens).
- **AC-HH-05:** Se aceito: Play Online listado no Hostinger Catalog (1-click install funcional) em ≤ 6 meses post-submission.
- **AC-HH-06:** Iteração de feedback: 3 rounds de issues resolvidos com a Hostinger se necessário.

## Implementation sequence

1. Research inicial (1-2 semanas) — explorar Hostinger Apps Catalog, contatos, requisitos
2. Setup VPS Hostinger pra testes (ambiente comum mais barato + um mid-tier pra validar limites)
3. Adequação técnica baseada nos requisitos descobertos
4. Submissão formal
5. Iteração de feedback
6. Lançamento (se aprovado) ou pivot pra Plan B

## External dependencies

- Contato direto com Hostinger (Partner program, Apps Catalog team)
- Ambiente VPS Hostinger pra testes (custo: ~$5-10/mês durante a fase)
- Phases 1-4 do Play Online estáveis (sem isso, nada pra submeter)

## Notes for @product (responsibility)

- **Esta fase é majoritariamente coordenação/negociação, não código.** @product follow-up deve ownerizar a relação com Hostinger.
- **Plan B explícito**: se Hostinger rejeitar ou demorar 6+ meses, foco shift pra:
  - (a) Outras hospedagens brasileiras (KingHost, Locaweb) que tenham Apps Catalog
  - (b) Marketing direto pra usuários DigitalOcean/Hetzner/Vultr (sem 1-click mas mercado dev mais técnico)
  - (c) Hostinger Builder (alternativa interna da Hostinger se Apps Catalog não rolar)

## Notes for @dev

- **Adequação script standalone**: Hostinger VPS comum vem com Ubuntu/Debian + acesso root via SSH. Sem grandes desvios do ambiente genérico.
- **Validação real em VPS Hostinger**: criar conta de teste + spin up VPS + rodar instalação completa antes de submeter.
- **Branding**: Play Online mantém identidade; no painel post-install do Hostinger pode haver tag "Powered by AIOSON" se Hostinger exigir.

## Notes for @qa

- **Instalação 1-click via Hostinger** (após aprovação): cliente clica no catálogo → VPS provisionado → script executado automaticamente → URL recebida por email.
- **Persistência após reboot**: PM2 + apps voltam automaticamente via systemd + `pm2 resurrect`.
- **Recursos VPS Hostinger Cloud Startup**: 4GB RAM, 1 vCPU, 50GB SSD — Play Online + 2-3 apps simples cabem.

## Reference sources (phase-specific)

- `researchs/selfhosted-installer-pattern-2026/summary.md` — Hostinger Database Connect Wizard mencionado como pattern relevante
- Hostinger documentação pública (a coletar): https://www.hostinger.com/tutorials/
- Hostinger Apps Catalog (UI a explorar): https://www.hostinger.com/apps (URL aproximada)

## Risco de cronograma

Esta fase é **external-blocked**. Cronograma realista:
- Research: 2-3 semanas
- Setup + adequação: 2-3 semanas
- Submissão: imediata
- Resposta Hostinger: 2 semanas a 3 meses (desconhecido)
- Iteração: variável

Total realista: **3-6 meses do start até listing público**. NÃO bloqueia v1 launch (que sai com script standalone como caminho garantido).
