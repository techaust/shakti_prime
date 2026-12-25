'use client';

import { EmptyState } from '@shakti/ui';
import { DoneIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';

/** Converting with no lead open: the converter has none, or the open one was closed. */
export function NoneOpen({ hasLeads }: { hasLeads: boolean }) {
  const t = useTranslations('converting');
  return (
    <EmptyState
      icon={<DoneIcon />}
      title={t(hasLeads ? 'none.closedTitle' : 'none.title')}
      message={t(hasLeads ? 'lead.empty' : 'none.message')}
    />
  );
}
