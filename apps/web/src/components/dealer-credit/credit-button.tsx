'use client';

import type { DealerStandingRowDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { ChangeIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { asked } from '../screens/asked';
import type { CreditFormKind } from './credit-forms';

// The forms are loaded only when someone opens one.
const CreditFormDialog = asked(() => import('./credit-forms').then((m) => m.CreditFormDialog));

/** Opens the form of a dealer's dues, or of the credit limit and days. */
export function CreditButton({
  kind,
  dealer,
  company,
  look,
  onSaved,
}: {
  kind: CreditFormKind;
  dealer: DealerStandingRowDto;
  company: string;
  /** The page's main button, one beside it, or one in a row, which names its dealer to a voice reader. */
  look: 'main' | 'beside' | 'row';
  onSaved: () => void;
}) {
  const t = useTranslations('dealerCredit');
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        variant={look === 'main' ? 'primary' : 'secondary'}
        aria-label={look === 'row' ? t('enterDuesOf', { name: dealer.name }) : undefined}
        onClick={() => {
          setOpen(true);
        }}
      >
        {look === 'row' ? null : <ChangeIcon aria-hidden className="max-md:hidden" />}
        {kind === 'dues'
          ? t('enterDues')
          : t(dealer.creditLimit === null ? 'setTerms' : 'changeTerms')}
      </Button>
      {open ? (
        <CreditFormDialog
          kind={kind}
          dealer={dealer}
          company={company}
          returnFocusTo={() => [button.current, document.getElementById('main-content')]}
          onClose={() => {
            setOpen(false);
          }}
          onSaved={() => {
            setOpen(false);
            onSaved();
          }}
          onMaybeSaved={onSaved}
        />
      ) : null}
    </>
  );
}
