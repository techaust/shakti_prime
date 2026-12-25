import type { ReactNode } from 'react';
import { ClientMessages } from '../../../../i18n/client-messages';

/** The words of the form for a new lead, added to the leads list's (WEB-1, `CLIENT_SCOPES`). */
export default function LeadNewLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/leads/new">{children}</ClientMessages>;
}
