import type { ReactNode } from 'react';
import { ClientMessages } from '../../../i18n/client-messages';

/** The words My work's own parts use, added to the shell's (WEB-1, `CLIENT_SCOPES`). */
export default function MyWorkLayout({ children }: { children: ReactNode }) {
  return (
    <ClientMessages scope="/my-work" keep={{ finance: ['expenses'] }}>
      {children}
    </ClientMessages>
  );
}
