import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { publicErrorKeys } from '../auth/public-errors';
import { AddMessages } from './add-messages';
import { CLIENT_SCOPES, type ClientScope } from './client-namespaces';
import { errorWordsHref } from './error-words-file';
import { ErrorWordsFile } from './error-words-provider';
import { SHORT_ERROR_KEYS } from './short-errors';

/**
 * The message groups of one part of the app, for its client components (WEB-1, `CLIENT_SCOPES`).
 * The root layout's provider starts the set; every other scope adds its own groups to it. No part
 * gets every error sentence: a public page has those its own form can show, with that form's words
 * alone (`FormWords`), and the staff pages a short set with the address of the file that holds the
 * rest, which the browser keeps.
 */
export async function ClientMessages({
  scope,
  authGroups = [],
  children,
}: {
  scope: ClientScope;
  /** On a public page: the groups of `auth` its form uses, sent in place of them all. */
  authGroups?: readonly string[];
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
  if (scope === 'root') {
    return <NextIntlClientProvider messages={picked}>{children}</NextIntlClientProvider>;
  }
  const added = <AddMessages messages={picked}>{children}</AddMessages>;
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
