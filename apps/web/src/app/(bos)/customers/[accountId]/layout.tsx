import type { ReactNode } from 'react';
import { ClientMessages } from '../../../../i18n/client-messages';

/** The words of a customer's page, added to the customers list's (WEB-1, `CLIENT_SCOPES`). */
export default function CustomerLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/customers/[accountId]">{children}</ClientMessages>;
}
