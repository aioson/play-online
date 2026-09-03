---
title: "Painel sem CSS nenhum: o bundle standalone do Next não leva `.next/static` nem `public`"
scope: [dev-vps, vps-sync, panel, portal, next, standalone, deploy]
paths:
  - docker/dev-vps/sync.sh
  - scripts/install.sh
discovered_at: 2026-09-03
discovered_in: project-deploy-channel (ciclo de correção pós-QA)
status: corrigido em `docker/dev-vps/sync.sh`; a imagem do dev-vps precisa ser reconstruída para o `vps-sync` embutido pegar
---

# O painel abre sem uma linha de CSS depois de um `vps-sync panel`

## O sintoma

O painel responde 200 e o HTML está inteiro — mas renderiza como documento sem
folha de estilo: fundo do navegador, links azuis sublinhados, `<ul>` com
marcadores. Parece tema quebrado ou Tailwind mal configurado. Não é.

```
GET /apps                                     → 200
GET /_next/static/css/27d0e5b7e3a39782.css    → 404
```

O arquivo existe no build:

```
/opt/aioson/play-online-src/apps/panel/.next/static/css/27d0e5b7e3a39782.css   34553 bytes
```

E não existe onde o servidor procura:

```
.next/standalone/apps/panel/.next/static/   → só 'chunks'
.next/standalone/apps/panel/public/         → ausente
```

## A causa

`output: 'standalone'` do Next produz um `server.js` que serve **apenas o que
está ao lado dele**. `.next/static` e `public/` ficam deliberadamente fora do
bundle, e a documentação do Next diz que copiá-los é responsabilidade de quem
faz o deploy.

`scripts/install.sh` — o caminho que o cliente recebe — **faz isso certo**, em
`copy_next_standalone_assets`, com comentário explicando a armadilha.
`docker/dev-vps/sync.sh` não fazia. Então:

- `vps-provision` (instalação completa) → painel estilizado
- `vps-sync panel` (iteração rápida) → painel sem CSS até a próxima provisão

Ou seja: **o atalho de desenvolvimento degradava o ambiente de um jeito que
parece bug da aplicação.** Mesma família do `tsbuildinfo`: o script diz
`[sync] pronto` e deixa o VPS num estado que ninguém pediu.

## A correção

`copy_standalone_assets()` em `docker/dev-vps/sync.sh`, chamada nos alvos
`panel`, `portal` e `all`, copiando `.next/static` e `public/` para dentro do
standalone e devolvendo o dono para `aioson`. É o mesmo que o `install.sh` já
fazia — o atalho só não tinha sido alinhado com ele.

**Atenção:** `vps-sync` é uma cópia embutida em `/usr/local/bin/vps-sync` dentro
da imagem, não um link para o repo montado. Enquanto a imagem não for
reconstruída, rode o script corrigido direto do mount:

```sh
docker compose exec -T vps bash /mnt/repo/docker/dev-vps/sync.sh panel
```

## Como confirmar em 10 segundos

```sh
curl -sk -o /dev/null -w "%{http_code}\n" \
  https://play.127-0-0-1.sslip.io/_next/static/css/<hash>.css
```

404 significa que os assets não foram copiados — não que o CSS não foi gerado.

Relacionado: [[vps-sync-nao-invalida-tsbuildinfo]]
