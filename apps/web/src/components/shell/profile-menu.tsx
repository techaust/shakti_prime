'use client';

import type { Theme } from '@shakti/contracts';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  toast,
  useIsPhone,
} from '@shakti/ui';
import {
  BellRing,
  CircleHelp,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  Sun,
  UserRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { openHelp } from '../help/open-help';
import { isTheme, THEMES } from '../../screens/theme-values';
import { useSayError } from '../../i18n/use-error-words';
import { useForgetThemeOnThisDevice, useThemeChoice } from '../theme';

const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

/**
 * The items of the profile menu at the right of the top bar (docs/08-design-system.md §5, §7): who is signed in and in which
 * role, the System / Light / Dark switch saved on the profile, the profile screen with the
 * password change, and sign out. On a phone it also opens the help of the screen (HP1), whose
 * button the top bar has no room for there.
 */
export function ProfileItems({
  name,
  role,
  theme,
  onSignOut,
}: {
  name: string;
  role: string;
  theme: Theme;
  onSignOut: () => void;
}) {
  const t = useTranslations('shell');
  const themes = useTranslations('theme');
  const home = useTranslations('auth.home');
  const sayError = useSayError();
  const app = useTranslations('app');
  // The items start afresh at each opening, and a choice made since the page loaded is on the screen.
  const { theme: onScreen } = useTheme();
  const { chosen, choose } = useThemeChoice(
    onScreen !== undefined && isTheme(onScreen) ? onScreen : theme,
    (key, reference) => {
      toast.error(sayError(key, reference), {
        ...(reference === undefined ? {} : { description: app('reference', { reference }) }),
      });
    },
  );
  const forgetTheme = useForgetThemeOnThisDevice();
  const isPhone = useIsPhone();

  return (
    <>
      <div className="flex flex-col px-2 py-1.5">
        <span className="truncate font-medium">{name}</span>
        <span className="text-text-muted truncate text-xs">{role}</span>
      </div>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>{themes('label')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={chosen}
          onValueChange={(value) => {
            if (isTheme(value)) choose(value);
          }}
        >
          {THEMES.map((option) => {
            const Icon = THEME_ICONS[option];
            return (
              <DropdownMenuRadioItem
                key={option}
                value={option}
                // Keeps the menu open, so the person sees the screen change behind it.
                onSelect={(e) => {
                  e.preventDefault();
                }}
              >
                <Icon aria-hidden />
                {themes(option)}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem asChild>
        <Link href="/settings/profile">
          <UserRound aria-hidden />
          {t('profile')}
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link href="/settings/profile#change-password">
          <KeyRound aria-hidden />
          {t('changePassword')}
        </Link>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <Link href="/settings/notifications">
          <BellRing aria-hidden />
          {t('notificationSettings')}
        </Link>
      </DropdownMenuItem>
      {isPhone ? (
        // HP1: the Help button is not in a phone's top bar.
        <DropdownMenuItem onSelect={openHelp}>
          <CircleHelp aria-hidden />
          {t('helpForScreen')}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onSelect={() => {
          // The next person at a shared desk starts from the device's own theme.
          forgetTheme();
          onSignOut();
        }}
      >
        <LogOut aria-hidden />
        {home('signOut')}
      </DropdownMenuItem>
    </>
  );
}
