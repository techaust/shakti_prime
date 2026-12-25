import type { InboxItemDto, InboxPageDto } from '@shakti/contracts';

/** The items the inbox shows, and all it has read: an open item stays readable once it has left. */
export interface InboxList {
  /** The page this was made from, to tell a new one by. */
  from: InboxPageDto;
  /** The filters it was read with: another choice starts a list of its own. */
  choice: string;
  items: readonly InboxItemDto[];
  cursor: string | null;
  known: Readonly<Record<string, InboxItemDto>>;
}

const knowing = (
  known: InboxList['known'],
  items: readonly InboxItemDto[],
): InboxList['known'] => ({ ...known, ...Object.fromEntries(items.map((i) => [i.id, i])) });

export function startList(
  page: InboxPageDto,
  choice: string,
  opened: InboxItemDto | null | undefined,
): InboxList {
  return {
    from: page,
    choice,
    items: page.items,
    cursor: page.nextCursor,
    known: knowing({}, opened == null ? page.items : [...page.items, opened]),
  };
}

/**
 * The list after the server read its first page again: that page is the truth as far as it
 * reaches, and what "Load more" added after it stays. With other filters the list starts anew.
 */
export function refreshList(
  list: InboxList,
  page: InboxPageDto,
  choice: string,
  opened: InboxItemDto | null | undefined,
): InboxList {
  const fresh = startList(page, choice, opened);
  const known = { ...list.known, ...fresh.known };
  const last = page.items.at(-1);
  if (choice !== list.choice || page.nextCursor === null || last === undefined) {
    return { ...fresh, known };
  }
  const there = new Set(page.items.map((i) => i.id));
  const older = list.items.filter((i) => !there.has(i.id) && i.createdAt <= last.createdAt);
  return older.length === 0
    ? { ...fresh, known }
    : { ...fresh, items: [...page.items, ...older], cursor: list.cursor, known };
}

/** The list with another page at its end; an item both pages hold stands once. */
export function addPage(list: InboxList, page: InboxPageDto): InboxList {
  const there = new Set(list.items.map((i) => i.id));
  return {
    ...list,
    items: [...list.items, ...page.items.filter((i) => !there.has(i.id))],
    cursor: page.nextCursor,
    known: knowing(list.known, page.items),
  };
}

/** The list with items changed in place; the same list when nothing has. */
export function changeItems(
  list: InboxList,
  change: (items: InboxItemDto[]) => InboxItemDto[],
): InboxList {
  const known = Object.values(list.known);
  const next = change(known);
  if (next === known) return list;
  const now = knowing({}, next);
  return { ...list, items: list.items.map((i) => now[i.id] ?? i), known: now };
}

/** The list without items that have been answered. */
export const withoutItems = (list: InboxList, ids: readonly string[]): InboxList => ({
  ...list,
  items: list.items.filter((i) => !ids.includes(i.id)),
});
