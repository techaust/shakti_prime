import type { ReactNode } from 'react';
import type en from '../../../messages/en.json';
import { ClientMessages } from '../../i18n/client-messages';

/** A form's group of words under `auth` in the catalogue. */
export type FormGroup = keyof (typeof en)['auth'];

/**
 * The words the browser needs for the form of one public page (WEB-1): that form's own, the
 * errors a public form can show and the boxes' messages. Each page names its groups, so a first
 * visit to sign in, on a phone, does not carry the words of the set-up as well.
 * `client-namespaces.test.ts` checks each page's list against what its form uses.
 */
export function FormWords({
  groups,
  children,
}: {
  groups: readonly FormGroup[];
  children: ReactNode;
}) {
  return (
    <ClientMessages scope="public" authGroups={groups}>
      {children}
    </ClientMessages>
  );
}
