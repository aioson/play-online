---
phase: 3
slug: panel-ui-core
status: qa_approved
started: 2026-05-23
ready_for_qa_at: 2026-05-23
qa_approved_at: 2026-05-23
depends_on: [runtime-core]
parallelizable_with: [caddy-proxy]
slices_completed: [27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38]
slices_total: 12
---

# Phase 3 — `panel-ui-core`

## Scope

Painel admin web em Next.js (App Router) com auth Bearer aioson.com + dashboard de apps + per-app actions. Esta fase entrega o **CORE** do painel — wizard de instalação (que é UI também) vive em Phase 4 porque depende de Caddy (Phase 2) já pronto.

**Inclui:**
- Next.js 15 (App Router) + shadcn/ui + Tailwind
- Adaptação light mode do skill `aioson-play-os-ui` (coordenar com @ux-ui)
- FirstRun + Login Bearer aioson.com + handling de aioson.com inacessível
- Dashboard `/apps` com lista + status live + per-app actions
- Logs view paginado
- Edit `.env` UX
- i18n pt-BR + en
- Modo degradado quando aioson.com está fora

**Não inclui:**
- Wizard de instalação → Phase 4
- 2FA / CAPTCHA → deferred (decisão @architect/@product)

## Entities (novas)

| Entity | Propósito | Campos críticos |
|---|---|---|
| `OwnerSession` | Bearer aioson.com cifrado em repouso + estado de sessão | `owner_user_id`, `bearer_encrypted` (AES-256-GCM), `expires_at`, `last_seen`, `revoked_at?` |

## User flows cobertos (do PRD)

- Flow 1 step 4-6 (Hostinger 1-click: FirstRun + login)
- Flow 2 step 5 (VPS genérico: mesmo FirstRun)
- Per-app actions (start/stop/restart/logs/uninstall/edit-env) — UI sobre API interna da Phase 1

## Acceptance criteria (binários)

- **AC-PUC-01:** Rota `/` redireciona pra `/firstrun` se `Installation.aioson_play_id` é null; senão pra `/login` (se sem session) ou `/apps` (autenticado).
- **AC-PUC-02:** `/firstrun` mostra formulário "Cadastre seu Play Online — login com aioson.com"; submit chama aioson.com `POST /api/app-auth/token`; Bearer salvo cifrado em `OwnerSession` + cookie httpOnly Secure SameSite=Lax; cria `Installation` row no DB com `aioson_play_id` UUID v7 + `owner_user_id`.
- **AC-PUC-03:** Tentativa de logar com conta DIFERENTE do owner registrado mostra página `OwnershipRejection` (espelho do desktop) explicando que outro owner já reivindicou este Play Online.
- **AC-PUC-04:** Se aioson.com inacessível (timeout 30s ou status 5xx): página `/login` mostra mensagem "aioson.com indisponível — tente novamente em alguns minutos"; **NÃO trava nem trava painel**; owner já logado continua acessando dashboard offline (Bearer cached não-expirado).
- **AC-PUC-05:** Bearer expirado (TTL aioson.com): handler global de 401 captura, força re-login transparente sem perder estado da página; se aioson.com inacessível durante re-login, mostra modal degradado.
- **AC-PUC-06:** `/apps` lista todos apps (consulta API interna da Phase 1 em `/api/internal/apps`); status live com auto-refresh a cada 5s (Server-Sent Events ou polling); badges visuais: `running` (verde), `installing` (azul), `error` (vermelho), `stopped` (cinza), `http-only-fallback` (amarelo).
- **AC-PUC-07:** Per-app actions na card: Start, Stop, Restart, View Logs, Edit `.env`, Uninstall. Uninstall exige typed confirm (digitar slug do app — pattern do desktop).
- **AC-PUC-08:** View Logs paginado (últimas 1000 linhas + scroll virtual); filtro por nível (stdout/stderr); auto-scroll opt-in; download .txt; fonte: arquivos do `pm2-logrotate`.
- **AC-PUC-09:** Edit `.env` mostra form pré-preenchido (campos não-secretos visíveis; secretos mascarados com botão "revelar"); Save dispara `pm2 restart <slug>` automaticamente; warning se app está rodando.
- **AC-PUC-10:** i18n pt-BR (default) + en com paridade igual ao Play desktop (`react-i18next` ou Next.js built-in i18n routing).
- **AC-PUC-11:** Light mode default; toggle no header persistido em cookie + localStorage; skill `aioson-play-os-ui` adaptada com tokens light.
- **AC-PUC-12:** Logout: revoga `OwnerSession.revoked_at`, limpa cookie, redireciona `/login`. **NÃO** destroi `Installation` (owner pode logar de novo — installation_state é permanente).
- **AC-PUC-13:** Header mostra: ícone Play Online + nome do VPS hostname + user menu (com email do owner + logout + locale switcher + theme toggle).
- **AC-PUC-14:** Sidebar de navegação esquerda: Apps (default), Settings, Logs (global Play Online), Marketplace (link externo aioson.com).
- **AC-PUC-15:** Empty state da dashboard `/apps` quando 0 apps instalados: card grande "Você ainda não instalou nenhum app — escolha um do marketplace" com botão CTA pro `/install` (que abre o wizard da Phase 4).

## Implementation sequence

1. Setup Next.js 15 App Router + Tailwind + shadcn/ui
2. Tokens de tema (light + dark) do skill `aioson-play-os-ui` adaptado
3. Auth flow: FirstRun → Login → Session middleware
4. Dashboard `/apps` + status live
5. Logs view
6. Edit `.env` form com mask de secrets
7. i18n setup
8. Modo degradado aioson.com offline
9. Layout shell (sidebar + header + content)
10. Smoke: instalar manualmente 1 app via CLI (Phase 1) → dashboard mostra; clicar logs → vê output

## External dependencies

- Next.js 15 (App Router, RSC)
- shadcn/ui
- Tailwind CSS 4
- Prisma client (mesma DB da Phase 1)
- `cookie` / `iron-session` ou similar pra session encryption
- `next-i18next` ou Next.js built-in i18n
- aioson.com `POST /api/app-auth/token`

## Notes for @ux-ui

- **Skill `aioson-play-os-ui`**: hoje é dark-first com paleta navy + green accent + tipografia OS-like. Precisa derivada light:
  - Paleta light: navy fica accent escuro, fundo branco/off-white, accents verde mantidos
  - Tipografia: pode manter (provável Inter ou equivalente)
  - Componentes: cards, botões, badges, inputs precisam variants light
- **Referências mentais** registradas no PRD: Vercel Dashboard, Railway, Coolify, Fly.io, Hetzner Cloud Console. Estética B2B SaaS, NÃO OS-like.
- **Empty states** importantes — produto B2B de plataforma tem muitos momentos zero (zero apps, zero logs, primeira instalação)
- **Coordenar com Phase 4** — o wizard de instalação compartilha o shell layout

## Notes for @architect

- **Session storage**: cookie httpOnly contém só `session_id`; payload (Bearer encrypted) no DB. Aceitar?
- **API interna (Phase 1)**: painel chama via Server Component / Server Action; nunca expor `/api/internal/*` publicamente
- **2FA**: deferido. Quando implementar (slice futura), modelo TOTP via `otplib` é canônico

## Notes for @dev

- **Server Components first**: dashboard `/apps` é RSC com revalidate; ações são Server Actions
- **Tema toggle**: usar `next-themes` (defacto Next.js)
- **Logs streaming**: SSE via Next.js Route Handler; fallback polling
- **i18n keys**: replicar estrutura `src/i18n/messages/{locale}.json` do desktop pra reuso futuro

## Notes for @qa

- **aioson.com mocked down**: navegação dentro do painel não-trava; tentativa de login mostra mensagem clara.
- **Bearer expirado**: handler global captura 401 e força re-login sem perder estado.
- **2 owners diferentes na mesma installation**: segundo bloqueado com OwnershipRejection.
- **i18n**: paridade pt-BR/en (todos os keys presentes em ambos).
- **Light/dark**: toggle persiste após reload; sem flash de tema errado (SSR cookie-based).
- **Per-app actions**: start/stop/restart refletem status real do PM2 em ≤ 5s.
- **Uninstall**: typed confirm previne acidente.

## Reference sources (phase-specific)

- `.aioson/context/prd-aioson-play-online.md` § Visual identity
- `.aioson/skills/design/aioson-play-os-ui/SKILL.md` (a verificar — adaptação light)
- shadcn/ui docs: https://ui.shadcn.com/
- Next.js 15 App Router docs: https://nextjs.org/docs
