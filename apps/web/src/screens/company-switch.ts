// Where a change of company brings the person back to (docs/08-design-system.md §5): the screen
// they were on, with the filters that still make sense there. Used in the browser, by the switcher.

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Hubs hold the stock of every company, so a list narrowed to one stays so. */
const GROUP_WIDE = ['hub'];

/** Whether an address opens one record, by its id in the path or in a form's query. */
export function opensOneRecord(pathname: string, search: string): boolean {
  if (pathname.split('/').some((part) => ID.test(part))) return true;
  return (
    pathname.endsWith('/new') && [...new URLSearchParams(search).values()].some((v) => ID.test(v))
  );
}

/**
 * The address to return to. For a company chosen, the `company` the address named goes, and from a
 * list also what belongs to the company left: a person, a record or a place in the list. A state, a
 * date, a tab, a business line or typed text stays. With All companies chosen everything stays,
 * and a record's page keeps to the company it was in, which that choice alone no longer names.
 */
export function addressAfterSwitch(
  { pathname, search }: { pathname: string; search: string },
  { from, to }: { from: number | undefined; to: number | undefined },
): string {
  const query = new URLSearchParams(search);
  const record = opensOneRecord(pathname, search);
  if (to === undefined) {
    if (record && from !== undefined && !query.has('company')) query.set('company', String(from));
  } else {
    query.delete('company');
    for (const [key, value] of record ? [] : [...query]) {
      const place = /cursor$/i.test(key);
      if (place || (ID.test(value) && !GROUP_WIDE.includes(key))) query.delete(key);
    }
  }
  // An item is the group's: its stock card opens in the company chosen.
  const path =
    to === undefined
      ? pathname
      : pathname.replace(/^\/inventory\/stock\/\d+\//, `/inventory/stock/${String(to)}/`);
  const text = query.toString();
  return text === '' ? path : `${path}?${text}`;
}
