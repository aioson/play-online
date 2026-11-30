import { MonitorSmartphone } from 'lucide-react';

// play-desktop-vps-bridge (CAP-pdvb-panel-channel-view, AC-pdvb-34,
// RULE-pdvb-07) — the detail of an app "Do Play" says where its versions come
// from: the Play desktop. Variables, domain and limits stay editable here, and
// there is no action to publish a version in the panel.

export interface PlayOriginNoticeProps {
  title: string;
  body: string;
  projectLabel: string | null;
  projectLabelCaption: string;
}

export function PlayOriginNotice({ title, body, projectLabel, projectLabelCaption }: PlayOriginNoticeProps) {
  return (
    <section
      data-play-origin-notice
      aria-label={title}
      className="flex gap-3 rounded-lg border border-primary-ink/30 bg-card px-4 py-3"
    >
      <MonitorSmartphone className="mt-0.5 h-5 w-5 shrink-0 text-primary-ink" aria-hidden="true" />
      <div className="space-y-1 text-sm">
        <p className="font-semibold">{title}</p>
        <p className="text-secondary">{body}</p>
        {projectLabel && (
          <p className="text-xs text-muted">
            {projectLabelCaption}: <span className="font-mono text-fg">{projectLabel}</span>
          </p>
        )}
      </div>
    </section>
  );
}
