'use client';

import type { DealerStandingDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { customerHref } from '../../screens/customers';
import { PageMore } from '../shell/page-more';
import { CreditButton } from './credit-button';
import type { CreditFormKind } from './credit-forms';

/** One of the page's two forms; the page reads the dealer again once it is saved. */
export function DealerAction({
  kind,
  look,
  dealer,
  company,
}: {
  kind: CreditFormKind;
  look: 'main' | 'beside';
  dealer: DealerStandingDto;
  company: string;
}) {
  const router = useRouter();
  return (
    <CreditButton
      kind={kind}
      look={look}
      dealer={dealer}
      company={company}
      onSaved={() => {
        router.refresh();
      }}
    />
  );
}

/** What else there is to do for a dealer. */
export function DealerMore({ dealer }: { dealer: DealerStandingDto }) {
  const t = useTranslations('dealerCredit.one');
  const common = useTranslations('common');
  return (
    <PageMore
      label={common('rowActions', { name: dealer.name })}
      items={[
        {
          id: 'customer',
          label: t('openCustomer'),
          href: customerHref(dealer.accountId, dealer.entityId),
        },
      ]}
    />
  );
}
