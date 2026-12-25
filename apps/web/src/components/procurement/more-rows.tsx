'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link, { useLinkStatus } from 'next/link';
import { MOST_STEPS } from '../../screens/buying-list';

/**
 * The foot of a list with more rows than it shows: Load more is a link to the longer list, which
 * the way back then finds as long as it was. A list as long as it gets says how to find the rest.
 */
export function MoreRows({ steps, href }: { steps: number; href: string }) {
  const t = useTranslations('common');
  if (steps >= MOST_STEPS) {
    return <p className="text-text-muted">{t('findTheRest')}</p>;
  }
  return (
    <Button asChild variant="secondary" size="sm" className="self-start">
      <Link href={href} scroll={false} replace prefetch={false}>
        <WhileItLoads>{t('loadMore')}</WhileItLoads>
      </Link>
    </Button>
  );
}

function WhileItLoads({ children }: { children: string }) {
  const { pending } = useLinkStatus();
  return (
    <span aria-busy={pending || undefined} className={pending ? 'opacity-60' : undefined}>
      {children}
    </span>
  );
}
