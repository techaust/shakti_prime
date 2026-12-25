import { Button, StatusBadge } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { getProject } from '../../../../../../actions/projects';
import { visitContact } from '../../../../../../actions/schedule';
import { ReadFailed } from '../../../../../../components/projects/read-failed';
import { CustomerBeside } from '../../../../../../components/schedule/customer-beside';
import { DayList } from '../../../../../../components/schedule/day-list';
import {
  RecordDone,
  VisitMore,
  type ActedVisit,
} from '../../../../../../components/schedule/visit-acts';
import {
  ConfirmButton,
  VisitAbout,
  VisitBand,
  VisitFacts,
} from '../../../../../../components/schedule/visit-parts';
import { Page } from '../../../../../../components/shell/page';
import { companyNames } from '../../../../../../screens/access';
import { customerHref } from '../../../../../../screens/customers';
import {
  openVisit,
  visitName,
  visitTitle,
  type VisitParams,
} from '../../../../../../screens/open-visit';
import { projectRights } from '../../../../../../screens/project-page';
import { firstFailure } from '../../../../../../screens/result';
import {
  isClash,
  moveVisitHref,
  SLOT_STATE_TONE,
  visitActs,
  visitDayHref,
} from '../../../../../../screens/schedule';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<VisitParams>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations('schedule.visit');
  return visitTitle(params, (name) => t('tab', { name }));
}

/**
 * One visit (docs/runs/phase7/vs-visits.md, point 8): what stands in its way, its facts, the day
 * around it of whoever goes, and the customer with Call and Directions.
 */
export default async function VisitPage({ params }: Props) {
  const { read, ref, now, principal, access, can } = await openVisit(params);
  const t = await getTranslations('schedule');
  if (!read.ok) {
    return (
      <Page title={t('title')} back={{ href: '/projects/schedule', label: t('title') }}>
        <ReadFailed failure={firstFailure(read)} />
      </Page>
    );
  }
  const { visit, who, people, projectState } = read.data;
  const { entityId } = ref;
  const project = { entityId, projectId: visit.projectId };
  const [view, contact, name] = await Promise.all([
    getProject(project),
    visitContact(project),
    visitName(visit),
  ]);
  const acts = visitActs(visit, projectState, now);
  const clashing = acts.move && visit.conflicts.some(isClash);
  const acted: ActedVisit = {
    entityId,
    who,
    visit: {
      id: visit.id,
      projectId: visit.projectId,
      state: visit.state,
      customerName: visit.customerName,
      village: visit.village,
      startsAt: visit.startsAt,
      endsAt: visit.endsAt,
      engineerId: visit.engineerId,
      crewId: visit.crewId,
    },
  };
  const move = (variant: 'primary' | 'secondary') => (
    <Button asChild variant={variant}>
      <Link href={moveVisitHref(entityId, visit.id)}>{t('visit.moveVisit')}</Link>
    </Button>
  );
  // A clash's way out stands in the band, which then holds the page's main action.
  const main = acts.done ? (
    <RecordDone {...acted} variant={clashing ? 'secondary' : 'primary'} />
  ) : acts.confirm ? (
    <ConfirmButton
      {...acted}
      read={read.data}
      clashing={clashing}
      variant={clashing ? 'secondary' : 'primary'}
    />
  ) : undefined;
  const moves = acts.move && !clashing;
  const phone = contact.ok ? contact.data?.phone : undefined;
  return (
    <Page
      title={name}
      badge={
        <StatusBadge tone={SLOT_STATE_TONE[visit.state]}>{t(`states.${visit.state}`)}</StatusBadge>
      }
      description={
        <VisitAbout
          visit={visit}
          company={principal.entityIds.length > 1 ? companyNames(access)[entityId] : undefined}
        />
      }
      back={{ href: visitDayHref(entityId, visit.startsAt), label: t('title') }}
      primary={main ?? (moves ? move(read.data.passed ? 'primary' : 'secondary') : undefined)}
      secondary={main !== undefined && moves ? move('secondary') : undefined}
      more={
        acts.cancel ? (
          <VisitMore
            {...acted}
            move={clashing}
            cancel
            notToCall={phone?.mayCall === false ? phone.e164 : undefined}
          />
        ) : undefined
      }
      width="detail"
    >
      <div className="flex min-w-0 flex-col gap-7">
        <VisitBand read={read.data} acted={acted} clashing={clashing} now={now} />
        <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-8 lg:col-span-2">
            <VisitFacts read={read.data} entityId={entityId} />
            <Section
              title={people.length > 1 ? t('visit.dayCrew') : t('visit.dayOf', { who })}
              link={<Link href={visitDayHref(entityId, visit.startsAt)}>{t('visit.seeDay')}</Link>}
            >
              <DayList entityId={entityId} read={read.data} />
            </Section>
          </div>
          <aside aria-label={t('visit.customer')} className="min-w-0">
            {view.ok ? (
              <CustomerBeside
                view={view.data}
                contact={contact.ok ? contact.data : undefined}
                customer={
                  projectRights(principal.id, can, view.data.project).readsCustomers
                    ? customerHref(view.data.project.accountId, entityId)
                    : undefined
                }
              />
            ) : (
              <ReadFailed failure={firstFailure(view)} />
            )}
          </aside>
        </div>
      </div>
    </Page>
  );
}
