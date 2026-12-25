'use client';

import type { PriceListItemDto, PricesOnListsDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  toast,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SyntheticEvent } from 'react';
import { readPriceSheet, setPrice } from '../../actions/pricing';
import { formatDate, formatRupees } from '../../screens/format';
import { moneyFromTyped } from '../../screens/typed-money';
import { listNameOf } from '../../screens/price-words';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useSentCommas } from '../screens/use-sent-commas';
import { useSetsWhatStands } from '../sales-lists/after-lost';

type ListWithPrice = PricesOnListsDto['lists'][number];

const FIELDS = ['price', 'reason'] as const;

export interface PriceTarget {
  key: { itemId: string } | { kitId: string };
  name: string;
  /** What the price is for one of: "piece". */
  unit: string;
}

/**
 * Set a price: the page's main button for an Executive. It asks which list first and says what that
 * means, since a price on a list in use reaches the next quote at once.
 */
export function SetPriceButton({
  target,
  lists,
  companies,
}: {
  target: PriceTarget;
  /** The lists this person may change now, the drafts first. */
  lists: readonly ListWithPrice[];
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('priceMaster.setPrice');
  const common = useTranslations('common');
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
        {t('button')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={common('close')} returnFocusTo={() => [button.current]}>
          <SetPriceForm
            target={target}
            lists={lists}
            companies={companies}
            onClose={() => {
              setOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function SetPriceForm({
  target,
  lists,
  companies,
  onClose,
}: {
  target: PriceTarget;
  lists: readonly ListWithPrice[];
  companies: Readonly<Record<number, string>>;
  onClose: () => void;
}) {
  const words = useTranslations('priceMaster');
  const t = useTranslations('priceMaster.setPrice');
  const common = useTranslations('common');
  const router = useRouter();
  const [listId, setListId] = useState(lists[0]?.id ?? '');
  const [typedWrong, setTypedWrong] = useState(false);
  const commas = useSentCommas();
  const { run, pending, failure } = useSetsWhatStands(setPrice);
  const { fieldError, formFailure } = useFieldFailure(failure, FIELDS);
  const list = lists.find((l) => l.id === listId);
  const meaning =
    list === undefined
      ? undefined
      : t(`means.${list.state === 'live' ? 'live' : list.state === 'draft' ? 'draft' : 'later'}`, {
          from: formatDate(list.effectiveFrom),
        });

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || list === undefined) return;
    const data = new FormData(e.currentTarget);
    const price = moneyFromTyped(formText(data, 'price'));
    const wrong = price === undefined || Number(price) <= 0;
    setTypedWrong(wrong);
    commas.keep(e.currentTarget, ['price']);
    if (wrong) return;
    const reason = formText(data, 'reason').trim();
    const rowId = 'itemId' in target.key ? target.key.itemId : target.key.kitId;
    const input = {
      priceListId: list.id,
      ...target.key,
      price,
      ...(reason === '' ? {} : { reason }),
      // What the form said of a draft is not true of a list approved meanwhile.
      ...(list.state === 'draft' ? { draftOnly: true } : {}),
    };
    run(input, {
      onDone: (saved: PriceListItemDto) => {
        toast.success(t('done', { price: formatRupees(saved.price), item: target.name }));
        onClose();
        router.refresh();
      },
      readAgain: () => {
        router.refresh();
      },
      onRefused: (error) => {
        // Approved meanwhile: the form says what a price on it means now.
        if (error === 'price_list_not_draft') router.refresh();
      },
      read: () => readPriceSheet({ priceListId: list.id, view: 'all', rowId, limit: 1 }),
      stands: (now, saved) => now.items[0]?.price === saved.price,
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('title', { item: target.name })}</DialogTitle>
        <DialogDescription>{t('intro')}</DialogDescription>
      </DialogHeader>
      <Field id="set-price-list" label={t('list')} helper={meaning}>
        <Select
          value={listId}
          onChange={(e) => {
            setListId(e.currentTarget.value);
          }}
        >
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {t('option', {
                list: listNameOf(words, l, companies),
                state: words(`state.${l.state}`),
                from: formatDate(l.effectiveFrom),
              })}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        id="set-price-amount"
        label={t('price')}
        helper={
          list?.price == null
            ? t('priceHelper', { unit: target.unit })
            : t('priceNow', { unit: target.unit, price: formatRupees(list.price) })
        }
        error={typedWrong ? (commas.said('price') ?? t('priceWrong')) : fieldError('price')}
      >
        <Input name="price" inputMode="decimal" autoComplete="off" className="tabular-nums" />
      </Field>
      <Field
        id="set-price-reason"
        label={t('reason')}
        helper={t('reasonHelper')}
        error={fieldError('reason')}
      >
        <Input name="reason" maxLength={200} autoComplete="off" />
      </Field>
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t(list?.state === 'live' ? 'submitLive' : 'submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}
