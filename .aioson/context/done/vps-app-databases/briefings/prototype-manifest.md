---
feature: vps-app-databases
status: approved
identity: .aioson/context/identity.md
surface_mode: operate
design_skill: interface-design
approved_at: 2026-12-01T15:40:22.445Z
---

# Prototype manifest — Bancos dos apps na VPS

> Mock only — refresh resets, no backend. O protótipo mostra telas, estados e
> interações das decisões aceitas na rodada 1 (F1 a F14): a Bancada com os
> bancos dos apps do motor Docker, a credencial do app, as cópias e a
> restauração, as cópias de apps removidos, a página Serviços no Docker, o
> cartão do banco no app e, como referência para o `aioson-play`, os botões de
> "Bancos e dados" do Play Desktop. Ele não prova alcance pelo IP do contêiner
> (pergunta 8), túnel SSH, criação de usuário dentro do contêiner, `pg_dump`,
> restauração real nem a API do túnel.

## Design system decision

- Choice: `reuse`.
- Authorizing words: identidade de marca do projeto já registrada
  (`.aioson/context/identity.md`, `scope: brand`, Design-DNA v1 Tinta & Ouro,
  pele Aioson). Esta superfície é uma área do próprio painel; nenhuma identidade
  nova foi criada e nenhuma referência nova foi pedida.
- Scope: projeto (reuso da identidade de marca).
- Consolidation: não se aplica (reuso).

## Visual direction

- Register: material, na postura de operação (vem da identidade; numa superfície de operar, o acabamento é precisão, não ornamento)
- Thesis: antes de qualquer dado, o dono lê onde o banco mora e por onde ele pode ser alcançado; a faixa de alcance no topo de cada banco diz "internet: fechado" em prata, "dentro da VPS" e "pelo Play" em pátina, e só depois vêm árvore, consulta e cópias
- Anti-goals: nada de clone de phpMyAdmin ou Adminer; nada de diagrama de rede com nuvem e setas para explicar o Docker; nada de medidor em rosca para memória; nada de vermelho em tela cheia para banco parado ou erro; nenhum azul estrutural nem ouro fora de marca, ação primária e gate
- Signature move: a faixa de alcance, três segmentos com o compasso de 2 px da identidade, o primeiro sempre trancado em prata
- Composition signature: toda visão de banco abre com a faixa de alcance na largura do espaço de trabalho, a árvore "Bancos dos apps" à esquerda com o app dono antes do motor, e à direita as abas Consultar, Cópias e Credencial nessa ordem
- Composition family: bancada de três regiões (árvore por app · faixa de alcance + abas · resultado em grade) dentro do shell do painel
- Material family: granulação estática tokenizada, degraus tonais tinta → superfície → superfície 2, profundidade por borda; sombra só no modal
- Motion family: retorno de estado apenas (a faixa acende segmento a segmento ao preparar o acesso, as etapas da restauração avançam pela pauta, a linha alterada pisca em pátina, o toast sobe); tudo para num quadro sob movimento reduzido

## Screen inventory

| Core object | Route | Management surface | States demonstrated |
|---|---|---|---|
| Banco do app (contêiner) na Bancada | `#/bancada` | listar por app com motor, versão, tamanho e estado; abrir; ver tabelas; consultar; liberar escrita; editar célula e aplicar; devolver a somente leitura | populado, preparando o acesso (primeira abertura), falha ao preparar, banco parado, nenhum app com banco, comando recusado em somente leitura, comando aplicado |
| Banco da plataforma | `#/bancada` (rodapé da árvore), `#/servicos` | não gerenciável; "Por quê?" explica | oculto com motivo |
| Cópia do banco | `#/bancada/copias` | fazer agora, baixar (link de 15 min), restaurar (só o dono, nome + código, etapas) | com cópias, sem cópias, fazendo cópia, disco cheio, operação em curso, restaurado, negado ao co-administrador |
| Cópia de app removido | `#/removidos` | baixar, apagar com o nome do app (só o dono) | com cópias, vazio, negado ao co-administrador |
| Acesso da Bancada (usuário próprio) | `#/bancada/credencial` | trocar senha; desligado nos MySQL existentes (F3) | normal, MySQL existente |
| Credencial do app | `#/bancada/credencial` + modal | mostrar uma vez com código do autenticador, revelar, copiar, fechar apaga | aviso de superusuário (F4), código errado |
| Serviços no motor Docker | `#/servicos` | ler de novo, ligar o Auth, abrir banco na Bancada | populado, lendo, Docker sem resposta, Auth parado com motivo, ligando |
| Cartão do banco no app | `#/apps/teste-crud` | abrir na Bancada, baixar cópia (no contêiner certo), ver cópias | no ar, parado |
| Referência Play Desktop | `#/play-desktop` | abrir no Bancos, usar em outro programa (endereço, porta, usuário, senha), baixar cópia | preparando o túnel, pronto, banco parado |

## Core interactions

`abrir-banco-do-app`
`preparar-acesso-da-bancada`
`ver-motivo-banco-da-plataforma`
`abrir-tabela`
`executar-consulta`
`recusar-escrita-em-somente-leitura`
`liberar-escrita`
`editar-celula-e-aplicar`
`devolver-somente-leitura`
`fazer-copia`
`baixar-copia`
`restaurar-copia`
`negar-restauracao-ao-coadmin`
`baixar-copia-de-app-removido`
`apagar-copia-de-app-removido`
`trocar-senha-da-bancada`
`mostrar-credencial-do-app`
`ler-servicos-de-novo`
`ligar-auth`
`abrir-banco-pelos-servicos`
`abrir-banco-pelo-app`
`play-usar-em-outro-programa`
`play-abrir-no-bancos`
`trocar-tema`
`trocar-papel`

## Runtime matrix

- entry: `#/bancada`
- loading: `#/bancada?state=loading`
- empty: `#/bancada?state=empty`
- error: `#/bancada?state=error`
- parado: `#/bancada?db=agenda-clinica`
- copias: `#/bancada/copias`
- copias-vazio: `#/bancada/copias?state=empty`
- copias-disco: `#/bancada/copias?state=disk`
- success: `#/bancada/copias?state=restored`
- credencial: `#/bancada/credencial`
- removidos: `#/removidos`
- removidos-vazio: `#/removidos?state=empty`
- servicos: `#/servicos`
- servicos-loading: `#/servicos?state=loading`
- servicos-erro: `#/servicos?state=error`
- app: `#/apps/teste-crud`
- play: `#/play-desktop`

## Refinement budget

- Choice: refine (default).
- Authorizing words: `default` (o dono não pediu para parar).
- Cycle: 1 de 1 consumido (inspecionar → consertar → verificação final), encerrado em 01/12/2026. Outro ciclo precisa de novo pedido explícito.

## Quality evidence

- verdict: pass
- evidence: .aioson/context/features/vps-app-databases/visual-evidence.json
- craft: 2/4
- runtime: measured
- routes: 17

Medição final de 01/12/2026 (`kind=visual --runtime --screenshots`): precisão de
operação 86/100 (barra 60; tokens, ritmo, estados, chrome, sinais e dialeto no
grau máximo), 17 rotas da matriz em celular e desktop, estados loading, empty,
error, disabled e focus presentes, tokens 100%, nenhum espaço fora da grade,
nenhum sinal de geração (`tells 0`) e nenhum travessão na prosa. O marcador
`data-aioson-primary` está na bancada, dentro da primeira dobra no desktop e no
celular.

Avisos que ficam, com o motivo:

- **Fonte "não entregue" na leitura estática (grau 0 de tipo, craft 2/4).** A
  entrega é a mesma do protótipo aprovado da `bancos-gerenciados`: Inter e
  JetBrains Mono pelo host de fontes, com as pilhas da identidade como reserva.
  A leitura estática só vê o CSS das classes que estão no HTML inicial; o resto
  da tela é desenhado pelo script. Em produção a entrega é `next/font`.
- **Acabamento material 2/7.** A identidade fixa uma estratégia de profundidade
  só, a borda; sombra só no modal (`identity.md`, Radius & depth). O
  acabamento é granulação tokenizada, degraus tonais e lavagens por papel.
- **Tabelas largas no celular.** A grade de resultado e as tabelas de Serviços
  rolam dentro da própria caixa (`overflow:auto`); a página não rola de lado.
- **Sem widgets de painel de gestão.** A Bancada é uma superfície de operar um
  banco, não a casa de um painel de gestão; os números que decidem (memória,
  tamanho, espaço livre) estão onde a decisão acontece.
- **Paleta parecida com o aioson.com.** É a mesma identidade de marca, de
  propósito (Design-DNA Tinta & Ouro).

Checagens do ciclo de refinamento (01/12/2026):

- **Medição inicial:** veredito `fail` por texto recortado em rótulos só para
  leitor de tela, seis rótulos acima de título, alvos de toque pequenos no
  celular e tabelas empurrando a página no celular. A captura do desktop
  mostrou o cadeado do lacre de escrita sem tamanho, ocupando a área toda.
- **Passada única de polimento:** rótulos viraram `aria-label`; os rótulos
  acima de título saíram; alvos de 44 px no celular; colunas em `minmax(0,1fr)`;
  ícone do lacre com tamanho; consulta de contêiner na área de trabalho (a faixa
  vira uma coluna quando o espaço aperta), `:has()` liga a moldura da bancada
  ao lacre aberto, e `text-wrap` nos títulos e parágrafos.
- **Microinterações da assinatura** (todas param sob movimento reduzido): a
  faixa acende "Dentro da VPS" enquanto o Play prepara o acesso na primeira
  abertura; as etapas da restauração avançam pela pauta; a linha alterada pisca
  em pátina; a moldura da bancada ganha ouro enquanto a escrita está liberada.
- **Tour** de cinco passos com `?` persistente, cada passo ancorado numa região
  `data-aioson-tour` e traduzido de uma promessa (PROM-01, PROM-10, PROM-02,
  PROM-03/04, PROM-08).
- **Walkthrough do protótipo:** `walkthrough-prototipo.json`, 102 de 102
  passos, relatório em `browser/vps-app-databases-prototipo.json`; PROM-01 a
  PROM-06 e PROM-08 a PROM-12 provados.
- **Revisão de primeiro contato** (agente sem contexto, só a árvore de
  acessibilidade das 7 telas): descreveu cada tela como o briefing promete.
  Nenhuma divergência bloqueante. Consertos que saíram dela: a conta de memória
  de Serviços não fechava (agora 363 + 397 = 760 MB); a cópia de app removido
  repetia a data e o tamanho de outra cópia; a célula oferecia edição em
  somente leitura; a faixa mudava entre abas quando a rota abria direto em
  Cópias; textos mais simples para a credencial, o banco da plataforma, o Auth,
  o proxy e o core. Ficou como está, com motivo: "Abrir no Bancos" é o nome do
  gerenciador do Play Desktop no pedido do dono (SRC-001); o jargão de Serviços
  (contêiner, Redis, Caddy) aparece sempre ao lado de uma frase simples.
