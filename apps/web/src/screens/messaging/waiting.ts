// The list of `/messages` between its reads: how often it is read again while the page is in view,
// and what the screen shows after such a read. Browser code: types only from the contracts.
import type { ChatDto, ChatPageDto, ChatView } from '@shakti/contracts';

/** How often the list is read again while the page is in view, as the bell asks for its count. */
export const WAITING_POLL_MS = 15_000;

/** The list's own page, and the most one read answers (`ListChatsInput`). */
const PAGE = 25;
const MOST = 50;

/** The rows on screen and where the next page starts. */
export interface ChatList {
  items: ChatDto[];
  cursor: string | null;
}

/** The read that covers the rows on screen, from the first. */
export function refreshInput(shown: ChatList): { limit: number } {
  return { limit: Math.min(Math.max(shown.items.length, PAGE), MOST) };
}

/**
 * Whether `a` stands after `b` in the view: the chats that wait stand by the longest wait, the
 * others by the latest message. A chat with no message stands by when it began, which is in its id.
 */
function comesAfter(view: ChatView, a: ChatDto, b: ChatDto): boolean {
  // The first 48 bits of a UUIDv7 are the time it was made at.
  const began = (t: ChatDto) => Number.parseInt(t.id.replace('-', '').slice(0, 12), 16);
  const at = (t: ChatDto) => (t.lastInboundAt === null ? began(t) : Date.parse(t.lastInboundAt));
  const later = at(a) === at(b) ? a.id > b.id : at(a) > at(b);
  return view === 'waiting' ? later : !later;
}

/**
 * The list after it was read again: what the read answers takes the place of the rows it covers, so
 * an answered chat goes and a new one comes in its order, each chat once; rows further down than
 * the read reached stay, with the place their next page starts.
 */
export function refreshed(view: ChatView, shown: ChatList, page: ChatPageDto): ChatList {
  const last = page.items.at(-1);
  if (page.nextCursor === null || last === undefined) return { items: page.items, cursor: null };
  const read = new Set(page.items.map((t) => t.id));
  const further = shown.items.filter((t) => !read.has(t.id) && comesAfter(view, t, last));
  return further.length === 0
    ? { items: page.items, cursor: page.nextCursor }
    : { items: [...page.items, ...further], cursor: shown.cursor };
}

/** The list with its next page after it; a chat that moved up meanwhile is not shown twice. */
export function withNextPage(shown: ChatList, page: ChatPageDto): ChatList {
  const ids = new Set(shown.items.map((t) => t.id));
  return {
    items: [...shown.items, ...page.items.filter((t) => !ids.has(t.id))],
    cursor: page.nextCursor,
  };
}
