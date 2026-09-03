---
title: "Dependência opcional instanciada só nos testes: a capacidade inteira morre em produção e tudo fica verde"
scope: [core, composicao, di, testes, deploy, delivery]
paths:
  - apps/core/src/api/services.ts
  - apps/core/tests/api/services-composition.test.ts
  - apps/core/src/delivery/artifact-fetcher.ts
discovered_at: 2026-09-03
discovered_in: project-deploy-channel (QA-PDC-05)
status: corrigido, com teste de composição
---

# `ArtifactFetcher` existia, era testado, e nunca foi montado

## O sintoma

O canal Projetos aceitava entregas, montava o card, abria o gate, liberava o
botão — e recusava toda publicação:

```
POST /trpc/deploy.publishPending {"slug":"flow-deck"}
→ {"ok":false,
   "errorMessage":"artifact fetcher not configured: the Projects channel cannot publish",
   "failedStep":"artifact_fetch"}
```

Sempre, para qualquer entrega, com qualquer artefato.

## A causa

`DeployPipeline` recebe `artifacts?: ArtifactFetcherLike` — **opcional**. A
composição de produção passava só o `git`:

```ts
const deploy = new DeployPipeline({ prisma, pm2, audit, scripts, git: gitProvider });
```

`ArtifactFetcher` estava completo, com oito testes cobrindo download, checksum,
extração e rollback. E era instanciado em exatamente dois lugares no repositório:

```
apps/core/tests/lifecycle/deploy-artifact.test.ts:238
apps/core/tests/lifecycle/deploy-artifact.test.ts:453
```

Os dois são testes. Cada um injeta o próprio fetcher, que é justamente o que
esconde a ausência: **o teste de pipeline é o lugar onde a dependência que falta
é fornecida.** Por isso `tsc --noEmit` sai limpo (o campo é opcional), `next
build` conclui e as suítes passam inteiras sobre um caminho que o processo real
nunca percorre.

## A forma da regra

Uma dependência opcional é uma promessa de que a ausência é um modo válido de
operação. Quando a ausência na verdade desliga uma capacidade inteira, o campo
opcional é a armadilha: transforma um erro de compilação em um 500 silencioso de
produção.

Duas saídas, nesta ordem de preferência:

1. **Torne obrigatório** o que não é opcional de verdade.
2. Se tem de continuar opcional (por causa de testes ou de um modo degradado),
   **teste a composição**, não o consumidor:

```ts
// apps/core/tests/api/services-composition.test.ts
const deps = (buildServices({...}).deploy as any).deps;
expect(deps.artifacts).toBeDefined();
```

`buildServices` só constrói — não consulta o banco nem sobe scheduler enquanto
`caddyAdmin` for omitido — então a composição se afirma sem infraestrutura.
Removendo a linha `artifacts:` da composição, esse teste falha; nenhum dos oito
testes de artefato falha.

## Onde mais isso pode estar

Vale varrer o resto da composição pelo mesmo padrão:

```sh
grep -rn "new [A-Z][A-Za-z]*(" --include=*.ts apps/core/src | grep -v tests
```

Compare com o que aparece só em `tests/`. Uma classe de produção que nenhum
arquivo de `src/` instancia é a assinatura deste defeito.
