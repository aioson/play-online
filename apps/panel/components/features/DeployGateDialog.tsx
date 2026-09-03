'use client';

import { useEffect, useId, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog.js';
import type { PendingDeployment } from '../../lib/deploy-actions.js';

export interface MigrationRequirement {
  declaredBy: string;
  declaredCommit: string;
  declaredCount: number;
}

export interface DeployGateStep {
  id: 'migrate' | 'build';
  irreversible: boolean;
}

export interface DeployGateBaseline {
  /** Where the build is served — the address the swap lands on. */
  host: string;
  lastPublishedCommit?: string | null;
  lastPublishedAt?: string | null;
}

export interface DeployGateModel {
  count: number;
  fromCommit: string;
  toCommit: string;
  migration: MigrationRequirement | null;
  steps: DeployGateStep[];
  baseline: DeployGateBaseline;
}

export interface GateStatusLabels {
  pending: string;
  migrations: string;
  none: string;
  current: string;
  never: string;
  target: string;
}

export type GateBlockReason = 'backup' | 'publishing';

export interface DeployGateState {
  backupConfirmed: boolean;
  publishing: boolean;
}

function receivedTime(delivery: PendingDeployment) {
  const time = Date.parse(delivery.receivedAt);
  return Number.isNaN(time) ? 0 : time;
}

/**
 * RULE-pdc-03: the requirement is the developer's declaration travelling with
 * the push. Nothing here reads the commit message, the diff or the artifact —
 * an undeclared delivery is not a migration, however much it looks like one.
 */
export function deriveMigrationRequirement(
  deliveries: PendingDeployment[],
): MigrationRequirement | null {
  const declared = deliveries.filter((delivery) => delivery.requiresMigrate);
  if (declared.length === 0) return null;

  const newest = declared.reduce((latest, delivery) =>
    receivedTime(delivery) > receivedTime(latest) ? delivery : latest,
  );

  return {
    declaredBy: newest.commitAuthor,
    declaredCommit: newest.commitHash,
    declaredCount: declared.length,
  };
}

/**
 * AC-pdc-08: the gate model for the pending slice about to reach production.
 * No delivery means nothing to publish, and no gate to open.
 */
export function deriveDeployGate(
  deliveries: PendingDeployment[],
  baseline: DeployGateBaseline,
): DeployGateModel | null {
  if (deliveries.length === 0) return null;

  const ordered = [...deliveries].sort((left, right) => receivedTime(left) - receivedTime(right));
  const migration = deriveMigrationRequirement(deliveries);

  return {
    count: ordered.length,
    fromCommit: (ordered[0] as PendingDeployment).commitHash,
    toCommit: (ordered[ordered.length - 1] as PendingDeployment).commitHash,
    migration,
    // RULE-pdc-08: the desktop gate classifies each step, so the panel carries
    // the classification too instead of calling the whole publication one blur.
    steps: [
      ...(migration ? [{ id: 'migrate' as const, irreversible: true }] : []),
      { id: 'build' as const, irreversible: true },
    ],
    baseline,
  };
}

/** RULE-pdc-08: the status output the desktop gate shows before it acts. */
export function deriveGateStatusLines(
  gate: DeployGateModel,
  labels: GateStatusLabels,
  formatDate: (isoDate: string) => string,
): string[] {
  const { lastPublishedCommit, lastPublishedAt } = gate.baseline;
  const current = lastPublishedCommit
    ? `${lastPublishedCommit}${lastPublishedAt ? ` · ${formatDate(lastPublishedAt)}` : ''}`
    : labels.never;

  return [
    `${labels.pending}: ${gate.count} (${gate.fromCommit} → ${gate.toCommit})`,
    `${labels.migrations}: ${
      gate.migration
        ? `${gate.migration.declaredCount} (${gate.migration.declaredCommit})`
        : labels.none
    }`,
    `${labels.current}: ${current}`,
    `${labels.target}: ${gate.baseline.host}`,
  ];
}

/**
 * RULE-pdc-05: publishing to production is the hard-to-reverse change, and the
 * backup confirmation is what releases it.
 */
export function resolveGatePublication(state: DeployGateState): {
  allowed: boolean;
  blockedBy: GateBlockReason | null;
} {
  if (state.publishing) return { allowed: false, blockedBy: 'publishing' };
  if (!state.backupConfirmed) return { allowed: false, blockedBy: 'backup' };
  return { allowed: true, blockedBy: null };
}

/**
 * The confirm control asks here instead of acting: a `disabled` attribute is a
 * hint to the pointer, never the decision itself.
 */
export function requestGatePublication(state: DeployGateState, onConfirm: () => void) {
  const decision = resolveGatePublication(state);
  if (decision.allowed) onConfirm();
  return decision;
}

/**
 * AC-pdc-08 / RULE-pdc-03: the card mounts this above the environment picker,
 * so the requirement is read before the environment is chosen and not found in
 * the log afterwards.
 */
export function MigrationNotice({ requirement }: { requirement: MigrationRequirement | null }) {
  const t = useTranslations('apps.detail.deploy.migration');
  if (!requirement) return null;

  return (
    <div
      data-migration="required"
      className="mt-3 rounded-sm border border-warning/30 bg-warning/5 p-3 text-fg"
    >
      <strong className="font-semibold">{t('title')}</strong>{' '}
      {t('body', { author: requirement.declaredBy, commit: requirement.declaredCommit })}
    </div>
  );
}

export interface DeployGateDialogProps {
  open: boolean;
  appName: string;
  gate: DeployGateModel;
  databaseName?: string | null;
  publishing?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * AC-pdc-08 / RULE-pdc-05: the production gate. It owns the backup
 * confirmation so no confirmation survives the dialog it was given in — the
 * next publication asks again.
 */
export function DeployGateDialog({
  open,
  appName,
  gate,
  databaseName = null,
  publishing = false,
  onCancel,
  onConfirm,
}: DeployGateDialogProps) {
  const titleId = useId();
  const [backupConfirmed, setBackupConfirmed] = useState(false);

  useEffect(() => {
    if (!open) setBackupConfirmed(false);
  }, [open]);

  return (
    <Dialog
      open={open}
      labelledBy={titleId}
      onClose={() => {
        // A publication already under way is not interrupted by Escape.
        if (!publishing) onCancel();
      }}
    >
      <DeployGateForm
        titleId={titleId}
        appName={appName}
        gate={gate}
        databaseName={databaseName}
        publishing={publishing}
        backupConfirmed={backupConfirmed}
        onBackupConfirmedChange={setBackupConfirmed}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    </Dialog>
  );
}

export interface DeployGateFormProps extends DeployGateState {
  titleId: string;
  appName: string;
  gate: DeployGateModel;
  databaseName: string | null;
  onBackupConfirmedChange: (confirmed: boolean) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

/** The gate's body: the elements the desktop gate presents, in reading order. */
export function DeployGateForm({
  titleId,
  appName,
  gate,
  databaseName,
  backupConfirmed,
  publishing,
  onBackupConfirmedChange,
  onCancel,
  onConfirm,
}: DeployGateFormProps) {
  const t = useTranslations('apps.detail.deploy.gate');
  const tCommon = useTranslations('common');
  const blockedId = `${titleId}-blocked`;
  const decision = resolveGatePublication({ backupConfirmed, publishing });

  return (
    <>
      <DialogTitle id={titleId}>{t('title', { app: appName })}</DialogTitle>
      <DialogDescription>
        {gate.count === 1
          ? t('summaryOne', { commit: gate.toCommit })
          : t('summary', { count: gate.count, from: gate.fromCommit, to: gate.toCommit })}
      </DialogDescription>

      <IrreversibleSteps gate={gate} />
      <GateStatusOutput gate={gate} />

      <BackupConfirmation
        databaseName={databaseName}
        backupConfirmed={backupConfirmed}
        publishing={publishing}
        blockedId={decision.blockedBy === 'backup' ? blockedId : null}
        onChange={onBackupConfirmedChange}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={publishing}>
          {tCommon('cancel')}
        </Button>
        <Button
          type="button"
          variant="danger"
          // The prototype paints this action solid, and the panel had no ink
          // for a solid danger ground: the variant's own `text-danger` over
          // its tint reads 3.3:1, so the button carried the literal the
          // prototype proposed. painel-peles declares that ink as a slot —
          // `--sobre-perigo`, behind `text-danger-fg` — and the literal is
          // gone (AC-pp-01, RULE-pp-07). Every skin owns the pair, so the
          // ratio is measured per skin instead of asserted once here.
          className="border-transparent bg-danger text-danger-fg hover:bg-danger/90"
          disabled={!decision.allowed}
          aria-describedby={decision.blockedBy === 'backup' ? blockedId : undefined}
          onClick={() => requestGatePublication({ backupConfirmed, publishing }, onConfirm)}
        >
          {publishing ? t('publishing') : t('confirm')}
        </Button>
      </DialogFooter>
    </>
  );
}

/** RULE-pdc-08: what this publication does that does not undo itself. */
function IrreversibleSteps({ gate }: { gate: DeployGateModel }) {
  const t = useTranslations('apps.detail.deploy.gate');

  return (
    <section className="mt-4 rounded-sm border border-danger/30 bg-danger/5 p-3 text-fg">
      <strong className="font-semibold">{t('irreversibleTitle')}</strong>
      <ul className="mt-2 list-disc pl-5">
        {gate.steps
          .filter((step) => step.irreversible)
          .map((step) => (
            <li key={step.id} className="mt-1">
              {step.id === 'migrate' ? (
                <>
                  <code className="font-mono">prisma migrate deploy</code>: {t('stepMigrate')}
                </>
              ) : (
                t('stepBuild', { host: gate.baseline.host })
              )}
            </li>
          ))}
      </ul>
    </section>
  );
}

/** RULE-pdc-08: the state the publication starts from. */
function GateStatusOutput({ gate }: { gate: DeployGateModel }) {
  const t = useTranslations('apps.detail.deploy.gate');
  const locale = useLocale();

  const formatDate = (value: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(new Date(value));

  const lines = deriveGateStatusLines(
    gate,
    {
      pending: t('statusPending'),
      migrations: t('statusMigrations'),
      none: t('statusNone'),
      current: t('statusCurrent'),
      never: t('statusNever'),
      target: t('statusTarget'),
    },
    formatDate,
  );

  return (
    <>
      <p className="mt-4 font-semibold">{t('statusTitle')}</p>
      <pre className="mt-2 max-h-[132px] overflow-auto rounded-sm border border-border bg-subtle p-3 font-mono text-xs leading-relaxed tabular-nums text-fg">
        {lines.join('\n')}
      </pre>
    </>
  );
}

/** RULE-pdc-05: the backup that releases the action, and what it covers. */
function BackupConfirmation({
  databaseName,
  backupConfirmed,
  publishing,
  blockedId,
  onChange,
}: {
  databaseName: string | null;
  backupConfirmed: boolean;
  publishing: boolean;
  blockedId: string | null;
  onChange: (confirmed: boolean) => void;
}) {
  const t = useTranslations('apps.detail.deploy.gate');

  return (
    <>
      <label className="mt-3 flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4 accent-focus"
          checked={backupConfirmed}
          disabled={publishing}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>
          {databaseName ? t('backupWithDatabase', { database: databaseName }) : t('backup')}
        </span>
      </label>
      {blockedId && (
        <p id={blockedId} className="mt-2 text-xs text-secondary">
          {t('blockedByBackup')}
        </p>
      )}
    </>
  );
}
