'use client';

import { useTranslations } from 'next-intl';
import { Suspense, use } from 'react';
import { formatCount } from '../../screens/format-count';

/** How many a view holds: its tab's count, which comes after the list as the dearer read. */
export type ViewTotal = { count: number; more?: boolean } | undefined;

interface ShownProps {
  shown: number;
  total: Promise<ViewTotal>;
}

/** Where a list stands while more follow: "25 of 84 shown", and "25 shown" until the count is here. */
export function ShownOf({ shown, total }: ShownProps) {
  const t = useTranslations('leadsList');
  return (
    <Suspense fallback={t('shown', { shown: formatCount(shown) })}>
      <Counted shown={shown} total={total} />
    </Suspense>
  );
}

function Counted({ shown, total }: ShownProps) {
  const t = useTranslations('leadsList');
  const all = use(total);
  const some = formatCount(shown);
  // Counted a moment before the list was read on: never fewer than what stands there.
  if (all === undefined || all.count <= shown) return t('shown', { shown: some });
  const count = formatCount(all.count);
  return t('shownOf', { shown: some, total: all.more === true ? t('moreThan', { count }) : count });
}
