'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { Gauge, PauseCircle, PlayCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '../ui/button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.js';
import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '../ui/dialog.js';
import {
  pauseAiUsageAction,
  resumeAiUsageAction,
  type AiUsageActionResult,
  type AiUsageRowView,
  type AiUsageState,
} from '../../lib/llm-actions.js';

// gateway-ia-central Phase 1 (CAP-gic-operator-usage, AC-gic-19, AC-gic-20,
// AC-gic-21) — a seção Consumo de `Configurações › Conexões LLM`.
//
// Uma linha por (conta, app): quem é o cliente, onde o app dele roda, quanto
// da franquia e dos extras já foi, o que está pendente de entrega e em que
// estado a IA dele está. E a alavanca do operador sobre aquela linha: pausar e
// retomar, sempre pelo modal do painel (`status-change-confirmation`).
//
// O que nunca aparece aqui: prompt, resposta ou trecho de conversa
// (RULE-gic-10). A linha não tem esses campos para mostrar.

/** O cliente como o operador o reconhece: e-mail, ou o id da conta sem ele. */
export function usageClientLabel(row: Pick<AiUsageRowView, 'email' | 'accountId'>): string {
  return row.email ?? row.accountId;
}

export type UsageActionKind = 'pause' | 'resume';

/**
 * A alavanca de cada linha. Pausada oferece retomar; revogada não oferece
 * nada, porque não há credencial viva para pausar — uma reinstalação traz a
 * linha de volta ao estado dela.
 */
export function usageActionFor(state: AiUsageState): UsageActionKind | null {
  if (state === 'revoked') return null;
  return state === 'paused' ? 'resume' : 'pause';
}

/** A mesma granularidade das datas do resto de Configurações. */
export function formatUsageTime(iso: string | null): string | null {
  if (!iso) return null;
  return iso.slice(0, 16).replace('T', ' ');
}

/**
 * Um clique que chega logo depois de o modal abrir é o segundo clique de um
 * duplo clique, não uma decisão. O botão do verbo ignora esse clique em vez de
 * confirmar por acidente (`status-change-confirmation`).
 */
export const CONFIRM_ARM_MS = 400;

export function isConfirmArmed(openedAt: number, now: number): boolean {
  return now - openedAt >= CONFIRM_ARM_MS;
}

/** Texto e tom de cada estado. O texto é o estado; a cor só acompanha. */
const STATE_TONE: Record<AiUsageState, string> = {
  active: 'text-success',
  paused: 'text-warning',
  subscription_inactive: 'text-muted',
  exhausted: 'text-warning',
  revoked: 'text-danger',
};

/** Onde o app do cliente roda: cada instalação com o rótulo dela. */
function UsageInstallations({ row }: { row: AiUsageRowView }) {
  const t = useTranslations('settings.aiUsage');
  const labels = row.installations.map((installation) => {
    const where =
      installation.kind === 'hosted'
        ? t('installationHosted', { label: installation.label })
        : t('installationVps', { label: installation.label });
    return installation.revoked ? `${where} (${t('installationRevoked')})` : where;
  });

  return (
    <div className="text-xs text-secondary">
      <span className="text-muted">{t('installations')}: </span>
      {labels.length === 0 ? t('noInstallations') : labels.join(' · ')}
    </div>
  );
}

/** Os quatro números da linha, em algarismos tabulares. */
function UsageFigures({ row, used }: { row: AiUsageRowView; used: number }) {
  const t = useTranslations('settings.aiUsage');
  const figures: Array<[label: string, value: string | number]> = [
    [t('allowance'), t('allowanceValue', { used, total: row.allowanceTotal })],
    [t('extras'), row.extraRemaining],
    [t('pending'), row.pendingDeliveries],
    [t('lastUsed'), formatUsageTime(row.lastUsedAt) ?? t('neverUsed')],
  ];

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
      {figures.map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted">{label}</dt>
          <dd className="tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface UsageRowProps {
  row: AiUsageRowView;
  onAction: (kind: UsageActionKind) => void;
}

export function UsageRow({ row, onAction }: UsageRowProps) {
  const t = useTranslations('settings.aiUsage');
  const client = usageClientLabel(row);
  const action = usageActionFor(row.state);
  const used = Math.max(0, row.allowanceTotal - row.allowanceRemaining);

  return (
    <div
      data-usage-row={`${row.accountId} ${row.appSlug}`}
      className="flex flex-col gap-3 rounded-sm border border-border p-3 sm:flex-row sm:items-start"
    >
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={row.email ? 'truncate font-medium' : 'truncate font-mono text-xs'}>{client}</span>
          <span className="rounded-sm bg-subtle px-1.5 py-0.5 font-mono text-xs text-secondary">{row.appSlug}</span>
          <span data-usage-state={row.state} className={`text-xs font-semibold ${STATE_TONE[row.state]}`}>
            {t(`states.${row.state}`)}
          </span>
        </div>

        <UsageInstallations row={row} />
        <UsageFigures row={row} used={used} />
      </div>

      {action && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          aria-label={t(action === 'pause' ? 'pauseAriaLabel' : 'resumeAriaLabel', { client, app: row.appSlug })}
          onClick={() => onAction(action)}
        >
          {action === 'pause' ? (
            <PauseCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <PlayCircle className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          )}
          {t(action)}
        </Button>
      )}
    </div>
  );
}

export interface UsageConfirmBodyProps {
  titleId: string;
  kind: UsageActionKind;
  row: AiUsageRowView;
  busy: boolean;
  errorMessage: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

/** O miolo do modal: título com cliente e app, a consequência, cancelar e o verbo. */
export function UsageConfirmBody({ titleId, kind, row, busy, errorMessage, onCancel, onConfirm }: UsageConfirmBodyProps) {
  const t = useTranslations('settings.aiUsage');
  const tCommon = useTranslations('common');
  const values = { client: usageClientLabel(row), app: row.appSlug };

  return (
    <>
      <DialogTitle id={titleId}>{t(kind === 'pause' ? 'pauseTitle' : 'resumeTitle', values)}</DialogTitle>
      <DialogDescription>{t(kind === 'pause' ? 'pauseConsequence' : 'resumeConsequence')}</DialogDescription>

      {errorMessage && (
        <p className="mt-3 text-sm text-danger" role="alert">
          {t('failed', { reason: errorMessage })}
        </p>
      )}

      <DialogFooter>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          {tCommon('cancel')}
        </Button>
        <Button
          variant={kind === 'pause' ? 'danger' : 'default'}
          size="sm"
          // Gancho estável para o roteiro: o nome acessível do verbo também casa
          // com o botão da linha, e num `<dialog>` nativo encadear papéis devolve
          // o container.
          data-usage-confirm={kind}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? t(kind === 'pause' ? 'pausing' : 'resuming') : t(kind)}
        </Button>
      </DialogFooter>
    </>
  );
}

export interface PendingUsageAction {
  kind: UsageActionKind;
  row: AiUsageRowView;
}

/**
 * Roda a ação escolhida no modal. Separado do componente para o teste provar
 * o caminho de confirmar sem montar a árvore: é aqui que conta e app saem da
 * linha, e é só aqui que a action do servidor é chamada.
 */
export function runUsageAction(
  pending: PendingUsageAction,
  actions: {
    pause: (accountId: string, appSlug: string) => Promise<AiUsageActionResult>;
    resume: (accountId: string, appSlug: string) => Promise<AiUsageActionResult>;
  } = { pause: pauseAiUsageAction, resume: resumeAiUsageAction },
): Promise<AiUsageActionResult> {
  const run = pending.kind === 'pause' ? actions.pause : actions.resume;
  return run(pending.row.accountId, pending.row.appSlug);
}

export interface AiUsageSectionProps {
  /** `null` quando o serviço de hosting não respondeu. */
  rows: AiUsageRowView[] | null;
  /** O motivo da falha de leitura, para o operador saber o que olhar. */
  unavailableReason?: string | null;
}

export function AiUsageSection({ rows, unavailableReason }: AiUsageSectionProps) {
  const t = useTranslations('settings.aiUsage');
  const titleId = useId();
  const [pending, setPending] = useState<PendingUsageAction | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const openedAt = useRef(0);

  const close = () => {
    if (isPending) return;
    setPending(null);
    setErrorMessage(null);
  };

  const confirm = () => {
    const target = pending;
    if (!target || isPending || !isConfirmArmed(openedAt.current, Date.now())) return;
    startTransition(async () => {
      const result = await runUsageAction(target);
      if (result.ok) {
        setPending(null);
        setErrorMessage(null);
      } else {
        setErrorMessage(result.errorMessage);
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Gauge className="h-4 w-4" aria-hidden="true" />
          {t('title')}
        </CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows === null ? (
          <p role="status" className="text-sm text-muted">
            {t('unavailable')}
            {unavailableReason ? ` (${unavailableReason})` : ''}
          </p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted">{t('empty')}</p>
        ) : (
          rows.map((row) => (
            <UsageRow
              key={`${row.accountId} ${row.appSlug}`}
              row={row}
              onAction={(kind) => {
                openedAt.current = Date.now();
                setErrorMessage(null);
                setPending({ kind, row });
              }}
            />
          ))
        )}
      </CardContent>

      <Dialog open={pending !== null} onClose={close} labelledBy={titleId}>
        {pending && (
          <UsageConfirmBody
            titleId={titleId}
            kind={pending.kind}
            row={pending.row}
            busy={isPending}
            errorMessage={errorMessage}
            onCancel={close}
            onConfirm={confirm}
          />
        )}
      </Dialog>
    </Card>
  );
}
