'use client';

import type { ItemVendorDto } from '@shakti/contracts';
import { Button, Field, Input } from '@shakti/ui';
import { CloseIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { vendorHref } from '../../screens/buying-links';
import { lastEnded } from '../../screens/ended-quote';
import { formatDate, formatRupees } from '../../screens/format';
import { rupeesOfRate } from '../../screens/inventory';
import { itemLine, lineBox, shownRate, type DraftLine } from '../../screens/order-draft';
import {
  lineWrong,
  linesToSend,
  packsShown,
  quotesFor,
  wrongBoxes,
  type LineTerms,
} from '../../screens/order-line-rules';
import { samePack, storedRate } from '../../screens/order-packs';
import { formatRate } from '../../screens/procurement';
import { byThePiece } from '../../screens/order-quantities';
import { quantityWords } from '../../screens/quantity-words';
import { FailureMessage } from '../screens/failure';
import { useCommaWords } from '../screens/use-comma-words';
import type { CommandFailure } from '../screens/use-command';
import { ItemPicker } from './item-picker';
import type * as OrderMoved from './order-moved';
import { usePackWords } from './pack-words';
import { useShown } from './use-shown';

/** Reads again a draft that was changed meanwhile; fetched only then, since that is seldom. */
export const readMoved: typeof OrderMoved.readMoved = async (...of) =>
  (await import('./order-moved')).readMoved(...of);

const wholeDay = (day: ReactNode) => <span className="md:whitespace-nowrap">{day}</span>;

// What the form sends of the lines, and the boxes that keep it from it: they come with this part.
export { linesToSend, packsShown, wrongBoxes };

interface LinesProps extends LineTerms {
  lines: readonly DraftLine[];
  /** Whether what is wrong is said, as it is once Save was pressed. */
  checked: boolean;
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
  onLines,
  onShown,
  ...of
}: LinesProps & {
  vendorId: string;
  /** What the vendor supplies; none while it is read. */
  items: readonly ItemVendorDto[] | undefined;
  /** Why the vendor's items could not be read. */
  unread: CommandFailure | undefined;
  onReadAgain: () => void;
  /** Changes the lines, and names the box or button that takes the keyboard's place, if one does. */
  onLines: (change: (now: DraftLine[]) => DraftLine[], focusOn?: string) => void;
  /** Told once the items stand, for the keyboard's place. */
  onShown: () => void;
}) {
  const t = useTranslations('procurement.orderForm');
  const { lines, canRate, checked } = of;
  const addable = items?.filter((item) => !lines.some((line) => line.itemId === item.itemId));
  useShown(onShown);
  const change = (itemId: string, to: Partial<DraftLine>) => {
    onLines((now) => now.map((l) => (l.itemId === itemId ? { ...l, ...to } : l)));
  };
  /** Takes a line off, the keyboard going to the next line's Remove, or to adding another item. */
  const remove = (itemId: string) => {
    const at = lines.findIndex((l) => l.itemId === itemId);
    const near = lines[at + 1] ?? lines[at - 1];
    onLines(
      (now) => now.filter((l) => l.itemId !== itemId),
      near === undefined ? 'order-add-item' : `line-remove-${near.itemId}`,
    );
  };
  return (
    <>
      {lines.length === 0 ? null : (
        <OrderLines {...of} quotesRead={items !== undefined} onChange={change} onRemove={remove} />
      )}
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
        <ItemPicker
          items={addable}
          error={checked && lines.length === 0 ? t('linesMissing') : undefined}
          onChoose={(item) => {
            onLines((now) => [...now, itemLine(item)], lineBox('qty', item.itemId));
          }}
        />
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
  checked,
  quotesRead,
  onChange,
  onRemove,
  ...terms
}: LinesProps & {
  /** Whether the vendor's quotes are here, so that none can be said. */
  quotesRead: boolean;
  onChange: (itemId: string, change: Partial<DraftLine>) => void;
  onRemove: (itemId: string) => void;
}) {
  const t = useTranslations('procurement.orderForm');
  const { canRate, quotes, entityId } = terms;
  const many = useTranslations('procurement.units');
  const each = useTranslations('procurement.perUnit');
  const commaWords = useCommaWords();
  const qtyWords = quantityWords(useTranslations('procurement.qty'));
  const packWords = usePackWords();
  /** What the boxes said before they were emptied, for whoever is to write them again. */
  const wasQty = (line: DraftLine) => {
    const { before } = line;
    if (before === undefined || samePack(before, line)) return undefined;
    const pack = packWords(line);
    return before.qty === ''
      ? t('packNow', { pack })
      : t('packWas', { qty: qtyWords(before.qty, before.unit), pack });
  };
  /** What is wrong in a line's box; of a comma that groups no thousands, what to write instead. */
  const wrongHere = (kind: 'qty' | 'rate', line: DraftLine, typed = '') => {
    const wrong = checked ? lineWrong(kind, line, terms) : undefined;
    if (wrong === undefined) return undefined;
    return commaWords(typed, kind === 'qty' && byThePiece(line.unit)) ?? t(wrong);
  };
  return (
    <ul className="divide-border border-border flex flex-col divide-y border-b">
      {lines.map((line) => {
        const [quote] = canRate ? quotesFor(quotes, line, entityId) : [];
        const ended =
          canRate && quote === undefined ? lastEnded(quotes, line.itemId, entityId) : undefined;
        const rate = shownRate(line);
        const { before } = line;
        const wasRate =
          before === undefined || before.rate === '' || rate !== '' ? null : (
            <>
              {t('rateWas', {
                rate: formatRate(storedRate(before.rate)),
                each: each(before.unit),
              })}{' '}
            </>
          );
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
              helper={wasQty(line)}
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
                      {wasRate}
                      {t.rich(line.taken?.id === quote.id ? 'quoteTaken' : 'quoteIs', {
                        rate: formatRupees(rupeesOfRate(quote.rate)),
                        until: formatDate(quote.validUntil),
                        date: wholeDay,
                      })}
                    </>
                  ) : ended !== undefined ? (
                    <>
                      {wasRate}
                      {t.rich('quoteEnded', { until: formatDate(ended), date: wholeDay })}
                    </>
                  ) : wasRate !== null ? (
                    wasRate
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
