import type { ReactNode } from 'react';
import { ClientMessages } from '../../../i18n/client-messages';

/** The words My expenses' own parts use, added to the shell's (WEB-1, `CLIENT_SCOPES`). */
export default function ExpensesLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/expenses">{children}</ClientMessages>;
}
