'use client';

import { DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { addressAfterSwitch } from '../../screens/company-switch';
import { Dot, type CompanyOption } from './menu-triggers';

const ALL = 'all';

/**
 * The choices of the company switcher in the top bar (docs/08-design-system.md §5): All companies or one company the
 * person holds a role in. The choice is a cookie set by `switchEntity`, which brings the person
 * back to the screen they were on, now narrowed to that company, with the filters that still make
 * sense there (`addressAfterSwitch()`). A record of another company says so (`shell-not-found.tsx`).
 */
export function CompanyChoices({
  companies,
  current,
  switchTo,
}: {
  companies: readonly CompanyOption[];
  /** The one company shown; undefined for all of them. */
  current: CompanyOption | undefined;
  switchTo: (entityId: number | undefined, returnTo: string) => void;
}) {
  const t = useTranslations('auth.home');
  const pathname = usePathname();
  const shown = current === undefined ? ALL : String(current.entityId);

  function choose(value: string) {
    if (value === shown) return;
    const to = value === ALL ? undefined : Number(value);
    const here = { pathname, search: window.location.search };
    switchTo(to, addressAfterSwitch(here, { from: current?.entityId, to }));
  }

  return (
    <>
      <DropdownMenuLabel>{t('companies')}</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={shown} onValueChange={choose}>
        <DropdownMenuRadioItem value={ALL}>{t('allCompanies')}</DropdownMenuRadioItem>
        {companies.map((c) => (
          <DropdownMenuRadioItem key={c.entityId} value={String(c.entityId)}>
            <Dot entityId={c.entityId} />
            <span className="truncate">{c.label}</span>
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
}
