'use client';

import { Slot } from '@radix-ui/react-slot';
import {
  cloneElement,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useDeferredPart } from './deferred-part';
import type * as MenuParts from './dropdown-menu';
import { toast } from './toast';

/** The parts of `dropdown-menu.tsx`, handed to a menu's content once they have loaded. */
export type DropdownMenuParts = typeof MenuParts;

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
 * the button takes focus or is pressed, and opens as soon as it has arrived, unless the person has
 * gone elsewhere by then. A pressed button shows the kit's waiting look meanwhile. When the menu
 * cannot be fetched, `failed` says so, and the next press tries again.
 */
export function DeferredMenu<Own = undefined>({
  trigger,
  failed,
  load,
  pending = false,
  onOpenChange,
  align = 'end',
  modal = true,
  className,
  children,
}: {
  /** The button that opens the menu: the kit's `Button`, or one that takes its `pending`. */
  trigger: ReactElement<{ pending?: boolean }>;
  /**
   * For a menu that could not be fetched: the sentence of a toast, from the catalogue, or what the
   * caller does to say so itself.
   */
  failed: string | (() => void);
  /** Code only this menu's items need, fetched together with the menu; `children` is handed it. */
  load?: () => Promise<Own>;
  /** What an item of the menu opens is on its way: the button waits, and the menu stays shut. */
  pending?: boolean;
  /** Told of every opening, the first one included, and every closing. */
  onOpenChange?: (open: boolean) => void;
  /** The side of the button the menu lines up with. */
  align?: 'start' | 'end';
  /** As Radix's `modal`: false for a menu whose items open a dialog. */
  modal?: boolean;
  /** The menu's own classes. */
  className?: string;
  /** The menu's items, drawn with the loaded parts. */
  children: (menu: DropdownMenuParts, own: Own) => ReactNode;
}) {
  const [loaded, setLoaded] = useState<{
    menu: DropdownMenuParts;
    own: Own;
    open: boolean;
    /** This opening is the first one, by a key: Radix, not there yet, did not see the key. */
    firstByKey: boolean;
  }>();
  const code = useDeferredPart(async () => {
    const [menu, own] = await Promise.all([loadMenu(), load?.()]);
    // Without `load`, `Own` is `undefined`, and so is what was fetched.
    return { menu, own: own as Own };
  });
  const button = cloneElement(trigger, { pending: pending || code.pending });

  if (loaded !== undefined) {
    const { menu, own, open, firstByKey } = loaded;
    return (
      <menu.DropdownMenu
        open={open}
        onOpenChange={(next) => {
          if (next && pending) return;
          setLoaded({ menu, own, open: next, firstByKey: false });
          onOpenChange?.(next);
        }}
        modal={modal}
      >
        <menu.DropdownMenuTrigger asChild>{button}</menu.DropdownMenuTrigger>
        <menu.DropdownMenuContent
          align={align}
          {...(className === undefined ? {} : { className })}
          {...(firstByKey ? { onOpenAutoFocus: focusFirstItem } : {})}
        >
          {children(menu, own)}
        </menu.DropdownMenuContent>
      </menu.DropdownMenu>
    );
  }

  const open = (pressed: HTMLElement, byKey: boolean) => {
    code.request(
      [pressed],
      (parts) => {
        setLoaded({ ...parts, open: true, firstByKey: byKey });
        onOpenChange?.(true);
      },
      () => {
        if (typeof failed === 'string') toast.error(failed);
        else failed();
      },
    );
  };
  return (
    <Slot
      aria-haspopup="menu"
      aria-expanded={false}
      onPointerEnter={code.preload}
      onFocus={code.preload}
      onClick={(event: MouseEvent<HTMLElement>) => {
        open(event.currentTarget, false);
      }}
      onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
        if (!OPENING_KEYS.includes(event.key)) return;
        event.preventDefault();
        open(event.currentTarget, true);
      }}
    >
      {button}
    </Slot>
  );
}
