import type { ReactNode } from 'react';
import { ClientMessages } from '../../../i18n/client-messages';

/** Every folder of the BOS names its scope (WEB-1); the one page here only leads on, with no words. */
export default function ExpensesLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/expenses">{children}</ClientMessages>;
}
