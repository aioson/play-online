---
slug: loja-e-operacao-no-vps
created_at: 2026-11-03
recommended: C
---

# Solution options: a loja do Play chega ao VPS, e o dono opera sem SSH

> Exploratório. Nenhuma opção está aprovada aqui; `@product` escolhe.

## Option A: só a porta da loja

- **Forma:** verificação de compatibilidade no desktop, projeção da rota de publicação no Catálogo VPS e loja por padrão. Operação fica como está.
- **Superfície operacional:** relatório de compatibilidade no Deploy do desktop; motivo de recusa no Catálogo do painel.
- **Capacidades candidatas:** verificação, opção de desligar, suporte ao formato de pacote escolhido, caminho para os 34 apps atuais.

| Objeto | Pai / dono | Ações necessárias | Superfície de gestão | Estados vazio / erro |
|---|---|---|---|---|
| Relatório de compatibilidade | Versão do app, publicador | ver, repetir | aba Loja do Deploy no desktop | sem verificação ainda; verificação falhou com o requisito e quem resolve |
| Elegibilidade ao VPS | Versão do app, publicador | ligar, desligar | aba Loja do Deploy no desktop | desligada pelo dev; recusada pela verificação |

- **Valor:** alto, entrega a promessa central do dono.
- **Risco:** alto. Mais apps chegam ao VPS sem que a atualização preserve dados e sem isolamento.
- **Esforço:** médio a alto, em três repositórios.
- **Completude:** baixa. A primeira atualização pode apagar dados de um cliente.

## Option B: só operação

- **Forma:** backup, avisos e saúde no painel, sem mexer na publicação.
- **Superfície operacional:** Configurações ganha política de backup e canais de aviso; o detalhe do app ganha restauração.
- **Capacidades candidatas:** agendamento, destino externo, restauração, avisos, leitura de disco e memória.

| Objeto | Pai / dono | Ações necessárias | Superfície de gestão | Estados vazio / erro |
|---|---|---|---|---|
| Política de backup | App, dono do painel | criar, editar, pausar | detalhe do app | sem política; destino inacessível |
| Cópia de backup | Política | listar, baixar, restaurar, expirar | detalhe do app | nenhuma cópia; cópia corrompida |
| Canal de aviso | Instalação, dono do painel | criar, testar, editar, remover | Configurações | sem canal; envio falhou |

- **Valor:** médio. Protege quem já está no VPS, que hoje são poucos apps.
- **Risco:** baixo. Não amplia o que roda no servidor.
- **Esforço:** médio, só neste repositório.
- **Completude:** baixa quanto à promessa do dono, porque a loja segue fechada.

## Option C: a porta e os dados primeiro, depois a rede de segurança (recomendada)

- **Forma:** três etapas, cada uma utilizável sozinha.
  1. Loja por padrão com verificação, e atualização que preserva dados.
  2. Backup, restauração, avisos e saúde.
  3. Deploy no push e rollback manual no canal Repositório.
- **Superfície operacional:** a união de A e B, mais estas:

| Objeto | Pai / dono | Ações necessárias | Superfície de gestão | Estados vazio / erro |
|---|---|---|---|---|
| Dados persistentes do app | Declaração do app | declarar; o Play preserva sozinho | manifest ou convenção; visível no detalhe do app | nada declarado; atualização recusada se não conseguir preservar |
| Deployment | App do canal Repositório | listar, reverter para uma versão | detalhe do app | primeiro deploy, sem versão anterior; reversão falhou e o app segue na versão atual |

- **Valor:** alto. Abre a porta sem expor o cliente à perda de dados.
- **Risco:** médio. Depende das Perguntas 1 e 2 do briefing; a primeira etapa pode começar só com apps oficiais e do próprio workspace.
- **Esforço:** alto no total, mas entregue por partes.
- **Completude:** alta, se as três etapas forem até o fim.

## Option D: o Dokploy como motor por baixo

- **Forma:** o Play Online vira uma camada de catálogo e de entrega agência→cliente sobre a API do Dokploy, que cuida de build, deploy, Traefik e bancos.
- **Superfície operacional:** telas do Play sobre a API do Dokploy, com os objetos dele por baixo.
- **Capacidades candidatas:** ganha de saída backup, rollback, avisos e métricas.

| Objeto | Pai / dono | Ações necessárias | Superfície de gestão | Estados vazio / erro |
|---|---|---|---|---|
| Serviço do Dokploy | Projeto do Dokploy | criado e gerido pelo Play via API | detalhe do app | Dokploy fora do ar; versão incompatível da API |

- **Valor:** médio. Entrega operação rápido, mas o público passa a precisar de Docker e de pelo menos 2 GB de RAM e 30 GB de disco.
- **Risco:** alto. Herda o histórico de segurança dele, com cerca de 60 alertas em um ano; descarta PM2, Caddy, `bancos-gerenciados` e `play-vivo`; e parte do que faltaria, como DNS e papéis, é paga.
- **Esforço:** alto, porque é uma reescrita do núcleo.
- **Completude:** média. Os apps da loja não rodam em container hoje.

## Comparison

| Option | Value | Risk | Effort | Completeness | Recommended |
|---|---|---|---|---|---|
| A: só a porta | Alto | Alto | Médio a alto | Baixa | Não |
| B: só operação | Médio | Baixo | Médio | Baixa | Não |
| C: porta e dados, depois rede de segurança | Alto | Médio | Alto, por etapas | Alta | **Sim** |
| D: Dokploy por baixo | Médio | Alto | Alto | Média | Não |

## Recommendation

A opção C é a única que entrega a promessa do dono sem criar um risco novo para o cliente: quem abre a loja precisa garantir que atualizar não apaga dados.

Duas respostas podem mudar essa recomendação:

- **Pacote protegido (Pergunta 2).** Se ele não rodar fora do Play, a primeira etapa precisa de um formato para VPS e fica bem mais cara.
- **Isolamento (Pergunta 1).** Se for pré-requisito para terceiros, a primeira etapa abre só para apps oficiais e do próprio workspace.
