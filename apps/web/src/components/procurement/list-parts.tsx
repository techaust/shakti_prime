'use client';

import { Button } from '@shakti/ui';
import { FailedState } from '@shakti/ui/failed-state';
import { useTranslations } from 'next-intl';
import Link, { useLinkStatus } from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { ErrorKey } from '../../i18n/types';
import { MOST_STEPS } from '../../screens/buying-list';
import type { CommandFailure } from '../screens/use-command';

// What the lists and records of buying share (docs/08-design-system.md §6): the place of a read that
// failed, and the foot of a list that grows.

/** In the place of what did not load: the rest of the page stays, and Try again reads it anew. */
export function ReadAgain({ title, failure }: { title: string; failure: CommandFailure }) {
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  const t = useTranslations('listWait');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const key = failure.error as ErrorKey;
  return (
    <FailedState
      title={title}
      detail={errors(errors.has(key) ? key : 'internal')}
      {...(failure.reference === undefined
        ? {}
        : { reference: app('reference', { reference: failure.reference }) })}
      retryLabel={t('tryAgain')}
      pending={pending}
      onRetry={() => {
        startTransition(() => {
          router.refresh();
        });
      }}
    />
  );
}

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
