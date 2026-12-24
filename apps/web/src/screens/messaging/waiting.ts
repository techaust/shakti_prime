// The waiting list of `/messages` between its reads: how often it is read again while the page is
// in view, and what the screen shows after such a read. Browser code: types only from the contracts.
import type {
  ListWaitingThreadsInput,
  WaitingThreadDto,
  WaitingThreadPageDto,
} from '@shakti/contracts';

/** How often the list is read again while the page is in view, as the bell asks for its count. */
export const WAITING_POLL_MS = 15_000;

/** The list's own page, and the most one read answers (`ListWaitingThreadsInput`). */
const PAGE = 25;
const MOST = 50;

/** The rows on screen and where the next page starts. */
export interface WaitingList {
  items: WaitingThreadDto[];
  cursor: string | null;
}

/**
 * Reads the list again from the newest chat, a page at a time, until it covers the rows on screen.
 * `read` answers one page, or nothing when it failed: what was read before that is kept, and
 * nothing at all when the first one failed.
 */
export async function readAgain(
  shown: WaitingList,
  read: (input: ListWaitingThreadsInput) => Promise<WaitingThreadPageDto | undefined>,
): Promise<WaitingThreadPageDto | undefined> {
  const wanted = Math.max(shown.items.length, PAGE);
  let all: WaitingList | undefined;
  let rows = 0;
  do {
    const cursor = all?.cursor ?? undefined;
    const page = await read({
      limit: Math.min(wanted - rows, MOST),
      ...(cursor === undefined ? {} : { cursor }),
    });
    if (page === undefined) break;
    all = withNextPage(all ?? { items: [], cursor: null }, page);
    rows += page.items.length;
  } while (all.cursor !== null && rows < wanted);
  return all === undefined ? undefined : { items: all.items, nextCursor: all.cursor };
}

const isOlder = (a: WaitingThreadDto, b: WaitingThreadDto): boolean => {
  const at = (t: WaitingThreadDto) => Date.parse(t.lastInboundAt ?? '') || 0;
  return at(a) === at(b) ? a.id < b.id : at(a) < at(b);
};

/**
 * The list after it was read again: what the read answers takes the place of the rows it covers, so
 * an answered chat goes and a new one comes in its order, each chat once; rows older than the read
 * reached stay, with the place their next page starts.
 */
export function refreshed(shown: WaitingList, page: WaitingThreadPageDto): WaitingList {
  const last = page.items.at(-1);
  if (page.nextCursor === null || last === undefined) return { items: page.items, cursor: null };
  const read = new Set(page.items.map((t) => t.id));
  const older = shown.items.filter((t) => isOlder(t, last) && !read.has(t.id));
  return older.length === 0
    ? { items: page.items, cursor: page.nextCursor }
    : { items: [...page.items, ...older], cursor: shown.cursor };
}

/** The list without a chat that was answered. */
export function without(shown: WaitingList, threadId: string): WaitingList {
  return { ...shown, items: shown.items.filter((t) => t.id !== threadId) };
}

/** The list with its next page after it; a chat that moved up meanwhile is not shown twice. */
export function withNextPage(shown: WaitingList, page: WaitingThreadPageDto): WaitingList {
  const ids = new Set(shown.items.map((t) => t.id));
  return {
    items: [...shown.items, ...page.items.filter((t) => !ids.has(t.id))],
    cursor: page.nextCursor,
  };
}
