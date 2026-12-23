import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PUBLIC_ERROR_KEYS } from '../auth/public-errors';
import { AddMessages } from './add-messages';
import {
  CLIENT_SCOPES,
  PAGE_WORDS,
  type ClientScope,
  type PageWithWords,
} from './client-namespaces';

/** For a group of names, by its place in the catalogue (`shell.menu`), the names to send. */
export type KeptMessages = Readonly<Record<string, readonly string[]>>;

/**
 * The messages with only the names kept of each group named. Everything else is passed on as it is,
 * since the build has compiled a sentence with a value in it into a list (`next.config.ts`).
 */
export function keepMessages(
  messages: AbstractIntlMessages,
  keep: KeptMessages,
): AbstractIntlMessages {
  const kept: AbstractIntlMessages = { ...messages };
  for (const [place, names] of Object.entries(keep)) {
    const [key = '', ...below] = place.split('.');
    const group = kept[key];
    if (group === undefined || typeof group === 'string') continue;
    kept[key] =
      below.length > 0
        ? keepMessages(group, { [below.join('.')]: names })
        : Object.fromEntries(Object.entries(group).filter(([name]) => names.includes(name)));
  }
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
  for (const words of Object.values(PAGE_WORDS)) {
    const group = words.scope === scope ? picked[words.group] : undefined;
    if (group === undefined || typeof group === 'string') continue;
    picked[words.group] = Object.fromEntries(
      Object.entries(group).filter(([part]) => part !== words.part),
    );
  }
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

/** The words one page alone shows (`PAGE_WORDS`), added to those of its part of the app. */
export async function PageMessages({
  page,
  children,
}: {
  page: PageWithWords;
  children: ReactNode;
}) {
  const { group, part } = PAGE_WORDS[page];
  const words = ((await getMessages()) as AbstractIntlMessages)[group];
  const own = typeof words === 'object' ? words[part] : undefined;
  if (own === undefined) return children;
  return <AddMessages messages={{ [group]: { [part]: own } }}>{children}</AddMessages>;
}
