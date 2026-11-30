# O que o Play Online precisa implementar para o Play desktop gerenciar a VPS

> Fonte para `@briefing` → `@product` neste repositório. Não é PRD.
> O lado do Play desktop está em `C:\dev\aioson-play\.aioson\briefings\vps-server-setup\`.
> Os fatos sobre o estado atual vêm do levantamento de 28/11/2026 neste repositório e da pesquisa
> `C:\dev\aioson-play\researchs\vps-server-setup-2026-11\summary.md`.
> Cada item diz o que existe hoje, o que falta e qual tela do Play desktop depende dele.

## 0. Contrato com o Play desktop

- O formato exato do que o Play desktop espera daqui está em
  `C:\dev\aioson-play\.aioson\docs\integrations\play-online-vps-contract.md` (feature
  `vps-server-setup`, fase 1, 28/11/2026): manifesto da versão (§1), marca da instalação (§2),
  segredos, instalador desligado da conexão e arquivo de situação (§3), API pelo túnel (§4),
  reconexão (§5), códigos de erro (§6) e o que nunca aparece em registro (§7).
- Este pacote implementa aquele contrato. Mudar um formato é mudar os dois lados: as duas features
  conferem o `schema` antes de seguir.

## 1. Motor em Docker (decisão do dono, 28/11/2026)

- **Hoje:**
  - os apps rodam com PM2 e o proxy é o Caddy;
  - os bancos são instalados direto no sistema por `scripts/db-helper/aioson-db-helper.sh`;
  - o Docker só aparece no modo hospedagem (`docker/hosting`) e na bancada;
  - a feature `dokploy-inspired-paas` está pausada, com código em `apps/core/src/docker/`,
    `builders/nixpacks.ts` e `deploy-queue/`. O QA travou em 02/07 por falta de host real, e a
    feature foi congelada pela refundação (F2).
- **Falta:**
  - rodar cada app num contêiner, e também os bancos e o Redis de que ele precisa, como o Dokploy;
  - gerar a imagem de um app do Play que não tem Dockerfile, por Nixpacks ou por um Dockerfile gerado
    a partir do manifesto;
  - limpar imagens antigas: a lição de operação pesquisada é que o disco de servidores com Docker
    enche em poucos meses;
  - rever a refundação (só dois canais, sem PaaS genérica) e decidir o que aproveitar da
    `dokploy-inspired-paas`.
- **O Play desktop depende disso para:** publicar com poucos cliques e mostrar a situação de cada
  app.

## 2. Instalação conduzida pelo Play desktop

- **Hoje:**
  - `scripts/install.sh` roda com `curl | sudo bash` e pode rodar de novo sem estragar o que já fez;
  - compila o painel no próprio servidor, clonando `github.com/aioson/play-online`, um clone público
    nunca exercitado;
  - aceita Ubuntu 22.04/24.04 e Debian 12, mas não lê `os-release`;
  - não protege nada;
  - sem `--domain`, deixa o painel só em `127.0.0.1:3003`;
  - o `/firstrun` fica com quem chegar primeiro;
  - `--provision-token` existe (l.31, l.1536).
- **Falta:**
  - **Ser conduzido de fora.** Rodar desligado da conexão SSH (por exemplo, como serviço do systemd)
    e gravar a situação e as etapas num arquivo que o Play lê. As etapas precisam de nomes legíveis
    ("Preparando o sistema", "Instalando o banco"...). Uma queda de conexão não pode interromper, e
    reabrir continua de onde parou.
  - **Imagens prontas** em vez de compilar no servidor. Com Docker, o painel e o core podem ser
    imagens publicadas sem custo (por exemplo, no registro de pacotes do GitHub, como o Deck já usa
    releases do GitHub).
  - **Ubuntu 26.04**, que já é a versão atual: a Laravel Forge aceita 24.04 e 26.04, e o Cloudron
    exige 26.04.
  - **Arquitetura.** Hoje o instalador só funciona em amd64. arm64 fica para depois.
  - **Recusar servidor sujo** também no instalador, como o Cloudron faz ("Please start with a fresh
    Ubuntu install"). O Play desktop confere antes, e o instalador confere de novo.
  - **Exigir o código de entrega** quando instalado pelo Play, sem `/firstrun` aberto. O Coolify
    documenta "quem chegar primeiro vira administrador" como acesso de root.
  - **Medir a memória e o disco mínimos** numa VPS de entrada, com Docker.
- **O Play desktop depende disso para:** a tela "VPS", nas etapas conectar, conferir e instalar.

## 3. Proteção do servidor

- **Hoje:** nenhuma. Não há firewall, mudança no SSH, fail2ban nem swap.
- **Falta, com a decisão do dono:**
  - firewall liberando só 22, 80 e 443. Com Docker, conferir que as portas dos contêineres não furam
    o firewall;
  - bloqueio de quem erra a senha muitas vezes, sem travar o próprio Play;
  - atualizações de segurança automáticas;
  - swap em VPS pequena;
  - instalar a chave do Play;
  - trocar a senha root por uma senha longa e aleatória de reserva, que a pessoa guarda.
- **Referência:** a Laravel Forge desliga a senha, usa chave própria por servidor, libera no UFW só
  22, 80 e 443 e liga atualizações semanais. O dono preferiu manter a senha forte de reserva, para um
  leigo conseguir voltar.

## 4. Integração com o Play desktop

- **Hoje:**
  - não existe pareamento;
  - `POST /api/deliveries` (HMAC, `x-aioson-signature-256`) responde 503: o segredo nunca é gerado, e
    ele só aceita o canal Repositório.
- **Falta uma API alcançada pelo túnel SSH**, fechada na internet e autenticada pela conta do
  aioson.com dona do painel ou por uma credencial do Play criada na instalação. Ela precisa:
  - dar a situação da VPS: versão do Play Online, se há versão nova, disco, memória e se está no ar;
  - listar os apps, com a situação de cada um, os bancos e Redis e os endereços;
  - reiniciar e parar um app e mostrar o registro;
  - receber uma publicação pelo canal "Do Play" (item 5);
  - atualizar o Play Online, mantendo os apps no ar e voltando à versão anterior se falhar;
  - aceitar "Reconectar": conferir que o painel é da mesma conta do aioson.com e aceitar uma chave
    nova do Play, sem reinstalar nada.
- **Direção:** o Play desktop lê e publica. O que for feito no painel web não precisa voltar para o
  Play na primeira entrega.

## 5. Canal "Do Play"

- **Hoje:** só existem o Catálogo e o Repositório. O Catálogo depende da rota X1 no aioson.com, e o
  Repositório só aceita GitHub.
- **Falta:**
  - receber o pacote montado pelo Play desktop, com o manifesto, e instalar com a sequência de
    sempre: banco, Redis, variáveis, migrações e conferência de saúde;
  - se o app declarar um comando de dados iniciais (seed), rodá-lo quando o Play pedir, na primeira
    publicação ou antes de entrar em produção;
  - hoje `npm ci` exige `package-lock.json`. Com Docker, a imagem do app precisa tratar npm, pnpm e
    yarn.
- **O Play desktop depende disso para:** "Publicar na minha VPS".

## 6. Detecção do que o app precisa

- **Hoje:**
  - o banco vem do `provider` do Prisma ou do `DATABASE_URL` do `.env.example`, e só MySQL/MariaDB e
    PostgreSQL;
  - o Redis vem de `REDIS_URL` ou `PROJECT_*_REDIS_URL`
    (`app-database/database-requirement.ts`, `app-redis/redis-requirement.ts`).
- **Falta:**
  - aceitar também o que o Play desktop sabe do projeto: os bancos e o Redis vinculados no Play e o
    `database.supported_drivers` do `app-config.yaml`;
  - devolver a lista "o que o app precisa" antes de publicar, para o Play mostrar.

## 7. Dados persistentes (SQLite e arquivos do app)

- **Hoje:** a atualização troca a pasta do app inteira (`lifecycle/update.ts`), e o SQLite vira campo
  de texto. O briefing `loja-e-operacao-no-vps`, item 3, registra o mesmo problema.
- **Falta:** um lugar de dados que sobreviva à atualização, que com Docker é um volume. O app declara
  onde ficam os dados (por exemplo, `data/`), e o SQLite funciona na VPS como no computador.
- **Decisão do dono:** o SQLite é aceito, e os dados sobrevivem.

## 8. Domínio, HTTPS e Cloudflare

- **Hoje:**
  - a divisão é `play.` para o painel, a raiz para o portal, `auth.` para o login e `*.` para um 404;
  - o certificado é tirado por endereço (HTTP-01);
  - a sonda de DNS compara o registro A com o IP e dá `wrong_ip` com a nuvem laranja;
  - não há DNS-01, wildcard nem criação de registro na Cloudflare.
- **Falta:**
  - a raiz e os subdomínios ficam para os sites da pessoa. A plataforma só usa um subdomínio próprio
    (por exemplo, `painel.`) quando a pessoa abre o painel na internet;
  - a sonda aceita os IPs da Cloudflare quando o proxy estiver ligado;
  - a receita para o leigo é nuvem cinza até o certificado sair, depois laranja com "Full (strict)",
    nunca "Flexible". O "Full (strict)" exige certificado válido no servidor.
- **Fica para depois:** criar o registro pela API da Cloudflare (PROM-09 daqui) e o endereço
  provisório. O `sslip.io` e o `nip.io` não estão na Public Suffix List e dividem 50 certificados por
  semana.

## 9. Painel web

- **Hoje:** o login respeita `AIOSON_COM_URL` (`panel-login-config`). O primeiro acesso é por
  `/firstrun` ou por código de entrega.
- **Falta:**
  - o painel fica fechado na internet até haver domínio com HTTPS;
  - abrir o painel é uma escolha da pessoa, com login pela conta do aioson.com;
  - o Play desktop abre o painel pelo túnel para as configurações avançadas, mesmo sem domínio.

## 10. Plano e continuidade

- **Decisão do dono:**
  - publicar na VPS é do **Pro em diante**. A conferência fica no Play desktop;
  - quando o teste ou a assinatura acaba, **os sites continuam no ar** e o painel continua
    funcionando. O Play Online não derruba nada por causa do plano;
  - o Play Online continua AGPL e gratuito.

## 11. Pendências de segurança que vêm antes da publicação para leigos

Do levantamento de 28/11 e de `remediation-play-online-vps.md`:

- **SF-10 (canal-repositorio, QA reprovado):** o app lê o `.env` da plataforma, e o admin do Caddy
  responde sem senha. Com Docker, o isolamento por contêiner ajuda, mas precisa ser provado.
- **A1:** `createAuthBinding` sem autenticação.
- **project-deploy-channel (QA reprovado):** o segredo do webhook nunca é gerado.

## 12. Prova

- Uma VPS Plain OS real, Hostinger ou outra com root e senha, como Locaweb ou HostGator. Ela mede o
  que vem instalado, as portas, o firewall do provedor e a versão padrão do Ubuntu.
- A bancada `docker/dev-vps` serve para o caso ideal. Ela está parada porque o Docker local caiu
  (OBS-3e4d1b).
- A VPS grátis da Oracle não serve para a primeira entrega:
  - o acesso é por chave SSH com o usuário `opc` (Oracle Linux), sem senha root;
  - a máquina gratuita Ampere A1 é ARM;
  - há relatos de que as imagens Ubuntu de lá trazem regras de firewall próprias. Não foi conferido
    numa página oficial.

  Fonte consultada: https://learn.arm.com/learning-paths/servers-and-cloud-computing/minecraft-on-oci/oci-instance-start/
