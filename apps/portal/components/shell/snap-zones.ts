import type { SnapZone, WindowBounds } from './shell-types.js';

const TASKBAR_HEIGHT = 48;
const DOCK_RESERVED = 72;
const HOT_EDGE = 12;
const HOT_CORNER = 64;

export interface WorkspaceRect {
  width: number;
  height: number;
}

export function workspaceRect(): WorkspaceRect {
  if (typeof window === 'undefined') return { width: 1280, height: 720 };
  return {
    width: window.innerWidth,
    height: Math.max(0, window.innerHeight - TASKBAR_HEIGHT),
  };
}

export function boundsForZone(zone: SnapZone, rect: WorkspaceRect = workspaceRect()): WindowBounds {
  const { width, height } = rect;
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  const thirdW = Math.floor(width / 3);

  switch (zone) {
    case 'left-half':     return { x: 0, y: 0, width: halfW, height };
    case 'right-half':    return { x: halfW, y: 0, width: width - halfW, height };
    case 'top-half':      return { x: 0, y: 0, width, height: halfH };
    case 'bottom-half':   return { x: 0, y: halfH, width, height: height - halfH };
    case 'top-left':      return { x: 0, y: 0, width: halfW, height: halfH };
    case 'top-right':     return { x: halfW, y: 0, width: width - halfW, height: halfH };
    case 'bottom-left':   return { x: 0, y: halfH, width: halfW, height: height - halfH };
    case 'bottom-right':  return { x: halfW, y: halfH, width: width - halfW, height: height - halfH };
    case 'left-third':    return { x: 0, y: 0, width: thirdW, height };
    case 'center-third':  return { x: thirdW, y: 0, width: thirdW, height };
    case 'right-third':       return { x: thirdW * 2, y: 0, width: width - thirdW * 2, height };
    case 'left-two-thirds':   return { x: 0, y: 0, width: thirdW * 2, height };
    case 'right-one-third':   return { x: thirdW * 2, y: 0, width: width - thirdW * 2, height };
    case 'maximize':          return { x: 0, y: 0, width, height };
  }
}

export function detectEdgeSnapZone(
  pointerX: number,
  pointerY: number,
  rect: WorkspaceRect = workspaceRect(),
): SnapZone | null {
  const yLocal = pointerY - TASKBAR_HEIGHT;
  if (yLocal < 0) return null;

  const nearLeft = pointerX <= HOT_EDGE;
  const nearRight = pointerX >= rect.width - HOT_EDGE;
  const nearTop = yLocal <= HOT_EDGE;
  const nearBottom = yLocal >= rect.height - DOCK_RESERVED - HOT_EDGE;

  const cornerLeft = pointerX <= HOT_CORNER;
  const cornerRight = pointerX >= rect.width - HOT_CORNER;

  if (nearTop && cornerLeft) return 'top-left';
  if (nearTop && cornerRight) return 'top-right';
  if (nearBottom && cornerLeft) return 'bottom-left';
  if (nearBottom && cornerRight) return 'bottom-right';
  if (nearTop) return 'maximize';
  if (nearLeft) return 'left-half';
  if (nearRight) return 'right-half';

  return null;
}

export const TASKBAR_OFFSET = TASKBAR_HEIGHT;
