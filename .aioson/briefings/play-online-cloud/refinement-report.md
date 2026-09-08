# Refinement Report — play-online-cloud

- Source briefing: .aioson/briefings/play-online-cloud/briefings.md
- Feedback: .aioson/briefings/play-online-cloud/refinement-feedback.applied-round1.json
- Source hash: 2159dc96d33f581d5b8e54df0ca12d56a788295303b51f6e01b6722a7239db80
- Applied hash: 30eb737748a104ed47b9378b81dff6feaadd86e1c6888c987803690158c16ab1
- Status: applied
- Round: 1
- Next action: approve_briefing
- Approved review authority: binding

## Approved Review Decisions

- F1 [structured_selection] proposed-solution: public-fleet-in-repo — Público, neste repositório; painel segue free
- F2 [structured_selection] risks: download-gate-aioson-com — Gate no download: aioson.com exige assinatura do app para entregar o build PAID; app-runtime-revalidation — Revalidação em execução pelo próprio app
- F3 [structured_selection] proposed-solution: catalog-only-official-v1 — Só Catálogo na v1 oficial; Git desligado por configuração
- F4 [structured_selection] risks: quota-idle-policy — Grátis com quota e adormecimento por ociosidade
- F5 [structured_selection] open-questions: replace-plan-gate-both-editions — Substitui, nas duas edições: conta gratuita vê o catálogo; app PAID exige assinatura do app
- F6 [structured_selection] problem: add-operator-persona — Sim, como terceira persona com JTBD próprio
- F7 [structured_selection] open-questions: commit-later-slice — Sim, como compromisso entregue em fatia posterior
- F8 [legacy_recommendation] themes: legacy-recommendation — Ao aplicar o round, reescrever Theme 1, Theme 7, Risk 5 e Risk 6 conforme a opção escolhida em F1, registrar a Opção A como "plano de controle aberto" em solution-options.md e reduzir a Open question 4 à política de marca; o @architect define a fronteira interna (onde o modo hospedagem vive no monorepo e como é implantado).
- F9 [legacy_recommendation] proposed-solution: legacy-recommendation — Manter prototype: not_applicable e marcar a Open question 15 como resolvida; cada PRD de camada faz seu passe visual sobre o painel v1 em produção, como o briefing já declara.

## Approved Source References

- LICENSE
- README.md
- .aioson/briefings/play-online-cloud/briefings.md
- apps/core/src/install-wizard/marketplace-client.ts
- .aioson/docs/integrations/platform-architecture.md
- .aioson/docs/integrations/play-online-vps-catalog.md
- .aioson/docs/integrations/aioson-endpoint-protocol.md
- .aioson/briefings/play-online-cloud/solution-options.md
- .aioson/context/prd-play-online-refoundation.md
- .aioson/briefings/play-online-refoundation/briefings.md

## Findings

- F1 [pending-decision/high/blocking] (accepted) proposed-solution: Na ativação do Refiner (07/set/2026) o dono reconsiderou a exclusividade: "o cliente pode fazer a mesma coisa, quem instalar o VPS no painel poderia lançar esse serviço; acho que não é realmente o problema, pode tudo ficar aqui mesmo e continuar free o painel, pois o valor vai estar nos apps". A evidência sustenta a leitura: LICENSE é AGPL-3.0-only e a cláusula 13 só obriga quem modificar o painel a publicar as modificações, não impede ninguém de operá-lo como serviço; README.md declara "o painel é livre e self-hosted". A exclusividade por segredo de código (PROM-04) e o repositório privado (PROM-11, decisão 3 de 07/set) protegem apenas a operação, não o valor. Aceitar uma localização pública rebaixa PROM-04 e PROM-11 para not_applicable com a justificativa do dono, o que o contrato de completude exige que seja aprovado explicitamente.
- F2 [risk/high/blocking] (accepted) risks: "O valor vai estar nos apps" só se sustenta se o direito por app for imposto fora do painel. Hoje não é: apps/core/src/install-wizard/marketplace-client.ts baixa o build em /api/marketplace/apps/{slug}/versions/{version}/download sem cabeçalho Authorization (linha 41); a única verificação é o checksum x-checksum-sha256 (linha 62). O aioson.com entrega qualquer build publicado a quem pedir. No desktop, o gate de app PAID mora no host Play (src-tauri/src/licensing/, platform-architecture.md §4), não no app. Com painel e modo hospedagem públicos, um fork remove qualquer verificação do lado do host. O briefing hoje descreve o direito por app como consulta do painel ao aioson.com, o que é o elo mais fraco.
- F3 [pending-decision/high/blocking] (accepted) proposed-solution: O canal Repositório executa build e runtime de código do cliente. Na edição hospedada oficial isso é execução de código arbitrário dentro da infraestrutura da AIOSON (Risk 3). O briefing recomenda v1 oficial só com o canal Catálogo e a capacidade (f) "canais habilitáveis por configuração" permite desligar o Git por instalação. A decisão ainda é do dono (Open question 1).
- F4 [pending-decision/high/blocking] (accepted) risks: Com painel gratuito e apps FREE, uma instância hospedada consome CPU, memória e disco da AIOSON sem receita (Risk 1). O briefing não fixa política e a viabilidade da edição oficial depende dela (Open question 2). Se o modo hospedagem for público (F1), a política é da operação da AIOSON e não do código.
- F5 [pending-decision/high/blocking] (accepted) open-questions: A decisão 4 de 07/set (cobrança por app sem exigir plano do Play) contradiz a regra vigente de 02/set/2026: o catálogo VPS é filtrado pelo plano do dono e uma conta sem direito recebe 403 (play-online-vps-catalog.md §5; RULE-refound-07 e BR-refound-10 no PRD da refundação). Duas regras não podem coexistir sem dizer qual vale para quem (Open question 11, Risk 9).
- F6 [scope-suggestion/medium] (accepted) problem: Se o modo hospedagem for público (F1), surge um público que o briefing não nomeia: o operador terceiro, agência ou empresa de hospedagem, que roda o modo hospedagem para os próprios clientes. É a continuação natural do fluxo agência→cliente da refundação (CAP-refound-agency-publish, deferido) e da distribuição via Hostinger (Phase 7 nunca executada). O JTBD do cliente consumidor e o do dono do produto ficam como estão.
- F7 [pending-decision/medium] (accepted) open-questions: Logo depois do caminho feliz, um cliente hospedado espera poder sair para um VPS próprio, e um cliente de VPS pode querer migrar para a edição hospedada. É o mesmo painel e o mesmo banco, então a portabilidade é viável; o briefing a registra como Open question 16 sem compromisso.
- F8 [gap/medium] (accepted) themes: Se F1 escolher uma localização pública, quatro trechos do briefing ficam desatualizados: Theme 1 (a fronteira deixa de ser público × privado e passa a ser painel single-tenant × modo hospedagem, com unidade de deploy própria no monorepo), Theme 7 e Risk 6 (a AGPL e o acordo de cessão deixam de ser condição da edição paga; resta apenas a política de marca "AIOSON Play" para operadores terceiros), Risk 5 (a divergência lenta vira crescimento de escopo do repositório público) e a Opção A de solution-options.md (o plano de controle passa a ser aberto). Open question 4 encolhe para marca.
- F9 [scope-suggestion/low] (accepted) proposed-solution: Open question 15 pede que o Refiner confirme prototype: not_applicable. Auditoria das superfícies deste repositório: estado novo do catálogo (app visível sem direito, com saída para assinar), destino da borda no guia de domínio e desligamento de canal em configurações são mudanças de estado em telas existentes do painel v1; "Criar meu Play" e a assinatura de app vivem no aioson.com, fora deste repositório. Não há tela nova cuja composição precise de protótipo antes do PRD.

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
