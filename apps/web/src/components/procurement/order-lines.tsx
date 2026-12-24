'use client';

import { Button, Field, Input } from '@shakti/ui';
import { CloseIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { formatDate, formatRupees } from '../../screens/format';
import { lineBox, shownRate, type DraftLine, type QuotedRate } from '../../screens/order-draft';
import { useShown } from './use-shown';

/**
 * The items of a purchase order as they are written: how many of each, in the unit it is bought in,
 * and the rate for whoever enters one, with the vendor's quote under its box.
 */
export function OrderLines({
  lines,
  canRate,
  quoteOf,
  quotesRead,
  wrongIn,
  onChange,
  onRemove,
  onShown,
}: {
  lines: readonly DraftLine[];
  canRate: boolean;
  quoteOf: (itemId: string) => QuotedRate | undefined;
  /** Whether the vendor's quotes are here, so that none can be said. */
  quotesRead: boolean;
  wrongIn: (box: string) => ReactNode;
  onChange: (itemId: string, change: Partial<DraftLine>) => void;
  onRemove: (itemId: string) => void;
  /** Told once the lines stand, for the keyboard's place. */
  onShown: () => void;
}) {
  const t = useTranslations('procurement.orderForm');
  const many = useTranslations('procurement.units');
  const each = useTranslations('procurement.perUnit');
  useShown(onShown);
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
                        date: (day) => <span className="whitespace-nowrap">{day}</span>,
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
