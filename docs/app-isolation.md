# Isolamento dos apps

Cada app recebe um UID/GID Linux persistente e um diretório privado. Hooks,
dependências, build, migrations, main e workers passam pelo mesmo launcher:
ele remove grupos suplementares e capabilities e aplica `no_new_privs` antes
de carregar o ambiente do app. O core usa um protocolo limitado em
`/run/aioson/app-runtime.sock`; os apps não recebem o socket do supervisor.

O Caddy local usa `/run/aioson/caddy/admin.sock`. A porta TCP 2019 deve estar
fechada. Core e painel mantêm suas credenciais, e cada app recebe somente seu
ambiente e as integrações atribuídas. O código não oferece isolamento de rede
entre APIs públicas, nem promete limitar consumo de CPU, disco ou memória.

## Consultar e recuperar

Execute como o usuário da plataforma, no código instalado:

```sh
node apps/core/dist/cli/index.js isolation status --json
node apps/core/dist/cli/index.js isolation preflight --json
node apps/core/dist/cli/index.js isolation resume --json
```

`/health` indica que a API responde. A prontidão de isolamento é independente:
`runtimes.isolationStatus` e a saúde autenticada da instalação informam a fase,
as causas, as operações pendentes e o resultado por app. `resume` prepara
somente arquivos e perfis confiáveis enquanto a execução permanece bloqueada;
restaura processos apenas depois da ativação. Não cancela writers para liberar
uma operação recuperada. Um deploy/install registrado como ainda em andamento
exige concluir ou reconciliar essa operação antes da conversão.

## Primeiro upgrade nativo

Use `scripts/install.sh` da release nova. O instalador busca uma árvore nova
fora do diretório gravável antigo, verifica a admissão antes de alterar
ownership ou dependências, e preserva a árvore anterior como backup privado.
O diretório pai do código precisa pertencer a root e não permitir escrita de
grupo/outros. O atalho `vps-sync` preserva dependências de desenvolvimento e
por isso não realiza o primeiro upgrade legado.

O host precisa de Linux, systemd e cgroup v2 com `cgroup.freeze`, confirmação
em `cgroup.events` e `cgroup.kill`. Cron/at e timers ou sockets que possam
iniciar controles antigos precisam estar drenados durante a manutenção.
Processos fora dos grupos conhecidos, requisições administrativas abertas,
operações SQL, transações, writers ou intenção desconhecida geram pendência.
Conexões HTTP estabelecidas, inclusive keep-alives ainda abertos pelo proxy,
também impedem a admissão. Drene o tráfego e aguarde o fechamento dessas
conexões antes de repetir; a migração não cancela requisições para avançar.
As ferramentas `util-linux` (`setpriv`/`flock`) e `acl` precisam estar
disponíveis. No PostgreSQL, o leitor da admissão precisa enxergar a atividade
das outras contas: dados ocultos em `pg_stat_activity` geram
`database_activity_visibility_required`, nunca uma conclusão de ociosidade.
O instalador concede `pg_read_all_stats` à conta de gestão em instalações
novas. Em uma instalação antiga, o administrador do banco deve conceder essa
leitura antes da primeira admissão ou drenar as conexões que ela não enxerga.

A admissão congela os grupos e lê o estado usando o código novo. Se estiver
ocupado, descongela e devolve o controle anterior sem converter arquivos. Se
estiver ocioso, persiste as barreiras de reinício, grava a decisão e encerra os grupos ainda
congelados. A conversão começa somente depois da confirmação de que ficaram
vazios. Não use `systemctl stop` como substituto dessa barreira: o systemd
descongela uma unidade antes de executar a parada.
Drop-ins persistentes impedem o reinício dos controles antigos também após
queda de energia. O instalador remove cada barreira somente ao instalar a
respectiva unidade confiável. Não apague os drop-ins para tentar retomar o
legado. O lock do controlador usa `flock` em um descritor privado, liberado
pelo kernel quando o controlador termina. A cópia dos dados e o código novo
são sincronizados em disco antes dos checkpoints e da liberação das unidades
confiáveis. Falha nessa sincronização mantém a ativação bloqueada.

O journal externo fica em `/var/lib/aioson-app-runtime`; o mapa UID, perfis e
estado protegido ficam no runtime. Não apague esses arquivos para tentar
desbloquear uma migração. Após uma interrupção, repita o instalador da release
nova: a admissão comprometida só avança; não reativa o legado.

## Primeiro upgrade da imagem

Execute no controlador Docker, a partir de uma cópia confiável da release
nova, com a imagem já construída ou baixada:

```sh
node scripts/app-runtime/release-upgrade.cjs --container NOME --image IMAGEM
```

O controlador fixa o digest local da imagem nova, pausa a instância antiga,
inspeciona o volume em modo somente leitura e consulta o banco. Uma pendência
reverte a pausa e preserva a política original de reinício. Antes de confirmar
a admissão, o antigo recebe `restart=no` e o journal já guarda a identidade do
processo e do cgroup. Depois, um helper da imagem nova usa `cgroup.kill` no host
e confirma o grupo vazio. Uma resposta perdida depois da gravação da decisão
não autoriza descongelar o legado; a confirmação é consultada no volume privado.
Não se usa `docker kill` como prova de execução congelada: essa operação pode
retomar uma tarefa pausada.

O container antigo permanece como backup parado. O substituto usa a imagem
nova, preserva ambiente, volumes, portas, labels e redes, e monta também o
journal privado em `/var/lib/aioson-app-runtime`. Preserve esse volume em
recriações. O provisionador de hospedagem já o cria nas instalações novas.
Repita o mesmo comando após interrupção entre rename/create/start. A retomada
preserva a política de reinício original e conclui as conexões de rede do
substituto. Se houver mais de uma geração de backup e nenhum contêiner com o
nome original, a seleção fica explícita: o controlador recusa adivinhar qual
backup deve retomar.
Nesse caso, confira o ID completo do legado admitido e repita com
`--legacy-container-id ID_COMPLETO`. A seleção valida o nome do backup e
recusa substituir um contêiner atual diferente.
Sem admissão externa, um volume existente é recusado antes de escrever o
`.env` ou executar código de app. A imagem continua aceitando MariaDB/MySQL;
PostgreSQL permanece disponível apenas no modo nativo.

O controlador exige Docker Linux com UID root no namespace do host, cgroup v2
gravável pelo helper e volumes nomeados exclusivos para runtime e Caddy.
Recusa containers privilegiados, PID compartilhado, rootfs somente leitura e
outro container ativo usando o mesmo volume de runtime. Não reinicie nem
altere o container antigo manualmente durante uma admissão comprometida.

## Dados e pendências

A conversão conserva o diretório original em backup privado, inspeciona
metadados sem seguir links e transmite os arquivos para um extrator que roda
como o UID novo. Links externos, hardlinks e arquivos especiais geram recusa;
não são seguidos nem corrigidos por um `chown -R`. O mapa reserva identidades
antes da criação de contas e mantém reservas de apps removidos.
ACLs antigas são removidas dos diretórios/perfis controlados e do código
novo. Arquivos irregulares do Caddy ficam em quarentena privada dentro do
mesmo filesystem, conservando evidência sem seguir seus links.

Estados contraditórios ficam parados. Depois de investigar a causa, o operador
pode repetir a admissão com `--keep-stopped=slug1,slug2`; isso resolve a intenção
como parada, sem autorizar um start. Dados, banco, porta e domínio permanecem.
No modo nativo, use o código novo no diretório confiável informado pelo
instalador, por exemplo:

```sh
sudo node /CAMINHO_NOVO/scripts/app-runtime/upgrade.cjs native \
  --root /opt/aioson/play-online --source /CAMINHO_NOVO \
  --service-user aioson --keep-stopped=slug1,slug2
```

Depois repita o instalador novo para instalar as unidades e concluir o boot.
Na imagem, acrescente `--keep-stopped=slug1,slug2` ao controlador externo.
Falhas de cópia conservam o backup e o checkpoint para retomada. Uma credencial
de banco legado ainda compartilhada com o Play impede ativação até a adoção
segura ou a configuração explícita de uma conexão própria.

Apps que já estavam parados e workers mantidos parados continuam assim.
No boot, o supervisor de apps inicia vazio e o core restaura somente perfis
protegidos conforme a intenção atual do banco. Dumps e ecosystems antigos
nunca são avaliados para executar código privilegiado.

## Exposição anterior

A proteção nova não revoga segredos que um app podia acessar antes. O relatório
de migração registra `possible_prior_exposure_secrets_not_rotated`. Não há
rotação automática de credenciais nem aceite implícito desse risco. A decisão
sobre segredos antigos e os achados históricos continua separada da ativação
técnica e da revisão independente de QA.

## Verificação da distribuição

Na raiz do repositório, com Docker disponível e as dependências instaladas:

```sh
aioson harness:check . --feature=canal-repositorio --timeout=3600000
```

Os quatro critérios compilam a imagem oficial e executam migração, boot e
lifecycle em bancadas próprias `aioson-crp-gate-*`, serialmente. A matriz cobre
nativo MariaDB/MySQL/PostgreSQL e imagem MariaDB/MySQL; também verifica a recusa
explícita de PostgreSQL na imagem. Relatórios ficam em
`.aioson/context/features/canal-repositorio/dev-distribution-*.json`.
O build registra o ID da imagem e o digest das fontes para recusar evidência
de um binário antigo. Os volumes são preservados para diagnóstico.
O teste nativo usa unidades reais e bootstrap do código construído; não simula
todo o provisionamento de pacotes e banco realizado por `install.sh`.

Fontes das primitivas: [setpriv](https://man7.org/linux/man-pages/man1/setpriv.1.html),
[cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html),
[systemctl freeze](https://www.freedesktop.org/software/systemd/man/latest/systemctl.html),
[Caddy admin](https://caddyserver.com/docs/json/admin/),
[implementação de Docker kill](https://github.com/moby/moby/blob/master/daemon/kill.go).
