import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { listProjectPeople } from '../../../../../../actions/projects';
import { ReadFailed } from '../../../../../../components/projects/read-failed';
import { CrewForm } from '../../../../../../components/schedule/crew-form';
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
  const t = await getTranslations('schedule.crews');
  return screenTitle(navRequires('projects-schedule'), t('addTitle'));
}

/** A new crew of the company. */
export default async function NewCrewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { entityId, now } = await openSchedule(
    await screenAccess(navRequires('projects-schedule')),
    searchParams,
  );
  const t = await getTranslations('schedule');
  const back = {
    href: scheduleHref({ entityId, tab: 'crews', day: istDay(now) }),
    label: t('tabs.crews'),
  };
  const people = await listProjectPeople({ entityId });
  if (!people.ok) {
    return (
      <Page title={t('crews.addTitle')} back={back} width="form">
        <ReadFailed failure={firstFailure(people)} />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <CrewForm
        entityId={entityId}
        crew={undefined}
        people={people.data.people
          .filter((person) => person.standing === 'goes')
          .map(({ id, name }) => ({ id, name }))}
        back={back}
      />
    </DrawnFor>
  );
}
