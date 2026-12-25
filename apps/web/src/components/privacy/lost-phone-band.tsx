import type { IncidentPhoneDto } from '@shakti/contracts';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDateTime } from '../../screens/format';
import { personPhonesHref } from '../../screens/staff';

/**
 * Of which lost phone the register was opened (fu-phone-empty), and the companies whose register
 * does not hold it yet, with the way back to the phone.
 */
export async function LostPhoneBand({
  phone,
  companies,
}: {
  phone: IncidentPhoneDto;
  /** By name: those it still waits in. */
  companies: readonly string[];
}) {
  const t = await getTranslations('privacy.incidents.lost');
  const names = companies.join(', ');
  return (
    <WaitBand
      tone="you"
      title={
        phone.emptiedAt === null
          ? t('emptying', { person: phone.person })
          : t('emptied', { person: phone.person, time: formatDateTime(phone.emptiedAt) })
      }
      detail={
        phone.name === null
          ? t('waitsIn', { companies: names })
          : t('namedWaitsIn', { phone: phone.name, companies: names })
      }
      action={
        <Link
          href={personPhonesHref(phone.personId)}
          className="text-accent-text underline underline-offset-4"
        >
          {t('back', { person: phone.person })}
        </Link>
      }
    />
  );
}
