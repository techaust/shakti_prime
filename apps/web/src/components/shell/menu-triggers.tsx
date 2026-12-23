'use client';

import { Avatar, Button, cn, type ButtonProps } from '@shakti/ui';
import { CompanyIcon, OpenDownIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';

export interface CompanyOption {
  entityId: number;
  label: string;
}

/**
 * The company switcher's button, without the menu: the shell draws it at once, and the menu
 * (Radix) arrives on first use (`deferred-menus.tsx`). The menu's own trigger is this same button.
 * On a phone it gives way to the icons beside it: a long name is cut short, never over them.
 */
export function CompanyTriggerButton({
  current,
  ...props
}: { current: CompanyOption | undefined } & ButtonProps) {
  const t = useTranslations('auth.home');
  const shell = useTranslations('shell');
  return (
    <Button
      variant="ghost"
      aria-label={shell('companyMenu', { company: current?.label ?? t('allCompanies') })}
      className="max-w-64 min-w-10 shrink-99 justify-start overflow-hidden px-2.5 max-md:px-1.5 [&>span]:min-w-0 [&>span]:justify-start"
      {...props}
    >
      <CompanyIcon aria-hidden />
      <span className="truncate">{current?.label ?? t('allCompanies')}</span>
      <OpenDownIcon aria-hidden />
    </Button>
  );
}

/**
 * The person's button at the foot of the menu, likewise drawn at once while its menu arrives on
 * first use: whose account is open, in sight on every page.
 */
export function PersonTriggerButton({
  name,
  role,
  collapsed = false,
  ...props
}: { name: string; role: string; collapsed?: boolean } & ButtonProps) {
  const t = useTranslations('shell');
  return (
    <Button
      variant="ghost"
      data-name={collapsed ? name : undefined}
      className={cn(
        'h-11.5 w-full justify-start px-2 text-left max-md:h-13 [&>span]:min-w-0 [&>span]:gap-2.5',
        collapsed && 'justify-center px-0',
      )}
      {...props}
    >
      <span className="sr-only">{t('profileMenu', { name, role })}</span>
      {/* For the eye: the line above says it all in one breath. */}
      <span aria-hidden className="flex">
        <Avatar name={name} className="size-7" />
      </span>
      {collapsed ? null : (
        <span aria-hidden className="flex min-w-0 flex-col">
          <span className="truncate">{name}</span>
          <span className="text-text-muted text-caption truncate">{role}</span>
        </span>
      )}
    </Button>
  );
}
