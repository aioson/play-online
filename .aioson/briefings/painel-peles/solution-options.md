---
slug: painel-peles
created_at: 2026-09-03
recommended: option-a
---

# Solution options — Peles do painel Play Online

> Exploratório. Nenhuma opção está aprovada aqui; o @product escolhe. A direção visual (variant-a) é fixa em todas; o que varia é a forma de entrega e a superfície de gestão.

## Option A — Contrato mais as oito peles, escolha pelo operador

- Shape: contrato de slots em `globals.css` e no mapa do Tailwind; oito blocos de pele com claro e escuro; seletor de pele com pré-visualização; pele e tema em cookie lidos pelo servidor.
- Operational surface: um objeto (a preferência de aparência), sem dado novo no banco.
- Capability candidates and conditional lenses: trocar pele; trocar tema; pré-visualizar antes de aplicar; redefinir para o padrão; lente de acessibilidade (contraste medido, foco, movimento reduzido); lente de localização (rótulos do seletor em pt-BR e en); lente de persistência (cookie por pessoa).

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Preferência de aparência (pele + tema) | Pessoa autenticada (dono ou MEMBER); alternativa: instalação | listar peles, pré-visualizar, aplicar, redefinir, alternar tema | Configurações › Aparência, com atalho de tema na topbar | Sem cookie: padrão do produto (Aioson, tema da pergunta 1). Fonte não entregue: pilha de fallback declarada. Pele desconhecida no cookie: padrão, sem erro visível |

- Value / Risk / Effort / Completeness: valor alto (cumpre as três promessas de pele de uma vez); risco médio (peso de fontes, QA visual por pele × tema); esforço médio (migração de tokens é a parte cara e é a mesma em todas as opções; cada pele extra é um bloco de CSS já medido); completude alta.

## Option B — Contrato mais Aioson e Legado, as outras seis atrás de sinalizador

- Shape: a mesma migração de tokens; só duas peles visíveis; Grafite, Papel, Forja, Aurora, Cobalto e Solar entram no CSS mas ficam ocultas por sinalizador até um segundo corte.
- Operational surface: a mesma da opção A, com lista de duas.
- Capability candidates and conditional lenses: os mesmos da A, menos as faces de fonte extras.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Preferência de aparência | Pessoa autenticada | listar (duas), aplicar, redefinir, alternar tema | Configurações › Aparência | Os mesmos da A |

- Value / Risk / Effort / Completeness: valor médio (a assinatura e a reversibilidade chegam; o pedido de peles clássicas e chamativas fica adiado); risco baixo; esforço um pouco menor (sem Fraunces, Manrope e IBM Plex); completude parcial contra PROM-pp-02 e PROM-pp-03.

## Option C — Contrato mais peles mais editor de pele que absorve a cor do portal

- Shape: tudo da opção A, mais um editor que permite ao dono derivar uma pele própria (marca, produto, polaridade) e que substitui `PortalConfig.primaryColor`, fazendo o portal do cliente herdar a pele do painel.
- Operational surface: pele customizada vira dado por instalação no banco, com validação de contraste no servidor.
- Capability candidates and conditional lenses: criar pele; editar; validar contraste antes de salvar; exportar e importar; aplicar ao portal; lente de segurança (hex validado); lente de migração (a cor atual do portal vira semente da pele custom).

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Pele customizada | Instalação (dono) | criar, editar, validar, aplicar, arquivar, restaurar | Configurações › Aparência › Personalizar | Sem pele custom: lista das oito. Contraste reprovado: salvar bloqueado com o par reprovado nomeado. Portal sem pele: cor atual |

- Value / Risk / Effort / Completeness: valor alto para donos que querem a própria marca no portal; risco alto (validação de contraste no servidor, dado novo, portal não inspecionado); esforço alto; completude alta, mas atende a uma promessa que o dono não fez (PROM-pp-13 é `not_applicable`).

## Comparison

| Option | Value | Risk | Effort | Completeness | Recommended |
|---|---|---|---|---|---|
| A | alto | médio | médio | alta | sim |
| B | médio | baixo | médio-baixo | parcial (PROM-pp-02, PROM-pp-03 adiadas) | fallback se fontes ou QA não couberem |
| C | alto | alto | alto | alta, além do pedido | não agora |

## Recommendation

Opção A. A parte cara, a migração de tokens e a persistência com SSR, é igual nas três; as seis peles além de Aioson e Legado custam blocos de CSS já medidos mais as faces de fonte, e é isso que a pergunta 6 do briefing mede antes do PRD fechar. Se o orçamento de fontes ou o QA visual por combinação não couber na fase, cair para B sem perder o contrato. C fica como evolução depois que o portal for inspecionado.
