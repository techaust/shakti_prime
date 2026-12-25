'use client';

import { useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react';

/**
 * The names of a menu folded to icons (docs/08-design-system.md §5): each shows beside its icon while
 * the pointer is on it or the keyboard has reached it, and Escape takes it away. What the name
 * stands for carries it as `data-name`, and reads it out itself, so this one is for the eye alone.
 * It is drawn over the page, since the menu's own scroll would cut it off.
 */
export function SideNames({
  on,
  className,
  children,
}: {
  /** Only while the menu is folded. */
  on: boolean;
  className: string;
  children: ReactNode;
}) {
  const [name, setName] = useState<{ words: string; top: number; left: number } | undefined>();
  const show = (event: PointerEvent | FocusEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    const named = target?.closest<HTMLElement>('[data-name]');
    const byKeyboard = event.type !== 'focus' || target?.matches(':focus-visible') === true;
    if (!on || !named || !byKeyboard) {
      setName(undefined);
      return;
    }
    const box = named.getBoundingClientRect();
    setName({
      words: named.dataset.name ?? '',
      top: box.top + box.height / 2,
      left: box.right + 8,
    });
  };
  const hide = () => {
    setName(undefined);
  };
  return (
    <aside
      className={className}
      onPointerOver={show}
      onPointerLeave={hide}
      onFocus={show}
      onBlur={hide}
      onScrollCapture={hide}
      onKeyDown={(event) => {
        if (event.key === 'Escape') hide();
      }}
    >
      {children}
      {on && name !== undefined ? (
        <span
          aria-hidden
          style={{ top: name.top, left: name.left }}
          className="bg-surface text-text border-border-strong shadow-1 text-body-dense pointer-events-none fixed z-50 -translate-y-1/2 rounded-md border px-2 py-1 font-medium whitespace-nowrap"
        >
          {name.words}
        </span>
      ) : null}
    </aside>
  );
}
