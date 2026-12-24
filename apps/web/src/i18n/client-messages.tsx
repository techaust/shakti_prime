import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PUBLIC_ERROR_KEYS } from '../auth/public-errors';
import { AddMessages } from './add-messages';
import { CLIENT_SCOPES, type ClientScope } from './client-namespaces';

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

/** The groups named, and of a group named by its parts (`calling.near`) those parts alone. */
export function pickMessages(
  all: AbstractIntlMessages,
  names: readonly string[],
): AbstractIntlMessages {
  const picked: AbstractIntlMessages = {};
  for (const name of names) {
    const [ns = '', part] = name.split('.');
    const group = all[ns];
    if (group === undefined || typeof group === 'string') continue;
    const before = picked[ns];
    if (part === undefined) picked[ns] = group;
    else if (before !== group) {
      picked[ns] = { ...(typeof before === 'object' ? before : {}), [part]: group[part] ?? {} };
    }
  }
  return picked;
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
  const picked = pickMessages(all, namespaces);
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
