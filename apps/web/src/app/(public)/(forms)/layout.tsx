import type { ReactNode } from 'react';
import { ClientMessages } from '../../../i18n/client-messages';

/**
 * The public pages with a form: sign-in, passwords and the code. Only these send words to the
 * browser, and only the ones they use (WEB-1); the landing page and the notice are server text.
 */
export default function PublicFormsLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="public">{children}</ClientMessages>;
}
