'use client';

import { useState, useRef, useEffect, useMemo } from 'react';
import { Search, LayoutDashboard, Settings, Moon, Sun, ExternalLink } from 'lucide-react';
import { useTheme } from 'next-themes';
import type { InstalledApp } from './shell-types.js';
import { useShell } from './ShellRoot.js';

interface PaletteItem {
  id: string;
  label: string;
  hint?: string;
  icon: 'app' | 'dashboard' | 'admin' | 'theme';
  color?: string;
  action: () => void;
}

export function CommandPalette({
  apps,
  domain,
}: {
  apps: InstalledApp[];
  domain?: string;
}) {
  const { state, dispatch, openApp } = useShell();
  const { theme, setTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const panelUrl = domain ? `https://play.${domain}` : 'http://localhost:3003';

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];

    apps.forEach((app) => {
      const appUrl = domain
        ? `https://${app.slug}.${domain}`
        : `http://localhost:${app.port}`;

      list.push({
        id: `app:${app.slug}`,
        label: app.slug,
        hint: app.status === 'running' ? 'Online' : 'Offline',
        icon: 'app',
        color: app.displayColor ?? undefined,
        action: () => {
          openApp({
            slug: app.slug,
            title: app.slug,
            appUrl,
            icon: app.displayIcon ?? undefined,
            color: app.displayColor ?? undefined,
            status: app.status,
          });
          dispatch({ type: 'toggle-command-palette', open: false });
        },
      });
    });

    list.push({
      id: 'theme',
      label: theme === 'dark' ? 'Tema claro' : 'Tema escuro',
      hint: '⌘+Shift+T',
      icon: 'theme',
      action: () => {
        setTheme(theme === 'dark' ? 'light' : 'dark');
        dispatch({ type: 'toggle-command-palette', open: false });
      },
    });

    list.push({
      id: 'admin',
      label: 'Administração',
      hint: 'Painel admin',
      icon: 'admin',
      action: () => {
        window.open(panelUrl, '_blank');
        dispatch({ type: 'toggle-command-palette', open: false });
      },
    });

    return list;
  }, [apps, domain, theme, setTheme, openApp, dispatch, panelUrl]);

  const filtered = useMemo(() => {
    if (!query) return items;
    const q = query.toLowerCase();
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.hint?.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  useEffect(() => {
    if (state.isCommandPaletteOpen) {
      setQuery('');
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [state.isCommandPaletteOpen]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === 'Enter' && filtered[selected]) {
      e.preventDefault();
      filtered[selected].action();
    } else if (e.key === 'Escape') {
      dispatch({ type: 'toggle-command-palette', open: false });
    }
  };

  if (!state.isCommandPaletteOpen) return null;

  return (
    <>
      <div
        className="os-palette-backdrop"
        onClick={() => dispatch({ type: 'toggle-command-palette', open: false })}
      />
      <div className="os-palette">
        <div className="os-palette-input-wrap">
          <Search className="os-palette-search-icon" />
          <input
            ref={inputRef}
            className="os-palette-input"
            type="text"
            placeholder="Buscar apps, ações..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="os-palette-esc">ESC</kbd>
        </div>

        <div className="os-palette-list">
          {filtered.length === 0 && (
            <div className="os-palette-empty">Nenhum resultado</div>
          )}
          {filtered.map((item, i) => (
            <button
              key={item.id}
              className={`os-palette-item ${i === selected ? 'selected' : ''}`}
              onClick={item.action}
              onPointerEnter={() => setSelected(i)}
            >
              <span className="os-palette-item-icon">
                {item.icon === 'app' && (
                  <span
                    className="os-palette-app-dot"
                    style={{ backgroundColor: item.color || 'rgb(var(--color-primary))' }}
                  />
                )}
                {item.icon === 'dashboard' && <LayoutDashboard className="h-4 w-4" />}
                {item.icon === 'admin' && <Settings className="h-4 w-4" />}
                {item.icon === 'theme' && (
                  theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />
                )}
              </span>
              <span className="os-palette-item-label">{item.label}</span>
              {item.hint && <span className="os-palette-item-hint">{item.hint}</span>}
              {item.icon === 'admin' && <ExternalLink className="h-3 w-3 opacity-40" />}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
