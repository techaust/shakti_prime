'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { warrantyClaimHref } from '../../screens/warranty-claim-href';
import { AskedForm } from './asked-form';
import type { RaiseClaimOn } from './raise-claim-dialog';

// The dialog loads on first use, so Account 360 and the serial's page ship only the button.
const loadDialog = () => import('./raise-claim-dialog');

/**
 * Start a warranty claim (R3, docs/03-roadmap-appendix/phase3.md §7.5): on Account 360 for the
 * customer, on a serial's page for that serial. The new claim's sheet opens once it is started.
 */
export function RaiseClaimButton({ entityId, on }: { entityId: number; on: RaiseClaimOn }) {
  const t = useTranslations('warranty');
  const router = useRouter();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        onClick={() => {
          setOpen(true);
        }}
      >
        {t('raise')}
      </Button>
      {open ? (
        <AskedForm
          load={loadDialog}
          coming={t('raise')}
          failed={t('ask.notOpened')}
          onClose={close}
        >
          {({ RaiseClaimDialog }) => (
            <RaiseClaimDialog
              entityId={entityId}
              on={on}
              returnFocusTo={() => [button.current]}
              onClose={close}
              onSaved={(claim) => {
                close();
                router.push(warrantyClaimHref(claim.entityId, claim.id));
              }}
            />
          )}
        </AskedForm>
      ) : null}
    </>
  );
}
