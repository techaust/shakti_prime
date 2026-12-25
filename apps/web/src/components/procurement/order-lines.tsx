'use client';

import type { ItemVendorDto, VendorQuoteDto } from '@shakti/contracts';
import { Button, Field, Input } from '@shakti/ui';
import { CloseIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { vendorHref } from '../../screens/buying-links';
import { lastEnded } from '../../screens/ended-quote';
import { formatDate, formatRupees } from '../../screens/format';
import { lineBox, shownRate, type DraftLine, type QuotedRate } from '../../screens/order-draft';
import { byThePiece } from '../../screens/order-quantities';
import { FailureMessage } from '../screens/failure';
import { useCommaWords } from '../screens/use-comma-words';
import type { CommandFailure } from '../screens/use-command';
import { ItemPicker } from './item-picker';
import { useShown } from './use-shown';

const wholeDay = (day: ReactNode) => <span className="md:whitespace-nowrap">{day}</span>;

interface LinesProps {
  lines: readonly DraftLine[];
  canRate: boolean;
  quoteOf: (itemId: string) => QuotedRate | undefined;
  /** Every quote of the vendor's, and the company that buys, to say when an item's has ended. */
  quotes: readonly VendorQuoteDto[];
  entityId: number | undefined;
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
 * How many of each item, in the unit it is bought in, and the rate for whoever enters one. The box
 * starts empty: what is typed is what is saved, and the vendor's quote, said under it, is taken by a
 * press of its own.
 */
function OrderLines({
  lines,
  canRate,
  quoteOf,
  quotes,
  entityId,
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
  const commaWords = useCommaWords();
  /** What is wrong in a line's box; of a comma that groups no thousands, what to write instead. */
  const wrongHere = (kind: 'qty' | 'rate', { itemId, unit }: DraftLine, typed = '') => {
    const wrong = wrongIn(lineBox(kind, itemId));
    if (wrong === undefined) return undefined;
    return commaWords(typed, kind === 'qty' && byThePiece(unit)) ?? wrong;
  };
  return (
    <ul className="divide-border border-border flex flex-col divide-y border-b">
      {lines.map((line) => {
        const quote = canRate ? quoteOf(line.itemId) : undefined;
        const ended =
          canRate && quote === undefined ? lastEnded(quotes, line.itemId, entityId) : undefined;
        const rate = shownRate(line);
        return (
          <li
            key={line.itemId}
            className="relative grid gap-x-4 gap-y-3 py-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.3fr)] sm:pr-14"
          >
            <div className="min-w-0 max-sm:pr-14">
              <p className="font-medium break-words">{line.name}</p>
              <p className="text-text-muted break-words">{line.sku}</p>
            </div>
            <Button
              id={`line-remove-${line.itemId}`}
              variant="ghost"
              size="icon"
              className="absolute top-4 right-0"
              aria-label={t('removeLine', { item: line.name })}
              onClick={() => {
                onRemove(line.itemId);
              }}
            >
              <CloseIcon aria-hidden />
            </Button>
            <Field
              id={lineBox('qty', line.itemId)}
              label={t('qty')}
              error={wrongHere('qty', line, line.qty)}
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
                label={t('rate')}
                error={wrongHere('rate', line, line.typedRate)}
                helper={
                  quote !== undefined ? (
                    <>
                      {t.rich(line.taken?.id === quote.id ? 'quoteTaken' : 'quoteIs', {
                        rate: formatRupees(quote.rate),
                        until: formatDate(quote.validUntil),
                        date: wholeDay,
                      })}
                    </>
                  ) : ended !== undefined ? (
                    <>{t.rich('quoteEnded', { until: formatDate(ended), date: wholeDay })}</>
                  ) : rate === '' && quotesRead ? (
                    t('noQuote')
                  ) : undefined
                }
                actions={<span className="text-text-muted">{each(line.unit)}</span>}
              >
                <Input
                  inputMode="decimal"
                  autoComplete="off"
                  value={rate}
                  onChange={(event) => {
                    onChange(line.itemId, { typedRate: event.target.value, taken: undefined });
                  }}
                />
              </Field>
            ) : null}
            {quote === undefined || line.taken?.id === quote.id ? null : (
              <div className="sm:col-start-3">
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={t('takeQuoteFor', { item: line.name })}
                  onClick={() => {
                    onChange(line.itemId, { typedRate: undefined, taken: quote });
                    document.getElementById(lineBox('rate', line.itemId))?.focus();
                  }}
                >
                  {t('takeQuote')}
                </Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
