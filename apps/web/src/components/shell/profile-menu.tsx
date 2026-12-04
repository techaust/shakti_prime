'use client';

import type { Theme } from '@shakti/contracts';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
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
import Link from 'next/link';
import { useTransition } from 'react';
import { focusFirstMenuItem, ProfileTriggerButton } from './menu-triggers';
import { signOut } from '../../actions/auth';
import { openHelp } from '../help/open-help';
import { isTheme, THEMES } from '../../screens/theme-values';
import { useForgetThemeOnThisDevice, useThemeChoice } from '../theme';

const THEME_ICONS = { system: Monitor, light: Sun, dark: Moon } as const;

/**
 * The profile menu at the right of the top bar (docs/08-design-system.md §5, §7): who is signed in and in which
 * role, the System / Light / Dark switch saved on the profile, the profile screen with the
 * password change, and sign out. On a phone it also opens the help of the screen (HP1), whose
 * button the top bar has no room for there.
 */
export function ProfileMenu({
  name,
  role,
  theme,
  defaultOpen = false,
  focusFirstItem = false,
}: {
  name: string;
  role: string;
  theme: Theme;
  /** Open at once: the top bar mounts the menu on the press that asked for it. */
  defaultOpen?: boolean;
  /** Start on the first item: the press was a key (`focusFirstMenuItem`). */
  focusFirstItem?: boolean;
}) {
  const t = useTranslations('shell');
  const themes = useTranslations('theme');
  const home = useTranslations('auth.home');
  const errors = useTranslations('errors');
  const app = useTranslations('app');
  const { chosen, choose } = useThemeChoice(theme, (key, reference) => {
    toast.error(errors(key), {
      ...(reference === undefined ? {} : { description: app('reference', { reference }) }),
    });
  });
  const forgetTheme = useForgetThemeOnThisDevice();
  const [signingOut, startSignOut] = useTransition();
  const isPhone = useIsPhone();

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger asChild>
        <ProfileTriggerButton pending={signingOut} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64"
        {...(focusFirstItem ? { onOpenAutoFocus: focusFirstMenuItem } : {})}
      >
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
            startSignOut(async () => {
              await signOut();
            });
          }}
        >
          <LogOut aria-hidden />
          {home('signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
