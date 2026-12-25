import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { publicErrorKeys } from '../auth/public-errors';
import { AddMessages } from './add-messages';
import {
  CLIENT_SCOPES,
  PAGE_WORDS,
  PANEL_FRAME_WORDS,
  type ClientScope,
  type PageWithWords,
} from './client-namespaces';
import { errorWordsHref } from './error-words-file';
import { ErrorWordsFile } from './error-words-provider';
import { SHORT_ERROR_KEYS } from './short-errors';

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

/** What a part of the app sends of the catalogue `all`: the groups of its scope, each cut to its need. */
export function scopeWords(
  all: AbstractIntlMessages,
  scope: ClientScope,
  {
    authGroups = [],
    keep = {},
  }: { authGroups?: readonly string[]; keep?: KeptMessages | undefined } = {},
): AbstractIntlMessages {
  const picked: AbstractIntlMessages = Object.fromEntries(
    CLIENT_SCOPES[scope].flatMap((ns) => {
      const group = all[ns];
      return group === undefined ? [] : [[ns, group]];
    }),
  );
  for (const words of Object.values(PAGE_WORDS)) {
    const group = words.scope === scope ? picked[words.group] : undefined;
    if (group === undefined || typeof group === 'string') continue;
    const parts: readonly string[] = words.parts;
    picked[words.group] = Object.fromEntries(
      Object.entries(group).filter(([part]) => !parts.includes(part)),
    );
  }
  if (scope === 'public') {
    picked.auth = Object.fromEntries(
      Object.entries(all.auth as AbstractIntlMessages).filter(([group]) =>
        authGroups.includes(group),
      ),
    );
  }
  if (picked.errors !== undefined) {
    picked.errors = sentences(
      all,
      scope === 'public' ? publicErrorKeys(authGroups) : SHORT_ERROR_KEYS,
    );
  }
  return keepMessages(picked, scope === 'bos' ? { ...PANEL_FRAME_WORDS, ...keep } : keep);
}

/**
 * The message groups of one part of the app, for its client components (WEB-1, `CLIENT_SCOPES`).
 * The root layout's provider starts the set; every other scope adds its own groups to it. No part
 * gets every error sentence: a public page has those its own form can show, with that form's words
 * alone (`FormWords`), and the staff pages a short set with the address of the file that holds the
 * rest, which the browser keeps. `keep` cuts a group of names to the ones this person can meet.
 */
export async function ClientMessages({
  scope,
  authGroups = [],
  keep,
  children,
}: {
  scope: ClientScope;
  /** On a public page: the groups of `auth` its form uses, sent in place of them all. */
  authGroups?: readonly string[];
  keep?: KeptMessages;
  children: ReactNode;
}) {
  if (CLIENT_SCOPES[scope].length === 0) return children;
  const messages = scopeWords((await getMessages()) as AbstractIntlMessages, scope, {
    authGroups,
    keep,
  });
  if (scope === 'root') {
    return <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>;
  }
  const added = <AddMessages messages={messages}>{children}</AddMessages>;
  return scope === 'bos' ? <ErrorWordsFile href={errorWordsHref()}>{added}</ErrorWordsFile> : added;
}

function sentences(all: AbstractIntlMessages, keys: readonly string[]): AbstractIntlMessages {
  const errors = all.errors as Record<string, string>;
  return Object.fromEntries(
    keys.flatMap((key) => (errors[key] === undefined ? [] : [[key, errors[key]]])),
  );
}

/**
 * The error sentences a page shows as part of what it says (why a file was refused, why a line
 * holds up a count), sent with that page, so they are there with the rest of it. A failure needs
 * none of this: its sentence comes from the file (`use-error-words.ts`).
 */
export async function PageErrorSentences({
  keys,
  children,
}: {
  keys: readonly (string | null)[];
  children: ReactNode;
}) {
  const shown = [...new Set(keys)].filter((key) => key !== null);
  if (shown.length === 0) return children;
  const errors = sentences(await getMessages(), shown);
  return <AddMessages messages={{ errors }}>{children}</AddMessages>;
}

/** The words one page alone shows (`PAGE_WORDS`), added to those of its part of the app. */
export async function PageMessages({
  page,
  children,
}: {
  page: PageWithWords;
  children: ReactNode;
}) {
  const { group, parts } = PAGE_WORDS[page];
  const words = keepMessages((await getMessages()) as AbstractIntlMessages, { [group]: parts });
  return <AddMessages messages={{ [group]: words[group] ?? {} }}>{children}</AddMessages>;
}
