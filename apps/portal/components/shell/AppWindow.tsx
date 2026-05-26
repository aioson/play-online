'use client';

import { useCallback, useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import type { ShellWindow, WindowBounds, SnapZone } from './shell-types.js';
import { boundsForZone, detectEdgeSnapZone, TASKBAR_OFFSET, workspaceRect } from './snap-zones.js';
import { useShell } from './ShellRoot.js';

const SNAP_LAYOUTS: { label: string; zones: SnapZone[]; grid: string }[] = [
  { label: '50 / 50', zones: ['left-half', 'right-half'], grid: '1fr 1fr' },
  { label: '33 / 33 / 33', zones: ['left-third', 'center-third', 'right-third'], grid: '1fr 1fr 1fr' },
  { label: 'Full', zones: ['maximize'], grid: '1fr' },
];

type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const MIN_W = 420;
const MIN_H = 280;

const EDGE_CURSORS: Record<ResizeEdge, string> = {
  n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize',
  ne: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize', sw: 'nesw-resize',
};

export function AppWindow({ win }: { win: ShellWindow }) {
  const { state, dispatch } = useShell();
  const [snapPreview, setSnapPreview] = useState<WindowBounds | null>(null);
  const [interacting, setInteracting] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [snapMenuOpen, setSnapMenuOpen] = useState(false);

  const isFocused = state.focusedWindowId === win.id;

  const bounds = win.isMaximized
    ? { x: 0, y: 0, ...workspaceRect() }
    : win.snapZone
      ? boundsForZone(win.snapZone)
      : win.bounds;

  const handleFocus = useCallback(() => {
    dispatch({ type: 'focus-window', id: win.id });
  }, [dispatch, win.id]);

  const handleClose = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    dispatch({ type: 'close-window', id: win.id });
  }, [dispatch, win.id]);

  const handleMinimize = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    dispatch({ type: 'minimize-window', id: win.id });
  }, [dispatch, win.id]);

  const handleMaximize = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    dispatch({ type: 'maximize-window', id: win.id });
  }, [dispatch, win.id]);

  const startDrag = useCallback(
    (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('.os-control')) return;
      e.preventDefault();
      dispatch({ type: 'focus-window', id: win.id });

      const startX = e.clientX;
      const startY = e.clientY;
      const startBounds = { ...bounds };
      setInteracting(true);

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const newBounds: WindowBounds = {
          x: startBounds.x + dx,
          y: startBounds.y + dy,
          width: startBounds.width,
          height: startBounds.height,
        };
        const zone = detectEdgeSnapZone(ev.clientX, ev.clientY);
        setSnapPreview(zone ? boundsForZone(zone) : null);
        dispatch({ type: 'move-window', id: win.id, bounds: newBounds });
      };

      const onUp = (ev: PointerEvent) => {
        setInteracting(false);
        setSnapPreview(null);
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        const zone = detectEdgeSnapZone(ev.clientX, ev.clientY);
        if (zone) dispatch({ type: 'snap-window', id: win.id, zone });
      };

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    },
    [dispatch, win.id, bounds],
  );

  const startResize = useCallback(
    (edge: ResizeEdge, e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dispatch({ type: 'focus-window', id: win.id });

      const startX = e.clientX;
      const startY = e.clientY;
      const startBounds = { ...bounds };
      setInteracting(true);

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const nb = { ...startBounds };

        if (edge.includes('e')) nb.width = Math.max(MIN_W, startBounds.width + dx);
        if (edge.includes('w')) {
          const nw = Math.max(MIN_W, startBounds.width - dx);
          nb.x = startBounds.x + (startBounds.width - nw);
          nb.width = nw;
        }
        if (edge.includes('s')) nb.height = Math.max(MIN_H, startBounds.height + dy);
        if (edge.includes('n')) {
          const nh = Math.max(MIN_H, startBounds.height - dy);
          nb.y = startBounds.y + (startBounds.height - nh);
          nb.height = nh;
        }

        dispatch({ type: 'move-window', id: win.id, bounds: nb });
      };

      const onUp = () => {
        setInteracting(false);
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
      };

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    },
    [dispatch, win.id, bounds],
  );

  if (win.isMinimized) return null;

  const initial = win.title.charAt(0).toUpperCase();
  const showResize = !win.isMaximized && !win.snapZone;

  return (
    <>
      {snapPreview && (
        <div
          className="os-snap-preview"
          style={{
            left: snapPreview.x,
            top: snapPreview.y + TASKBAR_OFFSET,
            width: snapPreview.width,
            height: snapPreview.height,
          }}
        />
      )}

      <div
        className={`os-app-window ${isFocused ? 'focused' : ''} ${win.isMaximized ? 'maximized' : ''} ${win.snapZone ? 'snapped' : ''}`}
        style={{
          left: bounds.x,
          top: bounds.y + TASKBAR_OFFSET,
          width: bounds.width,
          height: bounds.height,
          zIndex: win.zIndex,
        }}
        onPointerDown={handleFocus}
      >
        {/* Resize handles */}
        {showResize && (
          <>
            {(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as ResizeEdge[]).map((edge) => (
              <div
                key={edge}
                className={`os-resize os-resize-${edge}`}
                style={{ cursor: EDGE_CURSORS[edge] }}
                onPointerDown={(ev) => startResize(edge, ev)}
              />
            ))}
          </>
        )}

        {/* Header */}
        <div
          className="os-window-header"
          onPointerDown={startDrag}
          onDoubleClick={handleMaximize}
        >
          <div className="os-controls">
            <button className="os-control close" onClick={handleClose} title="Fechar" />
            <button className="os-control minimize" onClick={handleMinimize} title="Minimizar" />
            <div className="os-control-max-wrap">
              <button
                className="os-control maximize"
                onClick={handleMaximize}
                onPointerEnter={() => setSnapMenuOpen(true)}
                title="Maximizar"
              />
              {snapMenuOpen && (
                <div
                  className="os-snap-menu"
                  onPointerLeave={() => setSnapMenuOpen(false)}
                >
                  {SNAP_LAYOUTS.map((layout) => (
                    <button
                      key={layout.label}
                      className="os-snap-menu-item"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSnapMenuOpen(false);
                        dispatch({ type: 'snap-window', id: win.id, zone: layout.zones[0] });
                      }}
                    >
                      <div className="os-snap-menu-grid" style={{ gridTemplateColumns: layout.grid }}>
                        {layout.zones.map((z) => (
                          <div key={z} className="os-snap-menu-cell" />
                        ))}
                      </div>
                      <span className="os-snap-menu-label">{layout.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="os-window-title">
            <div
              className="os-window-icon"
              style={{ backgroundColor: win.color || 'rgb(var(--color-primary))' }}
            >
              {initial}
            </div>
            <span className="os-window-title-text">{win.title}</span>
            {win.subtitle && <span className="os-window-subtitle">· {win.subtitle}</span>}
          </div>

          <a
            href={win.appUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="os-window-action"
            title="Abrir em nova aba"
            onClick={(e) => e.stopPropagation()}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Iframe */}
        <div className="os-window-content">
          {!iframeLoaded && (
            <div className="os-window-loading">
              <Loader2 className="os-window-loading-spinner" />
              <span>Carregando {win.title}…</span>
            </div>
          )}
          <iframe
            src={win.appUrl}
            title={win.title}
            className="os-window-iframe"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            allow="clipboard-read; clipboard-write"
            style={{ pointerEvents: interacting ? 'none' : 'auto', opacity: iframeLoaded ? 1 : 0 }}
            onLoad={() => setIframeLoaded(true)}
          />
        </div>
      </div>
    </>
  );
}
