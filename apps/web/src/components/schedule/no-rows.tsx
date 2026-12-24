import { Button, EmptyState } from '@shakti/ui';
import { PeopleIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { scheduleHref, type ScheduleAddress } from '../../screens/schedule';

/** A board with nobody on it: a company without engineers, or without crews. */
export function NoRows({ address }: { address: ScheduleAddress }) {
  const t = useTranslations('schedule.board');
  if (address.who !== 'crews') {
    return (
      <EmptyState icon={<PeopleIcon />} title={t('noEngineersTitle')} message={t('noEngineers')} />
    );
  }
  return (
    <EmptyState
      icon={<PeopleIcon />}
      title={t('noCrewsTitle')}
      message={t('noCrews')}
      action={
        <Button asChild variant="secondary">
          <Link href={scheduleHref({ ...address, tab: 'crews' })}>{t('seeCrews')}</Link>
        </Button>
      }
    />
  );
}
