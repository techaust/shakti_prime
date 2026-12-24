'use client';

import type { SavedViewScreen, SavedViewSettings } from '@shakti/contracts';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ViewsMenu } from './views-menu';

const settingsOf = (filters: Record<string, string>): SavedViewSettings => ({
  columns: { hidden: [] },
  sort: null,
  filters,
  density: 'compact',
});

/**
 * A person's saved views of a list whose view, search and filters stand in its address: saving
 * keeps those named in `params`, and choosing one opens the list with them. A view saved while the
 * list was a grid holds columns and an order, which the list no longer has: it opens the list as
 * it first is.
 */
export function SavedFilters({
  screen,
  params,
}: {
  screen: SavedViewScreen;
  params: readonly string[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const address = useSearchParams();
  const now = Object.fromEntries(
    params.flatMap((name) => {
      const value = address.get(name) ?? '';
      return value === '' || value.length > 200 ? [] : [[name, value]];
    }),
  );
  return (
    <ViewsMenu
      screen={screen}
      keeps="filters"
      current={settingsOf(now)}
      standard={settingsOf({})}
      onApply={({ filters }) => {
        const next = new URLSearchParams();
        for (const name of params) {
          const value = filters[name];
          if (value !== undefined) next.set(name, value);
        }
        const rest = next.toString();
        router.push((rest === '' ? pathname : `${pathname}?${rest}`) as Route);
      }}
    />
  );
}
