'use client';

import type { LineAvailabilityDto, QuoteLineDto } from '@shakti/contracts';
import { Button, Field, Input } from '@shakti/ui';
import { CloseIcon } from '@shakti/ui/icons';
import { NumberStepper } from '@shakti/ui/number-stepper';
import { typedValue } from '@shakti/ui/number-value';
import { Switch } from '@shakti/ui/switch';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { QUOTE_MAX_QTY } from '../../screens/contract-values';
import { formatCount, formatRupees } from '../../screens/format';
import { AvailabilityValue } from '../inventory/availability';
import { problemOf, type DraftLine } from './draft-lines';

/**
 * The columns of the lines where the form has room for them; else each line is a card, whose amount
 * goes under its quantity before the box is narrower than its number.
 */
const COLUMNS =
  '@[36rem]:grid @[36rem]:grid-cols-[minmax(0,1fr)_10.5rem_6rem_7rem_2.25rem] @[36rem]:gap-x-2 @[36rem]:items-center';

/** The names over the lines, for the eye: each control says its own to a screen reader. */
export function LineHeadings() {
  const t = useTranslations('quotes.lines');
  return (
    <div
      aria-hidden
      className={`border-border text-text-muted text-caption hidden border-b py-2 font-medium ${COLUMNS}`}
    >
      <span>{t('item')}</span>
      <span>{t('quantity')}</span>
      <span className="text-right">{t('rate')}</span>
      <span className="text-right">{t('amount')}</span>
      <span />
    </div>
  );
}

/** The box of a line's quantity, which the keyboard goes to. */
export const quantityId = (form: string, key: number): string => `${form}-qty-${String(key)}`;

/**
 * One line of the builder: the item with its code, its stock and how it is sold, how many with a
 * minus and a plus, the rate of the price list and the amount the server worked out for it.
 */
export function LineEditor({
  form,
  line,
  worksContractOffered,
  checked,
  answer,
  stock,
  old,
  onChange,
  onRemove,
}: {
  /** Tells the boxes of this form from another's on the page. */
  form: string;
  line: DraftLine;
  worksContractOffered: boolean;
  /** The person tried to make the document, so a line that is not filled in says so. */
  checked: boolean;
  /** The line as the server last worked it out. */
  answer: QuoteLineDto | undefined;
  stock: LineAvailabilityDto['lines'][number] | undefined;
  /** The amount is of the lines before the last change. */
  old: boolean;
  onChange: (change: Partial<Pick<DraftLine, 'qty' | 'worksContract'>>) => void;
  onRemove: () => void;
}) {
  const t = useTranslations('salesBuilder');
  const { choice } = line;
  const problem = problemOf(line);
  const name = choice.name;
  const [left, setLeft] = useState(false);
  const type = (qty: string) => {
    setLeft(false);
    onChange({ qty });
  };
  // Too many is wrong as it stands; half a number once the box is left; an empty box once the
  // person is done.
  const error =
    problem === 'tooMany'
      ? t('tooMany', { max: formatCount(QUOTE_MAX_QTY) })
      : problem === 'missing'
        ? checked
          ? t('chooseHowMany')
          : undefined
        : problem !== undefined && (left || checked)
          ? t(problem === 'whole' ? 'wholeOnly' : line.counted ? 'numberWhole' : 'numberParts')
          : undefined;
  // One price stands in a line: the one its amount is of, as soon as the server has answered.
  const rate = answer?.unitPrice ?? choice.price;
  const priceMoved =
    answer !== undefined &&
    choice.price !== null &&
    Number(answer.unitPrice) !== Number(choice.price);
  return (
    <li
      className={`border-border flex flex-wrap items-start gap-x-3 gap-y-2.5 border-b py-3 ${COLUMNS}`}
    >
      <div className="min-w-0 @max-[36rem]:basis-[calc(100%-3.5rem)]">
        <p className="font-semibold break-words">{name}</p>
        <p className="text-text-muted text-body-dense break-words">
          {choice.kind === 'kit' ? t('kitCode', { code: choice.sku }) : choice.sku}
        </p>
        {stock === undefined ? null : (
          <div className="pt-1">
            <AvailabilityValue line={stock} />
          </div>
        )}
        {priceMoved && choice.price !== null ? (
          <p role="status" className="text-warning text-body-dense pt-1 break-words">
            {t('priceMoved', {
              was: formatRupees(choice.price),
              now: formatRupees(answer.unitPrice),
            })}
          </p>
        ) : null}
      </div>
      <div
        className="min-w-0 @max-[36rem]:order-3 @max-[36rem]:max-w-full @max-[36rem]:shrink-0"
        onBlur={() => {
          setLeft(true);
        }}
      >
        <Field
          id={quantityId(form, line.key)}
          label={<span className="sr-only">{t('quantityOf', { name })}</span>}
          error={error}
        >
          {line.counted ? (
            <NumberStepper
              value={typedValue(line.qty)}
              min={1}
              max={QUOTE_MAX_QTY}
              lessLabel={t('less', { name })}
              moreLabel={t('more', { name })}
              onValueChange={(value, typed) => {
                // What was typed is the line's, judged as it stands; a button gives a number.
                type(typed ?? String(value));
              }}
            />
          ) : (
            <span className="flex items-center gap-2">
              <Input
                inputMode="decimal"
                autoComplete="off"
                maxLength={13}
                value={line.qty}
                onChange={(event) => {
                  type(event.target.value);
                }}
                className="w-24 text-right tabular-nums"
              />
              <span className="text-text-muted">{t(`unit.${choice.unit}`)}</span>
            </span>
          )}
        </Field>
      </div>
      <p className="hidden text-right tabular-nums @[36rem]:block">
        <span className="sr-only">{t('rateIs')} </span>
        {rate === null ? (
          t('noPrice')
        ) : (
          <>
            {formatRupees(rate)}
            <span className="text-text-muted text-caption block">{t(`each.${choice.unit}`)}</span>
          </>
        )}
      </p>
      <p
        className={`self-center text-right font-semibold tabular-nums @max-[36rem]:order-4 @max-[36rem]:ml-auto ${old ? 'text-text-muted' : ''}`}
      >
        <span className="sr-only">{t('amountIs')} </span>
        {answer === undefined ? t('noAmount') : formatRupees(answer.taxableValue)}
      </p>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('remove', { name })}
        onClick={onRemove}
        className="@max-[36rem]:order-2 @max-[36rem]:-mt-2 @max-[36rem]:-mr-3 @max-[36rem]:ml-auto"
      >
        <CloseIcon aria-hidden />
      </Button>
      {worksContractOffered ? (
        <div className="order-last col-span-full max-w-sm @max-[36rem]:basis-full">
          <Switch
            label={t('asOneJob')}
            checked={line.worksContract}
            onCheckedChange={(worksContract) => {
              onChange({ worksContract });
            }}
          />
        </div>
      ) : null}
    </li>
  );
}
