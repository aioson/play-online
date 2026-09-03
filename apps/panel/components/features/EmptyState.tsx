import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { PackagePlus, Store } from 'lucide-react';
import { Button } from '../ui/button.js';

// Phase 3 (panel-ui-core, slice 31) — empty state card.
// Architect D3-6: single centered card with primary CTA (install wizard
// Phase 4) + secondary link (marketplace external link).
//
// Reusable across other zero-states later (no installed domain, no audit
// rows, etc.) — i18n key namespace selected by caller via props.
export interface EmptyStateProps {
  title: string;
  body: string;
  primaryCta: { href: string; label: string; external?: boolean };
  secondaryCta?: { href: string; label: string; external?: boolean };
}

export function EmptyState({
  title,
  body,
  primaryCta,
  secondaryCta,
}: EmptyStateProps) {
  return (
    <div className="flex min-h-[24rem] items-center justify-center">
      <div className="w-full max-w-md rounded-md border border-border bg-card p-8 text-center shadow-sm">
        <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary-ink">
          <PackagePlus className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-2 text-sm text-muted">{body}</p>
        <div className="mt-6 flex flex-col items-center gap-2">
          <PrimaryLink {...primaryCta}>
            <Button className="w-full">{primaryCta.label}</Button>
          </PrimaryLink>
          {secondaryCta && (
            <SecondaryLink {...secondaryCta}>
              <Button variant="ghost" size="sm">
                <Store className="mr-2 h-4 w-4" aria-hidden="true" />
                {secondaryCta.label}
              </Button>
            </SecondaryLink>
          )}
        </div>
      </div>
    </div>
  );
}

interface LinkProps {
  href: string;
  external?: boolean;
  children: React.ReactNode;
}

function PrimaryLink({ href, external, children }: LinkProps) {
  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  }
  return <Link href={href}>{children}</Link>;
}

const SecondaryLink = PrimaryLink;

// Convenience: pre-bound empty state for the /apps zero-app case.
// Reads i18n keys directly so the consumer only needs to import this.
export function AppsEmptyState() {
  const t = useTranslations('apps.empty');
  return (
    <EmptyState
      title={t('title')}
      body={t('body')}
      primaryCta={{ href: '/install', label: t('primaryCta') }}
      secondaryCta={{
        href: 'https://aioson.com/marketplace',
        label: t('secondaryCta'),
        external: true,
      }}
    />
  );
}
