import type {
  ProjectBoardRowDto,
  ProjectPapersDto,
  ProjectQcStepDto,
  ProjectSurveyViewDto,
  ProjectViewDto,
  ProjectVisitsDto,
  SubsidyGateDto,
  SubsidyViewDto,
} from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatDate, formatDateTime } from '../../screens/format';
import type { ProjectView } from '../../screens/project-list';
import type { ProjectMove, ProjectRights } from '../../screens/project-page';
import { projectFormHref, projectHref } from '../../screens/projects';
import { ROOFTOP_STAGES } from '../../screens/rooftop-stages';
import { istTime } from '../../screens/visit-links';
import { useVisitStepName } from '../schedule/use-visit-step-name';
import { Happened, type Happening } from './happened';
import { StepAct } from './step-act';
import { Ticks, type Tick } from './ticks';
import { useStepName } from './use-step-name';
import { useStepPlace } from './use-step-place';
import { useWaitingWords } from './use-waiting-words';

export interface StepsTabProps {
  view: ProjectViewDto;
  /** What it waits for; null once it has ended, undefined when it could not be read. */
  row: ProjectBoardRowDto | null | undefined;
  visits: ProjectVisitsDto | undefined;
  /** A rooftop's subsidy steps. */
  subsidy: SubsidyViewDto | undefined;
  survey: ProjectSurveyViewDto | undefined;
  papers: ProjectPapersDto | undefined;
  /** The current step's quality check, of a project with steps. */
  check: ProjectQcStepDto | undefined;
  /** The move the band does not hold; it stands under the step it closes. */
  move: ProjectMove | undefined;
  rights: ProjectRights;
  /** The viewer's id: who sent an approval does not record its answer. */
  me: string;
  name: string;
  from: ProjectView | undefined;
}

/**
 * Steps (docs/runs/phase7/vs-projects.md, point 12): what the current step needs, each once; a
 * rooftop's portal and bill; what the next steps will need; and what has happened.
 */
export function StepsTab(props: StepsTabProps) {
  const { view, row, subsidy } = props;
  const t = useTranslations('projects.steps');
  const { placeName } = useWaitingWords();
  const going = view.project.state === 'active' || view.project.state === 'on_hold';
  const step = row === null || row === undefined ? undefined : placeName(row);
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {going && row !== null && row !== undefined && step !== undefined ? (
        <Section title={step} note={t('place', { number: row.step.number, total: row.step.total })}>
          <StepNeeds {...props} row={row} step={step} />
        </Section>
      ) : null}
      {subsidy?.flow ? <PortalFacts {...props} flow={subsidy.flow} /> : null}
      {going ? <LaterNeeds {...props} /> : null}
      <History {...props} />
    </div>
  );
}

function StepNeeds({
  view,
  row,
  step,
  visits,
  subsidy,
  papers,
  check,
  move,
  rights,
  me,
  name,
  from,
}: StepsTabProps & { row: ProjectBoardRowDto; step: string }) {
  const t = useTranslations('projects.steps');
  const docs = useTranslations('documents.requirement');
  const { project } = view;
  const ticks: Tick[] = [];
  const small = (href: Route, label: string, spoken?: string) => (
    <Button asChild variant="secondary" size="sm">
      <Link href={href} aria-label={spoken}>
        {label}
      </Link>
    </Button>
  );
  const papersHref = projectHref(project.entityId, project.id, { tab: 'papers', from });
  if (papers !== undefined) {
    const missing = papers.neededNow.map((need) => docs(need.requirementKey));
    ticks.push(
      missing.length === 0
        ? { id: 'papers', state: 'done', title: t('papersDone') }
        : {
            id: 'papers',
            state: row.waiting.kind === 'customer_asked' ? 'waits' : 'needs',
            title: t('papersMissing'),
            detail: missing.join(', '),
            action: small(papersHref, t('seePapers')),
          },
    );
  }

  const { waiting } = row;
  const visitOf = (list: ProjectVisitsDto['open']) =>
    list.find((v) => (v.subsidyStage ?? v.stepKey) === row.step.key);
  const open = visits === undefined ? undefined : visitOf(visits.open);
  const made =
    visits?.lastDone === null || visits?.lastDone === undefined
      ? undefined
      : visitOf([visits.lastDone]);
  if (open !== undefined) {
    const values = {
      day: formatDate(open.startsAt),
      from: istTime(open.startsAt),
      who: open.who ?? t('someone'),
    };
    ticks.push({
      id: 'visit',
      state: open.state === 'proposed' || open.needsSomebody ? 'needs' : 'waits',
      title: t(open.state === 'proposed' ? 'visitKept' : 'visitBooked'),
      // Whoever cannot come is not said to come (docs/runs/phase7/fu-booked-and-away.md point 3).
      detail: (
        <span data-dynamic>
          {t(open.needsSomebody ? 'visitNeedsSomebody' : 'visitWhen', values)}
        </span>
      ),
    });
  } else if (made !== undefined) {
    ticks.push({
      id: 'visit',
      state: 'done',
      title: t('visitMade'),
      detail: (
        <span data-dynamic>
          {t('visitWhen', {
            day: formatDate(made.startsAt),
            from: istTime(made.startsAt),
            who: made.who ?? t('someone'),
          })}
        </span>
      ),
    });
  } else if (waiting.kind === 'visit_to_book') {
    ticks.push({ id: 'visit', state: 'needs', title: t('visitNone') });
  }

  if (waiting.kind === 'goods') {
    ticks.push({
      id: 'goods',
      state: 'waits',
      title: t('goods'),
      detail: t(waiting.goods === 'on_the_way' ? 'goodsOnTheWay' : 'goodsWaiting'),
    });
  }
  ticks.push(...useCheckTicks(view, check, from));

  const flow = subsidy?.flow;
  const gate = flow?.gates.find((g) => g.gate === flow.stage);
  const asked = waiting.kind === 'with_authority';
  ticks.push(...useGateTicks(view, gate, { rights, me, from, asked }));
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Ticks label={t('needs', { step })} ticks={ticks} />
      {move === undefined || move.kind === 'finish' ? null : (
        <div className="flex min-w-0 flex-col items-start gap-2">
          <p className="text-text-muted">{t('closeAnyway')}</p>
          <StepAct
            project={{ entityId: project.entityId, id: project.id, name }}
            move={move}
            variant="secondary"
          />
        </div>
      )}
    </div>
  );
}

/** The step's quality check in two ticks: filled in, and signed off by somebody else. */
function useCheckTicks(
  view: ProjectViewDto,
  check: ProjectQcStepDto | undefined,
  from: ProjectView | undefined,
): Tick[] {
  const t = useTranslations('projects.steps');
  if (check === undefined || (check.checklist === null && check.inspections.length === 0)) {
    return [];
  }
  const [last] = [...check.inspections].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const open = (
    <Button asChild variant="secondary" size="sm">
      <Link
        href={projectHref(view.project.entityId, view.project.id, { tab: 'checks', from })}
        aria-label={t('openTheCheck')}
      >
        {t('open')}
      </Link>
    </Button>
  );
  if (last === undefined) {
    return [
      { id: 'filled', state: 'waits', title: t('checkToFill'), action: open },
      { id: 'signed', state: 'waits', title: t('checkToSign') },
    ];
  }
  const by = view.people.find((p) => p.id === last.submittedBy)?.name;
  const filled: Tick = {
    id: 'filled',
    state: 'done',
    title: t('checkFilled'),
    detail: (
      <span data-dynamic>
        {by === undefined
          ? formatDateTime(last.submittedAt)
          : t('byOn', { name: by, date: formatDateTime(last.submittedAt) })}
      </span>
    ),
    action: open,
  };
  if (last.state === 'rejected') {
    return [
      filled,
      {
        id: 'signed',
        state: 'needs',
        title: t('checkReturned'),
        detail: last.rejectReason,
      },
    ];
  }
  return [
    filled,
    last.state === 'signed_off'
      ? { id: 'signed', state: 'done', title: t('checkSigned') }
      : { id: 'signed', state: 'waits', title: t('checkToSign'), detail: t('checkOther') },
  ];
}

/** An approval in two ticks: our papers sent, and the answer. */
function useGateTicks(
  { project }: ProjectViewDto,
  gate: SubsidyGateDto | undefined,
  {
    rights,
    me,
    from,
    asked,
  }: Pick<StepsTabProps, 'rights' | 'me' | 'from'> & {
    /** The band above asks for the answer, so its button is there. */
    asked: boolean;
  },
): Tick[] {
  const t = useTranslations('projects.steps');
  if (gate === undefined) return [];
  const portal = gate.gate === 'portal_registration';
  const link = (form: 'send' | 'answer', label: string) => (
    <Button asChild variant="secondary" size="sm">
      <Link href={projectFormHref(project.entityId, project.id, form, from)}>{label}</Link>
    </Button>
  );
  // The papers are sent by whoever writes the project; somebody else reads where they stand.
  const send = rights.writes ? { action: link('send', t('openSend')) } : {};
  const answer: Tick = {
    id: 'answer',
    state: 'waits',
    title: t(portal ? 'portalAnswers' : 'companyAnswers'),
    detail: t(`answer.${gate.gate}`),
  };
  if (gate.state === 'pending') {
    return [
      {
        id: 'sent',
        state: 'waits',
        title: t(portal ? 'portalToSend' : 'companyToSend'),
        ...send,
      },
      answer,
    ];
  }
  if (gate.state === 'rejected') {
    return [
      {
        id: 'sent',
        state: 'needs',
        title: t(portal ? 'portalReturned' : 'companyReturned'),
        detail: gate.rejectionReason,
        ...send,
      },
      answer,
    ];
  }
  // Whoever sent the papers may still record that they came back, never that they were allowed.
  const own = gate.submittedBy === me;
  return [
    {
      id: 'sent',
      state: 'done',
      title: t(portal ? 'portalSent' : 'companySent'),
      detail:
        gate.handedInOn !== null ? (
          <span data-dynamic>{t('handedIn', { date: formatDate(gate.handedInOn) })}</span>
        ) : gate.submittedAt === null ? undefined : (
          <span data-dynamic>{t('sentOn', { date: formatDate(gate.submittedAt) })}</span>
        ),
      action: link('send', t('openPack')),
    },
    {
      ...answer,
      ...(rights.decides && (own || !asked)
        ? { action: link('answer', t(own ? 'sentBack' : 'recordAnswer')) }
        : {}),
    },
  ];
}

function PortalFacts({
  view,
  flow,
  rights,
  from,
}: StepsTabProps & { flow: NonNullable<SubsidyViewDto['flow']> }) {
  const t = useTranslations('subsidy.details');
  const words = useTranslations('projects.steps');
  const ended = flow.stage === 'completed' || flow.stage === 'cancelled';
  const text = (id: string, label: string, value: string | null) => ({
    id,
    label,
    value: value ?? <span className="text-text-muted">{t('notRecorded')}</span>,
  });
  const day = (
    key:
      | 'registeredOn'
      | 'feasibilityApprovedOn'
      | 'netMeterInstalledOn'
      | 'inspectedOn'
      | 'subsidyCreditedOn',
  ) => (flow[key] === null ? [] : [text(key, t(key), formatDate(flow[key]))]);
  return (
    <Section
      title={words('portal')}
      link={
        rights.writes && !ended ? (
          <Link
            href={projectFormHref(view.project.entityId, view.project.id, 'details', from)}
            aria-label={words('changePortal')}
          >
            {words('change')}
          </Link>
        ) : undefined
      }
    >
      <Facts
        items={[
          text('application', t('portalApplicationNo'), flow.portalApplicationNo),
          text('consumer', t('consumerNo'), flow.consumerNo),
          text('discom', t('discom'), flow.discom),
          text(
            'load',
            t('sanctionedLoadKw'),
            flow.sanctionedLoadKw === null
              ? null
              : words('kw', { load: String(Number(flow.sanctionedLoadKw)) }),
          ),
          text('increase', words('loadIncrease'), t(flow.loadEnhancementRequired ? 'yes' : 'no')),
          ...day('registeredOn'),
          ...day('feasibilityApprovedOn'),
          ...day('netMeterInstalledOn'),
          ...day('inspectedOn'),
          ...day('subsidyCreditedOn'),
        ]}
      />
    </Section>
  );
}

function LaterNeeds({ view, row, visits, papers }: StepsTabProps) {
  const t = useTranslations('projects.steps');
  const docs = useTranslations('documents.requirement');
  const visitStep = useVisitStepName();
  const { project } = view;
  const where = useStepPlace(project.flow, project.milestones);
  const order =
    project.flow === 'surya_ghar'
      ? ROOFTOP_STAGES
      : [...project.milestones].sort((a, b) => a.position - b.position).map((step) => step.key);
  const waits: { step: string; tick: Tick }[] = (papers?.neededLater ?? []).map((need) => ({
    step: need.stepKey,
    tick: {
      id: `${need.stepKey}-${need.requirementKey}`,
      state: 'waits',
      title: docs(need.requirementKey),
      detail: where(need.stepKey),
    },
  }));
  const next = visits?.next;
  const nextKey = next?.subsidyStage ?? next?.stepKey;
  const booked = visits?.open.some((v) => (v.subsidyStage ?? v.stepKey) === nextKey);
  if (next && nextKey !== undefined && nextKey !== row?.step.key && booked === false) {
    waits.push({
      step: nextKey,
      tick: {
        id: 'visit',
        state: 'waits',
        title: t('visitFor', { step: visitStep(next) }),
        detail: where(nextKey),
      },
    });
  }
  if (waits.length === 0) return null;
  const at = (key: string) => order.findIndex((step) => step === key);
  const ticks = waits.sort((a, b) => at(a.step) - at(b.step)).map((need) => need.tick);
  return (
    <Section title={t('later')}>
      <Ticks label={t('later')} ticks={ticks} />
    </Section>
  );
}

/** Each move of an approval, by the key that names it in `projects.happened.events`. */
const EVENT = {
  submit: 'sent',
  resubmit: 'sentAgain',
  approve: 'approved',
  reject: 'returned',
} as const;

function History({ view, visits, subsidy, survey }: StepsTabProps) {
  const t = useTranslations('projects.happened');
  const gates = useTranslations('projects.gateIn');
  const stepName = useStepName();
  const visitStep = useVisitStepName();
  const { project } = view;
  const people = new Map(
    [...view.people, ...(subsidy?.people ?? [])].map((person) => [person.id, person.name]),
  );
  const nameOf = (id: string | null) => (id === null ? undefined : people.get(id));
  const items: Happening[] = [
    { id: 'started', at: project.createdAt, title: t('started') },
    ...project.milestones.flatMap((m) =>
      m.state === 'done' && m.doneAt !== null
        ? [
            {
              id: m.id,
              at: m.doneAt,
              title: t('stepDone', { step: stepName(m) }),
              detail: nameOf(m.doneBy),
            },
          ]
        : [],
    ),
  ];
  const flow = subsidy?.flow;
  if (flow) {
    for (const gate of flow.gates) {
      for (const event of gate.history) {
        items.push({
          id: event.id,
          at: event.at,
          title: t(`events.${EVENT[event.event]}`, { gate: gates(gate.gate) }),
          detail: [nameOf(event.actorId), event.reason]
            .filter((words) => words !== null && words !== undefined)
            .join(': '),
        });
      }
    }
    if (flow.subsidyCreditedOn !== null) {
      items.push({ id: 'credited', at: flow.subsidyCreditedOn, title: t('credited') });
    }
  }
  const submittedAt = survey?.survey?.submittedAt;
  if (submittedAt) {
    items.push({
      id: 'survey',
      at: submittedAt,
      title: t('surveyed'),
      detail: survey.submittedByName ?? undefined,
    });
  }
  if (visits?.lastDone) {
    items.push({
      id: visits.lastDone.id,
      at: visits.lastDone.startsAt,
      title: t('visited', { step: visitStep(visits.lastDone) }),
      detail: visits.lastDone.who ?? undefined,
    });
  }
  if (project.state === 'on_hold') {
    items.push({
      id: 'held',
      at: project.stateChangedAt,
      title: t('held'),
      detail: project.holdReason ?? undefined,
    });
  }
  if (project.state === 'completed' || project.state === 'cancelled') {
    items.push({ id: 'ended', at: project.stateChangedAt, title: t(project.state) });
  }
  return (
    <Section title={t('title')}>
      <Happened label={t('title')} items={items} />
    </Section>
  );
}
