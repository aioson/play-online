# Scope Expansion - Play vivo (PRD 1: Ondas 1 e 2)

## Inputs and decision boundary
- Approved outcome, sources, prototype, and exclusions: briefing `play-vivo` aprovado em 2026-10-01; rodada 1 com 12 decisões `binding`; protótipo aprovado (`prototype-manifest.md`, status approved); exclusões nas decisões F2, F3, F4, F7 e F10.
- Prior expansion evidence or none: `.aioson/briefings/play-vivo/expansion-scout.md` e `solution-options.md` (opção A recomendada).
- Existing authorization / bounded delegated judgment: F2 limita este PRD às Ondas 1 e 2; o dono escolheu em 2026-10-01 incluir os Plays hospedados; padrões do motor e o formato da declaração (D-eco-4) ficaram com o Product, para o Sheldon desafiar.

## Product Options
| Option / changed user moment | Value and evidence or hypothesis | Cost / downside | Bucket | Disposition / authorization | Cheap validation |
|---|---|---|---|---|---|
| Só a Onda 1 (motor + tarefas do sistema) | conserta dívida real (certificado não retenta sozinho) | nenhum app ganha agenda; valor visível pequeno | Core | rejeitada pela decisão F2 | — |
| Ondas 1 e 2 em VPS própria | atendimento e Business Kit drenam a fila numa VPS | Plays hospedados ficam sem agenda | Recommended MVP | superada pela decisão do dono de incluir hospedagem | — |
| Ondas 1 e 2 em VPS e hospedado | mesma imagem de release; só a origem da batida muda | mexe também em `apps/hosting` | Recommended MVP | selecionada (decisão do dono, 2026-10-01) | smoke no bench de hospedagem |
| Filas resolvidas só pela rota de cron do app (sem fila hospedada) | menor; o atendimento já tem fila própria | contraria a aba Filas do protótipo aprovado e PROM-05 | Cut List | rejeitada: o protótipo aprovado vincula a aba Filas | — |
| Backup agendado como tarefa do sistema | lacuna real da auditoria (R1-C-1) | restauração e retenção de backup ficariam faltando | V2 / Later | adiada: feature própria de backup | — |
| Execuções como nova tela inicial do painel | concentra a atenção do dono | troca a home do painel fora deste programa | V2 / Later | adiada: desvio registrado no PRD | teste com o dono depois da Onda 3 |

## Recommended Product Shape
- Selected shape and why it beats the baseline: um motor no core que serve às quatro origens de agenda, começando pelo sistema e pelo app; a batida externa garante a durabilidade; a mesma imagem roda na VPS e na hospedagem.
- Approved inclusions and PRD destinations: CAP-pv-heartbeat, CAP-pv-hosted-heartbeat, CAP-pv-run-engine, CAP-pv-system-tasks, CAP-pv-runs-screen, CAP-pv-attention, CAP-pv-manifest-declarations, CAP-pv-app-schedules, CAP-pv-app-queues, CAP-pv-app-workers, CAP-pv-app-limits.
- Deferred / cut alternatives and reasons: ver tabela acima e `## Out of scope` do PRD.
- Material decisions remaining, if any: nenhuma que bloqueie o PRD; cron versus timer do systemd e a interface local de publicação na fila ficam com o @planner.

## Operational Surface Map
| Object | Parent / owner | Lifecycle | Required actions or not applicable | Management entry or not applicable | Empty / error / permissions | PRD destination |
|---|---|---|---|---|---|---|
| Batida | instalação | batendo, atrasado, parado | testar, reparar | Marca-passo | parado com comando de reparo; dono só | CAP-pv-heartbeat |
| Execução | agenda ou tarefa | na fila, rodando, ok, falhou, retentando, pulada, perdida, cancelada, estourou o tempo | listar, filtrar, abrir, retentar, cancelar; editar e excluir não se aplicam (imutável) | Execuções | vazio, erro de leitura, sem resultado | CAP-pv-run-engine, CAP-pv-runs-screen |
| Tarefa do sistema | instalação | ativa, pausada | pausar, retomar, rodar agora; criar e excluir não se aplicam | Marca-passo | histórico vazio | CAP-pv-system-tasks |
| Agenda declarada | app (manifest) | ativa, pausada, pausada pelo limite, removida | rodar agora, pausar, retomar, ajustar; criar e excluir pelo manifest | aba Agendas | app sem agendas, rota com erro | CAP-pv-app-schedules |
| Fila declarada | app (manifest) | consumindo, pausada, worker fora | pausar, retomar, reprocessar, descartar, esvaziar | aba Filas | fila vazia, falhas definitivas | CAP-pv-app-queues |
| Worker declarado | app (manifest) | rodando, parado, parado por crash-loop | reiniciar, religar, parar, ver logs | aba Workers | nenhum worker, crash-loop | CAP-pv-app-workers |
| Limites | app | — | editar com validação | gaveta Limites | valor fora da faixa | CAP-pv-app-limits |
| Item de atenção | motor, worker, certificado | pendente, resolvido | resolver pela ação do item | bloco Precisa de você | nada pendente | CAP-pv-attention |

## Risks And Classification
- Value uncertainty and validation: alta confiança para agendas e workers (atendimento e Business Kit precisam); filas hospedadas pelo Play têm menos evidência de demanda além do protótipo aprovado.
- User effort, scope/prototype impact, and ongoing burden: 11 capacidades, 44 ACs, cinco fronteiras (persistência, contrato de serviço, processo, sistema de arquivos, cliente); manutenção de um motor próprio em vez de Redis ou motor pronto.
- Classification impact of selected scope: `classify --apply` = MEDIUM (piso de escopo).
