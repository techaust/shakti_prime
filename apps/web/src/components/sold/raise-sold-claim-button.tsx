'use client';

import type { SoldWarrantyDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { usePartOnPress } from '../screens/use-part-on-press';

// The dialog loads on first use, so the page ships only the button.
const loadDialog = () => import('./raise-sold-claim-dialog');

export type SoldGoods = SoldWarrantyDto['goods'][number];

/** Raise a warranty claim for goods the person sold; the page then shows it with the stores. */
export function RaiseSoldClaimButton({
  entityId,
  goods,
  showOrder,
}: {
  entityId: number;
  goods: readonly SoldGoods[];
  showOrder: boolean;
}) {
  const t = useTranslations('soldOrders.warranty');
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
        <opened.part.RaiseSoldClaimDialog
          entityId={entityId}
          goods={goods}
          showOrder={showOrder}
          returnFocusTo={() => [opened.button]}
          onClose={close}
          onSaved={() => {
            close();
            router.refresh();
          }}
        />
      )}
    </>
  );
}
