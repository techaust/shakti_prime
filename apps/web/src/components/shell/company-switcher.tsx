'use client';

import { DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem } from '@shakti/ui';
import { DoneIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { addressAfterSwitch } from '../../screens/company-switch';
import type { CompanyOption } from './menu-triggers';

const ALL = 'all';

/**
 * The choices of the company switcher in the top bar (docs/08-design-system.md §5): All companies or one company the
 * person holds a role in, the chosen one with a tick. The choice is a cookie set by `switchEntity`,
 * which brings the person back to the screen they were on, now narrowed to that company, with the
 * filters that still make sense there (`addressAfterSwitch()`). A record of another company says so
 * (`shell-not-found.tsx`).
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

  const choice = (value: string, label: string) => (
    <DropdownMenuRadioItem
      key={value}
      value={value}
      // The tick at the end says which is chosen, in place of the kit's dot at the start.
      className="h-9 pl-2 data-[state=checked]:font-semibold [&>span:first-child]:hidden"
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {value === shown ? <DoneIcon aria-hidden className="text-accent-text!" /> : null}
    </DropdownMenuRadioItem>
  );

  return (
    <>
      <DropdownMenuLabel>{t('companies')}</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={shown} onValueChange={choose}>
        {choice(ALL, t('allCompanies'))}
        {companies.map((c) => choice(String(c.entityId), c.label))}
      </DropdownMenuRadioGroup>
    </>
  );
}
