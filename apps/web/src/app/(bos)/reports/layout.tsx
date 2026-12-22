import type { ReactNode } from 'react';
import { ClientMessages } from '../../../i18n/client-messages';

/** The words the report pages' own parts use, added to the shell's (WEB-1, `CLIENT_SCOPES`). */
export default function ReportsLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/reports">{children}</ClientMessages>;
}
