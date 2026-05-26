'use client';

import { useEffect, useState, useCallback } from 'react';
import { useShell } from './ShellRoot.js';

export function AppSwitcher() {
  const { state, dispatch } = useShell();
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);

  const windows = state.windows;

  const handleSwitch = useCallback(
    (forward: boolean) => {
      if (windows.length < 2) return;
      setVisible(true);
      setIndex((prev) => {
        const next = forward ? prev + 1 : prev - 1;
        if (next < 0) return windows.length - 1;
        if (next >= windows.length) return 0;
        return next;
      });
    },
    [windows.length],
  );

  const commit = useCallback(() => {
    if (!visible) return;
    setVisible(false);
    const target = windows[index];
    if (target) {
      dispatch({ type: 'focus-window', id: target.id });
    }
  }, [visible, windows, index, dispatch]);

  useEffect(() => {
    let altHeld = false;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') altHeld = true;

      if (altHeld && e.key === 'Tab') {
        e.preventDefault();
        handleSwitch(!e.shiftKey);
      }

      if ((e.metaKey || e.ctrlKey) && e.key === 'w') {
        e.preventDefault();
        if (state.focusedWindowId) {
          dispatch({ type: 'close-window', id: state.focusedWindowId });
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') {
        altHeld = false;
        commit();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('keyup', onKeyUp);
    };
  }, [handleSwitch, commit, state.focusedWindowId, dispatch]);

  if (!visible || windows.length < 2) return null;

  return (
    <div className="os-switcher-backdrop">
      <div className="os-switcher">
        {windows.map((win, i) => {
          const initial = win.title.charAt(0).toUpperCase();
          return (
            <button
              key={win.id}
              className={`os-switcher-item ${i === index ? 'selected' : ''}`}
              onClick={() => {
                setIndex(i);
                setVisible(false);
                dispatch({ type: 'focus-window', id: win.id });
              }}
            >
              <div
                className="os-switcher-item-icon"
                style={{ backgroundColor: win.color || 'rgb(var(--color-primary))' }}
              >
                {initial}
              </div>
              <span className="os-switcher-item-title">{win.title}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
