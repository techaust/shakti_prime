import type { Route } from 'next';

// The addresses of Ask. Pure functions; browser code.

const CONVERSATION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Ask's address with a conversation open, or with a new one. */
export const askHref = (conversationId?: string): string =>
  conversationId === undefined ? '/ask' : `/ask?conversation=${conversationId}`;

/** Ask with a question typed in its box, for the person to look at and ask. */
export const askAboutHref = (question: string): Route =>
  `/ask?question=${encodeURIComponent(question)}` as Route;

/** The question an address of Ask brings, no longer than the box takes. */
export function broughtQuestion(
  params: Readonly<Record<string, string | string[] | undefined>>,
  max: number,
): string {
  const { question } = params;
  return typeof question === 'string' ? question.slice(0, max) : '';
}

/** The conversation an address of Ask names, if it names one. */
export function askedConversation(
  params: Readonly<Record<string, string | string[] | undefined>>,
): string | undefined {
  const id = params.conversation;
  return typeof id === 'string' && CONVERSATION_ID.test(id) ? id : undefined;
}
