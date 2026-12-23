import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import { PUBLIC_ERROR_KEYS } from '../auth/public-errors';
import { AddMessages } from './add-messages';
import { CLIENT_SCOPES, type ClientScope } from './client-namespaces';

/**
 * The message groups of one part of the app, for its client components (WEB-1, `CLIENT_SCOPES`).
 * The root layout's provider starts the set; every other scope adds its own groups to it. The
 * public pages get only the error sentences their forms can show, and each only its own form's
 * words (`FormWords`).
 */
export async function ClientMessages({
  scope,
  authGroups,
  children,
}: {
  scope: ClientScope;
  /** On a public page: the groups of `auth` its form uses, in place of them all. */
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
    const errors = all.errors as Record<string, string>;
    picked.errors = Object.fromEntries(
      PUBLIC_ERROR_KEYS.flatMap((key) => (errors[key] === undefined ? [] : [[key, errors[key]]])),
    );
  }
  if (authGroups !== undefined) {
    const auth = all.auth as AbstractIntlMessages;
    picked.auth = Object.fromEntries(
      Object.entries(auth).filter(([group]) => authGroups.includes(group)),
    );
  }
  return scope === 'root' ? (
    <NextIntlClientProvider messages={picked}>{children}</NextIntlClientProvider>
  ) : (
    <AddMessages messages={picked}>{children}</AddMessages>
  );
}
