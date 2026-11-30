# Cenário de QA do canal Repositório

Exercita o canal no `docker/dev-vps` sem tocar no GitHub: `github.com`,
`api.github.com` e `evil.test` resolvem para um servidor falso dentro do
container, atrás do Caddy do bench. Nenhum script imprime um segredo.

## Subir

```bash
MSYS_NO_PATHCONV=1 docker exec aioson-vps mkdir -p /var/tmp/crp
for f in .aioson/qa/walkthroughs/canal-repositorio/bench/*; do MSYS_NO_PATHCONV=1 docker cp "$f" aioson-vps:/var/tmp/crp/; done
MSYS_NO_PATHCONV=1 docker exec aioson-vps bash /var/tmp/crp/setup-bench.sh
```

Se o Docker reiniciou, o marketplace simulado esqueceu a instalação e o passo
`auth_binding` falha com "o Auth recusou a credencial do dono". Nesse caso rode
`restore-sim.sh`.

**Depois de qualquer reinício do container, rode `setup-bench.sh` de novo antes de abrir o
painel.** O Docker recria o `/etc/hosts`: sem isso, `github.com` e `api.github.com` voltam a
ser os reais, e o painel e a redeploy falam com o GitHub de verdade. Confira com
`getent hosts github.com`, que precisa responder `127.0.0.1`.

Navegador, com o Chromium do Playwright, porque o HTTPS do bench usa CA interno
e o Apache local ocupa o IPv4 da porta 443:

```bash
chrome.exe --headless=new --remote-debugging-port=9222 --ignore-certificate-errors \
  --user-data-dir=<perfil dedicado> \
  "--host-resolver-rules=MAP *.127-0-0-1.sslip.io [::1], MAP play.127-0-0-1.sslip.io [::1], MAP github.com [::1]"
```

## Rodar

1. `aioson browser:run . --script=.aioson/qa/walkthroughs/canal-repositorio/qa-login.json --url=https://play.127-0-0-1.sslip.io --slug=canal-repositorio --cdp=http://127.0.0.1:9222`
2. Pegue o id atual de `installFromGitHub` com `docker exec aioson-vps node /var/tmp/crp/action-ids.mjs`. Ele muda a cada build; troque nos roteiros.
3. Rode `qa-oauth-install-after.json`, `qa-hostile-input-after.json` e `qa-expired-session-after.json` com `--continue`. Antes deste último, expire as sessões no banco.

Depois do pacote de correções do @dev, o link de conexão é `/api/github/connect` e
o retorno do OAuth termina em `/repository`. Os passos 2 e 4 de
`qa-oauth-install-after.json` descrevem o contrato anterior; `dev-oauth-state.json`
exercita o novo, incluindo o link preparado em outro site.

## Ler o resultado

| Script | O que mostra |
|---|---|
| `read-probe.sh <slug>` | O que o app sonda alcançou no preinstall, no build e no start |
| `envprobe.mjs` | O ambiente real de core, painel e apps do PM2, por processo final |
| `trpc.mjs <proc> <json> [GET]` | Chama o core como o painel chama |
| `uninstall-probe.sh <slug> <porta>` | Desinstala e mata o processo que sobreviver |
| `qa-app-state.sh <slug>` | Usuário do banco do app, o que ele consegue ler, processo no PM2, segredos e token |
| `qa-repository-lifecycle.sh <slug>` | Parar, religar, redeploy e desinstalar. Termina com o app removido |
| `qa-old-process.sh upgrade` | Apps como o código antigo os deixava, com o `.env` raiz inteiro, passando por um upgrade |
| `qa-oauth-matrix.sh`, `qa-actions-anon.sh`, `qa-expired-session.sh`, `qa-hostile-install.sh` | Casos hostis do OAuth, das actions e da URL. Precisam de `qa-session.cookie` |
| `env-crosscheck.mjs` | Cruza todas as chaves do `.env` raiz com o que cada processo recebeu |
| `qa-failed-install.sh` | Build quebrado: nada fica para trás, e o mesmo clique instala depois de corrigir o repositório |
| `qa-port-race.sh` | 8 registros simultâneos, slug repetido, rota antiga, URL fora do github.com |
| `qa-grants.sh setup` e `check` | O curinga `_` no GRANT, com um banco vizinho plantado, antes e depois do boot |
| `qa-account-per-app.sh` | A redeploy usa a conta que instalou, e a ativa quando aquela foi desconectada |
| `qa-review-regressions.sh` | Nomes reservados, app antigo "parado" e vivo, instalação em andamento, banco externo, adoção que morreu no meio |
| `qa-review-claims.sh` | `pm2 stop default` e o curinga do GRANT, direto nas ferramentas reais |
| `stopped-leak.sh [slug]` | App parado durante o upgrade: planta uma chave sintética, para, reinicia o core e religa. Termina em `EMPTY` e `http=200` |
| `remote-check.sh <slug>` | Se o remote tem credencial, e quantos arquivos de `.git` guardam um token conectado |
| `/var/tmp/crp/fake.log` | Quem recebeu qual credencial, por sha |

## Limpar

```bash
MSYS_NO_PATHCONV=1 docker exec aioson-vps bash /var/tmp/crp/teardown-bench.sh
```

Restaura `.env`, `/etc/hosts`, CA e rota do Caddy, e remove os apps `crp-*`.

## Matriz DEV do isolamento Linux — 2026-11-07

Os roteiros acima descrevem a bancada histórica de QA. A implementação atual
tem uma matriz separada, criada com nomes novos `aioson-crp-gate-*`:

```sh
aioson harness:check . --feature=canal-repositorio --timeout=3600000
```

Ela executa os quatro critérios de
`.aioson/plans/canal-repositorio/harness-contract.json`. Cada fase também pode
ser chamada por `node scripts/testing/app-isolation-matrix.mjs --phase=build`
ou `--phase=migrate`, `--phase=boot` e `--phase=smoke`. O build é serial e
registra a imagem imutável e o digest das fontes; as outras fases recusam usar
um build antigo. A matriz cobre nativo MariaDB/MySQL/PostgreSQL e release
MariaDB/MySQL, com recusa de PostgreSQL na release.

Migração usa admissão real, novo bootstrap, dados reais e intenção parada;
inclui dez interrupções do controlador nativo e nove do controlador Docker,
além de links externos, hardlinks e FIFO. O teste nativo habilita unidades
systemd reais a partir do código construído; não executa o provisionamento
completo de `install.sh`. Os JSONs `dev-distribution-*.json` e os relatórios por
modo/engine ficam em `.aioson/context/features/canal-repositorio/`.

O runner só para containers que acabou de criar com seu prefixo exato;
preserva volumes e bancadas congeladas que falharem. Não reutiliza nem limpa
`aioson-vps` ou `aioson-marketplace`. Um arquivo antigo de relatório não conta
como execução bem-sucedida da versão atual. O veredito independente de QA e
os achados históricos continuam pendentes até revisão própria.
