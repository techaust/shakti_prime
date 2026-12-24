import { Button, EmptyState } from '@shakti/ui';
import { NotificationsIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notificationSettings } from '../../../../actions/notifications';
import { NotificationSettingsForm } from '../../../../components/notifications/notification-settings';
import { PushToggle } from '../../../../components/notifications/push-toggle';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { PageMessages } from '../../../../i18n/client-messages';
import { vapidConfig } from '../../../../notifications/push';
import { screenAccess, screenTitle } from '../../../../screens/access';
import { reachesFieldApp } from '../../../../screens/notice-kinds';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(undefined, (await getTranslations('notifications.settings'))('title'));
}

/**
 * Settings › Notifications (docs/03-roadmap-appendix/phase1.md §8.1), reached from the person's menu and the
 * notification centre: the kinds of notice this person can be told of with their choices, their
 * quiet hours, and alerts on this device. Everyone who is signed in may open it, so the page needs
 * no permission; a person whose roles bring no notice is told so.
 */
export default async function NotificationSettingsPage() {
  await screenAccess();
  const t = await getTranslations('notifications.settings');
  const settings = await notificationSettings();
  if (!settings.ok) {
    return (
      <Page width="form" title={t('title')}>
        <FailureMessage failure={firstFailure(settings)} />
      </Page>
    );
  }
  const { types } = settings.data;
  if (types.length === 0) {
    return (
      <Page width="form" title={t('title')}>
        <EmptyState
          icon={<NotificationsIcon />}
          title={t('noneTitle')}
          message={t('noneBody')}
          action={
            <Button asChild variant="secondary">
              <Link href="/home">{t('goHome')}</Link>
            </Button>
          }
        />
      </Page>
    );
  }
  return (
    <PageMessages page="/settings/notifications">
      <NotificationSettingsForm saved={settings.data}>
        <Section title={t('deviceHeading')}>
          <PushToggle publicKey={vapidConfig()?.publicKey ?? null} />
          {/* F5: the field app's alerts follow the same choices and quiet hours. */}
          {reachesFieldApp(types.map((row) => row.type)) ? (
            <p className="text-text-muted">{t('fieldApp')}</p>
          ) : null}
        </Section>
      </NotificationSettingsForm>
    </PageMessages>
  );
}
