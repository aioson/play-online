---
slug: vps-app-databases
created_at: 2026-12-01
kind: screen-sketch
---

# Esboço das telas — Bancos dos apps na VPS

> Esboço em texto, para o @refiner transformar em protótipo HTML (`prototype.html`, que é dele).
> Os textos são propostas em pt-BR; cada um ganha a versão en. Rotas em inglês.
> As telas reaproveitam a Bancada da `bancos-gerenciados` (árvore, abas de consulta, lacre de escrita)
> e os padrões `ReauthDialog` e `PasswordOnceDialog`
> (`apps/panel/components/features/workbench/ReauthDialog.tsx`, `ServerUsersPanel.tsx:345-384`).

## 1. Dados › Bancada — bancos dos apps (`/workbench`)

```
┌ Bancada ─────────────────────────────────────────────────────────────────────┐
│ BANCOS DOS APPS                         │  Teste CRUD · PostgreSQL 16         │
│ ▸ Teste CRUD          PostgreSQL 16  2 MB│  Banco teste_crud · 2,1 MB · no ar │
│     ▸ public                            │  [Consultar] [Cópias] [Credencial]  │
│        ▸ tasks     (37 linhas)          │ ┌ Consulta 1 ─────────────────────┐ │
│        ▸ _prisma_migrations             │ │ SELECT * FROM tasks LIMIT 50     │ │
│ ▸ Loja Sabor          MySQL 8.4    40 MB│ └──────────────────────────────────┘ │
│                                         │  Somente leitura · [Liberar escrita] │
│ ── Não aparecem aqui ──                 │  ┌ id │ título        │ feito ┐       │
│ O banco da plataforma (painel e Auth)   │  │ 1  │ Comprar pão   │ sim   │       │
│ não tem acesso para o dono. [Por quê?]  │  └────┴───────────────┴───────┘       │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Grupo novo: "Bancos dos apps".** Cada linha mostra o app dono, o motor com a versão e o tamanho.
  Os grupos antigos (servidor do Play, servidores instalados, conexão externa) só aparecem onde existem.
- **Estados:**
  - **Vazio:** "Nenhum app com banco ainda. Quando você publicar um app que usa banco, ele aparece aqui."
  - **Banco parado:** "O banco de Teste CRUD está parado." com o botão [Ver em Serviços].
  - **Primeira abertura:** "Preparando o acesso da Bancada a este banco…". É quando o Play cria o
    usuário próprio do banco.
  - **Falha:** a mensagem diz a causa em palavras simples e oferece [Tentar de novo].
- **"Por quê?"** abre uma frase: "Esse banco guarda os dados do próprio painel e do Auth. Mexer
  nele pode tirar o painel do ar, por isso ele não tem acesso por aqui."

## 2. Mostrar a credencial do app (modal)

```
┌ Credencial do app Teste CRUD ────────────────────────────┐
│ É o usuário e a senha que o próprio app usa.             │
│ Quem tem isso pode ler e apagar os dados do app.         │
│                                                          │
│ Para continuar, digite o código do seu app autenticador. │
│ [ ______ ]                                               │
│                              [Cancelar] [Mostrar]        │
└──────────────────────────────────────────────────────────┘
        ↓ depois de confirmar (uma vez só)
┌ Credencial do app Teste CRUD ────────────────────────────┐
│ Usuário  teste_crud                         [Copiar]     │
│ Senha    ••••••••••••••••  [Revelar]        [Copiar]     │
│ Banco    teste_crud                                      │
│ Este banco não aceita conexões da internet. Para usar    │
│ num programa como o DBeaver, use o Play no computador.   │
│                                           [Fechar]       │
└──────────────────────────────────────────────────────────┘
```

- O modal não mostra endereço de conexão (IP do contêiner), porque de fora ele não funciona. Só o
  Play Desktop entrega um endereço que funciona.
- Fechar o modal apaga a senha da tela. A auditoria registra quem pediu, sem o valor.

## 3. Cópias do banco (aba na visão do banco)

```
┌ Cópias de Teste CRUD ─────────────────────────────── [Fazer cópia agora] ┐
│ Espaço livre na VPS: 18 GB · cópias guardadas por 7 dias                 │
│                                                                          │
│ 01/12 14:02  feita por você          2,1 MB  [Baixar] [Restaurar]        │
│ 30/11 09:15  antes de restaurar      1,9 MB  [Baixar] [Restaurar]        │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Restaurar** só aparece para o dono (F7); o co-administrador vê e baixa. Abre um modal com quatro avisos:
  - "Os dados atuais de Teste CRUD serão trocados pelos de 30/11 09:15."
  - "Antes, o Play faz uma cópia do que existe agora."
  - "O app fica fora do ar durante a restauração."
  - O dono digita o nome do banco e confirma com o código (2FA) ou a senha.
- **Andamento:** "Copiando o banco atual" → "Parando o app" → "Restaurando" → "Ligando o app" →
  "Pronto: Teste CRUD voltou para 30/11 09:15. A cópia anterior é 'antes de restaurar, 01/12 14:30'."
- **Estados:**
  - **Sem cópias:** "Nenhuma cópia ainda."
  - **Disco cheio:** "Não há espaço para a cópia (precisa de ~2 MB, há 0 MB livres)."
  - **Outra operação em curso:** "Já há uma cópia ou atualização em andamento. Tente de novo quando
    terminar."

## 3b. Cópias de apps removidos (F6)

```
┌ Cópias de apps removidos ────────────────────────────────────────────────┐
│ Ficam guardadas até você apagar. Ocupam 1,9 MB.                          │
│ Loja Antiga   removido em 30/11 09:15   1,9 MB   [Baixar] [Apagar]       │
└──────────────────────────────────────────────────────────────────────────┘
```

- Fica na Bancada, abaixo dos bancos dos apps, só quando existe alguma cópia assim.
- Sem "Restaurar": o app não existe mais. "Apagar" pede confirmação com o nome do app.
- Vazio: a seção não aparece.

## 4. Serviços no motor Docker (`/services`)

```
┌ Serviços ────────────────────────────────────────────────────────────────┐
│ Esta VPS roda tudo em contêineres. Memória em uso: 640 MB de 1 GB + swap  │
│                                                                          │
│ PLATAFORMA — mantém o painel no ar; não é dos seus apps                  │
│  Proxy (Caddy)         no ar     38 MB   portas 80 e 443                 │
│  Painel                no ar    120 MB   só pelo Play ou pelo domínio     │
│  Core                  no ar     95 MB   só por dentro da VPS            │
│  Auth                  parado     —      [Ligar] · sem domínio ainda     │
│  Banco da plataforma   no ar    110 MB   guarda o painel e o Auth [?]    │
│                                                                          │
│ APPS                                                                     │
│  Teste CRUD   app      no ar     70 MB                                   │
│               banco    no ar     45 MB   PostgreSQL 16 · [Abrir na Bancada]│
│               Redis    —                 não usa                          │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Some da tela Docker:** "Servidores de banco" (`apt` + `systemd`) e a frase "rode o install.sh de
  novo". A visão antiga continua na instância hospedada e na imagem de release.
- **"Parado" do Auth:** mostra o motivo em palavras simples e o que fazer. Hoje a tela diz "Parado /
  sem domínio" sem dizer por quê.
- **Memória:** lida sob demanda ao abrir a página, por `docker stats --no-stream`. Nada fica medindo
  em segundo plano.

## 5. Referência para o `aioson-play`: "Bancos e dados" da VPS

```
┌ Bancos e dados ──────────────────────────────────────────────────────────┐
│ Teste CRUD · PostgreSQL 16 · 2 MB                                        │
│     [Abrir no Bancos]  [Usar em outro programa]  [Baixar cópia]          │
│ Teste CRUD · pasta de uploads · fica guardada nas atualizações           │
└──────────────────────────────────────────────────────────────────────────┘
          ↓ "Usar em outro programa"
┌ Usar Teste CRUD em outro programa ───────────────────────────────────────┐
│ Endereço  127.0.0.1     Porta  54213        [Copiar]                      │
│ Usuário   aioson_wb_…                       [Copiar]                      │
│ Senha     ••••••••  [Revelar]               [Copiar]                      │
│ Banco     teste_crud                                                     │
│ Vale enquanto o Play estiver aberto. Se fechar o Play, o DBeaver         │
│ perde a conexão; abra de novo por aqui.                                  │
└──────────────────────────────────────────────────────────────────────────┘
```

- **"Abrir no Bancos"** leva ao gerenciador de bancos do Play já conectado. Não salva perfil, porque a
  porta muda a cada sessão.
- **Mensagens dos códigos do contrato:**
  - `database_stopped`: "O banco está parado na VPS."
  - Endereço mudou: o Play pede acesso de novo e mostra "O banco reiniciou; reconectando…" (texto da
    tela, não código do contrato, F12).
- Esta tela é da feature futura no `aioson-play`. Aqui serve só para o contrato nascer com o que ela
  precisa.
