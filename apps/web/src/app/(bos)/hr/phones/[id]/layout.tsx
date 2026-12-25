import type { ReactNode } from 'react';
import { ClientMessages } from '../../../../../i18n/client-messages';

/** The words of a person's phones, added to the HR screens' (WEB-1, `CLIENT_SCOPES`). */
export default function PersonPhonesLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/hr/phones/[id]">{children}</ClientMessages>;
}
