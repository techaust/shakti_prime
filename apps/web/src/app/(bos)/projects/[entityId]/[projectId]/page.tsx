import {
  hasGrant,
  PROJECT_ORDER_CANCELLED_REASON,
  type Principal,
  type ProjectViewDto,
} from '@shakti/contracts';
import { UPLOAD_LIMITS } from '@shakti/domain';
import { Button, StatusBadge } from '@shakti/ui';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { loadProjectDocumentAsks } from '../../../../../actions/document-collection';
import { getProject } from '../../../../../actions/projects';
import { projectVisits } from '../../../../../actions/schedule';
import { ProjectDocuments } from '../../../../../components/documents/project-documents';
import { getProjectCosts, getProjectQc, listContractors } from '../../../../../actions/project-qc';
import { getProjectHandover } from '../../../../../actions/project-handover';
import { HandoverPanel } from '../../../../../components/projects/handover-panel';
// F3 field jobs in the app
import {
  getHandoverSignature,
  getPhotoCaptures,
  getProjectSurvey,
} from '../../../../../actions/field-jobs';
import { HandoverSignature } from '../../../../../components/projects/handover-signature';
import { SurveyPanel } from '../../../../../components/projects/survey-panel';
import { CostsPanel } from '../../../../../components/projects/costs-panel';
// FN6 job costing
import { JobCostsTabSummary } from '../../../../../components/finance/job-costs-tab-summary';
import { QcPanel } from '../../../../../components/projects/qc-panel';
import { MilestonesPanel } from '../../../../../components/projects/milestones-panel';
import { ProjectActions } from '../../../../../components/projects/project-actions';
import { ProjectVisits } from '../../../../../components/projects/project-visits';
// J4 PM Surya Ghar
import { SubsidyTab } from '../../../../../components/projects/subsidy-tab';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { customerHref } from '../../../../../screens/customers';
import { orderHref } from '../../../../../screens/orders';
import {
  PROJECT_STATE_TONE,
  projectHref,
  projectTab,
  visibleProjectTabs,
  type ProjectTab,
} from '../../../../../screens/projects';
import { firstFailure } from '../../../../../screens/result';
import { bookVisitHref } from '../../../../../screens/schedule';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface Params {
  entityId: string;
  projectId: string;
}

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('projects'), (await getTranslations('projects'))('title'));
}

interface PanelProps {
  view: ProjectViewDto;
  names: Readonly<Record<string, string>>;
  canStep: boolean;
  // J4: the Subsidy tab reads the caller's grants.
  principal: Principal;
  /** The viewer writes this project (a manager of the company, or one on it at `own` scope). */
  writes: boolean;
  /** J7: may ask the customer on WhatsApp for a step's papers (writes the project, live). */
  canAsk: boolean;
}

/** J7: the Documents tab, read on the server with the project's asks. */
async function ProjectDocumentsTab({
  entityId,
  projectId,
  canAsk,
}: {
  entityId: number;
  projectId: string;
  canAsk: boolean;
}) {
  const asks = await loadProjectDocumentAsks({ entityId, projectId });
  return asks.ok ? (
    <ProjectDocuments initial={asks.data} canAsk={canAsk} />
  ) : (
    <FailureMessage failure={firstFailure(asks)} />
  );
}

/**
 * Each tab's panel, by the tab's key (`PROJECT_TABS`). A later slice adds its panel here, one line
 * each, beside its tab.
 */
const TAB_PANELS: Record<ProjectTab, (props: PanelProps) => ReactNode> = {
  // J7: the papers each step still needs, and Ask on WhatsApp.
  documents: ({ view, canAsk }) => (
    <ProjectDocumentsTab
      entityId={view.project.entityId}
      projectId={view.project.id}
      canAsk={canAsk}
    />
  ),
  // F3: the customer's signature beside the handover step.
  milestones: ({ view, names, canStep }) => (
    <StepsTab view={view} names={names} canStep={canStep} />
  ),
  // F3: the site survey, read-only on the web.
  survey: ({ view }) => <SurveyTab view={view} />,
  // J4 PM Surya Ghar and subsidy gates.
  subsidy: ({ view, principal }) => {
    const can = (key: Parameters<typeof hasGrant>[1], scope: Parameters<typeof hasGrant>[2]) =>
      hasGrant(principal.permissions, key, scope);
    const { project } = view;
    const onIt = project.ownerId === principal.id || project.assigneeIds.includes(principal.id);
    const manage = can('projects.write', 'entity');
    return (
      <SubsidyTab
        project={project}
        me={principal.id}
        documentsHref={
          can('crm.account.read', 'entity')
            ? customerHref(project.accountId, project.entityId)
            : null
        }
        rights={{
          write: manage || (can('projects.write', 'own') && onIt),
          manage,
          decide: can('projects.gate.approve', 'entity'),
          signQc: can('projects.qc.signoff', 'entity'),
        }}
      />
    );
  },
  // J6: the quality checks, and the costs (only with finance.cost.read; the page answers not
  // found to anyone else).
  qc: ({ view, principal, writes }) => (
    <QcTab
      view={view}
      principal={principal}
      canSubmit={writes && view.project.state === 'active'}
    />
  ),
  // The charges are added and reversed with projects.cost.write for the company (question 1 (a)).
  costs: ({ view, principal }) => (
    <CostsTab
      view={view}
      writes={hasGrant(principal.permissions, 'projects.cost.write', 'entity')}
      // FN6: the job's figures above the charges, for a holder of finance.read too.
      jobFigures={hasGrant(principal.permissions, 'finance.read', 'entity')}
    />
  ),
  // J11: the handover, its warranties and kit, its messages and the CMC.
  // Preparing the kit again and renewing the CMC are for projects.write for the company; the kit
  // opens for a reader of the customer (crm.account.read, any scope), as its file's row security
  // decides.
  handover: ({ view, principal }) => {
    const manages = hasGrant(principal.permissions, 'projects.write', 'entity');
    return (
      <HandoverTab
        view={view}
        canOpenKit={hasGrant(principal.permissions, 'crm.account.read', 'own')}
        canPrepare={manages}
        canRenew={manages}
      />
    );
  },
};

async function HandoverTab({
  view,
  canOpenKit,
  canPrepare,
  canRenew,
}: {
  view: ProjectViewDto;
  canOpenKit: boolean;
  canPrepare: boolean;
  canRenew: boolean;
}) {
  const handover = await getProjectHandover({
    entityId: view.project.entityId,
    projectId: view.project.id,
  });
  if (!handover.ok) return <FailureMessage failure={firstFailure(handover)} />;
  // Drawn afresh once the handover is recorded (the project completed on this screen).
  return (
    <HandoverPanel
      key={handover.data.handover?.id ?? 'before'}
      initial={handover.data}
      projectNo={view.project.projectNo}
      canOpenKit={canOpenKit}
      canPrepare={canPrepare}
      canRenew={canRenew}
    />
  );
}

async function StepsTab({
  view,
  names,
  canStep,
}: {
  view: ProjectViewDto;
  names: Readonly<Record<string, string>>;
  canStep: boolean;
}) {
  const signature = view.project.milestones.some((m) => m.key === 'handover')
    ? await getHandoverSignature({ entityId: view.project.entityId, projectId: view.project.id })
    : undefined;
  return (
    <MilestonesPanel
      entityId={view.project.entityId}
      projectId={view.project.id}
      milestones={view.project.milestones}
      names={names}
      canStep={canStep}
      stepExtras={
        signature?.ok === true ? { handover: <HandoverSignature view={signature.data} /> } : {}
      }
    />
  );
}

async function SurveyTab({ view }: { view: ProjectViewDto }) {
  const survey = await getProjectSurvey({
    entityId: view.project.entityId,
    projectId: view.project.id,
  });
  if (!survey.ok) return <FailureMessage failure={firstFailure(survey)} />;
  return <SurveyPanel view={survey.data} />;
}

/** A quality check's photo limits, from `UPLOAD_LIMITS`. */
function qcPhotoLimit() {
  const found = UPLOAD_LIMITS.qc_photo;
  if (found === undefined) throw new Error('no upload limits for qc_photo');
  return { contentTypes: [...found.contentTypes], maxBytes: found.maxBytes };
}

async function QcTab({
  view,
  principal,
  canSubmit,
}: {
  view: ProjectViewDto;
  principal: Principal;
  canSubmit: boolean;
}) {
  const qc = await getProjectQc({ entityId: view.project.entityId, projectId: view.project.id });
  if (!qc.ok) return <FailureMessage failure={firstFailure(qc)} />;
  // F3: where and when each photo the caller reads was taken.
  const photoIds = qc.data.steps.flatMap((step) =>
    step.inspections.flatMap((i) =>
      i.answers.flatMap((a) => (Array.isArray(a.value) ? a.value : [])),
    ),
  );
  const captures =
    photoIds.length === 0
      ? undefined
      : await getPhotoCaptures({
          entityId: view.project.entityId,
          fileIds: photoIds.slice(0, 200),
        });
  return (
    <QcPanel
      entityId={view.project.entityId}
      projectId={view.project.id}
      qc={qc.data}
      viewerId={principal.id}
      canSubmit={canSubmit}
      holdsSignoff={hasGrant(principal.permissions, 'projects.qc.signoff', 'entity')}
      readsAllPhotos={hasGrant(principal.permissions, 'projects.read', 'entity')}
      uploadLimit={qcPhotoLimit()}
      captures={
        captures?.ok === true
          ? Object.fromEntries(captures.data.captures.map((c) => [c.fileId, c.capture]))
          : {}
      }
    />
  );
}

async function CostsTab({
  view,
  writes,
  jobFigures,
}: {
  view: ProjectViewDto;
  writes: boolean;
  jobFigures: boolean;
}) {
  const ref = { entityId: view.project.entityId, projectId: view.project.id };
  const [costs, contractors] = await Promise.all([
    getProjectCosts(ref),
    writes ? listContractors({ entityId: ref.entityId }) : undefined,
  ]);
  if (!costs.ok) return <FailureMessage failure={firstFailure(costs)} />;
  const panel = (
    <CostsPanel
      entityId={ref.entityId}
      projectId={ref.projectId}
      costs={costs.data}
      contractors={contractors?.ok === true ? contractors.data.contractors : []}
      canWrite={writes}
    />
  );
  // FN6: the job's figures (the project's order with all its projects) above J6's charges.
  if (!jobFigures) return panel;
  return (
    <div className="flex flex-col gap-8">
      <JobCostsTabSummary entityId={ref.entityId} orderId={view.project.salesOrderId} />
      {panel}
    </div>
  );
}

/**
 * One project (docs/03-roadmap-appendix/phase4.md §6.1, PRD PRJ-01): its header (status, customer,
 * order, business line, scheme, project manager and people), the moves a manager of the company
 * may make, and its tabs, of which this slice builds Steps. A project the caller may not read, or
 * an address that names none, shows the not-found screen.
 */
export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('projects'));
  const [{ entityId: rawEntityId, projectId }, query] = await Promise.all([params, searchParams]);
  const entityId = Number(rawEntityId);
  if (!Number.isInteger(entityId) || entityId < 1 || entityId > 32_767 || !UUID.test(projectId)) {
    notFound();
  }
  if (!principal.entityIds.includes(entityId)) notFound();
  const [result, visits] = await Promise.all([
    getProject({ entityId, projectId }),
    projectVisits({ entityId, projectId }),
  ]);
  if (!result.ok && ['project_missing', 'forbidden'].includes(result.error)) notFound();
  const t = await getTranslations('projects');
  if (!result.ok) {
    return (
      <Page
        title={t('title')}
        width="detail"
        actions={
          <Button asChild variant="secondary">
            <Link href="/projects">{t('page.back')}</Link>
          </Button>
        }
      >
        <FailureMessage failure={firstFailure(result)} />
      </Page>
    );
  }
  const view = result.data;
  const { project } = view;
  const names = Object.fromEntries(view.people.map((p) => [p.id, p.name]));
  const manages = hasGrant(principal.permissions, 'projects.write', 'entity');
  const onIt = project.ownerId === principal.id || project.assigneeIds.includes(principal.id);
  const writes = manages || (hasGrant(principal.permissions, 'projects.write', 'own') && onIt);
  const canStep = project.state === 'active' && project.flow === 'standard' && writes;
  // J6: the Costs tab is for holders of finance.cost.read alone (PRD PRJ-05); its address answers
  // not found to anyone else.
  const visible = visibleProjectTabs(
    hasGrant(principal.permissions, 'finance.cost.read', 'entity'),
  );
  // J4: a PM Surya Ghar project opens on its Subsidy tab; a standard project has none.
  const tabs = visible.filter((key) => key !== 'subsidy' || project.flow === 'surya_ghar');
  const asked = typeof query.tab === 'string' ? projectTab(query.tab) : undefined;
  if (asked !== undefined && !visible.includes(asked)) notFound();
  const tab: ProjectTab =
    asked !== undefined && tabs.includes(asked)
      ? asked
      : project.flow === 'surya_ghar'
        ? 'subsidy'
        : 'milestones';
  const isOpen = (key: string) => key === tab;
  const company = companyNames(access)[entityId] ?? '';
  const place =
    view.village === null
      ? null
      : view.district === null
        ? view.village
        : t('page.place', { village: view.village, district: view.district });

  return (
    <Page
      width="detail"
      title={project.projectNo}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={PROJECT_STATE_TONE[project.state]}>
            {t(`states.${project.state}`)}
          </StatusBadge>
          {view.customerName === null ? (
            <span>{t('noCustomer')}</span>
          ) : hasGrant(principal.permissions, 'crm.account.read', 'entity') ? (
            <Link
              href={customerHref(project.accountId, entityId)}
              className="text-accent-text hover:underline"
            >
              {view.customerName}
            </Link>
          ) : (
            <span>{view.customerName}</span>
          )}
          {place === null ? null : <span className="text-text-muted">{place}</span>}
          <span className="text-text-muted">{company}</span>
        </span>
      }
      actions={
        <>
          <Button asChild variant="secondary">
            <Link href="/projects">{t('page.back')}</Link>
          </Button>
          {manages ? (
            <ProjectActions
              project={{
                entityId,
                id: project.id,
                projectNo: project.projectNo,
                state: project.state,
                flow: project.flow,
                ownerId: project.ownerId,
                assigneeIds: project.assigneeIds,
                stepsDone: project.milestones.every((m) => m.state !== 'open'),
              }}
            />
          ) : null}
        </>
      }
    >
      <dl className="border-border bg-surface grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label={t('columns.segment')}>{t(`segments.${project.segment}`)}</Fact>
        <Fact label={t('page.scheme')}>{t(`schemes.${project.scheme}`)}</Fact>
        <Fact label={t('page.owner')}>
          {project.ownerId === null
            ? t('page.ownerNone')
            : (names[project.ownerId] ?? t('page.ownerNone'))}
        </Fact>
        <Fact label={t('page.people')}>
          {project.assigneeIds.length === 0
            ? t('page.peopleNone')
            : project.assigneeIds.map((id) => names[id] ?? '').join(', ')}
        </Fact>
        {view.soNo === null ? null : (
          <Fact label={t('page.orderLabel')}>
            <Link
              href={orderHref(entityId, project.salesOrderId)}
              className="text-accent-text hover:underline"
            >
              {view.soNo}
            </Link>
          </Fact>
        )}
      </dl>
      {project.holdReason === null ? null : (
        <p role="status" className="text-text-muted">
          {t('page.holdReason', { reason: project.holdReason })}
        </p>
      )}
      {project.cancelReason === null ? null : (
        <p role="status" className="text-text-muted">
          {project.cancelReason === PROJECT_ORDER_CANCELLED_REASON
            ? t('page.cancelledWithOrder')
            : t('page.cancelReason', { reason: project.cancelReason })}
        </p>
      )}
      {project.flow === 'surya_ghar' ? (
        <p className="text-text-muted">{t('page.suryaGhar')}</p>
      ) : null}
      {/* J5: which visit is booked, with whom and when; an ended project names any left booked. */}
      {visits.ok ? (
        <ProjectVisits
          visits={visits.data}
          ended={project.state === 'completed' || project.state === 'cancelled'}
        />
      ) : (
        <FailureMessage failure={firstFailure(visits)} />
      )}
      {/* J9: its visits are booked on the visit schedule, whose form opens with it chosen. */}
      {visits.ok &&
      visits.data.next !== null &&
      hasGrant(principal.permissions, 'projects.schedule.write', 'entity') ? (
        <p>
          <Link
            href={bookVisitHref(entityId, project.id)}
            className="text-accent-text hover:underline"
          >
            {t('page.visitScheduleLink', { projectNo: project.projectNo })}
          </Link>
        </p>
      ) : null}
      <nav aria-label={t('tabs.label')} className="border-border flex flex-wrap gap-1 border-b">
        {tabs.map((key) => (
          <Link
            key={key}
            href={`${projectHref(entityId, project.id)}?tab=${key}` as Route}
            aria-current={isOpen(key) ? 'page' : undefined}
            className={
              isOpen(key)
                ? 'border-accent text-text -mb-px border-b-2 px-3 py-2 font-medium'
                : 'text-text-muted hover:text-text px-3 py-2'
            }
          >
            {t(`tabs.${key}`)}
          </Link>
        ))}
      </nav>
      {TAB_PANELS[tab]({
        view,
        names,
        canStep,
        principal,
        writes,
        canAsk: (project.state === 'active' || project.state === 'on_hold') && writes,
      })}
    </Page>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-text-muted text-sm">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
