'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Rocket, GitCommit, Clock, CheckCircle, XCircle, Loader2 } from 'lucide-react';
import { Button } from '../ui/button.js';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card.js';
import { useTranslations } from 'next-intl';
import { BackgroundConfirmDialog } from './background/BackgroundConfirmDialog.js';

export interface DeployLogEntry {
  id: string;
  commitHash: string;
  commitMsg: string | null;
  trigger: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  errorStep: string | null;
}

interface DeploySectionProps {
  slug: string;
  gitRepoUrl: string;
  gitBranch: string;
  gitLastCommit: string | null;
  deployHistory: DeployLogEntry[];
  deployAction: (slug: string) => Promise<{ ok: boolean; commitHash?: string; errorMessage?: string }>;
  /**
   * QA-PDC-07 — true once the Projects channel owns publishing for this app.
   *
   * This card predates the channel and publishes by pulling the branch: one
   * click, straight to `deploy.trigger`, which runs `prisma migrate deploy`.
   * No backup confirmation (RULE-pdc-05, RULE-pdc-08), no role check
   * (RULE-pdc-06), and it leaves the pendency untouched (RULE-pdc-01) — so the
   * channel card would go on presenting deliveries that are already live.
   *
   * Offering it beside the gate makes the gate optional, so the action moves
   * out while the channel is on. What stays is what this card knows and the
   * channel card does not: the repository it tracks and the deploys already
   * attempted.
   */
  channelOwnsPublication?: boolean;
}

export function DeploySection({
  slug,
  gitRepoUrl,
  gitBranch,
  gitLastCommit,
  deployHistory,
  deployAction,
  channelOwnsPublication = false,
}: DeploySectionProps) {
  const router = useRouter();
  const [isPending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const t = useTranslations('apps.actions');

  const handleDeploy = () => {
    setConfirming(false);
    setResult(null);
    setPending(true);
    void deployAction(slug).then((res) => {
      if (res.ok) {
        setResult({ ok: true, message: `Deploy concluído: ${res.commitHash?.slice(0, 7)}` });
      } else {
        setResult({ ok: false, message: res.errorMessage ?? 'Deploy falhou' });
      }
    }).catch(() => setResult({ ok: false, message: t('actionFailed') }))
      .finally(() => { setPending(false); router.refresh(); });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          {/* QA-PDC-07: named for what it is. While this said "Deploy" it
              collided with the channel card's own title, and a `github` app
              showed two cards called Deploy with no way to tell them apart. */}
          <CardTitle className="text-base">Repositório</CardTitle>
          {!channelOwnsPublication && (
            <Button onClick={() => setConfirming(true)} disabled={isPending} size="sm">
              {isPending ? (
                <><Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Deploying...</>
              ) : (
                <><Rocket className="mr-1.5 h-3.5 w-3.5" /> Deploy</>
              )}
            </Button>
          )}
        </div>
      </CardHeader>
      <BackgroundConfirmDialog
        open={confirming}
        title={t('confirm.deploy.title', { slug })}
        consequence={t('confirm.deploy.consequence')}
        confirmLabel={t('confirm.deploy.label')}
        pending={isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={handleDeploy}
      />
      <CardContent className="space-y-4">
        {/* The missing button has to read as a decision, not as a gap — the
            same reason AC-pdc-13 makes the role block say what it is. */}
        {channelOwnsPublication && (
          <p className="text-sm text-secondary" data-state="publication-owned-by-channel">
            A publicação deste app é feita pelo canal Projetos, no card Deploy acima, atrás da
            confirmação de backup.
          </p>
        )}

        <div className="flex flex-wrap gap-4 text-sm">
          <div>
            <span className="text-muted">Repo</span>
            <p className="font-mono text-xs">{gitRepoUrl}</p>
          </div>
          <div>
            <span className="text-muted">Branch</span>
            <p className="font-mono text-xs">{gitBranch}</p>
          </div>
          {gitLastCommit && (
            <div>
              <span className="text-muted">Commit atual</span>
              <p className="font-mono text-xs">{gitLastCommit.slice(0, 7)}</p>
            </div>
          )}
        </div>

        {result && (
          <div className={`rounded-sm border p-2 text-sm ${result.ok ? 'border-success/30 bg-success/5 text-success' : 'border-danger/30 bg-danger/5 text-danger'}`}>
            {result.message}
          </div>
        )}

        {deployHistory.length > 0 && (
          <div>
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-label">Histórico</h4>
            <ul className="space-y-1.5">
              {deployHistory.map((entry) => (
                <li key={entry.id} className="flex items-center gap-2 text-xs">
                  <StatusIcon status={entry.status} />
                  <GitCommit className="h-3 w-3 text-muted" />
                  <span className="font-mono">{entry.commitHash.slice(0, 7)}</span>
                  {entry.commitMsg && (
                    <span className="truncate text-secondary">{entry.commitMsg}</span>
                  )}
                  <span className="ml-auto flex items-center gap-1 text-muted">
                    <Clock className="h-3 w-3" />
                    {entry.durationMs ? `${(entry.durationMs / 1000).toFixed(1)}s` : '—'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'success') return <CheckCircle className="h-3.5 w-3.5 text-success" />;
  if (status === 'failed') return <XCircle className="h-3.5 w-3.5 text-danger" />;
  return <Loader2 className="h-3.5 w-3.5 animate-spin text-install-pending" />;
}
