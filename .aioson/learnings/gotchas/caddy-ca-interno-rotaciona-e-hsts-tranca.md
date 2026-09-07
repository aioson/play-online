---
title: "CA interno do Caddy rotaciona no down -v e o HSTS do Auth tranca o navegador sem saída"
scope: [dev-vps, caddy, tls, auth, navegador]
paths:
  - docker/dev-vps/simulate.sh
  - docker/dev-vps/README.md
  - scripts/install.sh
discovered_at: 2026-09-07
discovered_in: dev-vps (abrir gerenciador do Auth pelo painel)
status: contornado no host; nenhuma correção de código feita
---

# "Abrir gerenciador" morre em `ERR_CERT_AUTHORITY_INVALID` sem botão de prosseguir

## O sintoma

O painel abre normalmente em `https://play.127-0-0-1.sslip.io`. Serviços › Auth
mostra o card ativo, com HTTPS ligado, e **Abrir gerenciador** habilitado. O
clique redireciona para

```
https://auth.127-0-0-1.sslip.io/auth/handoff/<code>/apps
```

e o Chrome barra com `NET::ERR_CERT_AUTHORITY_INVALID` — mas **sem** o link
"Prosseguir para o site (não seguro)". A página diz, em letras miúdas:

> Você não pode visitar auth.127-0-0-1.sslip.io agora, porque o site usa HSTS.

A assimetria é a parte que engana: o mesmo certificado inválido serve o painel,
e lá o navegador deixa passar.

## A causa

São duas coisas somadas, e nenhuma delas aparece no painel.

**1. O CA raiz do Caddy vive no volume do container.** Todo
`docker compose down -v` gera um novo, e o que estava importado no Windows
deixa de valer sem aviso nenhum. O `simulate.sh` já imprime a impressão digital
por causa disso, mas a linha some no meio do log e não há com o que comparar.

```
container   EA:13:6D:7C:...:FD:62   notBefore Sep 4 05:03:15 2026
Windows     EB:81:21:C4:...:47:19   notBefore Sep 2 19:39:49 2026
```

**2. Só o Auth manda HSTS.** As rotas que o `install.sh` publica (painel,
portal, auth) são `reverse_proxy` pelado, sem handler de `headers` — é o
`buildSecurityHeaders` do Caddy que carrega o HSTS, e ele só entra nas rotas de
app instalado. Mas o **aioson-auth responde por conta própria**, com o default
do helmet:

```
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

Enquanto o CA antigo ainda era confiável, o Chrome gravou esse HSTS para
`auth.<domínio>` — por um ano. Quando o CA rotacionou, o certificado virou
inválido e o HSTS gravado tirou o botão de prosseguir. O painel, que não manda
HSTS, continuou oferecendo o desvio. Daí "o painel entra e o gerenciador não".

Vale a mesma coisa para qualquer app instalado: a rota dele *tem* o handler de
headers, então cai no mesmo buraco.

## O contorno

Reimportar o CA atual. Não adianta limpar o HSTS no
`chrome://net-internals/#hsts` — com o CA certo o HSTS deixa de atrapalhar
sozinho.

```sh
docker cp aioson-vps:/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt \
  "C:/Users/<você>/Downloads/aioson-caddy-root.crt"
```

```powershell
Import-Certificate -FilePath "C:\Users\<você>\Downloads\aioson-caddy-root.crt" `
  -CertStoreLocation Cert:\CurrentUser\Root
```

`Cert:\CurrentUser\Root` basta para o Chrome e não pede elevação. Se o CA velho
tiver sido importado em `Cert:\LocalMachine\Root`, ele **não sai sem admin** —
e não precisa sair para o ambiente voltar a funcionar: a chave privada dele
morreu junto com o volume. Reiniciar o Chrome depois de importar.

Conferir sem `-k`, que é o teste de verdade:

```sh
curl -sS --ssl-revoke-best-effort -o /dev/null https://auth.127-0-0-1.sslip.io/
```

Saída vazia e código 0 significam cadeia válida pelo repositório do Windows.
`--cacert` com o arquivo exportado dá `(60) schannel: the revocation status is
unknown` mesmo quando está tudo certo — é limitação do curl do Windows, não
falha de cadeia.

## Como não cair de novo

Depois de qualquer `docker compose down -v`, comparar a impressão digital que o
`vps-simulate` imprime com a que está importada:

```powershell
Get-ChildItem Cert:\CurrentUser\Root, Cert:\LocalMachine\Root |
  Where-Object { $_.Subject -like '*Caddy*' } |
  Select-Object Thumbprint, NotBefore
```

Diferente quer dizer reimportar — não que o handoff, o Auth ou o painel estejam
quebrados.

## A correção de origem

O `simulate.sh` imprime a impressão digital, mas não tem como saber o que está
importado no Windows (roda dentro do container). O que dá para melhorar de lá é
o texto: dizer explicitamente que a impressão digital mudou desde a última vez
exige guardar a anterior em disco no volume — uma linha, e não foi feita porque
está fora do escopo da feature em curso.

Observação separada, de produto e não de ambiente: em produção o painel também
serve **sem** HSTS, com um cookie de sessão `Secure`. As rotas do `install.sh`
não passam pelo `buildSecurityHeaders`. Isso não é ambiente — é decisão de
escopo para o dono levar a @pentester/@qa se quiser.

Relacionado: [[painel-sem-css-standalone-nao-copia-static]]
