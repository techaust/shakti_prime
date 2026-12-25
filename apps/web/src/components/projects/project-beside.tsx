import type {
  ProjectViewDto,
  ProjectVisitDto,
  ProjectVisitsDto,
  VisitContactDto,
} from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { CallIcon, DirectionsIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { formatDate, formatPhone } from '../../screens/format';
import { mapHref } from '../../screens/projects';
import { istTime, visitDayHref } from '../../screens/visit-links';
import { useVisitStepName } from '../schedule/use-visit-step-name';

/**
 * Beside the tabs, under the band on a phone (docs/runs/phase7/vs-projects.md, point 10): the
 * next visit, and the customer with Call and Directions.
 */
export function ProjectBeside({
  view,
  visits,
  contact,
  customer,
  schedules,
}: {
  view: ProjectViewDto;
  /** Undefined when they could not be read. */
  visits: ProjectVisitsDto | undefined;
  /** Null for a reader who does not read the customer. */
  contact: VisitContactDto | null;
  /** The customer's page, for whoever reads the company's customers. */
  customer: Route | undefined;
  schedules: boolean;
}) {
  const t = useTranslations('projects');
  const { project } = view;
  const ended = project.state === 'completed' || project.state === 'cancelled';
  const place =
    view.village === null
      ? null
      : view.district === null
        ? view.village
        : t('page.place', { village: view.village, district: view.district });
  const name = view.customerName ?? t('noCustomer');
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {ended && visits?.open.length === 0 ? null : (
        <section
          aria-labelledby="next-visit"
          className="border-border flex min-w-0 flex-col gap-1 rounded-lg border p-4"
        >
          <h2 id="next-visit" className="text-text-muted text-body-dense font-medium">
            {t('beside.visit')}
          </h2>
          {visits === undefined ? (
            <p>{t('beside.visitUnread')}</p>
          ) : (
            <Visits
              visits={visits}
              ended={ended}
              seeOn={
                schedules ? (visit) => visitDayHref(project.entityId, visit.startsAt) : undefined
              }
            />
          )}
        </section>
      )}
      <Section
        title={t('beside.customer')}
        link={
          customer === undefined ? undefined : (
            <Link href={customer}>{t('beside.openCustomer')}</Link>
          )
        }
      >
        <p className="font-semibold break-words">{name}</p>
        {place === null ? null : <p className="text-text-muted break-words">{place}</p>}
        <CustomerActs contact={contact} name={name} point={view.mapPoint} />
      </Section>
    </div>
  );
}

/** The people on the project: its manager, and who works on it. */
export function ProjectPeople({
  view: { project, people },
  change,
}: {
  view: Pick<ProjectViewDto, 'project' | 'people'>;
  /** The page People on the project, for whoever may change them. */
  change: Route | undefined;
}) {
  const t = useTranslations('projects');
  const names = new Map(people.map((person) => [person.id, person.name]));
  return (
    <Section
      title={t('beside.people')}
      link={
        change === undefined ? undefined : (
          <Link href={change} aria-label={t('beside.changePeople')}>
            {t('beside.change')}
          </Link>
        )
      }
    >
      <Facts
        items={[
          {
            id: 'manager',
            label: t('page.owner'),
            value:
              project.ownerId === null
                ? t('page.ownerNone')
                : (names.get(project.ownerId) ?? t('page.ownerNone')),
          },
          {
            id: 'people',
            label: t('beside.onIt'),
            value:
              project.assigneeIds.length === 0
                ? t('page.peopleNone')
                : project.assigneeIds.map((id) => names.get(id) ?? '').join(', '),
          },
        ]}
      />
    </Section>
  );
}

function CustomerActs({
  contact,
  name,
  point,
}: {
  contact: VisitContactDto | null;
  name: string;
  point: ProjectViewDto['mapPoint'];
}) {
  const t = useTranslations('projects.beside');
  const phone = contact?.phone;
  return (
    <>
      {contact === null ? null : phone === null || phone === undefined ? (
        <p className="text-text-muted">{t('noPhone')}</p>
      ) : phone.mayCall ? null : (
        <p className="text-text-muted">{t('noCalls', { phone: formatPhone(phone.e164) })}</p>
      )}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {phone?.mayCall === true ? (
          <Button asChild variant="secondary" size="sm">
            <a href={`tel:${phone.e164}`} aria-label={t('callName', { name })}>
              <CallIcon aria-hidden />
              {t('call')}
            </a>
          </Button>
        ) : null}
        {point === null ? null : <Directions point={point} name={name} size="sm" />}
      </div>
    </>
  );
}

/** Opens a map in a new tab, which is told the site's point and nothing of where it came from. */
export function Directions({
  point,
  name,
  size = 'default',
}: {
  point: { lat: number; lng: number };
  name: string;
  size?: 'sm' | 'default';
}) {
  const t = useTranslations('projects.beside');
  return (
    <Button asChild variant="secondary" size={size}>
      <a
        href={mapHref(point)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={t('directionsTo', { name })}
      >
        <DirectionsIcon aria-hidden />
        {t('directions')}
      </a>
    </Button>
  );
}

function Visits({
  visits,
  ended,
  seeOn,
}: {
  visits: ProjectVisitsDto;
  ended: boolean;
  /** The day of a visit on the schedule, for whoever plans visits. */
  seeOn: ((visit: ProjectVisitDto) => Route) | undefined;
}) {
  const t = useTranslations('projects');
  const stepName = useVisitStepName();
  const told = (visit: ProjectVisitDto, key: 'visitPassed' | 'visitLapsed' | 'visitLast') =>
    t(`page.${key}`, {
      step: stepName(visit),
      day: formatDate(visit.startsAt),
      from: istTime(visit.startsAt),
      to: istTime(visit.endsAt),
      who: visit.who ?? t('page.visitSomeone'),
    });
  const notes: ReactNode[] = [];
  if (ended && visits.open.length > 0) {
    notes.push(t('page.visitEnded', { count: visits.open.length }));
  }
  if (!ended) {
    for (const visit of visits.passed) {
      notes.push(told(visit, visit.state === 'proposed' ? 'visitLapsed' : 'visitPassed'));
    }
    if (visits.open.length === 0 && visits.lastDone !== null) {
      notes.push(told(visits.lastDone, 'visitLast'));
    }
  }
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {visits.open.length === 0 && !ended ? (
        <p className="font-semibold">{t('page.visitNone')}</p>
      ) : null}
      {visits.open.map((visit) => (
        <div key={visit.id} className="flex min-w-0 flex-col items-start gap-1" data-dynamic>
          <p className="font-semibold">
            {t('beside.when', { day: formatDate(visit.startsAt), from: istTime(visit.startsAt) })}
          </p>
          <p className="text-text-muted break-words">
            {visit.who === null || visit.needsSomebody
              ? stepName(visit)
              : t('beside.visitBy', { step: stepName(visit), who: visit.who })}
          </p>
          {visit.needsSomebody ? (
            <p className="text-warning font-medium">{t('beside.needsSomebody')}</p>
          ) : null}
          {visit.state === 'proposed' ? (
            <StatusBadge tone="warning">{t('beside.notConfirmed')}</StatusBadge>
          ) : null}
          {seeOn === undefined ? null : (
            <Button asChild variant="secondary" size="sm" className="mt-1">
              <Link href={seeOn(visit)}>{t('beside.seeSchedule')}</Link>
            </Button>
          )}
        </div>
      ))}
      {notes.map((note, i) => (
        <p key={i} className="text-text-muted break-words" data-dynamic>
          {note}
        </p>
      ))}
    </div>
  );
}
