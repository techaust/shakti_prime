'use client';

import type { PriceAsRead, PriceListItemDto, PricesOnListsDto } from '@shakti/contracts';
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
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SyntheticEvent } from 'react';
import { readPriceSheet, setPrice } from '../../actions/pricing';
import { formatDate, formatRupees } from '../../screens/format';
import { moneyFromTyped } from '../../screens/typed-money';
import { listNameOf } from '../../screens/price-words';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useAsRead } from '../screens/use-as-read';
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
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** A refusal told of what the page behind the form does not show yet. */
  const [behind, setBehind] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const turn = (to: boolean) => {
    setOpen(to);
    if (to || !behind) return;
    setBehind(false);
    router.refresh();
  };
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
      <Dialog open={open} onOpenChange={turn}>
        <DialogContent closeLabel={common('close')} returnFocusTo={() => [button.current]}>
          <SetPriceForm
            target={target}
            lists={lists}
            companies={companies}
            onClose={() => {
              turn(false);
            }}
            onChanged={() => {
              setBehind(true);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function SetPriceForm({
  target,
  lists: onThePage,
  companies,
  onClose,
  onChanged,
}: {
  target: PriceTarget;
  lists: readonly ListWithPrice[];
  companies: Readonly<Record<number, string>>;
  onClose: () => void;
  onChanged: () => void;
}) {
  const words = useTranslations('priceMaster');
  const t = useTranslations('priceMaster.setPrice');
  const common = useTranslations('common');
  const router = useRouter();
  // As the form was opened: the page may be read again under it, and says nothing of what changed.
  // So the press is refused with who changed what, and one whose answer was lost goes again as it was.
  const [lists] = useState(onThePage);
  const [listId, setListId] = useState(lists[0]?.id ?? '');
  const [typedWrong, setTypedWrong] = useState(false);
  const commas = useSentCommas();
  const { run, pending, failure } = useSetsWhatStands(setPrice);
  /** The list the last press was for: what it was told is not said of another. */
  const [sentTo, setSentTo] = useState(listId);
  const list = lists.find((l) => l.id === listId);
  // The words of the form are made of what the next press sends, so that both are one.
  const { seen, changed, otherFailure } = useAsRead<PriceAsRead>(
    { state: list?.state ?? 'draft', price: list?.price ?? null },
    sentTo === listId ? failure : undefined,
    {
      state: { label: t('listNow'), show: (state) => words(`state.${state}`) },
      price: { label: t('price'), show: (price) => price && formatRupees(price) },
    },
  );
  const { fieldError, formFailure } = useFieldFailure(otherFailure, FIELDS);
  const meaning =
    list === undefined
      ? undefined
      : t(`means.${seen.state === 'live' ? 'live' : seen.state === 'draft' ? 'draft' : 'later'}`, {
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
      seen,
    };
    setSentTo(list.id);
    run(input, {
      onDone: (saved: PriceListItemDto) => {
        toast.success(t('done', { price: formatRupees(saved.price), item: target.name }));
        onClose();
        router.refresh();
      },
      readAgain: () => {
        router.refresh();
      },
      onRefused: onChanged,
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
                state: words(`state.${l.id === listId ? seen.state : l.state}`),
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
          seen.price === null
            ? t('priceHelper', { unit: target.unit })
            : t('priceNow', { unit: target.unit, price: formatRupees(seen.price) })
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
      {changed === undefined ? null : <ChangedFacts {...changed} />}
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t(seen.state === 'live' ? 'submitLive' : 'submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}
