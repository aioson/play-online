# Scope Expansion - play-desktop-vps-bridge

## Inputs and decision boundary

- **Approved outcome, sources, prototype, and exclusions:** briefing `play-desktop-vps-bridge`, aprovado em 29/11/2026 (`approved_sha256` 40a9eba7…), com o round 1 aplicado e `binding`. Fontes: SRC-001 (pedido em `plans/`) e SRC-002 (contrato do Play desktop). Protótipo: `not_applicable` (F21). As exclusões estão em Out of scope do PRD.
- **Prior expansion evidence:** `.aioson/briefings/play-desktop-vps-bridge/expansion-scout.md`, corrigido depois do round 1.
- **Existing authorization / bounded delegated judgment:** as decisões D1 a D4 e F3 a F21 do dono. O dono delegou ao `@product` o modo hospedagem (já resolvido na F18) e a forma de `needs` (Pergunta 2). A forma do motor é escolha técnica do `@planner`.

## Product Options

| Option / changed user moment | Value and evidence or hypothesis | Cost / downside | Bucket | Disposition / authorization | Cheap validation |
|---|---|---|---|---|---|
| A lista "o que o app precisa" com a origem de cada item | A pessoa entende por que um banco ou uma variável aparece. A detecção já lê Prisma e `.env.example` | Muda a forma de `needs` no contrato | Recommended MVP | Incluída: AC-pdvb-30 e "Mudanças no contrato", item 2. Era delegação do `@product` (Pergunta 2) | Projeto de exemplo com Prisma PostgreSQL e Redis vinculado devolve dois itens com a origem |
| A conferência recebe os arquivos do projeto | Sem isso, a primeira publicação não tem como saber o que o app precisa. É lacuna de correção achada no PRD | Mais um item de contrato | Core | Incluída: item 14 e AC-pdvb-30 | Primeira publicação de um projeto novo devolve `needs` não vazio |
| A origem do app no painel | O app "Do Play" deixa de parecer quebrado quando o painel não oferece publicar versão | Mudança pequena em telas existentes | Core | Incluída: CAP-pdvb-panel-channel-view, AC-pdvb-34 | Teste do painel na tela real |
| Reconciliação do estado dos contêineres | Um contêiner morto por falta de memória não fica "running" | Lógica nova no core | Optional V1 | Coberta em parte pelo AC-pdvb-22 (estado real nas ações); a reconciliação periódica fica com o `@planner` | Matar um contêiner por fora e ler `GET /apps` |
| Disco em dias, a partir do `change_7d_mb` | Aviso antes de o disco encher | A conta é do Play desktop; o aviso fora do painel é do `loja` | V2 / Later | Não entra: o Play Online só entrega o número (AC-pdvb-21) | — |
| Trocar a versão sem queda | Uma publicação que falha não derruba o site | Memória dobrada por alguns segundos | Deferred | Adiada pelo dono até a medição (F19) | Medição da Pergunta 8 |
| Reforço do Pro no código de entrega | Um Play desktop modificado não pula a conferência do plano | Mudança no aioson.com, fora deste repositório | Cut | Oferecida ao dono no refinamento e não pedida. A instalação manual gratuita continua, pela AGPL | — |

## Recommended Product Shape

- **Selected shape and why it beats the baseline:** o contrato do Play desktop inteiro, com 14 mudanças, sobre um motor Docker único para os três canais. O baseline (motor PM2 com uma API nova) foi descartado pelo dono na D2 e manteria dois motores.
- **Approved inclusions and PRD destinations:** as 18 CAPs do PRD. As três inclusões vindas desta exploração são a forma de `needs`, a conferência com os arquivos do projeto e a origem do app no painel.
- **Deferred / cut alternatives and reasons:** troca sem queda (F19), disco em dias (é do Play desktop e do `loja`), reforço do Pro no aioson.com (não pedido).
- **Material decisions remaining:** nenhuma de produto. Ficam com o `@planner` a forma do motor e a medição.

## Operational Surface Map

| Object | Parent / owner | Lifecycle | Required actions or not applicable | Management entry or not applicable | Empty / error / permissions | PRD destination |
|---|---|---|---|---|---|---|
| Instalação | conta do aioson.com | instalando, falhou, incompleta, instalada, atualizando, voltou | instalar, retomar, reconectar, atualizar, desinstalar | Play desktop pela API; a desinstalação vira comando do motor Docker | outra conta, sistema fora da lista, servidor sujo, código inválido | CAP-pdvb-driven-install, CAP-pdvb-self-update, CAP-pdvb-reconnect |
| App | instalação; `project_key` no "Do Play" | iniciando, no ar, parado, caiu | publicar e versionar (só pelo Play no "Do Play"), iniciar, parar, reiniciar, registro, remover com cópia | Play desktop e painel; publicar versão no painel não se aplica a apps "Do Play" | nenhum app, falha de construção, falha de saúde | CAP-pdvb-do-play-channel, CAP-pdvb-tunnel-api, CAP-pdvb-app-removal, CAP-pdvb-panel-channel-view |
| Variáveis do app | app | definida, alterada, removida | criar, editar e remover no painel, com paridade entre criar e editar | editor de variáveis do painel (`apps/panel/app/(panel)/apps/[slug]/env/`) | variável faltando aparece na conferência | CAP-pdvb-do-play-channel |
| Dado | app | criado, em uso, copiado, removido | criar pela detecção, listar, copiar antes de remover; o backup agendado é do `loja` | `GET /data` e painel | detecção sem resposta, necessidade não atendida | CAP-pdvb-persistent-data, CAP-pdvb-tunnel-api |
| Domínio | app | sem endereço, aguardando DNS, com certificado | pôr, trocar e tirar | Play desktop e tela de domínios do painel | host inválido, IP errado, sem certificado | CAP-pdvb-domains |
| Endereços da plataforma | instalação | nenhum, painel aberto, Auth com endereço, portal com endereço | abrir e fechar o painel; pôr o endereço do Auth e do portal | Play desktop (painel) e painel (Auth, portal) | sem certificado | CAP-pdvb-domains, CAP-pdvb-panel-access |
| Credencial do Play | instalação | ativa, trocada | criar e trocar; listar e editar não se aplicam, por ser segredo de uma máquina | só pelo Play desktop | credencial inválida | CAP-pdvb-reconnect, CAP-pdvb-tunnel-api |
| Imagem | app ou instalação | construída, em uso, anterior, limpa | construir e limpar; a gestão manual não se aplica, porque a limpeza é automática | número de disco no `GET /status` | disco cheio | CAP-pdvb-app-image, CAP-pdvb-image-cleanup |

## Risks And Classification

- **Value uncertainty and validation:** a memória de uma VPS de entrada com tudo em contêiner e uma construção rodando ainda não foi medida. A medição vem na primeira fatia.
- **User effort, scope/prototype impact, and ongoing burden:** as mudanças visíveis caem em telas existentes do painel, e não há protótipo. O custo contínuo é manter o contrato versionado com outro repositório.
- **Classification impact of selected scope:** MEDIUM (o `classify` confirma), com 18 CAPs, 44 ACs e dois repositórios.
