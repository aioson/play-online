'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '../ui/button.js';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card.js';
import { cn } from '../../lib/cn.js';
import {
  restoreDefaultAppearanceAction,
  setSkinAction,
  setThemeAction,
} from '../../lib/appearance-actions.js';
import {
  declaredThemeOf,
  SKINS,
  THEMES,
  type SkinGroup,
  type SkinId,
  type Theme,
} from '../../lib/skins.js';

// CAP-pp-appearance-surface — Configurações › Aparência.
//
// A superfície central da feature: sem ela as peles são inalcançáveis. Segue o
// protótipo aprovado — barra de pré-visualização presente em repouso, grade
// agrupada em assinatura, clássicas e ousadas, e as quatro ações — porque o
// que a tela precisava ensinar antes de qualquer clique é o mecanismo: tocar
// numa pele não grava nada, aplicar grava.
//
// A pré-visualização é só troca de atributo no elemento raiz. É o mesmo par
// que o servidor escreve, então o painel inteiro muda de pele sem nenhuma
// requisição, e sair da tela sem aplicar devolve a pele gravada (AC-pp-20).

const GROUP_ORDER: readonly SkinGroup[] = ['signature', 'classic', 'bold'] as const;

/** O que a última gravação produziu, nomeando a pele que ela aplicou. */
type AppliedResult =
  | { kind: 'applied'; skin: SkinId }
  | { kind: 'restored' }
  | { kind: 'failed' };

export interface AppearanceCardProps {
  /** A pele gravada, resolvida no servidor. */
  skin: SkinId;
  /** O tema gravado, ou o padrão declarado da pele enquanto ninguém escolheu. */
  theme: Theme;
  /** Se o tema veio de uma escolha (RULE-pp-05). */
  themeChosen: boolean;
}

export function AppearanceCard({ skin, theme, themeChosen }: AppearanceCardProps) {
  const t = useTranslations('settings.appearance');
  const [preview, setPreview] = useState<SkinId | null>(null);
  const [result, setResult] = useState<AppliedResult | null>(null);
  const [isPending, startTransition] = useTransition();

  // O tema que a pele em pré-visualização abriria: o escolhido, se houver, ou
  // o padrão declarado dela. É o que aplicar produziria, e não uma amostra.
  const previewTheme = (candidate: SkinId) => (themeChosen ? theme : declaredThemeOf(candidate));

  useSkinPreview(preview === null ? null : { skin: preview, theme: previewTheme(preview) }, {
    skin,
    theme,
  });

  const shown = preview ?? skin;
  const dirty = preview !== null && preview !== skin;

  const run = (action: () => Promise<{ ok: boolean }>, outcome: AppliedResult) => {
    startTransition(async () => {
      const saved = await action();
      // BR-pp-08: uma gravação que falha mantém a pele anterior e diz que a
      // escolha não foi salva. Só o caminho feliz solta a pré-visualização.
      if (!saved.ok) {
        setResult({ kind: 'failed' });
        return;
      }
      setPreview(null);
      setResult(outcome);
    });
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="text-base">{t('title')}</CardTitle>
            <CardDescription>{t('description')}</CardDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-[44px]"
            title={t('actions.restoreTitle')}
            disabled={isPending}
            onClick={() => run(restoreDefaultAppearanceAction, { kind: 'restored' })}
          >
            {t('actions.restore')}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <PreviewBar
          shown={shown}
          applied={skin}
          dirty={dirty}
          pending={isPending}
          onCancel={() => setPreview(null)}
          onApply={() => run(() => setSkinAction(shown), { kind: 'applied', skin: shown })}
        />

        <p className="text-sm text-muted">{t('skinLead')}</p>

        <SkinGrid
          shown={shown}
          applied={skin}
          themeOf={previewTheme}
          onPreview={(candidate) => setPreview(candidate)}
        />

        <p className="text-sm text-muted">{t('skinNote')}</p>

        <ThemeSegment
          theme={theme}
          pending={isPending}
          onPick={(option) => {
            startTransition(async () => {
              await setThemeAction(option);
            });
          }}
        />

        {result && (
          <p
            role="status"
            className={cn('text-sm', result.kind === 'failed' ? 'text-danger' : 'text-muted')}
          >
            {result.kind === 'applied'
              ? t('result.applied', { skin: t(`skins.${result.skin}.name`) })
              : t(`result.${result.kind}`)}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * A barra de pré-visualização, presente em repouso.
 *
 * Ela existe antes de qualquer clique, com Aplicar e Cancelar desabilitados,
 * porque é o que ensina o mecanismo: tocar numa pele não grava, aplicar grava.
 * Num protótipo anterior os botões só nasciam depois do primeiro toque, e quem
 * chegava na tela não descobria como uma pele em pré-visualização virava a
 * aplicada.
 */
function PreviewBar({
  shown,
  applied,
  dirty,
  pending,
  onCancel,
  onApply,
}: {
  shown: SkinId;
  applied: SkinId;
  dirty: boolean;
  pending: boolean;
  onCancel: () => void;
  onApply: () => void;
}) {
  const t = useTranslations('settings.appearance');

  return (
    <div
      role="status"
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-md border p-3 transition-colors',
        dirty ? 'border-primary-ink bg-primary/5' : 'border-border-strong bg-card-hover',
      )}
    >
      <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-muted">
        {t('preview.label')}
      </span>
      <span className="font-semibold">{dirty ? t(`skins.${shown}.name`) : t('preview.none')}</span>
      <span className="text-[13px] text-muted">
        {dirty
          ? t('preview.active', {
              skin: t(`skins.${shown}.name`),
              applied: t(`skins.${applied}.name`),
            })
          : t('preview.hint')}
      </span>
      <span className="ml-auto flex gap-2 max-sm:ml-0 max-sm:w-full">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="min-h-[44px]"
          disabled={!dirty || pending}
          onClick={onCancel}
        >
          {t('actions.cancel')}
        </Button>
        <Button
          type="button"
          size="sm"
          className="min-h-[44px]"
          disabled={!dirty || pending}
          onClick={onApply}
        >
          {pending ? t('actions.applying') : t('actions.apply')}
        </Button>
      </span>
    </div>
  );
}

/** A grade das peles, agrupada em assinatura, clássicas e ousadas. */
function SkinGrid({
  shown,
  applied,
  themeOf,
  onPreview,
}: {
  shown: SkinId;
  applied: SkinId;
  themeOf: (skin: SkinId) => Theme;
  onPreview: (skin: SkinId) => void;
}) {
  const t = useTranslations('settings.appearance');

  return (
    <div
      role="radiogroup"
      aria-label={t('skinLegend')}
      className="grid grid-cols-[repeat(auto-fill,minmax(min(210px,100%),1fr))] gap-3"
    >
      {GROUP_ORDER.flatMap((group) => {
        const entries = SKINS.filter((entry) => entry.group === group);
        if (entries.length === 0) return [];
        return [
          <p
            key={`group-${group}`}
            role="presentation"
            className="col-span-full mt-2 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-muted first:mt-0 after:h-px after:flex-1 after:bg-border after:content-['']"
          >
            {t(`groups.${group}`)}
          </p>,
          ...entries.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="radio"
              aria-checked={shown === entry.id}
              className={cn(
                'block min-w-0 overflow-hidden rounded-md border bg-card text-left transition-all',
                'hover:-translate-y-0.5 hover:border-border-hover hover:shadow-md',
                shown === entry.id ? 'border-primary-ink' : 'border-border',
              )}
              onClick={() => onPreview(entry.id)}
            >
              <SkinThumbnail skin={entry.id} theme={themeOf(entry.id)} />
              <span className="flex min-w-0 flex-col gap-1 p-3">
                <span className="flex min-w-0 flex-wrap items-center gap-2 font-semibold">
                  {t(`skins.${entry.id}.name`)}
                  {applied === entry.id && (
                    <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-primary-ink">
                      {t('appliedTag')}
                    </span>
                  )}
                </span>
                <span className="text-[11.5px] leading-[1.45] text-muted [overflow-wrap:anywhere]">
                  {t(`skins.${entry.id}.thesis`)}
                </span>
                <span className="font-mono text-[11px] tracking-[0.04em] text-muted">
                  {t('opensIn', { theme: t(`theme.${entry.declaredTheme}`).toLowerCase() })}
                </span>
              </span>
            </button>
          )),
        ];
      })}
    </div>
  );
}

/** O segmento de tema, gêmeo do atalho da barra do topo (AC-pp-16). */
function ThemeSegment({
  theme,
  pending,
  onPick,
}: {
  theme: Theme;
  pending: boolean;
  onPick: (theme: Theme) => void;
}) {
  const t = useTranslations('settings.appearance');

  return (
    <div className="space-y-2 border-t border-border pt-4">
      <h4 className="font-semibold">{t('theme.title')}</h4>
      <div
        role="group"
        aria-label={t('theme.legend')}
        className="inline-flex overflow-hidden rounded-sm border border-border-strong bg-card"
      >
        {THEMES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={theme === option}
            disabled={pending}
            className={cn(
              'min-h-[44px] px-3 text-[13px] font-medium transition-colors',
              'border-l border-border-strong first:border-l-0',
              theme === option ? 'bg-product/15 text-fg' : 'text-secondary hover:text-fg',
            )}
            onClick={() => onPick(option)}
          >
            {t(`theme.${option}`)}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted">{t('theme.note')}</p>
    </div>
  );
}

/**
 * A miniatura de uma pele, pintada pela própria pele.
 *
 * O bloco de cada pele vive num seletor de atributo, não em `:root`, então
 * declarar o par aqui redefine os slots para esta subárvore e o cartão mostra
 * o fundo, a superfície, o texto e a marca reais da pele que representa. Uma
 * amostra com os valores repetidos à mão seria uma cópia com prazo de
 * validade — e uma cor literal fora dos blocos de pele (RULE-pp-07).
 */
function SkinThumbnail({ skin, theme }: { skin: SkinId; theme: Theme }) {
  return (
    <span
      aria-hidden="true"
      data-skin={skin}
      data-theme={theme}
      className="flex h-[72px] flex-col justify-end gap-2 border-b border-border bg-bg p-2"
    >
      <span className="flex items-center gap-1">
        <i className="h-[7px] w-[7px] rounded-full bg-primary" />
        <i className="h-[3px] flex-1 rounded-sm bg-fg/30" />
      </span>
      <span className="flex flex-1 items-center gap-2 rounded-sm border border-fg/15 bg-card px-2">
        <span className="flex flex-1 flex-col gap-1">
          <i className="h-1 w-[70%] rounded-sm bg-fg/85" />
          <i className="h-[3px] w-[45%] rounded-sm bg-fg/40" />
        </span>
        <i className="h-[13px] w-[38px] rounded-sm bg-primary" />
      </span>
    </span>
  );
}

/**
 * Aplica a pele em pré-visualização ao painel inteiro, sem gravar nada.
 *
 * A limpeza devolve os atributos gravados, e é ela que cumpre "sair da tela
 * sem decidir descarta a pré-visualização": quando o card sai da árvore, o
 * painel volta para a pele aplicada (AC-pp-20).
 */
function useSkinPreview(
  preview: { skin: SkinId; theme: Theme } | null,
  applied: { skin: SkinId; theme: Theme },
) {
  const appliedRef = useRef(applied);
  appliedRef.current = applied;

  useEffect(() => {
    const root = document.documentElement;
    const shown = preview ?? appliedRef.current;
    root.dataset.skin = shown.skin;
    root.dataset.theme = shown.theme;

    return () => {
      root.dataset.skin = appliedRef.current.skin;
      root.dataset.theme = appliedRef.current.theme;
    };
  }, [preview?.skin, preview?.theme, applied.skin, applied.theme]);
}
