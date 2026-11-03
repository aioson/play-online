---
slug: play-vivo
created_at: 2026-10-01
recommended: option-a
---

# Solution options — Play vivo

> Exploratório. Nenhuma opção está aprovada aqui; o @product escolhe.

A pergunta que separa as opções: **onde mora o relógio e onde mora a memória do
que deve rodar.** As cinco abaixo respondem de jeitos materialmente diferentes.
Todas servem às quatro origens de agenda decididas pelo dono (sistema, app, dono,
cliente final e cliente da hospedagem); o que muda é o custo de cada uma.

## Option A — Marca-passo do Linux + fila no banco do Play

- **Shape:** uma entrada no cron do sistema (ou timer do systemd) chama
  `aioson-play tick` a cada minuto. A batida confere o core, religa o que caiu e
  manda executar o que venceu. Agendas, execuções, filas e aprovações vivem em
  tabelas do banco do core, pelo mesmo Prisma (MariaDB ou Postgres). Execuções
  concorrentes pegam trabalho com trava de linha. Com o core de pé, um laço
  interno pode adiantar execuções entre batidas; a batida é a garantia, não o
  único gatilho.
- **Operational surface:** Execuções (global e por app), Agendas e Workers por
  app, Automações, Jobs de servidor, Avisos, Aprovações, Saúde do marca-passo,
  Cotas.
- **Capability candidates e lentes:** durabilidade, retentativa, deduplicação,
  trava de sobreposição, execução perdida, cota, auditoria, aviso. Lentes
  materiais: assincronia, falhas e recuperação, permissões, observabilidade,
  escala.

| Object | Parent / owner | Required actions | Management surface | Empty / error states |
|---|---|---|---|---|
| Batida | instalação | instalar, reparar, ver última batida | Configurações › Sistema › Marca-passo | "o marca-passo não está batendo" com comando de reparo; batidas perdidas listadas |
| Agenda | sistema, app, dono ou cliente final | criar (dono, cliente via SDK), declarar (app), editar, pausar, retomar, rodar agora, arquivar, excluir | Apps › {app} › Agendas; Automações; visão agregada por cliente | nenhum app declarou agenda; agenda pausada pela cota; expressão inválida |
| Execução | agenda | listar, filtrar, abrir detalhe, retentar, cancelar | Execuções (global e por app) | nenhuma execução ainda; falhou, pulada, estourou o tempo, perdida no reinício |
| Fila | app | ver profundidade, pausar consumo, esvaziar, reprocessar falhas | Apps › {app} › Filas | fila vazia; mensagens em falha definitiva |
| Worker | app | ver estado, reiniciar, ver logs | Apps › {app} › Workers | nenhum worker declarado; crash-loop |
| Aprovação | execução | aprovar, rejeitar, ver prazo e histórico | Aprovações (painel e celular) | nada pendente; aprovação expirou |
| Canal de aviso | dono | adicionar, testar, pausar, remover | Configurações › Avisos | nenhum canal configurado; push expirado; bot bloqueado |
| Cota | instalação, app, cliente final, plano de hospedagem | definir, ajustar, ver consumo | Configurações › Limites; por app | cota estourada pausa a agenda e avisa |

- **Value:** alto. Cumpre a ideia do dono (o próprio Linux mantém o Play vivo),
  corrige a dívida atual e serve às sete ondas.
- **Risk:** médio. Trava de linha depende da versão do banco; o modo hospedagem
  precisa de batida vinda do operador; desktop sem cron do Linux.
- **Effort:** médio. Nenhuma dependência nova de infraestrutura.
- **Completeness:** alta. Respeita "sem BullMQ na v1", "`node-cron` recusado" e o
  mesmo `DATABASE_URL` para MariaDB e Postgres.

## Option B — Uma linha de crontab por agenda

- **Shape:** o painel escreve uma linha no crontab (ou um timer do systemd) para
  cada agenda, chamando a rota do app ou o comando. É a leitura literal da ideia
  do dono.
- **Operational surface:** a mesma lista de agendas, mas o histórico precisa ser
  reconstruído a partir de logs; não há estado de execução.
- **Capability candidates e lentes:** simplicidade e visibilidade (`crontab -l`);
  sobrevive à queda do core.
- **Value:** médio para agendas do app e do dono; baixo para clientes finais
  (milhares de linhas).
- **Risk:** alto. Sem retentativa, histórico, deduplicação, sobreposição nem
  cota; o painel precisaria editar o crontab com privilégio; o contêiner de
  hospedagem não tem crontab do host; Windows e macOS não têm cron do Linux.
- **Effort:** baixo para começar, alto para chegar à paridade com A.
- **Completeness:** baixa.

## Option C — Motor de workflow pronto embarcado

- **Shape:** um motor existente (Trigger.dev self-hosted, Windmill, n8n ou
  Temporal) roda como serviço do Play, e o painel conversa com ele.
- **Operational surface:** a do motor, com o painel como casca.
- **Capability candidates e lentes:** passos duráveis, esperas longas, editor
  visual (n8n, Windmill), histórico rico.
- **Value:** alto em recursos, baixo em coerência com o Play.
- **Risk:** alto. Trigger.dev self-hosted roda em Docker Compose ou Kubernetes e
  não tem warm starts, autoescala nem checkpoints; os motores pedem Redis,
  ClickHouse ou Postgres próprios; a licença de cada um precisa ser conferida
  contra a AGPL-3.0 (não verificado); VPS pequenas e o limite de 512 MB por app
  pesam.
- **Effort:** médio para integrar, alto para operar e atualizar.
- **Completeness:** média. O motor cobre execução, não cotas por cliente final
  nem o contrato do manifest.

## Option D — Redis + BullMQ

- **Shape:** filas no Redis com BullMQ, agendas como jobs repetíveis, workers
  Node consumindo.
- **Operational surface:** igual à de A, com o Redis como dependência visível em
  Serviços.
- **Capability candidates e lentes:** vazão alta, retentativa e prioridade
  prontas.
- **Value:** alto acima de muitos apps; desnecessário no tamanho atual.
- **Risk:** médio. Nova peça de infraestrutura para instalar, monitorar e fazer
  backup; a arquitetura adiou BullMQ "quando passar de 100 apps"
  (`architecture-aioson-play-online.md:319,1325`).
- **Effort:** médio.
- **Completeness:** média. Ainda precisa de batida externa para sobreviver à
  queda do processo que agenda.

## Option E — Agendador central no aioson.com

- **Shape:** as agendas moram no aioson.com, que chama cada Play pela internet na
  hora certa. O celular fala com o aioson.com, que já conhece todos os Plays do
  dono.
- **Operational surface:** no dashboard do aioson.com, com o painel só
  executando.
- **Capability candidates e lentes:** visão única de todos os Plays no celular;
  desktop e VPS sob o mesmo relógio.
- **Value:** alto para a visão multi-Play e para o celular.
- **Risk:** alto. Ponto único de falha; um Play offline perde agendas; contraria
  o painel livre e auto-hospedado (AGPL, "qualquer um pode operar"); o desktop
  dormindo continua sem executar.
- **Effort:** alto (o aioson.com não tem fila nem retentativa hoje, segundo a
  auditoria de 03/set).
- **Completeness:** média.

## Comparison

| Option | Value | Risk | Effort | Completeness | Recommended |
|---|---|---|---|---|---|
| A — Marca-passo + fila no banco | alto | médio | médio | alta | sim |
| B — Crontab por agenda | médio | alto | baixo → alto | baixa | não |
| C — Motor pronto embarcado | alto | alto | médio → alto | média | não |
| D — Redis + BullMQ | alto em escala | médio | médio | média | evolução de A |
| E — Agendador no aioson.com | alto no celular | alto | alto | média | só como relay |

## Recommendation

**Opção A.** Ela guarda a intuição do dono (o cron do Linux é o coração) e põe a
memória no banco, que é onde o Play já guarda tudo. D fica como evolução natural
quando o volume justificar, sem trocar o modelo de dados. E não vira agendador,
mas o aioson.com continua útil como relay para o celular enxergar o Play local
(Onda 6), que é o papel que ele já faz para a sincronização do desktop. B e C
ficam registradas como alternativas consideradas.
