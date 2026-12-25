import type { Metadata } from 'next';
import { EmptyState } from '@shakti/ui';
import { PeopleIcon } from '@shakti/ui/icons';
import { getTranslations } from 'next-intl/server';
import { listProjectPeople } from '../../../../../../actions/projects';
import { listCrews } from '../../../../../../actions/schedule';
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
  return screenTitle(navRequires('projects-schedule'), t('changeTitle'));
}

/** A crew's name and people, and its archiving under More. */
export default async function CrewPage({
  params,
  searchParams,
}: {
  params: Promise<{ crewId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { entityId, now } = await openSchedule(
    await screenAccess(navRequires('projects-schedule')),
    searchParams,
  );
  const { crewId } = await params;
  const t = await getTranslations('schedule');
  const back = {
    href: scheduleHref({ entityId, tab: 'crews', day: istDay(now) }),
    label: t('tabs.crews'),
  };
  const [crews, people] = await Promise.all([
    listCrews({ entityId }),
    listProjectPeople({ entityId }),
  ]);
  if (!crews.ok || !people.ok) {
    return (
      <Page title={t('crews.changeTitle')} back={back} width="form">
        <ReadFailed failure={firstFailure(crews, people)} />
      </Page>
    );
  }
  const crew = crews.data.crews.find((one) => one.id === crewId);
  if (crew === undefined) {
    return (
      <Page title={t('crews.changeTitle')} back={back} width="form">
        <EmptyState
          icon={<PeopleIcon />}
          title={t('crews.missingTitle')}
          message={t('crews.missing')}
        />
      </Page>
    );
  }
  return (
    <DrawnFor>
      <CrewForm
        entityId={entityId}
        crew={crew}
        people={people.data.people
          .filter((person) => person.standing === 'goes')
          .map(({ id, name }) => ({ id, name }))}
        back={back}
      />
    </DrawnFor>
  );
}
