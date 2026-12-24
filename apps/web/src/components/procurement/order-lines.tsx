'use client';

import type { ItemVendorDto } from '@shakti/contracts';
import { Button, Field, Input } from '@shakti/ui';
import { CloseIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { vendorHref } from '../../screens/buying-links';
import { formatDate, formatRupees } from '../../screens/format';
import { lineBox, shownRate, type DraftLine, type QuotedRate } from '../../screens/order-draft';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';
import { ItemPicker } from './item-picker';
import { useShown } from './use-shown';

interface LinesProps {
  lines: readonly DraftLine[];
  canRate: boolean;
  quoteOf: (itemId: string) => QuotedRate | undefined;
  wrongIn: (box: string) => ReactNode;
  onChange: (itemId: string, change: Partial<DraftLine>) => void;
  onRemove: (itemId: string) => void;
}

/**
 * The items of a purchase order as they are written, once its vendor is chosen: the lines, and the
 * search for another item the vendor supplies. While the vendor's items are read, or when they
 * could not be, that is said in its place.
 */
export function OrderItems({
  vendorId,
  items,
  unread,
  onReadAgain,
  onAdd,
  onShown,
  ...of
}: LinesProps & {
  vendorId: string;
  /** What the vendor supplies; none while it is read. */
  items: readonly ItemVendorDto[] | undefined;
  /** Why the vendor's items could not be read. */
  unread: CommandFailure | undefined;
  onReadAgain: () => void;
  onAdd: (item: ItemVendorDto) => void;
  /** Told once the items stand, for the keyboard's place. */
  onShown: () => void;
}) {
  const t = useTranslations('procurement.orderForm');
  const { lines, canRate, wrongIn } = of;
  const addable = items?.filter((item) => !lines.some((line) => line.itemId === item.itemId));
  useShown(onShown);
  return (
    <>
      {lines.length === 0 ? null : <OrderLines {...of} quotesRead={items !== undefined} />}
      {unread !== undefined ? (
        <div className="flex flex-col items-start gap-3">
          <FailureMessage failure={unread} />
          <Button variant="secondary" onClick={onReadAgain}>
            {t('tryAgain')}
          </Button>
        </div>
      ) : addable === undefined ? (
        <p role="status" className="text-text-muted">
          {t('readingItems')}
        </p>
      ) : items?.length === 0 && lines.length === 0 ? (
        <p className="text-text-muted">
          {t.rich('noItems', {
            link: (words) => (
              <Link href={vendorHref(vendorId)} className="text-accent-text underline">
                {words}
              </Link>
            ),
          })}
        </p>
      ) : addable.length === 0 ? (
        <p className="text-text-muted">{t('allAdded')}</p>
      ) : (
        <ItemPicker items={addable} error={wrongIn('order-add-item')} onChoose={onAdd} />
      )}
      {canRate && lines.length > 0 ? <p className="text-text-muted">{t('sumsLater')}</p> : null}
    </>
  );
}

/**
 * How many of each item, in the unit it is bought in, and the rate for whoever enters one, with the
 * vendor's quote under its box.
 */
function OrderLines({
  lines,
  canRate,
  quoteOf,
  quotesRead,
  wrongIn,
  onChange,
  onRemove,
}: LinesProps & {
  /** Whether the vendor's quotes are here, so that none can be said. */
  quotesRead: boolean;
}) {
  const t = useTranslations('procurement.orderForm');
  const many = useTranslations('procurement.units');
  const each = useTranslations('procurement.perUnit');
  return (
    <ul className="divide-border border-border flex flex-col divide-y border-b">
      {lines.map((line) => {
        const quote = canRate ? quoteOf(line.itemId) : undefined;
        return (
          <li
            key={line.itemId}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 py-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto]"
          >
            <div className="min-w-0">
              <p className="font-medium break-words">{line.name}</p>
              <p className="text-text-muted break-words">{line.sku}</p>
            </div>
            <Button
              id={`line-remove-${line.itemId}`}
              variant="ghost"
              size="icon"
              className="sm:order-last"
              aria-label={t('removeLine', { item: line.name })}
              onClick={() => {
                onRemove(line.itemId);
              }}
            >
              <CloseIcon aria-hidden />
            </Button>
            <Field
              id={lineBox('qty', line.itemId)}
              className="max-sm:col-span-2"
              label={t('qty')}
              error={wrongIn(lineBox('qty', line.itemId))}
              actions={<span className="text-text-muted">{many(line.unit)}</span>}
            >
              <Input
                inputMode="decimal"
                autoComplete="off"
                value={line.qty}
                onChange={(event) => {
                  onChange(line.itemId, { qty: event.target.value });
                }}
              />
            </Field>
            {canRate ? (
              <Field
                id={lineBox('rate', line.itemId)}
                className="max-sm:col-span-2"
                label={t('rate')}
                error={wrongIn(lineBox('rate', line.itemId))}
                helper={
                  quote === undefined
                    ? shownRate(line, quote) === '' && quotesRead
                      ? t('noQuote')
                      : undefined
                    : t.rich('quoteIs', {
                        rate: formatRupees(quote.rate),
                        until: formatDate(quote.validUntil),
                        date: (day) => <span className="md:whitespace-nowrap">{day}</span>,
                      })
                }
                actions={<span className="text-text-muted">{each(line.unit)}</span>}
              >
                <Input
                  inputMode="decimal"
                  autoComplete="off"
                  value={shownRate(line, quote)}
                  onChange={(event) => {
                    onChange(line.itemId, { typedRate: event.target.value });
                  }}
                />
              </Field>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
