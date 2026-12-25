import type { Metadata } from 'next';
import { EmptyState } from '@shakti/ui';
import { VisitScheduleIcon } from '@shakti/ui/icons';
import { getTranslations } from 'next-intl/server';
import { getProject } from '../../../../../../../actions/projects';
import { checkScheduleVisit, visitContact } from '../../../../../../../actions/schedule';
import { ReadFailed } from '../../../../../../../components/projects/read-failed';
import { CustomerBeside } from '../../../../../../../components/schedule/customer-beside';
import { VisitForm } from '../../../../../../../components/schedule/visit-form';
import { StepWords } from '../../../../../../../components/schedule/visit-parts';
import { DrawnFor } from '../../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../../components/shell/page';
import { customerHref } from '../../../../../../../screens/customers';
import { formatDate } from '../../../../../../../screens/format';
import { istDay } from '../../../../../../../screens/ist';
import {
  openVisit,
  visitName,
  visitTitle,
  type VisitParams,
} from '../../../../../../../screens/open-visit';
import { projectRights } from '../../../../../../../screens/project-page';
import { firstFailure } from '../../../../../../../screens/result';
import {
  istTime,
  lengthMinutes,
  placeOf,
  placeOfMove,
  planAt,
  plannedAsRead,
  visitActs,
  visitHref,
  visitOf,
  whoOf,
} from '../../../../../../../screens/schedule';
import { visitAssignees, visitFormReads } from '../../../../../../../screens/visit-form-reads';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<VisitParams>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations('schedule.form');
  return visitTitle(params, () => t('moveTitle'));
}

/**
 * Move a visit (docs/runs/phase7/vs-visits.md, point 6): to a free time or to any other, or to the
 * place on the board it was dropped on, whose clash is then named and asks for the reason.
 */
export default async function MoveVisitPage({ params, searchParams }: Props) {
  const { read, ref, now, principal, can } = await openVisit(params);
  const place = placeOf(await searchParams);
  const t = await getTranslations('schedule.form');
  const { entityId, slotId } = ref;
  if (!read.ok) {
    return (
      <Page
        title={t('moveTitle')}
        back={{ href: '/projects/schedule', label: (await getTranslations('schedule'))('title') }}
        width="form"
      >
        <ReadFailed failure={firstFailure(read)} />
      </Page>
    );
  }
  const { visit, who, projectState } = read.data;
  const name = await visitName(visit);
  const back = { href: visitHref(entityId, slotId), label: name };
  if (!visitActs(visit, projectState, now).move) {
    return (
      <Page title={t('moveTitle')} back={back} width="form">
        <EmptyState icon={<VisitScheduleIcon />} title={t('closedTitle')} message={t('closed')} />
      </Page>
    );
  }
  const project = { entityId, projectId: visit.projectId };
  const length = lengthMinutes(visit.startsAt, visit.endsAt);
  const plan = planAt(place ?? placeOfMove(visit), length);
  const today = istDay(now);
  const [{ people, crews, free }, view, contact, check] = await Promise.all([
    visitFormReads({ ...project, slotId, today, durationMin: length }),
    getProject(project),
    visitContact(project),
    place === undefined ? undefined : checkScheduleVisit({ ...project, slotId, ...visitOf(plan) }),
  ]);
  if (!people.ok || !crews.ok || !free.ok || !view.ok) {
    return (
      <Page title={t('moveTitle')} back={back} width="form">
        <ReadFailed failure={firstFailure(people, crews, free, view)} />
      </Page>
    );
  }
  const own = whoOf(visit.engineerId, visit.crewId);
  const offered = visitAssignees({
    people: people.data.people,
    crews: crews.data.crews,
    own: { who: own, name: who },
    droppedOn: place?.who,
  });
  return (
    <DrawnFor>
      <VisitForm
        key={`${place?.who ?? ''}:${place?.at ?? ''}`}
        target={{ mode: 'move', ...project, slotId, visit: plannedAsRead(visit) }}
        title={t('moveTitle')}
        description={
          <StepWords
            step={visit}
            name={name}
            now={{
              day: formatDate(visit.startsAt),
              from: istTime(visit.startsAt),
              to: istTime(visit.endsAt),
              who,
            }}
          />
        }
        back={back}
        plan={offered.offers(plan.who) ? plan : { ...plan, who: '' }}
        clashes={check?.ok === true ? check.data.conflicts : []}
        free={free.data.suggestions}
        holidays={free.data.holidays}
        today={today}
        assignees={offered.assignees}
        names={offered.names}
        beside={
          <CustomerBeside
            view={view.data}
            contact={contact.ok ? contact.data : undefined}
            customer={
              projectRights(principal.id, can, view.data.project).readsCustomers
                ? customerHref(view.data.project.accountId, entityId)
                : undefined
            }
          />
        }
      />
    </DrawnFor>
  );
}
