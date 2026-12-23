'use client';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { addressAfterSwitch } from '../../screens/company-switch';
import { CompanyTriggerButton, Dot, focusFirstMenuItem, type CompanyOption } from './menu-triggers';
import { useCompanySwitch } from './use-company-switch';

const ALL = 'all';

/**
 * The company switcher in the top bar (docs/08-design-system.md §5): All companies or one company the person
 * holds a role in. The choice is a cookie set by `switchEntity`, which brings the person back to
 * the screen they were on, now narrowed to that company, with the filters that still make sense
 * there (`addressAfterSwitch()`). A record of another company says so (`shell-not-found.tsx`).
 */
export function CompanySwitcher({
  companies,
  active,
  defaultOpen = false,
  focusFirstItem = false,
}: {
  companies: readonly CompanyOption[];
  active: number | undefined;
  /** Open at once: the top bar mounts the menu on the press that asked for it. */
  defaultOpen?: boolean;
  /** Start on the first item: the press was a key (`focusFirstMenuItem`). */
  focusFirstItem?: boolean;
}) {
  const t = useTranslations('auth.home');
  const pathname = usePathname();
  const { pending, switchTo } = useCompanySwitch();
  const current = companies.find((c) => c.entityId === active);

  function choose(value: string) {
    if (value === (current === undefined ? ALL : String(current.entityId))) return;
    const to = value === ALL ? undefined : Number(value);
    const here = { pathname, search: window.location.search };
    switchTo(to, addressAfterSwitch(here, { from: current?.entityId, to }));
  }

  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger asChild>
        <CompanyTriggerButton current={current} pending={pending} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        {...(focusFirstItem ? { onOpenAutoFocus: focusFirstMenuItem } : {})}
      >
        <DropdownMenuLabel>{t('companies')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={current === undefined ? ALL : String(current.entityId)}
          onValueChange={choose}
        >
          <DropdownMenuRadioItem value={ALL}>{t('allCompanies')}</DropdownMenuRadioItem>
          {companies.map((c) => (
            <DropdownMenuRadioItem key={c.entityId} value={String(c.entityId)}>
              <Dot entityId={c.entityId} />
              <span className="truncate">{c.label}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
