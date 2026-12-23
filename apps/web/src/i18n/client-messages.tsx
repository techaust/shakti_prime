import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PUBLIC_ERROR_KEYS } from '../auth/public-errors';
import { AddMessages } from './add-messages';
import { CLIENT_SCOPES, type ClientScope } from './client-namespaces';

/** For a group of names, by its place in the catalogue (`shell.menu`), the names to send. */
export type KeptMessages = Readonly<Record<string, readonly string[]>>;

/** The messages with only the names kept of each group named; the others are as they were. */
export function keepMessages(
  messages: AbstractIntlMessages,
  keep: KeptMessages,
  under = '',
): AbstractIntlMessages {
  const kept: AbstractIntlMessages = Object.fromEntries(
    Object.entries(messages).map(([key, value]) => {
      const place = `${under}${key}`;
      if (typeof value === 'string') return [key, value];
      const names = keep[place];
      if (names === undefined) return [key, keepMessages(value, keep, `${place}.`)];
      return [key, Object.fromEntries(Object.entries(value).filter(([n]) => names.includes(n)))];
    }),
  );
  return kept;
}

/**
 * The message groups of one part of the app, for its client components (WEB-1, `CLIENT_SCOPES`).
 * The root layout's provider starts the set; every other scope adds its own groups to it. The
 * public pages get only the error sentences their forms can show, and `keep` cuts a group of names
 * to the ones this person can meet.
 */
export async function ClientMessages({
  scope,
  keep,
  children,
}: {
  scope: ClientScope;
  keep?: KeptMessages;
  children: ReactNode;
}) {
  const namespaces: readonly string[] = CLIENT_SCOPES[scope];
  if (namespaces.length === 0) return children;
  const all = (await getMessages()) as AbstractIntlMessages;
  const picked: AbstractIntlMessages = Object.fromEntries(
    namespaces.flatMap((ns) => {
      const group = all[ns];
      return group === undefined ? [] : [[ns, group]];
    }),
  );
  if (scope === 'public') {
    const errors = all.errors as Record<string, string>;
    picked.errors = Object.fromEntries(
      PUBLIC_ERROR_KEYS.flatMap((key) => (errors[key] === undefined ? [] : [[key, errors[key]]])),
    );
  }
  const messages = keep === undefined ? picked : keepMessages(picked, keep);
  return scope === 'root' ? (
    <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>
  ) : (
    <AddMessages messages={messages}>{children}</AddMessages>
  );
}
