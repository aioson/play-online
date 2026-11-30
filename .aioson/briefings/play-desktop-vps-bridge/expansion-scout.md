# Expansion Scout - O Play desktop governa a VPS, e o Play Online roda tudo em Docker

## Why Scout

- **Trigger:** superfície operacional rica. Há instalação, apps, publicações, dados, domínios e atualização, usados repetidamente por uma pessoa leiga, com a gestão dividida entre a tela "VPS" do Play desktop e o painel.
- **Prior expansion artifacts found:** nenhum para este slug. O `loja-e-operacao-no-vps/expansion-scout.md` cobre a porta da loja, backup e avisos, e fica do lado de lá da fronteira D3. Os candidatos dele sobre persistência e saúde foram considerados aqui sem duplicar.

## Possibility Map

| Candidate | User moment and mechanism | Before → after value | Evidence or hypothesis | Cost / downside | Bucket / disposition | Observable check |
|---|---|---|---|---|---|---|
| Versão anterior no ar até a nova passar | Publicar uma versão nova: o contêiner novo sobe ao lado, passa na conferência de saúde, o proxy troca, e o antigo sai | Antes, uma publicação que falha derruba o site. Depois, o site fica na versão anterior e a pessoa vê o motivo | Hipótese apoiada no `app_failed_to_start` do contrato e na troca de rota pela API de admin do Caddy | Dobra a memória do app por alguns segundos numa VPS pequena | Adiado até a medição da Pergunta 8 (round 1, F19) | Publicar uma versão que não sobe e conferir que o endereço continua respondendo a versão anterior |
| "O que o app precisa" com a origem de cada item | Antes de publicar, a lista diz "PostgreSQL, porque o Prisma pede" ou "Redis, porque está vinculado no Play" | Antes, a pessoa não sabe por que um banco apareceu. Depois, ela entende e corrige no projeto | Observado: o SRC-001 §6 pede a lista, e a detecção lê Prisma, `.env.example`, `app-config.yaml` e vínculos | Pequeno, mas muda a forma de `needs` no contrato (Pergunta 2), que também passa a avisar as variáveis que faltam (F17) | Recommended MVP | Um projeto com Prisma PostgreSQL e Redis vinculado devolve dois itens, cada um com a origem |
| Disco em dias, não em MB | O `GET /status` usa o `change_7d_mb` para dizer em quantos dias o disco enche | Antes, o disco enche sem aviso. Depois, o Play desktop mostra "o disco enche em 40 dias" | Observado: `change_7d_mb` já está no contrato, e a lição de operação é que o disco de servidores com Docker enche em meses (SRC-001 §1) | Conta simples no Play desktop; o aviso fora do painel é do `loja` | Optional V1 | Com 7 dias de dados, o número bate com o crescimento medido |
| Limpeza que nunca toca volumes | A limpeza automática remove imagens e caches antigos e preserva todo volume | Antes, há risco de `prune` apagar o SQLite. Depois, a limpeza é segura por regra provada em teste | Hipótese a construir: `apps/core/src/docker/image-prune.ts` é só uma interface de 4 linhas (round 1, F2); o risco é o 8 do briefing | Nenhum relevante | Core (parte da PROM-06) | Teste cria volume, roda a limpeza e confere o volume intacto |
| Cópia do banco do painel antes de atualizar | Atualizar o Play Online copia o banco do painel antes da migração, e a volta restaura | Antes, a volta à versão anterior encontra o banco já migrado. Depois, ela é real | Observado: PROM-18 promete a volta, e o Prisma só migra para a frente | Disco para a cópia | Core (condição da PROM-18) | Atualização forçada a falhar depois da migração volta com painel e dados intactos (Pergunta 16) |
| Reconciliação do estado | Ao subir, o core compara o que o banco diz com os contêineres existentes e corrige a diferença | Antes, um contêiner morto por falta de memória fica "running" no painel. Depois, o estado é verdadeiro | Hipótese: o `loja` registrou que a fila marca `running` sem conferir (`queue.ts:103-121`) | Lógica nova no core | Recommended MVP | Matar um contêiner por fora e ver `GET /apps` mostrar `crashed` ou `stopped` |
| Recomeçar uma instalação pela metade | O instalador guarda o próprio andamento fora do `status.json`, que o Play apaga a cada lançamento, grava uma marca de instalação incompleta e aplica os segredos de novo a cada tentativa | Antes, uma VPS com Docker e sem marca é recusada como suja. Depois, "Tentar de novo" funciona | Observado: Risco 9, a lista de permissão do SRC-002 §1 e o Play desktop apagando o `status.json` e regravando o `secrets.env` a cada tentativa | Muda a conferência dos dois lados (Tema 11, item 6) | Core (round 1, F14) | Falhar a instalação depois do passo `docker`, apagar o estado local do Play e conseguir retomar |

## Operational Surface Map

| Object | Parent / owner | Lifecycle states | Required actions | Management surface | Empty / error states | Bucket |
|---|---|---|---|---|---|---|
| Instalação | conta do aioson.com | instalando, falhou, instalada, atualizando, voltou à versão anterior | instalar, retomar, reconectar, atualizar, desinstalar no motor Docker (Tema 11, item 7) | tela "VPS" pelo túnel | `installed_for_another_account`, `health_failed`, `operation_busy` | Core |
| App | instalação, `project_key` | iniciando, no ar, parado, caiu | publicar, iniciar, parar, reiniciar, registro, remover com cópia, domínio. Editar o código não se aplica, porque vem do projeto no Play | Play desktop; painel para o avançado | nenhum app; `app_failed_to_start`; `app_not_found` | Core |
| Variáveis do app | app | definida, alterada | criar, editar, remover no painel; a publicação nunca apaga o que foi ajustado (round 1, F17) | painel pelo túnel, aberto pelo Play desktop | variável faltando aparece na conferência antes de publicar | Core |
| Dado | app | criado, em uso, copiado, removido | criar na publicação, listar, copiar antes de remover; backup agendado e restauração ficam no `loja` | `GET /data`; painel | detecção sem resposta; volume órfão | Core |
| Domínio | app | sem endereço, aguardando DNS, com certificado | pôr, trocar, tirar | Play desktop; painel | `certificate_missing`; DNS para outro IP | Core |
| Painel na internet | instalação | fechado, aberto | abrir com host, fechar | Play desktop | sem certificado para o host | Core |
| Credencial do Play | instalação | ativa, trocada | criar, trocar. Listar e editar não se aplicam, porque é segredo de uma máquina só | só pelo Play desktop | `credential_invalid` | Core |
| Imagem | app ou instalação | construída, em uso, antiga, limpa | construir, limpar. Gestão manual não se aplica, porque a limpeza é automática | uso do disco no `GET /status` | `disk_low` | Core |

## Missing Management Surfaces

Round 1 (28/11/2026) fechou as três lacunas apontadas aqui:

- **Desinstalar ou recomeçar o Play Online:** marca de instalação incompleta e desinstalação no motor Docker (F14, Tema 11, itens 6 e 7).
- **Variáveis próprias de um app "Do Play":** ficam no painel, com aviso antes de publicar (F17).
- **Seed depois da primeira publicação:** segue o contrato, só na primeira; "antes de entrar em produção" fica adiado (F16).

## Likely MVP Shape

- **Core:** o contrato do SRC-002 inteiro, mais as mudanças do Tema 11; motor da opção A para os três canais; limpeza que preserva volumes; tudo menos o proxy no loopback; cópia do banco do painel antes de atualizar; proteção do servidor; as três pendências de segurança fechadas.
- **Recommended MVP:** "o que o app precisa" com origem; reconciliação do estado.
- **Not enough evidence yet:** a memória mínima com Docker (Pergunta 8), que decide a forma de trocar a versão de um app no ar (F19). O modo hospedagem ficou fora desta feature (F18).

## Discussion Questions

- `[testable]` Quanto sobra de memória numa VPS de 2 GB com tudo em contêiner e uma construção de imagem rodando? (Pergunta 8; decide a F19)
- `[decision-required]` Qual é a forma de cada item de `needs`? (Pergunta 2)
- As perguntas 5, 11 e 13 deste scout foram respondidas no round 1 (F9, F17, F19).

## Do Not Pull Into MVP Yet

- Vários servidores por painel, Swarm e terminal web.
- Backup agendado com destino externo, restauração pelo painel e avisos fora do painel, que pertencem ao `loja-e-operacao-no-vps` (D3).
- Registro DNS pela API da Cloudflare e endereço provisório.
- arm64.
- Mudanças feitas no painel voltarem para o Play desktop.
- O modo hospedagem (F18).

## Recommendation

Proceed to product definition? **Yes, after approval.** O round 1 respondeu às Perguntas 1, 3, 4 e 11. O que sobra (Perguntas 2, 6 e 7 e as provas testáveis) fica com o `@product` e o `@planner`. A lista de mudanças no contrato do Tema 11 vai ao `vps-server-setup` antes de ele construir a publicação.
