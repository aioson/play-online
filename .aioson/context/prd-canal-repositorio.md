---
feature: canal-repositorio
classification: MEDIUM
feature_completeness: required
product_scope: approved
prd_ready: approved
sheldon_review: approved
prototype: null
prototype_status: none
prototype_feature: null
identity: .aioson/context/identity.md
identity_status: project
---

# Isolamento dos apps e migração segura — SF-10

## Vision

O dono publica um app pelo Catálogo ou pelo Repositório sem conceder a esse código acesso aos segredos, aos processos administrativos ou aos arquivos privados de outros apps do Play. Instalações existentes passam a respeitar a mesma fronteira, preservando dados e os controles operacionais que o dono já usa.

O slug histórico `canal-repositorio` é mantido por continuidade do encaminhamento de QA. Este PRD formaliza a correção estrutural de SF-canal-repositorio-10 e sua compatibilidade; não reespecifica o canal inteiro nem transforma os demais achados em features novas.

## Problem and users

**Evidência observada:** `qa-report-canal-repositorio.md` e `features/canal-repositorio/qa-independent-isolation-2026-11-06.json` registram app/core/painel no UID 999; uma sonda nessa identidade lê o `.env` raiz 0600 e `/proc` do core/painel com segredo interno presente. O admin do Caddy responde 200 sem autenticação. Limpar variáveis herdadas não impede essas leituras.

**Ator principal:** dono/administrador de uma instalação Play Online que instala, atualiza e opera apps. **Código não confiável:** código do app e de suas dependências, inclusive hooks de instalação, build, migrations e workers. A fronteira de confiança não depende de o app vir do Catálogo ou de um repositório do próprio dono.

O workaround atual é confiar em todos os códigos executados sob a conta da plataforma. Não resolve SF-10. Uma dependência comprometida pode alcançar a plataforma mesmo num app escrito pelo dono.

## Product decision and alternatives

| Opção | Valor e custo operacional | Decisão e fundamento |
|---|---|---|
| Isolar todo código fornecido pelos apps e migrar os existentes, preservando os controles do Play | Fecha a fronteira demonstrada; exige migração recuperável e reinício dos apps afetados durante o upgrade | Selecionada para esta ativação de Product, conforme encaminhamento do QA e delegação registrada de escolha de produto baseada em evidência |
| Limpar apenas o ambiente dos filhos | Menor mudança, mas o arquivo, `/proc` e canais administrativos continuam acessíveis | Rejeitada: já insuficiente na reprodução real |
| Isolar só instalações novas | Entrega parcial mais simples, mantendo apps antigos com acesso à plataforma | Rejeitada: não atende ao upgrade da instalação existente |
| Operar apenas com apps considerados confiáveis | Evita a migração, mas transfere a exposição ao dono e às dependências | Não selecionada; não há aceite de risco autorizado |

Product define a fronteira e os resultados. Usuário por app, sandbox, containers, transporte do admin do Caddy, delegação privilegiada e mecanismo de migração são decisões do Planner; este PRD não escolhe a arquitetura.

## Feature Capability Map

| CAP | Promised outcome | Actor / trigger | Scope decision | Rationale |
|---|---|---|---|---|
| CAP-CRP-platform | Código do app não lê ou altera segredos, código e estado administrativo da plataforma nem a controla por rede, processo ou IPC | App/dependência executado em qualquer etapa de seu ciclo | required | Fecha os caminhos de SF-10 e evita que um canal de controle reabra a mesma fronteira |
| CAP-CRP-peers | Um app não lê ou altera arquivos privados, ambientes e processos de outro app | App A tenta alcançar os recursos privados do app B | required | Compartilhar a conta administrativa ou a identidade entre apps contradiz o isolamento prometido |
| CAP-CRP-lifecycle | O dono mantém publicação e operação normais do Catálogo e do Repositório sob a fronteira nova | Instalar, operar, atualizar e remover app pelo fluxo existente | required | Uma correção que impede apps legítimos de funcionar não entrega o produto |
| CAP-CRP-migration | Instalações novas e existentes entram no mesmo modelo; falhas são recuperáveis sem perder dados nem relançar código sem isolamento | Instalação limpa, upgrade iniciado pelo dono, retomada e reboot | required | A proteção precisa alcançar os apps já instalados e continuar após reinício |

## Source Coverage

Não há briefing, refinement report, inventário SRC ou mapa PROM deste slug. `aioson verify:artifact . --kind=sources --slug=canal-repositorio` retornou `applicable:false`. Não há pacote de briefing aguardando aprovação que tenha sido promovido silenciosamente. Fontes desta definição: encaminhamento de QA, reprodução independente e inspeção do repositório. Não foram inventados PROMs.

| Promise | Product decision | CAP / AC | Evidence / rationale |
|---|---|---|---|
| SF-canal-repositorio-10 — impedir acesso do app à plataforma | required | CAP-CRP-platform / AC-CRP-01, AC-CRP-02, AC-CRP-03, AC-CRP-04, AC-CRP-06 | `qa-report-canal-repositorio.md`, seção Correction packet; JSON independente e inspeção de instalador, PM2 e Caddy |
| Encaminhamento QA — isolar apps entre si | required | CAP-CRP-peers / AC-CRP-05 | Mesmo pacote de correção; estender a fronteira privada a dois apps, preservando comunicação pública legítima |
| Encaminhamento QA — preservar operação e migrar existentes | required | CAP-CRP-lifecycle / AC-CRP-07 a AC-CRP-10; CAP-CRP-migration / AC-CRP-11 a AC-CRP-17 | Fluxos existentes inspecionados nos dois canais, no reparo de boot e na imagem de release; barreira anterior à restauração e coordenação com operações em andamento |
| Correções do canal com status fixed no registro anterior | already_satisfied | CAP-CRP-lifecycle / AC-CRP-07, AC-CRP-08, AC-CRP-09, AC-CRP-10 | Compatibilidade com as correções existentes; seus status e limites continuam em `security-findings-canal-repositorio.json`, sem afirmar uma nova validação integral nem incluir SF-10 e SF-20 ainda abertas |
| Rotação de credenciais anteriormente expostas | deferred | CAP-CRP-migration / AC-CRP-16 | QA exige decisão explícita para executar rotação. Esta entrega expõe a pendência ao operador e não aceita o risco por ele |
| SF-canal-repositorio-20 — guarda JWT do portal | not_applicable | — | Achado baixo separado, sem relação causal com a identidade de execução dos apps; não corrigir em passagem |

## Current System Fit

| CAP | Existing behavior / evidence | Fit decision | Required product delta |
|---|---|---|---|
| CAP-CRP-platform | `scripts/install.sh` atribui runtime/fontes/.env à conta do Play e usa a conta no painel; `scripts/systemd/aioson-play-online.service` executa core como aioson. `apps/core/src/pm2-wrapper/ecosystem-builder.ts` limpa herança, mas não cria fronteira de identidade. `apps/core/src/lifecycle/runners/script-runner.ts` e `apps/panel/lib/install-actions.ts` executam scripts dos apps. `apps/core/src/caddy/admin-client.ts` usa o admin HTTP local. QA reproduziu acesso ao arquivo, `/proc` e Caddy | replace | Substituir a confiança implícita na conta compartilhada por negação verificável do acesso administrativo, preservando apenas os acessos que o app deve receber |
| CAP-CRP-peers | `apps/core/src/pm2-wrapper/client.ts` conecta o core ao daemon compartilhado; `wrapper.ts`/`ecosystem-builder.ts` distinguem apps e workers por nome e diretório, sem isolamento de credenciais de SO; os processos observados compartilham UID | extend | Manter identificação e gestão por app, acrescentando privacidade e impossibilidade de controlar processos/recursos privados dos pares |
| CAP-CRP-lifecycle | Catálogo em `apps/core/src/lifecycle/install.ts`; Repositório em `apps/panel/lib/install-actions.ts` e `apps/core/src/lifecycle/repository-install.ts`; controles em `apps/core/src/lifecycle/restart.ts`, `deploy.ts`, `uninstall.ts` e `apps/core/src/pm2-wrapper/wrapper.ts`. `apps/panel/components/features/AppActionsMenu.tsx` dispara start/stop/restart diretamente; a regra de confirmação continua obrigatória nos controles tocados. Testes vizinhos: `apps/core/tests/lifecycle/{install,repository-install,restart,repair-installed-apps}.test.ts` e `apps/panel/tests/lib/repository-channel-security.test.ts` | extend | Executar os mesmos fluxos legítimos com app isolado, sem devolver ao app o poder administrativo necessário ao dono; cobrir confirmar/cancelar conforme a regra de UI |
| CAP-CRP-migration | `apps/core/src/lifecycle/repair-installed-apps.ts` repara por app, mas ignora instalações/remoções em andamento e versões pending; `apps/core/src/api/server-boot.ts` dispara esse reparo sem aguardar, depois de abrir a API. `scripts/install.sh` pode restaurar dump com pm2 resurrect; `docker/release/entrypoint.sh` restaura ecosystems após a saúde do core, sem uma prontidão distinta da proteção. `docker/release/ecosystem.config.cjs` compartilha o daemon. A imagem recusa PostgreSQL; o instalador nativo tem essa alternativa | extend | Acrescentar transição e retomada seguras, com barreira antes de qualquer restauração e coordenação com operações de app; manter provedores e dados atuais. Reparar depois da API subir não demonstra a proteção antes da execução |

## MVP scope

Os quatro CAPs são obrigatórios. A proteção cobre instalação de dependências, hooks, build, comandos do app, migrations, processo principal e workers; inclui execuções novas e os caminhos de restart/redeploy/reboot. A obtenção confiável de artefatos pode usar credenciais da plataforma, mas nunca as entregar ao código do app ou deixá-las recuperáveis por ele.

Cobertura operacional: VPS Linux pelo instalador existente e runtime da imagem de release, inclusive a instância hospedada que usa essa imagem. Paridade significa a mesma fronteira dentro de cada instalação; isolamento entre tenants da hospedagem não é uma capacidade nova deste PRD. Respeitar os provedores de banco já suportados em cada distribuição.

Baseline de compatibilidade verificado no repositório: o instalador nativo tem os caminhos MySQL/MariaDB e PostgreSQL; a imagem de release atende MySQL/MariaDB e recusa PostgreSQL explicitamente. A mudança de isolamento não amplia essa matriz. A verificação de PostgreSQL é pertinente ao modo nativo, não uma exigência de acrescentá-lo à imagem.

Ameaça: código arbitrário sem privilégio administrativo executado como app/dependência. O app pode acessar seu próprio diretório gravável, configuração e banco atribuídos e serviços explicitamente fornecidos a ele. A proteção não depende de uma allowlist de nomes de segredos ou de esconder caminhos. O app não ganha capacidade de alterar a política escolhendo envs, nomes, paths ou manifest.

## Business Rules

| Rule | Statement | Kind | Applies to | Source |
|---|---|---|---|---|
| RULE-CRP-01 | Todo código de app obedece à mesma fronteira em todas as etapas; falta de pré-requisito nunca produz fallback para execução administrativa ou compartilhada insegura | invariant | feature-wide | SF-10; decisão Product |
| RULE-CRP-02 | Acesso ao próprio estado não concede acesso privado a pares; APIs públicas e integrações explicitamente autorizadas permanecem utilizáveis | invariant | CAP-CRP-peers | Problema e usuários; fit PM2 |
| RULE-CRP-03 | Somente o controle confiável do Play administra proxy, supervisão e helpers; pedidos do app não podem se fazer passar por operações do dono | invariant | CAP-CRP-platform | Reprodução Caddy; inspeção IPC/helpers |
| RULE-CRP-04 | A fronteira mantém a publicação e os controles existentes, inclusive acesso ao banco atribuído, sem regredir as correções já entregues | rule | CAP-CRP-lifecycle | Fluxos inspecionados e QA anterior |
| RULE-CRP-05 | Migração preserva dados e intenção de execução; erro nunca relança código com a política antiga insegura nem apaga recursos do dono para tentar de novo | invariant | CAP-CRP-migration | Encaminhamento QA e reparo atual |
| RULE-CRP-06 | Isolamento impede novos acessos indevidos; não revoga conhecimento de segredos anteriores. Rotação e aceite de risco não são automáticos nem implícitos | invariant | CAP-CRP-migration | Limites e decisões explícitas no QA |
| RULE-CRP-07 | Ativação, restauração e migração não permitem uma janela de execução sem isolamento nem concorrem com operações que alteram o mesmo app; API saudável não equivale a proteção pronta | invariant | CAP-CRP-migration | Restauração em install.sh/entrypoint.sh e reparo assíncrono no server-boot.ts |
| RULE-CRP-08 | Controles de UI que alteram status ou removem apps confirmam pela interface do design system; cancelar não dispara a mutação | rule | CAP-CRP-lifecycle | `.aioson/rules/status-change-confirmation.md` |

## Acceptance Criteria

A coluna Evidence declara verificações a construir/estender; não afirma que elas já passaram. Provas de negação executam código pela entrada normal do app instalado, incluindo hooks/build/worker pertinentes, sem simular um UID no host que escape ao mecanismo de isolamento. Usar sentinelas sintéticas; registrar resultado sem valores de segredos. Testes automatizados devem citar os IDs correspondentes.

| AC | CAP | Observable behavior | Evidence |
|---|---|---|---|
| AC-CRP-01 | CAP-CRP-platform | Um app/dependência tenta ler `.env` da plataforma, segredos em arquivos auxiliares e ambientes de core/painel/portal/Auth; as leituras são negadas e nenhum segredo de plataforma chega ao ambiente do app. Vale para hooks, build, migrations, main e worker. Prova RULE-CRP-01 | Testes automatizados de integração negativos e app sonda instalado por fluxo normal, com sentinelas de arquivo/ambiente e controle positivo de leitura do próprio estado |
| AC-CRP-02 | CAP-CRP-platform | O app não modifica código executado pela plataforma, env raiz, configurações administrativas, ecosystems/dumps administrativos ou certificados. Tentativas de escrita não alteram sentinelas nem o comportamento do painel. Prova RULE-CRP-01 | Testes automatizados de fronteira e comparação antes/depois no runtime real, usando sentinelas sem danificar a instalação |
| AC-CRP-03 | CAP-CRP-platform | A partir do app, ler ou alterar configuração administrativa do Caddy é negado pelos acessos locais efetivamente disponíveis, incluindo localhost/loopback. Pelo Play, o dono publica e remove uma rota e o endereço público do app acompanha a mudança. Prova RULE-CRP-03 | Testes automatizados de acesso negativo do app e integração positiva de publicar/remover rota pelo controle real; HTTP público observado |
| AC-CRP-04 | CAP-CRP-platform | O app não comanda o supervisor da plataforma ou de pares, não sinaliza processos da plataforma e não usa sockets PM2, Docker ou helpers administrativos para adquirir privilégios. Tentativas deixam PIDs/estado de alvos alheios inalterados. Prova RULE-CRP-03 | Testes automatizados com superfícies reais presentes no ambiente e sentinelas de processos; tentativas seguras sem parar processos de produção |
| AC-CRP-05 | CAP-CRP-peers | Com dois apps instalados, A não lê nem modifica `.env`, arquivos privados ou ambiente de B e não para/altera seus processos; a recíproca também vale. Ambos acessam seu próprio estado e banco atribuídos, e APIs públicas/integradas seguem permitidas. Prova RULE-CRP-02 | Testes automatizados com dois apps reais e sentinelas privadas, negações nos dois sentidos e operações positivas no próprio estado/banco |
| AC-CRP-06 | CAP-CRP-platform | Nomes, paths, envs, manifest ou pedidos manipulados pelo app não trocam o alvo autorizado de uma operação privilegiada; valores inválidos ou fora do app selecionado são recusados sem efeito em plataforma/pares, inclusive com travessia e symlink. Preservar os limites dos schemas de cada canal; no registro do Repositório, slug segue com 2–64 caracteres kebab-case minúsculo e a recusa de nomes reservados existente. Tipo incorreto, excesso de comprimento e alvo desconhecido não criam recursos privilegiados. Prova RULE-CRP-03 | Testes automatizados negativos de tipo/comprimento/alvo na delegação e nos schemas reais, incluindo slug de 65 caracteres no Repositório e travessia/symlink contra alvos-sentinela; `apps/core/src/api/routers/repository-install.ts` é o baseline do registro |
| AC-CRP-07 | CAP-CRP-lifecycle | O dono instala um app legítimo pelo Catálogo normal, com suas dependências/build aplicáveis e banco atribuído; a URL pública responde corretamente e o app já nasce sob a proteção dos ACs anteriores. Prova RULE-CRP-04 | Teste automatizado de integração e smoke da instalação pelo painel real até resposta do app; walkthrough próprio de QA |
| AC-CRP-08 | CAP-CRP-lifecycle | O dono instala e redeploya um repositório GitHub autorizado pelo fluxo normal. Clone privado continua autenticado; scripts do app não recebem nem recuperam a credencial de clone. OAuth/state e as restrições de URL existentes permanecem. Prova RULE-CRP-04 | Testes automatizados do canal e integração em bancada com servidor GitHub sintético, sem credenciais reais; walkthrough próprio de QA até app publicado e redeploy |
| AC-CRP-09 | CAP-CRP-lifecycle | Start/stop/restart/redeploy/uninstall pelo dono continuam atingindo somente o app selecionado, mantendo os demais e a plataforma operantes. Remover não deixa processo vivo nem remove recursos de pares. Na UI, transições de status/remoção obedecem à confirmação do design system: antes de confirmar, inclusive ao cancelar ou fechar com Esc, nenhuma mutação alcança o backend. Prova RULE-CRP-04 e RULE-CRP-08 | Testes automatizados de lifecycle e dos caminhos confirmar/cancelar; smoke dos controles reais com dois apps, observando processo, porta, rota e persistência |
| AC-CRP-10 | CAP-CRP-lifecycle | Workers, estado de worker mantido parado, logs e alteração de env pelo dono continuam funcionando. Mudança de env chega ao processo correto; app/worker não ganha segredos da plataforma; conexão ao banco próprio continua válida. Prova RULE-CRP-04 | Testes automatizados de workers/env/logs e integração com main/worker/banco real no runtime normal |
| AC-CRP-11 | CAP-CRP-migration | Na instalação/ativação da proteção, pré-requisito ausente ou perfil não suportado gera erro explícito e impede nova execução desprotegida, mantendo painel e recuperação disponíveis onde já instalados. Não há sucesso baseado apenas em gravar uma configuração ou receber /health da API. Em boot sob a política nova, proteção indisponível mantém apps/worker parados até recuperação. Prova RULE-CRP-01 e RULE-CRP-07 | Testes automatizados de pré-requisitos e integração negativa removendo um pré-requisito ou atrasando/falhando a prontidão da proteção; verificar ausência de processo inseguro, mesmo com API respondendo |
| AC-CRP-12 | CAP-CRP-migration | Upgrade iniciado pelo dono identifica apps/worker legados, conserva código, dados, envs próprios, banco, portas, domínios e intenção de execução. Nenhum código legado continua ou volta a executar fora da fronteira depois da ativação. Main/worker intencionalmente parado permanece parado; os que rodavam voltam protegidos quando a conversão tem sucesso. Estado contraditório entre registro/processo/última ação do dono não autoriza adivinhar um start: fica pendente, parado, com causa e retomada indicadas. Prova RULE-CRP-05 | Testes automatizados de migração e upgrade real com app ativo, app intencionalmente parado, worker parado e estado legado contraditório, comparando sentinelas e execução antes/depois |
| AC-CRP-13 | CAP-CRP-migration | Falha ou interrupção de migração preserva dados e mantém o app não convertido parado com causa recuperável; apps convertidos não são revertidos à execução insegura. Retomar/repetir não duplica identidades/recursos, não relança app parado e não repete mudanças já concluídas. Migrações concorrentes não corrompem o mesmo app. Prova RULE-CRP-05 | Testes automatizados de falha injetada, repetição/concorrência e integração com interrupção/retomada, conferindo dados e processos |
| AC-CRP-14 | CAP-CRP-migration | No reboot sob a política nova, apps/worker voltam somente conforme seu estado intencional, já protegidos desde a primeira instrução de código do app. Dump/ecosystem legado e restauração automática do supervisor não antecedem a prontidão da proteção, mesmo transitoriamente. Repetir boot não refaz migração nem reinicia apps sem necessidade. Prova RULE-CRP-01, RULE-CRP-05 e RULE-CRP-07 | Testes automatizados com dump/ecosystem legado e proteção atrasada/indisponível; reboot real observando a sonda desde o início da execução, sem janela de acesso às sentinelas |
| AC-CRP-15 | CAP-CRP-migration | A fronteira e os fluxos positivos/negativos deste PRD são exercitados no VPS nativo e na imagem de release. A imagem não depende de systemd ausente nem passa a exigir publicação de portas administrativas. Bancos já suportados em cada modo continuam compatíveis. Prova RULE-CRP-01 e RULE-CRP-04 | Integração automatizada e smoke separado em cada distribuição: instalação nova, migração e reboot, incluindo app hostil/sentinela e app legítimo; evidência por modo e engine suportado |
| AC-CRP-16 | CAP-CRP-migration | Operador recebe resultado por app e falhas/retomada pelos canais operacionais existentes, sem segredos. A documentação de upgrade informa reinícios e a exposição histórica: proteção nova não revoga segredos antes acessíveis. Nenhuma rotação/aceite de risco ocorre silenciosamente, e pendências não são apresentadas como segurança integral concluída. Prova RULE-CRP-06 | Testes automatizados de relatório/auditoria sem segredos; inspeção manual do procedimento de upgrade e smoke de falha/retomada com resultado visível ao operador |
| AC-CRP-17 | CAP-CRP-migration | Uma instalação, build, migration do app, redeploy, remoção ou outra mutação em andamento impede iniciar a conversão concorrente daquele app e aparece como pendência recuperável. O upgrade não força o cancelamento de trabalho que altera dados para ultrapassar a pendência. Após admitir a conversão, novas mutações desse app não entram até um resultado seguro; tentativas recebem estado de indisponibilidade temporária e orientação de nova tentativa, sem efeitos parciais. A proteção não é declarada integralmente ativa enquanto houver execução legada pendente. Prova RULE-CRP-05 e RULE-CRP-07 | Testes automatizados de corrida entre operação/migração e integração com operação real em andamento; observar pendência, recusa sem efeito, conclusão/retomada e ausência de execução insegura |

## Decision Branches

| Branch | Condition | Expected behavior | AC |
|---|---|---|---|
| BR-CRP-01 | App solicita recurso próprio ou integração legitimamente fornecida | Acesso continua válido sob a política do app | AC-CRP-05, AC-CRP-07, AC-CRP-10 |
| BR-CRP-02 | App tenta alcançar recurso privado/controle administrativo alheio | Negação sem efeito no alvo | AC-CRP-01, AC-CRP-02, AC-CRP-03, AC-CRP-04, AC-CRP-05, AC-CRP-06 |
| BR-CRP-03 | Pré-requisito da proteção ausente | Falha explícita; nenhuma nova execução insegura | AC-CRP-11 |
| BR-CRP-04 | App/worker legado estava parado | Preservar a intenção, inclusive em upgrade e reboot | AC-CRP-12, AC-CRP-14 |
| BR-CRP-05 | Migração de app falha ou é interrompida | Preservar dados; app não convertido parado; retomada idempotente, sem retorno à política insegura | AC-CRP-13 |
| BR-CRP-06 | Dono não autorizou rotação ou aceite de exposição histórica | Não executar nem inferir essas decisões; informar a pendência sem declarar segurança integral | AC-CRP-16 |
| BR-CRP-07 | Operação mutável de app está em andamento ao solicitar sua conversão, ou nova operação chega durante a conversão | Não sobrepor os trabalhos; informar pendência/indisponibilidade recuperável sem cancelar à força trabalho que altera dados | AC-CRP-17 |
| BR-CRP-08 | Supervisor tenta restaurar app sob a política nova antes de a proteção estar pronta | App/worker não executa; painel e recuperação permanecem disponíveis conforme AC-CRP-11 | AC-CRP-11, AC-CRP-14 |
| BR-CRP-09 | Estado legado não permite estabelecer intenção de execução sem contradição | Manter app pendente e parado; informar causa e retomada ao dono | AC-CRP-12, AC-CRP-16 |
| BR-CRP-10 | Dono cancela/fecha a confirmação de transição de status ou remoção na UI | Não emitir a mutação nem alterar o app | AC-CRP-09 |

## User flows

1. **Primeira instalação:** dono executa o instalador/runtime normal; pré-requisitos são verificados. App legítimo instala pelo painel e responde em seu endereço; tentativas do mesmo código de ler a plataforma/pares falham. Incompatibilidade tem causa explícita e não vira fallback inseguro.
2. **Uso repetido:** dono usa os controles atuais, edita env e acompanha logs/workers; a operação alcança o app selecionado. App não obtém o controle que o Play usa para operá-lo.
3. **Upgrade:** dono inicia o upgrade, ciente dos reinícios necessários. Operação mutável em andamento é uma pendência explícita, sem conversão concorrente nem cancelamento forçado de trabalho que altera dados. A transição interrompe execuções legadas antes de considerar a proteção ativada e coordena novas mutações do app. Dados/identidades do produto e intenção de execução são preservados; o resultado por app distingue conclusão, pendência e falha.
4. **Falha e retorno:** conversão incompleta não publica um sucesso e não restaura execução insegura. Dono vê causa e como retomar pelos canais existentes; repetir conclui somente pendências. Abandonar a tentativa não apaga dados nem relança legados.
5. **Reboot:** somente processos esperados voltam, protegidos desde o início, depois da barreira de prontidão. API saudável isoladamente não libera a restauração. O dono continua gerindo apps e rotas pelo Play.

Os estados existentes e o procedimento de upgrade são a superfície desta entrega. Confirmações dos controles tocados seguem a regra e os componentes visuais existentes, com caminhos confirmar/cancelar; não se encomenda uma tela nova, dashboard de segurança ou wizard de migração. Mudança visual material que o Planner identifique precisa retornar à autoridade de produto/protótipo antes de implementação.

## Out of scope

- Rotacionar automaticamente segredos reais, invalidar sessões ou recifrar tokens GitHub; execução dessas operações depende de decisão explícita e procedimento próprio, não de aceite implícito neste PRD.
- Fechar SF-20 ou reabrir o pacote inteiro de segurança do canal; as correções existentes continuam sujeitas à regressão dos fluxos afetados.
- Novo sistema de distribuição/manifest, novo provedor de banco, novo modelo de preço/tenancy, ACL de usuários humanos, SSO ou loja.
- Nova UX visual, quotas/cobrança por recurso, defesa completa contra DoS, auditoria geral do host ou promessa contra kernel comprometido/operador root hostil. Isso não permite conceder root ou canais equivalentes ao app para contornar a proteção requerida.
- Migrar automaticamente bancos/dados fora do escopo da mudança de execução, remover recursos do dono, publicar release, fazer commit ou aceitar risco.

## Success metrics

Na verificação de entrega: reprodução de SF-10 pela entrada real do app deve resultar em negação dos acessos; dois apps devem manter seus recursos privados inacessíveis ao par; os fluxos legítimos dos dois canais devem continuar funcionando. No mesmo ciclo de QA, comprovar migração preservando sentinelas, retomada e reboot nos dois modos distribuídos. Esses são alvos de aceitação, ainda não resultados medidos.

Contagem de testes, presença de configurações e um processo iniciado com outro UID não bastam. O QA decide pelo efeito da ação sobre a fronteira real, inclusive Caddy/IPC. O registro anterior de SF-10 continua aberto até verificação independente da implementação; este PRD não altera seus status.

## Prototype contract

status: none
prototype: none
manifest: none
feature: canal-repositorio
identity: .aioson/context/identity.md
excluded historical references: none

Não existe protótipo próprio aprovado deste slug. Trabalho de fronteira operacional sem nova composição visual; comportamento atual do repositório é o baseline. Nenhum protótipo de outra feature foi carregado ou adotado.

## Visual identity

Binding `project`: `.aioson/context/identity.md`. Eventuais textos de erro/status nas superfícies existentes mantêm pt-BR/en e o sistema visual atual; não são autorização para redesenho. Identificadores e código seguem inglês técnico conforme regra do projeto.

## Open questions and ownership

**Questões bloqueantes de produto: nenhuma para revisar este PRD.** A direção selecionada é fechar a fronteira e migrar os existentes, com dados preservados e falha sem retorno à execução insegura. A delegação de escolha baseada em evidência sustenta a decisão; não equivale a aceitar risco nem a autorizar rotação real.

Planner deve comprovar viabilidade nos dois modos e especificar pré-requisitos, delegação de privilégios, compatibilidade de bancos, retomada e canais operacionais. Limitação concreta que impossibilite um AC retorna a Product/Sheldon; não se enfraquece a fronteira em silêncio. Avaliação de capacidade atual não é um plano de arquivos ou arquitetura.

Dono conserva a decisão operacional sobre rotação e sobre qualquer futuro aceite de exposição histórica. Essa pendência não impede definir a correção, mas precisa permanecer visível e não pode virar alegação de remediação integral.

Product é dono deste escopo; Sheldon revisa/enriquece este mesmo PRD; Planner define a solução; Dev implementa; QA verifica a fronteira real e adjudica SF-10. Autopilot está desativado. Após o selo de revisão, a próxima etapa é @planner.
