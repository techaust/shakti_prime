import type { Metadata } from 'next';
import { Button, EmptyState } from '@shakti/ui';
import { VisitScheduleIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProject } from '../../../../../actions/projects';
import {
  checkScheduleVisit,
  projectVisits,
  scheduleCounts,
  scheduleQueue,
  visitContact,
  visitsOfStep,
} from '../../../../../actions/schedule';
import { ReadFailed } from '../../../../../components/projects/read-failed';
import { CustomerBeside } from '../../../../../components/schedule/customer-beside';
import { ProjectFinder } from '../../../../../components/schedule/project-finder';
import { VisitForm } from '../../../../../components/schedule/visit-form';
import { StepWords } from '../../../../../components/schedule/visit-parts';
import { WaitingList } from '../../../../../components/schedule/waiting-list';
import { DrawnFor } from '../../../../../components/shell/drawn-for';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenTitle, screenAccess } from '../../../../../screens/access';
import { customerHref } from '../../../../../screens/customers';
import { formatDate } from '../../../../../screens/format';
import { istDay } from '../../../../../screens/ist';
import { visitName } from '../../../../../screens/open-visit';
import { projectRights } from '../../../../../screens/project-page';
import { projectHref } from '../../../../../screens/projects';
import { firstFailure } from '../../../../../screens/result';
import {
  isId,
  istTime,
  placeOf,
  planAt,
  scheduleHref,
  visitHref,
  visitOf,
} from '../../../../../screens/schedule';
import { openSchedule } from '../../../../../screens/schedule-company';
import { visitAssignees, visitFormReads } from '../../../../../screens/visit-form-reads';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('schedule.form');
  return screenTitle(navRequires('projects-schedule'), t('bookTitle'));
}

/**
 * Book a visit (docs/runs/phase7/vs-visits.md, point 9): for the project the address names, at the
 * time it was dropped on when there is one; else the project is found first, those that wait for a
 * visit under the search.
 */
export default async function BookVisitPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, can, query, entityId, now } = await openSchedule(
    await screenAccess(navRequires('projects-schedule')),
    searchParams,
  );
  const today = istDay(now);
  const place = placeOf(query);
  const schedule = await getTranslations('schedule');
  const t = await getTranslations('schedule.form');
  const back = {
    href: scheduleHref({ entityId, tab: 'day', day: place?.at.slice(0, 10) ?? today }),
    label: schedule('title'),
  };
  const projectId = typeof query.project === 'string' ? query.project : undefined;
  if (projectId === undefined) {
    const [queue, counts] = await Promise.all([scheduleQueue({ entityId }), scheduleCounts()]);
    return (
      <Page title={t('bookTitle')} back={back} width="form">
        <div className="flex min-w-0 flex-col gap-8">
          <ProjectFinder entityId={entityId} place={place} />
          {queue.ok ? (
            <WaitingList
              entityId={entityId}
              items={queue.data.items}
              total={
                (counts.ok
                  ? counts.data.companies.find((one) => one.entityId === entityId)?.waiting
                  : undefined) ?? queue.data.items.length
              }
            />
          ) : (
            <ReadFailed failure={firstFailure(queue)} />
          )}
        </div>
      </Page>
    );
  }
  if (!isId(projectId)) notFound();
  const ref = { entityId, projectId };
  const [view, visits] = await Promise.all([getProject(ref), projectVisits(ref)]);
  if (!view.ok && ['project_missing', 'forbidden'].includes(view.error)) notFound();
  if (!view.ok || !visits.ok) {
    return (
      <Page title={t('bookTitle')} back={back} width="form">
        <ReadFailed failure={firstFailure(view, visits)} />
      </Page>
    );
  }
  const name = await visitName(view.data);
  const { next } = visits.data;
  if (next === null) {
    return (
      <Page title={t('bookTitle')} back={back} width="form">
        <EmptyState
          icon={<VisitScheduleIcon />}
          title={t('nothingTitle')}
          message={t('nothingNext', { name })}
          action={
            <Button asChild variant="secondary">
              <Link href={projectHref(entityId, projectId)}>{schedule('visit.openProject')}</Link>
            </Button>
          }
        />
      </Page>
    );
  }
  const plan = place === undefined ? undefined : planAt(place);
  const step = { milestoneId: next.milestoneId, subsidyStage: next.subsidyStage };
  const [{ people, crews, free }, contact, ofStep, check] = await Promise.all([
    visitFormReads({ ...ref, slotId: null, today }),
    visitContact(ref),
    visitsOfStep({ ...ref, ...step }),
    plan === undefined ? undefined : checkScheduleVisit({ ...ref, slotId: null, ...visitOf(plan) }),
  ]);
  if (!people.ok || !crews.ok || !free.ok || !ofStep.ok) {
    return (
      <Page title={t('bookTitle')} back={back} width="form">
        <ReadFailed failure={firstFailure(people, crews, free, ofStep)} />
      </Page>
    );
  }
  const booked = visits.data.open[0];
  const offered = visitAssignees({
    people: people.data.people,
    crews: crews.data.crews,
    droppedOn: place?.who,
  });
  return (
    <DrawnFor>
      <VisitForm
        // Another project or another time dropped on starts the form afresh.
        key={`${projectId}:${place?.who ?? ''}:${place?.at ?? ''}`}
        target={{
          mode: 'book',
          ...ref,
          ...step,
          visits: ofStep.data.visits.map(({ id, startsAt, engineerId, crewId }) => ({
            id,
            startsAt,
            engineerId,
            crewId,
          })),
        }}
        title={t('bookTitle')}
        description={<StepWords step={next} name={name} />}
        back={back}
        plan={plan === undefined || offered.offers(plan.who) ? plan : { ...plan, who: '' }}
        clashes={check?.ok === true ? check.data.conflicts : []}
        free={free.data.suggestions}
        holidays={free.data.holidays}
        today={today}
        assignees={offered.assignees}
        names={offered.names}
        notice={
          booked === undefined ? undefined : (
            <NoticeBand
              tone="plain"
              title={t('alreadyTitle')}
              detail={t('already', {
                day: formatDate(booked.startsAt),
                time: istTime(booked.startsAt),
                who: booked.who ?? schedule('someone'),
              })}
              action={
                <Button asChild variant="secondary">
                  <Link href={visitHref(entityId, booked.id)}>{t('seeVisit')}</Link>
                </Button>
              }
            />
          )
        }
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
