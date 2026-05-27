'use client';

import { useState, useRef, useEffect } from 'react';
import { Moon, Sun, LogOut, Settings, ExternalLink, ChevronDown, Search, XCircle } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useShell } from './ShellRoot.js';

function getInitials(name: string): string {
  return name.split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('');
}

export function ShellTaskbar({
  companyName,
  userName,
  userEmail,
  domain,
}: {
  companyName: string;
  userName: string;
  userEmail?: string;
  domain?: string;
}) {
  const { state, dispatch } = useShell();
  const { theme, setTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const panelUrl = domain ? `https://play.${domain}` : 'http://localhost:3003';

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        dispatch({ type: 'toggle-command-palette' });
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [dispatch]);

  return (
    <div className="os-taskbar">
      {/* Brand */}
      <div className="os-brand">
        <div className="os-brand-mark">{companyName.charAt(0)}</div>
        <div className="os-brand-copy">
          <span>{companyName}</span>
        </div>
      </div>

      {/* Open app tabs */}
      <div className="os-taskbar-apps">
        {state.windows.map((win) => {
          const isActive = state.focusedWindowId === win.id;
          const isFullscreen = win.isMaximized || !!win.snapZone;
          return (
            <div
              key={win.id}
              className={`os-taskbar-entry ${isActive ? 'active' : ''} ${win.isMinimized ? 'minimized' : ''} ${isActive && isFullscreen ? 'fullscreen' : ''}`}
              onClick={() => dispatch({ type: 'focus-window', id: win.id })}
            >
              {/* Traffic lights in tab — order: green (restore), yellow (minimize), red (close) */}
              <div className="os-tab-controls">
                <button
                  className="os-tab-dot maximize"
                  onClick={(e) => { e.stopPropagation(); dispatch({ type: 'maximize-window', id: win.id }); }}
                  title={win.isMaximized || win.snapZone ? 'Restaurar' : 'Maximizar'}
                />
                <button
                  className="os-tab-dot minimize"
                  onClick={(e) => { e.stopPropagation(); dispatch({ type: 'minimize-window', id: win.id }); }}
                  title="Minimizar"
                />
                <button
                  className="os-tab-dot close"
                  onClick={(e) => { e.stopPropagation(); dispatch({ type: 'close-window', id: win.id }); }}
                  title="Fechar"
                />
              </div>

              <span
                className="os-taskbar-entry-dot"
                style={{ backgroundColor: win.color || 'rgb(var(--color-app-running))' }}
              />
              <span className="os-taskbar-entry-title">{win.title}</span>
            </div>
          );
        })}
        {state.windows.length > 1 && (
          <button
            className="os-taskbar-close-all"
            onClick={() => dispatch({ type: 'close-all-windows' })}
            title="Fechar todas"
          >
            <XCircle className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Tray */}
      <div className="os-tray">
        <button
          className="os-icon-button"
          onClick={() => dispatch({ type: 'toggle-command-palette' })}
          title="Buscar (Ctrl+K)"
        >
          <Search className="h-3.5 w-3.5" />
          <kbd className="os-kbd">⌘K</kbd>
        </button>

        <button
          className="os-icon-button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          title={theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        <div className="os-account-wrap" ref={menuRef}>
          <button
            className="os-account-button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-expanded={menuOpen}
          >
            <span className="os-account-avatar">{getInitials(userName)}</span>
            <ChevronDown className={`h-3 w-3 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
          </button>

          {menuOpen && (
            <div className="os-account-menu">
              <div className="os-account-menu-profile">
                <span className="os-account-menu-avatar">{getInitials(userName)}</span>
                <div>
                  <p className="os-account-menu-name">{userName}</p>
                  {userEmail && <p className="os-account-menu-email">{userEmail}</p>}
                </div>
              </div>
              <div className="os-account-menu-items">
                <a href={panelUrl} target="_blank" rel="noopener noreferrer" className="os-account-menu-item" onClick={() => setMenuOpen(false)}>
                  <Settings className="h-4 w-4" />
                  Administração
                  <ExternalLink className="ml-auto h-3 w-3 opacity-50" />
                </a>
                <button className="os-account-menu-item" onClick={() => setMenuOpen(false)}>
                  <LogOut className="h-4 w-4" />
                  Sair
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
