---
title: "vps-sync não rebuilda o core: o tsbuildinfo antigo faz o tsc não emitir nada"
scope: [dev-vps, vps-sync, core, build, smoke]
paths:
  - docker/dev-vps/sync.sh
  - apps/core/tsconfig.tsbuildinfo
discovered_at: 2026-09-03
discovered_in: project-deploy-channel (smoke da onda de integração)
status: contornado à mão; correção de `sync.sh` não feita
---

# `vps-sync` diz "pronto" e o VPS continua rodando o build velho

## O sintoma

```
docker compose exec vps vps-sync core
...
> @aioson-play-online/core@0.0.0 build
> tsc
[sync] reiniciando: aioson-play-online
[sync] pronto
```

Nenhum erro. E a API interna responde:

```json
{"error":{"message":"No procedure found on path \"deploy.channelEnable\""}}
```

O procedimento existe no source dentro do VPS. Ele não existe no `dist/`.

## A causa

`sync.sh` leva o source e roda `tsc`, mas **não apaga
`apps/core/tsconfig.tsbuildinfo`**. O rsync preserva o mtime do host, e o
`.tsbuildinfo` que já estava no VPS descreve um estado que o tsc considera
atual. Resultado: `tsc` sai com código 0, sem emitir nada, e o `sync.sh` não
tem como saber.

Foi possível confirmar pelo carimbo:

```
src/api/routers/deploy.ts   Sep 3 08:21   (novo, com channelEnable)
dist/api/routers/deploy.js  Sep 2 20:08   (véspera, sem)
```

## O contorno

```sh
docker compose exec -T vps sh -c '
  cd /opt/aioson/play-online-src/apps/core &&
  rm -f tsconfig.tsbuildinfo && rm -rf dist && npx tsc &&
  chown -R aioson:aioson dist'
docker compose exec -T vps systemctl restart aioson-play-online
```

O `chown` importa: rodando o build por `docker exec` sem usuário, o `dist` sai
como `root` e o serviço roda como `aioson`.

## Como não cair de novo

Depois de qualquer `vps-sync`, conferir que o build chegou antes de concluir
que o comportamento está errado:

```sh
docker compose exec -T vps grep -c "<símbolo novo>" \
  /opt/aioson/play-online-src/apps/core/dist/api/routers/<arquivo>.js
```

Zero significa que o sync não construiu — não que o código esteja errado.

## A correção de origem

`docker/dev-vps/sync.sh` deveria apagar o `*.tsbuildinfo` do alvo antes de
buildar, e o build deveria rodar como `aioson`. São duas linhas, e não foram
feitas nesta sessão porque o arquivo está fora do escopo desta feature.

Relacionado: [[execucao-orquestrada-timeout-de-unidade]]
