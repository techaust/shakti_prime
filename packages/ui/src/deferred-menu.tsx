'use client';

import { Slot } from '@radix-ui/react-slot';
import { useState, type KeyboardEvent, type ReactNode } from 'react';
import type * as MenuParts from './dropdown-menu';
import { toast } from './toast';

/** The parts of `dropdown-menu.tsx`, handed to a menu's content once they have loaded. */
export type DropdownMenuParts = typeof MenuParts;

/**
 * Loads a part of a screen on its first use. `preload` starts the download early and keeps quiet
 * about a failure, since nobody asked yet; `request` runs `then` with the part, or `onFailed` when
 * it cannot be fetched, and the next request tries again.
 */
export function useDeferredPart<T>(load: () => Promise<T>, onFailed: () => void) {
  const [pending, setPending] = useState(false);
  return {
    pending,
    preload: () => {
      load().catch(() => undefined);
    },
    request: (then: (part: T) => void) => {
      setPending(true);
      load()
        .then(then, onFailed)
        .finally(() => {
          setPending(false);
        });
    },
  };
}

const loadMenu = () => import('./dropdown-menu');

/** The keys a menu button opens on (WAI-ARIA menu button pattern). */
const OPENING_KEYS: readonly string[] = ['ArrowDown', 'Enter', ' '];

/** Focus starts on the first item, as when Radix's own trigger opens a menu from the keyboard. */
function focusFirstItem(event: Event): void {
  const content = event.currentTarget;
  if (!(content instanceof HTMLElement)) return;
  const first = content.querySelector<HTMLElement>('[role^="menuitem"]:not([data-disabled])');
  if (first === null) return;
  event.preventDefault();
  first.focus();
}

/**
 * A dropdown menu whose code (Radix's menu and its positioning, 19 kB) is not part of a page's first
 * load. Its button is drawn at once; the menu is fetched when the pointer reaches the button, or
 * the button takes focus or is pressed, and opens as soon as it has arrived. When it cannot be
 * fetched the button stays as it was, `failed` is shown as a toast, and the next press tries again.
 */
export function DeferredMenu({
  trigger,
  failed,
  onOpenChange,
  modal = true,
  className,
  children,
}: {
  /** The button that opens the menu: one element that takes a button's props. */
  trigger: ReactNode;
  /** The sentence for a menu that could not be fetched, from the catalogue. */
  failed: string;
  /** Told of every opening, the first one included, and every closing. */
  onOpenChange?: (open: boolean) => void;
  /** As Radix's `modal`: false for a menu whose items open a dialog. */
  modal?: boolean;
  /** The menu's own classes. */
  className?: string;
  /** The menu's items, drawn with the loaded parts. */
  children: (menu: DropdownMenuParts) => ReactNode;
}) {
  const [loaded, setLoaded] = useState<{ menu: DropdownMenuParts; fromKeyboard: boolean }>();
  const { pending, preload, request } = useDeferredPart(loadMenu, () => {
    toast.error(failed);
  });

  if (loaded !== undefined) {
    const { menu, fromKeyboard } = loaded;
    return (
      <menu.DropdownMenu
        defaultOpen
        modal={modal}
        {...(onOpenChange === undefined ? {} : { onOpenChange })}
      >
        <menu.DropdownMenuTrigger asChild>{trigger}</menu.DropdownMenuTrigger>
        <menu.DropdownMenuContent
          align="end"
          {...(className === undefined ? {} : { className })}
          {...(fromKeyboard ? { onOpenAutoFocus: focusFirstItem } : {})}
        >
          {children(menu)}
        </menu.DropdownMenuContent>
      </menu.DropdownMenu>
    );
  }

  const open = (fromKeyboard: boolean) => {
    request((menu) => {
      setLoaded({ menu, fromKeyboard });
      onOpenChange?.(true);
    });
  };
  return (
    <Slot
      aria-haspopup="menu"
      aria-expanded={false}
      aria-busy={pending || undefined}
      onPointerEnter={preload}
      onFocus={preload}
      onClick={() => {
        open(false);
      }}
      onKeyDown={(event: KeyboardEvent) => {
        if (!OPENING_KEYS.includes(event.key)) return;
        event.preventDefault();
        open(true);
      }}
    >
      {trigger}
    </Slot>
  );
}
