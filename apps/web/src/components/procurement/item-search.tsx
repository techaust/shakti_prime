'use client';

import { Button, Field, Input } from '@shakti/ui';
import { SuggestBox } from '@shakti/ui/suggest-box';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { listItems } from '../../actions/catalogue';

/** An item as the search finds it. */
export interface FoundItem {
  id: string;
  name: string;
  sku: string;
}

/** The most the search shows; more letters find the rest. */
const ITEMS_FOUND = 8;

/** One item of the catalogue, found by part of its name or code; Change looks for another. */
export function ItemSearch({
  id,
  item,
  onItemChange,
  exclude = [],
  error,
}: {
  id: string;
  item: FoundItem | undefined;
  onItemChange: (item: FoundItem | undefined) => void;
  /** Items that are there already, so the search leaves them out. */
  exclude?: readonly string[];
  error?: ReactNode;
}) {
  const t = useTranslations('procurement.itemSearch');
  const [text, setText] = useState('');
  if (item !== undefined) {
    return (
      <Field
        id={id}
        label={t('item')}
        actions={
          <Button
            variant="secondary"
            aria-label={t('changeItem')}
            onClick={() => {
              onItemChange(undefined);
            }}
          >
            {t('change')}
          </Button>
        }
      >
        <Input readOnly value={`${item.name}, ${item.sku}`} />
      </Field>
    );
  }
  return (
    <Field id={id} label={t('item')} helper={t('helper')} error={error}>
      <SuggestBox
        text={text}
        onTextChange={setText}
        find={async (words) => {
          const answer = await listItems({ q: words, limit: ITEMS_FOUND });
          if (!answer.ok) throw new Error(answer.error);
          return answer.data.items.filter((found) => !exclude.includes(found.id));
        }}
        itemKey={(found) => found.id}
        item={(found) => (
          <span className="flex min-w-0 flex-wrap justify-between gap-x-3">
            <span className="min-w-0 break-words">{found.name}</span>
            <span className="text-text-muted">{found.sku}</span>
          </span>
        )}
        onChoose={(found) => {
          setText('');
          onItemChange({ id: found.id, name: found.name, sku: found.sku });
        }}
        words={{
          list: t('items'),
          waiting: t('looking'),
          nothing: t('nothing'),
          failed: t('failed'),
          again: t('tryAgain'),
          found: (count) => t('found', { count }),
        }}
      />
    </Field>
  );
}
