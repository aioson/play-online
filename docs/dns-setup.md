# Configuração DNS — AIOSON Play Online

O Play Online usa **subdomínios dinâmicos** para cada app instalado. O dashboard roda no domínio principal (ou em `play.dominio.com`) e cada app ganha automaticamente `slug.dominio.com`.

```
play.dominio.com            → dashboard Play Online
atendimento.dominio.com     → app aioson-atendimento
vendas.dominio.com          → app aioson-vendas
```

## Registros DNS necessários

| Registro | Tipo | Valor | Obrigatório |
|---|---|---|---|
| `dominio.com` | A | IP do VPS | Sim |
| `*.dominio.com` | A | IP do VPS | Sim |

Apenas esses dois registros. Qualquer novo app instalado no Play Online já resolve automaticamente via wildcard — sem precisar criar registro por app.

## Cloudflare

### Plano Free

1. Acesse **DNS → Records** no painel do Cloudflare
2. Crie os dois registros:

```
Tipo: A    Nome: @              Conteúdo: IP_DO_VPS    Proxy: Proxied (laranja)
Tipo: A    Nome: *              Conteúdo: IP_DO_VPS    Proxy: DNS only (cinza)
```

> **Nota:** no plano Free, o wildcard `*` **não suporta proxy** (nuvem laranja). Ele funciona como DNS only — o SSL é servido diretamente pelo Caddy via Let's Encrypt. O registro raiz `@` pode ser proxied.

Se quiser proxy do Cloudflare em apps específicos, crie registros individuais:

```
Tipo: A    Nome: atendimento    Conteúdo: IP_DO_VPS    Proxy: Proxied (laranja)
Tipo: A    Nome: vendas         Conteúdo: IP_DO_VPS    Proxy: Proxied (laranja)
```

### Plano Pro / Business / Enterprise

O wildcard `*` suporta proxy (nuvem laranja). Basta criar os dois registros com proxy ativado:

```
Tipo: A    Nome: @              Conteúdo: IP_DO_VPS    Proxy: Proxied
Tipo: A    Nome: *              Conteúdo: IP_DO_VPS    Proxy: Proxied
```

### SSL/TLS no Cloudflare

Quando usar proxy do Cloudflare:

1. Acesse **SSL/TLS → Overview**
2. Selecione **Full (strict)** — o Cloudflare valida o certificado do Caddy
3. O Caddy continua emitindo certs Let's Encrypt normalmente
4. O tráfego é: `Usuário → Cloudflare (SSL) → Caddy (SSL) → App`

Quando usar DNS only (sem proxy):

1. O tráfego vai direto pro VPS: `Usuário → Caddy (SSL) → App`
2. Caddy emite e renova os certs Let's Encrypt automaticamente
3. Nenhuma configuração extra no Cloudflare

## Outros providers DNS

### Registro.br / Hostinger DNS / GoDaddy

A maioria dos painéis DNS suporta wildcard:

```
Nome: *              Tipo: A    Valor: IP_DO_VPS    TTL: 3600
Nome: @              Tipo: A    Valor: IP_DO_VPS    TTL: 3600
```

### AWS Route 53

```json
{
  "Changes": [
    {
      "Action": "UPSERT",
      "ResourceRecordSet": {
        "Name": "*.dominio.com",
        "Type": "A",
        "TTL": 300,
        "ResourceRecords": [{ "Value": "IP_DO_VPS" }]
      }
    },
    {
      "Action": "UPSERT",
      "ResourceRecordSet": {
        "Name": "dominio.com",
        "Type": "A",
        "TTL": 300,
        "ResourceRecords": [{ "Value": "IP_DO_VPS" }]
      }
    }
  ]
}
```

## Verificando a configuração

Após criar os registros, aguarde a propagação DNS (1-60 min) e teste:

```bash
# Domínio raiz
dig dominio.com +short
# → IP_DO_VPS

# Wildcard (qualquer subdomínio)
dig teste.dominio.com +short
# → IP_DO_VPS

# Ou via nslookup
nslookup teste.dominio.com
```

## Variável de ambiente

O Play Online precisa saber o domínio base para configurar cookies de autenticação compartilhados entre os subdomínios:

```env
# .env do Play Online
PLAY_ONLINE_DOMAIN=dominio.com
```

Quando configurado, o cookie de sessão usa `Domain=.dominio.com` — login feito no dashboard vale para todos os apps automaticamente (SSO).

Quando não configurado (dev local), o cookie usa o hostname exato (`localhost`) sem SSO.

## Troubleshooting

| Sintoma | Causa | Solução |
|---|---|---|
| `ERR_NAME_NOT_RESOLVED` para `app.dominio.com` | Wildcard DNS não configurado | Criar registro `*` tipo A |
| SSL cert inválido no app | Caddy não emitiu cert para o subdomínio | Verificar portas 80/443 abertas; `caddy reload` |
| Login no dashboard não vale no app | Cookie não compartilhado | Verificar `PLAY_ONLINE_DOMAIN` no .env |
| Cloudflare mostra "Too many redirects" | SSL mode = Flexible | Mudar para Full (strict) |
| DNS propagou mas app não responde | Caddy não tem a rota | Verificar `play-online domain-add slug hostname` |
