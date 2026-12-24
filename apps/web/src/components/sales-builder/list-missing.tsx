'use client';

import { Button } from '@shakti/ui';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { customerHref } from '../../screens/customers';

/**
 * Nothing can be priced for the customer: no price list is chosen for them, or the one chosen is not
 * in use today. It says who mends it, and gives an Executive the way there.
 */
export function ListMissing({
  what,
  setsLists,
  accountId,
  entityId,
}: {
  what: 'tier' | 'list';
  setsLists: boolean;
  accountId: string;
  entityId: number;
}) {
  const t = useTranslations(`salesBuilder.listMissing`);
  return (
    <WaitBand
      tone={setsLists ? 'you' : 'others'}
      title={t(`${what}.title`)}
      detail={t(`${what}.detail`)}
      {...(setsLists
        ? {
            action: (
              <Button asChild>
                <Link
                  href={
                    what === 'tier' ? customerHref(accountId, entityId) : ('/price-master' as Route)
                  }
                >
                  {t(`${what}.step`)}
                </Link>
              </Button>
            ),
          }
        : { who: t(`${what}.who`) })}
    />
  );
}
