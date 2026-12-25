'use client';

import type { Theme } from '@shakti/contracts';
import {
  DropdownMenuCheckboxItem,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  toast,
} from '@shakti/ui';
import { NotificationsIcon, NotYoursIcon, SignOutIcon } from '@shakti/ui/icons';
import { CalendarCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import type { Route } from 'next';
import { unstable_rethrow, useRouter } from 'next/navigation';
import type { ComponentProps, ReactNode, TransitionStartFunction } from 'react';
import { signOut } from '../../actions/auth';
import type { ErrorKey } from '../../i18n/types';
import { isTheme, THEMES } from '../../screens/theme-values';
import { useSayError } from '../../i18n/use-error-words';
import { forgetKeptWords } from '../screens/kept-words';
import { connectionDropped } from '../screens/settle';
import { useContrastChoice, useForgetThemeOnThisDevice, useThemeChoice } from '../theme';
import type { CompanyOption } from './menu-triggers';
import { leavePage } from './leave-page';
import { useOwnPresences } from './own-presences';

/** A choice that is on or off, with a line that says which: the tick alone is easy to miss. */
function OnOff({
  label,
  detail,
  ...props
}: {
  label: string;
  detail: ReactNode;
} & ComponentProps<typeof DropdownMenuCheckboxItem>) {
  return (
    <DropdownMenuCheckboxItem
      {...props}
      className="h-auto min-h-9 py-1.5 max-md:h-auto max-md:min-h-control-phone"
      // Keeps the menu open, so the person sees the change they made.
      onSelect={(event) => {
        event.preventDefault();
      }}
    >
      <span className="min-w-0">
        <span className="block font-medium">{label}</span>
        <span className="text-text-muted text-caption block">{detail}</span>
      </span>
    </DropdownMenuCheckboxItem>
  );
}

/** "Taking new leads", once for each company in view: read when the menu opens, saved at once. */
function TakingLeads({ companies }: { companies: readonly CompanyOption[] }) {
  const t = useTranslations('shell.person');
  const { rows, failed, read, set } = useOwnPresences();
  const several = companies.length > 1;
  return (
    <DropdownMenuGroup aria-busy={(rows === undefined && !failed) || undefined}>
      {several ? <DropdownMenuLabel>{t('takingLeads')}</DropdownMenuLabel> : null}
      {companies.map((company) => {
        const row = rows?.find((own) => own.entityId === company.entityId);
        const taking = row?.presence;
        return (
          <OnOff
            key={company.entityId}
            label={several ? company.label : t('takingLeads')}
            detail={t(
              failed
                ? 'leadsFailed'
                : taking === undefined
                  ? 'leadsLoading'
                  : taking === 'present'
                    ? row?.notSet === true
                      ? 'takingNotSet'
                      : 'taking'
                    : 'notTaking',
            )}
            checked={taking === 'present'}
            onCheckedChange={(on) => {
              // Before they are read a press changes nothing; after a failed read it reads again.
              if (failed) read();
              else set(company.entityId, on ? 'present' : 'away');
            }}
          />
        );
      })}
    </DropdownMenuGroup>
  );
}

/**
 * What the person's button at the foot of the menu opens (docs/08-design-system.md §5, §7): whose
 * account is open, taking new leads, their own work, how they are told, the password and devices,
 * light or dark, the stronger contrast, and sign out. A switch and radio buttons cannot stand in a
 * menu for a screen reader, so the choices are the menu's own ticks and dots.
 */
export function ProfileItems({
  name,
  role,
  companies,
  takesLeads,
  myWork,
  theme,
  onNavigate,
  startSignOut,
}: {
  name: string;
  role: string;
  /** The companies in view, by the switcher. */
  companies: readonly CompanyOption[];
  /** The person holds `crm.lead.write`, and so may be given new leads. */
  takesLeads: boolean;
  /** Where the person's own screens start; undefined for a person with none. */
  myWork: Route | undefined;
  theme: Theme;
  /** Closes the phone's sheet when a line leads elsewhere. */
  onNavigate: (() => void) | undefined;
  /** Runs the sign-out, so that the person's button shows it is on its way. */
  startSignOut: TransitionStartFunction;
}) {
  const t = useTranslations('shell');
  const person = useTranslations('shell.person');
  const themes = useTranslations('theme');
  const sayError = useSayError();
  const app = useTranslations('app');
  const refused = (key: ErrorKey, reference?: string) => {
    toast.error(sayError(key, reference), {
      ...(reference === undefined ? {} : { description: app('reference', { reference }) }),
    });
  };
  // The items start afresh at each opening, and a choice made since the page loaded is on the screen.
  const { theme: onScreen } = useTheme();
  const { chosen, choose } = useThemeChoice(
    onScreen !== undefined && isTheme(onScreen) ? onScreen : theme,
    refused,
  );
  const contrast = useContrastChoice(undefined, refused);
  const forgetTheme = useForgetThemeOnThisDevice();
  const only = companies.length === 1 ? companies[0] : undefined;
  const router = useRouter();
  // The guard of an unsaved page stops the press of a link before this menu hears it, so the menu
  // would stay open under the question. As its items they close it first, like Sign out.
  const goTo = (href: Route) => () => {
    leavePage(() => {
      onNavigate?.();
      router.push(href);
    }, onNavigate);
  };
  // Signs out, once the person has agreed to leave what is not saved.
  const leave = () => {
    leavePage((stayed) => {
      startSignOut(async () => {
        try {
          await signOut();
        } catch (error) {
          try {
            unstable_rethrow(error);
          } catch (signedOut) {
            // The answer to a sign-out is the way to the sign-in page, which arrives as an error.
            // The next person at a shared desk starts from the device's own theme, with nothing
            // the last one typed.
            forgetTheme();
            forgetKeptWords();
            throw signedOut;
          }
          toast.error(sayError(connectionDropped(error) ? 'connection_lost' : 'internal'));
          stayed();
        }
      });
    }, onNavigate);
  };

  return (
    <>
      <div className="flex flex-col px-2 py-1.5">
        <span className="font-semibold break-words">{name}</span>
        <span className="text-text-muted text-caption break-words">
          {only === undefined
            ? person('companies', { role, count: companies.length })
            : person('company', { role, company: only.label })}
        </span>
      </div>
      <DropdownMenuSeparator />
      {takesLeads ? (
        <>
          <TakingLeads companies={companies} />
          <DropdownMenuSeparator />
        </>
      ) : null}
      {myWork === undefined ? null : (
        <DropdownMenuItem onSelect={goTo(myWork)}>
          <CalendarCheck aria-hidden />
          {t('menu.myWork')}
        </DropdownMenuItem>
      )}
      <DropdownMenuItem onSelect={goTo('/settings/notifications')}>
        <NotificationsIcon aria-hidden />
        {t('notificationSettings')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={goTo('/settings/profile')}>
        <NotYoursIcon aria-hidden />
        {person('password')}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>{themes('label')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={chosen}
          onValueChange={(value) => {
            if (isTheme(value)) choose(value);
          }}
        >
          {THEMES.map((option) => (
            <DropdownMenuRadioItem
              key={option}
              value={option}
              // Keeps the menu open, so the person sees the screen change behind it.
              onSelect={(event) => {
                event.preventDefault();
              }}
            >
              {themes(option)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <OnOff
          label={themes('highContrast')}
          detail={person('contrastHint')}
          checked={contrast.high}
          onCheckedChange={contrast.choose}
        />
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={leave}>
        <SignOutIcon aria-hidden />
        {t('signOut')}
      </DropdownMenuItem>
    </>
  );
}
