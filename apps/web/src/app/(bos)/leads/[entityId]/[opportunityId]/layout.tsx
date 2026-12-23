import type { ReactNode } from 'react';
import { ClientMessages } from '../../../../../i18n/client-messages';

/** The words this page's own parts use, added to the leads pages' (WEB-1, `CLIENT_SCOPES`). */
export default function LeadLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/leads/[entityId]/[opportunityId]">{children}</ClientMessages>;
}
