'use client';

import { useReducer, createContext, useContext, useCallback, type ReactNode } from 'react';
import { shellReducer, initialShellState, type ShellAction } from './shell-state.js';
import type { ShellState, OpenWindowInput, InstalledApp } from './shell-types.js';
import { ShellTaskbar } from './ShellTaskbar.js';
import { ShellDock } from './ShellDock.js';
import { ShellWorkspace } from './ShellWorkspace.js';
import { CommandPalette } from './CommandPalette.js';
import { AppSwitcher } from './AppSwitcher.js';

import './shell.css';

interface ShellContextValue {
  state: ShellState;
  dispatch: (action: ShellAction) => void;
  openApp: (input: OpenWindowInput) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error('useShell must be used within ShellRoot');
  return ctx;
}

export function ShellRoot({
  apps,
  companyName,
  userName,
  userEmail,
  domain,
}: {
  apps: InstalledApp[];
  companyName: string;
  userName: string;
  userEmail?: string;
  domain?: string;
}) {
  const [state, dispatch] = useReducer(shellReducer, initialShellState);

  const openApp = useCallback(
    (input: OpenWindowInput) => {
      dispatch({ type: 'open-window', input });
    },
    [dispatch],
  );

  const hasWindows = state.windows.some((w) => !w.isMinimized);

  return (
    <ShellContext.Provider value={{ state, dispatch, openApp }}>
      <div className="os-shell">
        <ShellTaskbar
          companyName={companyName}
          userName={userName}
          userEmail={userEmail}
          domain={domain}
        />

        <ShellWorkspace apps={apps} domain={domain} />

        <ShellDock apps={apps} domain={domain} visible={!hasWindows} />

        <CommandPalette apps={apps} domain={domain} />
        <AppSwitcher />
      </div>
    </ShellContext.Provider>
  );
}
