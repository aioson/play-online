---
slug: vps-app-databases
created_at: 2026-12-01
kind: contract-delta
contract: play-online-vps-contract.md (schema 1)
---

# O que muda no contrato com o Play Desktop

> Decidido pelo dono na rodada 1 do @refiner (01/12/2026): opção B + forma 1 (F1, F2). Vale a recomendação de `solution-options.md`.
> O `schema` continua `1`. Todo item é aditivo para quem lê, **exceto a exceção no §7**, que muda
> uma regra e precisa de decisão explícita do dono (pergunta 3 do briefing).
> Referências de linha: original em `C:/dev/aioson-play/.aioson/docs/integrations/play-online-vps-contract.md`
> (commit `d6eda7d6`).

## 1. `GET /data` (§4, linha 206): campos opcionais

Cada item de banco ganha campos opcionais. Um Play antigo ignora campo que não conhece
(`src-tauri/src/vps/online_api.rs:114-115`, teste com `"extra":1` em `:465`).

| Campo | Tipo | Quando vem |
|---|---|---|
| `key` | string estável, ex. `app:teste-crud` | Bancos `postgresql` e `mysql` |
| `engine_version` | string, ex. `"16"` | Bancos em contêiner |
| `size_bytes` | número ou `null` | Quando a leitura do tamanho responde a tempo |
| `state` | `"running"` \| `"stopped"` | Bancos em contêiner (RULE-pdvb-21: o estado é o do contêiner) |
| `can_open` | booleano | `true` quando a VPS aceita pedir acesso a este banco |

## 2. Rotas novas (§4)

| Rota | O que faz | Resposta | `target_repo` |
|---|---|---|---|
| `POST /databases/{key}/access` | Prepara o usuário da Bancada daquele banco, se ainda não existe, e devolve como chegar nele por dentro da VPS | `{ host, port, database, user, password, engine, engine_version }`. `host`/`port` são o endereço interno que o `ssh -L` usa | este repo |
| `GET /databases/{key}/backups` | Lista as cópias daquele banco. As cópias de apps removidos precisam de outra lista (F6), porque a chave do app some com ele; proposta: `GET /backups?removed=true`, a fechar no PRD | `[{ id, created_at, reason, size_bytes }]` | este repo |
| `POST /databases/{key}/backups` | Faz uma cópia agora | Operação assíncrona, no formato das operações que já existem (`play-api/routes/operations.ts`) | este repo |
| `GET /backups/{id}/file` | Baixa uma cópia pelo túnel | Corpo em fluxo; sem registro do conteúdo | este repo |

Restaurar fica só no painel nesta primeira versão, por ser a ação de maior estrago. Se o dono quiser
restaurar pelo Play, é uma rota a mais na fatia 3.

## 3. Ciclo de vida do acesso (regra nova no §4)

- O acesso vale enquanto o Play mantiver o encaminhamento. A VPS não guarda prazo nem abre nada.
- A senha devolvida é a do **usuário da Bancada daquele banco**. Nunca é a do administrador nem a do
  banco da plataforma. Também nunca é a do app, **com um caso escrito (F3):** nos contêineres MySQL que
  já existem, o usuário da Bancada é o do próprio app, e para eles "Trocar senha" fica desligado. Os
  MySQL novos nascem com root guardado cifrado e usuário próprio da Bancada.
- O contrato declara o limite de acessos simultâneos por banco, ou que não há limite (F13).
- Cada pedido de acesso e cada download de cópia deixa uma linha na auditoria do painel (quem, quando,
  qual banco, por qual porta de entrada), sem nenhum segredo (F13).
- **"Trocar senha" na Bancada** invalida o acesso. O próximo uso do Play recebe `credential_rotated`
  e pede de novo.
- **Remover o app** apaga o usuário. O Play recebe `app_not_found`, que já existe.
- O endereço interno pode mudar quando o contêiner reinicia (opção B). O Play que perde a conexão pede
  acesso de novo. Se o endereço mudou, recebe outro.
- **Feature do `aioson-play`:** o encaminhamento de banco não deve fechar ao sair da tela da VPS. Hoje
  o túnel fecha ao sair da tela (`src/hooks/useVpsStatus.ts:72-76`). Para "valer enquanto o Play
  estiver aberto", o encaminhamento de banco precisa de um ciclo de vida próprio. A sugestão é um
  `ssh -N -L` por banco aberto, porque o túnel atual tem a lista fixa (`src-tauri/src/vps/tunnel.rs:182`).

## 4. Códigos de erro novos (§6)

| Código | Quando | Texto no Play (pt-BR) |
|---|---|---|
| `database_not_found` | `key` desconhecida | "Esse banco não existe mais na VPS." |
| `database_stopped` | Contêiner do banco parado | "O banco está parado na VPS." |
| `database_unreachable` | O host não alcança o banco | "A VPS não conseguiu chegar ao banco. Tente de novo." |
| `credential_rotated` | A senha da Bancada foi trocada | "A senha deste banco mudou. Abrindo de novo…" |
| `backup_not_found` | `id` de cópia desconhecido ou já apagado (7 dias) | "Essa cópia não existe mais." |

Não há código `database_moved` (F12): quando o endereço muda, o Play pede acesso de novo e recebe o
novo; "reconectando…" é só texto da tela. Os já existentes cobrem o resto: `operation_busy`, `disk_low`, `memory_low`, `app_not_found` e
`credential_invalid`.

## 5. §7 — o que nunca aparece em registro (mudança de regra)

- **Hoje** (linha 279): "senhas de banco e de Redis dos apps" nunca aparecem em registro, relato nem
  resposta da API.
- **Decidido (forma 1, F2):** manter a proibição para registro e relato, e abrir **uma** exceção. A
  resposta de `POST /databases/{key}/access` pode levar a senha do usuário da Bancada, com estas
  condições:
  - só pelo túnel, com Bearer;
  - `Cache-Control: no-store`;
  - nunca no registro do core, do proxy ou do Play;
  - no Play, só em memória, nunca no cofre nem em perfil salvo;
  - nunca a senha do administrador ou do banco da plataforma; nunca a do app, salvo nos MySQL que já
    existem (F3).
- **Sem a exceção (forma 2):** o Play lê a credencial pela sessão de terminal (§3), e a rota devolve
  tudo menos `password`.

## 6. Onde o contrato mora

- Copiar o original byte a byte para `.aioson/docs/integrations/play-online-vps-contract.md` neste
  repositório, versionado no git. Hoje só há cópias em `researchs/`, que o git ignora (`.gitignore:87`).
- Conferir o `sha256` dos dois lados no QA desta feature e no da feature do `aioson-play`.
- O texto novo entra no §8 ("Mudanças de 01/12"), seguindo o formato do §8 de 29/11.

## 7. `target_repo` por grupo de critério de aceite

| Grupo | `target_repo` |
|---|---|
| Catálogo, resolvedor, usuário da Bancada, cópias, restauração, Serviços, rotas da API, códigos de erro, contrato versionado | `C:\dev\aioson-play-online` |
| Botões em "Bancos e dados", encaminhamento `ssh -L` por banco, ciclo de vida, alvo de banco "VPS" no gerenciador, mensagens dos códigos | `C:\dev\aioson-play` (feature própria, depois do contrato aprovado) |
| Texto do contrato (§4, §6, §7, §8) | os dois, idêntico |
