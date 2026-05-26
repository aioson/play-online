import type { OpenWindowInput, ShellState, ShellWindow, SnapZone, WindowBounds } from './shell-types.js';

export const initialShellState: ShellState = {
  windows: [],
  focusedWindowId: null,
  isCommandPaletteOpen: false,
  nextZIndex: 10,
};

export type ShellAction =
  | { type: 'open-window'; input: OpenWindowInput }
  | { type: 'close-window'; id: string }
  | { type: 'close-all-windows' }
  | { type: 'focus-window'; id: string }
  | { type: 'minimize-window'; id: string }
  | { type: 'maximize-window'; id: string }
  | { type: 'move-window'; id: string; bounds: WindowBounds }
  | { type: 'snap-window'; id: string; zone: SnapZone }
  | { type: 'toggle-command-palette'; open?: boolean };

const DEFAULT_BOUNDS: WindowBounds = { x: 96, y: 48, width: 920, height: 560 };

function getWindowId(input: Pick<OpenWindowInput, 'slug' | 'kind'>): string {
  return `${input.kind ?? 'app'}:${input.slug}`;
}

function createWindow(input: OpenWindowInput, index: number, zIndex: number): ShellWindow {
  const cascade = Math.min(index, 4) * 24;
  const restoreBounds: WindowBounds = {
    x: DEFAULT_BOUNDS.x + cascade,
    y: DEFAULT_BOUNDS.y + cascade,
    width: DEFAULT_BOUNDS.width,
    height: DEFAULT_BOUNDS.height,
  };

  return {
    id: getWindowId(input),
    kind: input.kind ?? 'app',
    slug: input.slug,
    title: input.title,
    subtitle: input.subtitle,
    appUrl: input.appUrl,
    icon: input.icon,
    color: input.color,
    status: input.status ?? 'running',
    bounds: restoreBounds,
    isMinimized: false,
    isMaximized: true,
    restoreBounds,
    zIndex,
  };
}

export function shellReducer(state: ShellState, action: ShellAction): ShellState {
  switch (action.type) {
    case 'open-window': {
      const id = getWindowId(action.input);
      const existing = state.windows.find((w) => w.id === id);

      if (existing) {
        const zIndex = state.nextZIndex;
        return {
          ...state,
          windows: state.windows.map((w) =>
            w.id === id ? { ...w, isMinimized: false, zIndex } : w,
          ),
          focusedWindowId: id,
          isCommandPaletteOpen: false,
          nextZIndex: zIndex + 1,
        };
      }

      const zIndex = state.nextZIndex;
      const win = createWindow(action.input, state.windows.length, zIndex);
      return {
        ...state,
        windows: [...state.windows, win],
        focusedWindowId: win.id,
        isCommandPaletteOpen: false,
        nextZIndex: zIndex + 1,
      };
    }

    case 'close-window': {
      const windows = state.windows.filter((w) => w.id !== action.id);
      const visible = windows.filter((w) => !w.isMinimized);
      const focusedWindowId =
        state.focusedWindowId === action.id
          ? visible[visible.length - 1]?.id ?? null
          : state.focusedWindowId;
      return { ...state, windows, focusedWindowId };
    }

    case 'close-all-windows':
      return { ...state, windows: [], focusedWindowId: null };

    case 'focus-window': {
      if (!state.windows.some((w) => w.id === action.id)) return state;
      const zIndex = state.nextZIndex;
      return {
        ...state,
        windows: state.windows.map((w) =>
          w.id === action.id ? { ...w, isMinimized: false, zIndex } : w,
        ),
        focusedWindowId: action.id,
        nextZIndex: zIndex + 1,
      };
    }

    case 'minimize-window':
      return {
        ...state,
        windows: state.windows.map((w) =>
          w.id === action.id ? { ...w, isMinimized: true } : w,
        ),
        focusedWindowId:
          state.focusedWindowId === action.id ? null : state.focusedWindowId,
      };

    case 'maximize-window': {
      const target = state.windows.find((w) => w.id === action.id);
      if (!target) return state;
      const zIndex = state.nextZIndex;

      if ((target.isMaximized || target.snapZone) && target.restoreBounds) {
        return {
          ...state,
          windows: state.windows.map((w) =>
            w.id === action.id
              ? { ...w, isMaximized: false, isMinimized: false, snapZone: undefined, bounds: w.restoreBounds!, zIndex }
              : w,
          ),
          focusedWindowId: action.id,
          nextZIndex: zIndex + 1,
        };
      }

      return {
        ...state,
        windows: state.windows.map((w) =>
          w.id === action.id
            ? { ...w, isMaximized: true, isMinimized: false, snapZone: undefined, restoreBounds: w.restoreBounds ?? w.bounds, zIndex }
            : w,
        ),
        focusedWindowId: action.id,
        nextZIndex: zIndex + 1,
      };
    }

    case 'move-window': {
      if (!state.windows.some((w) => w.id === action.id)) return state;
      const zIndex = state.nextZIndex;
      return {
        ...state,
        windows: state.windows.map((w) =>
          w.id === action.id
            ? { ...w, isMaximized: false, snapZone: undefined, bounds: action.bounds, restoreBounds: action.bounds, zIndex }
            : w,
        ),
        focusedWindowId: action.id,
        nextZIndex: zIndex + 1,
      };
    }

    case 'snap-window': {
      if (!state.windows.some((w) => w.id === action.id)) return state;
      const target = state.windows.find((w) => w.id === action.id)!;
      const zIndex = state.nextZIndex;
      return {
        ...state,
        windows: state.windows.map((w) =>
          w.id === action.id
            ? {
                ...w,
                isMaximized: action.zone === 'maximize',
                isMinimized: false,
                snapZone: action.zone === 'maximize' ? undefined : action.zone,
                restoreBounds: target.restoreBounds ?? target.bounds,
                zIndex,
              }
            : w,
        ),
        focusedWindowId: action.id,
        nextZIndex: zIndex + 1,
      };
    }

    case 'toggle-command-palette':
      return { ...state, isCommandPaletteOpen: action.open ?? !state.isCommandPaletteOpen };

    default:
      return state;
  }
}
