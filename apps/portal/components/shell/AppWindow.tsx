'use client';

import { useCallback, useState } from 'react';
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

// Each layout card has cells, each cell maps to a specific snap zone
interface SnapLayoutCard {
  label: string;
  cols: number;
  rows: number;
  colTemplate: string;
  rowTemplate: string;
  cells: SnapZone[];
}

const SNAP_CARDS: SnapLayoutCard[] = [
  {
    label: '50 / 50', cols: 2, rows: 1,
    colTemplate: '1fr 1fr', rowTemplate: '1fr',
    cells: ['left-half', 'right-half'],
  },
  {
    label: '66 / 33', cols: 2, rows: 1,
    colTemplate: '2fr 1fr', rowTemplate: '1fr',
    cells: ['left-two-thirds', 'right-one-third'],
  },
  {
    label: '⅓ ⅓ ⅓', cols: 3, rows: 1,
    colTemplate: '1fr 1fr 1fr', rowTemplate: '1fr',
    cells: ['left-third', 'center-third', 'right-third'],
  },
  {
    label: '4 quadros', cols: 2, rows: 2,
    colTemplate: '1fr 1fr', rowTemplate: '1fr 1fr',
    cells: ['top-left', 'top-right', 'bottom-left', 'bottom-right'],
  },
  {
    label: 'Tela cheia', cols: 1, rows: 1,
    colTemplate: '1fr', rowTemplate: '1fr',
    cells: ['maximize'],
  },
];

// Layout geometry constants
const CARD_W = 72;
const CARD_GAP = 8;
const OVERLAY_PAD = 14;
const OVERLAY_TOP = 56;
const GRID_INSET_X = 12; // padding from card edge to inner grid
const GRID_INSET_TOP = 6;
const GRID_W = 48; // inner grid width
const GRID_H = 32; // inner grid height
const GRID_GAP = 2;
const CARD_TOTAL_H = GRID_INSET_TOP + GRID_H + 20; // grid + label
const OVERLAY_H = OVERLAY_PAD + CARD_TOTAL_H + OVERLAY_PAD;
const TOTAL_W = SNAP_CARDS.length * CARD_W + (SNAP_CARDS.length - 1) * CARD_GAP + OVERLAY_PAD * 2;

interface HitResult {
  cardIdx: number;
  cellIdx: number;
  zone: SnapZone;
}

function hitTestSnapCell(clientX: number, clientY: number): HitResult | null {
  if (typeof window === 'undefined') return null;
  const overlayLeft = (window.innerWidth - TOTAL_W) / 2;

  if (clientY < OVERLAY_TOP || clientY > OVERLAY_TOP + OVERLAY_H) return null;
  if (clientX < overlayLeft || clientX > overlayLeft + TOTAL_W) return null;

  const relX = clientX - overlayLeft - OVERLAY_PAD;
  if (relX < 0) return null;

  const cardIdx = Math.floor(relX / (CARD_W + CARD_GAP));
  if (cardIdx >= SNAP_CARDS.length) return null;

  const card = SNAP_CARDS[cardIdx];
  if (!card) return null;
  const cardLeft = cardIdx * (CARD_W + CARD_GAP);
  const inCardX = relX - cardLeft;
  const inCardY = clientY - OVERLAY_TOP - OVERLAY_PAD;

  // Check if within the grid area of the card
  const gridX = inCardX - GRID_INSET_X;
  const gridY = inCardY - GRID_INSET_TOP;

  if (gridX < 0 || gridX > GRID_W || gridY < 0 || gridY > GRID_H) {
    // Outside grid but inside card — return first cell as fallback
    const zone = card.cells[0];
    return zone ? { cardIdx, cellIdx: 0, zone } : null;
  }

  // Determine which column and row
  const colWidths = computeColWidths(card);
  let col = 0;
  let accX = 0;
  for (let c = 0; c < card.cols; c++) {
    const colWidth = colWidths[c] ?? 0;
    if (gridX < accX + colWidth) { col = c; break; }
    accX += colWidth + GRID_GAP;
    col = c;
  }

  const rowH = (GRID_H - (card.rows - 1) * GRID_GAP) / card.rows;
  const row = Math.min(Math.floor(gridY / (rowH + GRID_GAP)), card.rows - 1);

  const cellIdx = row * card.cols + col;
  if (cellIdx >= card.cells.length) return null;

  const zone = card.cells[cellIdx];
  return zone ? { cardIdx, cellIdx, zone } : null;
}

function computeColWidths(card: SnapLayoutCard): number[] {
  const parts = card.colTemplate.split(' ');
  const totalFr = parts.reduce((sum, p) => sum + parseFloat(p), 0);
  const available = GRID_W - (card.cols - 1) * GRID_GAP;
  return parts.map((p) => (parseFloat(p) / totalFr) * available);
}

export function AppWindow({ win }: { win: ShellWindow }) {
  const { state, dispatch } = useShell();
  const [snapPreview, setSnapPreview] = useState<WindowBounds | null>(null);
  const [interacting, setInteracting] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [showSnapLayouts, setShowSnapLayouts] = useState(false);
  const [hoveredHit, setHoveredHit] = useState<HitResult | null>(null);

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
          const hit = hitTestSnapCell(ev.clientX, ev.clientY);
          setHoveredHit(hit);

          if (hit) {
            setSnapPreview(boundsForZone(hit.zone));
            return;
          }

          if (ev.clientY > OVERLAY_TOP + OVERLAY_H + 40) {
            stickyOverlay = false;
            setShowSnapLayouts(false);
            setHoveredHit(null);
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

        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);

        if (stickyOverlay) {
          const hit = hitTestSnapCell(ev.clientX, ev.clientY);
          if (hit) {
            dispatch({ type: 'snap-window', id: win.id, zone: hit.zone });
            setHoveredHit(null);
            return;
          }
        }

        setHoveredHit(null);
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
            {SNAP_CARDS.map((card, ci) => (
              <div key={ci} className="os-snap-overlay-item">
                <div
                  className="os-snap-overlay-grid"
                  style={{
                    gridTemplateColumns: card.colTemplate,
                    gridTemplateRows: card.rowTemplate,
                  }}
                >
                  {card.cells.map((zone, cellIdx) => (
                    <div
                      key={cellIdx}
                      className={`os-snap-overlay-cell ${
                        hoveredHit?.cardIdx === ci && hoveredHit?.cellIdx === cellIdx
                          ? 'active'
                          : ''
                      }`}
                    />
                  ))}
                </div>
                <span className="os-snap-overlay-label">{card.label}</span>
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
