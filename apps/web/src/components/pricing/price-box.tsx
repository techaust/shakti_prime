'use client';

import type { PriceSheetRowDto } from '@shakti/contracts';
import { cn, Input } from '@shakti/ui';
import { DoneIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { useId, type KeyboardEvent } from 'react';
import { editablePrice } from '../../screens/typed-price';
import { useCommaWords } from '../screens/use-comma-words';
import { answers, type TypedPrices } from './use-typed-prices';

/** Puts the keyboard in the box under this one, of those in sight; at the last it stays. */
function toNextBox(box: HTMLInputElement): boolean {
  const boxes = [...document.querySelectorAll<HTMLInputElement>('[data-price-box]')].filter(
    (other) => other.offsetParent !== null,
  );
  const next = boxes[boxes.indexOf(box) + 1];
  next?.focus();
  return next !== undefined;
}

/**
 * The box of one price on a draft. It saves when it is left, which Enter does by going to the box
 * under it; Escape puts back what was there. What came of it stands beside or under the box.
 */
export function PriceBox({ row, prices }: { row: PriceSheetRowDto; prices: TypedPrices }) {
  const t = useTranslations('priceMaster.sheet');
  const commaWords = useCommaWords();
  const note = useId();
  const box = prices.boxes[row.id];
  const problem =
    box?.state === 'wrong'
      ? (commaWords(box.typed) ?? t('wrong'))
      : box?.state === 'emptied'
        ? t('emptied')
        : box?.state === 'failed'
          ? box.why
          : undefined;
  const typed = box === undefined || box.state === 'emptied' ? undefined : box.typed;

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!answers(box, event)) return;
      // Leaving the box saves it, unless it asks for a press; the last one is not left.
      if (box?.asks !== undefined) void prices.save(row);
      if (!toNextBox(event.currentTarget)) void prices.save(row);
    } else if (event.key === 'Escape' && box !== undefined) {
      event.preventDefault();
      void prices.putBack(row.id);
    }
  }

  return (
    <div className="flex flex-col gap-1 md:items-end">
      <div className="flex flex-col gap-1 md:flex-row-reverse md:items-center md:gap-2">
        <span className="relative w-36">
          <span aria-hidden className="text-text-muted absolute inset-y-0 left-3 flex items-center">
            {'₹'}
          </span>
          <Input
            data-price-box
            aria-label={t('box', { name: row.name })}
            invalid={box?.state === 'wrong' || box?.state === 'failed'}
            aria-describedby={problem === undefined ? undefined : note}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="next"
            className="w-36 pl-7 text-right tabular-nums"
            value={typed ?? editablePrice(row.price)}
            onFocus={(event) => {
              event.currentTarget.select();
            }}
            onChange={(event) => {
              prices.type(row, event.currentTarget.value);
            }}
            onKeyDown={onKeyDown}
            onBlur={() => {
              void prices.leave(row);
            }}
          />
        </span>
        {/* Read out once for a run of boxes, by the list; here it is for the eye. On a phone it has
            its own line under the box, kept free so that nothing moves as it comes and goes. */}
        <span
          aria-hidden
          className={cn(
            'text-body-dense min-h-5 whitespace-nowrap md:min-h-0 md:w-20 md:text-right',
            // Then the words about it take the line.
            problem !== undefined && 'max-md:hidden',
          )}
        >
          {box?.state === 'saved' ? (
            <span className="text-success inline-flex items-center gap-1">
              <DoneIcon className="size-4" />
              {t('saved')}
            </span>
          ) : box?.state === 'saving' || box?.state === 'checking' ? (
            <span className="text-text-muted">{t(box.state)}</span>
          ) : null}
        </span>
      </div>
      {problem === undefined ? null : (
        <p
          id={note}
          role="alert"
          className="text-danger text-body-dense whitespace-normal md:w-60 md:text-right"
        >
          {problem}{' '}
          {box?.state === 'failed' ? (
            <button
              type="button"
              aria-label={t('tryAgainFor', { name: row.name })}
              className="max-md:min-h-control-phone font-semibold underline underline-offset-4"
              onClick={(event) => {
                // The second of a double click is no answer to what the first one was told.
                if (event.detail < 2) void prices.save(row);
              }}
            >
              {t('tryAgain')}
            </button>
          ) : null}
        </p>
      )}
    </div>
  );
}
