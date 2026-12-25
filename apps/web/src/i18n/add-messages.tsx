'use client';

import {
  NextIntlClientProvider,
  useLocale,
  useMessages,
  type AbstractIntlMessages,
} from 'next-intl';
import { useMemo, type ReactNode } from 'react';

/**
 * Both sets of messages; a group in both holds the words of both, since a scope may send one part
 * of a group (`auth.changePassword`) and the one below it another.
 */
export function addWords(
  above: AbstractIntlMessages,
  added: AbstractIntlMessages,
): AbstractIntlMessages {
  const all: AbstractIntlMessages = { ...above, ...added };
  for (const [name, words] of Object.entries(added)) {
    const before = above[name];
    if (typeof words === 'object' && typeof before === 'object') {
      all[name] = { ...before, ...words };
    }
  }
  return all;
}

/**
 * Adds message groups to the ones the provider above already sent (WEB-1). A provider of its own
 * replaces its parent's messages, so the parent's are carried over here, in the browser, instead
 * of being sent again; the time zone and the error handling come from the parent as well.
 */
export function AddMessages({
  messages,
  children,
}: {
  messages: AbstractIntlMessages;
  children: ReactNode;
}) {
  const parent = useMessages();
  const locale = useLocale();
  const merged = useMemo(() => addWords(parent, messages), [parent, messages]);
  return (
    <NextIntlClientProvider locale={locale} messages={merged}>
      {children}
    </NextIntlClientProvider>
  );
}
