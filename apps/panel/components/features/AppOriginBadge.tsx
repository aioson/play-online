// play-desktop-vps-bridge (CAP-pdvb-panel-channel-view, AC-pdvb-34) — where an
// app came from: "Do Play", Catálogo or Repositório. No directive and no hook:
// the list (a client tile) and the detail (a server page) both render it, with
// the label already translated by the page.

export type AppOrigin = 'play' | 'marketplace' | 'github';

export interface AppOriginBadgeProps {
  origin: AppOrigin;
  label: string;
}

const TONE: Record<AppOrigin, string> = {
  play: 'border-primary-ink/40 text-primary-ink',
  marketplace: 'border-border text-secondary',
  github: 'border-border text-secondary',
};

export function AppOriginBadge({ origin, label }: AppOriginBadgeProps) {
  return (
    <span
      data-app-origin={origin}
      className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[10px] font-medium leading-none ${TONE[origin]}`}
    >
      {label}
    </span>
  );
}
