import type { ReactNode } from 'react';
import { ClientMessages } from '../../../../i18n/client-messages';

/** The words of the board, added to the leads list's (WEB-1, `CLIENT_SCOPES`). */
export default function LeadBoardLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/leads/board">{children}</ClientMessages>;
}
