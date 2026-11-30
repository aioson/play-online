# Pedido do dono: VPS gerenciada pelo Play desktop, com o Play Online em Docker

> Fonte para um futuro `@briefing` neste repositório. Não é PRD nem decisão de escopo aprovada aqui.
> A feature do lado do Play desktop é `vps-server-setup` em `C:\dev\aioson-play`
> (`.aioson/briefings/vps-server-setup/briefings.md`).

## A ideia, nas palavras do dono (27–28/11/2026)

- "imagine eu vou na hostinger e compro um vps e pego o ip + usario root e senha e através da
  configuração pelo play ele ir instalar o aioson play online e configurar tudo e depois ele publicar
  o app nodejs que detecte qual banco precisa, se precisa do redis e publicar o site no play e depois
  o usuário só iria precisar cadastrar no cloudflare o ip do servidor apontando o dominio e o site
  abriria online"
- "Um grande detalhe, precisa ser um vps vazio somente com o linux, limpo, para evitar que o cliente
  coloque errado e configure um servidor errado e seja apagado e zuado"
- "Não quero usar o dockploy, o aioson play online é o cara que iria fazer o serviço que um dockploy
  faz que funcionará exclusivamente somente para o play apps criados no play"
- "aqui estamos falando de VPS gerenciar a sua VPS pelo play, para tanto instalar o play online e
  criar uma integração com ele entre play local e play online e sincronizar para que quando o
  usuário estiver isso sincronizado ele consiga criar um app no play local e com poucos cliques ele
  faça o deploy deste app no vps play online com um processo não tão complexo e visual pelo play
  local e publicar o app no play online e no final ainda ele ensina como configurar no claudflare"

## A decisão sobre Docker (28/11/2026)

Perguntado se o Play Online deveria manter PM2 + Caddy ou passar para Docker, o dono respondeu:

> "Então o correto é o painel aioson play online é para ser docker, pois o meu docker até foi usado
> para testes, estranho, nem sei o que é o caddy, mas como muitas empresas vão usar para grandes
> negócios o play online terá que gerenciar tudo igual é o dokploy, se não está tenho que arrumar
> isso depois lá no projeto depois, foque na implementação aqui no play neste sentido e no projeto do
> play online coloque lá dentro da pasta /plans tudo o que vai precisar implementar lá para
> implementar depois ou já gera um PRD, ou se preferir implemente no play local e lá no play online em
> paralelo."

Leitura, para o `@briefing` confirmar com o dono:

- O Play Online passa a rodar os apps, e o que mais o Dokploy gerencia, em **Docker**.
- O Dokploy continua fora: o Play Online faz o papel dele.
- O proxy e o HTTPS (hoje o Caddy) são escolha técnica do Play Online. O dono não precisa saber qual é.
- O que a refundação de 01/09/2026 decidiu (sem PaaS genérica, só dois canais, Docker pausado)
  **precisa ser revisto** à luz deste pedido.

## Outras decisões do dono na revisão do `vps-server-setup` (28/11/2026)

Todas aceitas pelo dono na revisão:

| Assunto | Decisão |
|---|---|
| Primeira entrega no Play desktop | As quatro etapas: conectar e instalar, integrar, publicar com poucos cliques e ensinar a Cloudflare |
| Como o Play fala com a VPS | Por túnel SSH. O painel web só abre na internet depois do domínio com HTTPS, e com login pela conta do aioson.com |
| Configurações avançadas | Ficam no painel do Play Online, e o Play desktop orienta e abre o painel pelo túnel. Nas palavras do dono: "muitas das configurações assim que seria problematicas pelo play local pode ser feita com o acesso ao painel online do play online para configurar essas coisas o play local pode orientar o usuário certo?" |
| Acesso à VPS depois de instalar | Chave do Play no dia a dia. A senha que a pessoa digitou é trocada por uma senha longa e aleatória de reserva, com bloqueio de quem erra muitas vezes. A volta é redefinir a senha no painel da hospedagem e usar "Reconectar" |
| Entrada dos apps | Canal novo "Do Play": o pacote vai direto do Play desktop |
| Domínio | A raiz e os subdomínios são dos sites da pessoa. A plataforma só usa um subdomínio próprio quando a pessoa abre o painel na internet |
| SQLite | Os dados do app ficam num lugar que sobrevive à atualização |
| Sincronização | O Play desktop lê a situação e envia publicações. Só ele cria e atualiza apps |
| Plano | Publicar na VPS é do Pro em diante. Quando o plano acaba, os sites continuam no ar |
| Dados iniciais | O site começa com o banco vazio. Nas palavras do dono, "pode ter um comando de seeder para publicar dados de teste", na primeira publicação ou antes de entrar em produção |
| Atualizar o Play Online | Pela tela "VPS" do Play desktop, mantendo os apps no ar |
| Quando a VPS tem problema | Diagnóstico no Play desktop e "Relatar problema" ao administrador |
