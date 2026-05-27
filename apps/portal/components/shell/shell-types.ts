export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SnapZone =
  | 'left-half'
  | 'right-half'
  | 'top-half'
  | 'bottom-half'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'left-third'
  | 'center-third'
  | 'right-third'
  | 'left-two-thirds'
  | 'right-one-third'
  | 'maximize';

export interface ShellWindow {
  id: string;
  kind: 'app' | 'dashboard';
  slug: string;
  title: string;
  subtitle?: string;
  appUrl: string;
  icon?: string;
  color?: string;
  status: string;
  bounds: WindowBounds;
  isMinimized: boolean;
  isMaximized: boolean;
  restoreBounds?: WindowBounds;
  snapZone?: SnapZone;
  zIndex: number;
}

export interface ShellState {
  windows: ShellWindow[];
  focusedWindowId: string | null;
  isCommandPaletteOpen: boolean;
  nextZIndex: number;
}

export interface OpenWindowInput {
  slug: string;
  title: string;
  subtitle?: string;
  appUrl: string;
  icon?: string;
  color?: string;
  status?: string;
  kind?: 'app' | 'dashboard';
}

export interface InstalledApp {
  slug: string;
  status: string;
  port: number;
  displayIcon: string | null;
  displayColor: string | null;
}
