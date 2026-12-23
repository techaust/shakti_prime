'use client';

import type { Theme } from '@shakti/contracts';
import { DeferredMenu } from '@shakti/ui';
import {
  useRef,
  useState,
  useTransition,
  type ComponentType,
  type ReactElement,
  type RefObject,
} from 'react';
import { signOut } from '../../actions/auth';
import {
  CompanyTriggerButton,
  Dot,
  ProfileTriggerButton,
  type CompanyOption,
} from './menu-triggers';
import { PartBoundary, usePartFailure, type ShellPartName } from './shell-part';
import { useCompanySwitch, useFocusAfterSwitch } from './use-company-switch';

/**
 * The company switcher and the profile menu: the top bar draws their buttons at once, and the menu
 * and its items load on first use, as every menu does (`DeferredMenu`), so one that arrives after
 * the person went elsewhere stays shut. What a choice starts is kept here, since the items are gone
 * once the menu closes, and the button shows that it is on its way.
 */
const loadCompanyChoices = () => import('./company-switcher').then((m) => m.CompanyChoices);
const loadProfileItems = () => import('./profile-menu').then((m) => m.ProfileItems);

/** A menu of the top bar, which says like any part of the shell that it could not be opened. */
function TopBarMenu<P extends object>({
  name,
  trigger,
  button,
  load,
  items,
  ...menu
}: {
  name: ShellPartName;
  trigger: ReactElement<{ pending?: boolean }>;
  /** The `trigger`'s button on the page, which Try again presses. */
  button: RefObject<HTMLButtonElement | null>;
  load: () => Promise<ComponentType<P>>;
  /** What the menu's items are given. */
  items: P;
  pending: boolean;
  align: 'start' | 'end';
  className?: string;
}) {
  const failure = usePartFailure(name, () => button.current?.click());
  // A menu that failed while drawn starts afresh, with its button back in place.
  const [attempt, setAttempt] = useState(0);
  return (
    <PartBoundary
      key={attempt}
      onFail={() => {
        setAttempt(attempt + 1);
        failure.say();
      }}
    >
      <DeferredMenu
        {...menu}
        trigger={trigger}
        load={load}
        failed={failure.say}
        onOpenChange={(open) => {
          if (open) failure.clear();
        }}
      >
        {(_, Items) => <Items {...items} />}
      </DeferredMenu>
    </PartBoundary>
  );
}

export function DeferredCompanySwitcher({
  companies,
  active,
}: {
  companies: readonly CompanyOption[];
  active: number | undefined;
}) {
  const { pending, switchTo } = useCompanySwitch();
  const button = useRef<HTMLButtonElement>(null);
  useFocusAfterSwitch(active, button);
  const only = companies.length === 1 ? companies[0] : undefined;
  if (only !== undefined) {
    return (
      <span className="text-text flex min-w-0 items-center gap-2 px-2 font-medium">
        <Dot entityId={only.entityId} />
        <span className="truncate">{only.label}</span>
      </span>
    );
  }
  const current = companies.find((c) => c.entityId === active);
  return (
    <TopBarMenu
      name="companies"
      trigger={<CompanyTriggerButton ref={button} current={current} />}
      button={button}
      load={loadCompanyChoices}
      items={{ companies, current, switchTo }}
      pending={pending}
      align="start"
    />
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
  const [signingOut, startSignOut] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const leave = () => {
    startSignOut(async () => {
      await signOut();
    });
  };
  return (
    <TopBarMenu
      name="account"
      trigger={<ProfileTriggerButton ref={button} />}
      button={button}
      load={loadProfileItems}
      items={{ name, role, theme, onSignOut: leave }}
      pending={signingOut}
      align="end"
      className="w-64"
    />
  );
}
