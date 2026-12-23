'use client';

import type { Theme } from '@shakti/contracts';
import { useState, type ComponentType, type KeyboardEvent } from 'react';
import {
  CompanyTriggerButton,
  Dot,
  ProfileTriggerButton,
  type CompanyOption,
} from './menu-triggers';
import { preload, useShellPart, type ShellPartName } from './shell-part';

/**
 * The company switcher and the profile menu are Radix dropdown menus, about a sixth of every staff
 * page's first load. The top bar draws their buttons at once and fetches a menu when the pointer
 * reaches its button or the button takes focus; a press opens it as soon as it has arrived, with
 * the button in place until then. Enter, Space and the down arrow open it from the keyboard, as
 * they do on the menu's own trigger, and the open menu takes focus as it always does.
 */
const loadCompanySwitcher = () => import('./company-switcher').then((m) => m.CompanySwitcher);
const loadProfileMenu = () => import('./profile-menu').then((m) => m.ProfileMenu);

/** Opens on the keys a menu button answers to (WAI-ARIA menu button pattern). */
function opensMenu(event: KeyboardEvent): boolean {
  return event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ';
}

/** A menu fetched when it is first asked for; its button stays in place until it is here. */
function useDeferredMenu<P extends object>(
  name: ShellPartName,
  load: () => Promise<ComponentType<P>>,
) {
  const { show, draw } = useShellPart(name, load);
  // Opened from the keyboard: the menu then starts on its first item, as Radix's own trigger does.
  const [focusFirstItem, setFromKeyboard] = useState(false);
  const handlers = {
    'aria-haspopup': 'menu' as const,
    'aria-expanded': false,
    onPointerEnter: preload(load),
    onFocus: preload(load),
    onClick: () => {
      setFromKeyboard(false);
      show();
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (!opensMenu(event)) return;
      event.preventDefault();
      setFromKeyboard(true);
      show();
    },
  };
  return { draw, handlers, opened: { defaultOpen: true, focusFirstItem } };
}

export function DeferredCompanySwitcher({
  companies,
  active,
}: {
  companies: readonly CompanyOption[];
  active: number | undefined;
}) {
  const { draw, handlers, opened } = useDeferredMenu('companies', loadCompanySwitcher);
  const only = companies.length === 1 ? companies[0] : undefined;
  if (only !== undefined) {
    return (
      <span className="text-text flex min-w-0 items-center gap-2 px-2 font-medium">
        <Dot entityId={only.entityId} />
        <span className="truncate">{only.label}</span>
      </span>
    );
  }
  return (
    draw({ companies, active, ...opened }) ?? (
      <CompanyTriggerButton current={companies.find((c) => c.entityId === active)} {...handlers} />
    )
  );
}

export function DeferredProfileMenu({
  name,
  role,
  theme,
}: {
  name: string;
  role: string;
  theme: Theme;
}) {
  const { draw, handlers, opened } = useDeferredMenu('account', loadProfileMenu);
  return draw({ name, role, theme, ...opened }) ?? <ProfileTriggerButton {...handlers} />;
}
