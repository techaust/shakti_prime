'use client';

import { Avatar, Button, cn, type ButtonProps } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { ShellIcon } from './shell-icon';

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
  const t = useTranslations('shell');
  return (
    <Button
      variant="ghost"
      aria-label={t('companyMenu', { company: current?.label ?? t('allCompanies') })}
      className="max-w-64 min-w-10 shrink-99 justify-start overflow-hidden px-2.5 max-md:px-1.5 [&>span]:min-w-0 [&>span]:justify-start"
      {...props}
    >
      <ShellIcon name="company" />
      {/* Where not even its first word has room, the sign stands alone; the button's name says it. */}
      <span className="truncate @max-[14rem]:hidden">{current?.label ?? t('allCompanies')}</span>
      {/* Left out where the bar has no room for it: a small phone, or text at twice its size. */}
      <ShellIcon name="openDown" className="hidden @min-[22rem]:block" />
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
  current = false,
  collapsed = false,
  ...props
}: { name: string; role: string; current?: boolean; collapsed?: boolean } & ButtonProps) {
  const t = useTranslations('shell');
  return (
    <span className="relative flex">
      <Button
        variant="ghost"
        data-name={collapsed ? name : undefined}
        aria-current={current ? 'true' : undefined}
        className={cn(
          'aria-[current=true]:bg-surface aria-[current=true]:border-border-strong aria-[current=true]:border',
          'h-11.5 w-full justify-start pr-2 pl-11.5 text-left max-md:h-13 [&>span]:min-w-0',
          collapsed && 'px-0',
        )}
        {...props}
      >
        <span className={cn('flex min-w-0 flex-col', collapsed && 'sr-only')}>
          <span className="sr-only">{t('profileMenu')}</span>
          <span className="truncate">{name}</span>
          <span className="text-text-muted text-caption truncate">{role}</span>
        </span>
      </Button>
      {/* Beside the button's words, not in them: it would read the name out a second time. */}
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-y-0 left-2 flex items-center',
          collapsed && 'inset-x-0 justify-center',
        )}
      >
        <Avatar name={name} className="size-7" />
      </span>
    </span>
  );
}
