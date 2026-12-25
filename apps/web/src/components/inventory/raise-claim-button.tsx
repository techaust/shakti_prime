'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { warrantyClaimHref } from '../../screens/warranty-claim-href';
import { usePartOnPress } from '../screens/use-part-on-press';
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
  const { pending, opened, open, close } = usePartOnPress(loadDialog);
  return (
    <>
      <Button
        variant="secondary"
        pending={pending}
        onClick={(event) => {
          open(event.currentTarget);
        }}
      >
        {t('raise')}
      </Button>
      {opened === undefined ? null : (
        <opened.part.RaiseClaimDialog
          entityId={entityId}
          on={on}
          returnFocusTo={() => [opened.button]}
          onClose={close}
          onSaved={(claim) => {
            close();
            router.push(warrantyClaimHref(claim.entityId, claim.id));
          }}
        />
      )}
    </>
  );
}
