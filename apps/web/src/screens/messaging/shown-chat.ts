// The messages of one open chat between its reads: what stays on the screen when it is read again.
// Browser code: types only from the contracts.
import type { ThreadViewDto, WhatsAppMessageDto } from '@shakti/contracts';

/** The chat's newest page, and the earlier pages the person opened. */
export interface ShownChat {
  view: ThreadViewDto;
  /** Newest first, as the pages come. */
  earlier: readonly WhatsAppMessageDto[];
  /** Where the next earlier page starts; null when there is none. */
  cursor: string | null;
}

/** What tells one read of a chat from the next: its newest message, or when the customer wrote. */
export const lastOf = (view: ThreadViewDto): string =>
  `${view.messages[0]?.id ?? ''} ${view.thread.lastInboundAt ?? ''}`;

/**
 * Whether one of our people has answered what a draft would answer: the customer's last words,
 * whenever the assistant filed it, or, where the customer has written again since, the words before
 * that reply. An offer sent to many answers nobody, nor does a reply that did not go out.
 */
export function isAnswered(
  { messages }: ThreadViewDto,
  draft?: { createdAt: string } | null,
): boolean {
  const wrote = messages.findIndex((message) => message.direction === 'inbound');
  const replied = messages.findIndex(
    ({ direction, sentBy, isOffer, status }) =>
      direction === 'outbound' &&
      sentBy !== null &&
      !isOffer &&
      status !== 'failed' &&
      status !== 'refused',
  );
  const reply = messages[replied];
  if (reply === undefined) return false;
  if (wrote === -1 || replied < wrote) return true;
  return draft != null && Date.parse(draft.createdAt) < Date.parse(reply.createdAt);
}

/**
 * The chat after its newest page was read again. The earlier pages a person opened stay, with what
 * a new message pushed off the newest page put on top of them; only when more came than one page
 * holds do they go, since what lies between was not read, or when the customer's records were erased
 * meanwhile, and the number with them: their words then leave the screen too.
 */
export function readAgain(shown: ShownChat | undefined, view: ThreadViewDto): ShownChat {
  const fresh = new Set(view.messages.map((message) => message.id));
  if (
    shown === undefined ||
    shown.earlier.length === 0 ||
    (view.thread.number === null && shown.view.thread.number !== null) ||
    !shown.view.messages.some((message) => fresh.has(message.id))
  ) {
    return { view, earlier: [], cursor: view.nextCursor };
  }
  const pushed = shown.view.messages.filter((message) => !fresh.has(message.id));
  return { view, earlier: [...pushed, ...shown.earlier], cursor: shown.cursor };
}

/** The chat with its next earlier page; a message a new one has pushed there is shown once. */
export function withEarlier(
  shown: ShownChat | undefined,
  page: ThreadViewDto,
): ShownChat | undefined {
  if (shown === undefined) return undefined;
  const there = new Set([...shown.view.messages, ...shown.earlier].map((message) => message.id));
  return {
    ...shown,
    earlier: [...shown.earlier, ...page.messages.filter((message) => !there.has(message.id))],
    cursor: page.nextCursor,
  };
}
