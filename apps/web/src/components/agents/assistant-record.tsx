import type {
  AgentProposalFiguresDto,
  AgentRoleKey,
  AgentSettingDto,
  AgentSettingsDto,
  AgentSpendPerLeadDto,
  AgentWeeksDto,
  ConciergeReportDto,
  CopilotReportDto,
  ShadowReportDto,
} from '@shakti/contracts';
import { Button, DateInput, EmptyState, Field } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Figure, Figures } from '@shakti/ui/figure';
import { LineChart } from '@shakti/ui/line-chart';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { orchestratorReport, sizingReport } from '../../actions/agent-runs';
import { agentWeeks, shadowReport } from '../../actions/agents';
import { conciergeReport } from '../../actions/concierge';
import { copilotReport } from '../../actions/copilot';
import type { ActionResult } from '../../actions/result';
import { actionTypeName, formatShare } from '../../screens/agents';
import { ASSISTANT_SLUGS, recordPeriod, recordVerdict } from '../../screens/assistants';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import { istToday } from '../../screens/ist';
import { firstFailure } from '../../screens/result';
import {
  askedPeriodProblem,
  dayParam,
  SHADOW_PAGE_SIZE,
  sampleHref,
  type SampleAgent,
} from '../../screens/shadow-report';
import { FailedRead } from '../integrations/failed-read';
import { ConciergeList, CopilotList, ShadowList } from './record-lists';
import { HandoffCounts } from './handoff-counts';

type Kinds = readonly {
  reason: AgentProposalFiguresDto['filtered'][number]['reason'];
  runs: number;
}[];

/** One kind of work, counted the same way whichever report it comes from. */
interface KindRow {
  actionType: string;
  suggested: number;
  /** What people answered in the Inbox; nothing for an assistant whose report has only practice. */
  answers?: { waiting: number; approved: number; rejected: number; executed: number };
  /** What it practised, beside what people did themselves. */
  beside: { same: number; edited: number; different: number; open: number };
  refused: Kinds;
}

const TRIAGE_TYPES = {
  pipeline: 'triage.pipeline.choose',
  score: 'triage.score.adjust',
  duplicate: 'crm.duplicate.suggest',
  assignee: 'crm.opportunity.assign',
} as const satisfies Record<ShadowReportDto['summary'][number]['kind'], string>;

const triageRows = (report: ShadowReportDto): KindRow[] =>
  report.summary.map((s) => ({
    actionType: TRIAGE_TYPES[s.kind],
    suggested: s.proposals,
    beside: { same: s.agreed, edited: 0, different: s.disagreed, open: s.pending },
    refused: s.filtered,
  }));

const figureRows = (proposals: readonly AgentProposalFiguresDto[]): KindRow[] =>
  proposals.map((p) => ({
    actionType: p.actionType,
    suggested: p.proposals,
    answers: {
      waiting: p.waiting,
      approved: p.approved,
      rejected: p.rejected,
      executed: p.executed,
    },
    beside: { same: p.agreed, edited: p.edited, different: p.disagreed, open: p.open },
    refused: p.filtered,
  }));

/** One assistant's report, whichever of the five reads gives it. */
interface Report {
  rows: KindRow[];
  /** Whether the figures compare with the team's work: the viewer reads the activity log. */
  compared: boolean;
  spend: AgentSpendPerLeadDto | null;
  concierge?: ConciergeReportDto;
  copilot?: CopilotReportDto;
  triage?: ShadowReportDto;
}

async function readReport(
  agent: Exclude<AgentRoleKey, 'agent:chief'>,
  period: { entityId: number; from: string; to: string },
): Promise<ActionResult<Report>> {
  const listed = { ...period, limit: SHADOW_PAGE_SIZE };
  switch (agent) {
    case 'agent:triage': {
      const read = await shadowReport(listed);
      return read.ok
        ? {
            ok: true,
            data: { rows: triageRows(read.data), compared: true, spend: null, triage: read.data },
          }
        : read;
    }
    case 'agent:concierge': {
      const read = await conciergeReport(listed);
      return read.ok
        ? {
            ok: true,
            data: {
              rows: figureRows(read.data.proposals),
              compared: read.data.compared,
              spend: read.data.spend,
              concierge: read.data,
            },
          }
        : read;
    }
    case 'agent:copilot': {
      const read = await copilotReport(listed);
      return read.ok
        ? {
            ok: true,
            data: {
              rows: figureRows(read.data.proposals),
              compared: read.data.compared,
              spend: read.data.spend,
              copilot: read.data,
            },
          }
        : read;
    }
    case 'agent:sizing':
    case 'agent:orchestrator': {
      const read = await (agent === 'agent:sizing' ? sizingReport : orchestratorReport)(period);
      return read.ok
        ? {
            ok: true,
            data: {
              rows: figureRows(read.data.proposals),
              compared: read.data.compared,
              spend: read.data.spend,
            },
          }
        : read;
    }
  }
}

const SAMPLES = {
  'agent:concierge': 'concierge',
  'agent:copilot': 'copilot',
  'agent:sizing': 'sizing',
  'agent:orchestrator': 'orchestrator',
} as const satisfies Partial<Record<AgentRoleKey, SampleAgent>>;

/**
 * An assistant's record in one company: whether it is good enough yet, by the promotion rule's own
 * figures; how that went week by week; its work by kind; and where people did something else. The
 * company and the period stand in the address. Its two measures are never added or compared: how
 * far its practice was the same as what the team did, and how often people approved it as it was.
 */
export async function AssistantRecord({
  agent,
  setting,
  settings,
  company,
  box,
  query,
}: {
  agent: AgentRoleKey;
  setting: AgentSettingDto;
  settings: AgentSettingsDto;
  company: { id: number; name: string };
  box: ReactNode;
  query: Record<string, string | string[] | undefined>;
}) {
  const t = await getTranslations('systems.record');
  if (agent === 'agent:chief') {
    return (
      <>
        {box}
        <EmptyState title={t('briefingTitle')} message={t('briefing')} />
      </>
    );
  }
  const problem = askedPeriodProblem(query);
  const { promotionRule: rule } = settings;
  const usual = recordPeriod(istToday(new Date()), rule.windowDays);
  const from = dayParam(query.from) ?? usual.from;
  const to = dayParam(query.to) ?? usual.to;
  const period = { entityId: company.id, from, to };
  const [report, weeks] =
    problem === undefined
      ? await Promise.all([readReport(agent, period), agentWeeks({ agent, ...period })])
      : [];
  return (
    <>
      <Period
        slug={ASSISTANT_SLUGS[agent]}
        company={company.id}
        box={box}
        from={from}
        to={to}
        given={query}
      />
      {report === undefined || weeks === undefined ? null : (
        <>
          <p className="text-text-muted hidden print:block">
            {t('period', { company: company.name, from: formatDate(from), to: formatDate(to) })}
          </p>
          {report.ok && weeks.ok ? (
            <Totals report={report.data} weeks={weeks.data} />
          ) : (
            <FailedRead failure={firstFailure(report, weeks)} title={t('failed')} />
          )}
          <Verdict setting={setting} rule={rule} />
          {weeks.ok ? <Weeks weeks={weeks.data} /> : null}
          {report.ok ? (
            <Details agent={agent} report={report.data} from={from} to={to} company={company.id} />
          ) : null}
        </>
      )}
    </>
  );
}

/** The company and the period, sent in the address, so the form needs no script of its own. */
async function Period({
  slug,
  company,
  box,
  from,
  to,
  given,
}: {
  slug: string;
  company: number;
  box: ReactNode;
  from: string;
  to: string;
  given: Record<string, string | string[] | undefined>;
}) {
  const t = await getTranslations('systems.record');
  const problem = askedPeriodProblem(given);
  const message = problem === undefined ? undefined : t(problem);
  const noStart = problem === 'periodMissing' && dayParam(given.from) === undefined;
  const wrongFrom = problem === 'periodTooLong' || noStart;
  const wrongTo = problem !== undefined && !noStart;
  return (
    <div className="flex flex-col gap-3 print:hidden">
      {box}
      <form
        method="get"
        action={`/admin/agents/${slug}`}
        noValidate
        className="grid gap-3 sm:grid-cols-[12rem_17rem]"
      >
        <input type="hidden" name="company" value={company} />
        <input type="hidden" name="view" value="record" />
        <Field id="record-from" label={t('from')} error={wrongFrom ? message : undefined}>
          <DateInput name="from" defaultValue={from} invalid={wrongFrom ? true : undefined} />
        </Field>
        <Field
          id="record-to"
          label={t('to')}
          error={wrongTo ? message : undefined}
          actions={
            <Button type="submit" variant="secondary">
              {t('show')}
            </Button>
          }
        >
          <DateInput name="to" defaultValue={to} invalid={wrongTo ? true : undefined} />
        </Field>
      </form>
    </div>
  );
}

async function Totals({ report, weeks }: { report: Report; weeks: AgentWeeksDto }) {
  const t = await getTranslations('systems.record');
  const total = (of: (week: AgentWeeksDto['weeks'][number]) => number) =>
    weeks.weeks.reduce((sum, week) => sum + of(week), 0);
  const compared = total((w) => w.practice.compared);
  const same = total((w) => w.practice.same);
  const decided = total((w) => w.approvals.decided);
  const unedited = total((w) => w.approvals.unedited);
  const suggested = report.rows.reduce((sum, r) => sum + r.suggested, 0);
  const waiting = report.rows.reduce((sum, r) => sum + (r.answers?.waiting ?? 0), 0);
  const share = (part: number, of: number) => (of === 0 ? t('none') : formatShare(part / of));
  return (
    <Figures>
      <Figure
        label={t('approved')}
        value={share(unedited, decided)}
        comparison={{
          sense: 'same',
          text:
            decided === 0
              ? t('approvedNone')
              : t('approvedOf', { part: formatCount(unedited), of: formatCount(decided) }),
        }}
      />
      <Figure
        label={t('practice')}
        value={share(same, compared)}
        comparison={{
          sense: 'same',
          text: !weeks.compared
            ? t('practiceHidden')
            : compared === 0
              ? t('practiceNone')
              : t('practiceOf', { part: formatCount(same), of: formatCount(compared) }),
        }}
      />
      <Figure
        label={t('suggested')}
        value={formatCount(suggested)}
        comparison={{ sense: 'same', text: t('waiting', { count: waiting }) }}
      />
      {report.spend?.perLead == null ? null : (
        <Figure
          label={t('perLead')}
          value={formatRupees(report.spend.perLead)}
          comparison={{
            sense: 'same',
            text: t('perLeadOf', {
              total: formatRupees(report.spend.total),
              count: report.spend.leads,
            }),
          }}
        />
      )}
    </Figures>
  );
}

/** Is it good enough yet, and at what: the rule's figures, over the rule's own days. */
async function Verdict({
  setting,
  rule,
}: {
  setting: AgentSettingDto;
  rule: AgentSettingsDto['promotionRule'];
}) {
  const t = await getTranslations('systems.record.verdict');
  const agents = await getTranslations('agents.actionTypes');
  const name = (type: string) => {
    const key = actionTypeName(type);
    return key === undefined ? type : agents(key);
  };
  const found = recordVerdict(setting);
  const needs = {
    needs: formatCount(rule.minDecided),
    share: formatShare(rule.minUneditedShare),
    days: formatCount(rule.windowDays),
  };
  return (
    <p className="max-w-form">
      <strong className="font-semibold">{t(`${found.verdict}Title`)}</strong>{' '}
      {found.verdict === 'never'
        ? t('never')
        : found.verdict === 'enough'
          ? t('enough', { kinds: found.kinds.map(name).join(', '), ...needs })
          : found.decided === 0
            ? t('shortNone', needs)
            : t('short', {
                ...needs,
                kind: name(found.kind),
                decided: formatCount(found.decided),
                has: formatShare(found.share ?? 0),
              })}
    </p>
  );
}

/** The two measures week by week, beside what the rule needs; a week without decisions is a gap. */
async function Weeks({ weeks }: { weeks: AgentWeeksDto }) {
  const t = await getTranslations('systems.record.weeks');
  const percent = (share: number) => `${String(Math.round(share * 100))}%`;
  const line = (name: string, share: (w: AgentWeeksDto['weeks'][number]) => number | null) => ({
    name,
    points: weeks.weeks.map((w) => {
      const value = share(w);
      return value === null ? null : { value: value * 100, text: percent(value) };
    }),
  });
  const approvals = line(t('approved'), (w) => w.approvals.share);
  const practice = line(t('practice'), (w) => w.practice.share);
  const drawn = [approvals, practice].filter((l) => l.points.some((p) => p !== null));
  const goal = line(t('needed'), () => weeks.minUneditedShare);
  const [one = approvals, two] = drawn;
  const lines =
    drawn.length === 0
      ? { lines: [one] as const }
      : { lines: two === undefined ? ([one, goal] as const) : ([one, two, goal] as const) };
  return (
    <Section title={t('title')}>
      <LineChart
        {...lines}
        caption={t('caption')}
        summary={t('summary', { share: percent(weeks.minUneditedShare) })}
        steps={weeks.weeks.map((w) => formatDate(w.week).slice(0, 5))}
        tickText={(value) => `${String(Math.round(value))}%`}
        stepLabel={t('step')}
        tableLabel={t('table')}
        emptyText={t('empty')}
      />
    </Section>
  );
}

async function Details({
  agent,
  report,
  from,
  to,
  company,
}: {
  agent: Exclude<AgentRoleKey, 'agent:chief'>;
  report: Report;
  from: string;
  to: string;
  company: number;
}) {
  const t = await getTranslations('systems.record');
  const agents = await getTranslations('agents');
  const pack = await getTranslations('agents.shadowPack');
  const name = (type: string) => {
    const key = actionTypeName(type);
    return key === undefined ? agents('copilot.suggestion') : agents(`actionTypes.${key}`);
  };
  const reasons = (of: Kinds) =>
    of.map((f) => ({
      id: f.reason,
      label: agents(`filterReason.${f.reason}`),
      value: formatCount(f.runs),
      numeric: true,
    }));
  /** The parts of a count that are not nothing, in words; a dash when none is. */
  const parts = (
    of: readonly (readonly [
      'waiting' | 'approved' | 'rejected' | 'executed' | 'same' | 'edited' | 'different' | 'open',
      number,
    ])[],
  ) => {
    const said = of.filter(([, count]) => count > 0);
    return said.length === 0 ? (
      <span className="text-text-muted">{t('none')}</span>
    ) : (
      <span className="flex flex-col">
        {said.map(([part, count]) => (
          <span key={part}>{t(`parts.${part}`, { count })}</span>
        ))}
      </span>
    );
  };
  // A kind of work it did nothing of says nothing: no line of zeros.
  const rows = report.rows.filter((r) => r.suggested > 0 || r.refused.length > 0);
  const answered = rows.some((r) => r.answers !== undefined);
  const refused = report.concierge?.filtered ?? report.copilot?.filtered;
  const different = report.rows.reduce((sum, r) => sum + r.beside.different, 0);
  const sample = agent === 'agent:triage' ? undefined : SAMPLES[agent];
  return (
    <>
      <Section title={t('kinds.title')}>
        {report.compared ? null : <p className="text-text-muted">{pack('notCompared')}</p>}
        {rows.length === 0 ? (
          <p className="text-text-muted">{t('kinds.nothing')}</p>
        ) : (
          <PlainTable
            caption={t('kinds.title')}
            rows={rows}
            rowKey={(r) => r.actionType}
            columns={[
              {
                id: 'kind',
                header: t('kinds.kind'),
                primary: true,
                cell: (r) => <span className="font-semibold">{name(r.actionType)}</span>,
              },
              {
                id: 'suggested',
                header: t('kinds.suggested'),
                align: 'end',
                numeric: true,
                cell: (r) => formatCount(r.suggested),
              },
              ...(answered
                ? [
                    {
                      id: 'answers',
                      header: t('kinds.answers'),
                      cell: (r: KindRow) =>
                        parts([
                          ['approved', r.answers?.approved ?? 0],
                          ['rejected', r.answers?.rejected ?? 0],
                          ['waiting', r.answers?.waiting ?? 0],
                          ['executed', r.answers?.executed ?? 0],
                        ]),
                    },
                  ]
                : []),
              {
                id: 'beside',
                header: t('kinds.beside'),
                cell: (r) =>
                  parts([
                    ['same', r.beside.same],
                    ['edited', r.beside.edited],
                    ['different', r.beside.different],
                    ['open', r.beside.open],
                  ]),
              },
              {
                id: 'refused',
                header: t('kinds.refused'),
                cell: (r) =>
                  r.refused.length === 0 ? (
                    <span className="text-text-muted">{t('none')}</span>
                  ) : (
                    <span className="flex flex-col">
                      {r.refused.map((f) => (
                        <span key={f.reason}>
                          {t('kinds.reason', {
                            reason: agents(`filterReason.${f.reason}`),
                            count: f.runs,
                          })}
                        </span>
                      ))}
                    </span>
                  ),
              },
            ]}
          />
        )}
        {agent === 'agent:orchestrator' ? (
          <p className="text-text-muted">{agents('phase6Report.alertsOpen')}</p>
        ) : null}
        {agent === 'agent:sizing' || agent === 'agent:orchestrator' ? (
          <p className="text-text-muted">{agents('phase6Report.periodNote')}</p>
        ) : null}
        {agent === 'agent:concierge' ? (
          <p className="text-text-muted">{pack('replyInShadow')}</p>
        ) : null}
        {agent === 'agent:copilot' ? (
          <p className="text-text-muted">{pack('copilotNoHandoff')}</p>
        ) : null}
        {report.spend === null ? null : (
          <p className="text-text-muted">
            {t('spend', { total: formatRupees(report.spend.total), runs: report.spend.runs })}
          </p>
        )}
      </Section>
      {report.copilot === undefined ? null : <Callers report={report.copilot} />}
      {report.concierge === undefined ? null : <Drafts report={report.concierge} />}
      {refused === undefined ? null : (
        <Section title={t('refused.title')}>
          {refused.length === 0 ? (
            <p className="text-text-muted">{t('refused.none')}</p>
          ) : (
            <div className="max-w-form">
              <Facts items={reasons(refused)} />
            </div>
          )}
        </Section>
      )}
      {report.concierge === undefined ? null : (
        <HandoffCounts handoffs={report.concierge.handoffs} />
      )}
      <Section
        title={t('else.title')}
        {...(report.compared ? { note: t('else.count', { count: different }) } : {})}
        {...(sample === undefined
          ? {}
          : {
              link: (
                <Link className="print:hidden" href={sampleHref(sample, company, from, to)}>
                  {t('else.lookAt')}
                </Link>
              ),
            })}
      >
        {report.triage === undefined ? null : <ShadowList initial={report.triage} />}
        {report.concierge === undefined ? null : <ConciergeList initial={report.concierge} />}
        {report.copilot === undefined ? null : <CopilotList initial={report.copilot} />}
        {(report.triage ?? report.concierge ?? report.copilot) ? null : (
          <p className="text-text-muted">{t('else.sample')}</p>
        )}
      </Section>
    </>
  );
}

/** Call notes alone: how often callers saved what it suggested, by what it suggested. */
async function Callers({ report }: { report: CopilotReportDto }) {
  const t = await getTranslations('agents.copilotReport');
  const record = await getTranslations('systems.record');
  const rows = [
    { id: 'outcomes', name: t('outcomes'), ...report.outcomes, none: report.outcomes.none },
    { id: 'facts', name: t('facts'), ...report.facts, none: 0 },
  ];
  // With no summary there is nothing to count, and the note says so.
  if (report.summaries === 0) {
    return (
      <Section title={t('summaryHeading')}>
        <p className="text-text-muted">{t('summaries', { count: 0 })}</p>
      </Section>
    );
  }
  return (
    <Section title={t('summaryHeading')} note={t('summaries', { count: report.summaries })}>
      <PlainTable
        caption={t('summaryHeading')}
        rows={rows}
        rowKey={(r) => r.id}
        columns={[
          {
            id: 'name',
            header: record('kinds.kind'),
            primary: true,
            cell: (r) => <span className="font-semibold">{r.name}</span>,
          },
          {
            id: 'same',
            header: record('callers.same'),
            align: 'end',
            numeric: true,
            cell: (r) =>
              r.agreed + r.disagreed === 0
                ? record('none')
                : record('callers.share', {
                    part: formatCount(r.agreed),
                    share: formatShare(r.agreed / (r.agreed + r.disagreed)),
                  }),
          },
          {
            id: 'different',
            header: record('callers.different'),
            align: 'end',
            numeric: true,
            cell: (r) => formatCount(r.disagreed),
          },
          {
            id: 'open',
            header: record('callers.open'),
            align: 'end',
            numeric: true,
            cell: (r) => formatCount(r.pending),
          },
        ]}
      />
      <p className="text-text-muted">{t('noOutcome', { count: report.outcomes.none })}</p>
      {report.shown === 0 ? null : (
        <p className="text-text-muted">{t('shownLeftOut', { count: report.shown })}</p>
      )}
    </Section>
  );
}

/** WhatsApp replies alone: how its drafts ended. */
async function Drafts({ report }: { report: ConciergeReportDto }) {
  const t = await getTranslations('agents.conciergeReport');
  const { drafts } = report;
  const ends = (['sent', 'edited', 'discarded', 'waiting', 'shadowed'] as const).filter(
    (state) => drafts[state] > 0,
  );
  return (
    <Section title={t('summaryHeading')} note={t('drafts', { count: drafts.total })}>
      {ends.length === 0 ? null : (
        <div className="max-w-form">
          <Facts
            items={ends.map((state) => ({
              id: state,
              label: t(`state.${state}`),
              value: formatCount(drafts[state]),
              numeric: true,
            }))}
          />
        </div>
      )}
      <p className="text-text-muted">{t('answered', { count: drafts.answered })}</p>
    </Section>
  );
}
