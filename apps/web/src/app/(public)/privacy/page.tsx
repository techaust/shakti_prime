import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PrivacyNotice } from '../../../components/public/privacy-notice';
import { grievanceContacts } from '../../../privacy/grievance-contacts';

// Rendered on each visit for the grievance contacts, which the server keeps for five minutes
// (`grievanceContacts`), so a visit is not a database transaction.
export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('privacyNotice');
  return { title: { absolute: t('metaTitle') } };
}

/** The privacy notice (DP1, point 6), linked from the foot of every public page; no session is read. */
export default async function PrivacyNoticePage() {
  return (
    <PrivacyNotice
      contacts={await grievanceContacts()}
      inForceOn={WORKSHOP_DEFAULTS.privacy.noticeInForceOn}
    />
  );
}
