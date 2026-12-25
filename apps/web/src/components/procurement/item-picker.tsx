'use client';

import type { ItemVendorDto } from '@shakti/contracts';
import { Field } from '@shakti/ui';
import { SuggestBox } from '@shakti/ui/suggest-box';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { useLookWords } from './look-words';

/** Another item of the vendor's, found by a part of its name or either code. */
export function ItemPicker({
  items,
  error,
  onChoose,
}: {
  items: readonly ItemVendorDto[];
  error: ReactNode;
  onChoose: (item: ItemVendorDto) => void;
}) {
  const t = useTranslations('procurement.orderForm');
  const words = useLookWords();
  const [text, setText] = useState('');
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
