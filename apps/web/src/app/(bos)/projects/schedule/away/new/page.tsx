import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listProjectPeople } from '../../../../../../actions/projects';
import { ReadFailed } from '../../../../../../components/projects/read-failed';
import { AwayForm } from '../../../../../../components/schedule/away-form';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { screenTitle, screenAccess } from '../../../../../../screens/access';
import { istDay } from '../../../../../../screens/ist';
import { firstFailure } from '../../../../../../screens/result';
import { scheduleHref } from '../../../../../../screens/schedule';
import { openSchedule } from '../../../../../../screens/schedule-company';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('schedule.away');
  return screenTitle(navRequires('projects-schedule'), t('formTitle'));
}

/** Record time away, for a person of the company's projects. */
export default async function RecordAwayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { entityId, now } = await openSchedule(
    await screenAccess(navRequires('projects-schedule')),
    searchParams,
  );
  const today = istDay(now);
  const t = await getTranslations('schedule');
  const back = { href: scheduleHref({ entityId, tab: 'away', day: today }), label: t('tabs.away') };
  const people = await listProjectPeople({ entityId });
  if (!people.ok) {
    return (
      <Page title={t('away.formTitle')} back={back} width="form">
        <ReadFailed failure={firstFailure(people)} />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <AwayForm
        entityId={entityId}
        people={people.data.people
          .filter((person) => person.standing === 'goes')
          .map(({ id, name }) => ({ id, name }))}
        today={today}
        back={back}
      />
    </DrawnFor>
  );
}
