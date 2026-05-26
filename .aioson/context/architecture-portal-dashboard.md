# Arquitetura — Portal Dashboard + Domain Routing

> Plano técnico para transformar o AIOSON Play Online em um ERP modular com dashboard portal unificado, roteamento por domínio/subdomínio e integração de micro-apps.

## 1. Visão geral da arquitetura

```
                        ┌────────────────────────────────┐
                        │          Caddy v2               │
                        │   (reverse proxy + TLS + routing)│
                        └─────────────┬──────────────────┘
                                      │
          ┌───────────────────────────┼───────────────────────────┐
          │                           │                           │
          ▼                           ▼                           ▼
┌──────────────────┐   ┌──────────────────────┐   ┌──────────────────┐
│ play.dominio.com │   │   dominio.com        │   │ *.dominio.com    │
│                  │   │                      │   │                  │
│  Panel Admin     │   │  / → Site App (3300) │   │ slug.dominio.com │
│  Next.js :3003   │   │  /dashboard → Portal │   │  → app port      │
│                  │   │  /api/portal → Portal│   │                  │
│  Instalar apps   │   │  API                 │   │  Micro-apps      │
│  Configurar      │   │                      │   │  independentes   │
│  Deploy          │   │  Portal Next.js :3100│   │                  │
└──────────────────┘   └──────────────────────┘   └──────────────────┘
                                                          │
                                                  ┌───────┴───────┐
                                                  ▼               ▼
                                          auth.dominio.com   app.dominio.com
                                          :3001 (SSO)        :33XX (app)
```

**Abordagem:** 3 processos Next.js separados:
1. **Panel** (`play.dominio.com`) — admin existente, sem mudança
2. **Portal** (`dominio.com`) — NOVO Next.js app, serve `/dashboard` + `/` (site proxy)
3. **Apps** (`{slug}.dominio.com`) — microserviços independentes, portas 3300-3499

## 2. Decisão de composição do dashboard

### Por que NÃO micro-frontends (Module Federation / import maps)

- Apps AIOSON são Express/Vite/Next.js variados — não há garantia de webpack/vite compat
- Module Federation exige build-time coupling — anti-pattern para apps independentes
- Complexidade desproporcional para v1

### Abordagem escolhida: **Widget API + Server Components + iframe fallback**

Cada app instalado expõe opcionalmente um **Widget API** (`/api/aioson-play/widget`). O Portal Dashboard faz fetch server-side (Next.js Server Components) e renderiza cards nativos. Para widgets interativos complexos, o app pode declarar `widget.mode: "iframe"` e o dashboard renderiza um iframe contido.

**Vantagens:**
- Zero coupling com bundler/framework do app
- Server Components do Next.js fazem fetch em paralelo (streaming)
- Graceful degradation: app offline → card mostra "Offline" com ícone
- Apps sem widget API aparecem como tile simples (como hoje)
- iframe fallback para apps que precisam de UI interativa no dashboard

### Widget Contract v1

Cada app **pode** expor:

```
GET /api/aioson-play/widget
Authorization: Bearer <sso-token>

Response 200:
{
  "slug": "atendimento",
  "title": "Atendimento",
  "icon": "headset",            // lucide icon name, ou URL de ícone
  "color": "#22c55e",           // cor primária do app
  "mode": "data" | "iframe",   // como renderizar no dashboard
  
  // mode: "data" — dashboard renderiza card nativo
  "metrics": [
    { "label": "Tickets abertos", "value": 42, "trend": "up" },
    { "label": "Tempo médio", "value": "3.2min", "trend": "down" }
  ],
  "quickActions": [
    { "label": "Novo ticket", "href": "/tickets/new" },
    { "label": "Ver fila", "href": "/queue" }
  ],
  
  // mode: "iframe" — dashboard renderiza iframe
  "iframeUrl": "/widget/embed",  // path relativo no app
  "iframeHeight": 300            // px
}
```

**Regras do contrato:**
- Endpoint é **opcional** — apps sem ele aparecem como tile básico (ícone + nome + status)
- Timeout do fetch: 3s — se demorar, mostra card de fallback
- Auth: mesmo SSO token do cookie wildcard (app valida via aioson-auth)
- `metrics[]` máx 4 itens — o dashboard trunca excedentes
- `quickActions[]` máx 3 — links que abrem no subdomínio do app
- `icon`: nome de ícone Lucide (built-in) OU URL absoluta para SVG/PNG
- `color`: hex do app — usado como accent no card

## 3. Roteamento Caddy

### 3.1 Produção (Caddyfile via admin API)

```
# 1. Auth service — SSO centralizado
auth.{$DOMAIN} {
    reverse_proxy 127.0.0.1:3001
}

# 2. Panel admin — instalação/configuração
play.{$DOMAIN} {
    reverse_proxy 127.0.0.1:3003
}

# 3. Portal — dashboard + site
{$DOMAIN} {
    # Site app (homepage) — proxy para o app eleito como "site"
    # Rotas do portal dashboard
    handle /dashboard* {
        reverse_proxy 127.0.0.1:3100
    }
    handle /api/portal* {
        reverse_proxy 127.0.0.1:3100
    }
    handle /_next* {
        reverse_proxy 127.0.0.1:3100
    }
    
    # Fallback: tudo o resto vai para o site app
    # Configurado dinamicamente quando um app é eleito como "site"
    handle {
        reverse_proxy 127.0.0.1:{$SITE_APP_PORT:3100}
    }
}

# 4. Wildcard subdomains — apps individuais
*.{$DOMAIN} {
    @known_app expression {labels.2} != "play" && {labels.2} != "auth"
    handle @known_app {
        # Resolvido dinamicamente via lookup na tabela app_domains
        reverse_proxy {
            dynamic srv
        }
    }
}
```

### 3.2 Dev local (sem subdomínios reais)

Para desenvolvimento local sem DNS real:

| URL | Destino |
|---|---|
| `http://localhost:3003` | Panel admin |
| `http://localhost:3100` | Portal dashboard |
| `http://localhost:3100/dashboard` | Dashboard |
| `http://localhost:3300` | App (porta direta) |
| `http://localhost:3001` | aioson-auth |

Alternativa com `/etc/hosts`:
```
127.0.0.1  play.local.test
127.0.0.1  local.test
127.0.0.1  auth.local.test
127.0.0.1  atendimento.local.test
```

## 4. Site App — eleição de homepage

### Conceito

Um app instalado pode ser "promovido" a **Site App** — ele passa a responder em `dominio.com/` (raiz). Apenas 1 app pode ser site app por vez.

### Implementação

Campo novo no schema: `App.isSiteApp: Boolean @default(false)`.

**Regras:**
- Máx 1 app com `isSiteApp=true` por vez — constraint via lógica (desliga anterior antes de ligar novo)
- Quando nenhum app é site → `dominio.com/` mostra uma landing page default do Portal (apresentação da empresa + link para dashboard)
- No panel admin: Settings > "Escolher app do site" — dropdown com apps instalados
- Caddy recebe update via admin API quando o site app muda

### Landing page default

Se nenhum app é site, o Portal serve `dominio.com/` com:
- Logo/nome da empresa (configurável no panel)
- Links para os apps instalados (tiles públicos)
- Botão "Acessar sistema" → redireciona para `dominio.com/dashboard` (requer auth)

## 5. Portal Dashboard — app Next.js separado

### Por que um app separado e não rota no Panel?

1. **Domínio diferente:** Panel roda em `play.dominio.com`, Portal em `dominio.com`
2. **Público diferente:** Panel = admins (owner/co-admins), Portal = todos os usuários (staff via SSO)
3. **Segurança:** Panel tem acesso total (instalar/remover), Portal é read-only + widgets

### Estrutura do Portal

```
apps/portal/                    # NOVO workspace no monorepo
├── app/
│   ├── layout.tsx              # Shell com sidebar de apps + topbar user
│   ├── page.tsx                # Landing page (quando sem site app)
│   ├── dashboard/
│   │   └── page.tsx            # Dashboard com grid de widget cards
│   ├── api/
│   │   └── portal/
│   │       └── widgets/route.ts # Aggrega widget data de todos os apps
│   └── sso/
│       └── callback/route.ts    # SSO callback do aioson-auth
├── components/
│   ├── WidgetCard.tsx           # Card nativo para mode:"data"
│   ├── WidgetIframe.tsx         # Iframe container para mode:"iframe"
│   ├── WidgetFallback.tsx       # Card quando app offline/sem widget API
│   ├── AppSidebar.tsx           # Sidebar com lista de apps
│   └── DashboardGrid.tsx        # Grid responsivo de widgets
├── lib/
│   ├── widget-fetcher.ts        # Fetch paralelo de widget data
│   ├── sso-session.ts           # Cookie SSO session
│   └── db.ts                    # Prisma client (read-only)
├── package.json
├── next.config.ts
└── tailwind.config.ts
```

### Dashboard layout

```
┌─────────────────────────────────────────────────────┐
│  Logo Empresa     🔍 Buscar    👤 Usuário ▼ Logout  │
├─────────┬───────────────────────────────────────────┤
│         │                                           │
│  📊 Dash│  ┌─────────┐ ┌─────────┐ ┌─────────┐    │
│  💬 Aten│  │Atendim.  │ │ Vendas  │ │  BI     │    │
│  🛒 Vend│  │42 tickets│ │ R$ 12k  │ │ 3 dash  │    │
│  📈 BI  │  │▲ 12% MoM │ │▼ 3% MoM│ │ updated │    │
│         │  │[Abrir]   │ │[Abrir]  │ │[Abrir]  │    │
│         │  └─────────┘ └─────────┘ └─────────┘    │
│         │                                           │
│         │  ┌─────────┐ ┌─────────┐                 │
│         │  │AI Chat   │ │CRM      │                 │
│         │  │12 convs  │ │87 leads │                 │
│         │  │ativa     │ │ hoje    │                 │
│         │  │[Abrir]   │ │[Abrir]  │                 │
│         │  └─────────┘ └─────────┘                 │
│         │                                           │
└─────────┴───────────────────────────────────────────┘
```

### Auth do Portal

O Portal usa aioson-auth SSO (mesmo flow dos apps):
1. Usuário acessa `dominio.com/dashboard`
2. Sem sessão → redirect para `auth.dominio.com/sso/authorize?binding_id=portal&redirect_uri=...`
3. Login no auth → redirect de volta com token
4. Portal armazena token em cookie httpOnly
5. Token é repassado nos fetches dos widget APIs (cada app valida o mesmo token)

## 6. Inter-app communication

### 6.1 Comunicação via Dashboard (default v1)

O dashboard é o hub visual — usuário clica "Abrir" no widget e abre o app no subdomínio. Não há comunicação direta entre apps no v1.

### 6.2 Event Bus (v2 — planejado, não implementar agora)

Para v2, um event bus leve via Redis pub/sub ou SSE:
- App A emite `ticket.created` → Dashboard atualiza widget do CRM
- Contrato: `POST /api/aioson-play/events` + `GET /api/aioson-play/events/subscribe` (SSE)

### 6.3 Shared Auth (já implementado)

Wildcard cookie `Domain=.dominio.com` SameSite=Lax → todos os apps compartilham o SSO token. Usuário loga uma vez no auth → está logado em todos os apps.

### 6.4 Shared API (v2 — planejado)

API Gateway no Portal que agrega endpoints dos apps:
- `dominio.com/api/portal/apps/atendimento/tickets` → proxy para `127.0.0.1:3302/api/tickets`
- Permite single-origin para widgets complexos (evita CORS)

## 7. Mudanças no schema Prisma

```prisma
// Novos campos no model App
model App {
  // ... campos existentes ...
  
  isSiteApp       Boolean  @default(false) @map("is_site_app")
  widgetEnabled   Boolean  @default(true) @map("widget_enabled")
  displayOrder    Int      @default(0) @map("display_order")
  displayIcon     String?  @map("display_icon") @db.VarChar(64)
  displayColor    String?  @map("display_color") @db.VarChar(7)
}

// Novo model para configuração do portal
model PortalConfig {
  id              BigInt   @id @default(1)
  companyName     String?  @map("company_name") @db.VarChar(128)
  companyLogo     String?  @map("company_logo") @db.VarChar(512)
  primaryColor    String   @default("#22c55e") @map("primary_color") @db.VarChar(7)
  portalPort      Int      @default(3100) @map("portal_port")
  siteAppId       BigInt?  @map("site_app_id")
  landingEnabled  Boolean  @default(true) @map("landing_enabled")
  createdAt       DateTime @default(now()) @map("created_at")
  updatedAt       DateTime @updatedAt @map("updated_at")

  @@map("portal_config")
}
```

## 8. Sequência de implementação (fases incrementais)

### Fase 1 — Portal skeleton + Caddy routing (base)

**Objetivo:** Portal Next.js rodando em porta separada, Caddy roteando corretamente.

| # | Tarefa | Estimativa |
|---|---|---|
| 1.1 | Criar `apps/portal/` no monorepo (Next.js 15 + Tailwind 4 + shadcn) | 1 sessão |
| 1.2 | Prisma migration: `isSiteApp`, `displayOrder`, `displayIcon`, `displayColor`, `PortalConfig` | 0.5 sessão |
| 1.3 | Landing page default (`dominio.com/`) com logo + links | 0.5 sessão |
| 1.4 | Dashboard page básico (`/dashboard`) com tiles estáticos dos apps instalados (sem widget API) | 1 sessão |
| 1.5 | SSO integration no Portal (login via aioson-auth) | 0.5 sessão |
| 1.6 | Caddy config para `dominio.com` → Portal + subdomínios → apps | 0.5 sessão |

**Entregável:** `dominio.com/dashboard` mostra tiles dos apps, `slug.dominio.com` abre cada app, login via SSO funciona.

### Fase 2 — Widget API contract + data cards

**Objetivo:** Apps expõem métricas, dashboard renderiza cards nativos.

| # | Tarefa | Estimativa |
|---|---|---|
| 2.1 | Definir Widget API contract no `packages/shared` (Zod schema) | 0.5 sessão |
| 2.2 | `WidgetCard` component (renderiza metrics + quickActions) | 0.5 sessão |
| 2.3 | `widget-fetcher.ts` — fetch paralelo com timeout 3s + fallback | 0.5 sessão |
| 2.4 | Dashboard grid com Server Components (streaming) | 0.5 sessão |
| 2.5 | Implementar `/api/aioson-play/widget` no aioson-test-app como referência | 0.5 sessão |

**Entregável:** Dashboard mostra cards com métricas reais dos apps que expõem widget API.

### Fase 3 — Site App + iframe widgets

**Objetivo:** Um app pode servir a homepage; widgets complexos via iframe.

| # | Tarefa | Estimativa |
|---|---|---|
| 3.1 | UI no panel: "Promover a Site App" (dropdown em settings) | 0.5 sessão |
| 3.2 | Caddy dynamic routing para site app (raiz → porta do app eleito) | 0.5 sessão |
| 3.3 | `WidgetIframe` component com sandbox + auto-resize | 0.5 sessão |
| 3.4 | Landing page editável (nome empresa + logo via panel) | 0.5 sessão |

**Entregável:** `dominio.com/` serve o app eleito; widgets iframe funcionam no dashboard.

### Fase 4 — Portal sidebar + UX polish

**Objetivo:** Navegação lateral completa, busca, notificações.

| # | Tarefa | Estimativa |
|---|---|---|
| 4.1 | `AppSidebar` — lista de apps com ícone + status dot | 0.5 sessão |
| 4.2 | Busca rápida (Cmd+K) que encontra apps e ações | 0.5 sessão |
| 4.3 | Topbar com user info + logout + link para panel admin | 0.5 sessão |
| 4.4 | Responsividade mobile (sidebar collapsa) | 0.5 sessão |

**Entregável:** UX completa do portal com navegação profissional.

### Fase 5 — Event bus + inter-app (v2 prep)

**Objetivo:** Preparar contrato de eventos para comunicação entre apps.

| # | Tarefa | Estimativa |
|---|---|---|
| 5.1 | Contrato de eventos em `packages/shared` | 0.5 sessão |
| 5.2 | SSE endpoint no Portal para updates real-time de widgets | 0.5 sessão |
| 5.3 | Auto-refresh do dashboard quando apps mudam de status | 0.5 sessão |

## 9. Resumo de domínios por ambiente

### Produção (VPS com domínio real)

| Domínio | Processo | Porta | Quem acessa |
|---|---|---|---|
| `dominio.com/` | Site App ou Portal landing | 3100 (portal) ou 33XX (site app) | Público |
| `dominio.com/dashboard` | Portal | 3100 | Staff + admins (SSO) |
| `play.dominio.com` | Panel admin | 3003 | Owner + co-admins (aioson.com) |
| `auth.dominio.com` | aioson-auth | 3001 | Todos (SSO) |
| `atendimento.dominio.com` | App atendimento | 3300 | Staff (SSO) |
| `vendas.dominio.com` | App vendas | 3301 | Staff (SSO) |
| `bi.dominio.com` | App BI | 3302 | Staff (SSO) |

### Dev local (sem domínio)

| URL | Porta |
|---|---|
| `http://localhost:3003` | Panel admin |
| `http://localhost:3100` | Portal (dashboard) |
| `http://localhost:3001` | aioson-auth |
| `http://localhost:3300` | App 1 (porta direta) |
| `http://localhost:3301` | App 2 |

## 10. Riscos e mitigações

| Risco | Severidade | Mitigação |
|---|---|---|
| App offline → widget fetch timeout | Média | Timeout 3s + card de fallback "Offline" — UX não degrada |
| Widget API expõe dados sensíveis | Alta | Auth obrigatório no fetch (SSO token repassado) + RBAC per-app |
| Site app crashou → homepage fora | Alta | Caddy health check — se site app down, serve landing page do Portal como fallback |
| Muitos apps → dashboard lento | Baixa | Server Components streaming + fetch paralelo + cache 30s |
| iframe widget XSS | Alta | Sandbox (`allow-scripts allow-same-origin`), CSP strict, `X-Frame-Options` |
| 3 processos Next.js = mais RAM | Média | Portal é leve (poucas páginas); shared node_modules via pnpm |
| Caddy wildcard routing conflita | Baixa | Matcher explícito exclui `play.*`, `auth.*` do wildcard |

## 11. O que NÃO muda

- **Panel admin** (`play.dominio.com`) — continua exatamente como está
- **Install pipeline** — apps continuam sendo instalados da mesma forma
- **aioson-auth** — SSO flow inalterado
- **Apps existentes** — widget API é opcional, apps sem ela funcionam normalmente
- **Port allocation** — range 3300-3499 inalterado

## 12. Decisões explícitas

| Decisão | Alternativa descartada | Razão |
|---|---|---|
| Widget API (JSON) + Server Components | Module Federation | Apps são políglotas (Express/Vite/Next); MF exige webpack coupling |
| Portal como app Next.js separado | Rota no Panel existente | Domínios diferentes, públicos diferentes, segurança |
| iframe fallback para widgets complexos | Só API data | Alguns apps precisarão de UI interativa no dashboard |
| 1 site app por vez | Multi-site | Simplicidade v1; multi-site é v2 se necessário |
| Landing page default | Nada (404) | Melhor UX — empresa tem presença mesmo antes de instalar app site |
| SSO shared via wildcard cookie | Token passthrough por header | Wildcard cookie já implementado e funcional |
| Porta 3100 para Portal | Subpath no Panel | Separação de domínio exige processo separado |

> **Gate B:** Architecture approved — @dev can proceed.
