'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRef, useState } from 'react';

/** The confirmation, fetched when an Executive first opens it rather than with the page. */
const ReadAgainDialog = dynamic(() => import('./read-again-dialog').then((m) => m.ReadAgainDialog));

/**
 * G5 Tally restored from a backup (docs/runs/phase5/g5-phase5-exit.md, question a; INCIDENTS §40):
 * the button beside one linked Tally company that opens the confirmation to read it again from its
 * first record; focus comes back to it when the confirmation closes.
 */
export function ReadAgainButton({
  connectorId,
  entityId,
  tallyCompany,
  companyName,
}: {
  connectorId: string;
  entityId: number;
  tallyCompany: string;
  companyName: string;
}) {
  const t = useTranslations('tallyConnectors.readAgain');
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        ref={button}
        variant="ghost"
        size="sm"
        aria-label={t('openLabel', { tally: tallyCompany, company: companyName })}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('open')}
      </Button>
      {open ? (
        <ReadAgainDialog
          connectorId={connectorId}
          entityId={entityId}
          tallyCompany={tallyCompany}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
