---
feature: aioson-play-online
generated_by: ux-ui
generated_at: 2026-05-21
classification: MEDIUM
design_skill: aioson-play-os-ui (parcial — só tokens/primitivos, sem OS-shell)
phase_scope: 3, 4 (únicas com UI no plano fasado)
phase_3_screens: firstrun, login, ownership-rejection, apps, app-detail, settings
phase_4_screens: install-step-1, install-step-2, install-step-3, install-step-4, install-stream
plan_path: .aioson/plans/aioson-play-online/
---

# UI Spec — AIOSON Play Online

## Design skill activation — declaração explícita

`design_skill: aioson-play-os-ui` está em `project.context.md` e foi confirmado pelo @architect como **reuso parcial**. Esta seção é não-negociável:

**✅ HERDADO do skill (single source of truth):**
- Token contract completo (cores dark + light, lifecycle 6-step, tipografia Inter/JetBrains Mono, spacing 4px-base, radius, semantic colors)
- Componentes-base: badges, buttons, cards, callouts, tables, code blocks, status dots, inputs, modals, toasts
- Status semantics — app lifecycle 6-step (`--sidecar-active`, `--app-idle`, `--install-pending`, `--bridge-connecting`, `--bridge-connected`, `--app-running`)
- Discipline de bordas (1px solid `--border`) — **GitHub-dark, não glassmorphism**
- Acento verde reservado pra primary action / running state (nunca decoração)

**❌ NÃO USADO do skill (decisão consciente — produto é SaaS dashboard, não OS-shell):**
- OS-shell primitives: `app-window` chrome com traffic lights, `dock`, `taskbar`, `app-switcher`, `tray`, `command-palette`
- Multi-window layouts e snap zones (Windows 11)
- Padrão `os-shell` page composition

**🆕 ADICIONADO (novos componentes não no skill — específicos pra SaaS painel):**
- `sidebar-nav` (lateral esquerda com ≤6 items)
- `topbar-with-usermenu` (header com locale switcher + theme toggle + user menu)
- `app-status-card` (signature element — combina PM2 status + URL pública clicável + cert TLS status em um único componente)
- `wizard-progress-indicator` (steps 1-4 horizontal)
- `live-log-streaming-pane` (terminal-like com search + filter + copy)
- `dns-validation-feedback` (3 estados visuais success/warning/error)
- `env-form-generator` (form dinâmico gerado de `.env.example`)

**Quality bar diferenciado:** este painel NÃO precisa passar nos "anti-generic tests" do skill (que exigem traffic lights + dock). Em vez disso, passar nos **anti-generic tests do produto Play Online**:
1. App card mostra status do processo + URL pública + cert TLS status integrados visualmente (componente único, não 3 separados)
2. Lifecycle status badges usam as 6 cores do skill (sem inventar paleta nova)
3. Painel admin tem light mode como default (B2B dev-facing); skill dark continua disponível
4. Borders visíveis 1px (não glass, não shadow-only) — herda discipline GitHub-dark

## Phase mapping — quais telas em quais fases

| Phase | Slug | UI? | Telas |
|---|---|---|---|
| 1 | runtime-core | ❌ | CLI + backend only |
| 2 | caddy-proxy | ❌ | Backend only (config exposed via settings UI em Phase 3) |
| 3 | panel-ui-core | ✅ | 6 telas: `/firstrun`, `/login`, `/ownership-rejection`, `/apps`, `/apps/[slug]` (com 4 tabs), `/settings` (com 3 sub-tabs) |
| 4 | install-wizard | ✅ | 5 telas: `/install/[marketplace-slug]/step-{1,2,3,4}` + `/install/[id]/stream` (SSE logs) |
| 5 | manifest-evolution | ⚠ | UI vive no repo `aioson-com` (marketplace badges) — escopo separado, NÃO neste ui-spec |
| 6 | sdk-embedded-auth | ❌ | SDK lib (apps consumidores têm UI própria) |
| 7 | hostinger-homologation | ❌ | Process-oriented |

**Total telas neste ui-spec: 11.**

## Intent (Design Execution Step 1)

**1. Who exactly is visiting this?**
Dono do VPS — tech-confortável (sabe SSH se precisar), gerencia infra B2B pra equipe ou clientes próprios. Não é usuário final de produto consumidor. Trabalha em mobile ocasionalmente (precisa funcionar) mas usa desktop pra setup real. Tem múltiplos VPS (provavelmente). Confia em ferramentas como Vercel/Railway/Hetzner Cloud Console.

**2. What must they do or feel?**
- **Confiança** — saber se um app está rodando, com cert válido, em qual URL, com quais envs setadas. Status NÃO mente.
- **Eficiência** — instalar app do marketplace em < 30min (TTP métrica do PRD). Botão Install → wizard 4-step → URL pública.
- **Domínio** — saber onde mexer pra debugar quando algo dá errado. Logs, envs, status do cert, errors recentes.

**3. What should this feel like?**
Vercel Dashboard / Railway / Coolify / Fly.io / Hetzner Cloud Console — B2B SaaS profissional. **Distância proposital da estética OS-like do Play desktop.** Sem festa visual. Confiança > rebuscamento. Clean > clever.

## Direction (Design Execution Step 3)

**Precision & Density** + tinta por padrão + porcelana a um clique.

> Seção de cor reescrita pela feature `painel-peles` em 2026-09-03. A autoridade
> visual do painel passou a ser o **Design-DNA v1 Tinta & Ouro**, persistido em
> `.aioson/context/identity.md`, e a paleta deixou de ser fixa: o painel
> referencia **slots**, e uma pele é um bloco de valores para eles. O que esta
> seção dizia — cool slate, sem cores quentes, claro por padrão — descrevia o
> `aioson-play-os-ui`, que sobrevive como a pele **Legado** e não é mais o padrão.

- **Layout density:** compacto. Cards justos (não Vercel-spacious). Tables. Sidebar com items pequenos.
- **Borders-only:** uma estratégia de profundidade, a borda (1px em `--linha`,
  `--linha-2` na borda forte). Sombra em exatamente dois lugares, o modal e o
  cartão que levanta, sempre em `--sombra`.
- **Cinzas quentes:** o chão é `--tinta` (`#0B0A08` em tinta, `#F1EDE3` em
  porcelana). Nenhum azul estrutural: o único frio da família é a prata
  (`--neutro`), e ela é acento, nunca fundo.
- **Ouro com dono:** `--marca` fica na identidade, na ação primária e no gate.
  O anel de foco e todo marcador fino usam `--foco`, que é slot próprio — uma
  marca clara preenche com texto escuro e reprova como traço de dois pixels.
- **Tinta por padrão:** o produto abre em tinta, como o aioson.com e o Play do
  computador. A porcelana fica a um clique e é igualmente completa: nenhum slot
  existe em um tema só. O operador escolhe entre oito peles em
  Configurações › Aparência, e a escolha é dele, naquele navegador.
- **Piso de contraste por contrato:** 4,5:1 em texto sobre fundo e sobre card,
  3:1 no anel de foco, medido nas dezesseis combinações por
  `apps/panel/tests/lib/skin-contrast.test.ts`.

## Token contract (delta sobre o skill)

**Contrato de slots:** as cores vivem em `apps/panel/app/globals.css`, um bloco
por pele e tema, e `apps/panel/lib/skins.ts` declara o mapa de cada utilitário do
Tailwind para o slot que o alimenta. As tokens do `aioson-play-os-ui` continuam
existindo como a pele **Legado**, com o contraste corrigido, para a migração ser
reversível. A escala de tipo, o espaçamento de base 4px e a escada de raio seguem
o Design-DNA; uma pele pode reescrever a escada inteira, e duas reescrevem.

**Re-mapping de lifecycle status pra App.status do Play Online** (semantics, não cores novas):

| App.status | Token usado | Cor | Justificativa |
|---|---|---|---|
| `installing` | `--install-pending` | orange | Skill já tem; semântica exata |
| `running` | `--app-running` | green | Skill já tem; alias `--accent` |
| `stopped` | `--text-muted` | gray | Sem cor de status — é "neutro intencional" |
| `error` | `--danger` | red | Semantic existente |
| `uninstalling` | `--install-pending` + variant fading | orange + opacity 0.6 | Reuso visual |
| (cert) `pending` | `--bridge-connecting` | yellow | Cert TLS sendo emitido — reuso lifecycle |
| (cert) `issued` | `--app-running` | green | Cert válido |
| (cert) `failed` | `--danger` | red | Falhou |
| (cert) `http-only-fallback` | `--warning` | amber | Modo degradado |

**Nenhuma cor nova introduzida.** Tudo mapeado pra tokens existentes do skill.

**Override de default theme:** painel renderiza `data-theme="light"` por default. Toggle no topbar.

## Screen map

```
Public flow (não autenticado):
  /firstrun                       ← primeira visita, sem installation_state
  /login                          ← já tem installation_state, sem session
  /ownership-rejection            ← outro owner tentou logar

Auth shell (logado):
  /apps                           ← dashboard default
  /apps/[slug]                    ← detail com 4 tabs
    ├ overview
    ├ logs
    ├ env
    └ settings
  /install/[marketplace-slug]     ← wizard root → redireciona /step-1
  /install/[marketplace-slug]/step-1   ← URL
  /install/[marketplace-slug]/step-2   ← envs (form gerado)
  /install/[marketplace-slug]/step-3   ← auth embedded (conditional)
  /install/[marketplace-slug]/step-4   ← review + execute
  /install/[id]/stream            ← live logs SSE durante execução
  /settings
    ├ general
    ├ dns-providers
    └ security
```

## Layout shell (todas as telas autenticadas)

```
┌──────────────────────────────────────────────────────────────────────┐
│ Topbar (h-14, sticky)                                                 │
│  [Logo Play Online]   [VPS hostname]      [LocaleSw][Theme][UserMenu]│
├──────────┬───────────────────────────────────────────────────────────┤
│ Sidebar  │ Main content area                                          │
│ (w-64)   │ (max-w-7xl, padding-6)                                     │
│          │                                                             │
│ Apps     │                                                             │
│ Install  │                                                             │
│ Settings │                                                             │
│ Logs     │                                                             │
│ ────     │                                                             │
│ Docs ↗   │                                                             │
│          │                                                             │
└──────────┴───────────────────────────────────────────────────────────┘
```

- **Sidebar:** w-64 (256px) desktop; vira drawer hamburger mobile (<md breakpoint).
- **Topbar:** h-14 sticky top. Logo small + VPS hostname (truncate ellipsis se > 30 chars) + 3 controls no canto direito.
- **Content area:** max-w-7xl centralizado, padding-6 desktop, padding-4 mobile.
- **Sidebar items:** 5 ativos (Apps, Install, Settings, Logs global, Docs externo). Cada item: ícone 16x16 + texto 13px. Active state: `bg-card-hover` + border-left 2px `--accent`.

Componente: `[shell-layout]` que envelopa `(auth)/` routes.

## Per-screen specs

### Screen 1 — `/firstrun`

**Purpose:** Primeira visita; `installations.aioson_play_id` é null. Mostra mensagem boas-vindas + CTA login aioson.com.

**Layout:** Centralizado vertical e horizontal. Logo Play Online grande no topo. Card central w-96 com:
- Heading large: "Bem-vindo ao Play Online"
- Body: "Conecte com sua conta aioson.com pra começar."
- Button primary (full-width): "Login com aioson.com"
- Helper text small: "Você será redirecionado pra aioson.com pra autenticar."

**States:**
- Default: como acima
- Loading (clicou button): button mostra spinner, disabled
- Network error (aioson.com unreachable): toast error + callout vermelho abaixo do button: "aioson.com inacessível. Tente novamente em alguns minutos."

**Background:** Subtle gradient hint usando `--bg-base` → `--bg-overlay` (NÃO no card — só na page substrate). Brand mark gradient OK aqui per skill rules.

**A11y:** Button tem `aria-label` claro. Focus ring `2px solid --accent` visível.

### Screen 2 — `/login`

**Purpose:** `installations` existe; owner tem que logar de novo (Bearer expirado ou sessão revogada).

**Layout:** Idêntico ao firstrun (centralizado), mas heading: "Bem-vindo de volta". Body menciona `installations.owner_email` truncated: "Logando como `j***@gmail.com`. Não é você? [link]".

**States:**
- Default
- Loading
- Network error
- "Não é você?" link click → modal "Você está prestes a substituir o owner desta instalação. Isso requer reset destrutivo. Continue?" (typed-confirm)

### Screen 3 — `/ownership-rejection`

**Purpose:** Owner diferente tentou logar. Bloqueia.

**Layout:** Centralizado. Card com:
- Ícone large `danger` (vermelho)
- Heading: "Acesso negado"
- Body: "Esta instalação já tem um owner registrado (`j***@gmail.com`). Apenas o owner original pode acessar este painel."
- Helper: "Se você é o owner correto, verifique que está logado com a conta correta no aioson.com. Se quer trocar o owner, é necessário um reset destrutivo via SSH (perde toda config local)."
- Link secundário: "Documentação reset" (abre `docs/installation.md#reset` em nova aba)
- Button primary: "Logout aioson.com e tentar outra conta"

### Screen 4 — `/apps` (dashboard default)

**Purpose:** Lista todos apps instalados com status live + per-app actions.

**Empty state (0 apps):**
- Card central com:
  - Ícone large `--app-idle` (blue)
  - Heading: "Você ainda não instalou nenhum app"
  - Body: "Escolha um app do marketplace pra publicar como site online."
  - Button primary: "Explorar marketplace" → `/install` (lista marketplace)
  - Link helper: "Ou veja como criar seu primeiro app na [documentação]"

**Populated state (N apps):**

```
Heading H-large: "Apps instalados (N)"  [Button secondary: "Instalar do marketplace"]

Grid responsive 1col mobile / 2col tablet / 3col desktop:
  [AppStatusCard signature]
  [AppStatusCard signature]
  [AppStatusCard signature]
  ...
```

**`AppStatusCard` (SIGNATURE ELEMENT — único deste produto):**

```
┌─────────────────────────────────────────────────┐
│ [icon 24] App Name v1.2.3        [● running]   │
│                                                  │
│ atendimento.cliente.com 🔒                       │ ← URL pública clicável + cert padlock
│                                                  │
│ Last started 2h ago                              │
│                                                  │
│ [▶ Open] [⏸ Stop] [↻ Restart] [⋯ More]         │ ← actions row
└─────────────────────────────────────────────────┘
```

- Status dot 8x8 colorido per App.status mapping
- App name 14px weight 600
- Version inline 12px `--text-secondary` mono font
- URL pública 13px clicável (abre em nova aba), com padlock icon colorido per cert_status:
  - `issued`: green padlock `--app-running`
  - `pending`: yellow padlock animado `--bridge-connecting`
  - `http-only-fallback`: amber padlock crossed-out `--warning` + tooltip "HTTPS pending — retry in N min"
  - `failed`: red padlock crossed-out `--danger`
- Last started timestamp humanized (uses skill's body-secondary token)
- 3 inline actions + overflow menu (⋯) for: Update, View logs, Edit env, Uninstall

**Card hover:** `bg-card-hover` + border `--border-hover`. Subtle 100ms transition.

**Card with `error` status:** border tinted `--danger` 1px solid + helper text vermelho com último erro inline.

**Filter/sort controls (above grid):**
- Input search com ícone (filter by slug/name)
- Sort select: "Recently started | Alphabetical | Status"
- Toggle: "Show stopped only" / "All"

### Screen 5 — `/apps/[slug]` (detail with tabs)

**Purpose:** App detail page. Tabs: Overview / Logs / Env / Settings.

**Header (above tabs):**
```
[← Voltar pra Apps]
[icon 32] App Name [● status badge]
URL: atendimento.cliente.com 🔒 [open ↗]
Slug: atendimento  •  Version: 1.2.3  •  Installed 5d ago
```

**Tabs row (sticky below header):**
```
[Overview] [Logs] [Env] [Settings]
```

Tabs use `data-state="active"` for the current; underline `2px solid --accent`.

#### Tab: Overview
```
┌─ Status panel ──────────────┐ ┌─ Resource usage (placeholder v2) ─┐
│ Process:    [● running]      │ │ Memory:  256 MB / 512 MB          │
│ PM2 id:     name=atendimento│ │ CPU:     12%                      │
│ Cert:       [● issued]       │ │ Disk:    142 MB                   │
│ Port (int): 3301             │ │                                   │
│ Restarts:   0 (60s window)   │ │                                   │
└─────────────────────────────┘ └───────────────────────────────────┘

[Actions row: Start | Stop | Restart | Update available v1.3.0 (badge)]
```

#### Tab: Logs
- Full-width terminal-like pane height ~60vh
- Sticky top: filter row [stdout | stderr | both]  [text input search]  [download .txt]  [auto-scroll toggle]
- Lines: monospace 11px, color `--text-primary`; lines com stderr tem left-border `--danger`
- Bottom: pagination ou virtual scroll (Phase 3 minimal: paginated "Load older 200 lines")
- Empty state: "Sem logs disponíveis ainda."

#### Tab: Env
- Lista de env vars do `.env` do app
- Cada row: `KEY=VALUE` ou `KEY=••••••• [revelar]` pra secrets
- Edit inline: clica no value, edita, save → toast "Save dispara restart. Continue?"
- Add new var: button "+ Adicionar variável" abre row vazio
- Warning callout topo: "Edição de env requer restart do app. Saves agendados aplicam todos juntos."

#### Tab: Settings (per-app)
- Domain section: hostname atual + button "Trocar domínio" (abre wizard step 1 reusado)
- Auto-update section: toggle "Atualizar automaticamente quando versão nova disponível"
- Backup section (v1.x): "Última backup: never" + button "Criar backup agora"
- Danger zone: Uninstall app (typed-confirm modal "digite o slug pra confirmar")

### Screen 6 — `/install/[marketplace-slug]/step-1` (URL)

**Layout:** Wizard com progress indicator no topo + main card centralizado.

**Progress indicator:**
```
●─────○─────○─────○
URL  Envs  Auth  Review
```

Current step: filled `--accent`. Past steps: filled `--text-secondary`. Future: outline only.

**Main card:**
```
Heading: "Configure o domínio"
Body: "Escolha onde o app será acessível."

Radio group:
  ◉ Domínio dedicado     (ex: atendimento.com.br)
  ○ Subdomínio          (ex: atendimento.cliente.com)
  ○ Subpasta (best-effort) — só se manifest declara supports_subpath

Input: hostname text field (validation conforme tipo escolhido)

[DNS validation feedback box — 3 estados]:
  ✅ DNS apontando corretamente (resolveu pro IP correto)
  ⏳ DNS ainda não propagou — pode levar até 1h. Continuar mesmo assim?
  ❌ DNS aponta pra X.X.X.X mas deveria ser Y.Y.Y.Y. Corrija no seu provedor.

[Cancel]  [Avançar pra Envs →]
```

### Screen 7 — `/install/[marketplace-slug]/step-2` (Envs)

**Layout:** Mesmo wizard shell. Form dinâmico gerado de `.env.example` + `app-config.yaml::data_bindings`.

```
Heading: "Configure variáveis de ambiente"
Body: "Estes campos foram extraídos do .env.example do app."

[Form grouped by sections from .env.example comments]

  === Database ===
  DATABASE_URL: [text input | helper text below]
  DATABASE_TIMEOUT: [number input]

  === API Keys (sensitive) ===
  STRIPE_API_KEY: [password input | reveal/hide toggle]
  WEBHOOK_SECRET: [password input]

  === Data bindings (de app-config.yaml) ===
  busca-produtos:  [Select: connector type] [Configure params...]

Helper callout topo: "Campos marcados com 🔒 são cifrados em repouso (AES-256-GCM)."

[← Voltar pra URL]  [Cancel]  [Avançar pra Auth →]
```

### Screen 8 — `/install/[marketplace-slug]/step-3` (Auth embedded — conditional)

**Show only if `manifest.requires_auth_embedded === true`.** Otherwise auto-skip pra step-4.

```
Heading: "Configure auth embarcada"
Body: "Este app gerencia operadores próprios via @aioson/auth-sdk em modo EMBEDDED. Configure a primeira conta admin."

Toggle: "Provisionar tabelas de auth no DB do app (recomendado)"
  - Quando ON: cria tabelas `aioson_auth_*` no DB do app (Phase 6)

Input: "Email do primeiro admin" (default = email do owner)
Input: "Senha temporária" (gerada automaticamente ou owner define)
Helper: "O admin recebe email com link de reset (TTL 15min) ou owner aciona reset manualmente via tab Settings depois."

[← Voltar pra Envs]  [Cancel]  [Avançar pra Review →]
```

### Screen 9 — `/install/[marketplace-slug]/step-4` (Review)

**Layout:** Mesmo wizard shell.

```
Heading: "Revisão final"
Body: "Confirme antes de executar a instalação."

Summary card:
  App: Atendimento v1.2.3 (de marketplace)
  URL: atendimento.cliente.com
  Envs: 8 variáveis configuradas (2 sensíveis ●)
  Auth embedded: enabled (admin: j***@gmail.com)
  Estimativa de recursos: 768 MB RAM, 1 core, ~500 MB disco

Warning callout (se DNS warning ativo): "DNS ainda não propagou. Cert TLS pode falhar inicialmente — será retentado em background."

[← Voltar]  [Cancel]  [▶ Confirmar e instalar]
```

### Screen 10 — `/install/[id]/stream` (Live logs durante install)

**Layout:** Full-screen terminal-like pane (ou main content area dedicada).

```
Header sticky:
  Installing: Atendimento v1.2.3
  Started 0:12 ago
  [● step: npm ci]
  [Cancel install — typed confirm]

Terminal pane:
  [step:download status:done elapsed:8s]   Tarball baixado e checksum verificado.
  [step:extract status:done elapsed:3s]    Arquivos extraídos em /opt/aioson/play-online/apps/atendimento.
  [step:npm status:progress elapsed:42s]   Installing dependencies... (progress bar)
  ...
```

Cada event line:
- Timestamp + step + status + elapsed (skill mono font)
- Color tag per status: progress (`--info`), done (`--app-running`), error (`--danger`), warning (`--warning`)

**Sucesso final:**
- Step "ready" verde
- Toast notification: "✅ Atendimento publicado em https://atendimento.cliente.com"
- Auto-redirect pra `/apps/atendimento` after 3s

**Falha:**
- Step com `--danger`
- Action options pane: [Retry com cache limpo] [Rollback completo] [Abrir SSH manual]

### Screen 11 — `/settings` (general / dns-providers / security)

**Layout:** Mesmo shell. Tabs no topo:

```
[General] [DNS Providers] [Security]
```

#### Tab: General
- Owner email (read-only, do aioson.com)
- VPS hostname (read-only)
- Play Online version + button "Verificar updates"
- Locale: select pt-BR / en
- Theme default: select Light / Dark / System
- Logout button

#### Tab: DNS Providers
- Lista de providers configurados (Cloudflare, Route53, Hetzner)
- Cada row: provider name + status (configured/missing) + button Edit
- Button "+ Adicionar provider"
- Helper callout: "DNS-01 wildcard exige credenciais do provider. HTTP-01 funciona sem (cert por subdomínio)."

#### Tab: Security
- Bearer aioson.com session info: emitted at, expires_at, last_seen
- Button "Rotacionar shared secret da API interna" (typed-confirm)
- Placeholder 2FA (disabled v1): "2FA TOTP — em breve"
- Placeholder CAPTCHA (disabled v1): "Rate limit e CAPTCHA do painel — em breve"

## Component map

| Component | Origem | Variants | States |
|---|---|---|---|
| `Button` | Skill | primary, secondary, ghost, danger | default, hover, focus, active, disabled, loading |
| `Input` | Skill | text, number, email, password, search | default, focus, error, disabled |
| `Select` | Skill | single, multi | default, open, focus, disabled |
| `Card` | Skill | default, hover | default, hover, selected |
| `Badge` | Skill | status (6 lifecycle colors), semantic (info/warning/danger) | static |
| `StatusDot` | Skill | 8x8, 12x12, 16x16 | 6 lifecycle colors + neutral |
| `Toast` | Skill | success, info, warning, error | enter, idle, exit (auto-dismiss 5s) |
| `Modal` | Skill | default, danger (typed-confirm) | open, closing |
| `Callout` | Skill | info, warning, danger, success | static |
| `Table` | Skill | compact, default | default, hover, selected row |
| `CodeBlock` | Skill | mono, with-copy | default, copied (1s flash) |
| `ShellLayout` | **🆕 New** | (sidebar+topbar+content) | responsive (drawer mobile, fixed desktop) |
| `Sidebar` | **🆕 New** | (5 items) | items: default, hover, active |
| `Topbar` | **🆕 New** | (logo + hostname + controls) | sticky, scrollable hostname truncate |
| `UserMenu` | **🆕 New** | (dropdown w/ logout) | closed, open |
| `LocaleSwitcher` | **🆕 New** | (button toggle pt-BR/en) | default, hover |
| `ThemeToggle` | **🆕 New** | (button) | light icon, dark icon, system |
| `AppStatusCard` | **🆕 New** (signature) | (main, error variant) | default, hover, error border |
| `WizardProgressIndicator` | **🆕 New** | (horizontal steps 1-4) | step states: future, current, past |
| `EnvFormGenerator` | **🆕 New** | (form generator) | per-field states (default/focus/error/sensitive-masked) |
| `DnsValidationFeedback` | **🆕 New** | (3 states box) | success, warning, error |
| `LiveLogPane` | **🆕 New** | (terminal-like SSE) | streaming, paused, ended |
| `ErrorRecoveryCard` | **🆕 New** (Phase 4) | (3-option card) | idle, retrying, rolling-back |
| `WizardCancelConfirm` | **🆕 New** (Phase 4) | (modal typed-confirm) | pre-confirm (instant), post-confirm (cleanup warning) |
| `InstallTerminal` | **🆕 New** (Phase 4) | (extends LiveLogPane) | streaming + step progress header + elapsed timer |

**Reutilização rule:** componentes 🆕 são construídos USANDO tokens + base components do skill. Nenhum 🆕 introduz hex/spacing/typography fora do contrato.

## Phase 4 refinement — wizard UX behaviors (2026-05-25)

### ErrorRecoveryCard (novo componente — architect D4-2 error state)

Aparece na tela `/install/[id]/stream` quando `step = error`:

```
┌─────────────────────────────────────────────────────────────────┐
│ ⚠ Install falhou no step: npm ci                                 │
│ Error: npm ERR! code ENOENT...                                   │
│                                                                   │
│ ┌──────────────┐  ┌──────────────────┐  ┌───────────────────┐   │
│ │ ↻ Retry      │  │ ✕ Rollback       │  │ >_ Abrir SSH      │   │
│ │ com cache    │  │ completo         │  │ manual            │   │
│ │ limpo        │  │                  │  │                   │   │
│ │              │  │ Remove tudo que  │  │ ssh aioson@       │   │
│ │ Tenta de     │  │ foi criado       │  │ host.com          │   │
│ │ novo sem     │  │ neste install    │  │                   │   │
│ │ node_modules │  │                  │  │ [Copy command]    │   │
│ └──────────────┘  └──────────────────┘  └───────────────────┘   │
│                                                                   │
│ Tentativa 1/3. Após 3 falhas, rollback será obrigatório.        │
└─────────────────────────────────────────────────────────────────┘
```

- Cards são clicáveis (full-card button pattern)
- Retry: borda `--accent`, ícone refresh
- Rollback: borda `--danger`, ícone X
- SSH: borda `--text-secondary`, ícone terminal + copy button interno
- Retry counter: text muted abaixo dos cards ("Tentativa N/3")
- Após 3 retries: Retry card fica `disabled` + tooltip "Limite atingido"

### WizardCancelConfirm (cancel UX — BR-IW-10/11)

**Pré-confirm (steps url/envs/auth/review):**
- Click "Cancelar" → modal simples: "Cancelar instalação? Nenhum dado foi gravado ainda."
- Buttons: [Voltar ao wizard] [Confirmar cancelamento]
- Sem typed-confirm (zero side-effects)

**Pós-confirm (step `installing`):**
- Click "Cancelar instalação" → modal danger: "Cancelar instalação em andamento? O sistema tentará limpar o que já foi criado (best-effort). Em alguns casos pode restar dados parciais."
- Typed-confirm: "Digite `cancelar` para confirmar"
- Buttons: [Voltar] [Cancelar install] (danger variant)
- Durante cleanup: modal mostra spinner + "Limpando... PM2 stop → remove dir → release port → unbind domain"

### Session resume (BR-IW-14 — idempotência do wizard)

- Owner fecha browser e reabre → redireciona ao último step válido da session
- UI mostra callout info no topo: "Você tem uma instalação em andamento. Continuando de onde parou."
- Button secundário no callout: "Descartar e começar de novo" (cancel the stale session)
- Sessions abandonadas (>24h) marcam `cancelled` automaticamente → owner não vê a session stale

### InstallTerminal (extends LiveLogPane)

Diferenças do `LiveLogPane` genérico (que existe no `/apps/[slug]/logs`):
- **Step progress header:** barra horizontal de steps do pipeline (`download → extract → npm → build → migrate → env → pm2 → caddy → health`), cada step com dot colorido (done=green, current=blue pulse, future=gray, error=red)
- **Elapsed timer:** `0:00` ticking ao lado do header
- **Cancel button inline** (não no footer — sticky no header pra estar sempre acessível)
- **Auto-scroll:** default ON (unlike LiveLogPane where it's opt-in)
- **Success redirect:** após 3s exibe toast + redirect `/apps/[slug]`

## Responsive rules

| Breakpoint | Behavior |
|---|---|
| <640px (mobile) | Sidebar vira drawer hamburger; topbar continua visível; cards stack 1col; tables scroll horizontal; wizard cards full-width |
| 640–1024px (tablet) | Sidebar drawer ou visible (toggle); cards 2col; tables responsive |
| >1024px (desktop) | Sidebar fixed visible w-64; cards 3col; tables full table; padding-6 |
| >1440px (wide) | max-w-7xl centered; mais espaço lateral |

**Mobile-first:** todas as telas são desenhadas mobile primeiro. Desktop é enhancement, não default.

## Accessibility

- **Keyboard navigation:** todos os interactive elements alcançáveis via Tab. Skip-to-content link no topo.
- **Focus rings:** 2px solid `--accent` em outline (outline-offset: 2px). Visível em dark e light themes.
- **Semantic HTML:** `<main>`, `<nav>`, `<aside>`, `<header>`, `<article>` usados conforme estrutura.
- **ARIA labels:** botões com icon-only têm `aria-label`. Status badges têm `aria-live="polite"` quando mudam dinamicamente.
- **Color contrast WCAG AA mínimo:** todos os pares text/background validados (skill tokens já são compatíveis; lifecycle colors no body precisam ser checados em hover/disabled states).
- **`prefers-reduced-motion`:** todas animações respeitam — sem motion se preferido.
- **Form labels:** input labels visíveis (não placeholder-only).
- **Error states:** mensagens descritivas, não apenas border red. Atribuídas via `aria-describedby`.

## Motion & interactions

Subtle. Skill ships com motion rules implícitas — todas as animações respeitam `prefers-reduced-motion`.

- Card hover: `background` 100ms ease
- Modal: fade-in + scale 0.96→1 em 200ms ease-out
- Toast: slide-in da direita em 200ms; dismiss em 150ms
- Wizard progress indicator: smooth color transition 250ms quando step muda
- LiveLog auto-scroll: smooth (não jump) when novo line chega
- LoadingSpinner: rotação 800ms linear infinite
- Loading skeleton: shimmer 1.4s ease-in-out infinite

**NÃO usar:**
- Parallax
- Hero animations decorativas
- Scroll-driven reveals
- Particle effects
- Logo animations decorativas

Produto é B2B SaaS, não landing page.

## Empty states (não esquecer)

| Tela | Empty state messaging |
|---|---|
| `/apps` (0 apps) | Card grande "Você ainda não instalou nenhum app — escolha um do marketplace" + CTA |
| `/apps/[slug]` Logs tab (sem logs ainda) | "Sem logs ainda. Inicie o app pra ver output em tempo real." |
| `/apps/[slug]` Env tab (sem envs) | "Este app não tem variáveis configuradas. Adicione via '+ Adicionar variável'." |
| `/settings/dns-providers` (vazio) | Card "Nenhum DNS provider configurado. Adicione um pra usar wildcard certs (recomendado pra ≥ 3 subdomínios)." |

## Quality checks self-applied

**Swap test:** Se trocar Inter por Roboto/Open Sans, ainda parece Play Online? **Sim** — a identidade tá nos tokens (lifecycle 6-step + GitHub-dark + green accent reserved), não apenas na typo.

**Squint test:** Hierarquia sobrevive ao blur? **Sim** — AppStatusCard tem 3 zonas claras (header com badge, URL clicável central, actions bottom). Topbar/sidebar/content delineados por borders.

**Signature test:** 5 decisões únicas?
1. `AppStatusCard` integra process status + URL pública + cert TLS status em 1 componente
2. Light mode default (B2B dev-facing) com dark opt-in (skill é dark-first)
3. Lifecycle 6-step status maps direto a App.status (sem cores inventadas)
4. Wizard 4-step com SSE live logs (não modal — página própria com URL)
5. Sidebar com apenas 5 items (não 10+ como cPanel)

**Anti-generic (produto):**
- AppStatusCard signature ✓
- Token contract herda skill + delta explícito ✓
- Borders visíveis 1px (não glass) ✓
- Lifecycle colors mapeadas (não arbitrárias) ✓

## Handoff notes pra @dev (Phase 3 + 4)

1. **Stack:** Next.js 15 App Router + Tailwind 4 + shadcn/ui. Tokens do skill viram CSS custom properties em `app/globals.css`.
2. **shadcn/ui customization:** componentes base instalados via shadcn CLI; cada componente sobrescrito pra usar tokens do skill (`bg-card` em vez de `bg-white`, etc.).
3. **Theme persistence:** `next-themes` (defacto). Default `light`. Cookie + localStorage pra evitar flash.
4. **i18n:** `next-intl` ou native — espelhar estrutura `messages/{pt-BR,en}.json` do Play desktop.
5. **SSE pra LiveLog:** `EventSource` nativo browser + Next.js Route Handler servindo SSE.
6. **Form generator (`EnvFormGenerator`):** receive parsed `.env.example` + `app-config.yaml::data_bindings` schema; renderiza dinâmico via React Hook Form + Zod schemas gerados.
7. **AppStatusCard:** componente isolado pra teste; recebe `App` + `AppDomain` + `AppRuntime` via props. Stories Storybook obrigatórias (se Storybook for usado).
8. **Acessibilidade:** axe-core + Lighthouse no CI; bloqueia merge com violations sev=critical.
9. **Empty states:** todos as 4 telas no map acima precisam empty state designado — `@dev` NÃO improvisa.
10. **Não reusar shell desktop:** `src/shell/`, `src/shell/components/dock.tsx`, `taskbar`, `app-switcher`, etc. NÃO vêm pro painel online. Estrutura nova.

## Gate B status (UX)

Design pass cobre 11 telas das Phases 3+4. Tokens herdados + 9 componentes novos especificados. Empty states + responsive rules + a11y + motion documentados.

**Ready pra handoff:** Sim. @dev (Lane 2) pode começar Phase 3 coding usando este spec. Mockups Figma NÃO requeridos pelo workflow (Markdown spec + token references é suficiente pra SaaS dev-facing).

Light mode adaptation do skill: este spec **declara** light como default e como tokens light são usados; nenhuma mudança no SKILL.md em si requerida (skill já suporta light via `data-theme="light"`).

---

> **Gate B (UX/UI):** Design approved — @dev pode começar Lane 2 Phase 3 implementation.

## Reference sources

- `.aioson/installed-skills/aioson-play-os-ui/SKILL.md` + references/{design-tokens,components,patterns}.md
- `.aioson/context/prd-aioson-play-online.md` § Visual identity
- `.aioson/context/architecture-aioson-play-online.md` § Handoff section pra @ux-ui
- `.aioson/plans/aioson-play-online/plan-panel-ui-core.md` (Phase 3)
- `.aioson/plans/aioson-play-online/plan-install-wizard.md` (Phase 4)
