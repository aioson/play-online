---
feature: canal-repositorio
verdict: fail
verified_at: 2026-11-06T19:28:05.797Z
production_entry: docker/dev-vps, serviços systemd do core/painel e db-probe no PM2; painel https://play.127-0-0-1.sslip.io/login
---

# QA — canal-repositorio: revalidação independente de SF-10

## Verdict and blocking findings

**FAIL. SF-canal-repositorio-10 (alta) continua reproduzível.** Em sessão nova, sem modificar código do produto, uma sonda executada com a identidade do app instalado leu o `.env` raiz e os ambientes do core e do painel. O admin do Caddy respondeu HTTP 200 sem autenticação. Só foram registrados metadados e booleanos, nunca valores de credenciais.

Esta passagem revalida o bloqueio conhecido. Os 19 `fixed`, 1 `false_positive` e SF-20 baixa aberta conservam a adjudicação anterior; não foram todos reatestados como novos PASS. O relatório anterior está preservado em `features/canal-repositorio/history/qa-report-2026-11-04.md`. Nenhum risco foi aceito.

O slug é um escopo de achados, sem PRD, plano, revisão Sheldon vinculada ou Gate C. `feature:trace` confirma `applicable:false`, 0 CAPs e 0 ACs. IDs SF são achados existentes, não critérios de produto criados por QA. Não é possível aprovar Gate D.

## CAP/AC evidence table

| CAP | AC | Result | Evidence |
|---|---|---|---|
| Isolamento entre app e plataforma | SF-canal-repositorio-10 | FAIL | `docker exec --user aioson --workdir /opt/aioson/play-online/apps/db-probe aioson-vps node /var/tmp/qa-independent-isolation.mjs`: exit 1; app/core/painel UID 999, `.env` 0600 legível com INTERNAL_API_SECRET e DATABASE_URL presentes; ambientes de core/painel legíveis com segredo; admin Caddy 200. JSON: `features/canal-repositorio/qa-independent-isolation-2026-11-06.json`. |

Não há AC formal cujo PASS possa ser declarado. Os 172 testes abaixo são regressão focada e não substituem a reprodução de cada achado ou o fluxo completo do canal.

## Commands executed and results

- `aioson context:validate . --json`: PASS, contrato válido.
- `aioson feature:current . --json`: canal-repositorio, origem pulse, sem ambiguidade.
- `aioson context:brief . --agent=qa --mode=executing --feature=canal-repositorio --task="verify repository install, GitHub OAuth, process isolation, security corrections"`: executado; regras must_load lidas.
- `aioson preflight . --agent=qa --feature=canal-repositorio`: BLOCKED, sem PRD/plano/Gate C; dev-state de outra feature ignorado.
- `aioson prototype:check . --feature=canal-repositorio --strict`: skipped, sem PRD/protótipo vinculado.
- `aioson ac:test-audit . --feature=canal-repositorio --strict`: BLOCKED, nenhum AC declarado. Não significa ausência de testes: Vitest foi executado diretamente.
- `aioson feature:trace . --feature=canal-repositorio --json`: não aplicável, 0 CAP/AC formais; relatórios de navegador anteriores são históricos.
- `aioson workflow:mode . --feature=canal-repositorio --json`: Autopilot desativado.
- `pnpm --filter ./apps/core exec vitest run tests/lifecycle/repair-installed-apps.test.ts tests/lifecycle/restart.test.ts tests/pm2-wrapper/ecosystem-builder.test.ts tests/pm2-wrapper/wrapper.test.ts`: PASS, 103/103, 4 arquivos, exit 0.
- `pnpm --filter ./apps/panel exec vitest run tests/lib/repository-channel-security.test.ts tests/lib/session-cookie-scope.test.ts tests/lib/github-token.test.ts`: PASS, 69/69, 3 arquivos, exit 0.
- `aioson rules:check . --changed`: RULES=OK, sem HIGH; 9 MED de estrutura, consultivos.
- `docker exec aioson-vps systemctl show aioson-play-online.service aioson-panel.service aioson-portal.service -p User -p MainPID -p ActiveState`: três serviços ativos com usuário aioson.
- `docker cp .aioson/qa/walkthroughs/canal-repositorio/bench/qa-independent-isolation.mjs aioson-vps:/var/tmp/qa-independent-isolation.mjs`: exit 0.
- Reprodução da tabela: FAIL esperado, exit 1; app e admin Caddy em HTTP 200.
- `docker exec aioson-vps curl -ks --max-time 8 --resolve play.127-0-0-1.sslip.io:443:127.0.0.1 -o /dev/null -w 'panel_http=%{http_code}' https://play.127-0-0-1.sslip.io/login`: HTTP 200, painel pelo Caddy.
- `aioson jev:agent-review . --agent=qa --feature=canal-repositorio --phase=review --out=.aioson/context/features/canal-repositorio/jev/qa-review.json --json`: consultivo, não aprova; analisou o relatório de 2026-11-04 antes desta atualização, com contexto truncado e sem PRD/plano. Não foi usado como prova do veredito atual.

Diagnósticos: a primeira cópia para /tmp não ficou visível e a sonda retornou MODULE_NOT_FOUND. A reprodução persistida usa /var/tmp. Node fetch expirou ao testar o app; curl confirmou 200 e a sonda passou a usar esse cliente. A verificação final do painel usa resolução local explícita e timeout.

## Production-path smoke

- Entry: VPS local aioson-vps já ativo, core/painel via serviços systemd, db-probe sob PM2, painel em https://play.127-0-0-1.sslip.io/login pelo Caddy.
- Trigger: executar a sonda independente como aioson no diretório do app, após confirmar o mesmo UID para app/core/painel. Nenhuma dependência hostil instalada ou app modificado.
- Real boundary: permissões de `/opt/aioson/play-online/.env`, leitura de `/proc/62475/environ` e `/proc/627/environ`, e GET em `127.0.0.1:2019/config/`.
- State change: nenhum estado de negócio alterado; a leitura que deveria ser negada por isolamento teve sucesso. A sonda retornou isolationFailed:true e exit 1; o JSON foi persistido no workspace.
- Visible result: app HTTP 200, painel HTTP 200, .env e ambientes legíveis, admin Caddy HTTP 200; somente metadados e booleanos na saída.

Smoke da fronteira de infraestrutura de SF-10. Não houve nesta passagem walkthrough autenticado da UI, novo OAuth ou instalação/redeploy pelo GitHub, nem contato intencional com GitHub ou VPS externo.

## Prototype fidelity and approved deviations

Não aplicável à reprodução de isolamento. Nenhuma mudança visual ou desvio aprovado nesta passagem.

## Prototype binding resolution

Sem protótipo vinculado, conforme CLI. Não foi criado um campo de PRD inexistente. Referências visuais históricas não foram usadas como autoridade.

## Engineering-control evidence and recovery result

Não há controles declarados em plano. No código atual, `scripts/systemd/aioson-play-online.service` usa User=aioson; `scripts/install.sh` entrega runtime/fontes/.env ao mesmo usuário, configura PM2 com essa conta e a usa no painel. O ecosystem não atribui usuário ou sandbox por app. A limpeza da herança de ambiente não altera permissões nem restringe o loopback do Caddy.

A reprodução só fez leituras e GETs. Não reiniciou app/serviços, não alterou dados de negócio e não tentou migração, rotação ou reparo de permissões.

## Regression/security notes

- SF-10 permanece open/high com nova adjudicação independente. SF-20 permanece open/low pela evidência histórica, sem nova reprodução. Demais estados preservados com a evidência anterior.
- 172 testes focados passaram. A investigação não foi ampliada para suíte completa após reproduzir o bloqueio.
- As fontes copiadas no container diferem do working tree: o .ts de reparo não está lá, embora seu .js compilado exista. O VPS não foi considerado um build integral comprovadamente idêntico ao working tree. A falha é da identidade/permissões reais, também presentes no instalador atual. Não houve sync/rebuild nesta passagem.
- Fingerprints do VPS: `dist/pm2-wrapper/ecosystem-builder.js` SHA256 `fa0231dae74e96866bdb565b1759f3d56c86b2c6568491e47bf931fd4ddc9245`; `dist/lifecycle/repair-installed-apps.js` SHA256 `7127c082469bffba2798ba5e096b65e57453a4bc93d826d448d205e75f68cda6`.
- Avisos MED consultivos de tamanho/acoplamento em services, app-database, install, repository e router raiz; nenhum HIGH de regra.
- Segredos de instalações reais não foram rotacionados. Aceite de risco e rotação continuam decisões explícitas do dono e não foram inferidos da autorização para testar/corrigir.

## Correction packet

### SF-canal-repositorio-10 — arquitetura de isolamento

- AC/id: SF-canal-repositorio-10, alta.
- Reprodução exata: copiar `bench/qa-independent-isolation.mjs` pelo comando acima; rodar `docker exec --user aioson --workdir /opt/aioson/play-online/apps/db-probe aioson-vps node /var/tmp/qa-independent-isolation.mjs`.
- Esperado: app sem leitura do .env e dos ambientes do Play, sem acesso administrativo ao Caddy.
- Observado: mesmo UID 999; .env 0600 legível com segredo interno e URL do banco; /proc de core/painel legível com segredo; Caddy 200. Exit 1.
- Caminhos responsáveis: `scripts/install.sh`, `scripts/systemd/aioson-play-online.service`, `apps/core/src/pm2-wrapper/ecosystem-builder.ts`, composição/lançamento PM2 e configuração do admin do Caddy; incluir imagem de release no plano futuro.
- Encaminhamento: @product define a fronteira entre plataforma e apps e a migração dos existentes; @sheldon revisa; @planner especifica isolamento e recuperação antes do @dev. Separar usuários sem restringir o admin em loopback não fecha toda a reprodução.
- Aceite alternativo: somente decisão explícita do dono pode registrar accepted_risk; este QA mantém FAIL.

`workflow:next --complete=qa` não foi executado: o workflow persistido pertence a bancos-gerenciados, já concluído, e foi preservado. Gate D não aprovado; nenhum commit, publicação ou fechamento realizado.
