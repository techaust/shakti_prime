import type { ReactNode } from 'react';
import { ClientMessages } from '../../../i18n/client-messages';

/** The words this section's own parts use, added to the shell's (WEB-1, `CLIENT_SCOPES`). */
export default function FinanceLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/finance">{children}</ClientMessages>;
}
