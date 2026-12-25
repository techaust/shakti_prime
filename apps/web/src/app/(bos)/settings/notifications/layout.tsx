import type { ReactNode } from 'react';
import { ClientMessages } from '../../../../i18n/client-messages';

/** The words of the notification settings, which no other page has (WEB-1, `CLIENT_SCOPES`). */
export default function NotificationSettingsLayout({ children }: { children: ReactNode }) {
  return <ClientMessages scope="/settings/notifications">{children}</ClientMessages>;
}
