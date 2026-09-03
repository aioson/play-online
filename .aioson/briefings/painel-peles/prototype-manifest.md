---
feature: painel-peles
status: approved
prototype: .aioson/briefings/painel-peles/prototype.html
identity: .aioson/context/identity.md
design_skill: interface-design
references: declined
surface_mode: operate
created_at: "2026-09-03"
approved_at: 2026-09-03T21:17:37.827Z
---

# Prototype manifest — Peles do painel Play Online

## O que este protótipo é

O painel do Play Online vestindo as oito peles, com a superfície de produto que o
refinamento decidiu: **Configurações › Aparência**, onde o operador
pré-visualiza uma pele no painel inteiro antes de aplicar.

É a consolidação da run `variant-a` da exploração `play-online-skins`, que o dono
selecionou, agora pertencente à feature. A direção visual está congelada; o que
mudou foi o que era bancada de exploração:

- a barra de exploração (chips de pele, abas de superfície, ficha da pele) saiu;
- entrou a tela Aparência, que é onde a escolha mora no produto;
- o padrão declarado da pele Legado passou de claro para escuro, acompanhando a
  polaridade do produto decidida na rodada 2;
- as seis famílias de fonte passam a ser entregues de verdade, por host de fontes
  aqui e por `next/font` em produção.

**Mock apenas.** Não há backend, integração ou persistência de servidor.
Publicar, desinstalar e o gate simulam o resultado com temporizadores. Recarregar
reseta o estado do card Deploy. A pele e o tema escolhidos persistem em
`localStorage`, que aqui faz o papel do cookie que em produção o servidor grava e
lê antes do primeiro render.

## Visual direction

- register: `operate`. O visitante veio operar, não se encantar. O eixo
  premium é familiaridade e precisão: um fluente confia na tela na primeira
  olhada e a ferramenta some dentro da tarefa. Ornamento aqui é estranheza sem
  propósito.
- thesis: uma assinatura, todas as peles. O painel deixa de ter paleta e
  passa a ter contrato de slots. A pele Aioson aplica o Design-DNA Tinta & Ouro
  com o ouro reservado à marca e ao gate; as outras sete preenchem os mesmos
  slots sem mover uma tela, uma ação ou um estado.
- anti-goals:
  1. nenhum azul estrutural na pele de assinatura, porque o cinza da família é
     quente e a prata é acento, nunca fundo;
  2. nenhum gradiente de dashboard genérico, parede de cartões iguais ou brilho
     colorido sem estado por trás;
  3. nenhuma cor sem dono, e nenhum tipo de display dentro do chrome do app.
- composition signature: shell de três regiões com densidade de operação,
  onde a única superfície que se permite vitrine é a grade de peles em Aparência,
  e cada cartão de pele é uma miniatura fiel do próprio painel naquela pele.
- signature move: a batuta do eyebrow (D-01 do DNA), o traço de 26 por 2px
  que surge do nada antes de toda rubrica em mono, mais a pauta (D-02) como
  divisor de seção com o compasso no metal do produto. Cada pele redesenha os
  dois dispositivos com o próprio metal, e é isso que faz a troca de pele parecer
  troca de sistema e não troca de cor.

## Screen inventory

| Objeto principal | Tela | Rota | Superfície de gestão |
|---|---|---|---|
| Preferência de aparência (pele e tema) | Configurações › Aparência | `#aparencia` | Grade das oito peles com pré-visualização, aplicar, cancelar e restaurar padrão; segmento de tema |
| App instalado | Apps instalados | `#painel` | Grade com estado, abrir e administrar por app |
| App instalado | Detalhe do app | `#detalhe` | Cards Deploy, Banco, Domínio, Informações e Zona de perigo |
| Entrega do canal Projetos | Card Deploy | `#pendencia` | Lista de entregas, ambiente, publicar em teste, gate de produção |
| Sessão | Login | `#login` | Formulário com os estados de indisponível e bloqueado |
| Contrato de tokens | Tokens e contraste | `#tokens` | Evidência: slots da pele em uso, contraste medido no navegador, as três vozes |

## Core interactions

- `aparencia.previsualizar-pele`
- `aparencia.aplicar-pele`
- `aparencia.cancelar-previsualizacao`
- `aparencia.restaurar-padrao`
- `aparencia.alternar-tema`
- `topbar.alternar-tema`
- `navegacao.estado-ativo`
- `app.abrir-administracao`
- `deploy.trocar-ambiente`
- `deploy.publicar-em-teste`
- `deploy.abrir-gate-de-producao`
- `deploy.confirmar-backup`
- `deploy.publicar-em-producao`
- `app.desinstalar-com-confirmacao`
- `tokens.medir-contraste`
- `guia.abrir-e-fechar`

## Runtime matrix

- primary: #aparencia
- entrada: #painel
- aparencia-porcelana: #aparencia/aioson/light
- pele-classica: #painel/papel/light
- pele-ousada: #painel/aurora/dark
- pele-legado: #painel/legado/dark
- detalhe: #pendencia
- gate: #gate
- em-dia: #em-dia | state=empty
- apps-vazio: #vazio | state=empty
- publicando: #publicando | state=loading
- falha: #falha | state=error
- login: #login
- login-indisponivel: #login-indisponivel | state=error
- login-bloqueado: #login-bloqueado | state=error
- tokens: #tokens

Qualquer vista aceita pele e tema fixos na própria rota:
`#<painel|detalhe|aparencia|login|tokens>/<pele>/<tema>`.

## Quality evidence

- verdict: pass
- evidence: .aioson/context/features/painel-peles/visual-evidence.json
- craft: 4/4
- precision: 86/100 (barra 60)
- runtime: measured
- routes: 16

Medido em 2026-09-03 (21:12 UTC) com `verify:artifact --kind=visual --runtime --screenshots`,
Playwright Chromium empacotado, 16 rotas por dois viewports (1280px e 360px), 32
capturas. Sem estouro horizontal, sem elemento cortado, sem reprovação de
contraste em nenhuma rota. O marcador do diferencial (`data-aioson-primary`, a
grade das oito peles) foi medido visível e acima da dobra na rota primária, nos
dois viewports. Alvos de toque abaixo de 44px no mobile: zero.

**Caminhada de promessas.** `aioson browser:run` com
`walkthrough-peles.json`: **59 de 59 passos**, relatório em
`.aioson/briefings/painel-peles/browser/peles-do-painel.json`. Onze promessas
demonstradas na tela, não afirmadas: PROM-pp-01, 02, 03, 04, 05, 06, 07, 08, 09,
10 e 14, todas `pass`. Prova de estado real e não de aviso: aplicar uma pele e
recarregar mantém a escolha; pré-visualizar não altera a pele aplicada.

**Caminhada de primeiro contato**, executada por um agente isolado que só viu as
telas, sem ler briefing, PRD ou este manifesto. Ele descreveu o produto como "um
painel de administração que roda no seu próprio servidor... este protótipo está
focado em escolher a pele (o visual) e o tema, deixando claro que trocar de pele
muda só a pintura, não as telas nem as ações", e nomeou corretamente a função das
seis telas. Isso bate com PROM-pp-05 e PROM-pp-06, então não há falha de
completude. Cinco achados dele viraram correção nesta passada:

1. **A tela não dizia como uma pele em pré-visualização vira a pele aplicada**,
   porque o botão Aplicar só nascia depois do primeiro toque. A barra agora
   existe em repouso, com Aplicar e Cancelar visíveis e desabilitados, e uma
   linha que ensina o mecanismo antes de qualquer clique.
2. **O guia da primeira abertura seguia o usuário** e tapava metade do card
   Deploy. Agora ele se fecha na primeira navegação e volta pelo `?` da topbar.
3. **Os seletores de estado do mock pareciam controle do produto.** Passaram a se
   chamar "Só no protótipo · ver outro estado".
4. **Catálogo, Domínios e Logs eram controle morto**, todos voltando para a mesma
   lista. Agora dizem, ao toque, que a tela existe no painel real e não neste
   protótipo.
5. **O e-mail na topbar levava ao login sem dizer o que fazia.** Virou texto, com
   um "Sair" separado e explícito.

Também da mesma leitura: a pauta do divisor (D-02) foi lida como "gráfico vazio
ou barra de progresso quebrada", então caiu de 33px para 17px e voltou a ler como
régua ornamental; o card Pele ganhou uma linha dizendo o que é uma pele; e
"Restaurar padrão" virou "Restaurar o padrão do produto".

O restante do que ele estranhou é do painel, não desta feature, e está preservado
como evidência para o briefing visual: falta de tela de logs, de backup, de
rollback, de variáveis de ambiente e de saúde do servidor; jargão em "exige
migrate", "gate de produção" e "single-tenant"; e "Repositório" com três sentidos
diferentes. Nada disso é pele, e PROM-pp-06 proíbe resolver por aqui.

**Microinterações da assinatura**, ambas honrando `prefers-reduced-motion`:

1. O cartão de pele levanta 2px no hover com a sombra tokenizada e ganha o anel
   da marca quando vira a pele ativa. É o gesto que diz "isto é escolhível".
2. A poeira de ouro (D-04) respira em 8s atrás do hero do login, estática na
   porcelana e sob movimento reduzido, e cada pele a redesenha com o próprio
   metal.

**Guia da primeira abertura:** 4 passos em linguagem leiga traduzidos das
promessas, ancorados em `data-aioson-tour`, dispensável e reabrível pelo `?` da
barra do topo. Verificado no passo 2 da caminhada.

### Avisos medidos e a razão de cada um

- **Aderência a token 47%.** É estrutural, não desleixo: os oito blocos de pele
  **são** os valores literais do contrato. Fora deles o CSS referencia slot. O
  medidor conta 195 literais, dos quais a esmagadora maioria vive nos blocos
  `:root[data-skin]`. É por isso que `tokens` marca 0/2 na precisão e ainda assim
  o total fica em 86.
- **Home de gestão sem widgets de decisão.** Decisão do dono na rodada 2 (achado
  F8): a pele não muda composição, porque PROM-pp-06 proíbe. A regra
  `management-home-widgets` fica deslocada por promessa do dono, e R1-D-25 segue
  com dono no briefing visual do painel.
- **Sistema de acabamento raso (1/7).** O register `operate` declara **uma**
  estratégia de profundidade: borda. Cinco degraus tonais (`--tinta`,
  `--tinta-2`, `--superficie`, `--superficie-2`, `--solido`), lavagens tingidas
  por papel de acento em badge e callout via `color-mix`, e sombra em exatamente
  dois lugares, o modal e o cartão que levanta. Empilhar textura e mistura por
  cima seria ornamento numa superfície de operação, o que o nó `vq-026` chama de
  estranheza sem propósito.
- **Ambição de movimento.** A superfície de assinatura em movimento existe e é a
  poeira de ouro, mas ela vive só no hero do login, por decisão de register: no
  painel de trabalho, movimento ambiente não explica estado nenhum. O que a
  substitui na área de trabalho é movimento de estado: 150ms a 250ms de retorno
  no hover, na troca de pele e na entrada do toast.
- **Repetição de paleta com o projeto aioson-com (Δ1°).** É a tese, não um
  descuido: a pele Aioson **é** o Design-DNA do aioson-com aplicado ao painel. As
  outras sete peles diversificam, e a Legado é de outra família inteira.
- **Caixa de confirmação do gate em 28px no mobile.** É uma caixa nativa dentro
  de uma linha de rótulo com 44px de altura, que é o alvo real do toque. Aumentar
  o quadrado além disso deformaria o controle.

### Limitações honestas da medição

- A fidelidade de produção não foi medida aqui: este arquivo é mock e o painel
  real não foi tocado. PROM-pp-12 (primeiro render sem piscada) é medível só no
  painel, pelo QA.
- Hover e pares com transparência continuam sem medição de contraste, como a
  exploração já registrava. A tabela mede os pares de hex sólidos.
- O agente de primeiro contato leu telas e capturas, não usou o produto real: ele
  não pode confirmar nada sobre integração, servidor ou persistência.

## Limitações

- Mock apenas: nenhum backend, nenhuma integração, nenhuma persistência de
  servidor. O protótipo modela o contrato visual e de interação, nunca prova
  integração.
- A persistência real é cookie lido pelo servidor antes do primeiro render. Aqui
  é `localStorage`, então este arquivo **não** prova a promessa de render sem
  piscada (PROM-pp-12); isso é medido no painel real, pelo QA.
- As faces vêm de host de fontes. Sem rede, o navegador cai nas pilhas de
  fallback declaradas, que preservam hierarquia e escala.
- A tabela de contraste é calculada no próprio navegador pela fórmula da WCAG 2 a
  partir dos hex dos slots. Pares com transparência, como as linhas, não entram.
