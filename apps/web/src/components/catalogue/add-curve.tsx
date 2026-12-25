'use client';

import type { ItemDetailDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

/** The curve's form, fetched when it is first opened. */
const CurveFormDialog = dynamic(() => import('./curve-form').then((m) => m.CurveFormDialog));

/** The way to a pump's first curve, where the page says that it has none. */
export function AddCurve({ item }: { item: ItemDetailDto }) {
  const t = useTranslations('catalogue.item');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div>
      <Button
        ref={button}
        variant="secondary"
        onClick={() => {
          setOpen(true);
        }}
      >
        <AddIcon aria-hidden />
        {t('addCurve')}
      </Button>
      {open ? (
        <CurveFormDialog
          item={item}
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
    </div>
  );
}
