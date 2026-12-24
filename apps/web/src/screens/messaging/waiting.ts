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

/**
 * Reads the list again from its first chat, a page at a time, until it covers the rows on screen.
 * `read` answers one page, or nothing when it failed: what was read before that is kept, and
 * nothing at all when the first one failed.
 */
export async function readAgain(
  shown: ChatList,
  read: (input: { limit: number; cursor?: string }) => Promise<ChatPageDto | undefined>,
): Promise<Pick<ChatPageDto, 'items' | 'nextCursor'> | undefined> {
  const wanted = Math.max(shown.items.length, PAGE);
  let all: ChatList | undefined;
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
export function refreshed(
  view: ChatView,
  shown: ChatList,
  page: Pick<ChatPageDto, 'items' | 'nextCursor'>,
): ChatList {
  const last = page.items.at(-1);
  if (page.nextCursor === null || last === undefined) return { items: page.items, cursor: null };
  const read = new Set(page.items.map((t) => t.id));
  const further = shown.items.filter((t) => !read.has(t.id) && comesAfter(view, t, last));
  return further.length === 0
    ? { items: page.items, cursor: page.nextCursor }
    : { items: [...page.items, ...further], cursor: shown.cursor };
}

/** The list without a chat that was answered. */
export function without(shown: ChatList, threadId: string): ChatList {
  return { ...shown, items: shown.items.filter((chat) => chat.id !== threadId) };
}

/** The list with its next page after it; a chat that moved up meanwhile is not shown twice. */
export function withNextPage(shown: ChatList, page: ChatPageDto): ChatList {
  const ids = new Set(shown.items.map((t) => t.id));
  return {
    items: [...shown.items, ...page.items.filter((t) => !ids.has(t.id))],
    cursor: page.nextCursor,
  };
}
