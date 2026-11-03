---
slug: app-teste-com-banco
status: paused
lane: simple-plan
owner: dev
created_at: 2026-09-11
updated_at: 2026-09-11
classification: MICRO
risk: low
source: direct-user-request
paused_reason: lacuna de produto no assistente do Catálogo — encaminhada ao @product
---

# Simple Plan — App de teste com banco na bancada

## Scope

Publicar no marketplace simulado um app mínimo com Prisma/MySQL e uma migration,
para provar na bancada o ciclo "criar banco → Reinstalar versão atual →
`prisma migrate deploy` → dado persiste".

**Pausado antes de qualquer código.** O ciclo pedido esbarra numa lacuna do
próprio Play Online (abaixo), e o dono decidiu levá-la ao `@product` antes de
construir o teste. O app de teste volta depois, para verificar a correção.

## Pedido do dono (2026-09-11)

> "Tem que pensar que tanto ele quanto todos os outros que virão irão estar
> listados aqui [Catálogo] … em catálogo no play online deverá ter um wizard de
> instalação completo"

Ou seja: a questão não é o Flow Deck. Todo app do Catálogo precisa de um
assistente de instalação que deixe o app funcionando — inclusive com banco.

## A lacuna (evidência no código)

1. **O banco do app só nasce depois do app.** `databases.createForApp`
   (`apps/core/src/api/routers/databases.ts:69-134`) exige o app instalado e
   devolve a connection string uma vez, para o dono colar como `DATABASE_URL`.
2. **Um app com Prisma não instala sem banco.** A instalação pelo Catálogo roda
   `npx prisma migrate deploy` com as variáveis do assistente sempre que o
   pacote traz `prisma/schema.prisma`, e antes de gravar o `.env`
   (`apps/core/src/lifecycle/install.ts:280-292`). Sem `DATABASE_URL`, o passo
   falha e a instalação inteira é desfeita.
3. **O provisionador existe e está desligado.** `DbProvisioner`
   (`apps/core/src/install-wizard/db-provisioner.ts`) cria banco e usuário, é
   exportado em `install-wizard/index.ts:48-53` e testado
   (`apps/core/tests/install-wizard/db-provisioner.test.ts`), mas nenhum
   pipeline o chama.
4. **Os canais divergem.** O Repositório cria `app_<slug>` no banco do próprio
   Play antes do `npm install` (`apps/panel/lib/install-actions.ts:124`,
   `createAppDatabase` em 347-366). O Catálogo não cria nada. O
   `createForApp` cria um container à parte.
5. **Depois que o banco existe, o migrate tem caminho.** Atualizar e "Reinstalar
   versão atual" releem o `.env` atual e rodam o migrate
   (`apps/core/src/api/routers/apps.ts:647-649`,
   `apps/core/src/lifecycle/update.ts:201-213`).

Consequência: "instalar → criar banco → reinstalar" é impossível hoje para
qualquer app do Catálogo que traga `prisma/schema.prisma`.

## Decisões em aberto para o @product

- Quem cria o banco de um app do Catálogo, e quando: o assistente antes do
  migrate (ligando o `DbProvisioner` ou o banco gerenciado), ou a instalação
  pula o migrate sem `DATABASE_URL` e ele roda quando o banco for ligado.
- Como um app declara que precisa de banco (manifest ou `.env.example`), para o
  assistente saber o que preparar.
- Se os três caminhos de banco (Repositório, Catálogo, `createForApp`) devem
  convergir num só.
- Se o card do banco na página do app deve oferecer "aplicar migrations" em vez
  de depender do Atualizar.

## Achados de bancada (não são produto)

- O Flow Deck do simulado é `vps_partial`, sem backend: `/api/*` responde 501
  (`docker/dev-vps/marketplace/apps/flow-deck/server.mjs:117-124`). O erro depois
  do login vem daí, não do banco.
- O Flow Deck real (`C:\dev\playapps\flow-deck`) não está pronto para VPS: o
  `vite preview` não repassa `/api`, o CSP só libera `'self'` e `localhost`, o
  manifest é o do desktop, e `@aioson/auth-sdk` aponta para `file:C:/…`. É
  trabalho daquele repositório.
- Na bancada, o `127.0.0.1:<porta>` do `createForApp` não chega ao banco a
  partir do `aioson-vps`: o banco é container irmão no host do Docker. O nome do
  container na porta interna chega (`aioson-db-flow-deck-db:3306`, testado com
  `mysqladmin`). Num VPS de verdade o loopback está certo.

## Context selected

- `aioson context:select . --agent=dev --mode=planning` (bancada, Prisma, migrate):
  `rules/source-code-language-convention.md`, `rules/output-brevity.md`,
  `project.context.md`, `dev-state.md`; referências usadas:
  `docs/integrations/app-database-choice.md`, `docs/integrations/play-online-vps-catalog.md`.
- Padrão a seguir: `simple-plans/simulacao-vps-flow-deck.md` e os pacotes de
  `docker/dev-vps/marketplace/apps/` (manifest 2.0, `server.mjs` em `node:http`,
  `.env.example` que vira formulário no assistente).

## Implementation intelligence

- Framework leverage: o pipeline do core já roda `npm ci`, `npm run build` e
  `prisma migrate deploy`; o app de teste não precisa de passo próprio.
- Estrutura e fronteira de dados: tudo em `docker/dev-vps/marketplace/apps/<slug>/`;
  o banco é do app (gerenciado pelo painel), nunca o do Play.
- Reuso: `prisma` 6.x fixado como dependência (o `npx` do pipeline usa o local).

## Useful options considered

- Include now: nada — pausado antes do código.
- Defer: o app de teste (`db-probe`), até o @product decidir o fluxo do banco;
  ele passa a ser a verificação da correção.
- Escalate: a lacuna do assistente do Catálogo → `@product`.

## Out of scope

- Qualquer mudança em `apps/` (core ou painel) — é o que o @product vai decidir.
- Tornar o Flow Deck real apto a VPS (repositório `playapps/flow-deck`).

## Expected files (quando retomar)

| Path | Tipo |
|---|---|
| `docker/dev-vps/marketplace/apps/db-probe/server.mjs` | behavior |
| `docker/dev-vps/marketplace/apps/db-probe/prisma/schema.prisma` | behavior |
| `docker/dev-vps/marketplace/apps/db-probe/prisma/migrations/<ts>_init/migration.sql` | behavior |
| `docker/dev-vps/marketplace/apps/db-probe/prisma/migrations/migration_lock.toml` | support |
| `docker/dev-vps/marketplace/apps/db-probe/manifest.json` | support |
| `docker/dev-vps/marketplace/apps/db-probe/package.json` | support |
| `docker/dev-vps/marketplace/apps/db-probe/package-lock.json` | support |
| `docker/dev-vps/marketplace/apps/db-probe/.env.example` | support |

## Verification (quando retomar)

- Instalar o `db-probe` pelo Catálogo no fluxo que o @product definir e ver o
  passo `prisma_migrate` no log da instalação.
- Gravar e ler um registro pela rota do app; reiniciar o app e ler de novo.
- Reinstalar versão atual: o migrate roda sem erro e o dado continua lá.

## Session state

Next step: `@product` decide o fluxo de banco do assistente do Catálogo; depois,
retomar este plano para construir o `db-probe` como verificação.

Encaminhado em 2026-09-11: a lacuna virou a feature `banco-do-app`
(`.aioson/context/prd-banco-do-app.md`). O `db-probe` passa a ser o app de teste
da verificação dessa feature (smokes de AC-bda-03, 07, 10, 11, 13 e 14) e é
planejado pelo `@planner` dentro dela, não mais por este Simple Plan.

## Notes

- Desvio do lane: `aioson dev:state:write` não foi executado. O `dev-state.md`
  guarda um checkpoint só, e hoje é o do `gateway-ia-central` aguardando o QA;
  o próximo dono deste assunto é o @product, não o @dev.
- O Flow Deck instalado no VPS não foi tocado.
