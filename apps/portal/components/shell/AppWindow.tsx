'use client';

import { useCallback, useRef, useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import type { ShellWindow, WindowBounds, SnapZone } from './shell-types.js';
import { boundsForZone, detectEdgeSnapZone, TASKBAR_OFFSET, workspaceRect } from './snap-zones.js';
import { useShell } from './ShellRoot.js';

type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const MIN_W = 420;
const MIN_H = 280;

const EDGE_CURSORS: Record<ResizeEdge, string> = {
  n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize',
  ne: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize', sw: 'nesw-resize',
};

interface SnapLayoutOption {
  zone: SnapZone;
  cols: string;
  rows: string;
  cells: number;
  label: string;
}

const SNAP_LAYOUTS: SnapLayoutOption[] = [
  { zone: 'left-half', cols: '1fr 1fr', rows: '1fr', cells: 2, label: '50 / 50' },
  { zone: 'left-two-thirds', cols: '2fr 1fr', rows: '1fr', cells: 2, label: '66 / 33' },
  { zone: 'left-third', cols: '1fr 1fr 1fr', rows: '1fr', cells: 3, label: '⅓ ⅓ ⅓' },
  { zone: 'top-left', cols: '1fr 1fr', rows: '1fr 1fr', cells: 4, label: '4 quadros' },
  { zone: 'maximize', cols: '1fr', rows: '1fr', cells: 1, label: 'Tela cheia' },
];

const ITEM_W = 72;
const ITEM_GAP = 8;
const CARD_PAD = 14;
const OVERLAY_TOP = 56;
const OVERLAY_H = 80;
const TOTAL_W = SNAP_LAYOUTS.length * ITEM_W + (SNAP_LAYOUTS.length - 1) * ITEM_GAP + CARD_PAD * 2;

function hitTestLayoutByCoords(clientX: number, clientY: number): number | null {
  if (typeof window === 'undefined') return null;
  const overlayLeft = (window.innerWidth - TOTAL_W) / 2;
  const overlayRight = overlayLeft + TOTAL_W;

  if (clientY < OVERLAY_TOP || clientY > OVERLAY_TOP + OVERLAY_H) return null;
  if (clientX < overlayLeft || clientX > overlayRight) return null;

  const relX = clientX - overlayLeft - CARD_PAD;
  if (relX < 0) return null;

  const idx = Math.floor(relX / (ITEM_W + ITEM_GAP));
  if (idx >= SNAP_LAYOUTS.length) return null;

  const itemStart = idx * (ITEM_W + ITEM_GAP);
  const itemEnd = itemStart + ITEM_W;
  if (relX > itemEnd) return null;

  return idx;
}

export function AppWindow({ win }: { win: ShellWindow }) {
  const { state, dispatch } = useShell();
  const [snapPreview, setSnapPreview] = useState<WindowBounds | null>(null);
  const [interacting, setInteracting] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [showSnapLayouts, setShowSnapLayouts] = useState(false);
  const [hoveredLayoutIdx, setHoveredLayoutIdx] = useState<number | null>(null);

  const isFocused = state.focusedWindowId === win.id;
  const isFullscreen = win.isMaximized || !!win.snapZone;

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

      let stickyOverlay = false;

      const onMove = (ev: PointerEvent) => {
        const nearTop = (ev.clientY - TASKBAR_OFFSET) <= 20;

        if (nearTop && !stickyOverlay) {
          stickyOverlay = true;
          setShowSnapLayouts(true);
        }

        if (stickyOverlay) {
          const idx = hitTestLayoutByCoords(ev.clientX, ev.clientY);
          setHoveredLayoutIdx(idx);

          if (idx !== null) {
            setSnapPreview(boundsForZone(SNAP_LAYOUTS[idx].zone));
            return;
          }

          if (ev.clientY > OVERLAY_TOP + OVERLAY_H + 40) {
            stickyOverlay = false;
            setShowSnapLayouts(false);
            setHoveredLayoutIdx(null);
            setSnapPreview(null);
          } else {
            return;
          }
        }

        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const newBounds: WindowBounds = {
          x: startBounds.x + dx,
          y: startBounds.y + dy,
          width: startBounds.width,
          height: startBounds.height,
        };

        const zone = detectEdgeSnapZone(ev.clientX, ev.clientY);
        if (zone) {
          setSnapPreview(boundsForZone(zone));
        } else {
          setSnapPreview(null);
        }

        dispatch({ type: 'move-window', id: win.id, bounds: newBounds });
      };

      const onUp = (ev: PointerEvent) => {
        setInteracting(false);
        setSnapPreview(null);
        setShowSnapLayouts(false);
        setHoveredLayoutIdx(null);

        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);

        if (stickyOverlay) {
          const idx = hitTestLayoutByCoords(ev.clientX, ev.clientY);
          if (idx !== null) {
            dispatch({ type: 'snap-window', id: win.id, zone: SNAP_LAYOUTS[idx].zone });
            return;
          }
        }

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
  const showResize = !isFullscreen;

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

      {showSnapLayouts && (
        <div className="os-snap-overlay" style={{ zIndex: 999 }}>
          <div className="os-snap-overlay-card">
            {SNAP_LAYOUTS.map((opt, i) => (
              <div
                key={i}
                className={`os-snap-overlay-item ${hoveredLayoutIdx === i ? 'active' : ''}`}
              >
                <div
                  className="os-snap-overlay-grid"
                  style={{ gridTemplateColumns: opt.cols, gridTemplateRows: opt.rows }}
                >
                  {Array.from({ length: opt.cells }).map((_, j) => (
                    <div key={j} className="os-snap-overlay-cell" />
                  ))}
                </div>
                <span className="os-snap-overlay-label">{opt.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div
        className={`os-app-window ${isFocused ? 'focused' : ''} ${win.isMaximized ? 'maximized' : ''} ${win.snapZone ? 'snapped' : ''}`}
        style={{
          left: bounds.x,
          top: bounds.y,
          width: bounds.width,
          height: bounds.height,
          zIndex: win.zIndex,
        }}
        onPointerDown={handleFocus}
      >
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

        {!isFullscreen && (
          <div
            className="os-window-header"
            onPointerDown={startDrag}
            onDoubleClick={handleMaximize}
          >
            <div className="os-controls">
              <button className="os-control maximize" onClick={handleMaximize} title="Maximizar" />
              <button className="os-control minimize" onClick={handleMinimize} title="Minimizar" />
              <button className="os-control close" onClick={handleClose} title="Fechar" />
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
        )}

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
