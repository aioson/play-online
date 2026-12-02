# Contrato Play ↔ Play Online (VPS da pessoa)

> Feature `vps-server-setup` do Play (fase 1 fixa este contrato). O lado do Play Online anda no
> pacote `plans/play-desktop-vps-bridge/` do repositório `aioson-play-online`, com briefing e PRD
> próprios, implementando o que está aqui. Mudança neste arquivo é mudança dos dois lados: as duas
> features conferem a versão do esquema (`schema`) antes de seguir.

A tela "VPS" do Play liga uma VPS vazia da pessoa, confere que ela está limpa, instala o AIOSON
Play Online, acompanha a situação dela pelo túnel SSH e publica apps do projeto. O Play nunca usa
Dokploy: o Play Online faz esse papel, só para o Play e os apps criados no Play.

- No Play: `src-tauri/src/vps/` (conexão, conferência, instalação, túnel, cliente da API),
  `src/services/vps.ts`, `src/shell/components/vps/`.
- Banco do Play: `vps_servers`, `vps_operations` e `vps_operation_steps` no silo
  `aioson-play-remote.db` (o mesmo do Deploy › Servidor, em tabelas próprias).
- Cofre do Play: serviço `aioson-play-vps`, uma entrada por VPS e tipo
  (`vps-<id>-typed-password`, `-reserve-password`, `-key-passphrase`, `-provision-code`,
  `-api-credential`).
- Chave privada: `<app_data_dir>/remote/vps-keys/<id>/id_ed25519`, cifrada pela frase do cofre.
- Identidade do host: o mesmo `known_hosts` privado do Play (`<app_data_dir>/remote/known_hosts`).

## 1. Manifesto da versão

O Play só confere ou instala com um manifesto válido. Ele mora na release do GitHub do Play Online
(`https://github.com/aioson/play-online-releases/releases/latest/download/play-online-manifest.json`).
Só o build de debug do Play aceita trocar esse endereço por `AIOSON_PLAY_ONLINE_MANIFEST_URL`. O Play
guarda a última cópia boa em `<app_data_dir>/vps/play-online-manifest.json` e usa essa cópia quando a
busca falha; sem cópia boa, nada começa.

```json
{
  "schema": 1,
  "version": "1.5.0",
  "released_at": "2026-12-01T00:00:00Z",
  "installer": {
    "url": "https://github.com/aioson/play-online-releases/releases/download/v1.5.0/install.sh",
    "sha256": "<64 caracteres hex, minúsculos>"
  },
  "systems": [
    { "id": "ubuntu", "version_id": "24.04", "name": "Ubuntu 24.04 LTS" },
    { "id": "ubuntu", "version_id": "26.04", "name": "Ubuntu 26.04 LTS" },
    { "id": "ubuntu", "version_id": "22.04", "name": "Ubuntu 22.04 LTS" },
    { "id": "debian", "version_id": "12", "name": "Debian 12" }
  ],
  "architectures": ["x86_64"],
  "min_memory_mb": 1900,
  "min_disk_free_mb": 15000,
  "base_packages": { "ubuntu-24.04": ["adduser", "apt", "..."], "debian-12": ["..."] },
  "hosting_agents": ["qemu-guest-agent", "cloud-init", "..."],
  "allowed_services": ["ssh", "sshd", "cron", "rsyslog", "systemd-*", "qemu-guest-agent", "..."],
  "allowed_listen_ports": [22],
  "allowed_users": ["ubuntu", "debian"],
  "allowed_cron_files": [".placeholder", "e2scrub_all"],
  "forbidden": {
    "web_servers": ["nginx", "apache2", "httpd", "caddy", "lighttpd", "openlitespeed"],
    "databases": ["mysql-server", "mariadb-server", "postgresql", "mongodb", "redis-server"],
    "containers": ["docker-ce", "docker.io", "containerd", "podman"],
    "process_managers": ["pm2"],
    "hosting_panels": ["cpanel", "plesk", "webmin", "virtualmin", "cyberpanel", "aapanel", "hestia", "cloudpanel", "coolify", "dokploy", "easypanel"]
  }
}
```

- `base_packages` vem da medição de VPS recém-criadas (Plain OS) em cada sistema da lista. Um
  pacote instalado fora de `base_packages[<id>-<version_id>]` e de `hosting_agents` recusa a VPS,
  com uma exceção: a atualização de kernel que a hospedagem aplicou depois da medição. Um pacote de
  kernel versionado é aceito quando a família dele está na lista base daquele sistema. Família = o
  nome com a versão trocada por `#`, pela regex
  `^(linux-[a-z-]+)-[0-9]+\.[0-9]+\.[0-9]+-[0-9]+(-[a-z0-9]+)?$` → `\1-#\2`. Com
  `linux-image-6.8.0-134-generic` e `linux-headers-6.8.0-134` na base, passam
  `linux-image-6.8.0-151-generic` (`linux-image-#-generic`) e `linux-headers-6.8.0-151`
  (`linux-headers-#`); `linux-image-6.8.0-151-lowlatency` e `linux-headers-6.8.0-151-generic`
  continuam recusados (família fora da base). A regra é a mesma nos dois lados:
  `check_programs` em `src-tauri/src/vps/clean_check.rs` e `dk_kernel_family` /
  `dk_drop_kernel_updates` no instalador do Play Online.
- Um sistema de `systems` com `base_packages` vazio (ou ausente) ainda não foi medido: uma
  pré-release sai assim (a v0.1.0-rc.3 traz só `ubuntu-24.04` medido), e só a release pública
  exige todos medidos. O manifesto continua válido se pelo menos um sistema tiver base; a VPS de um
  sistema sem base é recusada na linha "Sistema" (`system_unsupported`, citando só os medidos),
  como o instalador faz ("no measured package list").
- `allowed_services` aceita `*` no fim (`systemd-*`); `allowed_listen_ports` vale só para escuta fora
  do `127.0.0.0/8` e do `::1`; `allowed_cron_files` lista o que uma VPS nova traz em `/etc/cron.d`.
- A conferência roda dentro da sessão de root, então `allowed_services` precisa aceitar o que essa
  sessão sobe: `user@*` e `user-runtime-dir@*` (o `systemd` do root enquanto ele está conectado).
- `forbidden` só serve para nomear o que foi achado ("nginx e MySQL"). A conferência é lista de
  permissão: o que não casa com a base recusa mesmo que não esteja em `forbidden`.
- O instalador é baixado na VPS e conferido lá (`sha256sum`) antes de rodar. `sha256` diferente para
  tudo com `installer_checksum_mismatch` (§6).

## 2. Marca da instalação

O Play Online grava, ao terminar a instalação, `/etc/aioson-play-online/install.json`, dono `root`,
modo `0600`. O Play lê pela sessão de root, antes de qualquer outra coisa.

```json
{
  "schema": 1,
  "installation_id": "<uuid>",
  "owner_user_id": "<id da conta no aioson.com>",
  "version": "1.5.0",
  "installed_at": "2026-12-01T10:41:02Z",
  "installed_by": "play-desktop"
}
```

- `owner_user_id` igual à conta logada no Play: a VPS vai para "Reconectar".
- Diferente: recusa com `installed_for_another_account`. Nada é escrito.
- A marca nunca traz segredo.

## 3. Segredos, instalador desligado e situação

1. Antes de qualquer passo na VPS, o Play gera a chave `ed25519` (frase no cofre), a senha de
   reserva (24 caracteres, alfabeto sem ambíguos, em grupos de 4) e a credencial da API (32 bytes,
   64 hex), e pede ao aioson.com o código de entrega para o e-mail da conta logada.
2. Pela sessão de root, com `stty -echo`, o histórico do shell desligado (`set +o history;
   unset HISTFILE`) e `umask 077`, o Play grava `/root/.aioson-play-install/secrets.env` por um
   here-document com marcador de fim próprio da execução, e confere só o modo (`600`) e as quatro
   linhas:

   ```text
   PROVISION_TOKEN=<código de entrega>
   PLAY_RESERVE_PASSWORD=<senha de reserva>
   PLAY_API_CREDENTIAL=<credencial>
   PLAY_PUBLIC_KEY=ssh-ed25519 AAAA... aioson-play-desktop:<vps id>
   ```

   Os valores só passam pelo terminal da sessão. Nunca vão para argumento, variável de ambiente de
   processo do computador da pessoa, registro ou tela.
3. O Play baixa o instalador do manifesto para `/root/.aioson-play-install/install.sh`, confere o
   `sha256` e lança desligado da sessão:

   ```sh
   systemd-run --unit=aioson-play-install --collect --property=Type=exec \
     /bin/bash /root/.aioson-play-install/install.sh --driven-by-play \
     --secrets-file /root/.aioson-play-install/secrets.env \
     --status-file /var/lib/aioson-play-install/status.json \
     --log-file /var/log/aioson-play-install.log
   ```

   Sem `systemd-run`, `setsid nohup ... &` com a mesma linha. A instalação continua se a conexão
   cair ou se o Play fechar. Antes de lançar, o Play apaga o `status.json` anterior (o instalador o
   escreve de novo, inteiro) e recusa com `operation_busy` se a unidade `aioson-play-install`
   ainda estiver ativa. O lançamento devolve uma palavra: `launched`, ou o código do §6 que o
   parou (`network_unreachable`, `installer_checksum_mismatch`, `operation_busy`, `unknown`).
4. O instalador:
   - lê os segredos, aplica e **apaga** `secrets.env` assim que não precisa mais dele (a senha de
     reserva vira a senha do root; a chave pública entra em `/root/.ssh/authorized_keys` marcada
     com `aioson-play-desktop:<vps id>`; a credencial fica só onde a API do §4 a confere);
   - usa o código de entrega para ligar o painel à conta, sem `/firstrun` aberto;
   - instala o motor em Docker, protege o servidor (firewall com 22, 80 e 443, bloqueio de quem erra
     a senha, atualizações automáticas, swap em VPS pequena) e grava a marca do §2 no fim;
   - nunca instala componente do Dokploy;
   - pode rodar de novo sem estragar o que já fez.
5. Arquivo de situação, `/var/lib/aioson-play-install/status.json` (modo `0644`, sem segredo),
   regravado inteiro a cada mudança (escreve num temporário e renomeia):

   ```json
   {
     "schema": 1,
     "run_id": "<uuid>",
     "state": "running",
     "version": "1.5.0",
     "started_at": "...",
     "updated_at": "...",
     "steps": [
       { "id": "prepare", "name": "Preparando o sistema", "state": "done", "reason_code": null },
       { "id": "docker", "name": "Instalando o Docker", "state": "running", "reason_code": null },
       { "id": "download", "name": "Baixando o Play Online", "state": "pending", "reason_code": null },
       { "id": "protect", "name": "Protegendo o servidor", "state": "pending", "reason_code": null },
       { "id": "account", "name": "Ligando à sua conta", "state": "pending", "reason_code": null },
       { "id": "verify", "name": "Conferindo", "state": "pending", "reason_code": null }
     ]
   }
   ```

   `state` da instalação: `running`, `succeeded`, `failed`. `state` do passo: `pending`, `running`,
   `done`, `failed`. Um passo `failed` traz `reason_code` (§6) e a instalação fica `failed`. Com
   `memory_low` ou `disk_low`, o Play lê `/proc/meminfo` e `df -Pm /` na VPS e o mínimo do
   manifesto para os números do texto simples; o arquivo não precisa trazê-los. Com `succeeded`,
   o Play lê a marca do §2: `owner_user_id` diferente da conta logada vira
   `installed_for_another_account`, e marca ausente vira `health_failed`.
6. Registro: `/var/log/aioson-play-install.log`, modo `0600`. Nunca imprime segredo (§7). O Play o
   mostra em "Ver o registro completo" depois de redigir todos os segredos daquela VPS.
7. "Tentar de novo": o Play relança a mesma linha do item 3 com `--resume-from <id do passo>`. O
   instalador refaz a partir daquele passo, sem recomeçar do zero.

## 4. API pelo túnel

O Play Online escuta a API do Play só em `127.0.0.1:3004` na VPS, com o prefixo
`/api/play-desktop/v1`. O painel fica em `127.0.0.1:3003`. O Play alcança os dois por
`ssh -L 127.0.0.1:<local>:127.0.0.1:<remoto>`, com portas locais escolhidas pelo sistema.

- Toda chamada leva `Authorization: Bearer <PLAY_API_CREDENTIAL>`. Sem ela, ou errada: `401`
  `{"code":"credential_invalid"}` e nada roda.
- Resposta de erro: status `4xx`/`5xx` com `{"code": "<código do §6>", "detail": "<texto técnico,
  sem segredo>"}`.
- Datas em ISO 8601 UTC; tamanhos em MB inteiros.

| Método e caminho | Para quê | Resposta |
|---|---|---|
| `GET /status` | Situação da VPS | `{ version, update: {version} \| null, owner_user_id, disk: {used_mb, total_mb, change_7d_mb}, memory: {used_mb, total_mb, avg_7d_mb}, apps_running, apps_total }` |
| `GET /apps` | Apps e situação de cada um | `[{ id, name, state, address: {host, tls} \| null, project_key \| null, project_label \| null, databases: [{kind, name}] }]`; `state`: `running`, `stopped`, `starting`, `crashed` |
| `POST /apps/{id}/restart`, `/stop`, `/start` | Ações do app | `{ state }` |
| `GET /apps/{id}/log?lines=200` | Registro do app | `{ lines: [string] }` |
| `DELETE /apps/{id}` | Tirar da VPS | `{ backup_path }` (cópia do banco feita antes de apagar) |
| `GET /data` | Bancos, Redis e pastas de dados | `[{ kind: "postgresql" \| "mysql" \| "redis" \| "sqlite" \| "folder", name, app_id }]` |
| `POST /update` `{version}` | Atualizar o Play Online | `{ operation_id }` |
| `GET /operations/{id}` | Etapas de atualização ou publicação | `{ state, steps: [{id, name, state, reason_code}], result }`; atualização com falha volta à versão anterior e responde `result: {rolled_back: true, version}` |
| `POST /panel/internet` `{host}` / `DELETE /panel/internet` | Abrir e fechar o painel na internet | `{ host, open }`; abrir exige certificado válido para `host` |
| `GET /publish/precheck?project_key=` e `POST /publish/precheck` (§8, item 14) | Antes de publicar | `{ app_id \| null, first_publication, needs: [{kind, name, source, state, version}] }` |
| `POST /publish` (multipart `meta` + `artifact`) | Publicação "Do Play" | `{ operation_id, app_id }`; `meta`: `{ project_key, project_label, app_name, seed }` |
| `PUT /apps/{id}/domain` `{host}` | Endereço do site | `{ host, tls }` |

- `project_key` é o vínculo projeto ↔ app (`draft:<uuid>`). Publicar a mesma chave na mesma VPS é
  versão nova do mesmo app. `seed: true` só é aceito na primeira publicação daquele app.
- O Play Online nunca chama o Play: o Play lê e publica.

### Bancos de apps e cópias

Nos itens PostgreSQL e MySQL de `GET /data`, `key` identifica o banco (por exemplo, `app:loja`).
`can_open` indica se o banco do app está em contêiner e no ar. Quando disponíveis, `engine_version`
informa a versão do motor e `state` informa `running` ou `stopped`. `size_bytes` é o tamanho em bytes
ou `null` se a leitura não o determinou. Os campos são opcionais e o leitor aceita itens antigos.

| Método e caminho | Pedido | Resposta |
|---|---|---|
| `POST /databases/{key}/access` | Corpo opcional `{known_credential_id}` | `{schema, host, port, database, user, password, engine, engine_version, credential_id}` |
| `GET /databases/{key}/backups` | Chave do banco | `[{id, created_at, reason, size_bytes}]`, da mais recente para a mais antiga |
| `POST /databases/{key}/backups` | Chave do banco | HTTP 202 com `{schema, operation_id}`. Ao terminar, `GET /operations/{id}` informa `result.copy_id` ou o código de falha |
| `GET /backups/{id}/file` | ID da cópia | Arquivo em fluxo com nome em `Content-Disposition` |
| `GET /removed-backups` | — | `[{id, app_id, name, created_at, size_bytes, files: [{name, size_bytes}]}]` |
| `GET /removed-backups/{id}/files/{name}` | ID da remoção e nome do arquivo da lista | Arquivo em fluxo com o nome original |

As rotas usam o Bearer do túnel e enviam `Cache-Control: no-store`. Numa conexão externa ao banco, o
Play usa `host` e `port` como destino do encaminhamento SSH local. O acesso dura enquanto o Play
mantiver o encaminhamento. A VPS não limita acessos simultâneos por banco. O endereço vem de uma
nova consulta a cada pedido e pode mudar após reiniciar o contêiner. Se a conexão cair, o Play pede
acesso de novo. Após `credential_rotated`, o Play descarta a credencial anterior e pede outra sem
`known_credential_id`. Um app removido responde `app_not_found`.

As cópias comuns ficam sete dias. O Play pode baixar novamente uma cópia ainda retida. A API obtém
do core um link interno válido por 15 minutos e repassa o arquivo em fluxo. As cópias de remoção
ficam disponíveis até o dono as apagar no painel. A auditoria de cada acesso e download identifica o
ator, o instante, o banco ou app e a entrada pelo túnel. O conteúdo do arquivo fica fora dos registros.

## 5. Reconectar

Pela sessão de root com a senha (a de reserva ou uma redefinida no painel da hospedagem):

1. O Play lê a marca (§2). Outra conta: recusa com `installed_for_another_account`.
2. Gera chave, credencial e senha de reserva novas e grava, como no §3 item 2,
   `/root/.aioson-play-install/reconnect.env` (`PLAY_PUBLIC_KEY`, `PLAY_API_CREDENTIAL`,
   `PLAY_RESERVE_PASSWORD`).
3. Roda `aioson-play-online reconnect --secrets-file /root/.aioson-play-install/reconnect.env`, que
   troca a linha `aioson-play-desktop:*` do `authorized_keys` pela nova (a chave do computador
   anterior deixa de entrar), troca a credencial da API, aplica a senha de reserva nova ao root,
   apaga o arquivo e imprime uma linha `{"ok":true,"owner_user_id":"..."}`.
4. Nada é reinstalado e nenhum app para.

## 6. Códigos de erro

| Código | Texto simples (pt-BR) |
|---|---|
| `memory_low` | Faltou memória: esta VPS tem {have} e o Play Online precisa de {need}. |
| `disk_low` | Faltou espaço no disco: a VPS tem {have} livres e o Play Online precisa de {need}. |
| `os_unsupported` | O sistema desta VPS não está na lista do Play Online. |
| `arch_unsupported` | Por enquanto o Play Online só roda em máquinas amd64. |
| `network_unreachable` | A VPS não conseguiu baixar o que precisava da internet. |
| `apt_locked` | O sistema da VPS estava se atualizando sozinho. Espere alguns minutos e tente de novo. |
| `apt_failed` | A instalação de um programa do sistema falhou. |
| `docker_failed` | O Docker não conseguiu ser instalado. |
| `image_pull_failed` | A VPS não conseguiu baixar o Play Online. |
| `provision_token_invalid` | O código de entrega não foi aceito. |
| `provision_token_expired` | O código de entrega venceu. Tente de novo para pedir outro. |
| `installer_checksum_mismatch` | O instalador baixado não é o esperado. Nada foi instalado. |
| `firewall_failed` | A proteção do servidor não pôde ser ligada. |
| `health_failed` | O Play Online não respondeu depois de instalado. |
| `installed_for_another_account` | Esta VPS já tem o Play Online de outra conta. |
| `credential_invalid` | O Play não conseguiu entrar no Play Online desta VPS. Reconecte a VPS. |
| `app_not_found` | Este app não está mais na VPS. |
| `operation_busy` | A VPS está fazendo outra tarefa. Espere ela terminar. |
| `update_failed_rolled_back` | A atualização falhou e a VPS voltou para a versão anterior. Os apps ficaram no ar. |
| `package_invalid` | O pacote do app não foi aceito pela VPS. |
| `app_failed_to_start` | O app não ficou de pé ao iniciar. |
| `certificate_missing` | Ainda não há cadeado para este endereço. |
| `seed_not_first_publication` | Os dados iniciais só entram na primeira publicação deste app. A versão no ar não mudou. |
| `dns_wrong_ip` | O endereço ainda aponta para outro servidor. Confira o registro DNS do domínio. |
| `host_invalid` | Este endereço não é um nome de site válido. |
| `host_in_use` | Este endereço já é de outro app desta VPS. |
| `app_name_conflict` | Já existe outro app com este nome nesta VPS. Dê outro nome ao app no Play. |
| `resources_low` | Faltou memória ou espaço no disco da VPS para publicar. Nada foi trocado. |
| `needs_unsupported` | O app precisa de algo que esta VPS não oferece. |
| `project_key_invalid` | Este projeto não tem o vínculo do Play que a VPS espera. |
| `database_not_found` | Esse banco não existe mais na VPS. |
| `database_stopped` | O banco está parado na VPS. |
| `database_unreachable` | A VPS não conseguiu chegar ao banco. Tente de novo. |
| `credential_rotated` | A senha deste banco mudou. Peça acesso de novo. |
| `backup_not_found` | Essa cópia não existe mais. |
| `unknown` | Algo deu errado na VPS. |

O Play mostra o texto do código (em pt-BR ou en, `src/i18n/messages/*.json`, bloco `vps.codes`) e
nunca o `detail` cru fora do registro completo.

## 7. O que nunca aparece em registro

Nem no registro da instalação, nem no do app, nem na resposta da API, nem no relato de problema:

- a senha root digitada e a senha de reserva;
- a frase da chave e a chave privada;
- o código de entrega;
- a credencial da API do túnel;
- senhas de banco e de Redis dos apps.

A única exceção para uma senha de banco de app é a resposta de `POST /databases/{key}/access` ao
Play autenticado pelo Bearer no túnel. Ela leva `Cache-Control: no-store` e entrega a senha do
usuário da Bancada daquele banco. Nos contêineres MySQL antigos esse papel é o usuário do app.
A senha do administrador e a do banco da plataforma continuam protegidas. O Play guarda a senha
recebida apenas em memória. Cofre, perfil salvo, logs do core, proxy e Play e relatos de problema
continuam sem ela.

O Play ainda redige, antes de mostrar ou relatar qualquer texto vindo da VPS, todos os segredos que
guarda para aquela VPS.

## 8. Mudanças de 29/11 (acertadas com o `play-desktop-vps-bridge`)

As 14 mudanças da lista "Mudanças no contrato" do PRD do Play Online, como ficaram nos dois lados.
Todas são aditivas para quem lê, e nenhuma versão do Play ou do Play Online saiu com o formato
anterior: o `schema` continua `1` em toda parte (marca, situação, manifesto e respostas da API).

1. **Pacote do `POST /publish`.** O `artifact` é o pacote do Catálogo que o Play já monta e confere
   no computador (`runtime.zip`): o código, o lockfile e o `manifest.json`, sem `.env`. A VPS
   constrói a imagem a partir dele (npm, pnpm ou yarn, pelo lockfile).
2. **`needs` são objetos.** Cada item traz `kind` (`postgresql`, `mysql`, `redis`, `sqlite`,
   `folder`, `env`, `auth_address`), `name`, `source` (`prisma`, `env_example`, `app_config`,
   `play_binding`, `manifest`), `state` (`will_create`, `exists`, `missing`, `unsupported`) e,
   para banco e Redis, `version`. Um banco que a VPS não roda vem com o nome do motor em `kind` e
   `state: unsupported`.
3. **Variáveis do app.** Sem campo novo no `meta`: os itens `env` com `state: missing` dizem o que
   falta. As variáveis postas no painel continuam numa versão nova.
4. **Seed.** Sem mudança: só na primeira publicação. O comando é o que o Play acha no
   `package.json` (`db:seed`, `seed`, `prisma:seed`, ou `prisma.seed`, que roda
   `prisma db seed`). Um `seed: true` num pacote sem seed é recusado com `package_invalid`.
5. **Códigos novos no §6:** `seed_not_first_publication`, `dns_wrong_ip`, `host_invalid`,
   `host_in_use`, `app_name_conflict`, `resources_low`, `needs_unsupported`,
   `project_key_invalid`. As recusas que não pedem construção (chave, nome, seed, recursos, trava,
   pacote) saem na própria resposta do `POST /publish`, com o status `4xx` e o código.
6. **Marca de instalação incompleta.** Uma tentativa que falha grava
   `/etc/aioson-play-online/install-incomplete.json` (`0600`, `schema: 1`) com o que ela pôs no
   servidor; a conferência de VPS limpa aceita isso, e só isso. O andamento do instalador fica em
   `/var/lib/aioson-play-install/progress/`, fora do `status.json`.
7. **Desinstalação no motor Docker.** `aioson-play-online uninstall` tira os contêineres, as redes
   e os volumes da plataforma e dos apps, depois de copiar os bancos.
8. **Imagens por digest.** O instalador de cada versão traz os digests das imagens da plataforma
   fixados, e a imagem do core traz os das imagens-base dos apps e dos bancos.
9. **Painel pelo túnel em `{vps}.localhost`.** Um nome por VPS
   (`http://<nome>.localhost:<porta local>`), para a sessão de uma VPS não valer na outra.
10. **Situação.** `change_7d_mb` é a variação do disco usado nos últimos 7 dias; `avg_7d_mb`, a média
    da memória usada no mesmo período; `update.version` vem do manifesto que o próprio Play Online
    consulta.
11. **Instalação manual** grava a marca com `installed_by: manual`.
12. **Reconectar** é `aioson-play-online reconnect --secrets-file ...` (§5).
13. **Endereço do Auth** sob demanda: sem rota no contrato nesta entrega; ele é posto no painel, e
    a conferência lista `auth_address` com `state: missing` enquanto não houver.
14. **A conferência recebe os arquivos do projeto.** `POST /publish/precheck` com
    `{project_key, files: {manifest, app_config, prisma_schema, env_example}, links: [{kind,
    version}]}`; cada arquivo até 512 KB, nunca o `.env`. O Fastify do Play Online não lê corpo
    num `GET`, por isso o método. O `GET /publish/precheck?project_key=` continua e responde pelo
    que a VPS já tem do app e pelo que o Play mandou por último. A VPS guarda o que recebeu para a
    publicação que vem em seguida (os vínculos dizem as versões dos bancos).

Também acertado:

- **`schema` das listas.** `GET /apps` e `GET /data` continuam sendo os arrays do §4, como o Play
  lê. Toda resposta da API traz o cabeçalho `x-play-contract-schema: 1`, as listas também.
- **`id` do app** é o nome do app na VPS (`loja-da-ana`): letras, dígitos, `-`, `_` e `.`.
- **Etapas de uma publicação** (`GET /operations/{id}`): `receive`, `build`, `database`, `redis`,
  `env`, `migrate`, `seed`, `start`, `health`, só as que aquela publicação roda, com os nomes em
  pt-BR. `state` de cada uma: `pending`, `running`, `done`, `failed` (e `skipped` para as que não
  chegaram a rodar depois de uma falha).
- **Ordem do banco.** Um app com mais de um banco possível ganha um só, nesta ordem: o que o Prisma
  declara, o vinculado no Play e o primeiro de `database.supported_drivers`. O item diz a origem.

### Mudanças de 01/12 — bancos de apps no túnel

`GET /data` ganhou informações opcionais dos bancos. O §4 define o pedido de acesso, a rotação da
credencial, a criação assíncrona de cópias e os downloads de bancos ativos e apps removidos. O §6
traz os cinco códigos para esses fluxos. A exceção do §7 se aplica exclusivamente à resposta de
acesso autenticada. O `schema` continua `1`.

## 9. Repositório pelo Play e saúde (feature `vps-github-deploy`, 02/12)

Seção aditiva ao `schema: 1`: nenhuma rota dos §4 e §8 muda de forma, todo campo novo é opcional
para quem lê e o `schema` continua `1` em toda parte. A feature gêmea do `aioson-play-online` confere
esta seção ao abrir e implementa o lado da VPS; esta feature do Play não altera aquele repositório.
O Play é construído e testado contra um Play Online simulado que segue esta seção. Mudança aqui é
mudança dos dois lados.

O que existe hoje no `aioson-play-online` (HEAD `98a5af2`) e esta seção aproveita: o canal
Repositório do painel (instala um app de um repositório, guarda repositório e ramo, registra cada
deploy em `deploy_logs`) e o deploy do ciclo de vida (`deploy.ts`), que hoje recusa app que não é do
GitHub. O que é novo: o mesmo canal pelo túnel do Play, com o commit escolhido pela pessoa.

Regras que valem para todas as rotas desta seção:

- **Nada sobe sem um clique.** A VPS nunca publica sozinha um commit que chegou ao ramo; só
  `POST /github/apps/{id}/deploy` (Play) e o botão Deploy do painel publicam.
- **O token do GitHub do Play nunca vai para a VPS.** A VPS lê o repositório com uma chave de
  leitura própria, gerada nela, uma por repositório. O Play só manda dono, nome e ramo.
- **A configuração mora na VPS.** O Play lê e edita pelo túnel; não guarda cópia.
- **Valores conferidos.** `{id}` é o `id` do app (§8, "id do app"); o nome de variável segue
  `^[A-Z_][A-Z0-9_]*$`; `commit` é hexadecimal de 7 a 40 caracteres; dono e nome seguem as regras do
  GitHub; o ramo segue as regras do Git para nome de ramo. Fora disso: `400` e nada roda.

### 9.1 Como o Play sabe que a VPS tem o canal

`GET /status` ganha `capabilities: [string]`. Um Play Online antigo não manda o campo: para o Play,
isso é lista vazia. A versão não decide nada.

| Capacidade | O que a VPS oferece |
|---|---|
| `github_publish` | As rotas de 9.3 a 9.7 e os campos novos de `GET /apps` |
| `health_metrics` | As medidas de 9.8 em `GET /status` |

Sem `github_publish`, o cartão "Do GitHub" do Play pede para atualizar o Play Online desta VPS e
oferece a atualização do §4 (`POST /update`) quando a VPS informa uma versão nova.

### 9.2 Origem de cada app em `GET /apps`

Cada linha ganha, sem mudar as que já existem:

| Campo | Valor |
|---|---|
| `origin` | `play` (publicação "Do Play", §4), `marketplace` (Loja, pelo Catálogo do painel) ou `github` (Repositório). Um valor que o Play não conhece é lido como desconhecido |
| `repo` | `{owner, name}` ou `null`; só com `origin: github` |
| `branch` | ramo publicado, ou `null` |
| `live_commit` | `{sha, title, author, at}` do commit no ar, ou `null` |
| `test_of` | `id` do app do GitHub de quem este é o app de teste, ou `null` |
| `last_deploy` | `{id, commit, result: succeeded \| failed, failed_step \| null, at, by: play \| panel}`, ou `null` |
| `deploying` | `{id, commit, by: play \| panel, started_at, operation_id \| null}`, ou `null` |

Um app da Loja (`marketplace`) chega pronto, sem o código-fonte: o Play não oferece Deploy, versões
nem "Passar a publicar do GitHub" para ele. Um app `github` sem `project_key` (instalado pelo canal
Repositório do painel) aparece no Play com "Gerenciar no painel", sem Deploy.

### 9.3 Configurar a publicação

| Método e caminho | Corpo | Resposta |
|---|---|---|
| `POST /github/keys` | `{owner, repo}` | `{public_key, title, created}`: uma chave de leitura (ed25519) por repositório. Pedir de novo para o mesmo repositório devolve a mesma chave (`created: false`) |
| `POST /github/access` | `{owner, repo, branch}` | `{readable, public, branch_exists, default_branch \| null}`: a VPS tenta ler o repositório com a chave dela (ou sem chave, se ele é público) |
| `POST /github/publications` | `{project_key, project_label, app_name, owner, repo, branch, env: [{name, value}], host \| null}` | `{app_id, operation_id}`: grava a publicação **só** depois de ler o repositório e começa o primeiro deploy (a cabeça do ramo, `actor: play`). Recusa com `repo_unreadable` ou `branch_missing` sem gravar nada |

- Uma publicação do GitHub por projeto: a mesma `project_key` não ganha outra.
- O primeiro deploy que falha deixa a configuração gravada e nada no ar.
- `host` segue as regras do `PUT /apps/{id}/domain`; `null` é "ainda não tenho".

### 9.4 Ler e editar a publicação

| Método e caminho | Corpo | Resposta |
|---|---|---|
| `GET /github/apps/{id}` | — | `{app_id, project_key \| null, project_label \| null, owner, repo, branch, live_commit, deploying, env: [{name, state, phase, source}]}` |
| `PATCH /github/apps/{id}` | `{branch?, env?: [{name, value}], host?}` | o mesmo corpo do `GET`; trocar o ramo confere o acesso como em 9.3 |
| `GET /github/apps/{id}/env/{name}` | — | `{name, value}`; recusa com `env_hidden` as variáveis que a VPS cria |

- `env[].state`: `set` (tem valor), `missing` (o projeto declara e não tem valor) ou `vps_managed`
  (a VPS cria, como a senha do banco e do Redis; o valor nunca é mostrado).
- `env[].phase`: `build` (o projeto expõe ao navegador: `VITE_*`, `NEXT_PUBLIC_*`; vale no próximo
  deploy) ou `runtime` (vale depois de reiniciar o app).
- A lista nunca traz valores. Um valor só sai pela rota do nome dele, quando a pessoa pede para ver.

### 9.5 Deploy, histórico e voltar versão

| Método e caminho | Corpo | Resposta |
|---|---|---|
| `POST /github/apps/{id}/deploy` | `{commit, expected_live \| null, rollback, actor: "play"}` | `{operation_id, deploy_id}` |
| `GET /github/apps/{id}/deploys?limit=` | — | `[{id, commit, title, author, actor, by: play \| panel, at, result: running \| succeeded \| failed, failed_step \| null, kept_commit \| null, database_applied, rollback}]`, do mais novo para o mais antigo |
| `GET /github/apps/{id}/deploys/{deploy_id}/log` | — | `{lines: [string]}`, já sem segredos |

- `expected_live` é o commit que o Play viu no ar ao abrir a escolha. Se o "No ar" mudou antes de
  começar (outro deploy terminou), a VPS recusa com `live_changed` e não publica.
- Um deploy em andamento (pelo Play ou pelo painel) recusa outro com `deploy_in_progress`; outra
  tarefa da VPS (atualização, publicação "Do Play") continua sendo `operation_busy` (§6).
- Um `commit` que não existe mais no repositório: `commit_missing`. Uma variável que o commit declara
  sem valor no app: `env_missing`, antes de construir.
- Etapas (`GET /operations/{id}`, como no §8): `fetch` (Buscar o código), `build` (Construir),
  `database` (Aplicar as mudanças do banco), `env` (Variáveis), `start` (Iniciar) e `verify`
  (Conferir), só as que aquele deploy roda, com os nomes em pt-BR.
- A falha em qualquer etapa mantém a versão anterior no ar, exceto as mudanças de banco já aplicadas
  (`database_applied: true` no histórico). No primeiro deploy não há versão anterior.
- `rollback: true` publica um commit anterior; as mudanças de banco não voltam.
- Os deploys pelo painel entram no mesmo histórico, com `by: panel`.

### 9.6 App de teste e a cópia deste computador

| Método e caminho | Corpo | Resposta |
|---|---|---|
| `POST /github/apps/{id}/test-app` | `{app_name, env: [{name, value}], host \| null}` | `{app_id}`: cria o app de teste do app do GitHub (nome, endereço, banco e variáveis próprios, `test_of: {id}`) |
| `POST /publish/precheck` e `POST /publish` | campo novo `test_app: true` no corpo e no `meta` | A cópia vai para o app de teste da `project_key`, nunca para o app do GitHub |
| `GET /publish/precheck?project_key=…&test_app=true` | — | O mesmo corpo do `GET` do §4, sobre o app de teste (o Play usa para retomar uma cópia depois de fechar) |

- Tirar a publicação do GitHub (`DELETE /apps/{id}`) não tira o app de teste.
- O app de teste não herda os valores das variáveis do app do GitHub: `env` traz os valores que a
  pessoa digitou para o teste, e só eles. `host` segue as regras do `PUT /apps/{id}/domain`; `null`
  é "ainda não tenho".
- `POST /publish/precheck` com `test_app: true` antes de o app de teste existir responde o que ele
  vai precisar (`app_id: null`, `first_publication: true`, os itens `env` como `missing`): é o que
  o Play mostra em "Criar o app de teste". O Play só manda a cópia depois de criar o app de teste.
- O `test_app` e a `project_key` da cópia são os da publicação do GitHub: num clone novo do mesmo
  repositório (chave diferente), o Play manda a chave que a VPS guarda na publicação.
- Sem `test_app`, o corpo e o `meta` são os do §4, sem campo novo.

### 9.7 Passar a publicar do GitHub

| Método e caminho | Corpo | Resposta |
|---|---|---|
| `POST /apps/{id}/github` | `{owner, repo, branch, env: [{name, value}]}` | `{operation_id}`: o app `play` passa a `github` mantendo banco, endereço e variáveis, e faz o primeiro deploy da cabeça do ramo |

Com falha, o app continua no ar com a cópia anterior e a origem continua `play`.

### 9.8 Saúde da VPS (`health_metrics`)

`GET /status` ganha, quando a VPS tem a capacidade, o bloco `health`:

```json
{
  "days_measured": 7,
  "cpu": { "now_pct": 12, "days": [{ "date": "2026-12-01", "avg_pct": 9, "peak_pct": 71 }], "minutes_over_90": 0 },
  "memory": { "available_mb": 410, "minutes_over_90": 0, "days": [{ "date": "2026-12-01", "avg_mb": 1180 }] },
  "disk": { "days": [{ "date": "2026-12-01", "used_mb": 9300 }] },
  "traffic": { "today_mb": 380, "days": [{ "date": "2026-12-01", "mb": 290 }] },
  "apps": [{ "app_id": "loja-da-ana", "cpu_pct": 8, "memory_mb": 180 }]
}
```

- `minutes_over_90` conta os minutos seguidos acima de 90% até agora, fora das janelas de deploy,
  publicação e atualização. `apps` vem vazio quando a VPS não sabe o uso por app.
- Os limites ("Atenção", "Problema") moram no Play; a VPS só manda números. A gêmea calibra os
  valores na bancada.
- Todos os números são inteiros. `days` traz até 7 dias fechados, do mais antigo ao mais novo, e é o
  traço de 7 dias de cada linha da tela; `memory.days` e `disk.days` entraram em 02/12 (Fase 8 do
  Play) porque a tela mostra um traço por dia nas quatro medidas. Sem um `days`, a linha fica sem o
  traço. A memória usada é `memory.total_mb` (§4) menos `available_mb`.
- O Play só mostra o bloco quando `capabilities` traz `health_metrics`. Parte que falta lê como
  vazia; um bloco fora desta forma é ignorado inteiro e o resto do `GET /status` continua valendo.

### 9.9 Catálogo da Loja no painel

O Play abre a janela do painel da VPS (§8, item 9) direto na página do Catálogo, `/install`. O app
da Loja chega pronto, sem o código-fonte, e se instala pelo painel como hoje.

### 9.10 Códigos novos (§6)

| Código | Texto simples (pt-BR) |
|---|---|
| `repo_unreadable` | A VPS não conseguiu ler o repositório no GitHub. Confira a chave de leitura. |
| `branch_missing` | O ramo da publicação não existe mais no GitHub. |
| `deploy_in_progress` | Um deploy pelo painel está em andamento. Espere ele terminar. |
| `live_changed` | A versão no ar mudou enquanto o Play esperava. Escolha o commit de novo. |
| `commit_missing` | Este commit não existe mais no repositório. |
| `env_missing` | Falta o valor de uma variável que esta versão usa. |
| `env_hidden` | Esta variável é criada pela VPS e o valor não aparece. |

Os textos em pt-BR e en ficam em `src/i18n/messages/*.json`, bloco `vps.codes`.

### 9.11 O que entra no §7

Também nunca aparecem em registro, resposta da API (fora da rota do nome em 9.4) ou relato:

- os valores das variáveis dos apps;
- a chave privada de leitura que a VPS gera para cada repositório;
- qualquer token do GitHub (a VPS não recebe nenhum do Play).
