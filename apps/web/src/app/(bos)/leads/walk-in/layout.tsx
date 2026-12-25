import type { ReactNode } from 'react';
import { ClientMessages } from '../../../../i18n/client-messages';

/** The words of the counter's form, added to the leads list's (WEB-1, `CLIENT_SCOPES`). */
export default function LeadWalkInLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/leads/walk-in">{children}</ClientMessages>;
}
