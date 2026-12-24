import type {
  ProjectBoardRowDto,
  ProjectPapersDto,
  ProjectVisitsDto,
  SubsidyViewDto,
} from '@shakti/contracts';
import { UPLOAD_LIMITS } from '@shakti/domain';
import { Button, StatusBadge } from '@shakti/ui';
import { VisitScheduleIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { ListSkeleton } from '@shakti/ui/skeletons';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import {
  getHandoverSignature,
  getPhotoCaptures,
  getProjectSurvey,
} from '../../../../../actions/field-jobs';
import { loadProjectPapers, loadProjectWait } from '../../../../../actions/project-board';
import { getProjectHandover } from '../../../../../actions/project-handover';
import { getProjectCosts, getProjectQc, listContractors } from '../../../../../actions/project-qc';
import type { ActionResult } from '../../../../../actions/result';
import { projectVisits, visitContact } from '../../../../../actions/schedule';
import { getSubsidyFlow } from '../../../../../actions/subsidy';
import { bandHoldsMove, ProjectBand } from '../../../../../components/projects/project-band';
import {
  Directions,
  ProjectBeside,
  ProjectPeople,
} from '../../../../../components/projects/project-beside';
import { ProjectLine } from '../../../../../components/projects/project-line';
import { ProjectMore } from '../../../../../components/projects/project-more';
import { ReadFailed } from '../../../../../components/projects/read-failed';
import { ChecksTab } from '../../../../../components/projects/checks-tab';
import { CostsTab } from '../../../../../components/projects/costs-tab';
import { HandoverTab } from '../../../../../components/projects/handover-tab';
import { PapersTab } from '../../../../../components/projects/papers-tab';
import { StepsTab } from '../../../../../components/projects/steps-tab';
import { SurveyTab } from '../../../../../components/projects/survey-tab';
import { JobCostsTabSummary } from '../../../../../components/finance/job-costs-tab-summary';
import { Page } from '../../../../../components/shell/page';
import { companyNames } from '../../../../../screens/access';
import { PROJECT_ORDER_CANCELLED_REASON } from '../../../../../screens/contract-values';
import { customerHref } from '../../../../../screens/customers';
import { PAPER_GIVERS } from '../../../../../screens/document-values';
import { formatCount, formatDate } from '../../../../../screens/format';
import { openProject, projectTitle, type ProjectParams } from '../../../../../screens/open-project';
import { orderHref } from '../../../../../screens/orders';
import { projectsHref, type ProjectView } from '../../../../../screens/project-list';
import {
  projectMove,
  type ProjectMove,
  type ProjectRights,
} from '../../../../../screens/project-page';
import {
  PROJECT_STATE_TONE,
  projectFormHref,
  projectHref,
  projectTab,
  visibleProjectTabs,
  type ProjectTab,
} from '../../../../../screens/projects';
import { firstFailure } from '../../../../../screens/result';
import { bookVisitHref } from '../../../../../screens/visit-links';

export const dynamic = 'force-dynamic';

type Query = Record<string, string | string[] | undefined>;

export function generateMetadata({
  params,
}: {
  params: Promise<ProjectParams>;
}): Promise<Metadata> {
  return projectTitle(params);
}

const valueOf = <T,>(result: ActionResult<T> | undefined): T | undefined =>
  result?.ok === true ? result.data : undefined;

/**
 * One project (docs/runs/phase7/vs-projects.md, points 7 to 12; docs/03-roadmap-appendix/phase4.md
 * §6.1): who it is for, the one thing it waits for with its button, every step in one line, and
 * its tabs, with the next visit, the customer and the people beside them. A project the caller may
 * not read, or an address that names none, shows the not-found page.
 */
export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<ProjectParams>;
  searchParams: Promise<Query>;
}) {
  const opened = await openProject(params, searchParams);
  const { ids, from, query, principal } = opened;
  const t = await getTranslations('projects');
  const back = { href: projectsHref(from ?? 'going'), label: t('title') };
  if (from === undefined) back.href = '/projects';
  if (!opened.project.ok) {
    return (
      <Page title={t('title')} back={back} width="detail">
        <ReadFailed failure={firstFailure(opened.project)} />
      </Page>
    );
  }
  const { view, name, rights } = opened.project.data;
  const { project } = view;
  const rooftop = project.flow === 'surya_ghar';
  // The costs' address answers not found to a person without them (PRD PRJ-05).
  const asked = projectTab(query.tab);
  if (asked === 'costs' && !rights.readsCosts) notFound();
  const tabs = visibleProjectTabs(project.flow, rights.readsCosts);
  const tab: ProjectTab = asked !== undefined && tabs.includes(asked) ? asked : 'steps';

  const [wait, visits, papers, subsidy, survey, contact] = await Promise.all([
    loadProjectWait(ids),
    projectVisits(ids),
    loadProjectPapers(ids),
    rooftop ? getSubsidyFlow(ids) : undefined,
    rooftop ? getProjectSurvey(ids) : undefined,
    rights.schedules ? visitContact(ids) : undefined,
  ]);
  const row = valueOf(wait);
  const subsidyView = valueOf(subsidy);
  const move = projectMove(project, rooftop ? subsidyView?.flow : null, rights);
  const inBand = bandHoldsMove(row);
  const open = project.state === 'active' || project.state === 'on_hold';
  const shown: Shown = {
    ids,
    from,
    view,
    name,
    rights,
    me: principal.id,
    row,
    visits: valueOf(visits),
    papers: valueOf(papers),
    papersRead: papers,
    subsidy: subsidyView,
    move: inBand ? undefined : move,
  };
  const order = view.soNo === null ? undefined : orderHref(ids.entityId, project.salesOrderId);
  const people =
    rights.manages && open ? projectFormHref(ids.entityId, project.id, 'people', from) : undefined;
  const company = companyNames(opened.access)[ids.entityId] ?? '';
  const flow = subsidyView?.flow;

  return (
    <Page
      width="detail"
      back={back}
      title={name}
      badge={
        <StatusBadge tone={PROJECT_STATE_TONE[project.state]}>
          {t(`states.${project.state}`)}
        </StatusBadge>
      }
      description={
        <span className="[overflow-wrap:anywhere]">
          {[
            t(`segments.${project.segment}`),
            project.scheme === 'none' ? undefined : t(`schemes.${project.scheme}`),
            t('page.projectNo', { projectNo: project.projectNo }),
            view.soNo === null ? undefined : t('page.orderNo', { soNo: view.soNo }),
            company,
          ]
            .filter((words) => words !== undefined && words !== '')
            .join(', ')}
        </span>
      }
      secondary={<SecondaryAct {...shown} order={order} />}
      more={
        rights.manages && (open || order !== undefined) ? (
          <ProjectMore
            project={{ entityId: ids.entityId, id: project.id, name }}
            offers={{
              people,
              order,
              // A rooftop's subsidy steps have no hold.
              hold: project.flow === 'standard' && project.state === 'active',
              finish: move?.kind === 'finish' && !inBand,
              cancel: !open
                ? undefined
                : project.flow === 'standard'
                  ? 'project'
                  : flow && flow.stage !== 'completed' && flow.stage !== 'cancelled'
                    ? 'subsidy'
                    : undefined,
            }}
          />
        ) : undefined
      }
    >
      {!wait.ok ? (
        <ReadFailed failure={firstFailure(wait)} />
      ) : row ? (
        <ProjectBand row={row} name={name} move={move} tab={tab} from={from} />
      ) : (
        <EndedBand {...shown} />
      )}
      <ProjectLine
        project={project}
        flow={flow}
        surveyedAt={valueOf(survey)?.survey?.submittedAt ?? null}
      />
      {/* On a phone the visit and the customer come before the tabs and the people after them. */}
      <div className="grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_17rem] lg:grid-rows-[auto_1fr]">
        <aside aria-label={t('beside.label')} className="min-w-0 lg:col-start-2">
          <ProjectBeside
            view={view}
            visits={shown.visits}
            contact={valueOf(contact) ?? null}
            customer={
              rights.readsCustomers ? customerHref(project.accountId, ids.entityId) : undefined
            }
            schedules={rights.schedules}
          />
        </aside>
        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1 lg:[grid-row:1/span_2]">
          <ProjectTabs tabs={tabs} tab={tab} {...shown} />
          <Suspense key={tab} fallback={<ListSkeleton label={t('page.loading')} rows={4} />}>
            <TabBody tab={tab} {...shown} survey={survey} subsidyFailed={subsidy} />
          </Suspense>
        </div>
        <div className="min-w-0 lg:col-start-2">
          <ProjectPeople view={view} change={people} />
        </div>
      </div>
    </Page>
  );
}

/** What every part of the page is drawn from. */
interface Shown {
  ids: { entityId: number; projectId: string };
  from: ProjectView | undefined;
  view: Parameters<typeof ProjectBeside>[0]['view'];
  name: string;
  rights: ProjectRights;
  me: string;
  row: ProjectBoardRowDto | null | undefined;
  visits: ProjectVisitsDto | undefined;
  papers: ProjectPapersDto | undefined;
  /** The same read as it came, for the tab to say why it is not here. */
  papersRead: ActionResult<ProjectPapersDto>;
  subsidy: SubsidyViewDto | undefined;
  /** The step's own move, where the band does not hold it. */
  move: ProjectMove | undefined;
}

/** The header's one other button: what this person most often does with a project. */
async function SecondaryAct({
  view,
  name,
  rights,
  row,
  visits,
  order,
}: Shown & { order: ReturnType<typeof orderHref> | undefined }): Promise<ReactNode> {
  const t = await getTranslations('projects');
  const { project } = view;
  if (rights.schedules) {
    // The band holds it while the step waits for a visit; an ended project is not visited.
    if (!visits?.next || row?.waiting.action === 'book_visit') return null;
    return (
      <Button asChild variant="secondary">
        <Link href={bookVisitHref(project.entityId, project.id)}>
          <VisitScheduleIcon aria-hidden />
          {t('waiting.button.book_visit')}
        </Link>
      </Button>
    );
  }
  if (rights.writes) {
    return view.mapPoint === null ? null : <Directions point={view.mapPoint} name={name} />;
  }
  if (rights.writesToCustomer && !rights.readsCustomers) {
    return (
      <Button asChild variant="secondary">
        <Link href={`${customerHref(project.accountId, project.entityId)}#whatsapp-chats`}>
          {t('page.messageCustomer')}
        </Link>
      </Button>
    );
  }
  return order === undefined || rights.manages ? null : (
    <Button asChild variant="secondary">
      <Link href={order}>{t('page.openOrder')}</Link>
    </Button>
  );
}

/** A project that has ended waits for nothing: how it ended, and when. */
async function EndedBand({ view: { project } }: Shown) {
  const t = await getTranslations('projects.ended');
  const page = await getTranslations('projects.page');
  if (project.state !== 'completed' && project.state !== 'cancelled') return null;
  const reason =
    project.cancelReason === null
      ? undefined
      : project.cancelReason === PROJECT_ORDER_CANCELLED_REASON
        ? page('cancelledWithOrder')
        : page('cancelReason', { reason: project.cancelReason });
  return (
    <NoticeBand
      tone={project.state === 'completed' ? 'done' : 'plain'}
      title={t(project.state)}
      detail={
        <span data-dynamic>
          {[t('on', { date: formatDate(project.stateChangedAt) }), reason]
            .filter((words) => words !== undefined)
            .join(' ')}
        </span>
      }
    />
  );
}

/** The tabs, each with how many things in it a person is to see to. */
async function ProjectTabs({
  tabs,
  tab,
  ids,
  from,
  papers,
  row,
  rights,
}: Shown & { tabs: readonly ProjectTab[]; tab: ProjectTab }) {
  const t = await getTranslations('projects.tabs');
  // Marked for whoever can do something there; for everybody else it is a plain count.
  const mine: Partial<Record<ProjectTab, boolean>> = {
    papers:
      papers !== undefined &&
      (papers.mayFile ||
        (rights.writes &&
          papers.neededNow.some((need) => PAPER_GIVERS[need.requirementKey] === 'customer'))),
    checks: row?.waiting.action !== null,
  };
  const waits: Partial<Record<ProjectTab, number>> = {
    papers: papers === undefined ? 0 : papers.neededNow.length + papers.toFile,
    checks: row?.waiting.kind === 'check_to_sign' || row?.waiting.kind === 'check_returned' ? 1 : 0,
  };
  return (
    <PageTabs label={t('label')}>
      {tabs.map((key) => {
        const count = waits[key] ?? 0;
        return (
          <PageTab
            key={key}
            current={key === tab}
            {...(count === 0
              ? {}
              : {
                  count: formatCount(count),
                  ...(mine[key] === true
                    ? { urgentText: t(key === 'checks' ? 'checksWait' : 'papersWait', { count }) }
                    : {}),
                })}
            asChild
          >
            {/* On a phone the tabs stand under the visit: the page stays where it was pressed. */}
            <Link
              href={projectHref(ids.entityId, ids.projectId, { tab: key, from })}
              scroll={false}
            >
              {t(key)}
            </Link>
          </PageTab>
        );
      })}
    </PageTabs>
  );
}

type BodyProps = Shown & {
  tab: ProjectTab;
  survey: Awaited<ReturnType<typeof getProjectSurvey>> | undefined;
  subsidyFailed: Awaited<ReturnType<typeof getSubsidyFlow>> | undefined;
};

/** The open tab's content, read as the tab opens. */
async function TabBody({ tab, survey, subsidyFailed, ...shown }: BodyProps) {
  const { ids, view, rights, name } = shown;
  const { project } = view;
  switch (tab) {
    case 'steps': {
      if (subsidyFailed?.ok === false) return <ReadFailed failure={firstFailure(subsidyFailed)} />;
      const key = project.milestones.find((m) => m.state === 'open')?.key;
      const qc =
        project.flow === 'standard' && project.state === 'active' && key !== undefined
          ? await getProjectQc(ids)
          : undefined;
      return (
        <StepsTab
          {...shown}
          survey={valueOf(survey)}
          check={valueOf(qc)?.steps.find((step) => step.key === key)}
        />
      );
    }
    case 'survey': {
      const read = survey ?? (await getProjectSurvey(ids));
      return read.ok ? <SurveyTab view={read.data} /> : <ReadFailed failure={firstFailure(read)} />;
    }
    case 'papers':
      return <Papers {...shown} />;
    case 'checks':
      return <Checks {...shown} />;
    case 'costs':
      return <Costs {...shown} />;
    case 'handover': {
      const [handover, signature] = await Promise.all([
        getProjectHandover(ids),
        getHandoverSignature(ids),
      ]);
      return handover.ok ? (
        <HandoverTab
          key={handover.data.handover?.id ?? 'before'}
          initial={handover.data}
          signature={valueOf(signature)}
          name={name}
          canOpenKit={rights.readsAnyCustomer}
          manages={rights.manages}
        />
      ) : (
        <ReadFailed failure={firstFailure(handover)} />
      );
    }
  }
}

/** A file's limits, from the one table the upload itself is checked by. */
function limitOf(purpose: 'customer_document' | 'qc_photo') {
  const found = UPLOAD_LIMITS[purpose];
  if (found === undefined) throw new Error(`no upload limits for ${purpose}`);
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}

function Papers({ view, rights, papersRead }: Shown) {
  if (!papersRead.ok) return <ReadFailed failure={firstFailure(papersRead)} />;
  const { project } = view;
  return (
    <PapersTab
      papers={papersRead.data}
      customer={view.customerName}
      flow={project.flow}
      steps={project.milestones.map(({ key, title, position }) => ({ key, title, position }))}
      canAsk={rights.writes && (project.state === 'active' || project.state === 'on_hold')}
      writes={rights.writes}
      limit={limitOf('customer_document')}
    />
  );
}

async function Checks({ ids, view, rights, me, papers }: Shown) {
  const qc = await getProjectQc(ids);
  if (!qc.ok) return <ReadFailed failure={firstFailure(qc)} />;
  const photoIds = qc.data.steps.flatMap((step) =>
    step.inspections.flatMap((inspection) =>
      inspection.answers.flatMap((answer) => (Array.isArray(answer.value) ? answer.value : [])),
    ),
  );
  const captures =
    photoIds.length === 0
      ? undefined
      : valueOf(
          await getPhotoCaptures({ entityId: ids.entityId, fileIds: photoIds.slice(0, 200) }),
        );
  const { project } = view;
  const going = project.state === 'active';
  const open = going ? project.milestones.find((m) => m.state === 'open') : undefined;
  return (
    <ChecksTab
      entityId={ids.entityId}
      projectId={ids.projectId}
      qc={qc.data}
      rights={{
        me,
        fills: rights.writes && going,
        signs: rights.signs,
        readsAllPhotos: rights.readsCompany,
      }}
      openStep={
        open === undefined || papers === undefined
          ? undefined
          : {
              key: open.key,
              missingPapers: papers.neededNow.map((need) => need.requirementKey),
              closes: rights.writes,
            }
      }
      uploadLimit={limitOf('qc_photo')}
      captures={Object.fromEntries((captures?.captures ?? []).map((c) => [c.fileId, c.capture]))}
    />
  );
}

async function Costs({ ids, view, rights }: Shown) {
  const [costs, contractors] = await Promise.all([
    getProjectCosts(ids),
    rights.writesCosts ? listContractors({ entityId: ids.entityId }) : undefined,
  ]);
  if (!costs.ok) return <ReadFailed failure={firstFailure(costs)} />;
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {rights.readsMoney ? (
        <JobCostsTabSummary entityId={ids.entityId} orderId={view.project.salesOrderId} />
      ) : null}
      <CostsTab
        entityId={ids.entityId}
        projectId={ids.projectId}
        costs={costs.data}
        contractors={valueOf(contractors)?.contractors ?? []}
        canWrite={rights.writesCosts}
      />
    </div>
  );
}
