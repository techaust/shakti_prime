'use client';

import type { SoldWarrantyDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

// The dialog loads on first use, so the page ships only the button.
const RaiseSoldClaimDialog = dynamic(() =>
  import('./raise-sold-claim-dialog').then((m) => m.RaiseSoldClaimDialog),
);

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
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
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
        <RaiseSoldClaimDialog
          entityId={entityId}
          goods={goods}
          showOrder={showOrder}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
          onSaved={() => {
            setOpen(false);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}
