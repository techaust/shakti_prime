'use client';

import type { ComponentProps, ElementType, Ref } from 'react';
import { Button } from './button';
import { DeferredMenu } from './deferred-menu';
import { MoreIcon } from './icons';
import { MoreItems, type MoreItem } from './more-items';

export type { MoreItem };

/**
 * More actions (docs/08-design-system.md §6): what a page offers beside its main button. The menu's
 * code comes when the pointer or the focus reaches the button. The serious ones always stand
 * last, whatever the caller's order; each opens a `Question`, never acts by itself. A page with
 * nothing to offer draws no button.
 */
export function MoreMenu({
  label,
  items,
  failed,
  linkAs = 'a',
  buttonRef,
}: {
  /** The button's name: "More actions for SO-1184". */
  label: string;
  items: readonly MoreItem[];
  /** The sentence for a menu that could not be fetched. */
  failed: string;
  /** The app's own link, for the items that open a page. */
  linkAs?: ElementType<ComponentProps<'a'>>;
  /** The button, for a question's `returnFocusTo`: the item that opened it has gone by then. */
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  if (items.length === 0) return null;
  return (
    <DeferredMenu
      modal={false}
      failed={failed}
      trigger={
        <Button ref={buttonRef} variant="secondary" size="icon" aria-label={label} title={label}>
          <MoreIcon aria-hidden />
        </Button>
      }
    >
      {(menu) => <MoreItems menu={menu} items={items} linkAs={linkAs} />}
    </DeferredMenu>
  );
}
