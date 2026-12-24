'use client';

import type { CustomerProductDto, CustomerProductsDto } from '@shakti/contracts';
import { Field, Input } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useState } from 'react';
import { listCustomerProducts } from '../../actions/return-work';
import { ChoicesState } from './choices-state';
import { useProductOptions } from './product-options';
import { useChoices } from './use-choices';

/** With as many products as this or fewer, a person finds one by eye. */
const FEW = 8;
/** How long the typing rests before the products are searched. */
const TYPING_REST_MS = 300;

/**
 * Which of a customer's products has the fault: those a claim can be started on first, each with why
 * one cannot be chosen. While there are more than a few, a search by serial number or name reaches
 * every one of them, however many there are; the one that is chosen stays in sight whatever is
 * typed. Read when it is drawn, for the customer it is keyed by.
 */
export function ProductChoice({
  accountId,
  entityId,
  companies,
  legend,
  value,
  onChange,
  onRead,
  unknown,
  missing,
}: {
  accountId: string;
  /** The claim's company; left out, every company the person starts claims in. */
  entityId?: number;
  /** The companies' names, said beside each product while they have some of several. */
  companies?: Readonly<Record<number, string>>;
  legend: string;
  value: string | undefined;
  onChange: (value: string, product: CustomerProductDto | undefined) => void;
  /** Told what the customer has, before any search. */
  onRead: (read: CustomerProductsDto) => void;
  /** The choice of a person who does not know the product yet. */
  unknown?: { value: string; label: string; detail: string; none: string };
  /** The form was sent and none is chosen: what to do, and what to say while there are none yet. */
  missing?: { chosen: string; read: string } | undefined;
}) {
  const t = useTranslations('warranty.products');
  const company = entityId === undefined ? {} : { entityId };
  const all = useChoices<CustomerProductsDto>(accountId, () =>
    listCustomerProducts({ ...company, accountId }),
  );
  const [typed, setTyped] = useState('');
  const [words, setWords] = useState('');
  useEffect(() => {
    const rest = window.setTimeout(() => {
      setWords(typed.trim());
    }, TYPING_REST_MS);
    return () => {
      window.clearTimeout(rest);
    };
  }, [typed]);
  const found = useChoices<CustomerProductsDto>(words, () =>
    listCustomerProducts({ ...company, accountId, q: words }),
  );
  const tell = useEffectEvent(onRead);
  const { data: first } = all;
  useEffect(() => {
    if (first !== undefined) tell(first);
  }, [first]);

  const [chosen, setChosen] = useState<CustomerProductDto>();
  const read = words === '' ? first : found.data;
  const products = read?.products ?? [];
  const kept =
    chosen !== undefined &&
    chosen.serialId === value &&
    !products.some((each) => each.serialId === value)
      ? [chosen]
      : [];
  const options = useProductOptions(
    [...kept, ...products],
    (first?.entityIds.length ?? 0) > 1 ? companies : undefined,
  );
  if (first === undefined) {
    return <ChoicesState choices={all} waiting={t('waiting')} missing={missing?.read} />;
  }
  const searched = first.more || first.products.length > FEW;
  const notKnown =
    unknown === undefined
      ? []
      : [
          {
            value: unknown.value,
            label: unknown.label,
            detail: first.products.length === 0 ? unknown.none : unknown.detail,
          },
        ];
  // Below a long list nobody would find it.
  const choices = searched ? [...notKnown, ...options] : [...options, ...notKnown];
  return (
    <div className="flex flex-col gap-3">
      {searched ? (
        <Field id="claim-product-search" label={t('findProduct')}>
          <Input
            type="search"
            autoComplete="off"
            spellCheck={false}
            maxLength={80}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
            onKeyDown={(event) => {
              // Enter searches; it does not send the form with whatever is chosen.
              if (event.key === 'Enter') {
                event.preventDefault();
                setWords(typed.trim());
              }
            }}
          />
        </Field>
      ) : null}
      {words === '' ? null : <ChoicesState choices={found} waiting={t('waiting')} />}
      {choices.length === 0 ? null : (
        // A long list slides inside itself, so what comes after it, the button too, stays near.
        <div
          className={
            searched ? '[&_fieldset>div]:max-h-80 [&_fieldset>div]:overflow-y-auto' : undefined
          }
        >
          <RadioField
            legend={legend}
            name="product"
            value={value}
            onValueChange={(next) => {
              const product = [...kept, ...products].find((each) => each.serialId === next);
              if (product !== undefined) setChosen(product);
              onChange(next, product);
            }}
            options={choices}
            error={missing?.chosen}
          />
        </div>
      )}
      {searched ? (
        <p role="status" className="text-text-muted">
          {read === undefined
            ? null
            : read.products.length === 0
              ? t('noneFound')
              : read.more
                ? t('more', { count: read.products.length })
                : null}
        </p>
      ) : null}
    </div>
  );
}
