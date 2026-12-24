'use client';

import type { ItemVendorDto } from '@shakti/contracts';
import { Field } from '@shakti/ui';
import { SuggestBox } from '@shakti/ui/suggest-box';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { listVendors } from '../../actions/procurement';
import { useShown } from './use-shown';

/** The most vendors the search shows; more letters find the rest. */
const VENDORS_FOUND = 8;

interface PickerProps<T> {
  error: ReactNode;
  onChoose: (chosen: T) => void;
  /** Told once the box stands, for the keyboard's place. */
  onShown: () => void;
}

/** What both searches say while they look and when they could not. */
function useLookWords() {
  const t = useTranslations('procurement.orderForm');
  return { waiting: t('looking'), failed: t('lookFailed'), again: t('tryAgain') };
}

/** The vendor of a new order, found by name. */
export function VendorPicker({
  error,
  onChoose,
  onShown,
}: PickerProps<{ id: string; name: string }>) {
  const t = useTranslations('procurement.orderForm');
  const words = useLookWords();
  const [text, setText] = useState('');
  useShown(onShown);
  return (
    <Field id="order-vendor" label={t('vendor')} helper={t('vendorHelper')} error={error}>
      <SuggestBox
        text={text}
        onTextChange={setText}
        find={async (typed) => {
          const answer = await listVendors({ q: typed, limit: VENDORS_FOUND });
          if (!answer.ok) throw new Error(answer.error);
          return answer.data.items;
        }}
        itemKey={(found) => found.id}
        item={(found) => (
          <span className="flex min-w-0 flex-wrap justify-between gap-x-3">
            <span className="min-w-0 break-words">{found.name}</span>
            <span className="text-text-muted">{found.city ?? ''}</span>
          </span>
        )}
        onChoose={onChoose}
        words={{
          ...words,
          list: t('vendors'),
          nothing: t('noVendor'),
          found: (count) =>
            count === VENDORS_FOUND ? t('vendorsMore', { count }) : t('vendorsFound', { count }),
        }}
      />
    </Field>
  );
}

/** Another item of the vendor's, found by a part of its name or either code. */
export function ItemPicker({
  items,
  error,
  onChoose,
  onShown,
}: PickerProps<ItemVendorDto> & { items: readonly ItemVendorDto[] }) {
  const t = useTranslations('procurement.orderForm');
  const words = useLookWords();
  const [text, setText] = useState('');
  useShown(onShown);
  return (
    <Field
      id="order-add-item"
      label={t('addItem')}
      helper={t('addItemHelper', { count: items.length })}
      error={error}
    >
      <SuggestBox
        text={text}
        onTextChange={setText}
        from={1}
        find={(typed) => {
          const parts = typed.toLowerCase().split(' ');
          return Promise.resolve(
            items.filter((item) => {
              const names =
                `${item.itemName} ${item.sku} ${item.vendorItemCode ?? ''}`.toLowerCase();
              return parts.every((part) => names.includes(part));
            }),
          );
        }}
        itemKey={(item) => item.itemId}
        item={(item) => (
          <span className="flex min-w-0 flex-wrap justify-between gap-x-3">
            <span className="min-w-0 break-words">{item.itemName}</span>
            <span className="text-text-muted">{item.sku}</span>
          </span>
        )}
        onChoose={(item) => {
          setText('');
          onChoose(item);
        }}
        words={{
          ...words,
          list: t('vendorItems'),
          nothing: t('noItem'),
          found: (count) => t('itemsFound', { count }),
        }}
      />
    </Field>
  );
}
