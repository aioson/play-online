---
slug: vps-app-databases
created_at: 2026-12-01
recommended: B
---

# Solution options — Bancos dos apps na VPS

> Exploratório. Nenhuma opção está aprovada aqui; o @product escolhe.

O resultado está fixado pelo dono: três portas de entrada (painel, Play Desktop e programas de fora),
nenhuma porta pública e credencial limitada. O que varia é **como se chega ao banco** e **como a senha
chega ao Play Desktop**. A Bancada, as cópias e a página Serviços são iguais nas três opções; só o
"alcance" muda.

Objetos comuns às três opções:

| Objeto | Dono | Ações | Onde se gerencia | Vazio / erro |
|---|---|---|---|---|
| Banco do app (contêiner) | App (`app_databases.kind='container'`) | Listar, abrir, consultar, editar com lacre, ver tamanho e versão | Dados › Bancada; cartão do banco no app; Serviços › Apps | "Nenhum app com banco ainda"; contêiner parado → "O banco de {app} está parado" + "Ver em Serviços" |
| Usuário da Bancada | Banco do app | Criar na primeira abertura, trocar a senha, apagar junto com o app | Automático; "Trocar senha" na visão do banco | Falha ao criar → mensagem com causa e "Tentar de novo"; a Bancada não abre sem ele |
| Credencial do app | App (`DATABASE_URL` do `.env`) | Mostrar uma vez com 2FA/senha, copiar | Cartão do banco no app | Recusa da confirmação → nada é mostrado; o evento vai para a auditoria sem o valor |
| Acesso pelo túnel | Sessão do Play Desktop | Pedir, usar, encerrar (fechar o Play, remover o app, trocar a senha) | Play Desktop › VPS › Bancos e dados | `database_stopped`, `database_moved`, `operation_busy`, `credential_invalid` |
| Cópia | Banco do app | Fazer, listar, baixar (painel e túnel), restaurar, apagar após 7 dias | Visão do banco na Bancada; Play Desktop | `disk_low`, `memory_low`, falha do dump → nada é removido nem restaurado |

## Option A — Publicar cada banco em `127.0.0.1:<porta>` na VPS

- **Como funciona:**
  - Na publicação, ou na primeira abertura, o contêiner do banco é recriado com
    `-p 127.0.0.1:<porta>:5432|3306`. A porta vem do alocador de portas.
  - O resolvedor da Bancada já sabe usar porta publicada (`connection-resolver.ts:106-124`).
  - O Play Desktop encaminha `127.0.0.1:<local>` → `127.0.0.1:<porta>`.
- **Prós:**
  - A porta é estável entre reinícios.
  - É o caminho que a Bancada já conhece.
  - O DBeaver de quem tem SSH próprio também alcança.
- **Contras:**
  - Recriar o contêiner é uma parada curta do banco para os apps existentes.
  - Cada porta publicada deixa um `docker-proxy` residente, a menos que se desligue o
    `userland-proxy`. O `daemon.json` de hoje não desliga (`scripts/vps/install-docker-engine.sh:482`).
  - Fica uma porta escutando 24 h por banco, ainda que só no loopback.
  - Fere de leve "nada rodando sem necessidade".
- **Valor:** alto. **Risco:** baixo (segurança) e médio (memória). **Esforço:** médio.
  **Completude:** alta.

## Option B — Alcançar o contêiner pelo IP na rede do app (recomendada)

- **Como funciona:**
  - O core roda na rede do host (`install-docker-engine.sh:556`). A cada abertura ele consulta
    `docker inspect` e obtém o IP do contêiner em `aioson-app-<slug>`.
  - A Bancada conecta direto nesse IP, na porta 5432 ou 3306.
  - O Play Desktop recebe pela API o par `ip:porta` e abre `ssh -N -L 127.0.0.1:<local>:<ip>:<porta>`.
    O `sshd` roda no host, que alcança a rede de ponte.
- **Prós:**
  - Nada é publicado e nada fica rodando.
  - Nenhum contêiner é recriado.
  - Vale para os bancos que já existem.
- **Contras:**
  - O IP muda quando o contêiner reinicia: o Play precisa refazer o encaminhamento, e o DBeaver
    perde a conexão.
  - Depende de o host alcançar a rede de ponte com o firewall do instalador (pergunta 8).
  - O DBeaver só funciona enquanto o Play mantém o encaminhamento.
- **Valor:** alto. **Risco:** médio (viabilidade, até a prova). **Esforço:** baixo a médio.
  **Completude:** alta.

## Option C — Proxy de banco no core, sob demanda

- **Como funciona:**
  - Ao pedir acesso, o core abre um ouvinte TCP em `127.0.0.1:<porta>` que repassa para o IP do
    contêiner.
  - O ouvinte fecha depois de N minutos sem conexão, ou quando o Play encerra o acesso.
  - A Bancada não usa o proxy: conecta pelo IP, como na opção B.
- **Prós:**
  - A porta é estável durante o acesso, mesmo se o contêiner reiniciar (o proxy reconsulta o IP).
  - Dá para auditar cada conexão e dar prazo ao acesso.
- **Contras:**
  - É código novo de rede dentro do core.
  - É um ouvinte a mais enquanto o acesso dura.
  - Continua dependendo de o host alcançar o IP (igual à B).
  - O ganho sobre a B é só a porta estável.
- **Valor:** alto. **Risco:** médio. **Esforço:** médio. **Completude:** alta.

## Como a senha chega ao Play Desktop

| Forma | Como | Fere o contrato? | Recomendação |
|---|---|---|---|
| 1. Rota da API com exceção no §7 | `POST /databases/{key}/access` devolve endereço, usuário e senha do usuário da Bancada; sem registro, `Cache-Control: no-store`; o Play guarda só em memória | Sim: o §7 proíbe senha de banco em resposta da API (SRC-002 `:256-264`). Precisa de decisão do dono e de texto novo no §7 | **Recomendada.** É o caminho de menor atrito, e a resposta só trafega dentro do túnel SSH, com Bearer |
| 2. Sessão de terminal (§3) | O Play roda na VPS um comando do Play Online que imprime a credencial pela sessão SSH | Não muda o §7. Mas a sessão do Play é um PTY com shell de login (`src-tauri/src/remote/session.rs:176,192-204`), e a saída passa pelo vigia do PTY | Alternativa, se o dono não quiser abrir a exceção |
| 3. Sem senha no Play | "Abrir no Bancos" só por uma Bancada embutida, que é o painel pelo túnel; "Usar em outro programa" sai | Não | Descarta a promessa PROM-06 |

## Comparação

| Opção | Valor | Risco | Esforço | Completude | Recomendada |
|---|---|---|---|---|---|
| A — publicar em loopback | alto | baixo / médio (memória) | médio | alta | não |
| B — IP do contêiner | alto | médio até a prova | baixo a médio | alta | **sim** |
| C — proxy no core | alto | médio | médio | alta | não |

## Recommendation

**B + forma 1**, condicionada à prova da pergunta 8 (o host alcança o IP do contêiner):

- é a única opção que cumpre "nada rodando sem necessidade" sem recriar contêiner;
- a Bancada usa o mesmo caminho que o Play.

Se a prova falhar, a escolha passa para a **A**, com o `userland-proxy` desligado no `daemon.json`
para não pagar um processo por banco. Isso precisa de medição (pergunta 11). A **C** só vale se o
reinício de contêiner com acesso aberto incomodar na prática.
