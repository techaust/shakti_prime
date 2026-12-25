'use client';

import type { MoreItem } from '@shakti/ui/more-menu';
import { Button } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { priceListHref } from '../../screens/prices';
import { moreButton } from '../sales-lists/use-refusal';
import { asked } from '../screens/asked';
import { PageMore } from '../shell/page-more';

/** The form of a new list, fetched when it is first opened. */
const NewListDialog = asked(() => import('./new-list-dialog').then((m) => m.NewListDialog));

interface Whose {
  companies: Readonly<Record<number, string>>;
  forEveryCompany: boolean;
}

/** Start a new price list, as a button of its own; the draft opens once it is made. */
export function NewListButton({
  quiet = false,
  ...whose
}: Whose & {
  /** Another button on the page is what the person came for: a draft waits to be reviewed. */
  quiet?: boolean;
}) {
  const t = useTranslations('priceMaster');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        variant={quiet ? 'secondary' : 'primary'}
        onClick={() => {
          setOpen(true);
        }}
      >
        <AddIcon aria-hidden />
        {t('newList')}
      </Button>
      {open ? (
        <NewListDialog
          {...whose}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
          onCreated={(list) => {
            router.push(priceListHref(list.id));
          }}
        />
      ) : null}
    </>
  );
}

/** What the items and the kits offer beside their main button. */
export function PricesMore({
  newList,
  importItems,
}: {
  /** For whoever starts price lists. */
  newList: Whose | undefined;
  importItems: boolean;
}) {
  const t = useTranslations('priceMaster');
  const items = useTranslations('catalogue');
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const label = t('more');
  const offers: MoreItem[] = [
    ...(newList === undefined
      ? []
      : [
          {
            id: 'new-list',
            label: t('newList'),
            onSelect: () => {
              setOpen(true);
            },
          },
        ]),
    ...(importItems
      ? [{ id: 'import', label: items('importItems'), href: '/imports/new?kind=items' }]
      : []),
  ];
  if (offers.length === 0) return null;
  return (
    <>
      <PageMore label={label} items={offers} />
      {open && newList !== undefined ? (
        <NewListDialog
          {...newList}
          returnFocusTo={moreButton(label)}
          onClose={() => {
            setOpen(false);
          }}
          onCreated={(list) => {
            router.push(priceListHref(list.id));
          }}
        />
      ) : null}
    </>
  );
}
