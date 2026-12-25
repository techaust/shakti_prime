'use client';

import { Button } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { asked } from '../../screens/asked';
import type { StartCompany, StartHub } from './start-count-dialog';

const StartCountDialog = asked(() =>
  import('./start-count-dialog').then((m) => m.StartCountDialog),
);

/** *Start a count*, for whoever reviews counts, with its form. */
export function StartCount({
  companies,
  company,
  hubs,
}: {
  companies: readonly StartCompany[];
  company: number | undefined;
  hubs: readonly StartHub[];
}) {
  const t = useTranslations('inventory.counts.start');
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        onClick={() => {
          setOpen(true);
        }}
      >
        <AddIcon aria-hidden />
        {t('open')}
      </Button>
      {open && company !== undefined ? (
        <StartCountDialog
          company={company}
          companies={companies}
          hubs={hubs}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
