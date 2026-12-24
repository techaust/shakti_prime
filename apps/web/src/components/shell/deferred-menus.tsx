'use client';

import type { Theme } from '@shakti/contracts';
import { DeferredMenu, toast } from '@shakti/ui';
import { CompanyIcon } from '@shakti/ui/icons';
import type { Route } from 'next';
import { unstable_rethrow } from 'next/navigation';
import {
  useRef,
  useState,
  useTransition,
  type ComponentType,
  type ReactElement,
  type RefObject,
} from 'react';
import { signOut } from '../../actions/auth';
import { useSayError } from '../../i18n/use-error-words';
import { connectionDropped } from '../screens/settle';
import { leavePage } from './leave-page';
import { CompanyTriggerButton, PersonTriggerButton, type CompanyOption } from './menu-triggers';
import { PartBoundary, usePartFailure, type ShellPartName } from './shell-part';
import { useCompanySwitch, useFocusAfterSwitch } from './use-company-switch';

/**
 * The company switcher in the top bar and the person's menu at the foot of the side menu: the shell
 * draws their buttons at once, and the menu
 * and its items load on first use, as every menu does (`DeferredMenu`), so one that arrives after
 * the person went elsewhere stays shut. What a choice starts is kept here, since the items are gone
 * once the menu closes, and the button shows that it is on its way.
 */
const loadCompanyChoices = () => import('./company-switcher').then((m) => m.CompanyChoices);
const loadProfileItems = () => import('./profile-menu').then((m) => m.ProfileItems);

/** A menu of the shell, which says like any part of the shell that it could not be opened. */
function DeferredItems<P extends object>({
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
      <span className="flex max-w-64 min-w-0 items-center gap-2 px-2.5 font-medium max-md:px-1.5">
        <CompanyIcon aria-hidden className="text-text-muted size-4 shrink-0" />
        <span className="truncate">{only.label}</span>
      </span>
    );
  }
  const current = companies.find((c) => c.entityId === active);
  return (
    <DeferredItems
      name="companies"
      trigger={<CompanyTriggerButton ref={button} current={current} />}
      button={button}
      load={loadCompanyChoices}
      items={{ companies, current, switchTo }}
      pending={pending}
      align="start"
      className="w-68 min-w-0 max-w-(--radix-dropdown-menu-content-available-width)"
    />
  );
}

/** Whose account is open, and what their menu needs; drawn at the foot of the menu and its sheet. */
export interface ShellPerson {
  name: string;
  role: string;
  /** The person holds `crm.lead.write`, and so may be given new leads. */
  takesLeads: boolean;
  /** Where the person's own screens start; undefined for a person with none. */
  myWork: Route | undefined;
  theme: Theme;
}

export function DeferredProfileMenu({
  person,
  companies,
  current,
  collapsed = false,
  onNavigate,
}: {
  person: ShellPerson;
  /** The companies in view. */
  companies: readonly CompanyOption[];
  /** The open page is one of those the menu leads to. */
  current: boolean;
  collapsed?: boolean;
  /** Closes the phone's sheet this stands in, when a line of the menu leads elsewhere. */
  onNavigate?: () => void;
}) {
  const sayError = useSayError();
  const [signingOut, startSignOut] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const leave = (forgetTheme: () => void) => {
    leavePage((stayed) => {
      startSignOut(async () => {
        try {
          await signOut();
        } catch (error) {
          try {
            unstable_rethrow(error);
          } catch (signedOut) {
            // The answer to a sign-out is the way to the sign-in page, which arrives as an error.
            // The next person at a shared desk starts from the device's own theme.
            forgetTheme();
            throw signedOut;
          }
          toast.error(sayError(connectionDropped(error) ? 'connection_lost' : 'internal'));
          stayed();
        }
      });
    }, onNavigate);
  };
  return (
    <DeferredItems
      name="account"
      trigger={
        <PersonTriggerButton
          ref={button}
          name={person.name}
          role={person.role}
          current={current}
          collapsed={collapsed}
        />
      }
      button={button}
      load={loadProfileItems}
      items={{ ...person, companies, onNavigate, onSignOut: leave }}
      pending={signingOut}
      align="start"
      // On a short screen the menu scrolls inside itself.
      className="max-h-(--radix-dropdown-menu-content-available-height) w-76 min-w-0 max-w-(--radix-dropdown-menu-content-available-width) overflow-y-auto"
    />
  );
}
