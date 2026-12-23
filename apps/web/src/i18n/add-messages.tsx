'use client';

import {
  NextIntlClientProvider,
  useLocale,
  useMessages,
  type AbstractIntlMessages,
} from 'next-intl';
import { useMemo, type ReactNode } from 'react';

/**
 * The parent's groups and the added ones. A group both hold is the parts of both, since a scope may
 * send one part of a group (`auth.home`) and the one below it another.
 */
export function withMessages(
  parent: AbstractIntlMessages,
  added: AbstractIntlMessages,
): AbstractIntlMessages {
  const merged = { ...parent };
  for (const [name, group] of Object.entries(added)) {
    const before = merged[name];
    merged[name] =
      typeof before === 'object' && typeof group === 'object' ? { ...before, ...group } : group;
  }
  return merged;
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
  const merged = useMemo(() => withMessages(parent, messages), [parent, messages]);
  return (
    <NextIntlClientProvider locale={locale} messages={merged}>
      {children}
    </NextIntlClientProvider>
  );
}
