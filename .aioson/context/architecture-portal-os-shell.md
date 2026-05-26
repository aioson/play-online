# Plano — Portal Dashboard com OS Shell (híbrido iOS + Desktop)

> Transformar o portal `dominio.com/dashboard` em um mini-OS no browser, reutilizando a arquitetura de janelas/dock/taskbar do aioson-play desktop (Tauri), adaptado para web.

## 1. Conceito: o que estamos construindo

Um **web shell** que roda dentro do browser mas se comporta como um sistema operacional:

```
┌─ Taskbar ──────────────────────────────────────────────────────────────┐
│ [A] Empresa  │  ▣ Atendimento   ▣ Vendas CRM  │         ⌘K  🌙  [JV]│
├────────────────────────────────────────────────────────────────────────┤
│                                                                        │
│   ┌── App Window ─── ● ● ● ────── Atendimento · v1.0 ── ⋯ ──┐       │
│   │                                                           │       │
│   │           (iframe: atendimento.dominio.com)               │       │
│   │                                                           │       │
│   │                                                           │       │
│   └───────────────────────────────────────────────────────────┘       │
│                                                                        │
│                                                                        │
├────────────────────────────────────────────────────────────────────────┤
│                 ┌─── Dock ───────────────────────┐                     │
│                 │ [📊] [💬] [🛒] [📈] │ [+] [⚙] │                     │
│                 │  ·         ·                    │                     │
│                 └────────────────────────────────┘                     │
└────────────────────────────────────────────────────────────────────────┘
```

**Híbrido iOS + Desktop:**
- **iOS**: grid de ícones (dock), animações suaves, gestos touch, visual limpo
- **macOS**: window chrome com traffic lights (●●●), drag & resize
- **Windows 11**: snap zones (metade, terço, quadrante), Alt+Tab
- **Browser**: tab bar no taskbar (como Chrome tabs), URL bar por janela

**Diferença do desktop (Tauri):**
- Sem drag region nativo (Tauri) → drag via JS (mousedown + mousemove)
- Sem resize nativo → CSS `resize` + drag handles nos cantos
- Responsivo: mobile = tela cheia por app (sem janelas flutuantes)
- Sem `data-tauri-drag-region` → substituir por `onPointerDown` drag handler

## 2. O que reutilizar do aioson-play desktop

### Reutilizar INTEGRALMENTE (copiar + adaptar):

| Módulo desktop | Path desktop | Adaptação web |
|---|---|---|
| `ShellState` (reducer) | `src/shell/shell-state.ts` | Remover refs a Tauri window API |
| `ShellTypes` | `src/shell/shell-types.ts` | Simplificar `ShellWindowKind` para apps portal |
| `SnapZones` (geometria) | `src/shell/snap-zones.ts` | Usar `window.innerWidth/Height` em vez de Tauri |
| `shell.css` (1770 linhas) | `src/shell/shell.css` | Remover `-webkit-app-region: drag`, adaptar viewport |
| Design tokens | `aioson-play-os-ui/references/design-tokens.md` | Já parcialmente aplicado no `globals.css` |

### Reescrever para web (mesma UX, sem Tauri):

| Componente | Motivo |
|---|---|
| `AppWindow` | Drag via JS, sem Tauri drag region |
| `Taskbar` | Sem native window controls (maximize/minimize do OS) |
| `Dock` | Sem `getCurrentWindow()` Tauri |
| `Workspace` | Container com snap zone detection via mouse position |
| `AppRuntimeView` | Mesmo iframe pattern, sem spawn de processo |

### NÃO reutilizar:

| Módulo | Motivo |
|---|---|
| Tauri IPC commands | Específico do desktop |
| `spawnAppRuntime` | Apps já estão rodando via PM2 |
| `DraftPreviewWindow` | Tauri WebviewWindow nativo |
| Federation/sync | Específico do desktop |

## 3. Arquitetura do Shell State

```typescript
// Portal shell state — adapter do desktop para web
interface PortalShellState {
  windows: PortalWindow[];
  nextZIndex: number;
  commandPaletteOpen: boolean;
  dockVisible: boolean;
  activeWindowId: string | null;
}

interface PortalWindow {
  id: string;                    // "app:atendimento", "dashboard"
  kind: 'app' | 'dashboard';
  slug: string;
  title: string;
  icon?: string;
  color?: string;
  appUrl: string;
  bounds: { x: number; y: number; width: number; height: number };
  isMinimized: boolean;
  isMaximized: boolean;
  snapZone: SnapZone | null;
  restoreBounds: Bounds | null;
  zIndex: number;
}

type PortalShellAction =
  | { type: 'open-window'; slug: string; title: string; appUrl: string; icon?: string; color?: string }
  | { type: 'close-window'; id: string }
  | { type: 'focus-window'; id: string }
  | { type: 'minimize-window'; id: string }
  | { type: 'maximize-window'; id: string }
  | { type: 'move-window'; id: string; bounds: Bounds }
  | { type: 'snap-window'; id: string; zone: SnapZone }
  | { type: 'toggle-command-palette' }
  | { type: 'close-all-windows' };
```

## 4. Componentes a criar

### 4.1 Shell Root (`components/shell/ShellRoot.tsx`)
- Provider do estado (useReducer)
- Renderiza: Taskbar + Workspace + Dock
- Gerencia z-index, foco, snap zones

### 4.2 Taskbar (`components/shell/Taskbar.tsx`)
- Fixo no topo, 40px, glassmorphic
- Layout: Logo | Tabs dos apps abertos | Spacer | Command palette + Theme + Avatar
- Tabs: clique = foco, middle-click = fechar, drag = reordenar
- Avatar: iniciais do usuário + dropdown (como o UserAvatar atual)

### 4.3 Workspace (`components/shell/Workspace.tsx`)
- Área entre taskbar e dock
- Contém os `AppWindow` posicionados absolutamente
- Empty state: grid de ícones estilo iOS (atalhos para abrir apps)
- Detecta mouse position para snap zone preview

### 4.4 AppWindow (`components/shell/AppWindow.tsx`)
- Chrome: header 36px com traffic lights (●●●) + título + versão
- Traffic lights: vermelho (fechar), amarelo (minimizar), verde (maximizar)
- Drag: header inteiro é draggable (pointer events JS)
- Resize: handles nos 4 cantos + 4 bordas
- Snap: arrasta para borda da tela → preview zone → solta = snap
- Conteúdo: `<iframe>` do app
- Min size: 420×280

### 4.5 Dock (`components/shell/Dock.tsx`)
- Fixo no bottom center, glassmorphic (único blur do sistema)
- Grid de ícones de apps instalados (44px, rounded-square)
- Hover: scale 1.08 + translateY -2px (efeito macOS magnify lite)
- Running dot: verde se rodando, ausente se parado
- Separador: apps | utilitários (+ Novo app, ⌘K, ⚙ Admin)
- Auto-hide quando janelas abertas (como desktop)
- Peek trigger: chevron na borda inferior

### 4.6 CommandPalette (`components/shell/CommandPalette.tsx`)
- Trigger: Ctrl+K / Cmd+K
- Modal 640px centered, input + lista de ações
- Ações: abrir app, ir pro dashboard, abrir admin, trocar tema
- Keyboard nav: ↑↓ seleciona, Enter abre, Esc fecha

### 4.7 SnapPreview (`components/shell/SnapPreview.tsx`)
- Overlay translúcido com accent color mostrando onde a janela vai encaixar
- 11 snap zones (como desktop): half, third, quadrant, maximize

### 4.8 iOS Home Grid (`components/shell/HomeGrid.tsx`)
- Visível quando nenhuma janela aberta (workspace empty state)
- Grid de ícones grandes (64px) estilo iPad
- Click no ícone → abre janela do app
- Widget cards compactos abaixo dos ícones (métricas resumidas)

## 5. CSS: reutilizar `shell.css` do desktop

O desktop tem 1770 linhas de CSS para o shell. Vou portar as classes essenciais:

```css
/* Classes a portar do desktop (shell.css) */
.os-shell         /* root container, gradient bg */
.os-taskbar       /* top bar, glassmorphic */
.os-workspace     /* content area */
.os-app-window    /* floating window */
.os-window-header /* drag handle + traffic lights */
.os-control       /* traffic light buttons */
.os-dock          /* bottom dock, blur */
.os-dock-icon     /* app icon tile */
.os-snap-preview  /* snap zone overlay */
.os-snap-layouts  /* snap options popover */
.os-command-palette /* Cmd+K modal */
```

**Mudanças do desktop → web:**
- Remover `-webkit-app-region: drag` (Tauri-only)
- Remover `data-tauri-drag-region` refs
- `height: calc(100vh - 40px)` para workspace (viewport CSS vs Tauri window)
- Touch events para mobile (pointer events unificados)

## 6. Responsividade

| Breakpoint | Comportamento |
|---|---|
| `≥1024px` (desktop) | Janelas flutuantes com drag/snap/resize, dock no bottom |
| `768–1023px` (tablet) | Janelas maximized por padrão, sem drag, dock lateral |
| `<768px` (mobile) | Tela cheia sempre, sem janelas, tabs no topo, swipe entre apps |

## 7. Fases de implementação

### Fase 1 — Shell skeleton + window management (fundação)
**Objetivo:** Shell funcional com janelas flutuantes.

| # | Tarefa | Estimativa |
|---|---|---|
| 1.1 | `ShellState` — reducer portado do desktop (sem Tauri) | 1 sessão |
| 1.2 | `ShellRoot` — provider + render de windows | 0.5 sessão |
| 1.3 | `AppWindow` — chrome + traffic lights + iframe | 1 sessão |
| 1.4 | Drag handler (JS pointer events) | 1 sessão |
| 1.5 | Portar `shell.css` do desktop (classes essenciais) | 1 sessão |

**Entregável:** Clicar num app abre uma janela flutuante com iframe, drag funciona.

### Fase 2 — Taskbar + Dock
**Objetivo:** Navegação completa.

| # | Tarefa | Estimativa |
|---|---|---|
| 2.1 | `Taskbar` — tabs de apps abertos + avatar + dropdown | 1 sessão |
| 2.2 | `Dock` — ícones de apps instalados + auto-hide | 1 sessão |
| 2.3 | `DockPeekTrigger` — chevron revelar dock | 0.5 sessão |
| 2.4 | Integrar avatar/dropdown existente no taskbar | 0.5 sessão |

**Entregável:** Taskbar com tabs, dock com ícones, clicar abre janela.

### Fase 3 — Snap zones + resize
**Objetivo:** Multitasking produtivo.

| # | Tarefa | Estimativa |
|---|---|---|
| 3.1 | `SnapZones` — geometria portada do desktop | 0.5 sessão |
| 3.2 | Edge detection no drag handler | 0.5 sessão |
| 3.3 | `SnapPreview` — overlay translúcido | 0.5 sessão |
| 3.4 | Snap layouts popover (botão maximize) | 0.5 sessão |
| 3.5 | Resize handles (4 cantos + 4 bordas) | 1 sessão |

**Entregável:** Arrastar janela para borda = snap. Resize funciona.

### Fase 4 — Command palette + keyboard shortcuts
**Objetivo:** Power user productivity.

| # | Tarefa | Estimativa |
|---|---|---|
| 4.1 | `CommandPalette` — Cmd+K modal | 1 sessão |
| 4.2 | Keyboard shortcuts (Alt+Tab, Cmd+W, etc.) | 0.5 sessão |
| 4.3 | App switcher (Alt+Tab overlay) | 0.5 sessão |

**Entregável:** Cmd+K abre palette, Alt+Tab troca apps.

### Fase 5 — iOS home grid + widget dashboard
**Objetivo:** A visão completa do dashboard.

| # | Tarefa | Estimativa |
|---|---|---|
| 5.1 | `HomeGrid` — ícones estilo iPad quando workspace vazio | 1 sessão |
| 5.2 | Widget cards compactos no home grid | 0.5 sessão |
| 5.3 | Animação de abertura (ícone → janela, estilo iOS) | 0.5 sessão |

**Entregável:** Workspace vazio mostra grid de ícones. Clique abre janela com animação.

### Fase 6 — Responsividade mobile
**Objetivo:** Funcionar em tablets/celular.

| # | Tarefa | Estimativa |
|---|---|---|
| 6.1 | Mobile: tela cheia por app, swipe entre tabs | 1 sessão |
| 6.2 | Tablet: janelas maximized por padrão | 0.5 sessão |
| 6.3 | Touch gestures (pinch, swipe) | 0.5 sessão |

### Fase 7 — Polish + dark mode
**Objetivo:** Acabamento profissional.

| # | Tarefa | Estimativa |
|---|---|---|
| 7.1 | Glassmorphic effects (dock blur, taskbar blur) | 0.5 sessão |
| 7.2 | Animações (open/close/minimize/maximize) | 0.5 sessão |
| 7.3 | Dark mode completo (desktop é dark-first) | 0.5 sessão |
| 7.4 | Loading states (iframe loading, app starting) | 0.5 sessão |

## 8. Exemplo visual do fluxo

### Estado 1: Home (nenhuma janela aberta)
```
┌─ AIOSON Empresa ──────────────────────────────── ⌘K 🌙 [JV] ─┐
│                                                                 │
│                                                                 │
│              ┌──────┐  ┌──────┐  ┌──────┐                      │
│              │  💬  │  │  🛒  │  │  📈  │                      │
│              │Atend.│  │Vendas│  │  BI  │                      │
│              └──────┘  └──────┘  └──────┘                      │
│                                                                 │
│              ┌──────┐  ┌──────┐                                │
│              │  🤖  │  │  📝  │                                │
│              │AI Chat│  │ Test │                                │
│              └──────┘  └──────┘                                │
│                                                                 │
│          ┌─────────────────────────────────┐                   │
│          │ Test App  │  Notas: 3  Status OK│  (widget card)    │
│          └─────────────────────────────────┘                   │
│                                                                 │
│         ┌──────────────────────────────────────┐               │
│         │ [💬] [🛒] [📈] [🤖] [📝] │ [+] [⚙] │               │
│         └──────────────────────────────────────┘               │
└─────────────────────────────────────────────────────────────────┘
```

### Estado 2: Uma janela aberta (snap right-half)
```
┌─ AIOSON │ ▣ Atendimento ─────────────────────── ⌘K 🌙 [JV] ─┐
│                    │                                            │
│                    │ ┌─ ● ● ● ── Atendimento ── ⋯ ──┐        │
│    (home grid      │ │                               │        │
│     reduzido)      │ │      (iframe app)             │        │
│                    │ │                               │        │
│    ┌───┐ ┌───┐    │ │                               │        │
│    │💬│ │🛒│    │ │                               │        │
│    └───┘ └───┘    │ │                               │        │
│                    │ └───────────────────────────────┘        │
│                    │                                            │
└─────────────────────────────────────────────────────────────────┘
```

### Estado 3: Duas janelas (split 50/50)
```
┌─ AIOSON │ ▣ Atendimento  ▣ Vendas CRM ──────── ⌘K 🌙 [JV] ─┐
│                                                                 │
│ ┌─ ● ● ● ─ Atendimento ─┐ ┌─ ● ● ● ─ Vendas CRM ────┐      │
│ │                         │ │                           │      │
│ │     (iframe app 1)      │ │     (iframe app 2)        │      │
│ │                         │ │                           │      │
│ │                         │ │                           │      │
│ │                         │ │                           │      │
│ └─────────────────────────┘ └───────────────────────────┘      │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

## 9. Riscos e mitigações

| Risco | Mitigação |
|---|---|
| Performance com muitos iframes | Limite de 6 janelas simultâneas; minimizar descarrega iframe |
| Cross-origin iframe restrictions | Produção: subdomínios com wildcard cookie, sem bloqueio. Dev: localhost ports |
| Drag/resize janky no browser | `requestAnimationFrame` + `will-change: transform` |
| Touch vs mouse conflicts | Pointer Events API (unifica mouse + touch + pen) |
| Mobile não suporta janelas | Fallback: tela cheia + swipe entre tabs |
| iframe rouba foco do keyboard | `pointer-events: none` no iframe durante drag |

## 10. Comparação desktop ↔ web shell

| Feature | Desktop (Tauri) | Web (Portal) |
|---|---|---|
| Window drag | `data-tauri-drag-region` | JS pointer events |
| Window resize | Native window API | CSS + drag handles |
| Snap zones | Tauri window bounds API | `window.innerWidth` + mouse pos |
| App rendering | iframe (by choice) | iframe (same) |
| Process spawn | Tauri IPC → Node child_process | PM2 (já rodando) |
| Dock blur | Native compositor | `backdrop-filter: blur()` |
| Cmd+K | Tauri global shortcut | `addEventListener('keydown')` |
| Alt+Tab | Tauri + JS | Pure JS |
| Multi-window | Multiple Tauri WebviewWindow | Multiple DOM iframes |

**Bottom line:** 90% do código visual e 70% da lógica de estado são portáveis. A diferença é só a camada de I/O (Tauri API → Browser API).

## 11. Resultado final esperado

O portal `dominio.com/dashboard` se torna um **web OS** onde:
1. Funcionários abrem e usam apps como se fossem programas num computador
2. Multitasking real: 2-3 apps lado a lado com snap zones
3. Dock com ícones coloridos (iOS feel) e running dots
4. Cmd+K para navegar rápido (power users)
5. Avatar com iniciais + dropdown
6. Responsivo: desktop = janelas, tablet = maximized, mobile = fullscreen
7. Theme toggle: dark (default OS) e light
8. Same CSS do desktop (aioson-play-os-ui) → visual consistente entre desktop e web
