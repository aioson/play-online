# Arquitetura — Hierarquia de Auth: aioson.com → Play Online → Apps

> Plano de produto + arquitetura para unificar a autenticação entre aioson.com (plataforma), Play Online (runtime shell) e aioson-auth (auth dos apps internos).

## 1. Visão geral

Três camadas de identidade, cada uma com responsabilidade clara:

```
┌─────────────────────────────────────────────────────────────────┐
│                        aioson.com                                │
│  Plataforma central — identidade master + workspaces            │
│  User model: email, plan, role, trustedPublisher                │
│  Workspace model: Project (owner + members com roles)           │
│  API: /api/app-auth/token (troca email+senha por API token)     │
└──────────────────────┬──────────────────────────────────────────┘
                       │ API token (Bearer)
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│                     Play Online (VPS)                            │
│  Runtime shell — gerencia apps + serve dashboard                │
│  Login: via aioson.com token exchange                           │
│  Roles: Owner (dono do VPS) + Co-admins (workspace members)     │
│  Instância fixa: aioson-auth em auth.dominio.com                │
└──────────────────────┬──────────────────────────────────────────┘
                       │ SSO cookie + JWT
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│                 Apps instalados (*.dominio.com)                  │
│  Micro-apps rodando em subdomínios gerenciados pelo Play        │
│  Auth: via aioson-auth (SSO redirect flow)                      │
│  Usuários: funcionários/clientes cadastrados no auth interno    │
│  Permissions: RBAC per-app via bindingId                        │
└─────────────────────────────────────────────────────────────────┘
```

## 2. Quem é quem

| Persona | Onde vive | Como loga no Play | O que pode fazer |
|---|---|---|---|
| **Owner** | aioson.com (criou a conta) | Login com email+senha do aioson.com | Tudo — instalar/remover apps, configurar, convidar co-admins |
| **Co-admin** | aioson.com (convidado via workspace) | Login com email+senha do aioson.com | Quase tudo — instalar apps, deploy, configurar (não pode remover o Play) |
| **Staff/funcionário** | aioson-auth (cadastrado internamente) | Login via SSO em auth.dominio.com | Apenas os apps — acesso por RBAC (roles+permissions per app) |
| **Usuário final** | aioson-auth (self-register ou convidado) | Login via SSO em auth.dominio.com | Apenas o app específico — permissions definidas pelo admin |

## 3. Fluxo de bootstrap (instalação do Play Online)

```
Passo 1: Owner acessa o script de install no VPS
         curl -fsSL .../install.sh | sudo bash

Passo 2: Abre play.dominio.com → FirstRun
         → Login com conta aioson.com (email+senha)
         → Play chama POST /api/app-auth/token no aioson.com
         → Recebe API token → valida → cria Installation row
         → Registra instalação: POST /api/aioson-play/installations no aioson.com
         → Recebe aioson_play_id

Passo 3: Play Online instala aioson-auth automaticamente
         → Roda em porta interna (ex: 3001)
         → Caddy mapeia auth.dominio.com → 127.0.0.1:3001
         → Cria admin user no auth (mesmo email do owner)
         → JWT_SECRET gerado automaticamente

Passo 4: Owner vincula Play ao workspace no aioson.com
         → No aioson.com: Workspace → Settings → "Vincular Play Online"
         → Cola o aioson_play_id → workspace fica linked
         → Membros do workspace ganham acesso ao Play
```

## 4. Fluxo de login no Play Online

### 4.1 Owner / Co-admin (conta aioson.com)

```
1. Usuário acessa play.dominio.com
2. Não tem sessão → tela de login
3. Digita email + senha
4. Play chama POST aioson.com/api/app-auth/token
   → Se OK: recebe token + userId + email
5. Play verifica se userId é o owner OU membro do workspace vinculado:
   → GET aioson.com/api/aioson-play/installations/by-id/{aiosonPlayId}
   → Resposta inclui projectId (workspace)
   → GET aioson.com/api/workspaces/{slug}/members
   → Se userId está na lista → acesso autorizado
6. Cria OwnerSession no DB local → seta cookie → redirect /apps
```

### 4.2 Staff/funcionário (conta aioson-auth interna)

```
1. Funcionário acessa app.dominio.com
2. App não tem token → redirectToSso()
3. Redirect para auth.dominio.com/sso/authorize?binding_id=X&redirect_uri=Y
4. Auth verifica cookie SSO:
   → Se logado: redirect de volta com tokens
   → Se não: mostra tela de login → loga → seta cookie → redirect
5. App recebe tokens → handleSsoCallback() → usuário autenticado
```

## 5. Workspace → Play Online: como funciona

### 5.1 Vincular workspace ao Play

**Opção A (recomendada): vincular durante o FirstRun**

No FirstRun, após o owner logar com sucesso via aioson.com:

```typescript
// 1. Registra a instalação
const installation = await fetch('aioson.com/api/aioson-play/installations', {
  method: 'POST',
  body: { platform: 'linux', machineLabel: hostname }
});
// → { aiosonPlayId: "uuid-xxx" }

// 2. Lista workspaces do owner
const workspaces = await fetch('aioson.com/api/workspaces');
// → [{ slug: "minha-empresa", name: "Minha Empresa" }]

// 3. Owner escolhe o workspace (ou cria um novo)
// → UI: dropdown "Vincular a qual workspace?"

// 4. Vincula
await fetch('aioson.com/api/aioson-play/installations/by-id/{id}', {
  method: 'PATCH',
  body: { projectId: workspace.id }
});
```

**Opção B: vincular depois via Settings**

Em `play.dominio.com/settings` → seção "Workspace" → botão "Vincular" → mesma lógica.

### 5.2 Co-admin acessa o Play

Quando um co-admin tenta logar no Play Online:

```
1. Digita email + senha
2. Play valida via aioson.com/api/app-auth/token → OK
3. Play busca a Installation → pega projectId (workspace vinculado)
4. Play busca membros do workspace:
   GET aioson.com/api/workspaces/{slug}/members
5. Verifica se o userId está na lista de membros:
   → Se ADMIN: acesso completo ao painel
   → Se MEMBER: acesso read-only (futuro)
   → Se não está: "Acesso negado — peça ao owner para convidar"
```

### 5.3 Adicionar co-admin

O owner faz tudo no aioson.com:

```
1. Acessa aioson.com → Workspace → Membros
2. Clica "Convidar" → digita email + role (ADMIN ou MEMBER)
3. aioson.com envia email com link de convite (token 7 dias)
4. Co-admin aceita → vira membro do workspace
5. Agora pode logar no Play Online com a mesma conta
```

Sem mudança no aioson.com — o sistema de convites já existe.

## 6. aioson-auth como serviço built-in

### 6.1 Instalação automática

O `install.sh` do Play Online inclui o aioson-auth como dependência:

```bash
# install.sh (adição)
git clone https://github.com/aioson/auth.git /opt/aioson/auth-service
cd /opt/aioson/auth-service
npm ci && npm run build

# Gera JWT_SECRET único
JWT_SECRET=$(openssl rand -hex 32)

# .env do auth service
cat > /opt/aioson/auth-service/.env <<EOF
PORT=3001
DATABASE_URL=file:/opt/aioson/play-online/auth.db
JWT_SECRET=$JWT_SECRET
ALLOWED_ORIGINS=https://play.$DOMAIN,https://*.$DOMAIN
NODE_ENV=production
EOF

# Caddy route
# auth.dominio.com → 127.0.0.1:3001

# PM2
pm2 start /opt/aioson/auth-service/dist/server/server.js --name aioson-auth

# Cria admin user (mesmo email do owner)
curl -s -X POST http://127.0.0.1:3001/api/auth/shell/register \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$OWNER_EMAIL\",\"password\":\"$GENERATED_PASSWORD\"}"
```

### 6.2 Envs injetadas nos apps instalados

Quando o Play Online instala um app via GitHub:

```env
# Injetado automaticamente no .env do app
VITE_AIOSON_AUTH_URL=https://auth.dominio.com
VITE_AIOSON_AUTH_BINDING_ID=<uuid-gerado-no-install>
```

O app usa o `@aioson/auth-sdk` para se conectar — zero configuração manual.

## 7. Mudanças necessárias por repo

### 7.1 aioson-play-online

| Arquivo | Mudança |
|---|---|
| `apps/panel/lib/auth-actions.ts` | Após login via aioson.com, verificar membership no workspace |
| `apps/panel/app/firstrun/page.tsx` | Adicionar step "Escolher workspace" |
| `apps/panel/app/(panel)/settings/page.tsx` | Seção "Workspace" com info do vínculo |
| `apps/panel/app/(panel)/layout.tsx` | Permitir co-admins (não só owner) |
| `apps/panel/lib/install-actions.ts` | Auto-instalar aioson-auth no primeiro deploy |
| `scripts/install.sh` | Incluir clone + build + PM2 do aioson-auth |
| `scripts/.env.example` | `AIOSON_AUTH_DOMAIN`, `AIOSON_AUTH_JWT_SECRET` |

### 7.2 aioson-auth

| Arquivo | Mudança |
|---|---|
| Nenhuma mudança necessária | O SSO flow já implementado cobre 100% do caso de uso |

### 7.3 aioson.com

| Arquivo | Mudança |
|---|---|
| `app/api/aioson-play/installations/by-id/[id]/route.ts` | Adicionar PATCH para vincular projectId |
| `app/api/workspaces/[slug]/members/route.ts` | Já existe — nenhuma mudança |

## 8. Diagrama de permissões

```
┌───────────────────────────────────────────────────────────┐
│                    aioson.com                              │
│                                                           │
│  Workspace "Minha Empresa"                                │
│  ├─ jaime@email.com    (OWNER)  ──► Play: full access    │
│  ├─ carlos@email.com   (ADMIN)  ──► Play: full access    │
│  └─ maria@email.com    (MEMBER) ──► Play: read-only      │
│                                                           │
└───────────────────────────┬───────────────────────────────┘
                            │
┌───────────────────────────▼───────────────────────────────┐
│                Play Online (VPS)                           │
│  play.dominio.com                                         │
│                                                           │
│  Login aceita: owner + workspace members                  │
│  Dashboard: tiles dos apps instalados                     │
│                                                           │
│  aioson-auth (auth.dominio.com) — serviço built-in        │
│  ├─ admin@empresa.com  (admin do auth)                    │
│  ├─ func1@empresa.com  (role: Vendedor)                   │
│  ├─ func2@empresa.com  (role: Atendente)                  │
│  └─ cliente@gmail.com  (role: Cliente)                    │
│                                                           │
└───────────────────────────┬───────────────────────────────┘
                            │
┌──────────┬────────────────▼────────────────┬──────────────┐
│ atendim. │        vendas.dominio.com       │  ai-chat.   │
│ .dominio │                                  │  dominio    │
│                                                           │
│  Staff loga via SSO (auth.dominio.com)                    │
│  Permissions per-app via RBAC binding                     │
│                                                           │
│  func1 → vendas: [orders:create, orders:read]            │
│  func1 → atendim: [] (sem acesso)                        │
│  func2 → atendim: [tickets:create, tickets:read]         │
│  func2 → vendas: [orders:read] (só leitura)              │
└───────────────────────────────────────────────────────────┘
```

## 9. Sequência de implementação

| # | O quê | Repo | Deps | Estimativa |
|---|---|---|---|---|
| 1 | PATCH installation → vincular projectId | aioson.com | — | 0.5 sessão |
| 2 | Login multi-user: owner + workspace members | play-online | 1 | 1 sessão |
| 3 | FirstRun step "Escolher workspace" | play-online | 1 | 0.5 sessão |
| 4 | install.sh: aioson-auth como serviço built-in | play-online | — | 1 sessão |
| 5 | Auto-create auth admin + binding no install de app | play-online | 4 | 0.5 sessão |
| 6 | Settings: seção Workspace (vínculo + membros) | play-online | 2 | 0.5 sessão |
| 7 | Testar fluxo E2E (owner + co-admin + staff) | todos | 1-6 | 1 sessão |

**Total: ~5 sessões de dev**

## 10. O que NÃO muda

- **aioson-auth**: SSO flow, RBAC, SDK — tudo já pronto
- **aioson.com workspaces**: convites, membros, roles — já existem
- **aioson.com /api/app-auth/token**: já funciona para login
- **Apps instalados**: usam `@aioson/auth-sdk` normalmente via env vars

## 11. Riscos e mitigações

| Risco | Mitigação |
|---|---|
| aioson.com fora do ar → login no Play falha | Cache local do último login válido + degraded mode banner (já existe) |
| Workspace sem membros → só owner acessa | Comportamento correto — owner convida via aioson.com |
| Co-admin tenta ações destrutivas | ADMIN tem quase tudo, mas "Desinstalar Play Online" exige OWNER |
| Staff tenta acessar o dashboard do Play | Staff não tem conta aioson.com — só acessa apps via SSO |
| JWT_SECRET do auth vazado | Rotação via CLI `play-online rotate-auth-secret` (invalida todas sessões dos apps) |
