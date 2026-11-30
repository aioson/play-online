---
feature_slug: loja-e-operacao-no-vps
schema_version: "1.2"
created_by: dossier-init
created_at: 2026-11-03T23:24:26.718Z
status: active
classification: MEDIUM
last_updated_by: dossier-init
last_updated_at: 2026-11-03T23:24:26.718Z
---
## Why


**JTBD do dono do negócio ou agência:**

> Quando publico um app pelo Play desktop, quero que ele apareça no Online do meu cliente e instale com o banco e o Redis de que precisa, sem ninguém entender de Docker ou proxy, para que entregar um app no VPS seja tão simples quanto publicá-lo na loja.

**JTBD do cliente final que opera o painel:**

> Quando um app meu falha ou preciso atualizá-lo, quero saber disso sem abrir o painel por acaso e ter certeza de que meus dados continuam lá, para não depender de SSH nem de chamar o desenvolvedor.

**O que não funciona hoje, com medição de 03/11/2026:**

1. **A loja quase não chega ao Online pelo manifest.** Dos 35 apps em `C:\dev\playapps`, 34 não declaram `manifest_schema_version` e só `aioson-crm` declara `targets: ["vps"]`. `canInstallOnVps` recusa os demais (`packages/shared/src/manifest/validator.ts:108`). A busca no código do desktop não encontra `manifest_schema_version`, `vps_partial` nem `requires_auth_embedded`. A contagem é da pasta local, não da loja publicada.
2. **A rota nova de publicação fecha mais a porta.** Desde 01/11/2026 o desktop publica pelo "pacote protegido" (`aioson-play` `25340b07`), que substituiu o ZIP. No `aioson-com`, `lib/store-runtime` não usa `vpsEligible`, campo que o Catálogo VPS exige (`lib/subscriber-catalog/vps-catalog.ts:45`). O Play Online não tem nenhuma menção a esse formato em `apps` nem em `packages`.
3. **Atualizar pode apagar dados do app.** A atualização move a pasta do app para um backup, instala do zero e descarta o backup se der certo (`apps/core/src/lifecycle/update.ts:20-23`); o `.env` é o que volta. Não existe forma de declarar uma pasta persistente. 12 dos 35 apps têm uma pasta `data/`, e 5 dos 11 com Prisma usam SQLite. Se esses arquivos ficam na pasta do app em produção é hipótese a testar (Pergunta 7).
4. **O backup depende de alguém lembrar.** Existe dump manual e cópia de segurança antes de remover, ambos locais e por 7 dias (`apps/core/src/dumps/dump-service.ts`). Não há agendamento, destino externo nem restauração pelo painel.
5. **Falha só aparece para quem abre o painel.** A busca por Slack, Discord, Telegram e SMTP não encontra canal de aviso no core nem no painel. A verificação de saúde roda só na instalação, na atualização e no deploy, segundo a auditoria de código de 03/11/2026.
6. **O canal Repositório não acompanha o push.** Não há deploy no push nem rollback manual, e o rollback automático só age em falha.

**Solução de contorno atual:** editar o `manifest.json` à mão e republicar, entrar por SSH para copiar dados, e descobrir falhas abrindo o painel.

**O que só este produto pode resolver.** O Dokploy não tem loja com direito por app, não infere o banco a partir do app e não conhece o Play desktop. A dor acima está na ponte entre esses três repositórios, e por isso uma lista de recursos de PaaS não a resolve.

## What


**Princípio.** O app declara o que precisa, e o Play resolve o resto. Quem instala não escolhe motor, porta nem proxy. Essa regra já vale para banco e Redis em `bancos-gerenciados`, e este briefing a estende à publicação e à operação.

**Direção recomendada: opção C de `solution-options.md`, em três etapas.** Nenhuma opção está aprovada aqui; `@product` decide.

1. **A porta e os dados.** Todo app publicado na loja vai para o Online por padrão, depois de uma verificação automática de compatibilidade e com opção de desligar. A atualização preserva os dados do app.
2. **Rede de segurança.** Backup agendado com destino externo e restauração pelo painel, avisos fora do painel e verificação contínua de saúde.
3. **Ritmo de entrega.** Deploy no push e rollback manual no canal Repositório.

**Formas alternativas mantidas à vista:** A, só a porta da loja; B, só operação; D, usar o Dokploy como motor por baixo. A comparação está em `solution-options.md`, e as possibilidades mais fortes estão em `expansion-scout.md`:

- um relatório de compatibilidade que o desktop mostra antes de publicar;
- uma convenção de pasta persistente;
- uma simulação de restauração para provar que o backup funciona;
- um único evento de falha que alimenta tanto o aviso quanto o histórico.

**Promessas da superfície que seguem para o PRD:** toda recusa de instalação diz qual requisito falhou e quem resolve; o painel continua utilizável em pt-BR e en; nenhum aviso ou relatório carrega segredo.

## Code Map

```yaml
files: []
modules: []
patterns: []
```

## Rules & Design-Docs aplicáveis

_(vazio — populado a partir da Phase 2)_

## Agent Trail

_(vazio — populado a partir da Phase 2)_

<!-- sha256:96f6d3d094f3b0bed3e2df6af0bafcce63f53f09232788c5b3896f6d6a1d22a3 -->
**2026-11-03T23:24:26.722Z** | @briefing | _Agent Trail_

Briefing created: 7 themes, 10 risks, 18 open questions; loja por padrao aceita pelo dono; aprovacao pendente

## Revision Requests

_(vazio — populado a partir da Phase 2)_
