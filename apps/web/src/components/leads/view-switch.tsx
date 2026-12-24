import { cn } from '@shakti/ui';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

/**
 * List or Board: two ways to see the same leads, in the filter row of both (L7). The board is a
 * view of Leads and not a screen of its own, so the menu keeps one Leads entry. The search and the
 * person go along; the rest of a filter belongs to one of the two.
 */
export async function LeadsViewSwitch({
  current,
  keep = {},
}: {
  current: 'list' | 'board';
  keep?: Readonly<Record<string, string | undefined>>;
}) {
  const t = await getTranslations('leads');
  const kept = new URLSearchParams();
  for (const [name, value] of Object.entries(keep)) {
    if (value !== undefined && value !== '') kept.set(name, value);
  }
  const rest = kept.toString();
  const link = (view: 'list' | 'board', path: '/leads' | '/leads/board') => (
    <Link
      href={(rest === '' ? path : `${path}?${rest}`) as Route}
      aria-current={current === view ? 'page' : undefined}
      className={cn(
        'max-md:min-h-control-phone inline-flex h-8 items-center rounded-md px-3 font-medium max-md:h-auto',
        current === view
          ? 'bg-surface text-text border-border border'
          : 'text-text-muted hover:text-text border border-transparent',
      )}
    >
      {view === 'list' ? t('viewList') : t('viewBoard')}
    </Link>
  );
  return (
    <nav
      aria-label={t('viewLabel')}
      className="bg-surface-3 ml-auto inline-flex shrink-0 items-center rounded-lg p-0.5"
    >
      {link('list', '/leads')}
      {link('board', '/leads/board')}
    </nav>
  );
}
